import { showMessage } from './ui-common.js?v=3.0-2312260933';

export const el = {};

// Wiązanie elementów DOM wykonywane w init(), dzięki czemu moduły da się importować w testach bez przeglądarki.
export function bindElements() {
  Object.assign(el, {
  todayLabel: document.querySelector('#todayLabel'),
  messageBox: document.querySelector('#messageBox'),
  networkStatus: document.querySelector('#networkStatus'),
  installButton: document.querySelector('#installButton'),
  installVoiceButton: document.querySelector('#installVoiceButton'),
  installStatus: document.querySelector('#installStatus'),
  voiceQuickPanel: document.querySelector('#voiceQuickPanel'),
  voiceCloseButton: document.querySelector('#voiceCloseButton'),
  voiceInstallNowButton: document.querySelector('#voiceInstallNowButton'),
  voiceRecordButton: document.querySelector('#voiceRecordButton'),
  voiceStopButton: document.querySelector('#voiceStopButton'),
  voiceParseButton: document.querySelector('#voiceParseButton'),
  voiceSaveButton: document.querySelector('#voiceSaveButton'),
  voiceStatus: document.querySelector('#voiceStatus'),
  voiceText: document.querySelector('#voiceText'),
  voicePreview: document.querySelector('#voicePreview'),
  cacheResetButton: document.querySelector('#cacheResetButton'),
  appVersionBadge: document.querySelector('#appVersionBadge'),
  quickText: document.querySelector('#quickText'),
  parseButton: document.querySelector('#parseButton'),
  addParsedBottomButton: document.querySelector('#addParsedBottomButton'),
  parseBottomActions: document.querySelector('#parseBottomActions'),
  parseFloatingSummary: document.querySelector('#parseFloatingSummary'),
  parsePreview: document.querySelector('#parsePreview'),
  calendarPrevButton: document.querySelector('#calendarPrevButton'),
  calendarTodayButton: document.querySelector('#calendarTodayButton'),
  calendarNextButton: document.querySelector('#calendarNextButton'),
  calendarClearDayButton: document.querySelector('#calendarClearDayButton'),
  calendarMonthLabel: document.querySelector('#calendarMonthLabel'),
  calendarMonthSummary: document.querySelector('#calendarMonthSummary'),
  calendarGrid: document.querySelector('#calendarGrid'),
  calendarDayDetails: document.querySelector('#calendarDayDetails'),
  moveInfo: document.querySelector('#moveInfo'),
  yearPrevButton: document.querySelector('#yearPrevButton'),
  yearTodayButton: document.querySelector('#yearTodayButton'),
  yearNextButton: document.querySelector('#yearNextButton'),
  yearCalendarLabel: document.querySelector('#yearCalendarLabel'),
  yearCalendarSummary: document.querySelector('#yearCalendarSummary'),
  yearCalendarGrid: document.querySelector('#yearCalendarGrid'),
  yearTopDays: document.querySelector('#yearTopDays'),
  exportMonthPngButton: document.querySelector('#exportMonthPngButton'),
  printMonthPdfButton: document.querySelector('#printMonthPdfButton'),
  exportYearPngButton: document.querySelector('#exportYearPngButton'),
  printYearPdfButton: document.querySelector('#printYearPdfButton'),
  syncExportButton: document.querySelector('#syncExportButton'),
  syncImportButton: document.querySelector('#syncImportButton'),
  syncImportInput: document.querySelector('#syncImportInput'),
  replaceImportButton: document.querySelector('#replaceImportButton'),
  replaceImportInput: document.querySelector('#replaceImportInput'),
  syncInfo: document.querySelector('#syncInfo'),
  importPreviewBox: document.querySelector('#importPreviewBox'),
  startupModePanel: document.querySelector('#startupModePanel'),
  chooseLocalModeButton: document.querySelector('#chooseLocalModeButton'),
  chooseDropboxModeButton: document.querySelector('#chooseDropboxModeButton'),
  storageModeSelect: document.querySelector('#storageModeSelect'),
  dropboxAppKeyInput: document.querySelector('#dropboxAppKeyInput'),
  dropboxAppKeyLabel: document.querySelector('#dropboxAppKeyLabel'),
  dropboxFilePathInput: document.querySelector('#dropboxFilePathInput'),
  dropboxConnectButton: document.querySelector('#dropboxConnectButton'),
  dropboxSyncNowButton: document.querySelector('#dropboxSyncNowButton'),
  dropboxDisconnectButton: document.querySelector('#dropboxDisconnectButton'),
  dropboxAdvancedToggle: document.querySelector('#dropboxAdvancedToggle'),
  dropboxAdvancedPanel: document.querySelector('#dropboxAdvancedPanel'),
  cloudStatus: document.querySelector('#cloudStatus'),
  tagRuleForm: document.querySelector('#tagRuleForm'),
  tagGroupName: document.querySelector('#tagGroupName'),
  tagAliases: document.querySelector('#tagAliases'),
  tagRuleCategory: document.querySelector('#tagRuleCategory'),
  tagRuleType: document.querySelector('#tagRuleType'),
  tagRulesList: document.querySelector('#tagRulesList'),
  learningRulesList: document.querySelector('#learningRulesList'),
  learningSummary: document.querySelector('#learningSummary'),
  learningClearButton: document.querySelector('#learningClearButton'),
  entryForm: document.querySelector('#entryForm'),
  entryEditDialog: document.querySelector('#entryEditDialog'),
  formTitle: document.querySelector('#formTitle'),
  saveButton: document.querySelector('#saveButton'),
  cancelEditButton: document.querySelector('#cancelEditButton'),
  entryDate: document.querySelector('#entryDate'),
  entryType: document.querySelector('#entryType'),
  entryScope: document.querySelector('#entryScope'),
  category: document.querySelector('#category'),
  amount: document.querySelector('#amount'),
  paymentMethod: document.querySelector('#paymentMethod'),
  tags: document.querySelector('#tags'),
  description: document.querySelector('#description'),
  originalText: document.querySelector('#originalText'),
  monthBalance: document.querySelector('#monthBalance'),
  monthDetails: document.querySelector('#monthDetails'),
  allBalance: document.querySelector('#allBalance'),
  allDetails: document.querySelector('#allDetails'),
  startWalletBalance: document.querySelector('#startWalletBalance'),
  startWalletDetails: document.querySelector('#startWalletDetails'),
  startIncome: document.querySelector('#startIncome'),
  startExpense: document.querySelector('#startExpense'),
  recentEntries: document.querySelector('#recentEntries'),
  mainReport: document.querySelector('#mainReport'),
  mainReportSettings: document.querySelector('#mainReportSettings'),
  mainReportResetButton: document.querySelector('#mainReportResetButton'),
  reportMonth: document.querySelector('#reportMonth'),
  categoryForm: document.querySelector('#categoryForm'),
  newCategoryName: document.querySelector('#newCategoryName'),
  customCategoriesList: document.querySelector('#customCategoriesList'),
  categoryReport: document.querySelector('#categoryReport'),
  smartReport: document.querySelector('#smartReport'),
  walletReport: document.querySelector('#walletReport'),
  walletSetButton: document.querySelector('#walletSetButton'),
  walletMoveButton: document.querySelector('#walletMoveButton'),
  entriesCounter: document.querySelector('#entriesCounter'),
  filterForm: document.querySelector('#filterForm'),
  searchQuery: document.querySelector('#searchQuery'),
  filterFrom: document.querySelector('#filterFrom'),
  filterTo: document.querySelector('#filterTo'),
  filterType: document.querySelector('#filterType'),
  filterScope: document.querySelector('#filterScope'),
  filterCategory: document.querySelector('#filterCategory'),
  filterPayment: document.querySelector('#filterPayment'),
  historyYearFilters: document.querySelector('#historyYearFilters'),
  clearFiltersButton: document.querySelector('#clearFiltersButton'),
  clearAllButton: document.querySelector('#clearAllButton'),
  factoryResetButton: document.querySelector('#factoryResetButton'),
  entriesTableBody: document.querySelector('#entriesTableBody'),
  mobileEntries: document.querySelector('#mobileEntries'),
  themeSelect: document.querySelector('#themeSelect'),
  fontSizeSelect: document.querySelector('#fontSizeSelect'),
  moreMenuButton: document.querySelector('#moreMenuButton'),
  moreMenu: document.querySelector('#moreMenu'),
  moreMenuBackdrop: document.querySelector('#moreMenuBackdrop'),
  aiProviderSelect: document.querySelector('#aiProviderSelect'),
  aiApiKeyInput: document.querySelector('#aiApiKeyInput'),
  aiModelSelect: document.querySelector('#aiModelSelect'),
  aiCustomModelInput: document.querySelector('#aiCustomModelInput'),
  aiTestKeyButton: document.querySelector('#aiTestKeyButton'),
  aiSaveSettingsButton: document.querySelector('#aiSaveSettingsButton'),
  aiClearKeyButton: document.querySelector('#aiClearKeyButton'),
  aiSettingsStatus: document.querySelector('#aiSettingsStatus'),
  inventoryRecognizeButton: document.querySelector('#inventoryRecognizeButton'),
  inventoryPendingButton: document.querySelector('#inventoryPendingButton'),
  inventorySearchInput: document.querySelector('#inventorySearchInput'),
  inventoryAddManualButton: document.querySelector('#inventoryAddManualButton'),
  inventoryRebuildButton: document.querySelector('#inventoryRebuildButton'),
  inventoryPeriodSelect: document.querySelector('#inventoryPeriodSelect'),
  inventoryFromDate: document.querySelector('#inventoryFromDate'),
  inventoryToDate: document.querySelector('#inventoryToDate'),
  inventoryMinConfidence: document.querySelector('#inventoryMinConfidence'),
  inventoryStatus: document.querySelector('#inventoryStatus'),
  inventorySummary: document.querySelector('#inventorySummary'),
  inventoryItemsBody: document.querySelector('#inventoryItemsBody'),
  inventoryPendingBody: document.querySelector('#inventoryPendingBody'),
  inventoryMovementsBody: document.querySelector('#inventoryMovementsBody'),
  themeCards: Array.from(document.querySelectorAll('[data-theme-option]'))
  });
}

export function runUiBindingAudit() {
  const missingRequired = Object.entries(el)
    .filter(([key, value]) => key !== 'themeCards' && !value)
    .map(([key]) => key);

  const ids = Array.from(document.querySelectorAll('[id]')).map(node => node.id);
  const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
  const tabButtons = Array.from(document.querySelectorAll('[data-tab]')).map(node => node.dataset.tab).filter(Boolean);
  const tabPages = Array.from(document.querySelectorAll('[data-tab-page]')).map(node => node.dataset.tabPage).filter(Boolean);
  const tabsWithoutPage = tabButtons.filter(tab => !tabPages.includes(tab));
  const pagesWithoutTab = tabPages.filter(page => !tabButtons.includes(page));
  const errors = [];

  if (missingRequired.length) errors.push(`Brak elementów UI w HTML: ${missingRequired.map(key => `#${key}`).join(', ')}`);
  if (duplicateIds.length) errors.push(`Zdublowane id w HTML: ${Array.from(new Set(duplicateIds)).join(', ')}`);
  if (tabsWithoutPage.length) errors.push(`Zakładki bez sekcji: ${tabsWithoutPage.join(', ')}`);
  if (pagesWithoutTab.length) errors.push(`Sekcje bez przycisku zakładki: ${pagesWithoutTab.join(', ')}`);

  if (errors.length) {
    console.error('Audyt UI nie przeszedł:', errors);
    showMessage(`Błąd układu aplikacji: ${errors.join(' | ')}`, 'error');
    throw new Error(errors.join(' | '));
  }

  console.info(`Audyt UI OK: ${ids.length} id, ${tabButtons.length} zakładek, brak brakujących powiązań.`);
  return { idCount: ids.length, tabCount: tabButtons.length };
}