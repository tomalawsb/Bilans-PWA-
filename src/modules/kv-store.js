// Trwały magazyn klucz–wartość w IndexedDB (obiekt „kv”) z kopią w pamięci RAM.
// Zastępuje localStorage dla dużych i rosnących danych: magazyn, portfel,
// znaczniki usunięć, dziennik błędów. Odczyt jest synchroniczny (z pamięci),
// zapis asynchroniczny – błąd zapisu (np. brak miejsca) jest zgłaszany, nie połykany.
export const KV_STORE = 'kv';

const cache = new Map();
let database = null;
let loaded = false;
let writeChain = Promise.resolve();
const failureListeners = new Set();

export function isKvLoaded() {
  return loaded;
}

export function onKvWriteFailure(listener) {
  failureListeners.add(listener);
  return () => failureListeners.delete(listener);
}

function notifyFailure(error, key) {
  for (const listener of failureListeners) {
    try { listener(error, key); } catch (listenerError) { console.warn('Błąd obsługi awarii zapisu:', listenerError); }
  }
}

function readAll(db) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(KV_STORE, 'readonly');
    const request = transaction.objectStore(KV_STORE).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

// Wczytuje cały magazyn do pamięci. Wywoływane raz po otwarciu bazy.
export async function loadKvStore(db) {
  database = db;
  cache.clear();
  for (const record of await readAll(db)) cache.set(record.key, record.value);
  loaded = true;
}

export function kvHas(key) {
  return cache.has(key);
}

export function kvGet(key, fallback = null) {
  if (!cache.has(key)) return fallback;
  const value = cache.get(key);
  return value === undefined || value === null ? fallback : structuredClone(value);
}

function persist(operation, key) {
  const db = database;
  const run = () => new Promise((resolve, reject) => {
    const transaction = db.transaction(KV_STORE, 'readwrite');
    operation(transaction.objectStore(KV_STORE));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error('Zapis przerwany.'));
  });
  writeChain = writeChain.then(run).catch(error => {
    notifyFailure(error, key);
    throw error;
  });
  return writeChain;
}

export function kvSet(key, value) {
  if (!loaded) throw new Error('Magazyn danych nie jest jeszcze gotowy.');
  const copy = structuredClone(value);
  cache.set(key, copy);
  return persist(store => store.put({ key, value: copy, updatedAt: new Date().toISOString() }), key).catch(() => undefined);
}

export function kvRemove(key) {
  if (!loaded) return Promise.resolve();
  cache.delete(key);
  return persist(store => store.delete(key), key).catch(() => undefined);
}

// Czeka na zakończenie wszystkich zaplanowanych zapisów (np. przed synchronizacją).
export function kvFlush() {
  return writeChain.catch(() => undefined);
}

// Jednorazowe przeniesienie kluczy z localStorage do IndexedDB.
// Wszystkie wartości zapisujemy w JEDNEJ transakcji; localStorage czyścimy dopiero
// po udanym commicie i ponownym odczycie. Błąd = dane zostają w localStorage.
export async function migrateLocalStorageToKv(db, keys, storage = globalThis.localStorage) {
  const toCopy = [];
  for (const key of keys) {
    let raw = null;
    try { raw = storage?.getItem(key); } catch (error) { raw = null; }
    if (raw === null || raw === undefined) continue;
    let value = raw;
    try { value = JSON.parse(raw); } catch (error) { value = raw; }
    toCopy.push({ key, value, raw, existing: cache.has(key) });
  }
  if (!toCopy.length) return { migrated: 0 };
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(KV_STORE, 'readwrite');
    const store = transaction.objectStore(KV_STORE);
    const now = new Date().toISOString();
    // Jeśli klucz już jest w IndexedDB (np. przerwana wcześniejsza migracja), wygrywa IndexedDB.
    for (const item of toCopy) if (!item.existing) store.put({ key: item.key, value: item.value, updatedAt: now, migratedFrom: 'localStorage' });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error('Migracja przerwana.'));
  });
  const verified = new Map((await readAll(db)).map(record => [record.key, record.value]));
  let migrated = 0;
  for (const item of toCopy) {
    if (!verified.has(item.key)) continue;
    if (!item.existing) cache.set(item.key, verified.get(item.key));
    try { storage.removeItem(item.key); migrated += 1; } catch (error) { console.warn('Nie usunięto starego klucza', item.key, error); }
  }
  return { migrated };
}
