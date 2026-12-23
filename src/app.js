import { setupPrivacySettings } from './modules/privacy-ui.js?v=3.0-2312260933';
import { loadKvStore, migrateLocalStorageToKv, onKvWriteFailure } from './modules/kv-store.js?v=3.0-2312260933';
import { getIndexedDbKeys, onStorageFailure } from './modules/storage.js?v=3.0-2312260933';
import { APP_VERSION } from './modules/config.js?v=3.0-2312260933';
// Portfel PRO – punkt wejścia aplikacji (moduł ES). Logika jest w src/modules/.
import { applyModelSuggestion, requestModelSuggestions } from './modules/ai-parse.js?v=3.0-2312260933';
import { exportJson, handleClearAll, importJson, setupFirstRunMode } from './modules/backup.js?v=3.0-2312260933';
import { ensureDataYearAvailable, renderCalendar, renderYearCalendar, selectCalendarDate, shiftCalendarMonth, shiftCalendarYear } from './modules/calendar.js?v=3.0-2312260933';
import { getAllCategories, loadCustomCategories, handleCategoryFormSubmit, handleCustomCategoryClick, refreshCategorySelects, renderCustomCategoriesList } from './modules/categories.js?v=3.0-2312260933';
import { openDatabase, seedDefaultTagRules } from './modules/db.js?v=3.0-2312260933';
import { bindElements, el, runUiBindingAudit } from './modules/dom.js?v=3.0-2312260933';
import { getStorageMode, handleDropboxOAuthReturn, hasDropboxConnection, saveDropboxConfig, setStorageMode, startDropboxAuth, updateCloudUi, uploadLocalStateToDropbox } from './modules/dropbox.js?v=3.0-2312260933';
import { getDeviceId, hasDropboxForceLocalUpload } from './modules/entry-meta.js?v=3.0-2312260933';
import { clearDropTargets, handleCalendarDragOver, handleCalendarDrop, handleEntryDragEnd, handleEntryDragStart } from './modules/entry-move.js?v=3.0-2312260933';
import { fillSelect, reloadEntries, resetForm } from './modules/form.js?v=3.0-2312260933';
import { applyFilters, handleEntriesClick, handleFormSubmit, handleHistoryYearFiltersChange, handleReportMonthChange, refreshAvailableDataYears, renderHistoryYearFilters, watchHistoryViewport } from './modules/history.js?v=3.0-2312260933';
import { ensureEntrySyncIds } from './modules/import-normalize.js?v=3.0-2312260933';
import { migrateInventoryLocalStorage } from './modules/inventory-store.js?v=3.0-2312260933';
import { setupAiAndInventory } from './modules/inventory-ui.js?v=3.0-2312260933';
import { clearAllLearningRules, handleLearningRulesClick, reloadLearningRules } from './modules/learning.js?v=3.0-2312260933';
import { setTodayHeader, updateTodayNamedays } from './modules/namedays.js?v=3.0-2312260933';
import { closeInlineTile, handleAddParsedEntries, handleParseText, invalidatePendingRecognition, openInlineTile, renderParsePreview, updateParsedDraftFromElement } from './modules/parse-preview.js?v=3.0-2312260933';
import { exportCalendarPng, printCalendarPdf } from './modules/print.js?v=3.0-2312260933';
import { isFileProtocol, registerServiceWorker, setupInstallPrompt } from './modules/pwa.js?v=3.0-2312260933';
import { clearMainReportReorderState, handleMainReportPointerDown, handleMainReportPointerEnd, handleMainReportPointerMove, handleMainReportSettingsChange, renderMainReportSettings, resetMainReportSettings } from './modules/reports.js?v=3.0-2312260933';
import { clearAppCacheAndReload, factoryResetApp } from './modules/reset.js?v=3.0-2312260933';
import { findDuplicatesInHistory, handleDuplicatesClick, scheduleBackgroundIndexing } from './modules/semantic.js?v=3.0-2312260933';
import { state } from './modules/state.js?v=3.0-2312260933';
import { disconnectDropbox, reportDropboxSyncError, syncDropboxNow } from './modules/sync.js?v=3.0-2312260933';
import { handleTagRuleSubmit, handleTagRulesClick, renderTagRules } from './modules/tag-rules-ui.js?v=3.0-2312260933';
import { setupThemes } from './modules/theme.js?v=3.0-2312260933';
import { confirmDialog, isNetworkAvailable, reportError, setupNetworkLifecycle, setupSmartTooltips, alertDialog, showMessage, showPersistentAlert } from './modules/ui-common.js?v=3.0-2312260933';
import { closeVoiceMode, copyVoiceTextToParser, openVoiceMode, renderVoicePreview, saveVoiceParsedEntries, setVoiceButtonsState, setVoiceStatus, setupVoiceMode, startVoiceRecording, stopVoiceRecording } from './modules/voice.js?v=3.0-2312260933';
import { handleWalletReportClick, openWalletMoveDialog, openWalletSetDialog } from './modules/wallet.js?v=3.0-2312260933';
import { handleReportsClick } from './modules/report-view.js?v=3.0-2312260933';
import { handleTidyClick } from './modules/tidy-other.js?v=3.0-2312260933';
import { handleFormSuggestionClick, openNewEntryForm, scheduleFormSuggestions } from './modules/entry-form-assist.js?v=3.0-2312260933';
import { applyCalendarYearRollover, todayISO } from './modules/years.js?v=3.0-2312260933';

function setupTabs() {
  const buttons = Array.from(document.querySelectorAll('[data-tab]'));
  const pages = Array.from(document.querySelectorAll('[data-tab-page]'));
  if (!buttons.length || !pages.length) return;
  const moreTabs = new Set(Array.from(el.moreMenu?.querySelectorAll('[data-tab]') || []).map(node => node.dataset.tab));

  const setMoreOpen = open => {
    if (!el.moreMenu || !el.moreMenuButton) return;
    el.moreMenu.classList.toggle('open', open);
    el.moreMenuButton.setAttribute('aria-expanded', open ? 'true' : 'false');
    el.moreMenuBackdrop?.classList.toggle('hidden', !open);
  };

  let currentTab = 'start';
  const activate = (tabName, options = {}) => {
    const safeTab = pages.some(page => page.dataset.tabPage === tabName) ? tabName : 'start';
    buttons.forEach(button => {
      const active = button.dataset.tab === safeTab;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    });
    el.moreMenuButton?.classList.toggle('active', moreTabs.has(safeTab));
    pages.forEach(page => page.classList.toggle('active', page.dataset.tabPage === safeTab));
    setMoreOpen(false);
    if (options.scroll !== false && safeTab !== currentTab) window.scrollTo({ top: 0, behavior: 'auto' });
    currentTab = safeTab;
  };

  buttons.forEach(button => {
    button.addEventListener('click', () => activate(button.dataset.tab));
  });

  const menuItems = () => Array.from(el.moreMenu?.querySelectorAll('[role="menuitem"]') || []);
  el.moreMenuButton?.addEventListener('click', event => {
    event.stopPropagation();
    const willOpen = !el.moreMenu.classList.contains('open');
    setMoreOpen(willOpen);
    // U4: otwarcie z klawiatury przenosi fokus na pierwszą pozycję menu.
    if (willOpen && event.detail === 0) menuItems()[0]?.focus();
  });
  el.moreMenuButton?.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    setMoreOpen(true);
    const items = menuItems();
    (event.key === 'ArrowUp' ? items[items.length - 1] : items[0])?.focus();
  });
  el.moreMenu?.addEventListener('keydown', event => {
    const items = menuItems();
    const index = items.indexOf(document.activeElement);
    const moves = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 };
    if (event.key in moves) {
      event.preventDefault();
      items[(moves[event.key] + items.length) % items.length]?.focus();
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      setMoreOpen(false);
      if (event.key === 'Escape') el.moreMenuButton?.focus();
    }
  });
  el.moreMenuBackdrop?.addEventListener('click', () => setMoreOpen(false));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') setMoreOpen(false);
  });
  document.addEventListener('click', event => {
    if (el.moreMenu?.classList.contains('open') && !el.moreMenu.contains(event.target)) setMoreOpen(false);
  });

  document.querySelectorAll('[data-jump-tab]').forEach(button => {
    button.addEventListener('click', () => activate(button.dataset.jumpTab));
  });

  // Po każdym ponownym wejściu do aplikacji startujemy zawsze od zakładki Bilans.
  try { localStorage.removeItem('bilans-pwa-active-tab'); } catch (error) { reportError('app:setupTabs', error, { silent: true }); }
  const hashTab = String(window.location.hash || '').replace(/^#/, '');
  activate(hashTab || 'start', { scroll: false });
}

function openFilePicker(input) {
  if (!input) return;
  input.value = '';
  input.click();
}

function bindEvents() {
  el.entryForm.addEventListener('submit', handleFormSubmit);
  el.tagRuleForm.addEventListener('submit', event => handleTagRuleSubmit(event).catch(error => showMessage(error.message, 'error')));
  if (el.tagRulesList) el.tagRulesList.addEventListener('click', handleTagRulesClick);
  if (el.learningRulesList) el.learningRulesList.addEventListener('click', handleLearningRulesClick);
  if (el.learningClearButton) el.learningClearButton.addEventListener('click', () => clearAllLearningRules().catch(error => showMessage(error.message, 'error')));
  if (el.mainReportSettings) el.mainReportSettings.addEventListener('change', handleMainReportSettingsChange);
  if (el.mainReport) {
    el.mainReport.addEventListener('pointerdown', handleMainReportPointerDown);
    el.mainReport.addEventListener('pointermove', handleMainReportPointerMove, { passive: false });
    el.mainReport.addEventListener('pointerup', handleMainReportPointerEnd);
    el.mainReport.addEventListener('pointercancel', handleMainReportPointerEnd);
    // Po aktywacji przeciągania dotykiem strona nie może się przewijać ani otwierać menu kontekstowego.
    el.mainReport.addEventListener('touchmove', event => {
      if (state.mainReportReorderState?.active && event.cancelable) event.preventDefault();
    }, { passive: false });
    el.mainReport.addEventListener('contextmenu', event => {
      if (state.mainReportReorderState?.touch) event.preventDefault();
    });
    el.mainReport.addEventListener('lostpointercapture', event => {
      if (state.mainReportReorderState?.active) handleMainReportPointerEnd(event);
      else clearMainReportReorderState();
    });
  }
  if (el.reportMonth) el.reportMonth.addEventListener('change', () => handleReportMonthChange().catch(error => showMessage(error.message, 'error')));
  if (el.historyYearFilters) el.historyYearFilters.addEventListener('change', () => handleHistoryYearFiltersChange().catch(error => showMessage(error.message, 'error')));
  if (el.categoryForm) el.categoryForm.addEventListener('submit', event => handleCategoryFormSubmit(event).catch(error => showMessage(error.message, 'error')));
  if (el.customCategoriesList) el.customCategoriesList.addEventListener('click', handleCustomCategoryClick);
  if (el.mainReportResetButton) el.mainReportResetButton.addEventListener('click', resetMainReportSettings);
  // 3.0: portfel (Ustaw stan, Bankomat / Bank, historia korekt), wspólny okres Raportów, „Uporządkuj Inne”.
  if (el.walletSetButton) el.walletSetButton.addEventListener('click', () => openWalletSetDialog().catch(error => showMessage(error.message, 'error')));
  if (el.walletMoveButton) el.walletMoveButton.addEventListener('click', () => openWalletMoveDialog().catch(error => showMessage(error.message, 'error')));
  if (el.walletReport) el.walletReport.addEventListener('click', event => handleWalletReportClick(event).catch(error => showMessage(error.message, 'error')));
  document.getElementById('reportsRoot')?.addEventListener('click', handleReportsClick);
  document.getElementById('tidyOtherPanel')?.addEventListener('click', event => handleTidyClick(event).catch(error => showMessage(error.message, 'error')));
  document.getElementById('addManualEntryButton')?.addEventListener('click', openNewEntryForm);
  document.getElementById('entryFormSuggestions')?.addEventListener('click', handleFormSuggestionClick);
  for (const field of [el.description, el.amount, el.entryType, el.originalText]) field?.addEventListener('input', scheduleFormSuggestions);
  document.getElementById('tagRulesSearch')?.addEventListener('input', () => renderTagRules());
  document.getElementById('startDictateButton')?.addEventListener('click', openVoiceMode);
  document.querySelector('.wallet-start-card')?.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.currentTarget.click(); }
  });
  document.getElementById('embedRetryButton')?.addEventListener('click', () => {
    requestModelSuggestions().catch(() => window.BilansEmbed?.status('Model znaczeniowy jest niedostępny. Działa parser.'));
  });
  el.parseButton.addEventListener('click', handleParseText);
  if (el.addParsedBottomButton) {
    el.addParsedBottomButton.addEventListener('click', () => handleAddParsedEntries().catch(error => showMessage(error.message, 'error')));
  }
  el.parsePreview.addEventListener('input', event => updateParsedDraftFromElement(event.target));
  el.parsePreview.addEventListener('change', event => {
    updateParsedDraftFromElement(event.target);
    // Wybór z listy lub kalendarza zamyka kafelek; pola tekstowe zamyka Enter/Escape.
    const tile = event.target.closest?.('[data-tile]');
    if (tile && (event.target.tagName === 'SELECT' || event.target.type === 'date')) closeInlineTile(tile, { focusButton: true });
  });
  el.parsePreview.addEventListener('keydown', event => {
    const tile = event.target.closest?.('[data-tile].editing');
    if (!tile || !event.target.matches?.('[data-field]')) return;
    if (event.key === 'Escape' || (event.key === 'Enter' && event.target.tagName === 'INPUT')) {
      event.preventDefault();
      if (event.key === 'Enter') updateParsedDraftFromElement(event.target);
      closeInlineTile(tile, { focusButton: true });
    }
  });
  el.parsePreview.addEventListener('click', event => {
    if (state.parseSaveInProgress) return;
    const paymentButton = event.target.closest('[data-payment-choice]');
    if (paymentButton) {
      const index = Number(paymentButton.closest('[data-parse-index]')?.dataset.parseIndex);
      if (Number.isInteger(index) && state.parsedDrafts[index] && ['karta', 'blik', 'gotówka', 'bank'].includes(paymentButton.dataset.paymentChoice)) {
        state.parsedDrafts[index].paymentMethod = paymentButton.dataset.paymentChoice;
        delete state.parsedDrafts[index].paymentDefaulted;
        renderParsePreview();
      }
      return;
    }
    const openButton = event.target.closest('[data-parse-open]');
    if (openButton) {
      openInlineTile(openButton);
      return;
    }
    const actionButton = event.target.closest('[data-parse-action]');
    if (!actionButton || actionButton.disabled) return;
    const index = Number(actionButton.closest('[data-parse-index]')?.dataset.parseIndex);
    if (!Number.isInteger(index) || !state.parsedDrafts[index]) return;
    if (actionButton.dataset.parseAction === 'model-apply') {
      state.parsedDrafts[index] = applyModelSuggestion(state.parsedDrafts[index]);
      invalidatePendingRecognition();
      renderParsePreview();
      renderVoicePreview();
    } else if (['store-accept', 'inventory-accept'].includes(actionButton.dataset.parseAction)) {
      const entry = state.parsedDrafts[index];
      if (actionButton.dataset.parseAction === 'store-accept' && entry.storeSuggestion) { entry.store = entry.storeSuggestion.name; delete entry.storeSuggestion; }
      if (actionButton.dataset.parseAction === 'inventory-accept' && entry.inventorySuggestion) { entry.inventoryProduct = entry.inventorySuggestion.name; delete entry.inventorySuggestion; }
      // 3.0: przyjęcie sklepu lub pozycji magazynu nie przerywa liczenia podpowiedzi kategorii.
      renderParsePreview();
    } else if (['store-change', 'inventory-change'].includes(actionButton.dataset.parseAction)) {
      const field = actionButton.dataset.parseAction === 'store-change' ? 'store' : 'inventoryProduct';
      const toggle = actionButton.closest('[data-parse-index]')?.querySelector('[data-parse-open="' + field + '"]');
      if (toggle) openInlineTile(toggle);
    } else if (actionButton.dataset.parseAction === 'model-dismiss') {
      delete state.parsedDrafts[index].modelSuggestion;
      invalidatePendingRecognition();
      renderParsePreview();
    } else if (actionButton.dataset.parseAction === 'discard') {
      invalidatePendingRecognition();
      // Odrzucanie nie wymaga walidacji innych pozycji.
      state.parsedDrafts.splice(index, 1);
      renderParsePreview();
      showMessage('Odrzucono pozycję. Nie została zapisana.');
    } else if (actionButton.dataset.parseAction === 'approve') {
      handleAddParsedEntries(index).catch(error => {
        showMessage(error.message || 'Nie udało się zapisać pozycji.', 'error');
      });
    }
  });
  if (el.cacheResetButton) el.cacheResetButton.addEventListener('click', clearAppCacheAndReload);
  el.quickText.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      handleParseText();
    }
  });

  if (el.voiceCloseButton) el.voiceCloseButton.addEventListener('click', closeVoiceMode);
  if (el.voiceRecordButton) el.voiceRecordButton.addEventListener('click', startVoiceRecording);
  if (el.voiceStopButton) el.voiceStopButton.addEventListener('click', stopVoiceRecording);
  if (el.voiceParseButton) el.voiceParseButton.addEventListener('click', async () => {
    try {
      await copyVoiceTextToParser();
      setVoiceStatus(`Rozpoznano ${state.parsedDrafts.length} wpis. Sprawdź i zapisz.`);
    } catch (error) {
      setVoiceStatus(error.message || 'Nie udało się rozpoznać tekstu.', 'error');
      showMessage(error.message || 'Nie udało się rozpoznać tekstu.', 'error');
    }
  });
  if (el.voiceSaveButton) el.voiceSaveButton.addEventListener('click', () => saveVoiceParsedEntries().catch(error => {
    setVoiceStatus(error.message || 'Nie udało się zapisać wpisów.', 'error');
    showMessage(error.message || 'Nie udało się zapisać wpisów.', 'error');
  }));
  if (el.voiceText) el.voiceText.addEventListener('input', () => setVoiceButtonsState(false));

  el.calendarPrevButton.addEventListener('click', () => shiftCalendarMonth(-1).catch(error => showMessage(error.message, 'error')));
  el.calendarNextButton.addEventListener('click', () => shiftCalendarMonth(1).catch(error => showMessage(error.message, 'error')));
  el.calendarTodayButton.addEventListener('click', async () => {
    const today = todayISO();
    if (!await ensureDataYearAvailable(today.slice(0, 4), 'kalendarz')) return;
    state.calendarMonth = today.slice(0, 7);
    state.selectedCalendarDate = today;
    await reloadEntries();
    renderCalendar();
  });
  el.calendarClearDayButton.addEventListener('click', () => {
    state.selectedCalendarDate = '';
    el.filterFrom.value = '';
    el.filterTo.value = '';
    applyFilters();
    showMessage('Filtr dnia został wyczyszczony.');
  });
  el.calendarGrid.addEventListener('click', event => {
    const button = event.target.closest('button[data-date]');
    if (!button) return;
    selectCalendarDate(button.dataset.date).catch(error => showMessage(error.message, 'error'));
  });
  el.calendarGrid.addEventListener('dragover', handleCalendarDragOver);
  el.calendarGrid.addEventListener('dragleave', event => {
    if (!el.calendarGrid.contains(event.relatedTarget)) clearDropTargets();
  });
  el.calendarGrid.addEventListener('drop', handleCalendarDrop);
  el.calendarDayDetails.addEventListener('click', handleEntriesClick);
  el.calendarDayDetails.addEventListener('dragstart', handleEntryDragStart);
  el.calendarDayDetails.addEventListener('dragend', handleEntryDragEnd);
  el.yearPrevButton.addEventListener('click', () => shiftCalendarYear(-1).catch(error => showMessage(error.message, 'error')));
  el.yearNextButton.addEventListener('click', () => shiftCalendarYear(1).catch(error => showMessage(error.message, 'error')));
  el.yearTodayButton.addEventListener('click', async () => {
    const today = todayISO();
    if (!await ensureDataYearAvailable(today.slice(0, 4), 'kalendarz roczny')) return;
    state.calendarYear = Number(today.slice(0, 4));
    state.selectedCalendarDate = today;
    state.calendarMonth = today.slice(0, 7);
    await reloadEntries();
    renderYearCalendar();
    renderCalendar();
  });
  el.yearCalendarGrid.addEventListener('click', event => {
    const button = event.target.closest('button[data-date]');
    if (!button) return;
    selectCalendarDate(button.dataset.date).catch(error => showMessage(error.message, 'error'));
  });
  el.yearCalendarGrid.addEventListener('dragover', handleCalendarDragOver);
  el.yearCalendarGrid.addEventListener('dragleave', event => {
    if (!el.yearCalendarGrid.contains(event.relatedTarget)) clearDropTargets();
  });
  el.yearCalendarGrid.addEventListener('drop', handleCalendarDrop);
  el.yearTopDays.addEventListener('click', event => {
    const button = event.target.closest('button[data-date]');
    if (!button) return;
    selectCalendarDate(button.dataset.date).catch(error => showMessage(error.message, 'error'));
  });
  el.cancelEditButton.addEventListener('click', resetForm);
  el.entryEditDialog?.querySelectorAll('[data-close-edit]').forEach(button => button.addEventListener('click', resetForm));
  el.entryEditDialog?.addEventListener('cancel', event => {
    event.preventDefault();
    resetForm();
  });
  el.filterForm.addEventListener('submit', event => {
    event.preventDefault();
    applyFilters();
  });

  for (const input of [el.searchQuery, el.filterFrom, el.filterTo, el.filterType, el.filterScope, el.filterCategory, el.filterPayment]) {
    input.addEventListener('input', applyFilters);
    input.addEventListener('change', applyFilters);
  }

  document.getElementById('semanticSearch')?.addEventListener('change', applyFilters);
  document.getElementById('findDuplicatesButton')?.addEventListener('click', () => findDuplicatesInHistory().catch(error => showMessage(error.message, 'error')));
  document.getElementById('duplicatesPanel')?.addEventListener('click', event => { handleDuplicatesClick(event); });
  window.addEventListener('bilans-embed-ready', () => { scheduleBackgroundIndexing().catch(error => reportError('semantic:index', error, { silent: true })); });

  el.clearFiltersButton.addEventListener('click', () => {
    state.selectedCalendarDate = '';
    el.filterForm.reset();
    renderHistoryYearFilters();
    applyFilters();
  });

  el.entriesTableBody.addEventListener('click', handleEntriesClick);
  el.entriesTableBody.addEventListener('dragstart', handleEntryDragStart);
  el.entriesTableBody.addEventListener('dragend', handleEntryDragEnd);
  el.mobileEntries.addEventListener('click', handleEntriesClick);
  el.mobileEntries.addEventListener('dragstart', handleEntryDragStart);
  el.mobileEntries.addEventListener('dragend', handleEntryDragEnd);
  el.syncExportButton.addEventListener('click', () => exportJson().catch(error => alertDialog(error.message || 'Nie udało się wyeksportować kopii.', { title: 'Błąd eksportu kopii danych', danger: true })));
  el.exportMonthPngButton.addEventListener('click', () => exportCalendarPng('month').catch(error => showMessage(error.message, 'error')));
  el.exportYearPngButton.addEventListener('click', () => exportCalendarPng('year').catch(error => showMessage(error.message, 'error')));
  el.printMonthPdfButton.addEventListener('click', () => printCalendarPdf('month'));
  el.printYearPdfButton.addEventListener('click', () => printCalendarPdf('year'));
  if (el.clearAllButton) {
    el.clearAllButton.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      handleClearAll().catch(error => showMessage(error.message, 'error'));
    });
  }
  if (el.factoryResetButton) {
    el.factoryResetButton.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      factoryResetApp().catch(error => showMessage(error.message || 'Nie udało się przywrócić ustawień fabrycznych.', 'error'));
    });
  }
  const handleImportChange = (event, options = {}) => {
    const file = event.target.files?.[0];
    if (!file) return;
    importJson(file, options)
      .catch(error => showMessage(error.message || 'Nie udało się zaimportować pliku.', 'error'))
      .finally(() => { event.target.value = ''; });
  };

  if (el.syncImportButton && el.syncImportInput) {
    el.syncImportButton.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      openFilePicker(el.syncImportInput);
    });
    el.syncImportInput.addEventListener('change', event => handleImportChange(event, { replace: false, applyDeletions: false }));
  }

  if (el.replaceImportButton && el.replaceImportInput) {
    el.replaceImportButton.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      openFilePicker(el.replaceImportInput);
    });
    el.replaceImportInput.addEventListener('change', event => handleImportChange(event, { replace: true, applyDeletions: false }));
  }

  if (el.chooseLocalModeButton) el.chooseLocalModeButton.addEventListener('click', () => {
    setStorageMode('local');
    el.startupModePanel?.classList.add('hidden');
    showMessage('Wybrano pracę lokalną. Dane będą zapisane w tej przeglądarce.');
  });
  if (el.chooseDropboxModeButton) el.chooseDropboxModeButton.addEventListener('click', () => {
    setStorageMode('dropbox');
    el.startupModePanel?.classList.add('hidden');
    document.querySelector('[data-tab="sync"]')?.click();
    updateCloudUi('Kliknij „Połącz z Dropbox”, zaloguj się i zatwierdź dostęp.');
  });
  if (el.storageModeSelect) el.storageModeSelect.addEventListener('change', event => {
    setStorageMode(event.target.value);
    if (event.target.value === 'dropbox') {
      if (hasDropboxConnection() && hasDropboxForceLocalUpload()) {
        uploadLocalStateToDropbox('Lokalna baza została jednorazowo zapisana do Dropbox po zmianie trybu.').catch(error => showMessage(error.message, 'error'));
      } else if (hasDropboxConnection()) {
        updateCloudUi('Dropbox połączony. Możesz kliknąć „Synchronizuj teraz”.');
      } else {
        updateCloudUi('Kliknij „Połącz z Dropbox”, zaloguj się i zatwierdź dostęp.');
      }
    } else {
      updateCloudUi('Tryb lokalny. Dane są zapisane tylko w tej przeglądarce.');
    }
  });
  if (el.dropboxAppKeyInput) el.dropboxAppKeyInput.addEventListener('change', saveDropboxConfig);
  if (el.dropboxFilePathInput) el.dropboxFilePathInput.addEventListener('change', saveDropboxConfig);
  if (el.dropboxAdvancedToggle) el.dropboxAdvancedToggle.addEventListener('click', () => {
    el.dropboxAdvancedPanel?.classList.toggle('hidden');
  });
  if (el.dropboxConnectButton) el.dropboxConnectButton.addEventListener('click', () => startDropboxAuth().catch(error => showMessage(error.message, 'error')));
  if (el.dropboxDisconnectButton) el.dropboxDisconnectButton.addEventListener('click', disconnectDropbox);
  if (el.dropboxSyncNowButton) el.dropboxSyncNowButton.addEventListener('click', () => syncDropboxNow({ manual: true }).catch(error => {
    reportDropboxSyncError(error, { manual: true });
  }));

}

async function init() {
  bindElements();
  state.customCategories = loadCustomCategories();
  const today = todayISO();
  document.title = 'Portfel PRO';
  if (el.appVersionBadge) el.appVersionBadge.textContent = APP_VERSION;
  window.PortfelDialog = { confirm: confirmDialog };
  window.addEventListener('error', event => reportError('błąd strony', event.error || event.message, { silent: true }));
  window.addEventListener('unhandledrejection', event => reportError('nieobsłużona obietnica', event.reason, { silent: true }));
  const onWriteFailure = (error, key) => {
    // Bez reportError (zapis dziennika też mógłby się nie udać i zapętlić obsługę).
    state.storageWriteFailed = true;
    console.warn('Nieudany zapis danych', key, error);
    showPersistentAlert(error?.name === 'QuotaExceededError'
      ? 'Brak miejsca na dane w przeglądarce – ostatnie zmiany mogą nie zostać zapisane. Synchronizacja wstrzymana. Zrób eksport JSON i zwolnij miejsce.'
      : 'Nie udało się zapisać danych na urządzeniu. Synchronizacja została wstrzymana, aby nie rozesłać niepełnego stanu. Szczegóły: Ustawienia → Diagnostyka.');
  };
  onStorageFailure(onWriteFailure);
  onKvWriteFailure(onWriteFailure);
  applyCalendarYearRollover();
  state.reportMonth = today.slice(0, 7);
  if (el.reportMonth) el.reportMonth.value = state.reportMonth;
  runUiBindingAudit();
  setTodayHeader('');
  if (isFileProtocol()) {
    showMessage('Program został otwarty bezpośrednio z index.html. Do importu JSON, PWA i cache użyj serwera lokalnego albo GitHub Pages.', 'error');
  }
  if (el.syncInfo) el.syncInfo.textContent = `Tryb „Połącz” dopisuje nowe wpisy i aktualizuje starsze wersje tych samych wpisów. ID urządzenia: ${getDeviceId()}.`;
  refreshCategorySelects();
  if (el.tagRuleCategory.options.length === 0) fillSelect(el.tagRuleCategory, getAllCategories());
  resetForm();
  renderParsePreview();
  setupInstallPrompt();
  setupPrivacySettings();
  watchHistoryViewport();
  registerServiceWorker();

  if (!('indexedDB' in window)) {
    showMessage('Ta przeglądarka nie obsługuje IndexedDB. Program nie zapisze danych lokalnie.', 'error');
    return;
  }

  state.db = await openDatabase();
  await loadKvStore(state.db);
  const kvMigration = await migrateLocalStorageToKv(state.db, getIndexedDbKeys());
  if (kvMigration.migrated) console.info(`Przeniesiono dane z localStorage do IndexedDB: ${kvMigration.migrated} kluczy.`);
  await seedDefaultTagRules();
  await reloadLearningRules();
  await ensureEntrySyncIds();
  await refreshAvailableDataYears();
  renderTagRules();
  renderCustomCategoriesList();
  renderMainReportSettings();
  el.tagRuleCategory.value = 'Inne';
  await reloadEntries();
  refreshCategorySelects();
  renderCustomCategoriesList();
  renderMainReportSettings();
  bindEvents();
  setupTabs();
  setupThemes();
  setupSmartTooltips();
  setupNetworkLifecycle();
  setupVoiceMode();
  migrateInventoryLocalStorage({ rebuild: true, skipSync: true });
  setupAiAndInventory();
  window.setTimeout(updateTodayNamedays, 300);
  updateCloudUi();
  setupFirstRunMode();
  let handledDropboxReturn = false;
  try {
    handledDropboxReturn = await handleDropboxOAuthReturn();
  } catch (error) {
    showMessage(error.message || 'Nie udało się zakończyć logowania Dropbox.', 'error');
  }
  if (!handledDropboxReturn && isNetworkAvailable() && getStorageMode() === 'dropbox' && hasDropboxConnection() && !new URL(window.location.href).searchParams.get('code')) {
    window.setTimeout(() => {
      syncDropboxNow().catch(reportDropboxSyncError);
    }, 2000);
  }
}

init().catch(error => {
  showMessage(error.message || 'Błąd uruchamiania aplikacji.', 'error');
});