// Model znaczeniowy EmbeddingGemma 2 – wspólne źródło wektorów dla podpowiedzi kategorii, dopasowania
// sklepów i magazynu, wyszukiwania po znaczeniu i wykrywania duplikatów. Dwie drogi, obie bez chmury:
// 1) komputer: usługa uruchamiana przez URUCHOM.cmd (same-origin /api/embed, tylko 127.0.0.1),
// 2) telefon / GitHub Pages / każda przeglądarka: model pobrany na żądanie do Cache Storage urządzenia
//    i liczony w Web Workerze (src/embed-worker.js).
// Bez modelu program działa normalnie (parser i dopasowanie tekstowe).
(() => {
  const key = 'bilans-embed-enabled-v1';
  const backendKey = 'bilans-embed-backend-v1';
  const variantKey = 'bilans-embed-variant-v1';
  const installedKey = 'bilans-embed-browser-installed-v1';
  const loadingKey = 'bilans-embed-browser-loading-v1';
  const crashKey = 'bilans-embed-browser-crash-v1';
  const WORKER_URL = './src/embed-worker.js?v=3.0-2312260913';
  const isNativeApp = Boolean(window.BilansNativeExport || window.Capacitor?.isNativePlatform?.());
  const local = !isNativeApp && ['127.0.0.1', 'localhost'].includes(location.hostname) && location.protocol === 'http:';
  const core = window.BilansEmbedCore;
  const nav = globalThis.navigator || {};
  const fmt = bytes => (core ? core.formatBytes(bytes) : bytes + ' B');
  const store = {
    get: name => { try { return localStorage.getItem(name); } catch (_) { return null; } },
    set: (name, value) => { try { localStorage.setItem(name, String(value)); } catch (error) { console.debug('[embed:store]', error?.message || error); } },
    remove: name => { try { localStorage.removeItem(name); } catch (error) { console.debug('[embed:store]', error?.message || error); } }
  };
  const byId = id => document.getElementById(id);
  const on = (id, type, handler) => { const target = byId(id); if (target && typeof target.addEventListener === 'function') target.addEventListener(type, handler); };

  // Migracja ustawień z wersji 161–163 (E5): włącznik i tryb obliczeń przechodzą na nowy model.
  // Pobrany stary model NIE jest usuwany automatycznie – użytkownik dostaje przycisk z potwierdzeniem.
  (function migrateLegacySettings() {
    const oldEnabled = store.get('bilans-e5-enabled-v1');
    if (oldEnabled !== null && store.get(key) === null) store.set(key, oldEnabled);
    const oldBackend = store.get('bilans-e5-backend-v1');
    if (oldBackend !== null && store.get(backendKey) === null) store.set(backendKey, oldBackend);
    for (const name of ['bilans-e5-enabled-v1', 'bilans-e5-backend-v1', 'bilans-e5-browser-installed-v1', 'bilans-e5-browser-loading-v1', 'bilans-e5-browser-crash-v1']) store.remove(name);
  })();

  let activeController = null;
  let generation = 0;
  let worker = null;
  let loadPromise = null;
  let loadInfo = null;
  let loadCallbacks = null;
  let jobSeq = 0;
  let activeJob = null;
  const pending = new Map();
  let downloadController = null;
  let busy = '';
  let desktopInfo = null;        // odpowiedź /api/embed/status (komputer)
  let desktopChecked = false;
  let desktopCheckedAt = 0;
  let desktopStatusPromise = null;

  const preferredVariant = () => store.get(variantKey) || 'auto';
  const currentVariant = () => (core ? core.chooseVariant(nav.deviceMemory, preferredVariant()) : 'fp32');
  const manifest = () => core?.MANIFESTS[currentVariant()];
  let browserInstalled = !!core && store.get(installedKey) === manifest()?.id;

  if (store.get(loadingKey)) { store.set(crashKey, store.get(loadingKey)); store.remove(loadingKey); }

  const browserAvailable = () => !!core && browserInstalled;
  const enabled = () => {
    try { return (local || browserAvailable()) && localStorage.getItem(key) !== 'false'; } catch (_) { return false; }
  };
  const status = text => {
    for (const id of ['embedStatus']) {
      const target = byId(id);
      if (target) target.textContent = text;
    }
  };
  const modelStatus = text => { const target = byId('embedModelStatus'); if (target) target.textContent = text; };
  const askConfirm = text => (window.PortfelDialog?.confirm ? window.PortfelDialog.confirm(text) : Promise.resolve(false));
  const isIos = () => /iPad|iPhone|iPod/.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  const NAME = 'EmbeddingGemma 2';

  // Uczciwa kontrola RAM: FP32 (1,08 GB wag + kopia robocza ONNX Runtime, ok. 3 GB wolnej pamięci przy wczytywaniu)
  // tylko gdy przeglądarka potwierdza ≥ 8 GB. Przy mniejszej lub nieznanej pamięci – wariant FP16 (542 MB wag).
  // Poniżej 3 GB zgłoszonego RAM model w przeglądarce jest wyłączony.
  function memoryNote() {
    const memory = Number(nav.deviceMemory);
    const variant = currentVariant();
    const reported = memory ? 'zgłasza ok. ' + String(memory).replace('.', ',') + ' GB RAM' : 'nie podaje ilości pamięci RAM';
    if (variant === 'fp16' && memory && memory < 3) {
      return { block: true, text: 'Model w przeglądarce jest na tym urządzeniu wyłączony: przeglądarka ' + reported + ', a nawet wariant oszczędny potrzebuje ok. 1,5 GB wolnej pamięci. Program działa na parserze i dopasowaniu tekstowym.' };
    }
    if (variant === 'fp16' && preferredVariant() === 'auto') {
      return { block: false, text: 'Przeglądarka ' + reported + ', więc wybrano wariant FP16 (połowa precyzji, ' + fmt(core.totalOf(core.MANIFESTS.fp16)) + '). Pełna precyzja FP32 wymaga potwierdzonych 8 GB RAM – możesz ją wymusić niżej na własne ryzyko.' };
    }
    if (variant === 'fp32' && !(memory >= 8)) {
      return { block: false, text: 'Wymuszono FP32 mimo że przeglądarka ' + reported + '. Przy braku pamięci karta może zostać zamknięta – program to wykryje i zaproponuje wariant FP16.' };
    }
    return { block: false, text: '' };
  }

  const friendly = error => {
    if (error?.code === 'memory') return 'za mało pamięci RAM, aby wczytać model (' + (currentVariant() === 'fp32' ? 'FP32: ok. 3 GB wolnej pamięci' : 'FP16: ok. 1,5 GB wolnej pamięci') + '). Zamknij inne aplikacje albo wybierz wariant FP16. Parser działa normalnie.';
    if (error?.code === 'crash') return 'przeglądarka zatrzymała moduł modelu podczas pracy (najczęściej brak pamięci RAM' + (isIos() ? ' – limit karty Safari na iPhonie/iPadzie' : '') + '). Parser działa normalnie' + (currentVariant() === 'fp32' ? '; spróbuj wariantu FP16 w Ustawieniach.' : '.');
    if (error?.code === 'lowram') return error.message;
    return error?.message || 'nieznany błąd modułu modelu.';
  };

  const cancel = () => {
    ++generation;
    if (activeController) activeController.abort();
    activeController = null;
    if (activeJob !== null && worker) worker.postMessage({ type: 'cancel', id: activeJob });
    activeJob = null;
  };

  // ---------- komputer: lokalna usługa ----------
  async function desktopStatus() {
    if (!local) return null;
    if (desktopChecked && (desktopInfo || Date.now() - desktopCheckedAt < 60000)) return desktopInfo;
    if (desktopStatusPromise) return desktopStatusPromise;
    desktopStatusPromise = (async () => {
      try {
        const response = await fetch('/api/embed/status', { cache: 'no-store', credentials: 'same-origin' });
        desktopInfo = response.ok ? await response.json() : null;
        if (desktopInfo && !(desktopInfo.available && desktopInfo.token)) desktopInfo = null;
      } catch (_) { desktopInfo = null; }
      desktopChecked = true;
      desktopCheckedAt = Date.now();
      desktopStatusPromise = null;
      return desktopInfo;
    })();
    return desktopStatusPromise;
  }

  function decodeVectors(list) {
    return list.map(text => {
      const binary = atob(text);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return new Float32Array(bytes.buffer);
    });
  }

  async function embedViaApi(texts, signal) {
    const info = await desktopStatus();
    if (!info) throw Object.assign(new Error('Usługa modelu na komputerze jest niedostępna (uruchom program przez URUCHOM.cmd i pobierz model).'), { code: 'noapi' });
    const response = await fetch('/api/embed/vectors', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
      headers: { 'Content-Type': 'application/json', 'X-Bilans-Token': info.token },
      body: JSON.stringify({ texts })
    });
    const payload = await response.json();
    if (!response.ok) {
      if (response.status === 403) desktopChecked = false;
      throw Object.assign(new Error(payload.error || 'Usługa modelu jest chwilowo niedostępna.'), { code: 'api' });
    }
    if (!Array.isArray(payload.vectors) || payload.vectors.length !== texts.length) throw new Error('Niepoprawna odpowiedź usługi modelu.');
    return { vectors: decodeVectors(payload.vectors), modelId: payload.model };
  }

  // ---------- przeglądarka: Web Worker ----------
  function terminateWorker(reason) {
    if (worker) { try { worker.terminate(); } catch (error) { console.debug('[embed:terminateWorker]', error?.message || error); } }
    worker = null;
    loadPromise = null;
    loadInfo = null;
    const error = reason || Object.assign(new Error('Moduł modelu został zatrzymany.'), { code: 'stopped' });
    if (loadCallbacks) { loadCallbacks.reject(error); loadCallbacks = null; }
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  }

  function handleWorkerMessage({ data }) {
    if (!data) return;
    if (data.type === 'progress') {
      if (data.stage === 'embed') return;
      modelStatus(data.text);
      if (busy === 'load-auto') status(NAME + ': ' + data.text);
      return;
    }
    if (data.type === 'loaded') { if (loadCallbacks) { loadCallbacks.resolve(data); loadCallbacks = null; } return; }
    if (data.type === 'error' && data.request === 'load') {
      if (loadCallbacks) { loadCallbacks.reject(Object.assign(new Error(data.message), { code: data.code })); loadCallbacks = null; }
      return;
    }
    const job = pending.get(data.id);
    if (!job) return;
    pending.delete(data.id);
    if (data.type === 'error') job.reject(Object.assign(new Error(data.message), { code: data.code }));
    else job.resolve(data);
  }

  function ensureLoaded() {
    if (loadPromise) return loadPromise;
    const note = memoryNote();
    if (note.block) return Promise.reject(Object.assign(new Error(note.text), { code: 'lowram' }));
    loadPromise = new Promise((resolve, reject) => {
      loadCallbacks = { resolve, reject };
      try {
        worker = new Worker(new URL(WORKER_URL, document.baseURI || location.href), { type: 'module', name: 'bilans-embed' });
      } catch (error) {
        reject(Object.assign(new Error('Ta przeglądarka nie uruchamia modułowych Web Workerów (' + error.message + '). Zaktualizuj przeglądarkę.'), { code: 'worker' }));
        return;
      }
      worker.addEventListener('message', handleWorkerMessage);
      worker.addEventListener('error', event => {
        event.preventDefault?.();
        const started = !!loadInfo;
        terminateWorker(Object.assign(new Error(started ? 'Moduł modelu przestał działać.' : 'Nie udało się uruchomić modułu modelu: ' + (event.message || 'błąd ładowania plików programu') + '.'), { code: started ? 'crash' : 'worker' }));
      });
      store.set(loadingKey, new Date().toISOString());
      worker.postMessage({ type: 'load', preference: store.get(backendKey) || 'auto', variant: currentVariant() });
    }).then(info => {
      store.remove(loadingKey);
      store.remove(crashKey);
      loadInfo = info;
      return info;
    }, error => {
      store.remove(loadingKey);
      terminateWorker(error);
      throw error;
    });
    return loadPromise;
  }

  function callWorker(message, timeoutMs) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(message.id);
        worker?.postMessage({ type: 'cancel', id: message.id });
        reject(Object.assign(new Error('przekroczono czas obliczeń.'), { code: 'timeout' }));
      }, timeoutMs);
      pending.set(message.id, {
        resolve: value => { clearTimeout(timer); resolve(value); },
        reject: error => { clearTimeout(timer); reject(error); }
      });
      worker.postMessage(message);
    });
  }

  async function embedViaBrowser(texts, { autoLoad }) {
    if (!loadInfo) {
      if (!autoLoad) throw Object.assign(new Error('Model nie jest jeszcze wczytany.'), { code: 'notloaded' });
      if (store.get(crashKey) && !loadPromise) throw Object.assign(new Error('Poprzednie wczytywanie modelu zostało przerwane (zamknięcie aplikacji albo brak pamięci RAM). Automatyczne wczytywanie wstrzymane; spróbuj ręcznie w Ustawieniach' + (currentVariant() === 'fp32' ? ' albo wybierz wariant FP16.' : '.')), { code: 'crashed' });
      busy = busy || 'load-auto';
      status(NAME + ': wczytuję model na tym urządzeniu… Pierwsze wczytanie trwa od kilkunastu sekund do kilku minut. Parser działa normalnie.');
    }
    try { await ensureLoaded(); } finally { if (busy === 'load-auto') busy = ''; }
    const id = ++jobSeq;
    const result = await callWorker({ type: 'embed', id, texts }, 300000);
    return { vectors: result.vectors, modelId: 'embeddinggemma-2-' + result.variant + '-daa72c51' };
  }

  // Wektory dla tekstów (bez prefiksu – dokleja go model). autoLoad: czy wolno wczytać model w przeglądarce
  // (zadania w tle tego nie robią, żeby nie zajmować pamięci bez wiedzy użytkownika).
  async function embed(texts, { autoLoad = true, signal } = {}) {
    if (!enabled()) throw Object.assign(new Error('Model znaczeniowy jest wyłączony lub niepobrany.'), { code: 'disabled' });
    const clean = texts.map(text => String(text || '').trim().slice(0, 500) || '-');
    const out = [];
    let modelId = '';
    for (let start = 0; start < clean.length; start += core.MAX_TEXTS) {
      const part = clean.slice(start, start + core.MAX_TEXTS);
      let result = null;
      if (local) {
        try { result = await embedViaApi(part, signal); } catch (error) { if (!browserAvailable()) throw error; }
      }
      if (!result) result = await embedViaBrowser(part, { autoLoad });
      modelId = result.modelId;
      out.push(...result.vectors);
    }
    return { vectors: out, modelId };
  }

  // Czy wektory można policzyć bez wczytywania modelu (usługa komputera albo model już w pamięci).
  async function ready() {
    if (!enabled()) return false;
    if (local && await desktopStatus()) return true;
    return Boolean(loadInfo);
  }

  const plainItems = items => items.map(item => ({ text: String(item.text || ''), entryType: item.entryType || '', scope: item.scope || '', ...(item.category !== undefined ? { category: String(item.category) } : {}) }));

  // Podpowiedzi kategorii i rodzaju: ranking liczony tutaj (core.rankSuggestions) z wektorów z komputera albo telefonu.
  async function suggest(queries, examples) {
    cancel();
    if (!enabled()) return [];
    if (!examples.length) { status(NAME + ': zapisz lub popraw kilka wpisów, aby uzyskać podpowiedzi z historii.'); return []; }
    if (queries.length > core.MAX_QUERIES) { status(NAME + ': podpowiedzi obejmują maksymalnie 30 pozycji naraz.'); return []; }
    const request = generation;
    const controller = new AbortController();
    activeController = controller;
    try {
      const q = plainItems(queries);
      const e = plainItems(examples).slice(0, core.MAX_EXAMPLES);
      core.validateRequest(q, e);
      status(NAME + ': szukam podobnych zatwierdzonych wpisów… Możesz dalej edytować i zapisywać.');
      const { vectors } = await embed([...q, ...e].map(item => item.text.trim()), { signal: controller.signal });
      if (request !== generation || !enabled()) return [];
      const queryVectors = vectors.slice(0, q.length);
      const exampleVectors = vectors.slice(q.length);
      const scores = queryVectors.map(query => exampleVectors.map(example => core.dot(query, example)));
      status(NAME + ': porównano do 200 przykładów z korekt i wczytanej historii. Sugestie wymagają Twojego wyboru.');
      return core.rankSuggestions(q, e, scores);
    } catch (error) {
      if (request === generation && error?.name !== 'AbortError' && error?.code !== 'cancelled') status(NAME + ': ' + friendly(error));
      refreshModelUi();
      return [];
    } finally {
      if (request === generation) activeController = null;
    }
  }

  // ---------- pobieranie / usuwanie / UI ----------
  function setHidden(id, hidden) { const target = byId(id); if (target) target.hidden = hidden; }
  function setText(id, text) { const target = byId(id); if (target) target.textContent = text; }
  const backendLabel = info => (info?.backend === 'webgpu' ? 'GPU (WebGPU)' : 'procesor (WebAssembly)');
  const variantLabel = variant => (variant === 'fp16' ? 'FP16 (połowa precyzji)' : 'FP32 (pełna precyzja)');

  async function refreshLegacyUi() {
    const present = core ? await core.inspectLegacy(globalThis.caches) : false;
    setHidden('embedLegacyBox', !present);
  }

  async function removeLegacyModel() {
    if (!core) return;
    if (!(await askConfirm('Usunąć stary model E5 (ok. ' + fmt(core.LEGACY_E5.approxBytes) + ') z tego urządzenia? Program już go nie używa. Wpisy i ustawienia pozostaną bez zmian.'))) return;
    await core.removeLegacy({ cacheStorage: globalThis.caches, indexedDB: globalThis.indexedDB });
    await refreshLegacyUi();
    modelStatus('Stary model E5 usunięty z urządzenia.');
  }

  async function refreshModelUi(message) {
    if (!core) return;
    const current = manifest();
    let state;
    try { state = await core.inspect(globalThis.caches, { manifest: current }); } catch (_) { state = { supported: false, complete: false, downloadedBytes: 0, totalBytes: core.totalOf(current) }; }
    const wasInstalled = browserInstalled;
    browserInstalled = !!state.complete;
    if (browserInstalled) store.set(installedKey, current.id); else store.remove(installedKey);
    const downloading = !!downloadController;
    const progress = byId('embedModelProgress');
    if (progress) { progress.max = state.totalBytes; progress.value = state.downloadedBytes; progress.hidden = !state.downloadedBytes && !downloading; }
    setText('embedModelDownload', state.downloadedBytes ? 'Wznów pobieranie (pozostało ' + fmt(state.totalBytes - state.downloadedBytes) + ')' : 'Pobierz model ' + variantLabel(current.variant) + ' (' + fmt(state.totalBytes) + ')');
    const note = memoryNote();
    setHidden('embedModelDownload', downloading || state.complete || !state.supported || note.block);
    setHidden('embedModelLoad', downloading || !state.complete || note.block);
    setHidden('embedModelCancel', !downloading);
    setHidden('embedModelVerify', downloading || !state.downloadedBytes);
    setHidden('embedModelDelete', downloading || !state.downloadedBytes);
    setText('embedVariantNote', note.text);
    const retry = byId('embedRetryButton');
    if (retry) retry.hidden = true; // status modelu tylko w ustawieniach, nie na ekranie glownym
    if (message) { modelStatus(message); return; }
    if (busy || downloading) return;
    if (note.block) modelStatus(note.text);
    else if (!state.supported) modelStatus('Ta przeglądarka nie udostępnia Cache Storage (wymagane HTTPS, np. GitHub Pages, albo localhost). Model nie może zostać zapisany; parser działa normalnie.');
    else if (wasInstalled && !state.complete) modelStatus('Przeglądarka usunęła część plików modelu (np. przy braku miejsca). Pobierz model ponownie — pobrane części zostaną wykorzystane.');
    else if (state.complete) modelStatus(store.get(crashKey)
      ? 'Model pobrany, ale poprzednie wczytywanie zostało przerwane (zamknięcie aplikacji lub brak RAM). Kliknij „Wczytaj i sprawdź model”' + (current.variant === 'fp32' ? ' albo wybierz wariant FP16.' : '.')
      : loadInfo ? ('Model ' + variantLabel(loadInfo.variant) + ' pobrany i wczytany: ' + backendLabel(loadInfo) + ', wczytanie ' + String(loadInfo.seconds).replace('.', ',') + ' s. ' + (loadInfo.note || '')).trim()
        : 'Model ' + variantLabel(current.variant) + ' pobrany (' + fmt(state.totalBytes) + ') i gotowy offline. Wczyta się przy pierwszej podpowiedzi.');
    else if (state.downloadedBytes) modelStatus('Pobrano ' + fmt(state.downloadedBytes) + ' z ' + fmt(state.totalBytes) + '. Pobieranie można wznowić — gotowe części zostają.');
    else modelStatus('Model nie jest pobrany. Do pobrania ' + fmt(state.totalBytes) + '; zalecane Wi-Fi.');
  }

  async function storageCheck(remaining) {
    let persisted = false;
    try { persisted = (await nav.storage?.persisted?.()) || (await nav.storage?.persist?.()) || false; } catch (error) { console.debug('[embed:storageCheck]', error?.message || error); }
    try {
      const estimate = await nav.storage?.estimate?.();
      if (estimate && Number.isFinite(estimate.quota)) {
        const free = estimate.quota - (estimate.usage || 0);
        const need = remaining + 100 * 1e6;
        if (free < need) return { ok: false, persisted, message: 'Za mało miejsca dla aplikacji: przeglądarka udostępnia ok. ' + fmt(free) + ', potrzeba ok. ' + fmt(need) + '. Zwolnij miejsce i spróbuj ponownie.' };
      }
    } catch (error) { console.debug('[embed:storageCheck]', error?.message || error); }
    return { ok: true, persisted };
  }

  async function startDownload() {
    if (!core || downloadController) return;
    if (!globalThis.caches || !globalThis.isSecureContext) { refreshModelUi(); return; }
    const current = manifest();
    const state = await core.inspect(globalThis.caches, { manifest: current });
    const remaining = state.totalBytes - state.downloadedBytes;
    const space = await storageCheck(remaining);
    if (!space.ok) { modelStatus(space.message); return; }
    const connection = nav.connection;
    if (connection && (connection.type === 'cellular' || connection.saveData)
      && !(await askConfirm('Do pobrania ' + fmt(remaining) + ' przez sieć komórkową lub w trybie oszczędzania danych. Kontynuować?'))) return;
    downloadController = new AbortController();
    let wakeLock = null;
    try { wakeLock = await nav.wakeLock?.request?.('screen'); } catch (error) { console.debug('[embed:startDownload]', error?.message || error); }
    await refreshModelUi('Łączę się z serwerem plików modelu…');
    const progress = byId('embedModelProgress');
    const startedAt = Date.now();
    const startedBytes = state.downloadedBytes;
    try {
      await core.download({
        manifest: current,
        signal: downloadController.signal,
        onProgress: ({ downloadedBytes, totalBytes, file }) => {
          if (progress) { progress.hidden = false; progress.max = totalBytes; progress.value = downloadedBytes; }
          const seconds = (Date.now() - startedAt) / 1000;
          const speed = seconds > 2 ? ' • ' + fmt((downloadedBytes - startedBytes) / seconds) + '/s' : '';
          modelStatus('Pobieranie ' + file + ': ' + fmt(downloadedBytes) + ' z ' + fmt(totalBytes) + ' (' + Math.floor(downloadedBytes / totalBytes * 100) + '%)' + speed + '. Nie zamykaj aplikacji; przerwane pobieranie można wznowić.');
        }
      });
      downloadController = null;
      await refreshModelUi('Model pobrany i sprawdzony (SHA-256 każdej części zgodne z przypiętą rewizją ' + current.revision.slice(0, 8) + '). Działa offline. ' + (space.persisted ? 'Przeglądarka oznaczyła dane jako trwałe.' : 'Przeglądarka nie potwierdziła trwałego przechowywania — przy braku miejsca system może usunąć model; wtedy wystarczy pobrać go ponownie.') + (isIos() ? ' iPhone/iPad: używaj aplikacji z ekranu początkowego, inaczej Safari może usunąć pliki po kilku dniach nieużywania.' : ''));
      if (enabled()) status(NAME + ': model na tym urządzeniu — podpowiedzi pojawią się po rozpoznaniu tekstu.');
    } catch (error) {
      const after = await core.inspect(globalThis.caches, { manifest: current }).catch(() => state);
      downloadController = null;
      const done = 'Pobrano ' + fmt(after.downloadedBytes) + ' z ' + fmt(after.totalBytes) + '; gotowe części zostają.';
      const message = error?.name === 'AbortError' ? 'Pobieranie anulowane. ' + done + ' Możesz wznowić później albo usunąć model.'
        : error?.name === 'QuotaExceededError' ? 'Zabrakło miejsca na urządzeniu. ' + done + ' Zwolnij miejsce i wznów pobieranie.'
          : 'Pobieranie przerwane: ' + (error?.message || 'błąd sieci') + '. ' + done + ' Kliknij „Wznów pobieranie”.';
      await refreshModelUi(message);
    } finally {
      downloadController = null;
      try { await wakeLock?.release?.(); } catch (error) { console.debug('[embed:startDownload]', error?.message || error); }
    }
  }

  function cancelDownload() { downloadController?.abort(); }

  async function deleteBrowserModel({ confirmFirst = true } = {}) {
    if (!core) return false;
    if (confirmFirst && !(await askConfirm('Usunąć pobrany model ' + NAME + ' z tego urządzenia? Wpisy, kategorie, reguły i ustawienia pozostaną bez zmian.'))) return false;
    cancel();
    downloadController?.abort();
    terminateWorker();
    await core.remove({ cacheStorage: globalThis.caches });
    browserInstalled = false;
    store.remove(installedKey);
    store.remove(crashKey);
    await refreshModelUi('Model usunięty z urządzenia. Dane programu pozostały bez zmian. Działa parser i dopasowanie tekstowe.');
    return true;
  }

  async function browserModelPresent() {
    if (!core || !globalThis.caches) return false;
    try { return await globalThis.caches.has(core.CACHE_NAME); } catch (_) { return false; }
  }

  async function verifyModel() {
    if (!core || busy) return;
    busy = 'verify';
    try {
      const result = await core.verify({ manifest: manifest(), onProgress: ({ checkedBytes, totalBytes }) => modelStatus('Sprawdzam sumy SHA-256: ' + Math.floor(checkedBytes / totalBytes * 100) + '%…') });
      busy = '';
      await refreshModelUi(result.ok ? 'Wszystkie pliki modelu są kompletne i zgodne z sumami SHA-256.'
        : result.bad.length ? 'Uszkodzone części usunięto (' + result.bad.join(', ') + '). Kliknij „Wznów pobieranie”, aby pobrać tylko je.'
          : 'Model nie jest kompletny. Kliknij „Wznów pobieranie”.');
    } catch (error) {
      busy = '';
      await refreshModelUi('Nie udało się sprawdzić plików: ' + error.message);
    }
  }

  async function loadModelManually() {
    if (!core || busy) return;
    busy = 'load';
    store.remove(crashKey);
    modelStatus('Wczytuję model ' + variantLabel(currentVariant()) + '… To może potrwać od kilkunastu sekund do kilku minut.');
    try {
      const info = await ensureLoaded();
      busy = '';
      await refreshModelUi(('Model ' + variantLabel(info.variant) + ' działa na tym urządzeniu: ' + backendLabel(info) + ', wczytanie ' + String(info.seconds).replace('.', ',') + ' s. ' + (info.note || '')).trim());
      if (enabled()) status(NAME + ': model na tym urządzeniu — podpowiedzi pojawią się po rozpoznaniu tekstu.');
      window.dispatchEvent(new CustomEvent('bilans-embed-ready'));
    } catch (error) {
      busy = '';
      await refreshModelUi('Nie udało się wczytać modelu: ' + friendly(error));
    }
  }

  const toggle = byId('embedEnabled');
  if (toggle) {
    toggle.checked = store.get(key) !== 'false';
    toggle.disabled = false;
    if (typeof toggle.addEventListener === 'function') toggle.addEventListener('change', () => {
      cancel();
      try { localStorage.setItem(key, String(toggle.checked)); } catch (_) { toggle.checked = false; }
      status(!toggle.checked ? 'Model znaczeniowy jest wyłączony – działa parser i dopasowanie tekstowe.'
        : (local || browserInstalled) ? NAME + ' włączony. Podpowiedzi pojawią się po rozpoznaniu tekstu.'
          : NAME + ' włączony. Na tym urządzeniu pobierz najpierw model (poniżej).');
    });
  }
  const backendSelect = byId('embedBackendSelect');
  if (backendSelect && typeof backendSelect.addEventListener === 'function') {
    backendSelect.value = store.get(backendKey) || 'auto';
    backendSelect.addEventListener('change', () => {
      store.set(backendKey, backendSelect.value);
      if (worker) { cancel(); terminateWorker(); }
      refreshModelUi('Tryb obliczeń zapisany. Model wczyta się ponownie przy następnym użyciu.');
    });
  }
  const variantSelect = byId('embedVariantSelect');
  if (variantSelect && typeof variantSelect.addEventListener === 'function') {
    variantSelect.value = preferredVariant();
    variantSelect.addEventListener('change', () => {
      store.set(variantKey, variantSelect.value);
      store.remove(crashKey);
      if (worker) { cancel(); terminateWorker(); }
      browserInstalled = false;
      refreshModelUi('Wybrano wariant ' + variantLabel(currentVariant()) + '. Jeżeli nie jest pobrany, pobierz go poniżej (wspólne pliki nie są pobierane drugi raz).');
    });
  }
  on('embedModelDownload', 'click', () => { startDownload(); });
  on('embedModelCancel', 'click', cancelDownload);
  on('embedModelDelete', 'click', () => { deleteBrowserModel(); });
  on('embedModelVerify', 'click', () => { verifyModel(); });
  on('embedModelLoad', 'click', () => { loadModelManually(); });
  on('embedLegacyDelete', 'click', () => { removeLegacyModel(); });
  const iosNote = byId('embedIosNote');
  if (iosNote) iosNote.hidden = !isIos();

  status(local ? NAME + ': podpowiedzi kategorii, sklepów i duplikatów z usługi na komputerze (gdy model jest pobrany).'
    : browserInstalled ? (store.get(crashKey)
      ? NAME + ': poprzednie wczytywanie modelu zostało przerwane. Parser działa; spróbuj ponownie w Ustawieniach.'
      : NAME + ': model na tym urządzeniu — podpowiedzi po rozpoznaniu tekstu.')
      : 'Na tym urządzeniu działa parser i dopasowanie tekstowe. Model ' + NAME + ' możesz pobrać w Ustawieniach → Model znaczeniowy.');
  if (core) { refreshModelUi(); refreshLegacyUi(); }

  window.BilansEmbed = {
    suggest, embed, ready, enabled, cancel, status,
    startDownload, cancelDownload, deleteBrowserModel, browserModelPresent, verifyModel, loadModelManually, removeLegacyModel,
    browserInfo: () => ({ installed: browserInstalled, loaded: loadInfo, crashed: !!store.get(crashKey), local, variant: currentVariant() })
  };
})();
