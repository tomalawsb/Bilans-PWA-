// Lokalne podpowiedzi E5. Dwie drogi, obie bez wysyłania opisów do chmury:
// 1) komputer: usługa uruchamiana przez URUCHOM.cmd (same-origin /api/e5, tylko 127.0.0.1),
// 2) telefon / GitHub Pages / każda przeglądarka: pełny multilingual-e5-base FP32 pobrany na żądanie
//    do Cache Storage urządzenia i liczony w Web Workerze (src/e5-worker.js).
(() => {
  const key = 'bilans-e5-enabled-v1';
  const backendKey = 'bilans-e5-backend-v1';
  const installedKey = 'bilans-e5-browser-installed-v1';
  const loadingKey = 'bilans-e5-browser-loading-v1';
  const crashKey = 'bilans-e5-browser-crash-v1';
  const WORKER_URL = './src/e5-worker.js?v=162-0112261627';
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname) && location.protocol === 'http:';
  const core = window.BilansE5Core;
  const nav = globalThis.navigator || {};
  const fmt = bytes => (core ? core.formatBytes(bytes) : `${bytes} B`);
  const store = {
    get: name => { try { return localStorage.getItem(name); } catch (_) { return null; } },
    set: (name, value) => { try { localStorage.setItem(name, String(value)); } catch (_) {} },
    remove: name => { try { localStorage.removeItem(name); } catch (_) {} }
  };
  const byId = id => document.getElementById(id);
  const on = (id, type, handler) => { const target = byId(id); if (target && typeof target.addEventListener === 'function') target.addEventListener(type, handler); };

  let activeController = null;
  let generation = 0;
  let browserInstalled = !!core && store.get(installedKey) === core.MANIFEST.id;
  let worker = null;
  let loadPromise = null;
  let loadInfo = null;
  let loadCallbacks = null;
  let jobSeq = 0;
  let activeJob = null;
  const pending = new Map();
  let downloadController = null;
  let busy = '';

  // Przerwane wczytywanie (np. iOS/Android zamknął kartę z braku RAM) wykrywamy przy następnym starcie.
  if (store.get(loadingKey)) { store.set(crashKey, store.get(loadingKey)); store.remove(loadingKey); }

  const browserAvailable = () => !!core && browserInstalled;
  const enabled = () => {
    try { return (local || browserAvailable()) && localStorage.getItem(key) !== 'false'; } catch (_) { return false; }
  };
  const status = text => {
    for (const id of ['e5Status', 'e5QuickStatus']) {
      const target = byId(id);
      if (target) target.textContent = text;
    }
  };
  const modelStatus = text => { const target = byId('e5ModelStatus'); if (target) target.textContent = text; };
  const isIos = () => /iPad|iPhone|iPod/.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);

  function memoryBlock() {
    const memory = Number(nav.deviceMemory);
    if (memory && memory < 4) {
      return `to urządzenie zgłasza ok. ${String(memory).replace('.', ',')} GB RAM, a pełny model E5 potrzebuje ok. 3 GB wolnej pamięci podczas wczytywania. Model nie jest wczytywany automatycznie i nie jest zamieniany na mniejszy. Parser działa normalnie. Próbę możesz wymusić: Ustawienia → „Wczytaj i sprawdź model”.`;
    }
    return '';
  }

  const friendly = error => {
    if (error?.code === 'memory') {
      return `za mało pamięci RAM, aby wczytać pełny model E5 (1,1 GB danych + obliczenia, potrzeba ok. 3 GB wolnej pamięci). Zamknij inne aplikacje i spróbuj ponownie. Model nie został zamieniony na mniejszy; parser działa normalnie.`;
    }
    if (error?.code === 'crash') {
      return `przeglądarka zatrzymała moduł E5 podczas pracy (najczęściej brak pamięci RAM${isIos() ? ' — limit karty Safari na iPhonie/iPadzie' : ''}). Parser działa normalnie; model nie został zamieniony na mniejszy.`;
    }
    return error?.message || 'nieznany błąd modułu E5.';
  };

  const cancel = () => {
    ++generation;
    if (activeController) {
      activeController.abort();
      status('E5: przerwano podpowiedzi po zmianie podglądu. Możesz je ponowić.');
    }
    activeController = null;
    if (activeJob !== null && worker) {
      worker.postMessage({ type: 'cancel', id: activeJob });
      status('E5: przerwano podpowiedzi po zmianie podglądu. Możesz je ponowić.');
    }
    activeJob = null;
  };

  async function suggestViaApi(queries, examples, request) {
    const controller = new AbortController();
    activeController = controller;
    const timer = setTimeout(() => controller.abort(), 60000);
    const quiet = browserAvailable();
    try {
      status('E5: szukam podobnych zatwierdzonych wpisów… Możesz dalej edytować i zapisywać.');
      const response = await fetch('/api/e5/status', { signal: controller.signal, cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error('Uruchom aplikację przez URUCHOM.cmd, aby korzystać z lokalnego E5.');
      const info = await response.json();
      if (!info.available || !info.token) throw new Error('Model E5 lub jego zależności są niedostępne. Parser działa normalnie.');
      const result = await fetch('/api/e5/suggest', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Bilans-Token': info.token },
        body: JSON.stringify({ queries, examples })
      });
      const payload = await result.json();
      if (!result.ok) throw new Error(payload.error || 'E5 jest chwilowo niedostępne.');
      if (request !== generation || !enabled()) return { ok: true, suggestions: [] };
      if (!Array.isArray(payload.suggestions) || payload.suggestions.length !== queries.length) throw new Error('Niepoprawna odpowiedź E5.');
      status('E5: porównano do 200 przykładów z korekt i wczytanej historii. Sugestie wymagają Twojego wyboru.');
      return { ok: true, suggestions: payload.suggestions };
    } catch (error) {
      if (request !== generation) return { ok: true, suggestions: [] };
      if (error.name === 'AbortError') {
        status('E5: przekroczono czas oczekiwania. Parser działa; możesz ponowić podpowiedzi.');
        return { ok: true, suggestions: [] };
      }
      if (!quiet) status(`E5: ${error.message}`);
      return { ok: false, suggestions: [] };
    } finally {
      clearTimeout(timer);
      if (request === generation) activeController = null;
    }
  }

  // ---------- pełny model w przeglądarce ----------
  function terminateWorker(reason) {
    if (worker) { try { worker.terminate(); } catch (_) {} }
    worker = null;
    loadPromise = null;
    loadInfo = null;
    const error = reason || Object.assign(new Error('Moduł E5 został zatrzymany.'), { code: 'stopped' });
    if (loadCallbacks) { loadCallbacks.reject(error); loadCallbacks = null; }
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  }

  function handleWorkerMessage({ data }) {
    if (!data) return;
    if (data.type === 'progress') {
      if (data.stage === 'embed') { if (data.id === activeJob) status(data.text); return; }
      modelStatus(data.text);
      if (busy === 'load-auto') status(`E5: ${data.text}`);
      return;
    }
    if (data.type === 'loaded') { if (loadCallbacks) { loadCallbacks.resolve(data); loadCallbacks = null; } return; }
    if (data.type === 'error' && data.request === 'load') {
      if (loadCallbacks) { loadCallbacks.reject(Object.assign(new Error(data.message), { code: data.code })); loadCallbacks = null; }
      return;
    }
    const job = pending.get(data.id);
    if (!job) return;   // stara odpowiedź — pomijamy
    pending.delete(data.id);
    if (data.type === 'error') job.reject(Object.assign(new Error(data.message), { code: data.code }));
    else job.resolve(data);
  }

  function ensureLoaded({ force = false } = {}) {
    if (loadPromise) return loadPromise;
    const block = memoryBlock();
    if (block && !force) return Promise.reject(Object.assign(new Error(block), { code: 'lowram' }));
    loadPromise = new Promise((resolve, reject) => {
      loadCallbacks = { resolve, reject };
      try {
        worker = new Worker(new URL(WORKER_URL, document.baseURI || location.href), { type: 'module', name: 'bilans-e5' });
      } catch (error) {
        reject(Object.assign(new Error(`Ta przeglądarka nie uruchamia modułowych Web Workerów (${error.message}). Zaktualizuj przeglądarkę.`), { code: 'worker' }));
        return;
      }
      worker.addEventListener('message', handleWorkerMessage);
      worker.addEventListener('error', event => {
        event.preventDefault?.();
        const started = !!loadInfo;
        terminateWorker(Object.assign(new Error(started ? 'Moduł E5 przestał działać.' : `Nie udało się uruchomić modułu E5: ${event.message || 'błąd ładowania plików programu'}.`), { code: started ? 'crash' : 'worker' }));
      });
      store.set(loadingKey, new Date().toISOString());
      worker.postMessage({ type: 'load', preference: store.get(backendKey) || 'auto' });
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
        reject(Object.assign(new Error('przekroczono czas obliczeń. Parser działa; możesz ponowić podpowiedzi.'), { code: 'timeout' }));
      }, timeoutMs);
      pending.set(message.id, {
        resolve: value => { clearTimeout(timer); resolve(value); },
        reject: error => { clearTimeout(timer); reject(error); }
      });
      worker.postMessage(message);
    });
  }

  const backendLabel = info => (info?.backend === 'webgpu' ? 'GPU (WebGPU)' : 'procesor (WebAssembly)');
  const plainItems = items => items.map(item => ({ text: String(item.text || ''), entryType: item.entryType || '', scope: item.scope || '', ...(item.category !== undefined ? { category: String(item.category) } : {}) }));

  async function suggestViaBrowser(queries, examples, request) {
    if (store.get(crashKey) && !loadPromise) {
      status('E5: poprzednie wczytywanie pełnego modelu zostało przerwane (zamknięcie aplikacji albo brak pamięci RAM). Automatyczne wczytywanie wstrzymane, parser działa. Spróbuj ponownie: Ustawienia → „Wczytaj i sprawdź model”.');
      return [];
    }
    let id = null;
    try {
      if (!loadInfo) {
        busy = busy || 'load-auto';
        status('E5: wczytuję pełny model na tym urządzeniu… Pierwsze wczytanie trwa od kilkunastu sekund do kilku minut. Parser działa normalnie.');
      }
      const info = await ensureLoaded();
      if (busy === 'load-auto') busy = '';
      if (request !== generation || !enabled()) return [];
      id = ++jobSeq;
      activeJob = id;
      status('E5: szukam podobnych zatwierdzonych wpisów na tym urządzeniu… Możesz dalej edytować i zapisywać.');
      const result = await callWorker({ type: 'suggest', id, queries: plainItems(queries), examples: plainItems(examples) }, 300000);
      if (request !== generation || !enabled()) return [];
      if (!Array.isArray(result.suggestions) || result.suggestions.length !== queries.length) throw new Error('Niepoprawna odpowiedź E5.');
      status(`E5 (to urządzenie, ${backendLabel(info)}): porównano do 200 przykładów z korekt i wczytanej historii. Sugestie wymagają Twojego wyboru.`);
      return result.suggestions;
    } catch (error) {
      if (busy === 'load-auto') busy = '';
      if (request === generation && error?.code !== 'cancelled') status(`E5: ${friendly(error)}`);
      refreshModelUi();
      return [];
    } finally {
      if (id !== null && activeJob === id) activeJob = null;
    }
  }

  async function suggest(queries, examples) {
    cancel();
    if (!enabled()) return [];
    if (!examples.length) { status('E5: zapisz lub popraw kilka wpisów, aby uzyskać podpowiedzi z historii.'); return []; }
    if (queries.length > 30) { status('E5: podpowiedzi obejmują maksymalnie 30 pozycji naraz.'); return []; }
    const request = generation;
    if (local) {
      const result = await suggestViaApi(queries, examples, request);
      if (result.ok || !browserAvailable() || request !== generation) return result.suggestions;
      // Usługa komputera niedostępna, ale pełny model jest w tej przeglądarce — liczymy lokalnie w workerze.
    }
    if (browserAvailable()) return suggestViaBrowser(queries, examples, request);
    return [];
  }

  // ---------- pobieranie / usuwanie / UI ----------
  function setHidden(id, hidden) { const target = byId(id); if (target) target.hidden = hidden; }
  function setText(id, text) { const target = byId(id); if (target) target.textContent = text; }

  async function refreshModelUi(message) {
    if (!core) return;
    let state;
    try { state = await core.inspect(globalThis.caches); } catch (_) { state = { supported: false, complete: false, downloadedBytes: 0, totalBytes: core.TOTAL_BYTES }; }
    const wasInstalled = browserInstalled;
    browserInstalled = !!state.complete;
    if (browserInstalled) store.set(installedKey, core.MANIFEST.id); else store.remove(installedKey);
    const downloading = !!downloadController;
    const progress = byId('e5ModelProgress');
    if (progress) { progress.max = state.totalBytes; progress.value = state.downloadedBytes; progress.hidden = !state.downloadedBytes && !downloading; }
    setText('e5ModelDownload', state.downloadedBytes ? `Wznów pobieranie (pozostało ${fmt(state.totalBytes - state.downloadedBytes)})` : `Pobierz model (${fmt(state.totalBytes)})`);
    setHidden('e5ModelDownload', downloading || state.complete || !state.supported);
    setHidden('e5ModelCancel', !downloading);
    setHidden('e5ModelLoad', downloading || !state.complete);
    setHidden('e5ModelVerify', downloading || !state.downloadedBytes);
    setHidden('e5ModelDelete', downloading || !state.downloadedBytes);
    const retry = byId('e5RetryButton');
    if (retry) retry.hidden = !(local || browserInstalled);
    if (message) { modelStatus(message); return; }
    if (busy || downloading) return;
    if (!state.supported) modelStatus('Ta przeglądarka nie udostępnia Cache Storage (wymagane HTTPS, np. GitHub Pages, albo localhost). Pełny model nie może zostać zapisany; parser działa normalnie.');
    else if (wasInstalled && !state.complete) modelStatus('Przeglądarka usunęła część plików modelu (np. przy braku miejsca). Pobierz model ponownie — pobrane części zostaną wykorzystane.');
    else if (state.complete) modelStatus(store.get(crashKey)
      ? 'Model pobrany, ale poprzednie wczytywanie zostało przerwane (zamknięcie aplikacji lub brak RAM). Kliknij „Wczytaj i sprawdź model”, aby spróbować ponownie.'
      : loadInfo ? `Model pobrany i wczytany: ${backendLabel(loadInfo)}, wczytanie ${String(loadInfo.seconds).replace('.', ',')} s. ${loadInfo.note || ''}`.trim()
        : `Model pobrany (${fmt(state.totalBytes)}) i gotowy offline. Wczyta się przy pierwszej podpowiedzi.`);
    else if (state.downloadedBytes) modelStatus(`Pobrano ${fmt(state.downloadedBytes)} z ${fmt(state.totalBytes)}. Pobieranie można wznowić — gotowe części zostają.`);
    else modelStatus(`Model nie jest pobrany. Do pobrania ${fmt(state.totalBytes)}; zalecane Wi-Fi.`);
  }

  async function storageCheck(remaining) {
    let persisted = false;
    try { persisted = (await nav.storage?.persisted?.()) || (await nav.storage?.persist?.()) || false; } catch (_) {}
    try {
      const estimate = await nav.storage?.estimate?.();
      if (estimate && Number.isFinite(estimate.quota)) {
        const free = estimate.quota - (estimate.usage || 0);
        const need = remaining + 100 * 1e6;
        if (free < need) return { ok: false, persisted, message: `Za mało miejsca dla aplikacji: przeglądarka udostępnia ok. ${fmt(free)}, potrzeba ok. ${fmt(need)}. Zwolnij miejsce w telefonie i spróbuj ponownie.` };
      }
    } catch (_) {}
    return { ok: true, persisted };
  }

  async function startDownload() {
    if (!core || downloadController) return;
    if (!globalThis.caches || !globalThis.isSecureContext) { refreshModelUi(); return; }
    const state = await core.inspect(globalThis.caches);
    const remaining = state.totalBytes - state.downloadedBytes;
    const space = await storageCheck(remaining);
    if (!space.ok) { modelStatus(space.message); return; }
    const connection = nav.connection;
    if (connection && (connection.type === 'cellular' || connection.saveData)
      && !window.confirm(`Do pobrania ${fmt(remaining)} przez sieć komórkową lub w trybie oszczędzania danych. Kontynuować?`)) return;
    downloadController = new AbortController();
    let wakeLock = null;
    try { wakeLock = await nav.wakeLock?.request?.('screen'); } catch (_) {}
    await refreshModelUi('Łączę się z serwerem plików modelu…');
    const progress = byId('e5ModelProgress');
    const startedAt = Date.now();
    const startedBytes = state.downloadedBytes;
    try {
      await core.download({
        signal: downloadController.signal,
        onProgress: ({ downloadedBytes, totalBytes, file }) => {
          if (progress) { progress.hidden = false; progress.max = totalBytes; progress.value = downloadedBytes; }
          const seconds = (Date.now() - startedAt) / 1000;
          const speed = seconds > 2 ? ` • ${fmt((downloadedBytes - startedBytes) / seconds)}/s` : '';
          modelStatus(`Pobieranie ${file}: ${fmt(downloadedBytes)} z ${fmt(totalBytes)} (${Math.floor(downloadedBytes / totalBytes * 100)}%)${speed}. Nie zamykaj aplikacji; przerwane pobieranie można wznowić.`);
        }
      });
      downloadController = null;
      await refreshModelUi(`Model pobrany i sprawdzony (SHA-256 każdej części zgodne z przypiętą rewizją ${core.MANIFEST.revision.slice(0, 8)}). Działa offline. ${space.persisted ? 'Przeglądarka oznaczyła dane jako trwałe.' : 'Przeglądarka nie potwierdziła trwałego przechowywania — przy braku miejsca system może usunąć model; wtedy wystarczy pobrać go ponownie.'}${isIos() ? ' iPhone/iPad: używaj aplikacji z ekranu początkowego, inaczej Safari może usunąć pliki po kilku dniach nieużywania.' : ''}`);
      if (enabled()) status('E5: pełny model na tym urządzeniu — podpowiedzi pojawią się po rozpoznaniu tekstu.');
    } catch (error) {
      const after = await core.inspect(globalThis.caches).catch(() => state);
      downloadController = null;
      const done = `Pobrano ${fmt(after.downloadedBytes)} z ${fmt(after.totalBytes)}; gotowe części zostają.`;
      const message = error?.name === 'AbortError' ? `Pobieranie anulowane. ${done} Możesz wznowić później albo usunąć model.`
        : error?.name === 'QuotaExceededError' ? `Zabrakło miejsca na urządzeniu. ${done} Zwolnij miejsce i wznów pobieranie.`
          : `Pobieranie przerwane: ${error?.message || 'błąd sieci'}. ${done} Kliknij „Wznów pobieranie”.`;
      await refreshModelUi(message);
    } finally {
      downloadController = null;
      try { await wakeLock?.release?.(); } catch (_) {}
    }
  }

  function cancelDownload() { downloadController?.abort(); }

  async function deleteBrowserModel({ confirmFirst = true } = {}) {
    if (!core) return false;
    if (confirmFirst && !window.confirm(`Usunąć pobrany model E5 (${fmt(core.TOTAL_BYTES)}) z tego urządzenia? Wpisy, kategorie, reguły i ustawienia pozostaną bez zmian.`)) return false;
    cancel();
    downloadController?.abort();
    terminateWorker();
    await core.remove({ cacheStorage: globalThis.caches, indexedDB: globalThis.indexedDB });
    browserInstalled = false;
    store.remove(installedKey);
    store.remove(crashKey);
    await refreshModelUi('Model usunięty z urządzenia. Dane programu pozostały bez zmian. Podpowiedzi E5 korzystają teraz tylko z komputera (URUCHOM.cmd), na telefonie działa parser.');
    return true;
  }

  async function browserModelPresent() {
    if (!core || !globalThis.caches) return false;
    try { return (await core.inspect(globalThis.caches)).downloadedBytes > 0; } catch (_) { return false; }
  }

  async function verifyModel() {
    if (!core || busy) return;
    busy = 'verify';
    try {
      const result = await core.verify({ onProgress: ({ checkedBytes, totalBytes }) => modelStatus(`Sprawdzam sumy SHA-256: ${Math.floor(checkedBytes / totalBytes * 100)}%…`) });
      busy = '';
      await refreshModelUi(result.ok ? 'Wszystkie pliki modelu są kompletne i zgodne z sumami SHA-256.'
        : result.bad.length ? `Uszkodzone części usunięto (${result.bad.join(', ')}). Kliknij „Wznów pobieranie”, aby pobrać tylko je.`
          : 'Model nie jest kompletny. Kliknij „Wznów pobieranie”.');
    } catch (error) {
      busy = '';
      await refreshModelUi(`Nie udało się sprawdzić plików: ${error.message}`);
    }
  }

  async function loadModelManually() {
    if (!core || busy) return;
    busy = 'load';
    store.remove(crashKey);
    modelStatus('Wczytuję pełny model… To może potrwać od kilkunastu sekund do kilku minut.');
    try {
      const info = await ensureLoaded({ force: true });
      busy = '';
      await refreshModelUi(`Model działa na tym urządzeniu: ${backendLabel(info)}, wczytanie ${String(info.seconds).replace('.', ',')} s. ${info.note || ''}`.trim());
      if (enabled()) status('E5: pełny model na tym urządzeniu — podpowiedzi pojawią się po rozpoznaniu tekstu.');
    } catch (error) {
      busy = '';
      await refreshModelUi(`Nie udało się wczytać modelu: ${friendly(error)}`);
    }
  }

  const retry = byId('e5RetryButton');
  if (retry) retry.hidden = !(local || browserInstalled);
  const toggle = byId('e5Enabled');
  if (toggle) {
    toggle.checked = store.get(key) !== 'false';
    toggle.disabled = false;
    if (typeof toggle.addEventListener === 'function') toggle.addEventListener('change', () => {
      cancel();
      try { localStorage.setItem(key, String(toggle.checked)); } catch (_) { toggle.checked = false; }
      status(!toggle.checked ? 'Lokalne podpowiedzi E5 są wyłączone.'
        : (local || browserInstalled) ? 'E5 włączone. Podpowiedzi pojawią się po rozpoznaniu tekstu.'
          : 'E5 włączone. Na tym urządzeniu pobierz najpierw pełny model (poniżej).');
    });
  }
  const backendSelect = byId('e5BackendSelect');
  if (backendSelect && typeof backendSelect.addEventListener === 'function') {
    backendSelect.value = store.get(backendKey) || 'auto';
    backendSelect.addEventListener('change', () => {
      store.set(backendKey, backendSelect.value);
      if (worker) { cancel(); terminateWorker(); }
      refreshModelUi('Tryb obliczeń zapisany. Model wczyta się ponownie przy następnej podpowiedzi.');
    });
  }
  on('e5ModelDownload', 'click', () => { startDownload(); });
  on('e5ModelCancel', 'click', cancelDownload);
  on('e5ModelDelete', 'click', () => { deleteBrowserModel(); });
  on('e5ModelVerify', 'click', () => { verifyModel(); });
  on('e5ModelLoad', 'click', () => { loadModelManually(); });
  const iosNote = byId('e5IosNote');
  if (iosNote) iosNote.hidden = !isIos();

  status(local ? 'E5: lokalne podpowiedzi kategorii i rodzaju po rozpoznaniu tekstu.'
    : browserInstalled ? (store.get(crashKey)
      ? 'E5: poprzednie wczytywanie pełnego modelu zostało przerwane. Parser działa; spróbuj ponownie w Ustawieniach.'
      : 'E5: pełny model na tym urządzeniu — podpowiedzi kategorii i rodzaju po rozpoznaniu tekstu.')
      : 'E5: na tym urządzeniu działa zwykły parser. Pełny model (1,16 GB) możesz pobrać w Ustawieniach → Lokalne podpowiedzi E5.');
  if (core) refreshModelUi();

  window.BilansE5 = {
    suggest, enabled, cancel, status,
    startDownload, cancelDownload, deleteBrowserModel, browserModelPresent, verifyModel, loadModelManually,
    browserInfo: () => ({ installed: browserInstalled, loaded: loadInfo, crashed: !!store.get(crashKey), local })
  };
})();
