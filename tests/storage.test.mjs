// F3/F9: migracje bazy krok po kroku i przeniesienie danych z localStorage do IndexedDB bez utraty.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, loadOptionalTool } from './helpers/env.mjs';

const fake = await loadOptionalTool('fake-indexeddb');
const skip = fake ? false : 'brak fake-indexeddb – ustaw BILANS_NODE_MODULES';
const db = await load('db');
const kv = await load('kv-store');
const config = await load('config');
const storage = await load('storage');

function openRaw(factory, version, upgrade) {
  return new Promise((resolve, reject) => {
    const request = factory.open(config.DB_NAME, version);
    request.onupgradeneeded = event => upgrade?.(request.result, event.oldVersion);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

test('F9: nowa baza ma wszystkie magazyny i aktualną wersję', { skip }, async () => {
  const factory = new fake.IDBFactory();
  const database = await db.openDatabase(factory);
  assert.equal(database.version, config.DB_VERSION);
  for (const name of [config.STORE, config.TAG_RULE_STORE, config.LEARNING_RULE_STORE, kv.KV_STORE]) {
    assert.ok(database.objectStoreNames.contains(name), name);
  }
  database.close();
});

test('F9: aktualizacja z wersji 4 zachowuje wpisy i dodaje magazyn kv', { skip }, async () => {
  const factory = new fake.IDBFactory();
  const old = await openRaw(factory, 4, database => db.runDbMigrations(database, 0, 4));
  assert.ok(!old.objectStoreNames.contains(kv.KV_STORE));
  await new Promise((resolve, reject) => {
    const tx = old.transaction(config.STORE, 'readwrite');
    tx.objectStore(config.STORE).put({ entryDate: '2026-01-02', amount: 5, entryType: 'wydatek', description: 'z wersji 162' });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  old.close();
  const upgraded = await db.openDatabase(factory);
  assert.equal(upgraded.version, config.DB_VERSION);
  assert.ok(upgraded.objectStoreNames.contains(kv.KV_STORE));
  const entries = await new Promise(resolve => {
    const request = upgraded.transaction(config.STORE).objectStore(config.STORE).getAll();
    request.onsuccess = () => resolve(request.result);
  });
  assert.deepEqual(entries.map(entry => entry.description), ['z wersji 162']);
  upgraded.close();
});

function memoryStorage(initial) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
    has: key => map.has(key)
  };
}

test('F3: migracja localStorage → IndexedDB w jednej transakcji, bez utraty danych', { skip }, async () => {
  const factory = new fake.IDBFactory();
  const database = await db.openDatabase(factory);
  await kv.loadKvStore(database);
  const wallet = { initialBalance: 1500.5, adjustment: -20, baselineDate: '2026-01-01' };
  const tombstones = [{ syncId: 'x1', entryYear: '2026', deletedAt: '2026-12-01T10:00:00Z' }];
  const local = memoryStorage({
    [config.WALLET_STATE_KEY]: JSON.stringify(wallet),
    [config.DELETED_ENTRIES_KEY]: JSON.stringify(tombstones),
    [config.INVENTORY_ITEMS_KEY]: JSON.stringify([{ name: 'kabel', unit: 'm', quantity: 100 }]),
    'inny-klucz': 'zostaje'
  });
  const result = await kv.migrateLocalStorageToKv(database, storage.getIndexedDbKeys(), local);
  assert.equal(result.migrated, 3);
  assert.deepEqual(kv.kvGet(config.WALLET_STATE_KEY), wallet);
  assert.deepEqual(kv.kvGet(config.DELETED_ENTRIES_KEY), tombstones);
  assert.equal(local.has(config.WALLET_STATE_KEY), false, 'stary klucz usunięty dopiero po zapisie');
  assert.equal(local.getItem('inny-klucz'), 'zostaje', 'drobne ustawienia zostają w localStorage');

  // Po ponownym uruchomieniu dane są czytane z IndexedDB.
  await kv.loadKvStore(database);
  assert.deepEqual(kv.kvGet(config.WALLET_STATE_KEY), wallet);
  assert.deepEqual(storage.safeJsonParseLocalStorage(config.WALLET_STATE_KEY, null), wallet, 'helpery storage czytają z kv');

  // Przerwana wcześniej migracja: wartość już w IndexedDB wygrywa ze starą kopią w localStorage.
  const stale = memoryStorage({ [config.WALLET_STATE_KEY]: JSON.stringify({ initialBalance: 1 }) });
  await kv.migrateLocalStorageToKv(database, storage.getIndexedDbKeys(), stale);
  assert.deepEqual(kv.kvGet(config.WALLET_STATE_KEY), wallet);
  assert.equal(stale.has(config.WALLET_STATE_KEY), false);
  database.close();
});

test('F3: błąd zapisu w IndexedDB jest zgłaszany, nie połykany', { skip }, async () => {
  const factory = new fake.IDBFactory();
  const database = await db.openDatabase(factory);
  await kv.loadKvStore(database);
  const failures = [];
  const stop = kv.onKvWriteFailure((error, key) => failures.push(key));
  database.close();
  await kv.kvSet('test-klucz', { a: 1 });
  await kv.kvFlush();
  stop();
  assert.deepEqual(failures, ['test-klucz']);
});
