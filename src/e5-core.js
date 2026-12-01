// Bilans — wspólny rdzeń pełnego E5 w przeglądarce (strona i Web Worker).
// Przypięty model i runtime, pobieranie częściami z kontrolą SHA-256, ranking jak w runtime/e5_service.py.
// Ten plik nie wysyła opisów wpisów do sieci: sieć służy wyłącznie do pobrania plików wymienionych w MANIFEST.
(function (root) {
  'use strict';
  const REVISION = 'd128750597153bb5987e10b1c3493a34e5a4502a';
  const MANIFEST = Object.freeze({
    id: 'multilingual-e5-base-fp32-d1287505-ort-1.31.1-v1',
    model: 'intfloat/multilingual-e5-base',
    revision: REVISION,
    precision: 'FP32 (pełny model, bez kwantyzacji)',
    runtime: 'onnxruntime-web 1.31.1 (WebGPU lub WebAssembly)',
    tokenizer: '@huggingface/tokenizers 0.2.0',
    chunkSize: 32 * 1024 * 1024,
    files: [
      {
        name: 'model.onnx',
        url: 'https://huggingface.co/intfloat/multilingual-e5-base/resolve/d128750597153bb5987e10b1c3493a34e5a4502a/onnx/model.onnx',
        size: 1110059084,
        sha256: '84a4d426f7e87a6bf5bf195f0bae2c4a7d15f675b23ca96f42fab8326d7a77aa',
        chunks: [
          'bc7e48e7b7615a3af45d22d5836d05105a116afd4a197e57d792e6467229dfe6',
          'b64144337038022161384bfb84cccca10adede71f3f491b5d510eee42b72f7ee',
          'e3f0cc1faeb9bc119c754a0b88731e88931eca7726b5d4c29fc9574862c3f51f',
          'd140796e1960475e27711532f7d00c01af8523ba4b86c9cdfadb99f8dffd81d7',
          '2fca89c17726555078d9cea9b4f71160cf253ab5a37767a5decbfbc6603319ff',
          'c2c483019b5bc794c2f990d6c4dc0742110f4b59bee7f31b05a463527737cadf',
          '5550dd781ccbd0ad163a5ce849191b26a73acf34a27fb5159df8074c303828bd',
          'aa0ea68da6a51cafde649b907606146ca12176117f40f1d5a3850d360ac8ac80',
          '1bc9226029718718f464c398ed8b62187b241bafbfd63de2cd1088f6d78018ba',
          '005cb960bda38aa59e066750194e41fe6faf57a2ea747411254077f3b12db002',
          '439bab36d09892060aab4766c8239f438ea9a0492c7ce8025538a9068a591511',
          'b5fd912498e905f3b75b1e32dd7e888f2e5039072de9754e1e5cc4665cc3a3f9',
          'c7fb72c701eb8f3f9c4215c977e5ccd07fd2781404adf03f26702238f73af59e',
          '350297b26127633d7a0325b5ff2a667121f8ceb3bbf6eec105e2f91140c5f486',
          '863ed6e9e7cf94d451950be4e60c7c7543d6ed2bd7c3802062a010441400755f',
          'cdef5ee1c740593a90905d03a76aa81f16d320a2ee0b1ba3f93eae3abc8a1671',
          '632ca4cd31f30f4de269b4bf89c39ec71aa0dd144205168a90dcadf908062a4b',
          '63ff12de6c609bb0cbd4c187b908325566987e0ae77ba9dc1196c40550d2ea11',
          '0cd1f83007d5e8572e7b80a0f6c5611a5679d78c048c1077c4621c7b29f0b8fe',
          '4f93746c2960a9ae0d3333d63da68251039257aa4bde60223e52c2058a8ff698',
          'cdc03f82d80645f8cc0b53494a61de8be3d92513c973f945770628746ed0994c',
          '6294a34da89142480ca62a2b44039e44508e555cf77aeea8164aae9581a9e5fa',
          '4c93a8ece78be2d94a2b62fc035761744cbd7e917f44632d320c026446fb31db',
          '4202cc5081c58b3a8f7f6a701c44498fdbbf97dcb71c89cc3af821c294f86ce1',
          '11285303e6a387cab9e00b7c9f4c2376e51a0d9438b52ab744941a9dc4c9a507',
          '7af2c69f0b47eb92d5ad6dc2ee4e19245b702e313bada3daf8aed37c3e3ec191',
          'd2b6b8fd4e8fcfb0b8f7de7cf9903977a95a199eaafb8bd991fbc38adf22348a',
          '68d9ee18c607e23b92a13ae6263d0a356cea8a4403828306d8c00494d6a9dbae',
          '111cafa02abaf8f78c9e18d980da5504118192e4f2117e4e79200589196921b7',
          'f81d0afc79b6a543e95b80372f9dfef2b92afa2a51f9fd4f5c0d6a2088d9f4c6',
          'd4615b32637cc6d97acc493fdf8f09b2d4c3133eaa00029ab1c31162ec144fbe',
          '2088c529917cb200dcd4f83574601ec4ce916600c7c3801e125e17a40c7f1da6',
          '57763d0621160ea4cbd660cac966ed4b088b36bc6d8e3c2c57a1bf835783adc9',
          '292c82d2e92cab0bea5d763082ba22d30ddb8eed896a1812c6391c431747e15f'
        ]
      },
      {
        name: 'tokenizer.json',
        url: 'https://huggingface.co/intfloat/multilingual-e5-base/resolve/d128750597153bb5987e10b1c3493a34e5a4502a/onnx/tokenizer.json',
        size: 17082660,
        sha256: '62c24cdc13d4c9952d63718d6c9fa4c287974249e16b7ade6d5a85e7bbb75626',
        chunks: [
          '62c24cdc13d4c9952d63718d6c9fa4c287974249e16b7ade6d5a85e7bbb75626'
        ]
      },
      {
        name: 'tokenizer_config.json',
        url: 'https://huggingface.co/intfloat/multilingual-e5-base/resolve/d128750597153bb5987e10b1c3493a34e5a4502a/onnx/tokenizer_config.json',
        size: 418,
        sha256: 'efb5c0d09722e5fe59a462cd2a9976ee216d55b037597d997cd3fe833216da15',
        chunks: [
          'efb5c0d09722e5fe59a462cd2a9976ee216d55b037597d997cd3fe833216da15'
        ]
      },
      {
        name: 'ort-wasm-simd-threaded.asyncify.wasm',
        url: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.wasm',
        size: 28747738,
        sha256: 'ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec',
        chunks: [
          'ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec'
        ]
      }
    ]
  });
  const CACHE_NAME = 'bilans-e5-model-d1287505';   // NIE zaczyna się od portfel-pro-/bilans-pwa-: przeżywa zmianę wersji programu.
  const VECTOR_DB = 'bilans-e5-vectors-d1287505';
  const MAX_EXAMPLES = 200;
  const MAX_QUERIES = 30;
  const MIN_SCORE = 0.82;   // heurystyka wyszukiwania, NIE skalibrowane prawdopodobieństwo (jak w e5_service.py)
  const MIN_MARGIN = 0.03;
  const MAX_TOKENS = 256;
  const TOTAL_BYTES = MANIFEST.files.reduce((sum, file) => sum + file.size, 0);

  // Opcje manifest/cacheName służą testom jednostkowym (mały sztuczny manifest); aplikacja używa domyślnych.
  const totalOf = manifest => manifest.files.reduce((sum, file) => sum + file.size, 0);
  const fileByName = (name, manifest = MANIFEST) => {
    const file = manifest.files.find(item => item.name === name);
    if (!file) throw new Error(`Nieznany plik modelu: ${name}`);
    return file;
  };
  const chunkRange = (file, index, manifest = MANIFEST) => {
    const start = index * manifest.chunkSize;
    return { start, end: Math.min(file.size, start + manifest.chunkSize) - 1 };
  };
  const keyOrigin = () => (root.location && /^https?:$/.test(root.location.protocol) ? root.location.origin : 'https://bilans.invalid');
  const chunkKey = (file, index, manifest = MANIFEST) => `${keyOrigin()}/__bilans_e5__/${manifest.revision.slice(0, 8)}/${file.name}/${index}`;
  const markerKey = (manifest = MANIFEST) => `${keyOrigin()}/__bilans_e5__/${manifest.revision.slice(0, 8)}/complete.json`;
  const hex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
  const abortError = () => { const error = new Error('Pobieranie anulowane.'); error.name = 'AbortError'; return error; };
  const throwIfAborted = signal => { if (signal?.aborted) throw abortError(); };
  const isAbort = error => error?.name === 'AbortError';

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value >= 1e9) return `${(value / 1e9).toFixed(2).replace('.', ',')} GB`;
    if (value >= 1e6) return `${Math.round(value / 1e6)} MB`;
    if (value >= 1e3) return `${Math.round(value / 1e3)} kB`;
    return `${value} B`;
  }

  async function inspect(cacheStorage = root.caches, { manifest = MANIFEST, cacheName = CACHE_NAME } = {}) {
    const TOTAL_BYTES = totalOf(manifest);
    const all = [];
    for (const file of manifest.files) file.chunks.forEach((_, index) => all.push({ file, index }));
    if (!cacheStorage) return { supported: false, complete: false, downloadedBytes: 0, totalBytes: TOTAL_BYTES, missing: all };
    if (!(await cacheStorage.has(cacheName))) return { supported: true, complete: false, downloadedBytes: 0, totalBytes: TOTAL_BYTES, missing: all };
    const cache = await cacheStorage.open(cacheName);
    const keys = new Set((await cache.keys()).map(request => request.url));
    let downloadedBytes = 0;
    const missing = [];
    for (const item of all) {
      if (keys.has(chunkKey(item.file, item.index, manifest))) {
        const { start, end } = chunkRange(item.file, item.index, manifest);
        downloadedBytes += end - start + 1;
      } else missing.push(item);
    }
    let marker = null;
    if (keys.has(markerKey(manifest))) {
      try { marker = await (await cache.match(markerKey(manifest))).json(); } catch (_) { marker = null; }
    }
    return { supported: true, complete: !missing.length && marker?.id === manifest.id, downloadedBytes, totalBytes: TOTAL_BYTES, missing, marker };
  }

  async function readBody(response, expected, signal, onBytes) {
    const declared = Number(response.headers.get('Content-Length'));
    if (Number.isFinite(declared) && declared > 0 && declared !== expected) throw new Error(`Serwer zwrócił ${declared} B zamiast ${expected} B.`);
    if (!response.body?.getReader) {
      const buffer = new Uint8Array(await response.arrayBuffer());
      if (buffer.byteLength !== expected) throw new Error('Niepełna część pliku.');
      onBytes?.(expected);
      return buffer;
    }
    const target = new Uint8Array(expected);
    const reader = response.body.getReader();
    let offset = 0;
    try {
      for (;;) {
        throwIfAborted(signal);
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.byteLength > expected) throw new Error('Serwer zwrócił więcej danych niż oczekiwano.');
        target.set(value, offset);
        offset += value.byteLength;
        onBytes?.(offset);
      }
    } finally {
      if (offset !== expected) { try { await reader.cancel(); } catch (_) {} }
    }
    if (offset !== expected) throw new Error('Połączenie przerwane w trakcie pobierania części pliku.');
    return target;
  }

  async function fetchChunk(file, index, { fetchImpl, signal, onBytes, manifest }) {
    const { start, end } = chunkRange(file, index, manifest);
    const expected = end - start + 1;
    const response = await fetchImpl(file.url, {
      headers: { Range: `bytes=${start}-${end}` }, signal, cache: 'no-store', credentials: 'omit', mode: 'cors', referrerPolicy: 'no-referrer'
    });
    if (response.status === 206) {
      const range = /bytes (\d+)-(\d+)\/(\d+)/.exec(response.headers.get('Content-Range') || '');
      if (range && (Number(range[1]) !== start || Number(range[2]) !== end || Number(range[3]) !== file.size)) {
        throw new Error('Serwer zwrócił inny fragment pliku niż żądany.');
      }
    } else if (response.status === 200) {
      // Serwer zignorował Range: akceptowalne tylko dla pliku mieszczącego się w jednej części.
      if (file.chunks.length !== 1) { try { await response.body?.cancel(); } catch (_) {} throw new Error('Serwer nie obsługuje pobierania częściami.'); }
    } else {
      throw new Error(`Serwer plików odpowiedział kodem ${response.status}.`);
    }
    return readBody(response, expected, signal, onBytes);
  }

  async function download({ cacheStorage = root.caches, fetchImpl = root.fetch?.bind(root), subtle = root.crypto?.subtle,
    signal, onProgress, retries = 3, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), manifest = MANIFEST, cacheName = CACHE_NAME } = {}) {
    if (!cacheStorage || !fetchImpl || !subtle) throw new Error('Ta przeglądarka nie udostępnia Cache Storage lub WebCrypto (wymagane HTTPS).');
    const options = { manifest, cacheName };
    const state = await inspect(cacheStorage, options);
    if (state.complete) return state;
    const cache = await cacheStorage.open(cacheName);
    let done = state.downloadedBytes;
    const report = (file, extra = 0) => onProgress?.({ downloadedBytes: done + extra, totalBytes: state.totalBytes, file: file.name });
    for (const { file, index } of state.missing) {
      for (let attempt = 0; ; attempt += 1) {
        throwIfAborted(signal);
        try {
          const bytes = await fetchChunk(file, index, { fetchImpl, signal, manifest, onBytes: count => report(file, count) });
          const digest = hex(await subtle.digest('SHA-256', bytes));
          if (digest !== file.chunks[index]) {
            const error = new Error(`Suma kontrolna części ${index + 1}/${file.chunks.length} pliku ${file.name} jest niezgodna.`);
            error.name = 'IntegrityError';
            throw error;
          }
          throwIfAborted(signal);
          await cache.put(chunkKey(file, index, manifest), new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(bytes.byteLength) } }));
          done += bytes.byteLength;
          report(file);
          break;
        } catch (error) {
          if (isAbort(error) || error?.name === 'QuotaExceededError' || attempt >= retries) throw error;
          await wait(1500 * (attempt + 1));
        }
      }
    }
    await cache.put(markerKey(manifest), new Response(JSON.stringify({ id: manifest.id, revision: manifest.revision, completedAt: new Date().toISOString() }), { headers: { 'Content-Type': 'application/json' } }));
    return inspect(cacheStorage, options);
  }

  async function verify({ cacheStorage = root.caches, subtle = root.crypto?.subtle, onProgress, signal, manifest = MANIFEST, cacheName = CACHE_NAME } = {}) {
    const options = { manifest, cacheName };
    const state = await inspect(cacheStorage, options);
    if (!state.downloadedBytes) return { ok: false, bad: [], state };
    const cache = await cacheStorage.open(cacheName);
    const bad = [];
    let checked = 0;
    for (const file of manifest.files) {
      for (let index = 0; index < file.chunks.length; index += 1) {
        throwIfAborted(signal);
        const response = await cache.match(chunkKey(file, index, manifest));
        if (!response) continue;
        const bytes = await response.arrayBuffer();
        checked += bytes.byteLength;
        if (hex(await subtle.digest('SHA-256', bytes)) !== file.chunks[index]) {
          bad.push(`${file.name}#${index + 1}`);
          await cache.delete(chunkKey(file, index, manifest));
          await cache.delete(markerKey(manifest));
        }
        onProgress?.({ checkedBytes: checked, totalBytes: state.downloadedBytes });
      }
    }
    const after = await inspect(cacheStorage, options);
    return { ok: !bad.length && after.complete, bad, state: after };
  }

  async function readFile(name, { cacheStorage = root.caches, onProgress, manifest = MANIFEST, cacheName = CACHE_NAME } = {}) {
    const file = fileByName(name, manifest);
    const cache = await cacheStorage.open(cacheName);
    const target = new Uint8Array(file.size);   // przy braku RAM: RangeError (obsługiwany wyżej)
    for (let index = 0; index < file.chunks.length; index += 1) {
      const response = await cache.match(chunkKey(file, index, manifest));
      if (!response) throw new Error(`Brak części ${index + 1}/${file.chunks.length} pliku ${file.name}. Pobierz model ponownie (wznowienie).`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const { start, end } = chunkRange(file, index, manifest);
      if (bytes.byteLength !== end - start + 1) throw new Error(`Uszkodzona część pliku ${file.name}. Użyj „Sprawdź kompletność plików”.`);
      target.set(bytes, start);
      onProgress?.({ loadedBytes: end + 1, totalBytes: file.size, file: name });
    }
    return target;
  }

  async function remove({ cacheStorage = root.caches, indexedDB = root.indexedDB, cacheName = CACHE_NAME } = {}) {
    if (cacheStorage) await cacheStorage.delete(cacheName);
    if (indexedDB) await new Promise(resolve => {
      const request = indexedDB.deleteDatabase(VECTOR_DB);
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    });
  }

  function validateRequest(queries, examples) {
    if (!Array.isArray(queries) || queries.length < 1 || queries.length > MAX_QUERIES) throw new Error('Dozwolone 1–30 pozycji.');
    if (!Array.isArray(examples) || examples.length < 1 || examples.length > MAX_EXAMPLES) throw new Error('Dozwolone 1–200 przykładów.');
    for (const item of [...queries, ...examples]) {
      if (!item || typeof item.text !== 'string' || item.text.trim().length < 1 || item.text.trim().length > 512) throw new Error('Opis musi mieć 1–512 znaków.');
      if (!['', undefined, 'wydatek', 'przychód'].includes(item.entryType)) throw new Error('Niepoprawny typ wpisu.');
      if (!['', undefined, 'firmowe', 'domowe', 'nieokreślone'].includes(item.scope)) throw new Error('Niepoprawny rodzaj wpisu.');
    }
    for (const item of examples) if (typeof item.category !== 'string' || item.category.length < 1 || item.category.length > 120) throw new Error('Niepoprawna kategoria.');
  }

  // Port 1:1 z runtime/e5_service.py: rank_suggestions (te same progi i zasady wstrzymania się).
  function rankSuggestions(queries, examples, scores) {
    return queries.map((query, row) => {
      const candidates = examples.map((example, column) => [Number(scores[row][column]), example])
        .filter(([, example]) => !(query.entryType && example.entryType && query.entryType !== example.entryType)
          && !(['firmowe', 'domowe'].includes(query.scope) && ['firmowe', 'domowe'].includes(example.scope) && query.scope !== example.scope))
        .sort((a, b) => b[0] - a[0]);
      const suggestion = {};
      for (const field of ['category', 'scope']) {
        const valid = candidates.filter(([, example]) => ![undefined, null, '', 'Inne', 'nieokreślone'].includes(example[field]));
        if (!valid.length) continue;
        const [score, best] = valid[0];
        const competing = candidates.filter(([, example]) => example[field] !== best[field]).reduce((max, [value]) => Math.max(max, value), -1);
        if (score >= MIN_SCORE && score - competing >= MIN_MARGIN) suggestion[field] = { value: best[field], example: best.text, score: Math.round(score * 1e4) / 1e4 };
      }
      return suggestion;
    });
  }

  // Tokenizacja jak w e5_service.py: „query: ” po obu stronach, max 256 tokenów, pad_id=1.
  function buildBatch(tokenizer, texts) {
    const encoded = texts.map(text => {
      const ids = Array.from(tokenizer.encode(`query: ${text}`).ids, Number);
      return ids.length > MAX_TOKENS ? [...ids.slice(0, MAX_TOKENS - 1), ids[ids.length - 1]] : ids;
    });
    const sequence = Math.max(...encoded.map(ids => ids.length));
    const ids = new BigInt64Array(texts.length * sequence).fill(1n);
    const mask = new BigInt64Array(texts.length * sequence);
    encoded.forEach((row, b) => row.forEach((id, t) => { ids[b * sequence + t] = BigInt(id); mask[b * sequence + t] = 1n; }));
    return { ids, mask, batch: texts.length, sequence };
  }

  function meanPool(hidden, batch, sequence, dims, mask) {
    const vectors = [];
    for (let b = 0; b < batch; b += 1) {
      const vector = new Float32Array(dims);
      let count = 0;
      for (let t = 0; t < sequence; t += 1) {
        if (!mask[b * sequence + t]) continue;
        count += 1;
        const offset = (b * sequence + t) * dims;
        for (let d = 0; d < dims; d += 1) vector[d] += hidden[offset + d];
      }
      let norm = 0;
      for (let d = 0; d < dims; d += 1) { vector[d] /= Math.max(count, 1); norm += vector[d] * vector[d]; }
      norm = Math.max(Math.sqrt(norm), 1e-12);
      for (let d = 0; d < dims; d += 1) vector[d] /= norm;
      vectors.push(vector);
    }
    return vectors;
  }

  const dot = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i]; return sum; };

  root.BilansE5Core = Object.freeze({
    MANIFEST, CACHE_NAME, VECTOR_DB, TOTAL_BYTES, MAX_EXAMPLES, MAX_QUERIES, MIN_SCORE, MIN_MARGIN,
    formatBytes, inspect, download, verify, readFile, remove, validateRequest, rankSuggestions, buildBatch, meanPool, dot,
    chunkRange, chunkKey
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
