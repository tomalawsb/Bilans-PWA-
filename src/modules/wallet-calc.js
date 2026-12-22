// 3.0: portfel gotówkowy – obliczenia bez dostępu do ekranu i pamięci (łatwe do testowania).
// Stan = ostatnie „Ustaw stan” (punkt odniesienia) + późniejsze wpisy gotówkowe + wypłaty z bankomatu − wpłaty do banku.
// Wpisy liczymy według DATY WPISU (entryDate), więc dopisanie zaległego paragonu sprzed ustawienia stanu go nie zmienia.
import { fromCents, toCents } from './money.js?v=3.0-2212261747';

export const WALLET_STATE_VERSION = 3;
const CASH_METHODS = new Set(['gotówka', 'gotowka', 'nieokreślona', 'nieokreslona', '']);

// 3.0: wpis bez podanej płatności traktujemy jak gotówkę.
export function isCashPayment(entry) {
  return CASH_METHODS.has(String(entry?.paymentMethod ?? '').trim().toLowerCase());
}

export function localDateOf(value) {
  const time = Date.parse(String(value || ''));
  if (!Number.isFinite(time)) return '';
  const date = new Date(time);
  return new Date(time - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
const round = value => fromCents(toCents(value));
const newId = prefix => prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

function normalizeAnchor(raw = {}) {
  const date = isDate(raw.date) ? raw.date : localDateOf(raw.at);
  if (!date) return null;
  const at = Number.isFinite(Date.parse(String(raw.at || ''))) ? String(raw.at) : '';
  const num = value => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : round(value));
  return {
    id: String(raw.id || newId('stan')),
    date,
    at,
    amount: round(raw.amount),
    computed: num(raw.computed),
    difference: num(raw.difference),
    note: String(raw.note || '').slice(0, 120),
    legacy: Boolean(raw.legacy),
    createdAt: String(raw.createdAt || at || new Date().toISOString())
  };
}

function normalizeMove(raw = {}) {
  if (!isDate(raw.date)) return null;
  const amount = Math.abs(round(raw.amount));
  if (!amount) return null;
  return {
    id: String(raw.id || newId('ruch')),
    date: raw.date,
    kind: raw.kind === 'wplata' ? 'wplata' : 'wyplata',
    amount,
    note: String(raw.note || '').slice(0, 120),
    at: String(raw.at || raw.createdAt || new Date().toISOString())
  };
}

// Normalizacja z migracją: stan v2 (stan początkowy + baselineAt + korekta) staje się pierwszym punktem odniesienia.
export function normalizeWalletState(record = {}) {
  const baselineAt = String(record.baselineAt || record.baseline_at || '');
  const initialBalance = Number(record.initialBalance ?? record.initial_balance ?? 0) || 0;
  const adjustment = Number(record.adjustment ?? record.korekta ?? 0) || 0;
  const removedIds = [...new Set((Array.isArray(record.removedIds) ? record.removedIds : []).map(String))].slice(-500);
  const removed = new Set(removedIds);
  let anchors = Array.isArray(record.anchors) ? record.anchors.map(normalizeAnchor).filter(Boolean) : null;
  if (!anchors) {
    anchors = [];
    if ((record.configured || baselineAt) && Number.isFinite(Date.parse(baselineAt))) {
      anchors.push(normalizeAnchor({ id: 'stan-poczatkowy', date: localDateOf(baselineAt), at: baselineAt, amount: initialBalance, legacy: true, createdAt: baselineAt }));
    }
  }
  anchors = anchors.filter(anchor => anchor && !removed.has(anchor.id));
  const moves = (Array.isArray(record.moves) ? record.moves : []).map(normalizeMove).filter(move => move && !removed.has(move.id));
  return {
    version: WALLET_STATE_VERSION,
    initialBalance,
    adjustment,
    baselineAt: Number.isFinite(Date.parse(baselineAt)) ? baselineAt : '',
    anchors: sortAnchors(anchors),
    moves: moves.sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at)),
    removedIds,
    configured: anchors.length > 0,
    updatedAt: record.updatedAt || record.updated_at || new Date().toISOString()
  };
}

function sortAnchors(anchors) {
  return anchors.slice().sort((a, b) => a.date.localeCompare(b.date) || String(a.at || a.createdAt).localeCompare(String(b.at || b.createdAt)));
}

export function activeAnchor(state) {
  return state?.anchors?.length ? state.anchors[state.anchors.length - 1] : null;
}

export function anchorKey(anchor) {
  return anchor ? anchor.id + '|' + anchor.date + '|' + (anchor.at || '') : '';
}

// Czy zdarzenie (data + chwila zapisu) jest PO punkcie odniesienia.
// Późniejsza data – zawsze; ten sam dzień – tylko gdy zapisano je po ustawieniu stanu (anchor.at).
export function isAfterAnchor(date, createdAt, anchor) {
  if (!anchor || !isDate(date)) return false;
  if (date > anchor.date) return true;
  if (date < anchor.date || !anchor.at) return false;
  const created = Date.parse(String(createdAt || ''));
  return Number.isFinite(created) && created > Date.parse(anchor.at);
}

const entryCreatedAt = entry => entry?.walletRecordedAt || entry?.createdAt || entry?.updatedAt || '';

// Do dnia „until” włącznie (opcjonalnie).
const notAfter = (date, until) => !until || String(date) <= until;

export function cashEntriesAfterAnchor(entries, anchor, until = '') {
  return (entries || []).filter(entry => isCashPayment(entry) && notAfter(entry.entryDate, until) && isAfterAnchor(String(entry.entryDate || ''), entryCreatedAt(entry), anchor));
}

export function movesAfterAnchor(moves, anchor, until = '') {
  return (moves || []).filter(move => notAfter(move.date, until) && isAfterAnchor(move.date, move.at, anchor));
}

export function sumCash(entries) {
  let income = 0; let expense = 0;
  for (const entry of entries || []) {
    if (entry.entryType === 'przychód') income += toCents(entry.amount); else expense += toCents(entry.amount);
  }
  return { income: fromCents(income), expense: fromCents(expense) };
}

export function sumMoves(moves) {
  let inflow = 0; let outflow = 0;
  for (const move of moves || []) {
    if (move.kind === 'wplata') outflow += toCents(move.amount); else inflow += toCents(move.amount);
  }
  return { withdrawals: fromCents(inflow), deposits: fromCents(outflow) };
}

// Pełne obliczenie z listy wpisów (do „Ustaw stan” i testów). until – stan na koniec tego dnia.
export function computeWalletBalance(state, entries, { until = '' } = {}) {
  const anchor = activeAnchor(state);
  if (!anchor) return { configured: false, balance: 0, cashIncome: 0, cashExpense: 0, withdrawals: 0, deposits: 0, anchor: null };
  const cash = sumCash(cashEntriesAfterAnchor(entries, anchor, until));
  const moves = sumMoves(movesAfterAnchor(state.moves, anchor, until));
  return balanceFrom(state, anchor, cash, moves);
}

export function balanceFrom(state, anchor, cash, moves) {
  const legacy = anchor?.legacy ? toCents(state.adjustment) : 0;
  const balance = fromCents(toCents(anchor?.amount || 0) + legacy + toCents(cash.income) - toCents(cash.expense) + toCents(moves.withdrawals) - toCents(moves.deposits));
  return { configured: Boolean(anchor), balance, cashIncome: cash.income, cashExpense: cash.expense, withdrawals: moves.withdrawals, deposits: moves.deposits, anchor };
}

// Nowy punkt odniesienia „Teraz mam w portfelu X zł”. computed – stan wyliczony na ten dzień (albo null).
export function makeAnchor({ date, amount, computed = null, note = '', now = new Date().toISOString(), today = localDateOf(now) }) {
  const target = round(amount);
  return normalizeAnchor({
    id: newId('stan'),
    date,
    // Dzisiaj: wpisy z tego dnia zapisane później liczą się po ustawieniu. Wcześniejszy dzień: cały dzień jest „przed”.
    at: date === today ? now : '',
    amount: target,
    computed,
    difference: computed === null ? null : fromCents(toCents(target) - toCents(computed)),
    note,
    createdAt: now
  });
}

export function makeMove({ date, kind, amount, note = '', now = new Date().toISOString() }) {
  return normalizeMove({ id: newId('ruch'), date, kind, amount, note, at: now });
}

export function addAnchor(state, anchor) {
  const current = activeAnchor(state);
  if (current && anchor.date < current.date) throw new Error('Data nie może być wcześniejsza niż ostatnie ustawienie stanu (' + current.date + '). Najpierw cofnij tamto ustawienie.');
  return normalizeWalletState({ ...state, anchors: [...state.anchors, anchor] });
}

export function addMove(state, move) {
  return normalizeWalletState({ ...state, moves: [...state.moves, move] });
}

export function removeWalletItem(state, id) {
  return normalizeWalletState({ ...state, removedIds: [...(state.removedIds || []), String(id)] });
}

// Scalanie dwóch kopii (np. telefon i komputer): suma list po identyfikatorach, usunięte pozostają usunięte.
export function mergeWalletStates(current, incoming) {
  const a = normalizeWalletState(current);
  const b = normalizeWalletState(incoming);
  const removedIds = [...new Set([...a.removedIds, ...b.removedIds])];
  const byId = (lists) => [...new Map(lists.flat().map(item => [item.id, item])).values()];
  const newer = (Date.parse(b.updatedAt) || 0) >= (Date.parse(a.updatedAt) || 0) ? b : a;
  return normalizeWalletState({
    ...newer,
    anchors: byId([a.anchors, b.anchors]),
    moves: byId([a.moves, b.moves]),
    removedIds,
    updatedAt: newer.updatedAt
  });
}

// Ruch gotówki w okresie (do Raportów): wpisy gotówkowe + bankomat/bank, bez względu na punkt odniesienia.
export function cashFlowInRange(entries, moves, range) {
  const inRange = date => String(date || '') >= range.from && String(date || '') <= range.to;
  const cash = sumCash((entries || []).filter(entry => isCashPayment(entry) && inRange(entry.entryDate)));
  const flow = sumMoves((moves || []).filter(move => inRange(move.date)));
  return {
    inflow: fromCents(toCents(cash.income) + toCents(flow.withdrawals)),
    outflow: fromCents(toCents(cash.expense) + toCents(flow.deposits))
  };
}
