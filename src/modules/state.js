// Wspólny, zmienny stan aplikacji. Moduły czytają i zapisują pola obiektu state.
function todayLocalISO() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export const state = {
  storageWriteFailed: false,
  updateRequested: false,
  activeInstallTarget: null,
  db: undefined,
  allEntries: [],
  filteredEntries: [],
  editingId: null,
  deferredInstallPrompt: null,
  parsedDrafts: [],
  parseRequestId: 0,
  parseSaveInProgress: false,
  tagRules: [],
  learningRules: [],
  customCategories: [],
  calendarMonth: todayLocalISO().slice(0, 7),
  selectedCalendarDate: todayLocalISO(),
  calendarYear: Number(todayLocalISO().slice(0, 4)),
  reportMonth: todayLocalISO().slice(0, 7),
  reportMode: 'month',     // 3.0: wspólny okres zakładki Raporty: 'month' albo 'year'
  reportScope: 'all',      // 3.0: zakres kategorii w Raportach: 'all' | 'firm' | 'home'
  availableDataYears: new Set([todayLocalISO().slice(0, 4)]),
  draggedEntryId: null,
  mainReportReorderState: null,
  voiceRecognition: null,
  voiceIsRecording: false,
  voiceFinalText: "",
  voiceInterimText: "",
  localIdCounter: 0,
  dropboxSyncBusy: false,
  dropboxPassphrase: '',
  historyLimit: 100,
  semanticScores: null,   // 164: wyniki wyszukiwania po znaczeniu (id wpisu → podobieństwo)
  historyRenderedView: '',
  dropboxForceUploadPending: false,
  dropboxSyncRequestedWhileBusy: false,
  dropboxSyncTimer: null,
  inventoryUndoTimer: null,
  inventoryUndoSnapshot: null
};

export const dataYearDirtyGenerations = new Map();