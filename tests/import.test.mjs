// Import JSON: daty (F1), typ (F5), pola pomocnicze (F6), scalanie (F7), „zastąp” atomowo z kopią (F2/W3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, useFakeDom, useFakeIndexedDb } from './helpers/env.mjs';

const hasDb = await useFakeIndexedDb();
useFakeDom();
const { bindElements } = await load('dom');
const { state } = await load('state');
const db = await load('db');
const kv = await load('kv-store');
const v = await load('import-validate');
const n = await load('import-normalize');
const imp = await load('import');
bindElements();
if (hasDb) {
  state.db = await db.openDatabase(globalThis.indexedDB);
  await kv.loadKvStore(state.db);
}
const skip = hasDb ? false : 'brak fake-indexeddb – ustaw BILANS_NODE_MODULES';
const NOW = '2026-12-16T12:00:00.000Z';

test('F1: daty importu są ścisłe, bez cichego przekłamania', () => {
  assert.deepEqual(v.parseImportDate('1999-05-01'), { ok: true, date: '1999-05-01' });
  assert.deepEqual(v.parseImportDate('29.02.2024'), { ok: true, date: '2024-02-29' });
  assert.deepEqual(v.parseImportDate('2026-12-16T10:00:00Z'), { ok: true, date: '2026-12-16' });
  for (const bad of ['2026-13-01', '2026-02-31', '31.02.2026', '29.02.2025', '', '1850-01-01', '2026-00-10', 'wczoraj']) {
    assert.equal(v.parseImportDate(bad).ok, false, bad);
  }
  const entry = n.normalizeImportedEntry({ amount: 10, entryType: 'wydatek', description: 'x', entryDate: '2026-02-31' }, NOW);
  assert.equal(entry.entryDate, '');
  assert.match(entry.importError, /nieistniejąca data/);
  assert.equal(n.isImportableEntry(entry), false, 'zła data nie zostaje zamieniona na dzisiejszą');
});

test('F5: typ wpisu z importu', () => {
  assert.deepEqual(v.resolveImportType('', '-50'), { type: 'wydatek', needsReview: false });
  assert.deepEqual(v.resolveImportType('', 50), { type: 'wydatek', needsReview: true });
  assert.deepEqual(v.resolveImportType('Przychód', 50), { type: 'przychód', needsReview: false });
  assert.deepEqual(v.resolveImportType('income', 50), { type: 'przychód', needsReview: false });
  const entry = n.normalizeImportedEntry({ amount: '-50', description: 'paliwo', date: '2026-12-01' }, NOW);
  assert.equal(entry.amount, 50);
  assert.equal(entry.entryType, 'wydatek');
  const unsure = n.normalizeImportedEntry({ amount: 50, description: 'coś', date: '2026-12-01' }, NOW);
  assert.equal(unsure.importNeedsReview, true);
  assert.equal(n.stripImportFlags(unsure).importNeedsReview, undefined);
});

test('F6: pola pomocnicze są walidowane', () => {
  const entry = n.normalizeImportedEntry({
    amount: 12.5, entryType: 'wydatek', description: 'test', entryDate: '2026-12-01',
    tags: [{ a: 1 }, 'paliwo', 42, '  '], paymentMethod: 'kryptowaluta', weekday: 'dowolny',
    reportGroup: 'x'.repeat(200), reportGroupManual: true, updatedAt: '2099-01-01T00:00:00Z', createdAt: 'nie data', rev: -3
  }, NOW);
  assert.ok(!entry.tags.some(tag => String(tag).includes('[object Object]')));
  assert.ok(entry.tags.includes('paliwo'));
  assert.ok(v.PAYMENT_METHODS.includes(entry.paymentMethod));
  assert.equal(entry.weekday, 'wtorek');
  assert.ok(entry.reportGroup.length <= 60);
  assert.ok(Date.parse(entry.updatedAt) <= Date.parse(NOW) + 86400000, 'data z przyszłości odrzucona');
  assert.ok(Number.isFinite(Date.parse(entry.createdAt)));
  assert.equal(entry.rev, 1);
});

test('F7: scalanie po liczniku wersji, czas z przyszłości ignorowany', () => {
  const local = { rev: 3, updatedAt: '2026-12-10T10:00:00Z', sourceDeviceId: 'a' };
  assert.equal(n.isIncomingEntryNewer({ rev: 2, updatedAt: '2026-12-15T10:00:00Z', sourceDeviceId: 'b' }, local), false, 'starsza wersja z nowszym zegarem przegrywa');
  assert.equal(n.isIncomingEntryNewer({ rev: 4, updatedAt: '2026-12-01T10:00:00Z', sourceDeviceId: 'b' }, local), true);
  const future = new Date(Date.now() + 30 * 86400000).toISOString();
  const recent = new Date(Date.now() - 3600000).toISOString();
  assert.equal(n.isIncomingEntryNewer({ rev: 3, updatedAt: future, sourceDeviceId: 'b' }, { rev: 3, updatedAt: recent, sourceDeviceId: 'a' }), false, 'zegar z przyszłości nie wygrywa');
});

async function seed(entries) {
  await db.applyEntryChanges({ clearAll: true, puts: entries }, { skipDirty: true });
}
const base = { entryType: 'wydatek', scope: 'domowe', category: 'Dom', paymentMethod: 'karta', tags: [] };

test('F2: „zastąp” tworzy kopię JSON i podmienia dane w jednej transakcji', { skip }, async () => {
  await seed([{ ...base, amount: 10, description: 'stary A', entryDate: '2026-11-01', syncId: 'old-a' }, { ...base, amount: 20, description: 'stary B', entryDate: '2026-11-02', syncId: 'old-b' }]);
  const result = await imp.importPayload({ entries: [
    { amount: 30, entryType: 'wydatek', description: 'nowy', entryDate: '2026-12-01', syncId: 'new-1' },
    { amount: 40, entryType: 'wydatek', description: 'zła data', entryDate: '2026-02-31' }
  ] }, { replace: true, confirmReplace: false, silent: true });
  assert.equal(result.added, 1);
  assert.equal(result.rejected, 1);
  const after = await db.getAllEntries();
  assert.deepEqual(after.map(entry => entry.description), ['nowy']);
  const backup = kv.kvGet(imp.REPLACE_BACKUP_KEY);
  assert.ok(backup?.createdAt);
  assert.deepEqual(backup.payload.entries.map(entry => entry.description).sort(), ['stary A', 'stary B']);
  assert.equal(after[0].importError, undefined);
});

test('F2: błąd w trakcie zastępowania = stare dane nietknięte', { skip }, async () => {
  await seed([{ ...base, amount: 10, description: 'zostaje', entryDate: '2026-11-01', syncId: 'keep' }]);
  await assert.rejects(db.applyEntryChanges({ clearAll: true, puts: [{ ...base, amount: 1, entryDate: '2026-12-01', zly: () => 1 }] }));
  const after = await db.getAllEntries();
  assert.deepEqual(after.map(entry => entry.description), ['zostaje']);
});

test('F2: zastąpienie jednego roku nie rusza innych lat', { skip }, async () => {
  await seed([
    { ...base, amount: 10, description: '2025', entryDate: '2025-05-01', syncId: 'y25' },
    { ...base, amount: 10, description: '2026 stary', entryDate: '2026-05-01', syncId: 'y26' }
  ]);
  await db.applyEntryChanges({ clearYear: '2026', puts: [{ ...base, amount: 5, description: '2026 nowy', entryDate: '2026-06-01', syncId: 'y26n' }] }, { skipDirty: true });
  const after = (await db.getAllEntries()).map(entry => entry.description).sort();
  assert.deepEqual(after, ['2025', '2026 nowy']);
});

test('F7: scalanie importu – nowsza lokalna edycja nie jest nadpisywana', { skip }, async () => {
  await seed([{ ...base, amount: 10, description: 'lokalnie poprawione', entryDate: '2026-11-01', syncId: 'same', rev: 3, updatedAt: '2026-12-01T10:00:00Z' }]);
  const result = await imp.importPayload({ entries: [
    { ...base, amount: 99, description: 'stara wersja', entryDate: '2026-11-01', syncId: 'same', rev: 2, updatedAt: '2026-12-15T10:00:00Z' }
  ] }, { replace: false, silent: true, skipDirty: true, applyDeletions: false });
  assert.equal(result.updated, 0);
  const [entry] = await db.getAllEntries();
  assert.equal(entry.description, 'lokalnie poprawione');
});
