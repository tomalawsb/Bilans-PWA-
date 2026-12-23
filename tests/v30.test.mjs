// Testy wersji 3.0: domyślna gotówka, portfel (Ustaw stan, Bankomat / Bank, migracja), raporty z jednym okresem,
// grupy liczone dynamicznie, zawężona reguła anteny, wyścig podpowiedzi, porcje po 30, duplikaty, magazyn, najbliżsi sąsiedzi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers/env.mjs';

const parser = await load('parser');
const preview = await load('parse-preview');
const w = await load('wallet-calc');
const rc = await load('report-calc');
const nb = await load('neighbors');
const tr = await load('tag-rules');
const db = await load('db');
const cfg = await load('config');
const invAi = await load('inventory-ai');
const sem = await load('semantic');
const ai = await load('ai-parse');
const { state } = await load('state');
const imp = await load('import');

const one = text => { const r = parser.parseNaturalText(text); return (Array.isArray(r) ? r : r.entries || [r])[0]; };

test('2B: brak słowa o płatności = gotówka (domyślnie); jawne słowa wygrywają', () => {
  const plain = one('hot dog 12,50');
  assert.equal(plain.paymentMethod, 'gotówka');
  assert.equal(plain.paymentDefaulted, true);
  assert.match(preview.paymentLabel(plain), /gotówka \(domyślnie\)/i);
  for (const [text, method] of [['kawa 9 zł karta', 'karta'], ['kawa 9 zł blik', 'blik'], ['kawa 9 zł przelew', 'bank'], ['kawa 9 zł z konta', 'bank'], ['kawa 9 zł gotówką', 'gotówka']]) {
    const entry = one(text);
    assert.equal(entry.paymentMethod, method, text);
    assert.ok(!entry.paymentDefaulted, text + ' – bez oznaczenia domyślności');
  }
});

const NOW = '2026-12-17T10:00:00.000Z';
const e = (date, type, amount, extra = {}) => ({ entryDate: date, entryType: type, amount, paymentMethod: 'gotówka', createdAt: date + 'T08:00:00.000Z', ...extra });

test('portfel: Ustaw stan zapisuje korektę (cel − wyliczone) i liczy wpisy po dacie wpisu', () => {
  let s = w.normalizeWalletState({});
  assert.equal(w.computeWalletBalance(s, []).configured, false);
  const a1 = w.makeAnchor({ date: '2026-12-01', amount: 1000, computed: null, now: NOW, today: '2026-12-17' });
  s = w.addAnchor(s, a1);
  const entries = [
    e('2026-11-30', 'wydatek', 50),                       // przed punktem – nie liczy się
    e('2026-12-01', 'wydatek', 20),                       // ten sam dzień, wcześniejsza data ustawienia (cały dzień „przed”)
    e('2026-12-05', 'przychód', 300, { createdAt: '2026-11-01T00:00:00Z' }), // liczy się data wpisu, nie data utworzenia
    e('2026-12-06', 'wydatek', 100),
    e('2026-12-07', 'wydatek', 70, { paymentMethod: 'karta' }) // karta – poza portfelem
  ];
  const b = w.computeWalletBalance(s, entries);
  assert.equal(b.balance, 1200);
  const a2 = w.makeAnchor({ date: '2026-12-17', amount: 1180, computed: b.balance, now: NOW, today: '2026-12-17' });
  assert.equal(a2.difference, -20);
  assert.equal(a2.at, NOW, 'dzisiaj – zapamiętana chwila ustawienia');
  s = w.addAnchor(s, a2);
  const later = [...entries, e('2026-12-17', 'wydatek', 30, { createdAt: '2026-12-17T11:00:00.000Z' }), e('2026-12-17', 'wydatek', 999, { createdAt: '2026-12-17T09:00:00.000Z' })];
  assert.equal(w.computeWalletBalance(s, later).balance, 1150, 'liczy się tylko wpis zapisany po ustawieniu stanu');
  assert.throws(() => w.addAnchor(s, w.makeAnchor({ date: '2026-12-10', amount: 1, now: NOW })), /wcześniejsza/);
  // cofnięcie ostatniego ustawienia przywraca poprzednie
  const undone = w.removeWalletItem(s, a2.id);
  assert.equal(w.activeAnchor(undone).id, a1.id);
});

test('portfel: Bankomat (+) i wpłata do banku (−) nie są przychodem ani wydatkiem', () => {
  let s = w.addAnchor(w.normalizeWalletState({}), w.makeAnchor({ date: '2026-12-01', amount: 100, now: NOW, today: '2026-12-17' }));
  s = w.addMove(s, w.makeMove({ date: '2026-12-02', kind: 'wyplata', amount: 500, now: NOW }));
  s = w.addMove(s, w.makeMove({ date: '2026-12-03', kind: 'wplata', amount: 200, now: NOW }));
  const b = w.computeWalletBalance(s, []);
  assert.equal(b.balance, 400);
  assert.equal(b.cashIncome, 0);
  assert.equal(b.cashExpense, 0);
  const range = rc.periodRange('month', '2026-12');
  assert.deepEqual(w.cashFlowInRange([e('2026-12-04', 'wydatek', 10)], s.moves, range), { inflow: 500, outflow: 210 });
  assert.equal(rc.summarizePeriod([]).income, 0, 'ruchy portfela nie trafiają do podsumowania');
});

test('portfel: migracja stanu v2 i scalanie dwóch kopii', () => {
  const v2 = { initialBalance: 800, adjustment: 25, baselineAt: '2026-11-15T10:00:00.000Z' };
  const s = w.normalizeWalletState(v2);
  const anchor = w.activeAnchor(s);
  assert.equal(anchor.legacy, true);
  assert.equal(anchor.amount, 800);
  assert.equal(w.computeWalletBalance(s, [e('2026-11-20', 'wydatek', 25)]).balance, 800, 'korekta z v2 doliczona, wydatek odjęty');
  const phone = w.addMove(s, w.makeMove({ date: '2026-12-01', kind: 'wyplata', amount: 100, now: NOW }));
  const pc = w.addMove(s, w.makeMove({ date: '2026-12-02', kind: 'wplata', amount: 40, now: NOW }));
  const merged = w.mergeWalletStates(phone, pc);
  assert.equal(merged.moves.length, 2);
  const removed = w.removeWalletItem(merged, merged.moves[0].id);
  assert.equal(w.mergeWalletStates(removed, pc).moves.length, 1, 'usunięty ruch nie wraca po scaleniu');
});

test('raporty: okres miesiąc / rok, przesuwanie, poprzedni okres i zmiana procentowa', () => {
  const m = rc.periodRange('month', '2026-03');
  assert.deepEqual([m.from, m.to, m.label], ['2026-03-01', '2026-03-31', 'Marzec 2026']);
  assert.equal(rc.shiftPeriod('month', '2026-01', -1), '2025-12');
  const y = rc.periodRange('year', '2026-03');
  assert.deepEqual([y.from, y.to], ['2026-01-01', '2026-12-31']);
  assert.equal(rc.previousPeriod('year', '2026-03').from, '2025-01-01');
  assert.equal(rc.percentChange(150, 100), 50);
  assert.equal(rc.percentChange(10, 0), null);
});

test('raporty: rozbicie kategorii (wydatki i przychody osobno, od największych) i podział dom / firma', () => {
  const entries = [
    { entryType: 'wydatek', category: 'Jedzenie', amount: 30 },
    { entryType: 'wydatek', category: 'Paliwo', amount: 200, scope: 'firmowe' },
    { entryType: 'wydatek', category: 'Jedzenie', amount: 20 },
    { entryType: 'przychód', category: 'Antenowe', amount: 600, scope: 'firmowe' },
    { entryType: 'wydatek', category: 'Komputerowe', amount: 90 } // bez rodzaju, ale kategoria firmowa
  ];
  const all = rc.categoryBreakdown(entries, 'all');
  assert.deepEqual(all.expenses.rows.map(row => row.name), ['Paliwo', 'Komputerowe', 'Jedzenie']);
  assert.equal(all.expenses.total, 340);
  assert.equal(all.incomes.total, 600);
  const home = rc.categoryBreakdown(entries, 'home');
  assert.deepEqual(home.expenses.rows.map(row => row.name), ['Jedzenie'], 'wydatek bez rodzaju spoza kategorii firmowych = domowy');
  const sum = rc.summarizePeriod(entries);
  assert.equal(sum.homeExpense, 50);
  assert.equal(sum.companyResult, 310);
});

test('grupy: liczone dynamicznie z reguł, bez reguły = kategoria, ręczny wybór wygrywa', () => {
  const saved = state.tagRules;
  state.tagRules = [{ id: 'r1', name: 'Antena satelitarna', aliases: ['antena satelitarna', 'anteny satelitarnej'], category: 'Antenowe' }];
  try {
    assert.equal(tr.resolveReportGroup({ description: 'montaż anteny satelitarnej', category: 'Antenowe' }), 'Antena satelitarna');
    assert.equal(tr.resolveReportGroup({ description: 'kabel antenowy', category: 'Antenowe', reportGroup: 'Antena satelitarna' }), 'Antenowe', 'stara zamrożona grupa nie liczy się');
    assert.equal(tr.resolveReportGroup({ description: 'cokolwiek', category: 'Dom', reportGroup: 'Remont', reportGroupManual: true }), 'Remont');
    assert.equal(tr.hasRuleGroup({ description: 'montaż anteny satelitarnej' }), true);
    const enriched = tr.enrichEntryWithTagRules({ description: 'kabel', category: 'Dom', reportGroup: 'Stara grupa', tags: [] });
    assert.equal(enriched.reportGroup, undefined);
  } finally { state.tagRules = saved; }
});

test('grupy: podobne opisy łączone w obrębie kategorii', () => {
  const entries = [
    { entryType: 'wydatek', category: 'Inne', amount: 40, description: 'figurka gipsowa' },
    { entryType: 'wydatek', category: 'Inne', amount: 35, description: 'figurka ceramiczna' },
    { entryType: 'wydatek', category: 'Inne', amount: 60, description: 'prezent dla cioci' }
  ];
  const clusters = rc.clusterSimilar(entries);
  assert.equal(clusters.length, 2);
  const rows = rc.groupBreakdown(entries, { groupOf: () => 'Inne' });
  assert.ok(rows.length >= 1);
});

test('wnioski: nietypowa kwota względem podobnych wpisów', () => {
  const history = [12, 14, 13, 15].map((amount, i) => ({ id: i + 1, entryType: 'wydatek', category: 'Jedzenie', amount, description: 'kebab z frytkami', entryDate: '2026-11-0' + (i + 1) }));
  const odd = { id: 99, entryType: 'wydatek', category: 'Jedzenie', amount: 140, description: 'kebab z frytkami', entryDate: '2026-12-10' };
  const found = rc.findUnusualAmounts([odd], [...history, odd]);
  assert.equal(found.length, 1);
});

test('reguła „Antena satelitarna”: zawężona, migracja tylko niezmienionej', () => {
  const rule = cfg.DEFAULT_TAG_RULES.find(item => item.id === 'default-antena');
  assert.ok(!rule.aliases.includes('antena') && !rule.aliases.includes('talerz'));
  assert.equal(db.isUnchangedOldAntennaRule({ id: 'default-antena', aliases: ['antena satelitarna', 'antene satelitarna', 'antenę satelitarną', 'antena', 'anteny', 'talerz', 'konwerter'] }), true);
  assert.equal(db.isUnchangedOldAntennaRule({ id: 'default-antena', aliases: ['antena', 'moja nazwa'] }), false);
});

test('magazyn: wybrana pozycja (inventoryProduct) trafia do modułu magazynu bez zewnętrznej AI', () => {
  const buy = invAi.linkedInventoryDecision({ id: 1, entryType: 'wydatek', amount: 300, inventoryProduct: 'Router TP-Link', description: 'router' }, [{ name: 'Router TP-Link', unit: 'szt' }]);
  assert.equal(buy.decision, 'dodaj_do_magazynu');
  assert.equal(buy.product, 'Router TP-Link');
  assert.equal(buy.confidence, 1);
  const sell = invAi.linkedInventoryDecision({ id: 2, entryType: 'przychód', amount: 450, inventoryProduct: 'Router TP-Link' }, []);
  assert.equal(sell.decision, 'zdejmij_z_magazynu');
  assert.equal(invAi.linkedInventoryDecision({ id: 3, entryType: 'wydatek', amount: 5 }), null);
});

test('duplikaty w jednej partii „Rozpoznaj”', () => {
  const drafts = [
    { entryType: 'wydatek', amount: 5, description: 'chleb', entryDate: '2026-12-17', category: 'Jedzenie' },
    { entryType: 'wydatek', amount: 40, description: 'paliwo', entryDate: '2026-12-17', category: 'Paliwo' },
    { entryType: 'wydatek', amount: 5, description: 'chleb', entryDate: '2026-12-17', category: 'Jedzenie' }
  ];
  const found = sem.findDuplicatesWithinBatch(drafts);
  assert.equal(found.length, 1);
  assert.equal(found[0].index, 2);
  assert.equal(found[0].matchIndex, 0);
  assert.equal(found[0].inBatch, true);
});

test('najbliżsi sąsiedzi: tagi, grupa i rodzaj z podobnych wpisów (głosowanie)', () => {
  const history = [1, 2, 3].map(i => ({ id: i, entryType: 'wydatek', description: 'montaż kamery ' + ['hikvision', 'dahua', 'ezviz'][i - 1], category: 'Monitoring', scope: 'firmowe', tags: ['monitoring', 'kamery'], reportGroup: 'Kamery', reportGroupManual: true, entryDate: '2026-12-0' + i }));
  const [result] = nb.neighborSuggestionsFor([{ entryType: 'wydatek', description: 'montaż kamery reolink', category: 'Inne' }], history, { groupOf: tr.resolveReportGroup, hasRuleGroup: tr.hasRuleGroup, explicitScopeOf: () => '' });
  assert.equal(result.suggestion.scope?.value, 'firmowe');
  assert.equal(result.suggestion.reportGroup?.value, 'Kamery');
  assert.ok(result.suggestion.tags?.value.includes('kamery'));
  assert.equal(nb.voteFromNeighbors([{ entry: { scope: 'domowe' }, score: 0.9 }], e2 => e2.scope), null, 'jeden głos to za mało');
});

test('wyścig: przyjęcie sklepu / magazynu nie unieważnia podpowiedzi kategorii', () => {
  const draft = { originalText: 'biedra figurka 55 zł', description: 'figurka', entryType: 'wydatek', scope: 'domowe', category: 'Inne', amount: 55, entryDate: '2026-12-17' };
  const before = ai.draftFingerprint([draft]);
  assert.equal(ai.draftFingerprint([{ ...draft, store: 'Biedronka', inventoryProduct: 'Figurka', tags: ['x'], storeSuggestion: { value: 'Biedronka' } }]), before);
  assert.notEqual(ai.draftFingerprint([{ ...draft, amount: 56 }]), before);
});

test('model: ponad 30 pozycji dzielone na porcje, każda pozycja dostaje odpowiedź', async () => {
  const calls = [];
  const saved = window.BilansEmbed;
  window.BilansEmbed = { suggest: async (part) => { calls.push(part.length); if (part.length > 30) throw new Error('za dużo'); return part.map(q => ({ category: { value: 'Jedzenie', example: q.text } })); } };
  try {
    const queries = Array.from({ length: 65 }, (_, i) => ({ text: 'pozycja ' + i }));
    const out = await ai.suggestInBatches(queries, [], () => true);
    assert.deepEqual(calls, [30, 30, 5]);
    assert.equal(out.length, 65);
    assert.equal(out[64].category.example, 'pozycja 64');
    assert.equal(await ai.suggestInBatches(queries, [], () => false), null, 'nieaktualne żądanie przerywa');
  } finally { window.BilansEmbed = saved; }
});

test('model: podpowiedź zostaje, gdy w trakcie analizy dopisano sklep', async () => {
  const saved = window.BilansEmbed;
  const draft = { originalText: 'biedra figurka 55 zł', description: 'figurka', entryType: 'wydatek', scope: 'domowe', category: 'Inne', amount: 55, entryDate: '2026-12-17', paymentMethod: 'gotówka' };
  state.parsedDrafts = [draft];
  state.parseRequestId = (state.parseRequestId || 0) + 1;
  state.parseSaveInProgress = false;
  window.BilansEmbed = {
    enabled: () => true,
    status() {},
    embedMany: async texts => texts.map(() => new Float32Array([1, 0])),
    suggest: async part => { state.parsedDrafts[0].store = 'Biedronka'; return part.map(() => ({ category: { value: 'Dom', example: 'figurka ceramiczna', score: 0.9 } })); }
  };
  try {
    await ai.requestModelSuggestions(state.parseRequestId).catch(error => { if (!/querySelector|innerHTML|null|undefined/.test(String(error?.message))) throw error; });
    assert.equal(state.parsedDrafts[0].modelSuggestion?.category?.value, 'Dom');
  } finally { window.BilansEmbed = saved; state.parsedDrafts = []; }
});

test('import: wykrywa wpisy podobne do już zapisanych', async () => {
  const saved = state.allEntries;
  state.allEntries = [{ id: 1, syncId: 'stary-1', entryType: 'wydatek', amount: 45.2, description: 'zakupy biedronka', entryDate: '2026-12-10', category: 'Jedzenie' }];
  try {
    const entries = imp.importableEntries({ entries: [
      { syncId: 'nowy-1', entryType: 'wydatek', amount: 45.2, description: 'zakupy biedronka', entryDate: '2026-12-10', category: 'Jedzenie' },
      { syncId: 'nowy-2', entryType: 'wydatek', amount: 300, description: 'kurtka zimowa', entryDate: '2026-12-11', category: 'Ubrania' }
    ] });
    assert.equal(entries.length, 2);
    const found = await sem.findImportDuplicates(entries);
    assert.deepEqual(found.map(item => item.index), [0]);
  } finally { state.allEntries = saved; }
});


test('eksport JSON w trybie lokalnym działa bez cachedDataYears i bez błędu o internecie', async () => {
  const { createRequire } = await import('node:module');
  try { createRequire(import.meta.url)('fake-indexeddb/auto'); } catch (_) {
    // Minimalny mock IndexedDB gdy brak fake-indexeddb
    const rows = [];
    let nextId = 1;
    const mkReq = (res) => { const r = { result: res, onsuccess: null, onerror: null }; queueMicrotask(() => r.onsuccess?.({ target: r })); return r; };
    const store = {
      add(v) { const rec = { ...v, id: v.id || nextId++ }; rows.push(rec); return mkReq(rec.id); },
      put(v) { const idx = rows.findIndex(x => x.id === v.id); const rec = { ...v, id: v.id || nextId++ }; if (idx >= 0) rows[idx] = rec; else rows.push(rec); return mkReq(rec.id); },
      getAll() { return mkReq([...rows]); },
      clear() { rows.length = 0; return mkReq(undefined); },
    };
    const db = {
      objectStoreNames: { contains: () => true },
      transaction() {
        const tx = { objectStore: () => store, oncomplete: null, onerror: null };
        queueMicrotask(() => tx.oncomplete?.());
        return tx;
      },
    };
    globalThis.indexedDB = { open() { return mkReq(db); } };
  }
  if (!globalThis.localStorage) {
    const map = new Map();
    globalThis.localStorage = { getItem: k => map.has(k) ? map.get(k) : null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k), clear: () => map.clear() };
  }
  const { exportJson } = await import('../src/modules/backup.js?v=3.0-2312260718');
  const { openDatabase, saveEntry, clearEntries } = await import('../src/modules/db.js?v=3.0-2312260718');
  const { state } = await import('../src/modules/state.js?v=3.0-2312260718');
  const { el } = await import('../src/modules/dom.js?v=3.0-2312260718');

  // Przygotuj minimalny DOM i tryb lokalny z pustym CACHED_DATA_YEARS_KEY
  localStorage.clear();
  localStorage.setItem('portfel-pro-storage-mode', 'local');
  const noopEl = () => ({
    textContent: '', innerHTML: '', value: '', disabled: false, hidden: false,
    dataset: {}, style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    querySelector() { return noopEl(); },
    querySelectorAll() { return []; },
    closest() { return null; },
    addEventListener() {},
    setAttribute() {}, removeAttribute() {}, focus() {}, close() {}, showModal() {},
  });
  Object.assign(el, {
    messageBox: noopEl(), importPreview: noopEl(), entriesCounter: noopEl(),
    entriesTableBody: noopEl(), mobileEntries: noopEl(), monthBalance: noopEl(),
    monthDetails: noopEl(), allBalance: noopEl(), allDetails: noopEl(),
    startIncome: noopEl(), startExpense: noopEl(), recentEntries: noopEl(),
    mainReport: noopEl(), startWalletBalance: noopEl(), startWalletDetails: noopEl(),
    walletReport: null, reportMonth: noopEl(), searchQuery: noopEl(), filterCategory: noopEl(), filterType: noopEl(), filterScope: noopEl(), filterPayment: noopEl(), filterFrom: noopEl(), filterTo: noopEl(), calendarGrid: noopEl(), calendarMonthLabel: noopEl(), yearCalendarGrid: noopEl(), yearCalendarLabel: noopEl(), selectedDayTitle: noopEl(), selectedDayList: noopEl(),
  });
  let savedPayload = null;
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.window = Object.assign(globalThis.window || {}, {
    clearTimeout() {}, setTimeout() { return 0; },
    BilansNativeExport: {
      saveTextFile(filename, mime, content) {
        savedPayload = { filename, mime, content };
        return JSON.stringify({ ok: true, path: 'Download/' + filename });
      }
    }
  });
  // Minimalny dokument dla savePreparedFileDialog — od razu klika Zapisz
  const dialogStub = {
    open: false,
    querySelector(sel) {
      if (!this._els) this._els = {};
      if (!this._els[sel]) this._els[sel] = noopEl();
      return this._els[sel];
    },
    showModal() {
      this.open = true;
      if (this._els?.['#saveFileOk']?.onclick) this._els['#saveFileOk'].onclick();
    },
    close() { this.open = false; },
    setAttribute() {}, removeAttribute() {},
  };
  globalThis.document = {
    querySelector(sel) { return sel === '#saveFileDialog' ? dialogStub : null; }, querySelectorAll() { return []; }, getElementById() { return null; },
    createElement() { return dialogStub; },
    body: { appendChild() {} },
  };
  try {
    state.db = await openDatabase();
    await clearEntries();
    await saveEntry({
      entryDate: '2026-12-22', entryType: 'wydatek', scope: 'domowe',
      category: 'Zakupy spożywcze', amount: 42.5, paymentMethod: 'karta',
      description: 'Test eksportu lokalnego', tags: []
    }, { localEdit: true });
    // Celowo czyścimy bufor lat, żeby odtworzyć problem ze świeżego profilu
    localStorage.removeItem('portfel-pro-cached-data-years-v1');
    await exportJson();
    assert.ok(savedPayload, 'eksport powinien zapisać plik JSON');
    assert.match(savedPayload.filename, /^portfel-pro-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const parsed = JSON.parse(savedPayload.content);
    assert.ok(Array.isArray(parsed.entries) && parsed.entries.length >= 1, 'kopia powinna zawierać lokalny wpis');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});
