// Bilans — Web Worker pełnego modelu multilingual-e5-base FP32 (telefon, GitHub Pages, każda nowoczesna przeglądarka).
// Działa wyłącznie na plikach z Cache Storage urządzenia. Nie wykonuje żadnych żądań sieciowych z opisami wpisów.
import * as ort from './vendor/onnxruntime-web-1.31.1/ort.webgpu.min.mjs';
import { Tokenizer } from './vendor/tokenizers-0.2.0/tokenizers.min.mjs';
import './e5-core.js?v=162-0112261627';

const core = globalThis.BilansE5Core;
const BATCH = 8;
const MEMORY_LIMIT = 4096;
const memory = new Map();          // tekst → Float32Array (LRU)
const cancelled = new Set();
let session = null;
let tokenizer = null;
let backend = '';
let queue = Promise.resolve();
let vectorDb = null;

const post = message => self.postMessage(message);
const coded = (code, message, cause) => Object.assign(new Error(message), { code, cause });

function classify(error) {
  const text = String(error?.message || error || '');
  if (error instanceof RangeError || /out of memory|memory access out of bounds|allocation|alloc|oom|aborted\(|array buffer|webassembly\.memory|could not allocate/i.test(text)) return 'memory';
  return error?.code || 'load';
}

// Minimalny moduł WASM z instrukcją SIMD — wymagany przez onnxruntime-web.
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

async function webgpuSuitable() {
  try {
    if (!self.navigator?.gpu) return { ok: false, reason: 'brak WebGPU w tej przeglądarce' };
    const adapter = await self.navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return { ok: false, reason: 'brak dostępnego adaptera WebGPU' };
    // Macierz słownika modelu ma 250 002 × 768 × 4 B ≈ 768 MB w jednym buforze.
    const need = 250002 * 768 * 4;
    const { maxBufferSize, maxStorageBufferBindingSize } = adapter.limits;
    if (maxBufferSize < need || maxStorageBufferBindingSize < need) {
      return { ok: false, reason: `limit bufora GPU ${Math.round(Math.min(maxBufferSize, maxStorageBufferBindingSize) / 1048576)} MB < 733 MB wymaganych przez pełny model` };
    }
    return { ok: true, adapter };
  } catch (error) {
    return { ok: false, reason: error?.message || 'WebGPU niedostępne' };
  }
}

async function createSession(bytes, provider) {
  return ort.InferenceSession.create(bytes, { executionProviders: [provider], graphOptimizationLevel: 'all' });
}

async function load({ preference = 'auto' } = {}) {
  if (session) return { backend, cached: true };
  const started = performance.now();
  if (typeof WebAssembly !== 'object' || !WebAssembly.validate(SIMD_PROBE)) {
    throw coded('nosimd', 'Ta przeglądarka nie obsługuje WebAssembly SIMD. Zaktualizuj przeglądarkę (np. Chrome 91+, Safari 16.4+, Firefox 89+).');
  }
  const state = await core.inspect(self.caches);
  if (!state.complete) throw coded('missing', 'Model nie jest w pełni pobrany. Dokończ pobieranie w Ustawieniach.');
  post({ type: 'progress', stage: 'runtime', text: 'Wczytuję środowisko ONNX…' });
  ort.env.wasm.wasmBinary = await core.readFile('ort-wasm-simd-threaded.asyncify.wasm', { cacheStorage: self.caches });
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (self.navigator?.hardwareConcurrency || 2) - 1)) : 1;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
  post({ type: 'progress', stage: 'tokenizer', text: 'Wczytuję słownik modelu…' });
  const decoder = new TextDecoder();
  const tokenizerJson = JSON.parse(decoder.decode(await core.readFile('tokenizer.json', { cacheStorage: self.caches })));
  const tokenizerConfig = JSON.parse(decoder.decode(await core.readFile('tokenizer_config.json', { cacheStorage: self.caches })));
  tokenizer = new Tokenizer(tokenizerJson, tokenizerConfig);
  let bytes = await core.readFile('model.onnx', {
    cacheStorage: self.caches,
    onProgress: ({ loadedBytes, totalBytes }) => post({ type: 'progress', stage: 'model', loadedBytes, totalBytes, text: `Wczytuję model do pamięci: ${Math.round(loadedBytes / totalBytes * 100)}%` })
  });
  let note = '';
  if (preference !== 'wasm') {
    const gpu = await webgpuSuitable();
    if (gpu.ok) {
      try {
        post({ type: 'progress', stage: 'session', text: 'Uruchamiam model na GPU (WebGPU)…' });
        ort.env.webgpu.adapter = gpu.adapter;
        session = await createSession(bytes, 'webgpu');
        backend = 'webgpu';
      } catch (error) {
        session = null;
        note = `WebGPU nie przyjęło modelu (${error?.message || 'błąd'}); ten sam model liczy na procesorze.`;
      }
    } else note = `WebGPU pominięte: ${gpu.reason}. Ten sam model liczy na procesorze.`;
  }
  if (!session) {
    post({ type: 'progress', stage: 'session', text: 'Uruchamiam model na procesorze (WebAssembly)… To może potrwać do kilku minut.' });
    session = await createSession(bytes, 'wasm');
    backend = 'wasm';
  }
  bytes = null;
  const [probe] = await embed(['test'], null);
  if (!probe || probe.length !== 768) throw coded('output', 'Model zwrócił nieoczekiwany wynik. Usuń model i pobierz go ponownie.');
  return { backend, note, seconds: Math.round((performance.now() - started) / 100) / 10, threads: ort.env.wasm.numThreads };
}

function openVectors() {
  if (vectorDb || !self.indexedDB) return Promise.resolve(vectorDb);
  return new Promise(resolve => {
    const request = self.indexedDB.open(core.VECTOR_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('vectors');
    request.onsuccess = () => { vectorDb = request.result; vectorDb.onversionchange = () => { vectorDb.close(); vectorDb = null; }; resolve(vectorDb); };
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

async function readVectors(texts) {
  const db = await openVectors();
  if (!db || !texts.length) return new Map();
  return new Promise(resolve => {
    const found = new Map();
    try {
      const store = db.transaction('vectors', 'readonly').objectStore('vectors');
      for (const text of texts) {
        const request = store.get(text);
        request.onsuccess = () => { if (request.result instanceof Float32Array && request.result.length === 768) found.set(text, request.result); };
      }
      store.transaction.oncomplete = () => resolve(found);
      store.transaction.onerror = store.transaction.onabort = () => resolve(found);
    } catch (_) { resolve(found); }
  });
}

async function writeVectors(entries) {
  const db = await openVectors();
  if (!db || !entries.length) return;
  await new Promise(resolve => {
    try {
      const transaction = db.transaction('vectors', 'readwrite');
      const store = transaction.objectStore('vectors');
      const count = store.count();
      count.onsuccess = () => {
        if (count.result > 20000) store.clear();   // ograniczenie miejsca; wektory można zawsze przeliczyć
        for (const [text, vector] of entries) store.put(vector, text);
      };
      transaction.oncomplete = transaction.onerror = transaction.onabort = () => resolve();
    } catch (_) { resolve(); }
  });
}

function remember(text, vector) {
  memory.delete(text);
  memory.set(text, vector);
  while (memory.size > MEMORY_LIMIT) memory.delete(memory.keys().next().value);
}

async function embed(texts, jobId, onProgress) {
  const unique = [...new Set(texts)];
  let missing = unique.filter(text => !memory.has(text));
  if (jobId !== null && missing.length) {
    for (const [text, vector] of await readVectors(missing)) remember(text, vector);
    missing = missing.filter(text => !memory.has(text));
  }
  const fresh = [];
  for (let start = 0; start < missing.length; start += BATCH) {
    if (jobId !== null && cancelled.has(jobId)) throw coded('cancelled', 'Zapytanie zastąpione nowszym podglądem.');
    onProgress?.(start, missing.length);
    const batchTexts = missing.slice(start, start + BATCH);
    const batch = core.buildBatch(tokenizer, batchTexts);
    const feeds = {
      input_ids: new ort.Tensor('int64', batch.ids, [batch.batch, batch.sequence]),
      attention_mask: new ort.Tensor('int64', batch.mask, [batch.batch, batch.sequence])
    };
    if (session.inputNames.includes('token_type_ids')) feeds.token_type_ids = new ort.Tensor('int64', new BigInt64Array(batch.ids.length), [batch.batch, batch.sequence]);
    const output = await session.run(feeds);
    const hidden = output.last_hidden_state || output[session.outputNames[0]];
    const data = hidden.location && hidden.location !== 'cpu' ? await hidden.getData() : hidden.data;
    const vectors = core.meanPool(data, batch.batch, batch.sequence, hidden.dims[2], batch.mask);
    batchTexts.forEach((text, index) => { remember(text, vectors[index]); fresh.push([text, vectors[index]]); });
    for (const tensor of Object.values(output)) tensor.dispose?.();
  }
  if (jobId !== null && fresh.length) await writeVectors(fresh);
  return texts.map(text => memory.get(text));
}

async function suggest({ id, queries, examples }) {
  core.validateRequest(queries, examples);
  if (!session) throw coded('notloaded', 'Model nie jest wczytany.');
  const texts = [...queries, ...examples].map(item => item.text.trim());
  const started = performance.now();
  const vectors = await embed(texts, id, (done, total) => post({ type: 'progress', id, stage: 'embed', done, total,
    text: `E5: obliczam opisy ${done}/${total}… Możesz dalej edytować i zapisywać.` }));
  if (cancelled.has(id)) throw coded('cancelled', 'Zapytanie zastąpione nowszym podglądem.');
  const queryVectors = vectors.slice(0, queries.length);
  const exampleVectors = vectors.slice(queries.length);
  const scores = queryVectors.map(query => exampleVectors.map(example => core.dot(query, example)));
  return { suggestions: core.rankSuggestions(queries, examples, scores), seconds: Math.round((performance.now() - started) / 100) / 10 };
}

self.addEventListener('message', ({ data }) => {
  if (!data || typeof data !== 'object') return;
  if (data.type === 'cancel') { cancelled.add(data.id); return; }
  queue = queue.then(async () => {
    try {
      if (data.type === 'load') post({ type: 'loaded', ...(await load(data)) });
      else if (data.type === 'suggest') {
        if (cancelled.has(data.id)) throw coded('cancelled', 'Zapytanie zastąpione nowszym podglądem.');
        post({ type: 'result', id: data.id, ...(await suggest(data)) });
      } else if (data.type === 'embed-test') {
        post({ type: 'vectors', id: data.id, vectors: (await embed(data.texts, null)).map(vector => Array.from(vector)) });
      }
    } catch (error) {
      if (data.type === 'load') { session = null; tokenizer = null; }
      post({ type: 'error', id: data.id, request: data.type, code: classify(error), message: String(error?.message || error) });
    } finally {
      if (data.id !== undefined) cancelled.delete(data.id);
    }
  });
});
post({ type: 'ready' });
