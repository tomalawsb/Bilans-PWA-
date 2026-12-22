import { APP_VERSION, DB_NAME } from './config.js?v=3.0-2212261546';
import { clearEntries, getAllEntries } from './db.js?v=3.0-2212261546';
import { getStorageMode, hasDropboxConnection, syncDropboxStructuredData } from './dropbox.js?v=3.0-2212261546';
import { rememberDeletedEntries } from './entry-meta.js?v=3.0-2212261546';
import { isFileProtocol } from './pwa.js?v=3.0-2212261546';
import { state } from './state.js?v=3.0-2212261546';
import { confirmDialog, promptTextDialog, reportError, showMessage } from './ui-common.js?v=3.0-2212261546';

function deleteIndexedDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      resolve();
      return;
    }
    try { state.db?.close?.(); } catch (error) { reportError('reset:linia 15', error, { silent: true }); }
    state.db = null;
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = event => reject(event.target.error || new Error('Nie udało się usunąć bazy IndexedDB.'));
    request.onblocked = () => reject(new Error('Baza danych jest zablokowana przez inną kartę. Zamknij inne karty z programem i spróbuj ponownie.'));
  });
}

function clearAppLocalStorage() {
  const prefixes = ['bilans-pwa-', 'portfel-pro'];
  for (let i = localStorage.length - 1; i >= 0; i -= 1) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (prefixes.some(prefix => key.startsWith(prefix))) localStorage.removeItem(key);
  }
  try { sessionStorage.clear(); } catch (error) { reportError('reset:clearAppLocalStorage', error, { silent: true }); }
}

async function clearAppCachesAndWorkers() {
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('bilans-pwa') || key.startsWith('portfel-pro')).map(key => caches.delete(key)));
  }

  if ('serviceWorker' in navigator && !isFileProtocol()) {
    const appBaseUrl = new URL('./', document.baseURI || window.location.href);
    const appWorkerUrl = new URL('service-worker.js', appBaseUrl);
    const isThisAppWorker = scriptUrl => {
      if (!scriptUrl) return false;
      try {
        const url = new URL(scriptUrl);
        return url.origin === appWorkerUrl.origin && url.pathname === appWorkerUrl.pathname;
      } catch (_) {
        return false;
      }
    };

    const registrations = await navigator.serviceWorker.getRegistrations();
    const appRegistrations = registrations.filter(registration => {
      const workerUrls = [
        registration.active?.scriptURL,
        registration.waiting?.scriptURL,
        registration.installing?.scriptURL
      ];
      return registration.scope === appBaseUrl.href || workerUrls.some(isThisAppWorker);
    });
    await Promise.all(appRegistrations.map(registration => registration.unregister()));
  }
}

export async function factoryResetApp() {
  const first = (await confirmDialog('Przywrócić ustawienia fabryczne programu? Znikną wpisy, ustawienia, tagi, połączenie Dropbox i lokalna baza tej przeglądarki.'));
  if (!first) return;

  const code = (await promptTextDialog('Dla bezpieczeństwa wpisz RESET, żeby potwierdzić przywrócenie ustawień fabrycznych.'));
  if (code !== 'RESET') {
    showMessage('Reset fabryczny anulowany. Nie wpisano RESET.', 'error');
    return;
  }

  const shouldClearDropbox = getStorageMode() === 'dropbox' && hasDropboxConnection() && (await confirmDialog('Wyczyścić także pliki danych w Dropboxie? Jeśli wybierzesz NIE, reset dotyczy tylko tej przeglądarki.'));

  try {
    if (shouldClearDropbox) {
      const entriesToDelete = await getAllEntries();
      if (entriesToDelete.length) rememberDeletedEntries(entriesToDelete);
      await clearEntries();
      await syncDropboxStructuredData({ allLocalYears: true });
    }
  } catch (error) {
    const continueReset = (await confirmDialog(`Nie udało się wyczyścić Dropboxa: ${error.message}. Kontynuować reset lokalny?`));
    if (!continueReset) return;
  }

  // Model znaczeniowy (375 MB–1,15 GB) jest przechowywany osobno; usuwamy go tylko po wyraźnej zgodzie.
  try {
    if (await window.BilansEmbed?.browserModelPresent?.() && (await confirmDialog('Usunąć także pobrany model znaczeniowy EmbeddingGemma 2 z tego urządzenia? Jeśli wybierzesz NIE, model zostanie i nie trzeba go pobierać ponownie.'))) {
      await window.BilansEmbed.deleteBrowserModel({ confirmFirst: false });
    }
  } catch (error) { reportError('reset:factoryResetApp', error, { silent: true }); }

  await deleteIndexedDatabase();
  clearAppLocalStorage();
  await clearAppCachesAndWorkers();

  const reloadUrl = new URL(window.location.href);
  reloadUrl.search = '';
  reloadUrl.searchParams.set('v', `${APP_VERSION}-${Date.now()}`);
  window.location.replace(reloadUrl.toString());
}

export async function clearAppCacheAndReload() {
  const accepted = (await confirmDialog('Wyczyścić cache tej aplikacji i uruchomić ponownie? Dane wpisów w IndexedDB nie zostaną usunięte.'));
  if (!accepted) return;

  try {
    await clearAppCachesAndWorkers();

    showMessage('Cache aplikacji wyczyszczony. Uruchamiam najnowszą wersję.');
    const reloadUrl = new URL(window.location.href);
    reloadUrl.searchParams.set('v', `${APP_VERSION}-${Date.now()}`);
    window.setTimeout(() => window.location.replace(reloadUrl.toString()), 500);
  } catch (error) {
    showMessage(error.message || 'Nie udało się wyczyścić cache aplikacji.', 'error');
  }
}