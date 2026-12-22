// Service worker Portfel PRO.
// Numer wersji i lista plików są aktualizowane przez tools/bump_version.mjs – nie zmieniaj ich ręcznie.
const APP_VERSION = '3.0 v22.12.26.1747';
const CACHE_VERSION = '3.0-2212261747';
const CACHE_NAME = `portfel-pro-${CACHE_VERSION}`;
const NAVIGATION_TIMEOUT_MS = 3500;
const V = `?v=${CACHE_VERSION}`;

const APP_SHELL = [
  './index.html',
  './voice/index.html',
  './voice/redirect.js' + V,
  './manifest.webmanifest' + V,
  './manifest-voice.webmanifest' + V,
  './src/styles.css' + V,
  './src/boot.js' + V,
  './src/config.js' + V,
  './src/embed-core.js' + V,
  './src/embed.js' + V,
  './src/embed-worker.js' + V,
  './src/app.js' + V,
  // MODULY-START
  './src/modules/ai-parse.js' + V,
  './src/modules/ai-settings.js' + V,
  './src/modules/backup.js' + V,
  './src/modules/calendar.js' + V,
  './src/modules/categories.js' + V,
  './src/modules/config.js' + V,
  './src/modules/crypto-box.js' + V,
  './src/modules/db.js' + V,
  './src/modules/dom.js' + V,
  './src/modules/dropbox.js' + V,
  './src/modules/duplicates.js' + V,
  './src/modules/entry-form-assist.js' + V,
  './src/modules/entry-meta.js' + V,
  './src/modules/entry-move.js' + V,
  './src/modules/form.js' + V,
  './src/modules/history.js' + V,
  './src/modules/import-normalize.js' + V,
  './src/modules/import-validate.js' + V,
  './src/modules/import.js' + V,
  './src/modules/inventory-actions.js' + V,
  './src/modules/inventory-ai.js' + V,
  './src/modules/inventory-store.js' + V,
  './src/modules/inventory-ui.js' + V,
  './src/modules/kv-store.js' + V,
  './src/modules/learning.js' + V,
  './src/modules/money.js' + V,
  './src/modules/namedays.js' + V,
  './src/modules/neighbors.js' + V,
  './src/modules/parse-preview.js' + V,
  './src/modules/parser.js' + V,
  './src/modules/print.js' + V,
  './src/modules/privacy-ui.js' + V,
  './src/modules/privacy.js' + V,
  './src/modules/pwa.js' + V,
  './src/modules/report-calc.js' + V,
  './src/modules/report-view.js' + V,
  './src/modules/reports.js' + V,
  './src/modules/reset.js' + V,
  './src/modules/semantic-search.js' + V,
  './src/modules/semantic.js' + V,
  './src/modules/state.js' + V,
  './src/modules/storage.js' + V,
  './src/modules/store-match.js' + V,
  './src/modules/sync.js' + V,
  './src/modules/tag-rules-ui.js' + V,
  './src/modules/tag-rules.js' + V,
  './src/modules/text-match.js' + V,
  './src/modules/theme.js' + V,
  './src/modules/tidy-other.js' + V,
  './src/modules/ui-common.js' + V,
  './src/modules/vector-store.js' + V,
  './src/modules/voice.js' + V,
  './src/modules/wallet-calc.js' + V,
  './src/modules/wallet.js' + V,
  './src/modules/years.js' + V,
  // MODULY-KONIEC
  './src/vendor/onnxruntime-web-1.31.1/ort.webgpu.min.mjs',
  './src/vendor/onnxruntime-web-1.31.1/ort-wasm-simd-threaded.asyncify.mjs',
  './src/vendor/tokenizers-0.2.0/tokenizers.min.mjs',
  './icons/icon-192.png' + V,
  './icons/icon-512.png' + V,
  './icons/icon-maskable-192.png' + V,
  './icons/icon-maskable-512.png' + V,
  './icons/apple-touch-icon.png' + V,
  './icons/favicon.ico' + V,
  './icons/favicon-16.png' + V,
  './icons/favicon-32.png' + V,
  './icons/favicon-48.png' + V,
  './icons/logo-portfel-pro.png' + V,
  './icons/mic-192.png' + V,
  './icons/mic-512.png' + V
];

const SHELL_URLS = new Set(APP_SHELL.map(path => new URL(path, self.location.href).href));

self.addEventListener('install', event => {
  // Bez natychmiastowej aktywacji: nowa wersja czeka, aż użytkownik kliknie „Odśwież” (P1).
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data && event.data.type === 'GET_VERSION') event.source?.postMessage({ type: 'VERSION', version: APP_VERSION });
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => (key.startsWith('bilans-pwa-') || key.startsWith('portfel-pro-')) && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

function isVoicePath(url) {
  return url.pathname.endsWith('/voice/') || url.pathname.endsWith('/voice/index.html');
}

function navigationCacheKey(url) {
  return isVoicePath(url) ? './voice/index.html' : './index.html';
}

function offlineResponse() {
  return new Response('Brak połączenia i brak pliku w pamięci aplikacji.', {
    status: 503,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

// P1: nawigacja najpierw z sieci (z limitem czasu), a dopiero potem z pamięci.
// S9: w pamięci zapisujemy wyłącznie czysty adres strony (bez ?code=, ?state= itp.).
async function handleNavigation(request, url) {
  const cache = await caches.open(CACHE_NAME);
  const key = navigationCacheKey(url);
  try {
    const response = await fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS);
    if (response.ok && response.type === 'basic') await cache.put(key, response.clone());
    return response;
  } catch (_) {
    return await cache.match(key) || await cache.match('./index.html') || offlineResponse();
  }
}

// Pliki programu mają ?v=<wersja>, więc dokładne dopasowanie z pamięci jest bezpieczne.
async function handleAsset(request, url) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic' && SHELL_URLS.has(url.href)) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (_) {
    return offlineResponse();
  }
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // Bez tokenów i wektorów usługi modelu w pamięci offline.
  // Model znaczeniowy ma własny cache (bilans-embed-model-*); SW go nie dotyka.
  if (event.request.mode === 'navigate') {
    event.respondWith(handleNavigation(event.request, url));
    return;
  }
  event.respondWith(handleAsset(event.request, url));
});
