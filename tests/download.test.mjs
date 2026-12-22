// Zapis pliku na urządzeniu (saveBlobFile): na telefonie najpierw systemowy
// arkusz udostępniania pliku, pobranie <a download> jako zapas (także po
// anulowaniu arkusza). Logikę wyboru metody testujemy na atrapach
// navigator/document/URL – funkcja czyta je z globali w chwili wywołania.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers/env.mjs';

const { saveBlobFile, downloadBlob, downloadJsonFile } = await load('ui-common');

// Instaluje atrapy środowiska przeglądarki i zwraca rejestr zdarzeń.
// Przywraca oryginalne globale po teście (t.after).
function installMocks(t, { share, canShare } = {}) {
  const record = { shareCalls: [], canShareCalls: [], links: [], appended: [], createdUrls: [], revokedUrls: [], timers: [] };
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalDocument = globalThis.document;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalSetTimeout = globalThis.setTimeout;

  const navigatorMock = { onLine: true, userAgent: 'test' };
  if (share !== undefined) {
    navigatorMock.share = async data => { record.shareCalls.push(data); return share(data); };
  }
  if (canShare !== undefined) {
    navigatorMock.canShare = data => { record.canShareCalls.push(data); return canShare(data); };
  }
  Object.defineProperty(globalThis, 'navigator', { value: navigatorMock, configurable: true, writable: true });

  globalThis.document = {
    createElement(tag) {
      const link = {
        tag, href: '', download: '', rel: '', style: {}, clicked: false, removed: false,
        click() { this.clicked = true; },
        remove() { this.removed = true; }
      };
      record.links.push(link);
      return link;
    },
    body: { appendChild(node) { record.appended.push(node); } }
  };

  URL.createObjectURL = blob => {
    const url = 'blob:test/' + (record.createdUrls.length + 1);
    record.createdUrls.push({ url, blob });
    return url;
  };
  URL.revokeObjectURL = url => { record.revokedUrls.push(url); };
  // Nie czekamy naprawdę: zapisujemy opóźnienie i callback do ręcznego wywołania.
  globalThis.setTimeout = (callback, delay) => { record.timers.push({ callback, delay }); return record.timers.length; };

  t.after(() => {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
    globalThis.document = originalDocument;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    globalThis.setTimeout = originalSetTimeout;
  });
  return record;
}

const jsonBlob = () => new Blob(['{"a":1}'], { type: 'application/json' });
const abortError = () => Object.assign(new Error('Share canceled'), { name: 'AbortError' });

test('share plików dostępny: plik idzie do arkusza, bez pobrania', async t => {
  const record = installMocks(t, { share: async () => {}, canShare: () => true });
  const result = await saveBlobFile(jsonBlob(), 'portfel-pro-backup-2026-12-22.json');
  assert.deepEqual(result, { method: 'share', filename: 'portfel-pro-backup-2026-12-22.json' });
  assert.equal(record.shareCalls.length, 1);
  const [file] = record.shareCalls[0].files;
  assert.equal(file.name, 'portfel-pro-backup-2026-12-22.json');
  assert.equal(file.type, 'application/json');
  assert.equal(record.links.length, 0);
  assert.equal(record.createdUrls.length, 0);
});

test('anulowanie arkusza (AbortError): zapasowe pobranie, method download-after-cancel', async t => {
  const record = installMocks(t, { share: async () => { throw abortError(); }, canShare: () => true });
  const result = await saveBlobFile(jsonBlob(), 'kopia.json');
  assert.deepEqual(result, { method: 'download-after-cancel', filename: 'kopia.json' });
  assert.equal(record.links.length, 1);
  assert.equal(record.links[0].download, 'kopia.json');
  assert.equal(record.links[0].href, 'blob:test/1');
  assert.equal(record.links[0].clicked, true);
  assert.equal(record.appended[0], record.links[0]);
});

test('inny błąd share (np. NotAllowedError): zapasowe pobranie, method download', async t => {
  const notAllowed = Object.assign(new Error('brak aktywacji użytkownika'), { name: 'NotAllowedError' });
  const record = installMocks(t, { share: async () => { throw notAllowed; }, canShare: () => true });
  const result = await saveBlobFile(jsonBlob(), 'kopia.json');
  assert.deepEqual(result, { method: 'download', filename: 'kopia.json' });
  assert.equal(record.links[0].clicked, true);
});

test('brak navigator.share (komputer): pobranie jak dotychczas', async t => {
  const record = installMocks(t, {});
  const result = await saveBlobFile(jsonBlob(), 'kopia.json');
  assert.deepEqual(result, { method: 'download', filename: 'kopia.json' });
  assert.equal(record.shareCalls.length, 0);
  assert.equal(record.links[0].download, 'kopia.json');
  assert.equal(record.links[0].clicked, true);
});

test('canShare odrzuca plik: pobranie, share nie jest wołane', async t => {
  const record = installMocks(t, { share: async () => {}, canShare: () => false });
  const result = await saveBlobFile(jsonBlob(), 'kopia.json');
  assert.deepEqual(result, { method: 'download', filename: 'kopia.json' });
  assert.equal(record.canShareCalls.length, 3); // JSON + dwa typy zastępcze
  assert.equal(record.shareCalls.length, 0);
  assert.equal(record.links[0].clicked, true);
});

test('preferDownload pomija arkusz mimo dostępnego share (kopia przed importem)', async t => {
  const record = installMocks(t, { share: async () => {}, canShare: () => true });
  const result = await saveBlobFile(jsonBlob(), 'kopia-przed-importem.json', { preferDownload: true });
  assert.deepEqual(result, { method: 'download', filename: 'kopia-przed-importem.json' });
  assert.equal(record.shareCalls.length, 0);
  assert.equal(record.canShareCalls.length, 0);
  assert.equal(record.links[0].clicked, true);
});

test('adres Blob zwalniany dopiero po 60 s', async t => {
  const record = installMocks(t, {});
  await saveBlobFile(jsonBlob(), 'kopia.json');
  assert.equal(record.timers.length, 1);
  assert.equal(record.timers[0].delay, 60000);
  assert.deepEqual(record.revokedUrls, []);
  record.timers[0].callback();
  assert.deepEqual(record.revokedUrls, ['blob:test/1']);
});

test('downloadJsonFile: wrapper zwraca Promise z wynikiem, plik JSON w arkuszu', async t => {
  const record = installMocks(t, { share: async () => {}, canShare: () => true });
  const pending = downloadJsonFile({ wpisy: [1, 2] }, 'kopia.json');
  assert.equal(typeof pending.then, 'function');
  const result = await pending;
  assert.deepEqual(result, { method: 'share', filename: 'kopia.json' });
  const [file] = record.shareCalls[0].files;
  assert.equal(file.type, 'application/json');
  assert.deepEqual(JSON.parse(await file.text()), { wpisy: [1, 2] });
});

test('downloadBlob: wrapper zgodny wstecznie, bez share pobiera PNG', async t => {
  const record = installMocks(t, {});
  const result = await downloadBlob(new Blob(['png'], { type: 'image/png' }), 'bilans-kalendarz-rok-2026.png');
  assert.deepEqual(result, { method: 'download', filename: 'bilans-kalendarz-rok-2026.png' });
  assert.equal(record.links[0].download, 'bilans-kalendarz-rok-2026.png');
  assert.equal(record.createdUrls[0].blob.type, 'image/png');
});

test('canShare odrzuca JSON, przyjmuje typ zastępczy: arkusz z tą samą nazwą pliku', async t => {
  const record = installMocks(t, {
    share: async () => {},
    canShare: data => data.files[0].type === 'text/plain'
  });
  const result = await saveBlobFile(jsonBlob(), 'kopia.json');
  assert.equal(result.method, 'share');
  assert.equal(record.shareCalls[0].files[0].name, 'kopia.json');
  assert.equal(record.shareCalls[0].files[0].type, 'text/plain');
  assert.equal(record.links.length, 0);
});
