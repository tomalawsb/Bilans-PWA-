import { kvFlush } from './kv-store.js?v=3.0-2312260913';
import { DROPBOX_OAUTH_KEY, DROPBOX_SYNC_STATE_KEY, DROPBOX_TOKEN_KEY } from './config.js?v=3.0-2312260913';
import { getStorageMode, hasDropboxConnection, markDropboxSyncPending, setStorageMode, syncDropboxStructuredData, updateCloudUi, uploadLocalStateToDropbox } from './dropbox.js?v=3.0-2312260913';
import { clearDropboxForceLocalUpload, hasDropboxForceLocalUpload } from './entry-meta.js?v=3.0-2312260913';
import { reloadEntries } from './form.js?v=3.0-2312260913';
import { refreshAvailableDataYears } from './history.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { confirmDialog, isNetworkAvailable, showMessage } from './ui-common.js?v=3.0-2312260913';

export function reportDropboxSyncError(error, options = {}) {
  const manual = Boolean(options.manual);
  markDropboxSyncPending();
  if (!isNetworkAvailable() || error?.name === 'AbortError' || /failed to fetch|network|brak internetu|load failed|offline/i.test(String(error?.message || ''))) {
    updateCloudUi();
    if (manual) showMessage('Nie udało się połączyć z Dropbox. Dane pozostają bezpiecznie zapisane lokalnie.');
    return;
  }
  const message = `Błąd synchronizacji Dropbox: ${error?.message || 'nieznany błąd'}`;
  updateCloudUi(message);
  showMessage(message, 'error');
}

export function scheduleDropboxAutoSync(options = {}) {
  if (getStorageMode() !== 'dropbox' || !hasDropboxConnection()) return;
  markDropboxSyncPending();
  window.clearTimeout(state.dropboxSyncTimer);
  if (!isNetworkAvailable()) {
    updateCloudUi();
    return;
  }
  const delay = Math.max(250, Number(options.delay || 1200));
  state.dropboxSyncTimer = window.setTimeout(() => syncDropboxNow().catch(reportDropboxSyncError), delay);
}

export async function syncDropboxNow(options = {}) {
  const manual = Boolean(options.manual);
  if (getStorageMode() !== 'dropbox') {
    updateCloudUi('Tryb lokalny. Dropbox nie jest używany.');
    if (manual) showMessage('Program pracuje lokalnie. Wybierz tryb Dropbox, aby synchronizować.', 'error');
    return { skipped: true };
  }
  if (!hasDropboxConnection()) {
    updateCloudUi('Tryb Dropbox wybrany, ale konto nie jest jeszcze połączone.');
    if (manual) showMessage('Dropbox nie jest połączony.', 'error');
    return { skipped: true };
  }
  if (!isNetworkAvailable()) {
    markDropboxSyncPending();
    updateCloudUi();
    if (manual) showMessage('Brak internetu. Dane są bezpiecznie zapisane lokalnie i zsynchronizują się później.');
    return { offline: true };
  }
  if (state.storageWriteFailed) {
    // F3: po nieudanym zapisie lokalnym nie wysyłamy niepełnego stanu na inne urządzenia.
    updateCloudUi('Synchronizacja wstrzymana – nie udało się zapisać danych lokalnie.');
    if (manual) showMessage('Synchronizacja wstrzymana: zapis danych na tym urządzeniu się nie powiódł. Zrób eksport JSON i odśwież program.', 'error');
    return { skipped: true, reason: 'storage' };
  }
  await kvFlush();
  if (hasDropboxForceLocalUpload()) {
    window.clearTimeout(state.dropboxSyncTimer);
    await uploadLocalStateToDropbox('Po imporcie JSON wykonano jednorazowy zapis lokalnej bazy do Dropbox. Następne synchronizacje działają normalnie.');
    return;
  }
  if (state.dropboxSyncBusy) {
    state.dropboxSyncRequestedWhileBusy = true;
    return { queued: true };
  }
  state.dropboxSyncBusy = true;
  updateCloudUi('Synchronizuję z Dropbox...');
  let finalMessage = '';
  try {
    await syncDropboxStructuredData();
    await refreshAvailableDataYears();
    await reloadEntries();
    finalMessage = '';
    updateCloudUi(finalMessage);
  } finally {
    state.dropboxSyncBusy = false;
    updateCloudUi(finalMessage);
    if (state.dropboxSyncRequestedWhileBusy) {
      state.dropboxSyncRequestedWhileBusy = false;
      scheduleDropboxAutoSync({ delay: 250, reason: 'change-during-sync' });
    }
  }
  if (state.dropboxForceUploadPending || hasDropboxForceLocalUpload()) {
    state.dropboxForceUploadPending = false;
    await uploadLocalStateToDropbox('Po zakończeniu poprzedniej synchronizacji zapisano lokalną bazę do Dropbox.');
  }
  if (manual) showMessage('Synchronizacja Dropbox zakończona.');
  return { synced: true };
}

export async function disconnectDropbox() {
  if (!hasDropboxConnection()) {
    updateCloudUi('Dropbox jest już odłączony.');
    return;
  }
  if (!(await confirmDialog('Odłączyć Dropbox od tej przeglądarki? Dane lokalne zostaną w programie.'))) return;
  window.clearTimeout(state.dropboxSyncTimer);
  localStorage.removeItem(DROPBOX_TOKEN_KEY);
  localStorage.removeItem(DROPBOX_OAUTH_KEY);
  localStorage.removeItem(DROPBOX_SYNC_STATE_KEY);
  clearDropboxForceLocalUpload();
  setStorageMode('local');
  updateCloudUi('Dropbox odłączony. Program pracuje lokalnie.');
}