// Bezpieczeństwo i prywatność: S3 (AI tylko po włączeniu), S4 (nagłówek Dropbox), S5 (klucz w nagłówku), S6, S7 (szyfrowanie).
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, readProjectFile } from './helpers/env.mjs';

const { dropboxApiArg } = await load('dropbox');
const cryptoBox = await load('crypto-box');
const privacy = await load('privacy');
const ai = await load('ai-settings');
const config = await load('config');
const storage = await load('storage');

test('S4: Dropbox-API-Arg zawiera tylko ASCII (\\uXXXX)', () => {
  const header = dropboxApiArg({ path: '/Wszystko/Prace/Środowiska/bilans_2026.json' });
  assert.match(header, /^[\x20-\x7e]*$/);
  assert.ok(header.includes('\\u015a'), 'Ś zapisane jako \\u015a');
  assert.deepEqual(JSON.parse(header), { path: '/Wszystko/Prace/Środowiska/bilans_2026.json' });
});

test('S7: szyfrowanie AES-GCM – poprawne hasło odszyfrowuje, złe nie', async () => {
  const payload = { entries: [{ description: 'Żabka 13,50 zł', amount: 13.5 }] };
  const envelope = await cryptoBox.encryptJson(payload, 'tajne hasło', 1000);
  assert.ok(cryptoBox.isEncryptedEnvelope(envelope));
  assert.ok(!JSON.stringify(envelope).includes('Żabka'));
  assert.deepEqual(await cryptoBox.decryptJson(envelope, 'tajne hasło'), payload);
  await assert.rejects(cryptoBox.decryptJson(envelope, 'złe hasło'), /Złe hasło/);
  assert.deepEqual(await cryptoBox.decryptJson(payload, ''), payload, 'jawny plik bez zmian');
});

test('S3/S2: zewnętrzne AI domyślnie wyłączone, klucz może być tylko na sesję', () => {
  assert.equal(privacy.getPrivacySettings().useExternalAi, false);
  storage.setJsonLocalStorage(config.AI_SETTINGS_KEY, { provider: 'gemini', apiKey: 'klucz', model: 'gemini-2.0-flash' });
  assert.equal(ai.isExternalAiEnabled(), false, 'sam klucz nie wystarcza');
  privacy.savePrivacySettings({ useExternalAi: true });
  assert.equal(ai.isExternalAiEnabled(), true);
  privacy.savePrivacySettings({ useExternalAi: false });
  assert.equal(privacy.getPrivacySettings().onlineNamedays, false, 'S6: imieniny lokalnie');
});

test('S5: klucz Gemini w nagłówku, nie w adresie', () => {
  for (const file of ['src/modules/ai-settings.js', 'src/modules/inventory-ai.js']) {
    const source = readProjectFile(file);
    assert.doesNotMatch(source, /[?&]key=/, file);
  }
  assert.match(readProjectFile('src/modules/inventory-ai.js'), /'x-goog-api-key': settings\.apiKey/);
});
