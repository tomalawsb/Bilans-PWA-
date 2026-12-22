// Bilans — Web Worker modelu znaczeniowego EmbeddingGemma 2 (telefon, GitHub Pages, każda nowoczesna przeglądarka).
// Działa wyłącznie na plikach z Cache Storage urządzenia. Nie wykonuje żadnych żądań sieciowych z opisami wpisów.
import * as ort from './vendor/onnxruntime-web-1.31.1/ort.webgpu.min.mjs';
import { Tokenizer } from './vendor/tokenizers-0.2.0/tokenizers.min.mjs';
import './embed-core.js?v=3.0-2212261725';

const core = globalThis.BilansEmbedCore;
const BATCH = 8;
const MEMORY_LIMIT = 4096;
const memory = new Map();          // tekst → Float32Array (LRU w pamięci workera)
const cancelled = new Set();
let session = null;
let tokenizer = null;
let backend = '';
let variant = '';
let queue = Promise.resolve();

const post = (message, transfer) => self.postMessage(message, transfer || []);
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
}async function createSession(modelBytes, dataName, dataBytes, provider) {
  return ort.InferenceSession.create(modelBytes, { executionProviders: [provider], graphOptimizationLevel: 'all', externalData: [{ path: dataName, data: dataBytes }] });
}

async function load({ preference = 'auto', variant: wanted = 'fp32' } = {}) {
  if (session && variant === wanted) return { backend, variant, cached: true };
  if (session) { await session.release?.(); session = null; memory.clear(); }
  const manifest = core.MANIFESTS[wanted];
  if (!manifest) throw coded('load', 'Nieznany wariant modelu.');
  const options = { cacheStorage: self.caches, manifest };
  const started = performance.now();
  if (typeof WebAssembly !== 'object' || !WebAssembly.validate(SIMD_PROBE)) {
    throw coded('nosimd', 'Ta przeglądarka nie obsługuje WebAssembly SIMD. Zaktualizuj przeglądarkę (np. Chrome 91+, Safari 16.4+, Firefox 89+).');
  }
  const state = await core.inspect(self.caches, { manifest });
  if (!state.complete) throw coded('missing', 'Model nie jest w pełni pobrany. Dokończ pobieranie w Ustawieniach.');
  post({ type: 'progress', stage: 'runtime', text: 'Wczytuję środowisko ONNX…' });
  ort.env.wasm.wasmBinary = await core.readFile('ort-wasm-simd-threaded.asyncify.wasm', options);
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (self.navigator?.hardwareConcurrency || 2) - 1)) : 1;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
  post({ type: 'progress', stage: 'tokenizer', text: 'Wczytuję słownik modelu (32 MB)…' });
  const decoder = new TextDecoder();
  const tokenizerJson = JSON.parse(decoder.decode(await core.readFile('tokenizer.json', options)));
  const tokenizerConfig = JSON.parse(decoder.decode(await core.readFile('tokenizer_config.json', options)));
  tokenizer = new Tokenizer(tokenizerJson, tokenizerConfig);
  const modelBytes = await core.readFile(manifest.onnxFile, options);
  let dataBytes = await core.readFile(manifest.dataFile, {
    ...options,
    onProgress: ({ loadedBytes, totalBytes }) => post({ type: 'progress', stage: 'model', loadedBytes, totalBytes, text: 'Wczytuję model do pamięci: ' + Math.round(loadedBytes / totalBytes * 100) + '%' })
  });
  let note = '';
  if (preference !== 'wasm') {
    const gpu = await webgpuSuitable();
    if (gpu.ok) {
      try {
        post({ type: 'progress', stage: 'session', text: 'Uruchamiam model na GPU (WebGPU)…' });
        ort.env.webgpu.adapter = gpu.adapter;
        session = await createSession(modelBytes, manifest.dataFile, dataBytes, 'webgpu');
        backend = 'webgpu';
      } catch (error) {
        session = null;
        note = 'WebGPU nie przyjęło modelu (' + (error?.message || 'błąd') + '); ten sam model liczy na procesorze.';
      }
    } else note = 'WebGPU pominięte: ' + gpu.reason + '. Ten sam model liczy na procesorze.';
  }
  if (!session) {
    post({ type: 'progress', stage: 'session', text: 'Uruchamiam model na procesorze (WebAssembly)… To może potrwać do kilku minut.' });
    session = await createSession(modelBytes, manifest.dataFile, dataBytes, 'wasm');
    backend = 'wasm';
  }
  dataBytes = null;
  variant = wanted;
  const [probe] = await embed(['test'], null);
  if (!probe || probe.length !== core.DIMENSIONS) throw coded('output', 'Model zwrócił nieoczekiwany wynik. Usuń model i pobierz go ponownie.');
  return { backend, variant, note, seconds: Math.round((performance.now() - started) / 100) / 10, threads: ort.env.wasm.numThreads };
}

function remember(text, vector) {
  memory.delete(text);
  memory.set(text, vector);
  while (memory.size > MEMORY_LIMIT) memory.delete(memory.keys().next().value);
}

function emptyMedia() {
  return new ort.Tensor('float32', new Float32Array(0), [0, 512]);
}

async function embed(texts, jobId, onProgress) {
  if (!session) throw coded('notloaded', 'Model nie jest wczytany.');
  const unique = [...new Set(texts)];
  const missing = unique.filter(text => !memory.has(text));
  for (let start = 0; start < missing.length; start += BATCH) {
    if (jobId !== null && cancelled.has(jobId)) throw coded('cancelled', 'Zapytanie zastąpione nowszym.');
    onProgress?.(start, missing.length);
    const batchTexts = missing.slice(start, start + BATCH);
    const batch = core.buildBatch(tokenizer, batchTexts);
    const feeds = {
      input_ids: new ort.Tensor('int64', batch.ids, [batch.batch, batch.sequence]),
      attention_mask: new ort.Tensor('int64', batch.mask, [batch.batch, batch.sequence])
    };
    for (const name of ['image_features', 'video_features', 'audio_features']) if (session.inputNames.includes(name)) feeds[name] = emptyMedia();
    const output = await session.run(feeds, ['sentence_embedding']);
    const tensor = output.sentence_embedding;
    const data = tensor.location && tensor.location !== 'cpu' ? await tensor.getData() : tensor.data;
    const vectors = core.splitAndNormalize(data, batch.batch, tensor.dims[1]);
    batchTexts.forEach((text, index) => remember(text, vectors[index]));
    for (const value of Object.values(output)) value.dispose?.();
  }
  return texts.map(text => memory.get(text));
}

self.addEventListener('message', ({ data }) => {
  if (!data || typeof data !== 'object') return;
  if (data.type === 'cancel') { cancelled.add(data.id); return; }
  queue = queue.then(async () => {
    try {
      if (data.type === 'load') post({ type: 'loaded', ...(await load(data)) });
      else if (data.type === 'embed') {
        if (cancelled.has(data.id)) throw coded('cancelled', 'Zapytanie zastąpione nowszym.');
        core.validateTexts(data.texts);
        const started = performance.now();
        const vectors = await embed(data.texts, data.id, (done, total) => post({ type: 'progress', id: data.id, stage: 'embed', done, total }));
        // Kopia wektorów (oryginały zostają w pamięci podręcznej workera).
        const buffers = vectors.map(vector => Float32Array.from(vector));
        post({ type: 'vectors', id: data.id, variant, vectors: buffers, seconds: Math.round((performance.now() - started) / 100) / 10 }, buffers.map(vector => vector.buffer));
      }
    } catch (error) {
      if (data.type === 'load') { session = null; tokenizer = null; variant = ''; }
      post({ type: 'error', id: data.id, request: data.type, code: classify(error), message: String(error?.message || error) });
    } finally {
      if (data.id !== undefined) cancelled.delete(data.id);
    }
  });
});
post({ type: 'ready' });
