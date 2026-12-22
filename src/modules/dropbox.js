import { decryptJson, encryptJson, isEncryptedEnvelope } from './crypto-box.js?v=3.0-2212261747';
import { getPrivacySettings } from './privacy.js?v=3.0-2212261747';
import { getAiSettingsForExport } from './ai-settings.js?v=3.0-2212261747';
import { getCustomCategoriesUpdatedAt } from './categories.js?v=3.0-2212261747';
import { APP_VERSION, DROPBOX_CONFIG_KEY, DROPBOX_DEFAULT_APP_KEY, DROPBOX_INVENTORY_FILE, DROPBOX_OAUTH_KEY, DROPBOX_SETTINGS_FILE, DROPBOX_SYNC_STATE_KEY, DROPBOX_TOKEN_KEY, DROPBOX_YEARLY_MIGRATION_KEY, DROPBOX_YEARLY_SCHEMA, DROPBOX_YEAR_FILE_PREFIX, STORAGE_MODE_KEY } from './config.js?v=3.0-2212261747';
import { getAvailableEntryYears, getEntriesForYear } from './db.js?v=3.0-2212261747';
import { el } from './dom.js?v=3.0-2212261747';
import { clearDropboxForceLocalUpload, collectDeletedEntries, getDeletedEntries, getDeviceId, getDropboxForceLocalUpload, makeSyncId, parseDateTimeMs } from './entry-meta.js?v=3.0-2212261747';
import { reloadEntries } from './form.js?v=3.0-2212261747';
import { refreshAvailableDataYears, renderHistoryYearFilters } from './history.js?v=3.0-2212261747';
import { importPayload } from './import.js?v=3.0-2212261747';
import { getInventoryAnalysis, getInventoryItems, getInventoryMovementTombstones, getInventoryMovements, getInventoryPending, getInventorySourceDeviceId, getInventoryUpdatedAt, importInventoryFromPayload, touchInventoryState } from './inventory-store.js?v=3.0-2212261747';
import { getMainReportSettings, summarize } from './reports.js?v=3.0-2212261747';
import { dataYearDirtyGenerations, state } from './state.js?v=3.0-2212261747';
import { safeJsonParseLocalStorage, setJsonLocalStorage } from './storage.js?v=3.0-2212261747';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2212261747';
import { getRuleSectionUpdatedAt } from './tag-rules.js?v=3.0-2212261747';
import { getSavedTheme, getThemeUpdatedAt, importThemeFromPayload } from './theme.js?v=3.0-2212261747';
import { isNetworkAvailable, promptTextDialog, reportError, showMessage } from './ui-common.js?v=3.0-2212261747';
import { getWalletState, getWalletYearSummaries, refreshWalletYearSummariesFromDatabase } from './wallet.js?v=3.0-2212261747';
import { clearDirtyDataYears, getCachedDataYears, getDirtyDataYears, getKnownDataYears, getRequiredLoadedYears, markDataYearsCached, normalizeDataYear, registerKnownDataYears, todayISO } from './years.js?v=3.0-2212261747';

export function getStorageMode() {
  try { return localStorage.getItem(STORAGE_MODE_KEY) || ''; } catch (_) { return ''; }
}

export function setStorageMode(mode) {
  const safeMode = mode === 'dropbox' ? 'dropbox' : 'local';
  try { localStorage.setItem(STORAGE_MODE_KEY, safeMode); } catch (error) { reportError('dropbox:setStorageMode', error, { silent: true }); }
  updateCloudUi();
}

function getDropboxSyncState() {
  try {
    const state = JSON.parse(localStorage.getItem(DROPBOX_SYNC_STATE_KEY) || 'null');
    return state && typeof state === 'object' ? state : { pending: false, changedAt: '', lastSyncedAt: '' };
  } catch (_) {
    return { pending: false, changedAt: '', lastSyncedAt: '' };
  }
}

function saveDropboxSyncState(state) {
  const normalized = {
    pending: Boolean(state?.pending),
    changedAt: String(state?.changedAt || ''),
    lastSyncedAt: String(state?.lastSyncedAt || '')
  };
  try { localStorage.setItem(DROPBOX_SYNC_STATE_KEY, JSON.stringify(normalized)); } catch (error) { reportError('dropbox:saveDropboxSyncState', error, { silent: true }); }
  return normalized;
}

export function markDropboxSyncPending() {
  const current = getDropboxSyncState();
  return saveDropboxSyncState({
    ...current,
    pending: true,
    changedAt: new Date().toISOString()
  });
}

function markDropboxSynced() {
  return saveDropboxSyncState({
    pending: false,
    changedAt: '',
    lastSyncedAt: new Date().toISOString()
  });
}

function formatLastDropboxSync(value) {
  const time = Date.parse(value || '');
  return Number.isFinite(time) ? new Date(time).toLocaleString('pl-PL') : '';
}

function hasBuiltInDropboxAppKey() {
  return Boolean(DROPBOX_DEFAULT_APP_KEY);
}

function getDropboxConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(DROPBOX_CONFIG_KEY) || '{}');
    return {
      appKey: String(saved.appKey || DROPBOX_DEFAULT_APP_KEY || '').trim(),
      path: String(saved.path || '/bilans_dane.json').trim() || '/bilans_dane.json'
    };
  } catch (_) {
    return { appKey: String(DROPBOX_DEFAULT_APP_KEY || '').trim(), path: '/bilans_dane.json' };
  }
}

export function saveDropboxConfig() {
  const config = {
    appKey: String(el.dropboxAppKeyInput?.value || DROPBOX_DEFAULT_APP_KEY || '').trim(),
    path: String(el.dropboxFilePathInput?.value || '/bilans_dane.json').trim() || '/bilans_dane.json'
  };
  if (!config.path.startsWith('/')) config.path = `/${config.path}`;
  try { localStorage.setItem(DROPBOX_CONFIG_KEY, JSON.stringify(config)); } catch (error) { reportError('dropbox:saveDropboxConfig', error, { silent: true }); }
  return config;
}

function getDropboxTokenData() {
  try { return JSON.parse(localStorage.getItem(DROPBOX_TOKEN_KEY) || 'null'); } catch (_) { return null; }
}

function saveDropboxTokenData(data) {
  const expiresIn = Number(data.expires_in || 14400);
  const normalized = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || getDropboxTokenData()?.refresh_token || '',
    expires_at: Date.now() + Math.max(60, expiresIn - 60) * 1000
  };
  try { localStorage.setItem(DROPBOX_TOKEN_KEY, JSON.stringify(normalized)); } catch (error) { reportError('dropbox:saveDropboxTokenData', error, { silent: true }); }
  return normalized;
}

export function hasDropboxConnection() {
  const token = getDropboxTokenData();
  return Boolean(token?.access_token || token?.refresh_token);
}

export function updateCloudUi(statusText = '') {
  const mode = getStorageMode() || 'local';
  const config = getDropboxConfig();
  const connected = hasDropboxConnection();
  const forceUpload = getDropboxForceLocalUpload();
  const syncState = getDropboxSyncState();
  const online = isNetworkAvailable();
  if (el.storageModeSelect) el.storageModeSelect.value = mode;
  if (el.dropboxAppKeyInput && !el.dropboxAppKeyInput.value) el.dropboxAppKeyInput.value = config.appKey;
  if (el.dropboxAppKeyLabel) {
    el.dropboxAppKeyLabel.classList.toggle('hidden', hasBuiltInDropboxAppKey());
  }
  if (el.dropboxFilePathInput && !el.dropboxFilePathInput.value) el.dropboxFilePathInput.value = config.path;

  if (el.dropboxConnectButton) el.dropboxConnectButton.disabled = connected || state.dropboxSyncBusy;
  if (el.dropboxDisconnectButton) el.dropboxDisconnectButton.disabled = !connected || state.dropboxSyncBusy;
  if (el.dropboxSyncNowButton) el.dropboxSyncNowButton.disabled = mode !== 'dropbox' || !connected || state.dropboxSyncBusy || !online;

  if (el.cloudStatus) {
    if (statusText) el.cloudStatus.textContent = statusText;
    else if (mode === 'dropbox') {
      if (!connected) {
        el.cloudStatus.textContent = 'Tryb Dropbox wybrany, ale konto nie jest jeszcze połączone.';
      } else if (!online) {
        el.cloudStatus.textContent = 'Offline — wszystkie zmiany są zapisywane lokalnie. Synchronizacja ruszy automatycznie po odzyskaniu internetu.';
      } else if (state.dropboxSyncBusy) {
        el.cloudStatus.textContent = 'Synchronizuję lokalne dane z Dropbox…';
      } else if (forceUpload || syncState.pending) {
        el.cloudStatus.textContent = `Dane są zapisane lokalnie i oczekują na synchronizację z Dropbox (${config.path}).`;
      } else {
        const lastSync = formatLastDropboxSync(syncState.lastSyncedAt);
        el.cloudStatus.textContent = `Dropbox połączony. Plik danych: ${config.path}${lastSync ? ` · ostatnia synchronizacja: ${lastSync}` : ''}.`;
      }
    } else {
      el.cloudStatus.textContent = 'Tryb lokalny. Dane są zapisane tylko w tej przeglądarce.';
    }
  }
}

// Adres powrotny OAuth musi byc dokladnie taki, jak wpisany w Dropbox
// App Console (Redirect URIs). Bierzemy go z biezacego adresu aplikacji
// i normalizujemy: bez index.html, zawsze ze slashem na koncu katalogu.
// Dla GitHub Pages wychodzi https://tomalawsb.github.io/Bilans-PWA-/,
// lokalnie np. http://localhost:8000/ (z portem, jesli jest w adresie).
export function makeDropboxRedirectUri(locationLike = window.location) {
  let pathname = String(locationLike.pathname || '/');
  pathname = pathname.replace(/\/index\.html?$/i, '/');
  if (!pathname.endsWith('/')) pathname += '/';
  return `${locationLike.origin}${pathname}`;
}

function randomVerifier() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function sha256Base64Url(value) {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function startDropboxAuth() {
  if (!isNetworkAvailable()) {
    showMessage('Połączenie z Dropbox wymaga internetu. Dane programu nadal działają lokalnie.', 'error');
    return;
  }
  setStorageMode('dropbox');
  const config = saveDropboxConfig();
  if (!config.appKey) {
    showMessage('Dropbox nie jest jeszcze skonfigurowany w tej kopii programu. Wpisz swój publiczny App Key jeden raz w pliku src/config.js. Potem zwykły użytkownik będzie tylko klikał „Połącz z Dropbox” i logował się na swoje konto.', 'error');
    return;
  }
  if (!window.isSecureContext && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    showMessage('Dropbox wymaga uruchomienia przez HTTPS albo localhost.', 'error');
    return;
  }
  const codeVerifier = randomVerifier();
  const codeChallenge = await sha256Base64Url(codeVerifier);
  const state = randomVerifier();
  const pending = { codeVerifier, state, appKey: config.appKey, redirectUri: makeDropboxRedirectUri() };
  localStorage.setItem(DROPBOX_OAUTH_KEY, JSON.stringify(pending));
  const url = new URL('https://www.dropbox.com/oauth2/authorize');
  url.searchParams.set('client_id', config.appKey);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('token_access_type', 'offline');
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('redirect_uri', pending.redirectUri);
  url.searchParams.set('state', state);
  window.location.href = url.toString();
}

export async function handleDropboxOAuthReturn() {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code) return false;

  let pending = null;
  try { pending = JSON.parse(localStorage.getItem(DROPBOX_OAUTH_KEY) || 'null'); } catch (error) { reportError('dropbox:handleDropboxOAuthReturn', error, { silent: true }); }
  if (!pending?.codeVerifier || pending.state !== state) {
    showMessage('Nie udało się potwierdzić logowania Dropbox. Spróbuj ponownie.', 'error');
    return;
  }

  const body = new URLSearchParams({
    code,
    grant_type: 'authorization_code',
    client_id: pending.appKey,
    redirect_uri: pending.redirectUri,
    code_verifier: pending.codeVerifier
  });

  const response = await fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  if (!response.ok) throw new Error(`Dropbox nie zwrócił tokenu. Kod HTTP: ${response.status}.`);
  const tokenData = await response.json();
  saveDropboxTokenData(tokenData);
  localStorage.removeItem(DROPBOX_OAUTH_KEY);
  setStorageMode('dropbox');
  url.searchParams.delete('code');
  url.searchParams.delete('state');
  window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
  await handleDropboxInitialSync();
  markDropboxSynced();
  updateCloudUi();
  return true;
}

async function handleDropboxInitialSync() {
  updateCloudUi('Dropbox połączony. Sprawdzam ustawienia, magazyn i roczne pliki danych...');
  const result = await syncDropboxStructuredData({ allLocalYears: true });
  await refreshAvailableDataYears();
  await reloadEntries();
  const message = `Dropbox połączony. Zsynchronizowano pliki roczne: ${result.years.join(', ') || todayISO().slice(0, 4)}.`;
  updateCloudUi(message);
}

async function getDropboxAccessToken() {
  if (!isNetworkAvailable()) throw new Error('Brak internetu. Dane pozostają zapisane lokalnie.');
  const token = getDropboxTokenData();
  if (!token) throw new Error('Dropbox nie jest połączony.');
  if (token.access_token && Number(token.expires_at || 0) > Date.now() + 60000) return token.access_token;
  if (!token.refresh_token) throw new Error('Brak refresh tokenu Dropbox. Połącz konto jeszcze raz.');

  const config = getDropboxConfig();
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: token.refresh_token,
    client_id: config.appKey
  });
  const response = await fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  if (!response.ok) throw new Error(`Dropbox nie odświeżył tokenu. Kod HTTP: ${response.status}.`);
  const tokenData = await response.json();
  return saveDropboxTokenData({ ...tokenData, refresh_token: token.refresh_token }).access_token;
}

function normalizeEntriesForExport(entries) {
  return (entries || []).map(entry => ({
    ...entry,
    syncId: entry.syncId || makeSyncId('entry'),
    sourceDeviceId: entry.sourceDeviceId || getDeviceId()
  }));
}

export function makeExportPayload(entries = state.allEntries) {
  return {
    app: 'Portfel PRO',
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    deviceId: getDeviceId(),
    syncMode: 'dropbox-yearly-v1-portable-backup',
    completeBackup: true,
    dataYears: Array.from(getKnownDataYears()).sort(),
    tagRules: state.tagRules,
    tagRulesUpdatedAt: getRuleSectionUpdatedAt('tag'),
    learningRules: state.learningRules,
    learningRulesUpdatedAt: getRuleSectionUpdatedAt('learning'),
    deletedEntries: getDeletedEntries(),
    walletState: getWalletState(),
    walletYearSummaries: getWalletYearSummaries(),
    customCategories: state.customCategories,
    customCategoriesUpdatedAt: getCustomCategoriesUpdatedAt(),
    mainReportSettings: getMainReportSettings(),
    theme: getSavedTheme(),
    themeUpdatedAt: getThemeUpdatedAt(),
    inventoryItems: getInventoryItems(),
    inventory: getInventoryItems(),
    inventoryMovements: getInventoryMovements(),
    inventoryMovementTombstones: getInventoryMovementTombstones(),
    inventoryAnalysis: getInventoryAnalysis(),
    inventoryPending: getInventoryPending(),
    aiSettings: getAiSettingsForExport(),
    entries: normalizeEntriesForExport(entries)
  };
}

function makeSettingsPayload(migration = null) {
  const savedMigration = migration || safeJsonParseLocalStorage(DROPBOX_YEARLY_MIGRATION_KEY, null);
  return {
    app: 'Portfel PRO',
    version: APP_VERSION,
    schema: 'portfel-pro-settings-v1',
    updatedAt: new Date().toISOString(),
    knownYears: Array.from(getKnownDataYears()).sort(),
    tagRules: state.tagRules,
    tagRulesUpdatedAt: getRuleSectionUpdatedAt('tag'),
    learningRules: state.learningRules,
    learningRulesUpdatedAt: getRuleSectionUpdatedAt('learning'),
    orphanEntryTombstones: getDeletedEntries().filter(item => !item.entryYear),
    walletState: getWalletState(),
    walletYearSummaries: getWalletYearSummaries(),
    customCategories: state.customCategories,
    customCategoriesUpdatedAt: getCustomCategoriesUpdatedAt(),
    mainReportSettings: getMainReportSettings(),
    theme: getSavedTheme(),
    themeUpdatedAt: getThemeUpdatedAt(),
    aiSettings: getAiSettingsForExport(),
    migration: savedMigration
  };
}

function makeInventoryPayload() {
  let updatedAt = getInventoryUpdatedAt();
  if (!updatedAt) updatedAt = touchInventoryState();
  return {
    app: 'Portfel PRO',
    version: APP_VERSION,
    schema: 'portfel-pro-inventory-v1',
    updatedAt,
    sourceDeviceId: getInventorySourceDeviceId() || getDeviceId(),
    inventoryItems: getInventoryItems(),
    inventoryMovements: getInventoryMovements(),
    inventoryMovementTombstones: getInventoryMovementTombstones(),
    inventoryAnalysis: getInventoryAnalysis(),
    inventoryPending: getInventoryPending()
  };
}

async function makeYearPayload(year) {
  const normalizedYear = normalizeDataYear(year);
  if (!normalizedYear) throw new Error('Niepoprawny rok pliku danych.');
  const entries = await getEntriesForYear(normalizedYear);
  const totals = summarize(entries);
  const wallet = getWalletYearSummaries()[normalizedYear] || { cashIncome: 0, cashExpense: 0, count: 0 };
  return {
    app: 'Portfel PRO',
    version: APP_VERSION,
    schema: DROPBOX_YEARLY_SCHEMA,
    year: normalizedYear,
    updatedAt: new Date().toISOString(),
    entries: normalizeEntriesForExport(entries),
    deletedEntries: getDeletedEntries().filter(item => item.entryYear === normalizedYear),
    summary: {
      count: entries.length,
      income: totals.income,
      expense: totals.expense,
      cashIncome: Number(wallet.cashIncome) || 0,
      cashExpense: Number(wallet.cashExpense) || 0
    }
  };
}

function normalizeDropboxPath(path) {
  const value = String(path || '').trim().replace(/\\/g, '/');
  if (!value || value === '/') return '';
  return `/${value.replace(/^\/+|\/+$/g, '')}`;
}

function getDropboxDataDirectory() {
  const configuredPath = normalizeDropboxPath(getDropboxConfig().path);
  if (!configuredPath) return '';
  if (!/\.json$/i.test(configuredPath)) return configuredPath;
  const slash = configuredPath.lastIndexOf('/');
  return slash > 0 ? configuredPath.slice(0, slash) : '';
}

function getLegacyDropboxPath() {
  const configuredPath = normalizeDropboxPath(getDropboxConfig().path);
  if (/\.json$/i.test(configuredPath)) return configuredPath;
  return `${configuredPath || ''}/bilans_dane.json`;
}

function getStructuredDropboxPath(fileName) {
  return `${getDropboxDataDirectory() || ''}/${fileName}`;
}

function getDropboxYearPath(year) {
  return getStructuredDropboxPath(`${DROPBOX_YEAR_FILE_PREFIX}${normalizeDataYear(year)}.json`);
}

// S4: nagłówek HTTP może zawierać tylko ASCII – znaki spoza ASCII (np. „ś” w nazwie folderu)
// zapisujemy jako \uXXXX, zgodnie z dokumentacją Dropbox API.
export function dropboxApiArg(value) {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
}

// S7: hasło szyfrowania trzymamy tylko w pamięci (do zamknięcia aplikacji).
async function getDropboxPassphrase() {
  if (state.dropboxPassphrase) return state.dropboxPassphrase;
  const value = await promptTextDialog('Kopie w Dropbox są szyfrowane. Podaj hasło szyfrowania (to samo na każdym urządzeniu).', '', { title: 'Hasło szyfrowania', label: 'Hasło', type: 'password', okLabel: 'Dalej' });
  if (!value) throw new Error('Synchronizacja wstrzymana: nie podano hasła szyfrowania.');
  state.dropboxPassphrase = value;
  return value;
}

async function serializeDropboxPayload(payload) {
  if (!getPrivacySettings().encryptDropbox) return JSON.stringify(payload, null, 2);
  return JSON.stringify(await encryptJson(payload, await getDropboxPassphrase()));
}

async function dropboxDownloadJson(path) {
  if (!isNetworkAvailable()) throw new Error('Brak internetu. Dane pozostają zapisane lokalnie.');
  const accessToken = await getDropboxAccessToken();
  const normalizedPath = normalizeDropboxPath(path);
  const response = await fetch('https://content.dropboxapi.com/2/files/download', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Dropbox-API-Arg': dropboxApiArg({ path: normalizedPath })
    }
  });
  if (response.status === 409) return null;
  if (!response.ok) throw new Error(`Nie udało się pobrać pliku z Dropbox. Kod HTTP: ${response.status}.`);
  let metadata = {};
  try { metadata = JSON.parse(response.headers.get('Dropbox-API-Result') || '{}'); } catch (error) { reportError('dropbox:dropboxDownloadJson', error, { silent: true }); }
  const raw = await response.json();
  let payload = raw;
  if (isEncryptedEnvelope(raw)) {
    try {
      payload = await decryptJson(raw, await getDropboxPassphrase());
    } catch (error) {
      if (error.code === 'DROPBOX_DECRYPT') state.dropboxPassphrase = '';
      throw error;
    }
  }
  return { payload, rev: metadata.rev || '', metadata, path: normalizedPath };
}

async function dropboxGetMetadata(path) {
  if (!isNetworkAvailable()) throw new Error('Brak internetu. Dane pozostają zapisane lokalnie.');
  const accessToken = await getDropboxAccessToken();
  const normalizedPath = normalizeDropboxPath(path);
  const response = await fetch('https://api.dropboxapi.com/2/files/get_metadata', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ path: normalizedPath, include_deleted: false })
  });
  if (response.status === 409) return null;
  if (!response.ok) throw new Error(`Nie udało się sprawdzić pliku w Dropbox. Kod HTTP: ${response.status}.`);
  return response.json();
}

async function dropboxUploadJson(path, payload, options = {}) {
  if (!isNetworkAvailable()) throw new Error('Brak internetu. Dane pozostają zapisane lokalnie.');
  const accessToken = await getDropboxAccessToken();
  const normalizedPath = normalizeDropboxPath(path);
  const mode = options.overwrite
    ? { '.tag': 'overwrite' }
    : options.rev
      ? { '.tag': 'update', update: options.rev }
      : { '.tag': 'add' };
  const response = await fetch('https://content.dropboxapi.com/2/files/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/octet-stream',
      'Dropbox-API-Arg': dropboxApiArg({ path: normalizedPath, mode, autorename: false, mute: true, strict_conflict: !options.overwrite })
    },
    body: await serializeDropboxPayload(payload)
  });
  if (response.status === 409) {
    const error = new Error('Plik w Dropbox zmienił się na innym urządzeniu. Ponawiam bezpieczne scalenie.');
    error.code = 'DROPBOX_CONFLICT';
    throw error;
  }
  if (!response.ok) throw new Error(`Nie udało się zapisać pliku w Dropbox. Kod HTTP: ${response.status}.`);
  return response.json();
}

async function importDropboxSettingsPayload(payload) {
  if (!payload || typeof payload !== 'object') return;
  const adapted = {
    ...payload,
    dataYears: payload.knownYears || payload.dataYears || [],
    deletedEntries: [
      ...collectDeletedEntries(payload),
      ...(Array.isArray(payload.orphanEntryTombstones) ? payload.orphanEntryTombstones : [])
    ]
  };
  await importPayload(adapted, { replace: false, silent: true, skipDirty: true });
  importThemeFromPayload(payload, false);
  if (payload.migration && typeof payload.migration === 'object') {
    const currentMigration = safeJsonParseLocalStorage(DROPBOX_YEARLY_MIGRATION_KEY, null);
    const incomingTime = parseDateTimeMs(payload.migration.lastBridgedAt || payload.migration.completedAt);
    const currentTime = parseDateTimeMs(currentMigration?.lastBridgedAt || currentMigration?.completedAt);
    if (!currentMigration || incomingTime >= currentTime) {
      setJsonLocalStorage(DROPBOX_YEARLY_MIGRATION_KEY, payload.migration);
    }
  }
  registerKnownDataYears(payload.knownYears || payload.dataYears || []);
  renderHistoryYearFilters();
}

async function syncDropboxFileWithCas(path, mergeRemote, makeLocalPayload) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const remote = await dropboxDownloadJson(path);
    if (remote?.payload) await mergeRemote(remote.payload);
    const localPayload = await makeLocalPayload();
    try {
      return await dropboxUploadJson(path, localPayload, { rev: remote?.rev || '' });
    } catch (error) {
      if (error?.code !== 'DROPBOX_CONFLICT' || attempt === 2) throw error;
    }
  }
  throw new Error('Nie udało się bezpiecznie scalić pliku Dropbox po trzech próbach.');
}

async function syncDropboxSettingsFile() {
  const path = getStructuredDropboxPath(DROPBOX_SETTINGS_FILE);
  return syncDropboxFileWithCas(path, importDropboxSettingsPayload, async () => makeSettingsPayload());
}

async function syncDropboxInventoryFile() {
  const path = getStructuredDropboxPath(DROPBOX_INVENTORY_FILE);
  return syncDropboxFileWithCas(path, async payload => {
    importInventoryFromPayload(payload, false, { remote: true });
  }, async () => makeInventoryPayload());
}

export async function syncDropboxYearFile(year) {
  const normalizedYear = normalizeDataYear(year);
  if (!normalizedYear) return null;
  const dirtyGenerationAtStart = dataYearDirtyGenerations.get(normalizedYear) || 0;
  const path = getDropboxYearPath(normalizedYear);
  const result = await syncDropboxFileWithCas(path, async payload => {
    if (payload?.year && normalizeDataYear(payload.year) !== normalizedYear) {
      throw new Error(`Plik ${path} zawiera dane innego roku.`);
    }
    await importPayload(payload, { replace: false, silent: true, skipDirty: true });
  }, async () => {
    await refreshWalletYearSummariesFromDatabase([normalizedYear]);
    return makeYearPayload(normalizedYear);
  });
  registerKnownDataYears([normalizedYear]);
  markDataYearsCached([normalizedYear]);
  if ((dataYearDirtyGenerations.get(normalizedYear) || 0) === dirtyGenerationAtStart) {
    clearDirtyDataYears([normalizedYear]);
  }
  return result;
}

export async function downloadDropboxYear(year, options = {}) {
  const normalizedYear = normalizeDataYear(year);
  if (!normalizedYear) return null;
  if (!isNetworkAvailable()) {
    if (!getCachedDataYears().has(normalizedYear) && !options.silent) {
      showMessage(`Rok ${normalizedYear} nie jest jeszcze zapisany na tym urządzeniu. Połącz internet, aby go dołączyć.`, 'error');
    }
    return null;
  }
  const remote = await dropboxDownloadJson(getDropboxYearPath(normalizedYear));
  if (!remote?.payload) {
    if (!options.silent) showMessage(`W Dropboxie nie znaleziono pliku danych dla roku ${normalizedYear}.`, 'error');
    return null;
  }
  await importPayload(remote.payload, { replace: false, silent: true, skipDirty: true });
  registerKnownDataYears([normalizedYear]);
  markDataYearsCached([normalizedYear]);
  await refreshWalletYearSummariesFromDatabase([normalizedYear]);
  await reloadEntries();
  return remote.payload;
}

async function ensureDropboxYearlyLayout() {
  const settingsPath = getStructuredDropboxPath(DROPBOX_SETTINGS_FILE);
  const existingSettings = await dropboxDownloadJson(settingsPath);
  if (existingSettings?.payload) {
    await importDropboxSettingsPayload(existingSettings.payload);
    const savedMigration = existingSettings.payload.migration && typeof existingSettings.payload.migration === 'object'
      ? existingSettings.payload.migration
      : safeJsonParseLocalStorage(DROPBOX_YEARLY_MIGRATION_KEY, null);
    const legacyPath = normalizeDropboxPath(savedMigration?.legacyPath || '');
    if (legacyPath) {
      const legacyMetadata = await dropboxGetMetadata(legacyPath);
      if (legacyMetadata?.rev && legacyMetadata.rev !== savedMigration?.legacyRev) {
        const legacy = await dropboxDownloadJson(legacyPath);
        if (!legacy?.payload) return { migrated: false, settings: existingSettings.payload };
        updateCloudUi('Wykryto zmianę zapisaną przez starszą wersję programu. Dołączam ją do plików rocznych...');
        await importPayload(legacy.payload, { replace: false, silent: true, skipDirty: false });
        const bridgedMigration = {
          ...savedMigration,
          legacyPath,
          legacyRev: legacy.rev,
          lastBridgedAt: new Date().toISOString(),
          preserved: true
        };
        setJsonLocalStorage(DROPBOX_YEARLY_MIGRATION_KEY, bridgedMigration);
        showMessage('Dołączono zmiany ze starego pliku Dropbox. Zaktualizuj Portfel PRO na pozostałych urządzeniach, aby wszystkie korzystały z plików rocznych.');
        return { migrated: false, bridgedLegacy: true, settings: existingSettings.payload };
      }
    }
    return { migrated: false, settings: existingSettings.payload };
  }

  const legacyPath = getLegacyDropboxPath();
  const legacy = await dropboxDownloadJson(legacyPath);
  if (legacy?.payload) {
    updateCloudUi('Przenoszę starszy plik Dropbox do bezpiecznego układu rocznego...');
    await importPayload(legacy.payload, { replace: false, silent: true, skipDirty: true });
  }

  const localYears = await getAvailableEntryYears();
  registerKnownDataYears(localYears);
  markDataYearsCached(localYears);
  await refreshWalletYearSummariesFromDatabase(localYears);

  const migration = legacy?.payload ? {
    legacyPath,
    legacyRev: legacy.rev || '',
    completedAt: new Date().toISOString(),
    preserved: true
  } : {
    completedAt: new Date().toISOString(),
    preserved: true,
    legacyPath: ''
  };
  setJsonLocalStorage(DROPBOX_YEARLY_MIGRATION_KEY, migration);

  await syncDropboxInventoryFile();
  const yearsToCreate = new Set([...localYears, todayISO().slice(0, 4)]);
  for (const year of yearsToCreate) await syncDropboxYearFile(year);
  await syncDropboxSettingsFile();
  return { migrated: Boolean(legacy?.payload), settings: makeSettingsPayload(migration) };
}

export async function syncDropboxStructuredData(options = {}) {
  await ensureDropboxYearlyLayout();
  await syncDropboxSettingsFile();
  await syncDropboxInventoryFile();

  const years = new Set([...getRequiredLoadedYears(), ...getDirtyDataYears()]);
  if (options.allLocalYears) {
    for (const year of await getAvailableEntryYears()) years.add(year);
  }
  if (options.allKnownYears) {
    for (const year of getKnownDataYears()) years.add(year);
  }
  for (const year of years) await syncDropboxYearFile(year);

  await refreshWalletYearSummariesFromDatabase(years);
  await syncDropboxSettingsFile();
  markDropboxSynced();
  return { years: Array.from(years).sort(), migrated: true };
}

export async function uploadLocalStateToDropbox(successMessage = '') {
  if (getStorageMode() !== 'dropbox' || !hasDropboxConnection()) return;
  if (!isNetworkAvailable()) {
    markDropboxSyncPending();
    updateCloudUi();
    return { offline: true };
  }
  if (state.dropboxSyncBusy) {
    state.dropboxForceUploadPending = true;
    updateCloudUi('Dropbox kończy poprzednią operację. Po jej zakończeniu program automatycznie zapisze lokalną bazę do chmury.');
    return;
  }
  state.dropboxSyncBusy = true;
  let finalMessage = '';
  updateCloudUi('Zapisuję aktualną lokalną bazę do Dropbox...');
  try {
    await syncDropboxStructuredData({ allLocalYears: true });
    await reloadEntries();
    clearDropboxForceLocalUpload();
    finalMessage = successMessage || `Dropbox zapisany lokalnymi danymi: ${new Date().toLocaleString('pl-PL')}.`;
    updateCloudUi(finalMessage);
  } finally {
    state.dropboxSyncBusy = false;
    updateCloudUi(finalMessage);
    if (state.dropboxSyncRequestedWhileBusy || state.dropboxForceUploadPending) {
      state.dropboxSyncRequestedWhileBusy = false;
      state.dropboxForceUploadPending = false;
      scheduleDropboxAutoSync({ delay: 250, reason: 'change-during-force-upload' });
    }
  }
}