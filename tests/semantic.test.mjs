// 164: model znaczeniowy EmbeddingGemma 2 i funkcje oparte na nim (z rezerwą bez modelu).
// Część z IndexedDB wymaga fake-indexeddb (BILANS_NODE_MODULES).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { load, loadOptionalTool, root } from './helpers/env.mjs';

const textMatch = await load('text-match');
const storeMatch = await load('store-match');
const search = await load('semantic-search');
const dup = await load('duplicates');
const vectorStoreModule = await load('vector-store');
const fakeDb = await loadOptionalTool('fake-indexeddb');
const data = JSON.parse(fs.readFileSync(path.join(root, 'tests/data/ocena-modeli.json'), 'utf8'));

function loadCore() {
  const sandbox = { globalThis: {}, console };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(root, 'src/embed-core.js'), 'utf8'), sandbox);
  return sandbox.BilansEmbedCore;
}
const core = loadCore();

// Wektory „na niby”: jednostkowe, z zadanym kosinusem względem osi 0.
const unit = (cos, axis = 1) => { const v = new Float32Array(4); v[0] = cos; v[axis] = Math.sqrt(1 - cos * cos); return v; };

test('embed-core: przypięta rewizja, warianty FP32/FP16 i suma rozmiarów', () => {
  assert.equal(core.MANIFESTS.fp32.revision, core.MANIFESTS.fp16.revision);
  assert.match(core.MANIFESTS.fp32.id, /^embeddinggemma-2-fp32-daa72c51/);
  assert.equal(core.totalOf(core.MANIFESTS.fp32), 1145511508);
  assert.equal(core.totalOf(core.MANIFESTS.fp16), 603430747);
  for (const manifest of Object.values(core.MANIFESTS)) {
    for (const file of manifest.files) {
      assert.match(file.sha256, /^[0-9a-f]{64}$/);
      assert.equal(file.chunks.length, Math.ceil(file.size / manifest.chunkSize), file.name);
      assert.ok(file.url.includes(core.MANIFESTS.fp32.revision) || file.url.includes('onnxruntime-web@1.31.1'), file.url);
    }
  }
  assert.equal(core.PROMPT, 'task: sentence similarity | query: ');
  assert.equal(core.DIMENSIONS, 768);
});

test('embed-core: wybór precyzji według RAM (uczciwie – nieznana pamięć = FP16)', () => {
  assert.equal(core.chooseVariant(8), 'fp32');
  assert.equal(core.chooseVariant(16), 'fp32');
  assert.equal(core.chooseVariant(4), 'fp16');
  assert.equal(core.chooseVariant(undefined), 'fp16');
  assert.equal(core.chooseVariant(4, 'fp32'), 'fp32', 'użytkownik może wymusić FP32');
  assert.equal(core.chooseVariant(16, 'fp16'), 'fp16');
});

test('embed-core: tokenizacja z prefiksem zadania, <bos>…<eos>, obcięcie z zachowaniem <eos>', () => {
  const seen = [];
  const tokenizer = { encode: text => { seen.push(text); return { ids: [2, ...Array.from({ length: text.length }, (_, i) => 10 + i), 1] }; } };
  const batch = core.buildBatch(tokenizer, ['ab', 'x'.repeat(400)]);
  assert.equal(seen[0], core.PROMPT + 'ab');
  assert.equal(batch.sequence, 256);
  const second = Array.from(batch.ids.slice(256, 512), Number);
  assert.equal(second[0], 2);
  assert.equal(second[255], 1, 'końcowy <eos> zostaje po obcięciu');
  const first = Array.from(batch.ids.slice(0, 256), Number);
  assert.equal(first[first.length - 1], 0, 'dopełnienie <pad> = 0');
  assert.equal(Number(batch.mask[255]), 0);
});

test('embed-core: normalizacja wektorów i ranking podpowiedzi z progiem i marginesem', () => {
  const [v] = core.splitAndNormalize(new Float32Array([3, 4, ...new Array(766).fill(0)]), 1);
  assert.ok(Math.abs(v[0] - 0.6) < 1e-6 && Math.abs(v[1] - 0.8) < 1e-6);
  const queries = [{ text: 'pizza', entryType: 'wydatek', scope: '' }];
  const examples = [{ text: 'kebab', category: 'Jedzenie', scope: 'domowe', entryType: 'wydatek' }, { text: 'paliwo', category: 'Paliwo', scope: 'domowe', entryType: 'wydatek' }];
  assert.equal(core.rankSuggestions(queries, examples, [[0.9, 0.7]])[0].category.value, 'Jedzenie');
  assert.equal(Object.keys(core.rankSuggestions(queries, examples, [[0.84, 0.5]])[0]).length, 0, 'poniżej progu 0,85');
  assert.equal(core.rankSuggestions(queries, examples, [[0.9, 0.89]])[0].category, undefined, 'za mały margines');
  assert.throws(() => core.validateTexts([]));
  assert.throws(() => core.validateTexts(['x'.repeat(513)]));
});

test('embed-core: stary model E5 usuwany tylko na żądanie (osobna funkcja)', async () => {
  const deleted = [];
  const caches = { has: async name => name === core.LEGACY_E5.cacheName, delete: async name => { deleted.push(name); return true; } };
  assert.equal(await core.inspectLegacy(caches), true);
  assert.deepEqual(deleted, []);
  await core.removeLegacy({ cacheStorage: caches, indexedDB: null });
  assert.deepEqual(deleted, [core.LEGACY_E5.cacheName]);
  assert.notEqual(core.CACHE_NAME, core.LEGACY_E5.cacheName);
});

test('w projekcie nie ma już kodu E5', () => {
  for (const file of ['src/e5.js', 'src/e5-core.js', 'src/e5-worker.js', 'runtime/e5_service.py']) assert.equal(fs.existsSync(path.join(root, file)), false, file);
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(!/e5[A-Z]/.test(index), 'brak identyfikatorów e5… w index.html');
  assert.ok(!fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8').includes('e5'));
});

test('text-match: literówki i polska odmiana', () => {
  assert.ok(textMatch.nameInTextScore('zakupy w biedrze', 'Biedronka') >= 0.7);
  assert.ok(textMatch.nameInTextScore('tankowanie na orlenie', 'Orlen') >= 0.9);
  assert.ok(textMatch.nameInTextScore('bp', 'BP') === 1);
  assert.equal(textMatch.nameInTextScore('bpx', 'BP'), 0, 'krótkie nazwy tylko dokładnie');
  assert.ok(textMatch.textSimilarity('Lidl zakupy', 'spożywcze lidl') >= 0.5);
  assert.ok(textMatch.textSimilarity('kino bilety', 'apteka leki') < 0.5);
});

test('sklepy bez modelu: zestaw testowy – bez błędnych podpowiedzi', () => {
  const candidates = storeMatch.storeCandidates([], data.sklepy.lista);
  let ok = 0;
  for (const [text, gold] of data.sklepy.zapytania) {
    const result = storeMatch.matchStore(text, { candidates });
    if (result) assert.equal(result.name, gold, text);
    if (result?.name === gold) ok += 1;
  }
  assert.ok(ok / data.sklepy.zapytania.length >= 0.88, 'trafność ' + ok);
  assert.equal(storeMatch.matchStore('apteka leki przeciwbólowe 30 zł'), null, 'samo „apteka” to nie Apteka DOZ');
  assert.equal(storeMatch.matchStore('dysk do rejestratora'), null);
  assert.equal(storeMatch.matchStore('biedra 45 zł').name, 'Biedronka');
});

test('sklepy z modelem: łączenie tekstu i podobieństwa modelu', () => {
  const vectorScore = name => (name === 'Żabka' ? 0.95 : 0.6);
  const result = storeMatch.matchStore('żabeczka', { vectorScore });
  assert.equal(storeMatch.matchStore('żabeczka'), null, 'sam tekst nie wystarcza');
  assert.equal(result.name, 'Żabka');
  assert.equal(result.source, 'model');
  assert.equal(storeMatch.matchStore('żarówka H7', { vectorScore: () => 0.7 }), null);
});

test('nauka sklepów: zapamiętane słowo, niejednoznaczne słowa wyłączane', () => {
  let learned = storeMatch.learnAliases({}, 'zakupy kerfur', 'Carrefour');
  assert.equal(learned.zakupy, undefined, 'słowa ogólne nie są zapamiętywane');
  assert.deepEqual(storeMatch.matchStore('kerfur mleko', { learned }), { name: 'Carrefour', score: 1, source: 'nauka' });
  learned = storeMatch.learnAliases(learned, 'kerfur', 'Lidl');
  assert.equal(storeMatch.matchStore('kerfur mleko', { learned }), null);
});

test('magazyn: dopasowanie nazwy produktu, ostrzejszy próg', () => {
  const items = [{ name: 'Kabel HDMI 2 m' }, { name: 'Router TP-Link' }, { name: 'Antena DVB-T' }];
  assert.equal(storeMatch.matchInventory('kupiłem kabel hdmi', items).name, 'Kabel HDMI 2 m');
  assert.equal(storeMatch.matchInventory('router tp link do biura', items).name, 'Router TP-Link');
  assert.equal(storeMatch.matchInventory('pizza', items), null);
  assert.equal(storeMatch.matchInventory('cokolwiek', []), null);
});

test('wyszukiwanie: po znaczeniu z progiem i sortowaniem, rezerwa tekstowa', () => {
  const entries = [
    { id: 1, description: 'pizza margherita', category: 'Jedzenie', entryDate: '2026-12-01' },
    { id: 2, description: 'kebab duży', category: 'Jedzenie', entryDate: '2026-12-02' },
    { id: 3, description: 'paliwo orlen', category: 'Paliwo', entryDate: '2026-12-03' }
  ];
  const vectors = new Map([['Jedzenie: pizza margherita', unit(0.9)], ['Jedzenie: kebab duży', unit(0.88)], ['paliwo orlen', unit(0.3)]]);
  const ranked = search.rankEntriesByMeaning('jedzenie na mieście', unit(1), entries, vectors);
  assert.deepEqual(ranked.map(item => item.entry.id), [1, 2]);
  assert.ok(ranked[0].score > ranked[1].score);
  assert.deepEqual(search.rankEntriesByText('orlen', entries).map(item => item.entry.id), [3]);
  assert.deepEqual(search.rankEntriesByText('kebap', entries).map(item => item.entry.id), [2], 'literówka');
  assert.equal(search.entrySearchText({ description: 'zakupy', store: 'Lidl' }), 'zakupy Lidl');
  assert.equal(search.entryMeaningText({ description: 'zakupy', store: 'Lidl', category: 'Jedzenie' }), 'Jedzenie: zakupy Lidl');
  assert.equal(search.entryMeaningText({ description: 'zakupy', category: 'Inne' }), 'zakupy');
  assert.equal(search.entryMeaningText({ description: 'paliwo orlen', category: 'Paliwo' }), 'paliwo orlen', 'kategoria już na początku opisu');
  assert.equal(search.scorePercent(0.834), '83%');
});

test('sklep: odmiana nazw na -ka (w Żabce, z Żabki, w Biedronce) bez fałszywych trafień', () => {
  assert.equal(storeMatch.matchStore('żabce 12 zł')?.name, 'Żabka');
  assert.equal(storeMatch.matchStore('z żabki')?.name, 'Żabka');
  assert.equal(storeMatch.matchStore('w biedronce')?.name, 'Biedronka');
  for (const text of ['kurtka', 'wódka', 'pączki', 'apteka']) assert.equal(storeMatch.matchStore(text), null, text);
});

const e = (id, amount, entryDate, description, extra = {}) => ({ id, syncId: 's' + id, amount, entryDate, description, entryType: 'wydatek', category: 'Jedzenie', ...extra });

test('duplikaty: kwota ±1%, data ±3 dni, podobny opis – także inny tekst', () => {
  const a = e(1, 45.2, '2026-12-10', 'Lidl zakupy');
  const b = e(2, 45.2, '2026-12-11', 'spożywcze lidl');
  assert.ok(dup.compareEntries(a, b), 'tekstowo');
  const vectors = new Map([['Lidl zakupy', unit(1)], ['spożywcze lidl', unit(0.95)]]);
  assert.equal(dup.compareEntries(a, b, vectors).method, 'model');
  assert.equal(dup.compareEntries(a, e(3, 45.2, '2026-12-20', 'Lidl zakupy')), null, 'za duża różnica dat');
  assert.equal(dup.compareEntries(a, e(4, 60, '2026-12-10', 'Lidl zakupy')), null, 'inna kwota');
  assert.equal(dup.compareEntries(a, e(5, 45.2, '2026-12-10', 'Lidl zakupy', { entryType: 'przychód' })), null, 'inny typ');
  assert.equal(dup.compareEntries(a, e(6, 45.2, '2026-12-10', 'Biedronka zakupy')), null, 'różne sklepy');
  assert.equal(dup.compareEntries(a, e(7, 45.2, '2026-12-10', 'kino bilety')), null, 'inne znaczenie');
  assert.ok(dup.amountsClose(100, 100.9) && !dup.amountsClose(100, 102));
});

test('duplikaty: przed zapisem, lista par, pomijanie i scalanie bez utraty danych', () => {
  const history = [e(1, 45.2, '2026-12-10', 'Lidl zakupy'), e(2, 200, '2026-12-10', 'tankowanie Orlen'), e(3, 200, '2026-12-11', 'paliwo orlen', { tags: ['auto'] })];
  const found = dup.findDuplicatesForNew([e(10, 45.2, '2026-12-10', 'spożywcze lidl'), e(11, 13, '2026-12-10', 'hot dog')], history);
  assert.equal(found.length, 1);
  assert.equal(found[0].index, 0);
  const pairs = dup.findDuplicatePairs(history);
  assert.equal(pairs.length, 1);
  assert.equal(dup.findDuplicatePairs(history, { ignored: new Set([pairs[0].key]) }).length, 0);
  const merged = dup.mergeEntries(history[1], history[2]);
  assert.equal(merged.amount, 200);
  assert.deepEqual(merged.tags, ['auto']);
  assert.match(merged.originalText, /scalono z: paliwo orlen/);
  assert.ok(dup.textsNeedingVectors(history).includes('paliwo orlen'));
  assert.ok(!dup.textsNeedingVectors(history).includes('Lidl zakupy'), 'tylko kandydaci');
});

test('pamięć wektorów: IndexedDB, id modelu przy wektorze, czyszczenie po zmianie modelu', { skip: fakeDb ? false : 'brak fake-indexeddb' }, async () => {
  const factory = new fakeDb.IDBFactory();
  let calls = 0;
  let modelId = 'embeddinggemma-2-fp32-daa72c51';
  const embed = async texts => { calls += texts.length; return { modelId, vectors: texts.map((_, i) => unit(0.5 + i / 100)) }; };
  const store = vectorStoreModule.createVectorStore({ indexedDB: factory, dbName: 'test-vectors', embed, batchSize: 2 });
  const progress = [];
  const first = await store.get(['a', 'b', 'c', 'a'], { onProgress: (done, total) => progress.push([done, total]) });
  assert.equal(first.size, 3);
  assert.equal(calls, 3);
  assert.deepEqual(progress.at(-1), [3, 3]);
  const again = vectorStoreModule.createVectorStore({ indexedDB: factory, dbName: 'test-vectors', embed });
  await again.get(['a', 'b']);
  assert.equal(calls, 3, 'z IndexedDB, bez liczenia');
  assert.equal(await again.countCached(['a', 'b', 'c', 'd']), 3);
  modelId = 'embeddinggemma-2-fp16-daa72c51';
  await again.get(['d']);
  assert.equal(again.modelId(), modelId);
  assert.equal(await again.countCached(['a', 'b', 'c']), 0, 'wektory starego modelu usunięte');
});
