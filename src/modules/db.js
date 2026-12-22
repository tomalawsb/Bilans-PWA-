import { showPersistentAlert } from './ui-common.js?v=3.0-2212261725';
import { KV_STORE } from './kv-store.js?v=3.0-2212261725';
import { DB_NAME, DB_VERSION, DEFAULT_TAG_RULES, LEARNING_RULE_STORE, STORE, TAG_RULE_STORE } from './config.js?v=3.0-2212261725';
import { parseDateTimeMs, prepareEntryForStorage, rememberDeletedEntries } from './entry-meta.js?v=3.0-2212261725';
import { renderHistoryYearFilters } from './history.js?v=3.0-2212261725';
import { state } from './state.js?v=3.0-2212261725';
import { getRuleSectionUpdatedAt, normalizeRule, touchRuleSection } from './tag-rules.js?v=3.0-2212261725';
import { renderTagRules } from './tag-rules-ui.js?v=3.0-2212261725';
import { markDataYearDirty, normalizeDataYear } from './years.js?v=3.0-2212261725';

// Migracje bazy krok po kroku (F9). Każdy krok jest idempotentny, więc baza
// w dowolnej starszej wersji dochodzi do bieżącej bez utraty danych.
export const DB_MIGRATIONS = [
  { version: 1, run(database) {
    if (!database.objectStoreNames.contains(STORE)) {
      const store = database.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      store.createIndex('entryDate', 'entryDate', { unique: false });
      store.createIndex('entryType', 'entryType', { unique: false });
      store.createIndex('category', 'category', { unique: false });
      store.createIndex('paymentMethod', 'paymentMethod', { unique: false });
      store.createIndex('createdAt', 'createdAt', { unique: false });
    }
  } },
  { version: 3, run(database) {
    if (!database.objectStoreNames.contains(TAG_RULE_STORE)) {
      const ruleStore = database.createObjectStore(TAG_RULE_STORE, { keyPath: 'id' });
      ruleStore.createIndex('name', 'name', { unique: false });
      ruleStore.createIndex('category', 'category', { unique: false });
    }
  } },
  { version: 4, run(database) {
    if (!database.objectStoreNames.contains(LEARNING_RULE_STORE)) {
      const learningStore = database.createObjectStore(LEARNING_RULE_STORE, { keyPath: 'id' });
      learningStore.createIndex('normalizedPhrase', 'normalizedPhrase', { unique: false });
      learningStore.createIndex('category', 'category', { unique: false });
      learningStore.createIndex('updatedAt', 'updatedAt', { unique: false });
    }
  } },
  // 163: magazyn klucz–wartość (portfel, magazyn, znaczniki usunięć, dziennik błędów).
  { version: 5, run(database) {
    if (!database.objectStoreNames.contains(KV_STORE)) database.createObjectStore(KV_STORE, { keyPath: 'key' });
  } }
];

export function runDbMigrations(database, oldVersion, newVersion = DB_VERSION) {
  for (const step of DB_MIGRATIONS) {
    // Kroki z wersji niższych są powtarzane bezpiecznie – brakujące magazyny zostaną utworzone.
    if (step.version <= newVersion && (oldVersion < step.version || step.version <= 4)) step.run(database);
  }
}

export function openDatabase(factory = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = event => {
      runDbMigrations(event.target.result, event.oldVersion || 0, event.newVersion || DB_VERSION);
    };
    request.onblocked = () => {
      showPersistentAlert('Program jest otwarty w innej karcie ze starszą wersją. Zamknij pozostałe karty Portfel PRO, aby dokończyć aktualizację bazy.');
    };
    request.onsuccess = event => {
      const database = event.target.result;
      // Nowsza wersja w innej karcie prosi o aktualizację – zamykamy połączenie i prosimy o odświeżenie.
      database.onversionchange = () => {
        database.close();
        if (state.db === database) state.db = null;
        showPersistentAlert('Program został zaktualizowany w innej karcie. Odśwież tę stronę.');
      };
      resolve(database);
    };
    request.onerror = event => reject(event.target.error);
  });
}

export async function ensureDatabaseReady() {
  if (state.db?.transaction) return state.db;
  if (!('indexedDB' in window)) {
    throw new Error('Ta przeglądarka nie obsługuje IndexedDB. Program nie może zapisać danych.');
  }
  state.db = await openDatabase();
  return state.db;
}

export function txStore(mode = 'readonly') {
  return state.db.transaction(STORE, mode).objectStore(STORE);
}

export function txNamedStore(storeName, mode = 'readonly') {
  return state.db.transaction(storeName, mode).objectStore(storeName);
}

function getAllTagRules() {
  return new Promise((resolve, reject) => {
    const request = txNamedStore(TAG_RULE_STORE).getAll();
    request.onsuccess = () => resolve(request.result ?? []);
    request.onerror = event => reject(event.target.error);
  });
}

export function saveTagRule(rule) {
  return new Promise((resolve, reject) => {
    const normalized = normalizeRule(rule);
    if (!normalized.name) {
      reject(new Error('Podaj nazwę grupy.'));
      return;
    }
    if (!normalized.aliases.length) {
      reject(new Error('Podaj przynajmniej jeden wariant nazwy.'));
      return;
    }

    const request = txNamedStore(TAG_RULE_STORE, 'readwrite').put(normalized);
    request.onsuccess = () => resolve(normalized);
    request.onerror = event => reject(event.target.error);
  });
}

export function deleteTagRule(id) {
  return new Promise((resolve, reject) => {
    const request = txNamedStore(TAG_RULE_STORE, 'readwrite').delete(id);
    request.onsuccess = () => resolve();
    request.onerror = event => reject(event.target.error);
  });
}

function clearTagRulesStore() {
  return new Promise((resolve, reject) => {
    const request = txNamedStore(TAG_RULE_STORE, 'readwrite').clear();
    request.onsuccess = () => resolve();
    request.onerror = event => reject(event.target.error);
  });
}

export async function importTagRulesFromPayload(payload, replace = false) {
  if (!Array.isArray(payload?.tagRules)) return;
  const incomingUpdatedAt = String(payload.tagRulesUpdatedAt || payload.tag_rules_updated_at || '');
  const currentUpdatedAt = getRuleSectionUpdatedAt('tag');
  const incomingTime = parseDateTimeMs(incomingUpdatedAt);
  const currentTime = parseDateTimeMs(currentUpdatedAt);
  const authoritative = replace || (incomingTime && incomingTime >= currentTime);

  if (authoritative) {
    await clearTagRulesStore();
    for (const rawRule of payload.tagRules) await saveTagRule(normalizeRule(rawRule));
    touchRuleSection('tag', replace ? new Date().toISOString() : (incomingUpdatedAt || new Date().toISOString()));
    await reloadTagRules();
    return;
  }

  if (currentTime && (!incomingTime || incomingTime < currentTime)) return;
  const existingRules = new Map((await getAllTagRules()).map(rule => [rule.id, normalizeRule(rule)]));
  for (const rawRule of payload.tagRules) {
    const rule = normalizeRule(rawRule);
    const current = existingRules.get(rule.id);
    const ruleTime = Date.parse(rule.updatedAt || '') || 0;
    const currentRuleTime = Date.parse(current?.updatedAt || '') || 0;
    if (!current || ruleTime >= currentRuleTime) await saveTagRule(rule);
  }
  touchRuleSection('tag', incomingUpdatedAt || new Date().toISOString());
  await reloadTagRules();
}

// 3.0: jednorazowe zawężenie domyślnej reguły „Antena satelitarna” (tylko gdy użytkownik jej nie zmieniał).
const OLD_ANTENNA_ALIASES = ['antena satelitarna', 'antene satelitarna', 'antenę satelitarną', 'antena', 'anteny', 'talerz', 'konwerter'];
export function isUnchangedOldAntennaRule(rule) {
  if (!rule || rule.id !== 'default-antena' || !Array.isArray(rule.aliases)) return false;
  const current = rule.aliases.map(alias => String(alias).trim().toLowerCase()).sort().join('|');
  return current === OLD_ANTENNA_ALIASES.map(alias => alias.toLowerCase()).sort().join('|');
}

async function narrowDefaultAntennaRule(existing) {
  const index = existing.findIndex(isUnchangedOldAntennaRule);
  if (index < 0) return;
  const fresh = DEFAULT_TAG_RULES.find(rule => rule.id === 'default-antena');
  if (!fresh) return;
  const next = { ...existing[index], aliases: [...fresh.aliases], updatedAt: new Date().toISOString() };
  try {
    await saveTagRule(next);
    existing[index] = next;
  } catch (error) {
    console.debug('[db:narrowDefaultAntennaRule]', error?.message || error);
  }
}

export async function seedDefaultTagRules() {
  const existing = await getAllTagRules();
  if (existing.length) {
    await narrowDefaultAntennaRule(existing);
    state.tagRules = existing.map(normalizeRule).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
    return;
  }

  for (const rule of DEFAULT_TAG_RULES) {
    await saveTagRule(rule);
  }
  state.tagRules = await getAllTagRules();
  state.tagRules = state.tagRules.map(normalizeRule).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
}

export async function reloadTagRules() {
  state.tagRules = await getAllTagRules();
  state.tagRules = state.tagRules.map(normalizeRule).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  renderTagRules();
}

export function getAllEntries() {
  return new Promise((resolve, reject) => {
    const request = txStore().getAll();
    request.onsuccess = () => resolve(request.result ?? []);
    request.onerror = event => reject(event.target.error);
  });
}

export function getEntriesForYear(year) {
  const normalizedYear = normalizeDataYear(year);
  if (!normalizedYear) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const range = IDBKeyRange.bound(`${normalizedYear}-01-01`, `${normalizedYear}-12-31`);
    const request = txStore().index('entryDate').getAll(range);
    request.onsuccess = () => resolve(request.result ?? []);
    request.onerror = event => reject(event.target.error);
  });
}

export async function getEntriesForYears(years) {
  const normalized = Array.from(years || []).map(normalizeDataYear).filter(Boolean);
  const groups = await Promise.all(normalized.map(getEntriesForYear));
  const unique = new Map();
  for (const entry of groups.flat()) unique.set(Number(entry.id), entry);
  return Array.from(unique.values());
}

export function getAvailableEntryYears() {
  return new Promise((resolve, reject) => {
    const years = new Set();
    const request = txStore().index('entryDate').openKeyCursor();
    request.onsuccess = event => {
      const cursor = event.target.result;
      if (!cursor) {
        resolve(years);
        return;
      }
      const year = normalizeDataYear(String(cursor.key || '').slice(0, 4));
      if (year) years.add(year);
      cursor.continue();
    };
    request.onerror = event => reject(event.target.error);
  });
}

export function saveEntry(entry, options = {}) {
  return new Promise((resolve, reject) => {
    const prepared = prepareEntryForStorage(entry, options);
    const request = txStore('readwrite').put(prepared);
    request.onsuccess = () => {
      if (!options.skipDirty) markDataYearDirty(String(prepared.entryDate || '').slice(0, 4));
      resolve(request.result);
    };
    request.onerror = event => reject(event.target.error);
  });
}

function getEntryFromDatabase(id) {
  return new Promise((resolve, reject) => {
    const request = txStore().get(Number(id));
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = event => reject(event.target.error);
  });
}

export async function deleteEntry(id, options = {}) {
  const existing = options.entry
    || state.allEntries.find(entry => Number(entry.id) === Number(id))
    || await getEntryFromDatabase(id);
  return new Promise((resolve, reject) => {
    const request = txStore('readwrite').delete(Number(id));
    request.onsuccess = () => {
      if (!options.skipDirty && existing) markDataYearDirty(String(existing.entryDate || '').slice(0, 4));
      resolve();
    };
    request.onerror = event => reject(event.target.error);
  });
}

export function getEntryById(id) {
  const numericId = Number(id);
  return state.allEntries.find(entry => Number(entry.id) === numericId) || null;
}

export function clearEntries() {
  return new Promise((resolve, reject) => {
    const request = txStore('readwrite').clear();
    request.onsuccess = () => resolve();
    request.onerror = event => reject(event.target.error);
  });
}

// F2/W3: atomowa zmiana wpisów – czyszczenie (całości lub roku) i zapis w JEDNEJ transakcji.
// Błąd w dowolnym kroku = rollback, stare dane zostają nietknięte.
export async function applyEntryChanges({ clearAll = false, clearYear = '', puts = [] } = {}, options = {}) {
  const database = await ensureDatabaseReady();
  const year = normalizeDataYear(clearYear);
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    const ids = [];
    const writeAll = () => {
      try {
        puts.forEach((entry, index) => {
          const request = store.put(prepareEntryForStorage(entry, { skipDirty: options.skipDirty }));
          request.onsuccess = () => { ids[index] = request.result; };
        });
      } catch (error) {
        // Np. DataCloneError: cofamy CAŁĄ transakcję, także czyszczenie.
        transaction.abort();
        reject(error);
      }
    };
    if (clearAll) {
      store.clear().onsuccess = writeAll;
    } else if (year) {
      const request = store.index('entryDate').openCursor(IDBKeyRange.bound(`${year}-01-01`, `${year}-12-31`));
      request.onsuccess = event => {
        const cursor = event.target.result;
        if (!cursor) {
          writeAll();
          return;
        }
        cursor.delete();
        cursor.continue();
      };
    } else {
      writeAll();
    }
    transaction.oncomplete = () => {
      if (!options.skipDirty) {
        new Set(puts.map(entry => normalizeDataYear(String(entry?.entryDate || '').slice(0, 4))).filter(Boolean))
          .forEach(markDataYearDirty);
      }
      resolve(ids);
    };
    transaction.onerror = event => reject(event.target.error);
    transaction.onabort = event => reject(event.target.error || new Error('Import przerwany – dane nie zostały zmienione.'));
  });
}

export async function addManyEntries(entries) {
  const database = await ensureDatabaseReady();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    const ids = [];
    try {
      entries.forEach((entry, index) => {
        const request = store.put(prepareEntryForStorage(entry, { forceNewId: true }));
        request.onsuccess = () => { ids[index] = request.result; };
      });
    } catch (error) {
      // Błąd jednej pozycji = żadna nie zostaje zapisana.
      transaction.abort();
      reject(error);
    }
    transaction.oncomplete = () => {
      new Set(entries.map(entry => normalizeDataYear(String(entry?.entryDate || '').slice(0, 4))).filter(Boolean))
        .forEach(markDataYearDirty);
      renderHistoryYearFilters();
      resolve(ids);
    };
    transaction.onerror = event => reject(event.target.error);
    transaction.onabort = event => reject(event.target.error || new Error('Zapis przerwany – nic nie zapisano.'));
  });
}

// Usuwa wiele wpisów w jednej transakcji i zapisuje znaczniki usunięcia dopiero po commicie.
export async function deleteManyEntries(ids) {
  const database = await ensureDatabaseReady();
  const numericIds = (ids || []).map(Number).filter(Number.isFinite);
  if (!numericIds.length) return;
  const existing = [];
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    for (const id of numericIds) {
      const getRequest = store.get(id);
      getRequest.onsuccess = () => {
        if (getRequest.result) existing.push(getRequest.result);
        store.delete(id);
      };
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = event => reject(event.target.error);
    transaction.onabort = event => reject(event.target.error || new Error('Nie udało się usunąć wpisów.'));
  });
  rememberDeletedEntries(existing);
  new Set(existing.map(entry => normalizeDataYear(String(entry?.entryDate || '').slice(0, 4))).filter(Boolean)).forEach(markDataYearDirty);
}