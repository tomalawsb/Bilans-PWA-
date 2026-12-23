import { reportError } from './ui-common.js?v=3.0-2312260913';
import { safeJsonParseLocalStorage, setJsonLocalStorage } from './storage.js?v=3.0-2312260913';
import { DELETED_ENTRIES_KEY, DEVICE_ID_KEY, DROPBOX_FORCE_LOCAL_UPLOAD_KEY } from './config.js?v=3.0-2312260913';
import { deleteEntry, getAllEntries } from './db.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { markDataYearDirty, normalizeDataYear } from './years.js?v=3.0-2312260913';

function randomToken() {
  if (window.crypto?.getRandomValues) {
    const bytes = new Uint32Array(4);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, value => value.toString(36)).join('-');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getDeviceId() {
  let deviceId = localStorage.getItem(DEVICE_ID_KEY);
  if (!deviceId) {
    deviceId = `device-${randomToken()}`;
    localStorage.setItem(DEVICE_ID_KEY, deviceId);
  }
  return deviceId;
}

export function makeSyncId(prefix = 'entry') {
  return `${prefix}-${getDeviceId()}-${Date.now().toString(36)}-${randomToken()}`;
}

export function parseDateTimeMs(value) {
  const time = Date.parse(value || '');
  return Number.isFinite(time) ? time : 0;
}

function normalizeDeletedEntry(item) {
  const syncId = String(item?.syncId || item?.sync_id || item?.id || '').trim();
  const deletedAt = String(item?.deletedAt || item?.deleted_at || item?.time || '').trim();
  if (!syncId || !parseDateTimeMs(deletedAt)) return null;
  return {
    syncId,
    deletedAt,
    sourceDeviceId: item?.sourceDeviceId || item?.source_device_id || getDeviceId(),
    entryYear: normalizeDataYear(item?.entryYear || item?.entry_year || item?.year)
  };
}

function deletedEntryKey(item) {
  const normalized = normalizeDeletedEntry(item);
  return normalized ? `${normalized.entryYear || '*'}:${normalized.syncId}` : '';
}

export function getDeletedEntries() {
  const parsed = safeJsonParseLocalStorage(DELETED_ENTRIES_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.map(normalizeDeletedEntry).filter(Boolean);
}

export const TOMBSTONE_MAX_AGE_DAYS = 540;
export const TOMBSTONE_MAX_COUNT = 20000;

export function saveDeletedEntries(items) {
  const latestByKey = new Map();

  for (const raw of items || []) {
    const item = normalizeDeletedEntry(raw);
    if (!item) continue;
    const deletedTime = parseDateTimeMs(item.deletedAt);
    const key = deletedEntryKey(item);
    const previous = latestByKey.get(key);
    if (!previous || deletedTime > parseDateTimeMs(previous.deletedAt)) {
      latestByKey.set(key, item);
    }
  }

  // Przycinanie: znaczniki starsze niż TOMBSTONE_MAX_AGE_DAYS i ponad TOMBSTONE_MAX_COUNT
  // nie są już potrzebne do synchronizacji (urządzenia synchronizują się częściej).
  const oldestAllowed = Date.now() - TOMBSTONE_MAX_AGE_DAYS * 86400000;
  const cleaned = Array.from(latestByKey.values())
    .filter(item => parseDateTimeMs(item.deletedAt) >= oldestAllowed)
    .sort((a, b) => parseDateTimeMs(b.deletedAt) - parseDateTimeMs(a.deletedAt))
    .slice(0, TOMBSTONE_MAX_COUNT);

  setJsonLocalStorage(DELETED_ENTRIES_KEY, cleaned);
  return cleaned;
}

export function rememberDeletedEntry(entry, deletedAt = new Date().toISOString()) {
  if (!entry?.syncId) return;
  const entryYear = normalizeDataYear(String(entry.entryDate || '').slice(0, 4));
  saveDeletedEntries([
    ...getDeletedEntries(),
    {
      syncId: entry.syncId,
      deletedAt,
      sourceDeviceId: getDeviceId(),
      entryYear
    }
  ]);
  markDataYearDirty(entryYear);
}

export function rememberDeletedEntries(entries, deletedAt = new Date().toISOString()) {
  const tombstones = (entries || [])
    .filter(entry => entry?.syncId)
    .map(entry => ({
      syncId: entry.syncId,
      deletedAt,
      sourceDeviceId: getDeviceId(),
      entryYear: normalizeDataYear(String(entry.entryDate || '').slice(0, 4))
    }));
  if (!tombstones.length) return;
  saveDeletedEntries([...getDeletedEntries(), ...tombstones]);
  tombstones.forEach(item => markDataYearDirty(item.entryYear));
}

export function collectDeletedEntries(payload) {
  if (!payload || typeof payload !== 'object') return [];
  const candidates = [
    payload.deletedEntries,
    payload.deleted_entries,
    payload.deletions,
    payload.deleted,
    payload.tombstones
  ];
  const firstArray = candidates.find(Array.isArray);
  return (firstArray || []).map(normalizeDeletedEntry).filter(Boolean);
}

export function deletedEntriesMap() {
  return new Map(getDeletedEntries().map(item => [deletedEntryKey(item), item]));
}

export function isEntryBlockedByDeletion(entry, deletions = deletedEntriesMap()) {
  if (!entry?.syncId) return false;
  const year = normalizeDataYear(String(entry.entryDate || '').slice(0, 4));
  const tombstone = deletions.get(`${year}:${entry.syncId}`) || deletions.get(`*:${entry.syncId}`);
  if (!tombstone) return false;
  const deletedTime = parseDateTimeMs(tombstone.deletedAt);
  const entryTime = parseDateTimeMs(entry.updatedAt || entry.createdAt);
  return Boolean(deletedTime && (!entryTime || deletedTime >= entryTime));
}

export function forgetDeletedEntriesForImportedEntries(entries) {
  const normalizedEntries = Array.isArray(entries) ? entries : [];
  const ids = new Set(normalizedEntries.map(item => String(item?.syncId || item?.sync_id || '').trim()).filter(Boolean));
  const shardKeys = new Set(normalizedEntries.map(item => {
    const syncId = String(item?.syncId || item?.sync_id || '').trim();
    const year = normalizeDataYear(String(item?.entryDate || item?.entry_date || item?.date || '').slice(0, 4));
    return syncId && year ? `${year}:${syncId}` : '';
  }).filter(Boolean));
  if (!ids.size && !shardKeys.size) return 0;
  const before = getDeletedEntries();
  const after = before.filter(item => item.entryYear
    ? !shardKeys.has(`${item.entryYear}:${item.syncId}`)
    : !ids.has(item.syncId));
  if (after.length !== before.length) saveDeletedEntries(after);
  return before.length - after.length;
}

export function markDropboxForceLocalUpload(reason = 'json-import') {
  const state = {
    reason,
    createdAt: new Date().toISOString()
  };
  try { localStorage.setItem(DROPBOX_FORCE_LOCAL_UPLOAD_KEY, JSON.stringify(state)); } catch (error) { reportError('entry-meta:markDropboxForceLocalUpload', error, { silent: true }); }
  return state;
}

export function getDropboxForceLocalUpload() {
  try {
    return JSON.parse(localStorage.getItem(DROPBOX_FORCE_LOCAL_UPLOAD_KEY) || 'null');
  } catch (_) {
    try { localStorage.removeItem(DROPBOX_FORCE_LOCAL_UPLOAD_KEY); } catch (error) { reportError('entry-meta:getDropboxForceLocalUpload', error, { silent: true }); }
    return null;
  }
}

export function hasDropboxForceLocalUpload() {
  return Boolean(getDropboxForceLocalUpload());
}

export function clearDropboxForceLocalUpload() {
  try { localStorage.removeItem(DROPBOX_FORCE_LOCAL_UPLOAD_KEY); } catch (error) { reportError('entry-meta:clearDropboxForceLocalUpload', error, { silent: true }); }
}

export async function applyImportedDeletions(payload, options = {}) {
  const incomingDeleted = collectDeletedEntries(payload);
  if (!incomingDeleted.length) return { deleted: 0 };

  const localDeleted = getDeletedEntries();
  const mergedDeleted = saveDeletedEntries([...localDeleted, ...incomingDeleted]);
  if (!options.skipDirty) incomingDeleted.forEach(item => markDataYearDirty(item.entryYear));
  const deletedBySyncId = new Map(mergedDeleted.map(item => [deletedEntryKey(item), item]));
  const entries = await getAllEntries();
  let deleted = 0;

  for (const entry of entries) {
    if (!isEntryBlockedByDeletion(entry, deletedBySyncId)) continue;
    await deleteEntry(entry.id, { skipDirty: Boolean(options.skipDirty), entry });
    deleted += 1;
  }

  return { deleted };
}

function makeLocalEntryId() {
  state.localIdCounter += 1;
  return Date.now() * 1000 + state.localIdCounter;
}

function isValidLocalEntryId(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function prepareEntryForStorage(entry, options = {}) {
  const { forceNewId = false } = options;
  const cleaned = { ...entry };
  delete cleaned.modelSuggestion;
  delete cleaned.modelApplied;
  delete cleaned.storeSuggestion;
  delete cleaned.storeHint;
  delete cleaned.inventorySuggestion;
  delete cleaned.inventoryHint;
  delete cleaned.paymentDefaulted;
  if (!cleaned.store) delete cleaned.store;
  if (!cleaned.inventoryProduct) delete cleaned.inventoryProduct;
  delete cleaned.learningOriginalCategory;
  delete cleaned.learningSourceText;
  delete cleaned.learningConfidence;
  delete cleaned.learningSuggestionNote;
  delete cleaned.learningOriginalType;
  delete cleaned.learningOriginalScope;
  delete cleaned.learningOriginalPaymentMethod;
  const numericId = Number(cleaned.id);

  if (forceNewId || !isValidLocalEntryId(numericId)) {
    cleaned.id = makeLocalEntryId();
  } else {
    cleaned.id = numericId;
  }

  cleaned.syncId = cleaned.syncId || makeSyncId('entry');
  cleaned.sourceDeviceId = cleaned.sourceDeviceId || getDeviceId();
  // F7: licznik wersji wpisu – rośnie przy każdej lokalnej edycji.
  const rev = Number(cleaned.rev);
  const baseRev = Number.isInteger(rev) && rev > 0 ? rev : 1;
  cleaned.rev = options.localEdit ? baseRev + 1 : baseRev;
  delete cleaned.importError;
  delete cleaned.importNeedsReview;
  return cleaned;
}

export function stripLocalId(entry) {
  const cleaned = { ...entry };
  delete cleaned.id;
  return cleaned;
}
