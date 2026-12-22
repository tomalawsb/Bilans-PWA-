// Odczyt i zapis ustawień oraz danych programu.
// Duże i rosnące dane (portfel, magazyn, znaczniki usunięć, dziennik błędów) są
// w IndexedDB (kv-store.js). Drobne ustawienia zostają w localStorage.
// Błędy zapisu nie są połykane: trafiają do obserwatorów (trwały komunikat w UI,
// blokada synchronizacji) i do dziennika diagnostyki.
import {
  DELETED_ENTRIES_KEY, INVENTORY_ANALYSIS_KEY, INVENTORY_ITEMS_KEY, INVENTORY_LEGACY_ITEMS_KEYS, INVENTORY_MOVEMENTS_KEY,
  INVENTORY_MOVEMENT_TOMBSTONES_KEY, INVENTORY_PENDING_KEY, INVENTORY_SOURCE_DEVICE_KEY, INVENTORY_UPDATED_AT_KEY,
  LEGACY_WALLET_MONTHS_KEY, WALLET_STATE_KEY, WALLET_YEAR_SUMMARIES_KEY
} from './config.js?v=3.0-2212261725';
import { isKvLoaded, kvGet, kvHas, kvRemove, kvSet } from './kv-store.js?v=3.0-2212261725';

export const ERROR_LOG_KEY = 'portfelPro.errorLog.v1';

// Klucze przeniesione z localStorage do IndexedDB (migracja przy pierwszym uruchomieniu 163).
// Lista liczona przy pierwszym użyciu – moduły konfiguracji mogą być jeszcze w trakcie
// ładowania (cykliczne importy ES), więc nie odczytujemy stałych przy wczytaniu pliku.
let indexedDbKeyList = null;
export function getIndexedDbKeys() {
  if (!indexedDbKeyList) {
    indexedDbKeyList = [
      WALLET_STATE_KEY, LEGACY_WALLET_MONTHS_KEY, WALLET_YEAR_SUMMARIES_KEY, DELETED_ENTRIES_KEY,
      INVENTORY_ITEMS_KEY, INVENTORY_MOVEMENTS_KEY, INVENTORY_MOVEMENT_TOMBSTONES_KEY, INVENTORY_ANALYSIS_KEY,
      INVENTORY_PENDING_KEY, INVENTORY_UPDATED_AT_KEY, INVENTORY_SOURCE_DEVICE_KEY, ...INVENTORY_LEGACY_ITEMS_KEYS, ERROR_LOG_KEY
    ];
  }
  return indexedDbKeyList;
}
let indexedDbKeySet = null;
const isIndexedDbKey = key => (indexedDbKeySet ||= new Set(getIndexedDbKeys())).has(key);
const failureListeners = new Set();

export function onStorageFailure(listener) {
  failureListeners.add(listener);
}

export function notifyStorageFailure(error, key) {
  for (const listener of failureListeners) {
    try { listener(error, key); } catch (listenerError) { console.warn('Błąd obsługi awarii zapisu:', listenerError); }
  }
}

const usesIndexedDb = key => isIndexedDbKey(key) && isKvLoaded();

function readLocal(key) {
  try { return localStorage.getItem(key); } catch (error) { console.warn('Nie można odczytać', key, error); return null; }
}

function writeLocal(key, text) {
  try {
    localStorage.setItem(key, text);
    return true;
  } catch (error) {
    console.warn('Nie można zapisać', key, error);
    notifyStorageFailure(error, key);
    return false;
  }
}

export function safeJsonParseLocalStorage(key, fallback) {
  if (usesIndexedDb(key)) {
    if (kvHas(key)) return kvGet(key, fallback);
    // Klucz jeszcze nieprzeniesiony (np. przerwana migracja) – czytamy stary zapis.
  }
  const raw = readLocal(key);
  if (raw === null) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch (error) {
    return fallback;
  }
}

export function setJsonLocalStorage(key, value) {
  if (usesIndexedDb(key)) {
    kvSet(key, value);
    return true;
  }
  return writeLocal(key, JSON.stringify(value));
}

export function readStoredText(key) {
  if (usesIndexedDb(key) && kvHas(key)) return String(kvGet(key, '') ?? '');
  return String(readLocal(key) || '');
}

export function writeStoredText(key, value) {
  if (usesIndexedDb(key)) {
    kvSet(key, String(value ?? ''));
    return true;
  }
  return writeLocal(key, String(value ?? ''));
}

export function removeStored(key) {
  if (usesIndexedDb(key)) kvRemove(key);
  try { localStorage.removeItem(key); } catch (error) { console.warn('Nie można usunąć', key, error); }
}
