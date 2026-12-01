// Etap 162: pełny E5 w przeglądarce — manifest, pobieranie częściami, wznowienie, anulowanie, kontrola SHA-256,
// usuwanie, ranking zgodny z Pythonem oraz klient (Web Worker): stare odpowiedzi, brak RAM, przerwane wczytywanie.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
const coreSource = read('src/e5-core.js');
const loadCore = (extra = {}) => {
  const ctx = { console, setTimeout, clearTimeout, URL, Response, TextDecoder, crypto: globalThis.crypto, ...extra };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(coreSource, ctx);
  return ctx;
};
const core = loadCore().BilansE5Core;
const plain = value => JSON.parse(JSON.stringify(value));

// --- 1. Przypięty model, runtime i pliki dołączone do projektu ---
const { MANIFEST } = core;
assert.equal(MANIFEST.revision, 'd128750597153bb5987e10b1c3493a34e5a4502a');
assert.equal(MANIFEST.model, 'intfloat/multilingual-e5-base');
assert.match(MANIFEST.precision, /FP32/);
const model = MANIFEST.files.find(file => file.name === 'model.onnx');
assert.equal(model.size, 1110059084, 'full FP32 model, not small/quantized');
assert.equal(model.sha256, '84a4d426f7e87a6bf5bf195f0bae2c4a7d15f675b23ca96f42fab8326d7a77aa', 'same ONNX as desktop MODEL_INFO.txt');
for (const file of MANIFEST.files) {
  assert.match(file.url, /^https:\/\//);
  assert(file.url.includes(MANIFEST.revision) || file.url.includes('onnxruntime-web@1.31.1/'), `${file.name} URL must be pinned`);
  assert.equal(file.chunks.length, Math.ceil(file.size / MANIFEST.chunkSize), file.name);
  assert(file.chunks.every(hash => /^[0-9a-f]{64}$/.test(hash)), file.name);
  if (file.chunks.length === 1) assert.equal(file.chunks[0], file.sha256, file.name);
  assert(!/quant|int8|q4|fp16|small/i.test(file.url), `no quantized/small model: ${file.url}`);
}
assert(Math.abs(core.TOTAL_BYTES - 1155889900) < 1e6);
assert.equal(core.CACHE_NAME, 'bilans-e5-model-d1287505');
assert(!core.CACHE_NAME.startsWith('portfel-pro') && !core.CACHE_NAME.startsWith('bilans-pwa'), 'model cache must survive app updates and „Odśwież program”');
const vendored = {
  'src/vendor/onnxruntime-web-1.31.1/ort.webgpu.min.mjs': '329cd956772397a1aedd668e911195d39afefb182f6fc14aafa4f08ac8d8f379',
  'src/vendor/onnxruntime-web-1.31.1/ort-wasm-simd-threaded.asyncify.mjs': '59cf781530e1a16df2a291d78798e3ec1152467edaec402d6f9599d85047c302',
  'src/vendor/tokenizers-0.2.0/tokenizers.min.mjs': '258e46332101335ce8d95aed7745b19ac3b46d37f3e159a89cf894c2ea9b1d3a'
};
for (const [file, hash] of Object.entries(vendored)) assert.equal(sha(fs.readFileSync(path.join(root, file))), hash, `vendored ${file} changed`);
const workerSource = read('src/e5-worker.js');
assert(workerSource.includes("from './vendor/onnxruntime-web-1.31.1/ort.webgpu.min.mjs'"));
assert(read('src/vendor/onnxruntime-web-1.31.1/ort.webgpu.min.mjs').includes('ort-wasm-simd-threaded.asyncify.mjs'), 'runtime glue matches pinned wasm');
assert(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(workerSource), 'worker must not use the network');
const sw = read('service-worker.js');
for (const file of ['src/e5-core.js', 'src/e5-worker.js', ...Object.keys(vendored)]) assert(sw.includes(`'./${file}`), `offline cache misses ${file}`);
assert(!sw.includes('huggingface') && !sw.includes('jsdelivr'), 'model files are not part of the app-version cache');
const csp = read('index.html').match(/Content-Security-Policy" content="([^"]+)"/)[1];
for (const source of ['https://huggingface.co', 'https://*.hf.co', 'https://cdn.jsdelivr.net']) assert(csp.includes(source), `CSP connect-src ${source}`);
assert(csp.includes("'wasm-unsafe-eval'") && csp.includes("worker-src 'self'"));
console.log('OK: przypięta rewizja, sumy części, pełny FP32, runtime w projekcie, osobny cache, CSP');

// --- 2. Pobieranie częściami: przerwanie, wznowienie, anulowanie, integralność, usuwanie ---
class FakeCache {
  constructor() { this.items = new Map(); }
  async put(key, response) { this.items.set(String(key), new Uint8Array(await response.arrayBuffer())); }
  async match(key) { const item = this.items.get(String(key)); return item ? new Response(item.slice()) : undefined; }
  async keys() { return [...this.items.keys()].map(url => ({ url })); }
  async delete(key) { return this.items.delete(String(key)); }
}
class FakeCaches {
  constructor() { this.map = new Map(); }
  async has(name) { return this.map.has(name); }
  async open(name) { if (!this.map.has(name)) this.map.set(name, new FakeCache()); return this.map.get(name); }
  async delete(name) { return this.map.delete(name); }
  async keys() { return [...this.map.keys()]; }
}
const data = { 'a.bin': crypto.randomBytes(20), 'b.bin': crypto.randomBytes(5) };
const chunkSize = 8;
const manifest = { id: 'test-v1', revision: 'abcdef0123456789', chunkSize, files: Object.entries(data).map(([name, bytes]) => ({
  name, url: `https://files.example/${name}`, size: bytes.length, sha256: sha(bytes),
  chunks: Array.from({ length: Math.ceil(bytes.length / chunkSize) }, (_, i) => sha(bytes.subarray(i * chunkSize, (i + 1) * chunkSize))) })) };
const options = { manifest, cacheName: 'bilans-e5-model-test' };
function server({ failAt = new Set(), corruptOnce = new Set(), ignoreRange = false } = {}) {
  const log = [];
  const fetchImpl = async (url, init) => {
    const name = url.split('/').pop();
    const [, start, end] = /bytes=(\d+)-(\d+)/.exec(init.headers.Range).map(Number);
    log.push(`${name}@${start}`);
    if (init.signal?.aborted) { const error = new Error('aborted'); error.name = 'AbortError'; throw error; }
    if (failAt.has(`${name}@${start}`)) throw new TypeError('Failed to fetch');
    let body = Uint8Array.from(ignoreRange ? data[name] : data[name].subarray(start, end + 1));
    if (corruptOnce.delete(`${name}@${start}`)) body[0] ^= 0xff;
    return new Response(body, ignoreRange ? { status: 200 } : { status: 206, headers: { 'Content-Range': `bytes ${start}-${end}/${data[name].length}` } });
  };
  return { fetchImpl, log };
}
const cacheStorage = new FakeCaches();
const noWait = async () => {};
let net = server({ failAt: new Set(['a.bin@16']) });
await assert.rejects(core.download({ cacheStorage, fetchImpl: net.fetchImpl, wait: noWait, retries: 1, ...options }), /Failed to fetch/);
let state = await core.inspect(cacheStorage, options);
assert.equal(state.downloadedBytes, 16, 'two finished chunks survive an interruption');
assert.equal(state.complete, false);
net = server({ corruptOnce: new Set(['a.bin@16']) });
const progress = [];
state = await core.download({ cacheStorage, fetchImpl: net.fetchImpl, wait: noWait, onProgress: p => progress.push(p.downloadedBytes), ...options });
assert.deepEqual(net.log, ['a.bin@16', 'a.bin@16', 'b.bin@0'], 'resume fetches only missing chunks; corrupted chunk is retried');
assert(state.complete && state.downloadedBytes === 25);
assert.equal(progress.at(-1), 25);
const assembled = await core.readFile('a.bin', { cacheStorage, ...options });
assert.deepEqual(Buffer.from(assembled), data['a.bin']);
net = server();
await core.download({ cacheStorage, fetchImpl: net.fetchImpl, ...options });
assert.deepEqual(net.log, [], 'complete model is not downloaded again');
console.log('OK: przerwanie → wznowienie tylko brakujących części, ponowienie uszkodzonej części, złożenie pliku');

// Uszkodzenie na urządzeniu wykrywa „Sprawdź kompletność”, usuwa tylko złą część.
const cache = await cacheStorage.open(options.cacheName);
const badKey = (await cache.keys()).map(item => item.url).find(url => url.endsWith('/a.bin/1'));
cache.items.get(badKey)[0] ^= 1;
let check = await core.verify({ cacheStorage, ...options });
assert.equal(check.ok, false);
assert.deepEqual(plain(check.bad), ['a.bin#2']);
assert.equal(check.state.complete, false);
net = server();
await core.download({ cacheStorage, fetchImpl: net.fetchImpl, ...options });
assert.deepEqual(net.log, ['a.bin@8']);
check = await core.verify({ cacheStorage, ...options });
assert.equal(check.ok, true);

// Anulowanie, trwały błąd sumy, serwer bez Range, usunięcie.
const fresh = new FakeCaches();
const controller = new AbortController();
net = server();
const slowFetch = async (url, init) => { const response = await net.fetchImpl(url, init); controller.abort(); return response; };
await assert.rejects(core.download({ cacheStorage: fresh, fetchImpl: slowFetch, signal: controller.signal, ...options }), error => error.name === 'AbortError');
assert.equal((await core.inspect(fresh, options)).complete, false);
await assert.rejects(core.download({ cacheStorage: new FakeCaches(), fetchImpl: server({ corruptOnce: new Set(['a.bin@0']) }).fetchImpl, retries: 0, wait: noWait, ...options }),
  error => error.name === 'IntegrityError');
await assert.rejects(core.download({ cacheStorage: new FakeCaches(), fetchImpl: server({ ignoreRange: true }).fetchImpl, retries: 0, wait: noWait, ...options }), /nie obsługuje pobierania częściami/);
let deletedDb = '';
await core.remove({ cacheStorage, cacheName: options.cacheName, indexedDB: { deleteDatabase: name => { deletedDb = name; const request = {}; setTimeout(() => request.onsuccess?.()); return request; } } });
assert.equal(await cacheStorage.has(options.cacheName), false);
assert.equal(deletedDb, core.VECTOR_DB);
console.log('OK: anulowanie, błąd SHA-256, serwer bez Range, kontrola kompletności i usunięcie samego modelu');

// --- 3. Ranking jak runtime/e5_service.py; tokenizacja i uśrednianie ---
const examples = [
  { text: 'komputer do biura', category: 'Komputerowe', scope: 'firmowe', entryType: 'wydatek' },
  { text: 'komputer dla rodziny', category: 'Komputerowe', scope: 'domowe', entryType: 'wydatek' }];
let ranked = core.rankSuggestions([{ text: 'laptop', entryType: 'wydatek', scope: '' }], examples, [[0.94, 0.93]])[0];
assert.equal(ranked.scope, undefined, 'conflicting scopes abstain');
assert.equal(ranked.category.value, 'Komputerowe');
ranked = core.rankSuggestions([{ text: 'laptop', entryType: 'wydatek', scope: 'domowe' }], examples, [[0.99, 0.90]])[0];
assert.equal(ranked.scope.value, 'domowe', 'explicit scope excludes conflicting example');
assert.deepEqual(plain(core.rankSuggestions([{ text: 'x', entryType: 'przychód' }], examples, [[0.99, 0.99]])), [{}], 'type mismatch');
assert.deepEqual(plain(core.rankSuggestions([{ text: 'x' }], examples.slice(0, 1), [[0.81]])), [{}], 'below threshold');
assert.throws(() => core.validateRequest([], examples));
assert.throws(() => core.validateRequest([{ text: 'x' }], [{ text: 'y', category: '' }]));
const fakeTokenizer = { encode: text => ({ ids: [0, ...Array.from(text, ch => ch.charCodeAt(0) % 50 + 5), 2] }) };
const batch = core.buildBatch(fakeTokenizer, ['ab', 'x'.repeat(400)]);
assert.equal(batch.sequence, 256, 'truncated to 256 tokens like Python');
assert.equal(batch.ids[0], 0n);
assert.equal(batch.ids[256 + 255], 2n, 'EOS kept after truncation');
assert.equal(batch.ids[20], 1n, 'pad id 1');
assert.equal(batch.mask[20], 0n);
assert.equal(batch.mask[10], 1n);
const pooled = core.meanPool(Float32Array.from([1, 0, 3, 0, 100, 100]), 1, 3, 2, BigInt64Array.from([1n, 1n, 0n]));
assert(Math.abs(pooled[0][0] - 1) < 1e-6 && Math.abs(pooled[0][1]) < 1e-6, 'masked mean + L2 norm');
console.log('OK: ranking zgodny z e5_service.py, obcinanie 256 tokenów, maska i normalizacja');

// --- 4. Klient strony: Web Worker, stare odpowiedzi, brak RAM, przerwane wczytywanie ---
const clientSource = read('src/e5.js');
async function client({ installed = true, deviceMemory, loading = false, hostname = 'tomalawsb.github.io' } = {}) {
  const storage = new Map([['bilans-e5-enabled-v1', 'true']]);
  if (installed) storage.set('bilans-e5-browser-installed-v1', MANIFEST.id);
  if (loading) storage.set('bilans-e5-browser-loading-v1', '2026-12-01T12:00:00Z');
  const elements = new Map();
  const workers = [];
  class Worker {
    constructor(url, opts) { this.url = String(url); this.opts = opts; this.sent = []; this.listeners = {}; workers.push(this); }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    postMessage(message) { this.sent.push(plain(message)); }
    emit(type, payload) { for (const fn of this.listeners[type] || []) fn(type === 'message' ? { data: payload } : payload); }
    terminate() { this.terminated = true; }
  }
  const ctx = loadCore({
    location: { hostname, protocol: 'https:', origin: `https://${hostname}`, href: `https://${hostname}/Bilans-PWA-/index.html` },
    navigator: { userAgent: 'Android', deviceMemory },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
    document: { baseURI: `https://${hostname}/Bilans-PWA-/index.html`, getElementById: id => {
      if (!elements.has(id)) elements.set(id, { id, textContent: '', hidden: false, addEventListener() {} });
      return elements.get(id);
    } },
    Worker, AbortController, isSecureContext: true, confirm: () => true
  });
  ctx.window = ctx;
  // Kompletny model w „Cache Storage” (same klucze części + znacznik; zawartość nie jest tu czytana).
  const caches = new FakeCaches();
  ctx.caches = caches;
  if (installed) {
    const modelCache = await caches.open(core.CACHE_NAME);
    for (const file of MANIFEST.files) for (let i = 0; i < file.chunks.length; i += 1) modelCache.items.set(ctx.BilansE5Core.chunkKey(file, i), new Uint8Array(1));
    modelCache.items.set(`https://${hostname}/__bilans_e5__/d1287505/complete.json`, new TextEncoder().encode(JSON.stringify({ id: MANIFEST.id })));
  }
  vm.runInContext(clientSource, ctx);
  const prepare = () => new Promise(resolve => setTimeout(resolve, 5));
  return { api: ctx.BilansE5, workers, storage, status: () => elements.get('e5QuickStatus')?.textContent || '', prepare };
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const queries = [{ text: 'przewód do kamer', entryType: 'wydatek', scope: '' }];
const history = [{ text: 'kabel monitoring', category: 'Monitoring', scope: 'firmowe', entryType: 'wydatek' }];

let c = await client({ installed: false });
assert.equal(c.api.enabled(), false, 'phone without downloaded model keeps parser only');
assert.deepEqual(plain(await c.api.suggest(queries, history)), []);
assert.equal(c.workers.length, 0, 'nothing is loaded without a model');
assert.match(c.status(), /zwykły parser/);

c = await client();
await c.prepare();
assert.equal(c.api.enabled(), true);
let pending = c.api.suggest(queries, history);
await tick();
assert.equal(c.workers.length, 1);
const [worker] = c.workers;
assert.equal(worker.url, 'https://tomalawsb.github.io/Bilans-PWA-/src/e5-worker.js?v=' + read('version.json').match(/"cache": "([^"]+)"/)[1], 'worker URL under GitHub Pages subpath');
assert.equal(worker.opts.type, 'module');
assert.deepEqual(plain(worker.sent[0]), { type: 'load', preference: 'auto' });
assert(c.storage.has('bilans-e5-browser-loading-v1'), 'loading marker for crash detection');
worker.emit('message', { type: 'loaded', backend: 'wasm', seconds: 9.1, note: '' });
await tick(); await tick();
assert.equal(c.storage.has('bilans-e5-browser-loading-v1'), false);
const first = worker.sent.at(-1);
assert.equal(first.type, 'suggest');
assert.deepEqual(plain(first.queries), queries);
// Nowe rozpoznanie zanim przyjdzie wynik: stara odpowiedź jest pomijana, worker dostaje „cancel”.
const second = c.api.suggest(queries, history);
await tick(); await tick();
assert.deepEqual(plain(worker.sent.find(m => m.type === 'cancel')), { type: 'cancel', id: first.id });
worker.emit('message', { type: 'result', id: first.id, suggestions: [{ category: { value: 'Stare', example: 'x' } }] });
assert.deepEqual(plain(await pending), [], 'stale response ignored');
const secondMessage = worker.sent.at(-1);
assert.notEqual(secondMessage.id, first.id);
worker.emit('message', { type: 'result', id: secondMessage.id, suggestions: [{ category: { value: 'Monitoring', example: 'kabel monitoring', score: 0.9 } }] });
assert.equal((await second)[0].category.value, 'Monitoring');
assert.match(c.status(), /to urządzenie, procesor/);
assert.equal(c.workers.length, 1, 'loaded model is reused');
// Awaria workera w trakcie pracy (np. system zabrał pamięć).
pending = c.api.suggest(queries, history);
await tick();
worker.emit('error', { message: 'crash', preventDefault() {} });
assert.deepEqual(plain(await pending), []);
assert.match(c.status(), /zatrzymała moduł E5.*parser działa/i);
console.log('OK: worker pod podścieżką, ponowne użycie modelu, pomijanie starych odpowiedzi, awaria workera');

// Brak RAM przy wczytywaniu: konkretny komunikat, bez zamiany modelu, kolejna próba możliwa.
c = await client();
await c.prepare();
pending = c.api.suggest(queries, history);
await tick();
c.workers[0].emit('message', { type: 'error', request: 'load', code: 'memory', message: 'RangeError: Array buffer allocation failed' });
assert.deepEqual(plain(await pending), []);
assert.match(c.status(), /za mało pamięci RAM.*nie został zamieniony na mniejszy.*parser/i);
assert(c.workers[0].terminated);
assert.equal(c.storage.has('bilans-e5-browser-loading-v1'), false);
pending = c.api.suggest(queries, history);
await tick();
assert.equal(c.workers.length, 2, 'retry creates a fresh worker');
assert.equal(c.workers[1].sent[0].preference, 'auto', 'same model; no silent switch');
c.workers[1].emit('message', { type: 'error', request: 'load', code: 'load', message: 'x' });
await pending;

// Telefon zgłaszający 2 GB RAM: bez wczytywania, jasny komunikat.
c = await client({ deviceMemory: 2 });
await c.prepare();
assert.deepEqual(plain(await c.api.suggest(queries, history)), []);
assert.equal(c.workers.length, 0);
assert.match(c.status(), /2 GB RAM.*nie jest zamieniany na mniejszy/);

// Poprzednie wczytywanie przerwane (np. iOS przeładował kartę): bez automatycznej ponownej próby.
c = await client({ loading: true });
await c.prepare();
assert.match(c.status(), /przerwane/);
assert.deepEqual(plain(await c.api.suggest(queries, history)), []);
assert.equal(c.workers.length, 0);
assert(c.storage.has('bilans-e5-browser-crash-v1'));
console.log('OK: brak RAM, mało pamięci urządzenia i przerwane wczytywanie → komunikat i parser, bez zmiany modelu');
