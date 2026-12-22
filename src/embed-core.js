// Bilans — wspólny rdzeń modelu znaczeniowego EmbeddingGemma 2 w przeglądarce (strona i Web Worker).
// Przypięta rewizja modelu i runtime, pobieranie częściami 32 MiB z kontrolą SHA-256 każdej części.
// Ten plik nie wysyła opisów wpisów do sieci: sieć służy wyłącznie do pobrania plików wymienionych w MANIFESTS.
(function (root) {
  'use strict';
  const REVISION = 'daa72c51243991dfcaf9f9137d2c573d8f7790c0';
  // Pełna precyzja (FP32) to domyślny wybór. FP16 (połowa rozmiaru) tylko wtedy, gdy urządzenie nie ma dość RAM
  // (wg karty modelu najgorsze podobieństwo kosinusowe do FP32: 0,9997; w naszej ocenie wyniki identyczne).
  const FILES = {
    fp32: [
      {
        name: 'model.onnx',
        url: 'https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/resolve/daa72c51243991dfcaf9f9137d2c573d8f7790c0/onnx/model.onnx',
        size: 421421,
        sha256: 'bc47de15f81208a5c99e5ab10f746d5e33b51ea228b7dc0bef9c133a94f1c1c3',
        chunks: [
          'bc47de15f81208a5c99e5ab10f746d5e33b51ea228b7dc0bef9c133a94f1c1c3'
        ]
      },
      {
        name: 'model.onnx_data',
        url: 'https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/resolve/daa72c51243991dfcaf9f9137d2c573d8f7790c0/onnx/model.onnx_data',
        size: 1084170240,
        sha256: '9fd452bfc6916e5a92f080f8dada35598ca4512b21c65897d4c5974d5f9630a2',
        chunks: [
          '061c17924b057843cf2fad02a6769afb44ed16b80c15fa39c622900ccd0afe42',
          '8bb902f385f22ca012200c28b09446a6a558e67bec70593f2916ed73cbc462a7',
          '47bcc53d93b1ee22493d2e860890460c4638e1a6e8da2a1a56b4c683723420ca',
          '977ef26a35125bbcb8934ce0a9c159074721a96b132f354685bc8f049977fb3a',
          '6c66d986d71c95cc7e4855a941a11281d584f95b28ae9f024cb58471bd9a6bba',
          '27dc4912028757bd6f171b2d72ca752a3ad965b0a4bcf0459fec6edc612571ae',
          'b47c372ea424f7229ec6e4cae9d71b9f60c5f15dc3b0fa679a963ae009799658',
          '5ee83dad0a304e38d6c7aaed619e7bf59ea71bcfbd699452c468940e581919d6',
          'd81bae6fbcb540282382d1ba38a11c82bf14b3338612fb6e97b6d4210366b643',
          '94978e6f0ecf09006f870bd98c5b5f5b85bc3dc0e12f4bcde29d19d7e555d34a',
          '28e6000a604a9095153a9e5445153e6ebe5df5bccbaca1e2d2ccfa8420d8b621',
          '7abc04d1b473d18248f7135b05fefb69b2c95fc889723fa28371c30875288418',
          'b7a208c42b889a3278aa59b17541cfd6569666f9fa2a5b02a1de7503bb1ed2ed',
          '5ebac34487c2b69648913a966970910b3b4c7bb987b267f7703d0b7c356d6dc4',
          '925acdca0ddb84877a3d936d64167678b4cba8e610a5da1921e3d60aa70e1520',
          '7346d795ab167cec2940e4bb6179cc06750b809b73551c5aae64c20d98b1daad',
          '169257c0643e072bf22361305ed2a238587169256e6d9c8609df3f4258ac33eb',
          'a536f57c24c23de1a962f1de3d84a89cb1e70021fdca55945e89c57339841b53',
          '7a514e618b265efdd5c0e80a2b79dfd0ad5f0c8c6f93755f121598fd9063ad8e',
          'd8afd8750e120b13a44881388fe900c8872b027df98ec794104ba4fa8254a1c7',
          'ba1b252af47913bed986ee1a944d97b4e9fb7e41f09866420b194a4c7a3fca5b',
          '1fe00951bee5740ee07156793abe891a8235e3645ab28496be23cc36891c71ec',
          '4903b4a5501e458e313c9812e45acc9b1c0abee60f9761f0eed63369d8b7f0ce',
          'e3d366a52b45a023142ba927526428fc953b6a50baac830aa8745211475fe4ab',
          '2e4455278bd266070675c4ead59c692984b36f96c14ad16c80e24c2a44b20aae',
          'ccc0bb93e51054bc00e3ca5479e7cbf2bfecd8cb9a052bf507f8c6d63796eb18',
          '16606d636e2ed7854a41709ca7354374b881cb16528fe58e97eb09de9c4ec559',
          '106cd5709deec5b433324d01dd1784ff80e2e88f5a9549137ef4a4a21648ee25',
          '36a3484211261a72292b4d38a7267ad477b9673ce0273c7581da4732f0f63fd0',
          'e2f1f668e50d4ce965f7d6e4404f23320eb0674237cee3740e4125ed429d6874',
          'ee8ace6b8f2e9cf24f6eebf68e23fe28fdd2c55bfb2a5a962ef85a2ad7d352c4',
          '6eb452aeafbc985a2f62a3e2c3cfcc1038487011a1bda05e0ecdc4fb965b5292',
          '09ce71b4f2a57a84d7c6e6fa9fdc53f5a1f44ecd5b84f4b2a37fccb00841fbea'
        ]
      },
      {
        name: 'tokenizer.json',
        url: 'https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/resolve/daa72c51243991dfcaf9f9137d2c573d8f7790c0/tokenizer.json',
        size: 32170510,
        sha256: '4d777ef5bdc1aa36227abdfb77c3e49e7b9c892d16e1b6bda41c393504828be4',
        chunks: [
          '4d777ef5bdc1aa36227abdfb77c3e49e7b9c892d16e1b6bda41c393504828be4'
        ]
      },
      {
        name: 'tokenizer_config.json',
        url: 'https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/resolve/daa72c51243991dfcaf9f9137d2c573d8f7790c0/tokenizer_config.json',
        size: 1599,
        sha256: '17bd5d6e9364ca49a534e1502076593317c298d4a663623091ed45388f004874',
        chunks: [
          '17bd5d6e9364ca49a534e1502076593317c298d4a663623091ed45388f004874'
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
    ],
    fp16: [
      {
        name: 'model_fp16.onnx',
        url: 'https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/resolve/daa72c51243991dfcaf9f9137d2c573d8f7790c0/onnx/model_fp16.onnx',
        size: 425780,
        sha256: 'a49e227d7e0e5f4ee606d79879d084264366367bc6318f344ab179e35d4fd6a4',
        chunks: [
          'a49e227d7e0e5f4ee606d79879d084264366367bc6318f344ab179e35d4fd6a4'
        ]
      },
      {
        name: 'model_fp16.onnx_data',
        url: 'https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/resolve/daa72c51243991dfcaf9f9137d2c573d8f7790c0/onnx/model_fp16.onnx_data',
        size: 542085120,
        sha256: 'b9dbe09415d77c8686ba6e216a244086f4ada1608238c13f2bfaa587ba627207',
        chunks: [
          '733b353043a57765a89ebf55868ea147861fdb159aa5ba7f21b194da1ab5dd05',
          'b91d32f4ba4b3c8809025a6514683283ae9f849d95ccc1b6c24a4e4ae327a623',
          '0404dfd4075669fac0a85f6eabd6c2cef9b9458978ad7081e59064d174b22e03',
          'd6dd3ce760c82ffe46fba7796abab8b910cb976630876008364a342ff5548cc1',
          '174304227bc4846b392cbad7ee4be2f9a71c7d1cb78450d53381e48824ad3409',
          '109bb01d18239635985435f69728cc0cddd0f091823f916dc916ea41fd90bfb2',
          '61cb26a3ac6fdf3874fe64635d8b2648bd97e1a27a5bd7423f696a8f984b2ccb',
          '4f8895b79d7030c35045bbc72260533b33e1cf8f81f1c7fa876bc3d1990cfcb0',
          'c3cdc1cbb1b785c9f83dceb4b2d18bc3c6cb8160724baaf653bccf3efa8f7339',
          '37bf0affcf5b075f261be1dad3aaf3abd74bcfd8d9809dd5d5c2520998938bb2',
          '2a214117c76588ef8061660b6113133b5f55c99614e2785540b43071e34f1190',
          'a0b8869cb341a76270479296085661859c9136f35a9a531beac84b0163388a37',
          'f30540b8bdefe9f2fa4b1203a3e56e9fe4d44bb97a31e7f6658358ea051d71b8',
          '77a2bf4352f8097f8ce3632400084927621ae5e095638fa8760d80ed724baf4e',
          'a345636500dd0bc997152f0ab01c6f717b4bf5575cb1c4c1c2264c09e6d4f32f',
          '33be4a47860f23bfde3c83aed75922951100996c7d9aadcfae1ad294ee3c7a5d',
          '58ab224675a5c2eff1657411e86a6b8496d1df75cad41e0344d082b317c2a2bd'
        ]
      },
      {
        name: 'tokenizer.json',
        url: 'https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/resolve/daa72c51243991dfcaf9f9137d2c573d8f7790c0/tokenizer.json',
        size: 32170510,
        sha256: '4d777ef5bdc1aa36227abdfb77c3e49e7b9c892d16e1b6bda41c393504828be4',
        chunks: [
          '4d777ef5bdc1aa36227abdfb77c3e49e7b9c892d16e1b6bda41c393504828be4'
        ]
      },
      {
        name: 'tokenizer_config.json',
        url: 'https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/resolve/daa72c51243991dfcaf9f9137d2c573d8f7790c0/tokenizer_config.json',
        size: 1599,
        sha256: '17bd5d6e9364ca49a534e1502076593317c298d4a663623091ed45388f004874',
        chunks: [
          '17bd5d6e9364ca49a534e1502076593317c298d4a663623091ed45388f004874'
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
  };
  const variantInfo = {
    fp32: { label: 'FP32 – pełna precyzja', onnx: 'model.onnx', data: 'model.onnx_data', minMemoryGb: 8 },
    // q8 (model_quantized) odrzucony: onnxruntime-web 1.31.1 nie ma operatora GatherBlockQuantized (sprawdzone w Chrome).
    fp16: { label: 'FP16 – połowa precyzji (dla telefonów z mniejszą pamięcią RAM)', onnx: 'model_fp16.onnx', data: 'model_fp16.onnx_data', minMemoryGb: 3 }
  };
  const MANIFESTS = Object.freeze(Object.fromEntries(Object.entries(FILES).map(([variant, files]) => [variant, Object.freeze({
    id: 'embeddinggemma-2-' + variant + '-' + REVISION.slice(0, 8) + '-ort-1.31.1-v1',
    variant,
    model: 'google/embeddinggemma-2 (ONNX: onnx-community/embeddinggemma-2-ONNX)',
    license: 'Apache 2.0',
    revision: REVISION,
    precision: variantInfo[variant].label,
    onnxFile: variantInfo[variant].onnx,
    dataFile: variantInfo[variant].data,
    minMemoryGb: variantInfo[variant].minMemoryGb,
    runtime: 'onnxruntime-web 1.31.1 (WebGPU lub WebAssembly)',
    tokenizer: '@huggingface/tokenizers 0.2.0',
    chunkSize: 32 * 1024 * 1024,
    files
  })])));
  const MANIFEST = MANIFESTS.fp32;
  const CACHE_NAME = 'bilans-embed-model-daa72c51';   // NIE zaczyna się od portfel-pro-/bilans-pwa-: przeżywa zmianę wersji programu.
  // Stary model E5 (wersje 161–163). Usuwany wyłącznie po potwierdzeniu użytkownika.
  const LEGACY_E5 = Object.freeze({ cacheName: 'bilans-e5-model-d1287505', vectorDb: 'bilans-e5-vectors-d1287505', approxBytes: 1160000000 });
  // Polecenie zadania z karty modelu: zadanie symetryczne „podobieństwo zdań” – ten sam prefiks po obu stronach.
  // W ocenie na polskich opisach dało najlepszy łączny wynik (kategorie, sklepy, wyszukiwanie, duplikaty).
  const PROMPT = 'task: sentence similarity | query: ';
  const DIMENSIONS = 768;
  const MAX_EXAMPLES = 200;
  const MAX_QUERIES = 30;
  const MAX_TEXTS = 64;
  // Progi z oceny tools/ocena_modeli.mjs (heurystyki, NIE skalibrowane prawdopodobieństwa).
  const MIN_SCORE = 0.85;     // podpowiedź kategorii: ok. 76% pokrycia przy ~94% trafności
  const MIN_MARGIN = 0.02;
  const MAX_TOKENS = 256;
  const PAD_ID = 0;

  // Opcje manifest/cacheName służą testom jednostkowym (mały sztuczny manifest); aplikacja używa domyślnych.
  const totalOf = manifest => manifest.files.reduce((sum, file) => sum + file.size, 0);
  const TOTAL_BYTES = totalOf(MANIFEST);
  const fileByName = (name, manifest = MANIFEST) => {
    const file = manifest.files.find(item => item.name === name);
    if (!file) throw new Error('Nieznany plik modelu: ' + name);
    return file;
  };
  const chunkRange = (file, index, manifest = MANIFEST) => {
    const start = index * manifest.chunkSize;
    return { start, end: Math.min(file.size, start + manifest.chunkSize) - 1 };
  };
  const keyOrigin = () => (root.location && /^https?:$/.test(root.location.protocol) ? root.location.origin : 'https://bilans.invalid');
  // Wspólne pliki (słownik, runtime) mają ten sam klucz w obu wariantach – nie są pobierane dwa razy.
  const chunkKey = (file, index, manifest = MANIFEST) => keyOrigin() + '/__bilans_embed__/' + manifest.revision.slice(0, 8) + '/' + file.name + '/' + index;
  const markerKey = (manifest = MANIFEST) => keyOrigin() + '/__bilans_embed__/' + manifest.revision.slice(0, 8) + '/complete-' + manifest.variant + '.json';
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
      if (offset !== expected) { try { await reader.cancel(); } catch (error) { console.debug('[embed-core:readBody]', error?.message || error); } }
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
      if (file.chunks.length !== 1) { try { await response.body?.cancel(); } catch (error) { console.debug('[embed-core:fetchChunk]', error?.message || error); } throw new Error('Serwer nie obsługuje pobierania częściami.'); }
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

  async function remove({ cacheStorage = root.caches, cacheName = CACHE_NAME } = {}) {
    if (cacheStorage) await cacheStorage.delete(cacheName);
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

  function validateTexts(texts) {
    if (!Array.isArray(texts) || texts.length < 1 || texts.length > MAX_TEXTS) throw new Error('Dozwolone 1–64 teksty w jednym zapytaniu.');
    for (const text of texts) if (typeof text !== 'string' || text.trim().length < 1 || text.length > 512) throw new Error('Tekst musi mieć 1–512 znaków.');
  }

  // Ranking podpowiedzi kategorii i rodzaju na podstawie gotowej macierzy podobieństw (te same zasady wstrzymania się
  // dla komputera i telefonu, bo liczone są w przeglądarce z wektorów z obu źródeł).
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

  // Tokenizacja jak w runtime/embed_service.py: prefiks zadania, <bos> … <eos>, max 256 tokenów
  // (przy obcinaniu zostaje końcowe <eos>), dopełnienie z prawej tokenem <pad> (id 0).
  function buildBatch(tokenizer, texts) {
    const encoded = texts.map(text => {
      const ids = Array.from(tokenizer.encode(PROMPT + text).ids, Number);
      return ids.length > MAX_TOKENS ? [...ids.slice(0, MAX_TOKENS - 1), ids[ids.length - 1]] : ids;
    });
    const sequence = Math.max(...encoded.map(ids => ids.length));
    const ids = new BigInt64Array(texts.length * sequence).fill(BigInt(PAD_ID));
    const mask = new BigInt64Array(texts.length * sequence);
    encoded.forEach((row, b) => row.forEach((id, t) => { ids[b * sequence + t] = BigInt(id); mask[b * sequence + t] = 1n; }));
    return { ids, mask, batch: texts.length, sequence };
  }

  // Model zwraca już uśrednione wektory (sentence_embedding); normalizujemy L2 dla pewności.
  function splitAndNormalize(data, batch, dims = DIMENSIONS) {
    const vectors = [];
    for (let b = 0; b < batch; b += 1) {
      const vector = Float32Array.from(data.subarray ? data.subarray(b * dims, (b + 1) * dims) : data.slice(b * dims, (b + 1) * dims));
      let norm = 0;
      for (let d = 0; d < dims; d += 1) norm += vector[d] * vector[d];
      norm = Math.max(Math.sqrt(norm), 1e-12);
      for (let d = 0; d < dims; d += 1) vector[d] /= norm;
      vectors.push(vector);
    }
    return vectors;
  }

  const dot = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i]; return sum; };

  // Wariant modelu dla urządzenia: FP32, gdy przeglądarka potwierdza ≥ 8 GB RAM; FP16 przy mniejszej
  // lub nieznanej pamięci (Safari, Firefox nie podają). Użytkownik może wymusić FP32 w ustawieniach.
  function chooseVariant(deviceMemory, preference = 'auto') {
    if (preference === 'fp32' || preference === 'fp16') return preference;
    const memory = Number(deviceMemory);
    return memory >= variantInfo.fp32.minMemoryGb ? 'fp32' : 'fp16';
  }

  async function inspectLegacy(cacheStorage = root.caches) {
    try { return Boolean(cacheStorage && await cacheStorage.has(LEGACY_E5.cacheName)); } catch (_) { return false; }
  }

  async function removeLegacy({ cacheStorage = root.caches, indexedDB = root.indexedDB } = {}) {
    if (cacheStorage) await cacheStorage.delete(LEGACY_E5.cacheName);
    if (indexedDB) await new Promise(resolve => {
      const request = indexedDB.deleteDatabase(LEGACY_E5.vectorDb);
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    });
  }

  root.BilansEmbedCore = Object.freeze({
    MANIFEST, MANIFESTS, CACHE_NAME, LEGACY_E5, TOTAL_BYTES, PROMPT, DIMENSIONS, MAX_EXAMPLES, MAX_QUERIES, MAX_TEXTS, MIN_SCORE, MIN_MARGIN,
    formatBytes, inspect, download, verify, readFile, remove, validateRequest, validateTexts, rankSuggestions, buildBatch, splitAndNormalize, dot,
    chooseVariant, inspectLegacy, removeLegacy, chunkRange, chunkKey, totalOf
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
