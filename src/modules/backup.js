import { clearEntries, getAllEntries } from './db.js?v=3.0-2312260913';
import { el } from './dom.js?v=3.0-2312260913';
import { downloadDropboxYear, getStorageMode, hasDropboxConnection, makeExportPayload, syncDropboxStructuredData, updateCloudUi, uploadLocalStateToDropbox } from './dropbox.js?v=3.0-2312260913';
import { markDropboxForceLocalUpload, rememberDeletedEntries } from './entry-meta.js?v=3.0-2312260913';
import { reloadEntries, resetForm } from './form.js?v=3.0-2312260913';
import { buildImportPreview, confirmImportPreview, formatImportResultMessage, importableEntries, importPayload, renderImportPreview } from './import.js?v=3.0-2312260913';
import { duplicateChoiceDialog, duplicateEntryLine, findImportDuplicates } from './semantic.js?v=3.0-2312260913';
import { migrateInventoryLocalStorage } from './inventory-store.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2312260913';
import { alertDialog, confirmDialog, isNetworkAvailable, savePreparedFileDialog, showMessage } from './ui-common.js?v=3.0-2312260913';
import { refreshWalletYearSummariesFromDatabase } from './wallet.js?v=3.0-2312260913';
import { getCachedDataYears, getKnownDataYears, markDataYearsCached, normalizeDataYear, todayISO } from './years.js?v=3.0-2312260913';

export function setupFirstRunMode() {
  const mode = getStorageMode();
  if (!mode && el.startupModePanel) el.startupModePanel.classList.remove('hidden');
}

export async function exportJson() {
  const isDropboxMode = getStorageMode() === 'dropbox';
  const canRefreshDropbox = isDropboxMode && hasDropboxConnection() && isNetworkAvailable();
  if (canRefreshDropbox) {
    if (state.dropboxSyncBusy) {
      await alertDialog('Trwa synchronizacja Dropbox. Poczekaj chwilę i ponów zapis kopii.', { title: 'Synchronizacja w toku' });
      return;
    }
    state.dropboxSyncBusy = true;
    try {
      await syncDropboxStructuredData({ allKnownYears: true, allLocalYears: true });
    } finally {
      state.dropboxSyncBusy = false;
      if (state.dropboxSyncRequestedWhileBusy || state.dropboxForceUploadPending) {
        state.dropboxSyncRequestedWhileBusy = false;
        state.dropboxForceUploadPending = false;
        scheduleDropboxAutoSync({ delay: 250, reason: 'change-during-export' });
      }
    }
  }

  let skippedCloudYears = [];
  if (isDropboxMode) {
    const missingYears = [...getKnownDataYears()].filter(year => !getCachedDataYears().has(year));
    if (missingYears.length && hasDropboxConnection() && isNetworkAvailable()) {
      for (const year of missingYears) {
        try { await downloadDropboxYear(year, { silent: true }); } catch (_) { /* obsłużone niżej */ }
      }
    }
    const stillMissing = [...getKnownDataYears()].filter(year => !getCachedDataYears().has(year));
    if (stillMissing.length) {
      const proceedPartial = await confirmDialog(
        `Nie udało się pobrać z chmury lat: ${stillMissing.join(', ')}. Możesz zapisać kopię lokalną bez tych lat albo anulować i spróbować ponownie po połączeniu z internetem.`,
        {
          title: 'Brak części lat z chmury',
          okLabel: `Zapisz kopię lokalną (bez lat: ${stillMissing.join(', ')})`,
          cancelLabel: 'Anuluj',
          danger: false
        }
      );
      if (!proceedPartial) {
        showMessage('Zapis kopii anulowany. Dane w programie są bez zmian.');
        return;
      }
      skippedCloudYears = stillMissing;
    }
  }

  const completeEntries = await getAllEntries();
  if (!isDropboxMode) {
    const localYears = new Set([todayISO().slice(0, 4)]);
    for (const entry of completeEntries) {
      const year = normalizeDataYear(String(entry?.entryDate || '').slice(0, 4));
      if (year) localYears.add(year);
    }
    markDataYearsCached(localYears);
  }

  migrateInventoryLocalStorage({ rebuild: true, skipSync: true });
  await refreshWalletYearSummariesFromDatabase(getCachedDataYears());
  const payload = makeExportPayload(completeEntries);
  const jsonText = JSON.stringify(payload, null, 2);

  const fileName = `portfel-pro-backup-${todayISO()}.json`;
  const blob = new Blob([jsonText], { type: 'application/json' });
  let saved;
  try {
    saved = await savePreparedFileDialog(blob, fileName, {
      title: 'Kopia danych gotowa',
      text: `Dotknij „Zapisz kopię”, aby zapisać plik ${fileName} w folderze Pobrane, albo użyj „Kopiuj JSON”, aby skopiować treść kopii do schowka.`,
      okLabel: 'Zapisz kopię',
      textContent: jsonText,
      allowCopy: true
    });
  } catch (error) {
    await alertDialog(error?.message || 'Nie udało się zapisać pliku kopii na urządzeniu.', { title: 'Błąd zapisu kopii', danger: true });
    return;
  }
  if (!saved) {
    showMessage('Zapis kopii anulowany. Dane w programie są bez zmian.');
    return;
  }
  const preview = buildImportPreview(payload, { replace: false, applyDeletions: false });
  renderImportPreview(preview, fileName);
  const freshnessNote = skippedCloudYears.length
    ? `Kopia lokalna bez niepobranych lat z Dropboxa: ${skippedCloudYears.join(', ')}.`
    : canRefreshDropbox
      ? 'Sprawdzono wszystkie roczne pliki Dropbox.'
      : 'Kopia przedstawia pełny lokalny stan bazy.';
  const saveNote = saved.method === 'native'
    ? `Kopia zapisana w folderze Pobrane: ${saved.location || fileName}.`
    : saved.method === 'copy'
      ? `Skopiowano kopię JSON do schowka (${fileName}).`
      : saved.method === 'share'
        ? `Kopia udostępniona: ${fileName}.`
        : `Przekazano kopię ${fileName} do pobrania (folder Pobrane).`;
  showMessage(`${saveNote} Wpisy: ${preview.entriesValid}, ruchy magazynowe: ${preview.inventoryMovements}, do sprawdzenia: ${preview.inventoryPending}. ${freshnessNote}`);
  await reloadEntries();
}

export async function importJson(file, options = {}) {
  const rawText = await file.text();
  const text = rawText.replace(/^\uFEFF/, '').trim();
  if (!text) throw new Error('Wybrany plik JSON jest pusty.');
  let payload;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    throw new Error(`Nie udało się odczytać JSON: ${error.message}`);
  }

  const preview = buildImportPreview(payload, options);
  // 3.0: przy scalaniu sprawdzamy możliwe duplikaty (model, gdy wczytany; inaczej porównanie tekstowe).
  let skipImportIndexes = null;
  if (!options.replace && options.showPreview !== false) {
    const found = await findImportDuplicates(importableEntries(payload)).catch(() => []);
    if (found.length) {
      preview.possibleDuplicates = found.length;
      const html = '<p>W pliku są wpisy podobne do już zapisanych (kwota ±1%, data ±3 dni, podobny opis):</p><ul class="duplicate-list">'
        + found.slice(0, 8).map(item => '<li>' + duplicateEntryLine(item.entry) + '<br>↔ ' + (item.inBatch ? 'inny wpis z pliku: ' : 'zapisany: ') + duplicateEntryLine(item.match) + '</li>').join('')
        + (found.length > 8 ? '<li>… i ' + (found.length - 8) + ' kolejnych</li>' : '') + '</ul>';
      const answer = await duplicateChoiceDialog({ title: 'Możliwe duplikaty w imporcie', html, choices: [
        { value: 'all', label: 'Importuj wszystko' },
        { value: 'skip', label: 'Pomiń podejrzane (' + found.length + ')', className: 'secondary' },
        { value: 'cancel', label: 'Anuluj', className: 'ghost' }
      ] });
      if (answer === 'cancel') { showMessage('Import anulowany. Dane nie zostały zmienione.', 'error'); return { canceled: true }; }
      if (answer === 'skip') { skipImportIndexes = new Set(found.map(item => item.index)); preview.skipDuplicates = true; }
    }
  }
  const shouldContinue = options.showPreview === false ? true : await confirmImportPreview(preview, file?.name || 'wybrany plik JSON');
  if (!shouldContinue) {
    showMessage('Import anulowany. Dane nie zostały zmienione.', 'error');
    return { canceled: true };
  }

  window.clearTimeout(state.dropboxSyncTimer);
  const result = await importPayload(payload, { ...options, silent: true, confirmReplace: false, skipImportIndexes });
  if (result?.canceled) return result;
  markDropboxForceLocalUpload(options.replace ? 'json-replace' : 'json-merge');
  const finalMessage = formatImportResultMessage(result);
  if (getStorageMode() === 'dropbox' && hasDropboxConnection()) {
    await uploadLocalStateToDropbox(`${finalMessage} Import JSON zapisany do Dropbox.`);
  } else {
    updateCloudUi('Import JSON zakończony lokalnie. Po podłączeniu Dropboxa program jednorazowo wyśle tę bazę do chmury.');
    showMessage(finalMessage);
  }
  return result;
}

export async function handleClearAll() {
  const entriesToDelete = await getAllEntries();

  if (!entriesToDelete.length) {
    showMessage('Nie ma danych do usunięcia.');
    return;
  }

  const first = (await confirmDialog('Usunąć wszystkie wpisy z lokalnej bazy tej przeglądarki?'));
  if (!first) return;

  const second = (await confirmDialog('To jest operacja nieodwracalna, jeśli nie masz eksportu JSON. Na pewno usunąć?'));
  if (!second) return;

  rememberDeletedEntries(entriesToDelete);
  await clearEntries();
  resetForm();
  await reloadEntries();
  showMessage('Wszystkie dane zostały usunięte.');
  scheduleDropboxAutoSync();
}