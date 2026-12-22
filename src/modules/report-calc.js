// 3.0: obliczenia zakładki Raporty bez dostępu do ekranu (łatwe do testowania):
// okres (miesiąc/rok), porównanie z poprzednim okresem, kategorie, grupy, nietypowe kwoty i opisy.
import { normalizeScope } from './config.js?v=3.0-2212261546';
import { fromCents, toCents } from './money.js?v=3.0-2212261546';
import { fold, textSimilarity, tokens } from './text-match.js?v=3.0-2212261546';

export const MONTH_NAMES = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
export const MONTH_NAMES_LOCATIVE = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];
const MONTH_SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

// Kategorie, w których wydatek bez podanego rodzaju liczymy jako firmowy.
export const FIRM_EXPENSE_CATEGORIES = Object.freeze(['Komputerowe', 'Antenowe', 'Montaże', 'Monitoring', 'Paliwo', 'Mechanik', 'Usługi', 'Bank', 'Hurtownia', 'Podatki/ZUS']);

// Firmowy: rodzaj „firmowe”; bez rodzaju – każdy przychód i wydatek z kategorii firmowej.
export function isFirmEntry(entry) {
  const scope = normalizeScope(entry?.scope);
  if (scope === 'domowe') return false;
  if (scope === 'firmowe') return true;
  if (entry?.entryType === 'przychód') return true;
  return FIRM_EXPENSE_CATEGORIES.includes(entry?.category);
}

// 3.0: spójny podział – każdy wydatek, który nie jest firmowy, jest domowy (nic nie wypada z bilansu).
export function isHomeExpense(entry) {
  return entry?.entryType === 'wydatek' && !isFirmEntry(entry);
}

export function isValidMonth(value) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || ''));
}

export function shiftMonth(month, delta) {
  const [year, mon] = String(month).split('-').map(Number);
  const index = year * 12 + (mon - 1) + delta;
  return String(Math.floor(index / 12)) + '-' + String((index % 12) + 1).padStart(2, '0');
}

// mode: 'month' | 'year'; month: 'RRRR-MM' (w trybie roku liczy się tylko rok).
export function periodRange(mode, month) {
  const safeMonth = isValidMonth(month) ? month : new Date().toISOString().slice(0, 7);
  const year = safeMonth.slice(0, 4);
  if (mode === 'year') {
    return { mode: 'year', key: year, from: year + '-01-01', to: year + '-12-31', label: 'Rok ' + year, shortLabel: year, inLabel: 'w ' + year + ' r.' };
  }
  const mon = Number(safeMonth.slice(5, 7));
  const last = new Date(Date.UTC(Number(year), mon, 0)).getUTCDate();
  return {
    mode: 'month', key: safeMonth, from: safeMonth + '-01', to: safeMonth + '-' + String(last).padStart(2, '0'),
    label: MONTH_NAMES[mon - 1] + ' ' + year, shortLabel: MONTH_SHORT[mon - 1], inLabel: 'w ' + MONTH_NAMES_LOCATIVE[mon - 1]
  };
}

export function shiftPeriod(mode, month, delta) {
  return mode === 'year' ? shiftMonth(month, delta * 12) : shiftMonth(month, delta);
}

export function previousPeriod(mode, month) {
  return periodRange(mode, shiftPeriod(mode, month, -1));
}

export function entriesInRange(entries, range) {
  return (entries || []).filter(entry => {
    const date = String(entry?.entryDate || '');
    return date >= range.from && date <= range.to;
  });
}

const add = (a, b) => fromCents(toCents(a) + toCents(b));

export function summarizePeriod(entries) {
  let income = 0; let expense = 0; let firmIncome = 0; let firmExpense = 0; let home = 0;
  for (const entry of entries || []) {
    const cents = toCents(entry.amount);
    const firm = isFirmEntry(entry);
    if (entry.entryType === 'przychód') { income += cents; if (firm) firmIncome += cents; } else {
      expense += cents;
      if (firm) firmExpense += cents; else home += cents;
    }
  }
  return {
    income: fromCents(income), expense: fromCents(expense), balance: fromCents(income - expense),
    companyIncome: fromCents(firmIncome), companyExpense: fromCents(firmExpense), companyResult: fromCents(firmIncome - firmExpense),
    homeExpense: fromCents(home), count: (entries || []).length
  };
}

// Zmiana procentowa względem poprzedniego okresu; null, gdy nie ma z czym porównać.
export function percentChange(current, previous) {
  const cur = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (!prev) return null;
  return Math.round(((cur - prev) / Math.abs(prev)) * 100);
}

// scopeFilter: 'all' | 'firm' | 'home'
export function filterByScope(entries, scopeFilter = 'all') {
  if (scopeFilter === 'firm') return (entries || []).filter(isFirmEntry);
  if (scopeFilter === 'home') return (entries || []).filter(entry => !isFirmEntry(entry));
  return entries || [];
}

export function categoryBreakdown(entries, scopeFilter = 'all') {
  const filtered = filterByScope(entries, scopeFilter);
  const build = type => {
    const map = new Map();
    for (const entry of filtered) {
      if ((entry.entryType === 'przychód') !== (type === 'przychód')) continue;
      const name = entry.category || 'Inne';
      const row = map.get(name) || { name, total: 0, count: 0 };
      row.total = add(row.total, entry.amount);
      row.count += 1;
      map.set(name, row);
    }
    const rows = [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pl'));
    const total = fromCents(rows.reduce((sum, row) => sum + toCents(row.total), 0));
    rows.forEach(row => { row.share = total ? Math.round((row.total / total) * 100) : 0; });
    return { rows, total };
  };
  const expenses = build('wydatek');
  const incomes = build('przychód');
  return { expenses, incomes, balance: fromCents(toCents(incomes.total) - toCents(expenses.total)) };
}

// ---------- podobieństwo opisów ----------
export const TEXT_GROUP_THRESHOLD = 0.72;
export const MODEL_GROUP_THRESHOLD = 0.86;

export function descriptionOf(entry) {
  return String(entry?.description || entry?.originalText || '').trim();
}

// Funkcja podobieństwa dwóch wpisów: model (gdy są wektory) albo tekst. Zwraca { score, threshold }.
export function makeSimilarity(vectors = null, cosine = null) {
  return (a, b) => {
    const ta = descriptionOf(a);
    const tb = descriptionOf(b);
    const va = vectors && cosine ? vectors.get(ta) : null;
    const vb = vectors && cosine ? vectors.get(tb) : null;
    if (va && vb) return { score: cosine(va, vb), threshold: MODEL_GROUP_THRESHOLD, method: 'model' };
    if (!ta || !tb) return { score: 0, threshold: TEXT_GROUP_THRESHOLD, method: 'tekst' };
    // Bez modelu: ten sam pierwszy rzeczownik (np. „figurka gipsowa” i „figurka ceramiczna”) też łączy opisy.
    const score = Math.max(textSimilarity(ta, tb), sameHeadWord(ta, tb) ? TEXT_GROUP_THRESHOLD : 0);
    return { score, threshold: TEXT_GROUP_THRESHOLD, method: 'tekst' };
  };
}

const HEAD_STOP_WORDS = new Set(['zakup', 'zakupy', 'oplata', 'koszt', 'wydatek', 'przychod', 'zarobek', 'wplata', 'wyplata', 'dla', 'na', 'do', 'za', 'wpis']);

function headWord(text) {
  const words = fold(text).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(word => word.length >= 4 && !/^\d/.test(word) && !HEAD_STOP_WORDS.has(word));
  return words[0] || '';
}

export function sameHeadWord(a, b) {
  const ha = headWord(a);
  return Boolean(ha) && ha === headWord(b);
}

function capitalize(text) {
  const value = String(text || '').trim();
  return value ? value.charAt(0).toLocaleUpperCase('pl') + value.slice(1) : value;
}

function shortLabel(text) {
  return capitalize(String(text || '').replace(/\d+(?:[.,]\d+)?\s*(?:zł|zl|pln|szt\.?)?/gi, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' '));
}

// Łączy podobne opisy w skupiska (zachłannie, porównanie z pierwszym wpisem skupiska).
export function clusterSimilar(entries, similarity = makeSimilarity(), { maxEntries = 600 } = {}) {
  const list = (entries || []).slice(0, maxEntries);
  const clusters = [];
  for (const entry of list) {
    let best = null;
    for (const cluster of clusters) {
      if (cluster.type !== entry.entryType) continue;
      const result = similarity(cluster.seed, entry);
      if (result.score >= result.threshold && (!best || result.score > best.score)) best = { cluster, score: result.score, method: result.method };
    }
    if (best) { best.cluster.entries.push(entry); if (best.method === 'model') best.cluster.model = true; } else clusters.push({ seed: entry, type: entry.entryType, entries: [entry], model: false });
  }
  for (const entry of (entries || []).slice(maxEntries)) clusters.push({ seed: entry, type: entry.entryType, entries: [entry], model: false });
  return clusters;
}

// Nazwa skupiska: najczęstszy (a przy remisie najkrótszy) skrócony opis.
export function clusterName(cluster) {
  const counts = new Map();
  for (const entry of cluster.entries) {
    const label = shortLabel(descriptionOf(entry));
    if (label) counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]?.[0] || 'Inne';
}

// Grupy raportu: reguły (groupOf + hasRule), a wpisy bez reguły – łączone po podobieństwie opisu;
// pojedyncze wpisy bez reguły zostają w grupie swojej kategorii.
export function groupBreakdown(entries, { groupOf = entry => entry.category || 'Inne', hasRule = () => false, similarity = makeSimilarity(), limit = 8 } = {}) {
  const rows = new Map();
  const push = (name, entry, kind) => {
    const key = kind + '|' + name;
    const row = rows.get(key) || { name, kind, count: 0, income: 0, expense: 0, net: 0 };
    row.count += 1;
    if (entry.entryType === 'przychód') row.income = add(row.income, entry.amount); else row.expense = add(row.expense, entry.amount);
    row.net = fromCents(toCents(row.income) - toCents(row.expense));
    rows.set(key, row);
  };
  const loose = [];
  for (const entry of entries || []) {
    if (hasRule(entry)) push(groupOf(entry), entry, 'reguła'); else loose.push(entry);
  }
  // Skupiska liczymy osobno w każdej kategorii, żeby „kabel” z Hurtowni nie łączył się z „kablem” z Domu.
  const byCategory = new Map();
  for (const entry of loose) {
    const key = entry.category || 'Inne';
    if (!byCategory.has(key)) byCategory.set(key, []);
    byCategory.get(key).push(entry);
  }
  for (const [category, list] of byCategory) {
    for (const cluster of clusterSimilar(list, similarity)) {
      if (cluster.entries.length >= 2 && list.length > cluster.entries.length) {
        const name = clusterName(cluster);
        cluster.entries.forEach(entry => push(name, entry, cluster.model ? 'podobne (model)' : 'podobne'));
      } else {
        cluster.entries.forEach(entry => push(category, entry, 'kategoria'));
      }
    }
  }
  return [...rows.values()]
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || b.count - a.count)
    .slice(0, limit);
}

// ---------- nietypowe kwoty i opisy ----------
function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Indeks słów (min. 4 litery) → wpisy; ogranicza porównania tekstowe do wpisów ze wspólnym słowem.
export function buildWordIndex(entries) {
  const index = new Map();
  for (const entry of entries || []) {
    for (const word of new Set(tokens(descriptionOf(entry)).filter(item => item.length >= 4))) {
      const stem = word.slice(0, 5);
      if (!index.has(stem)) index.set(stem, []);
      index.get(stem).push(entry);
    }
  }
  return index;
}

export function candidatePeers(entry, index) {
  const found = new Set();
  for (const word of tokens(descriptionOf(entry)).filter(item => item.length >= 4)) {
    for (const other of index.get(word.slice(0, 5)) || []) if (other !== entry) found.add(other);
  }
  return [...found];
}

const sameEntry = (a, b) => a === b || (a?.syncId && a.syncId === b?.syncId) || (a?.id && a.id === b?.id);

// Wpis o kwocie wyraźnie innej niż zwykle przy podobnych wpisach (min. 3 podobne, różnica ≥ 50 zł i ≥ 2,5×).
export function findUnusualAmounts(periodEntries, history, { similarity = makeSimilarity(), groupOf = null, hasRule = null, index = buildWordIndex(history), limit = 3 } = {}) {
  const found = [];
  for (const entry of periodEntries || []) {
    const amount = Number(entry.amount) || 0;
    if (amount <= 0) continue;
    const ruleGroup = hasRule && groupOf && hasRule(entry) ? groupOf(entry) : '';
    const peers = (ruleGroup ? history.filter(other => other.entryType === entry.entryType && hasRule(other) && groupOf(other) === ruleGroup) : candidatePeers(entry, index))
      .filter(other => !sameEntry(other, entry) && other.entryType === entry.entryType)
      .filter(other => ruleGroup || (() => { const result = similarity(entry, other); return result.score >= result.threshold; })());
    if (peers.length < 3) continue;
    const typical = median(peers.map(other => Number(other.amount) || 0));
    if (!typical) continue;
    const ratio = amount / typical;
    if ((ratio >= 2.5 || ratio <= 0.4) && Math.abs(amount - typical) >= 50) {
      found.push({ entry, typical: Math.round(typical * 100) / 100, ratio, peers: peers.length });
    }
  }
  return found.sort((a, b) => Math.max(b.ratio, 1 / b.ratio) - Math.max(a.ratio, 1 / a.ratio)).slice(0, limit);
}

// Opis, który w historii prawie zawsze występuje z inną kategorią (min. 3 podobne wpisy, ≥ 80% w jednej innej kategorii).
export function findCategoryMismatches(periodEntries, history, { similarity = makeSimilarity(), index = buildWordIndex(history), limit = 3 } = {}) {
  const found = [];
  for (const entry of periodEntries || []) {
    if (!entry.category || /^inne$/i.test(entry.category)) continue;
    const peers = candidatePeers(entry, index)
      .filter(other => !sameEntry(other, entry) && other.entryType === entry.entryType && other.category && !/^inne$/i.test(other.category))
      .filter(other => { const result = similarity(entry, other); return result.score >= Math.max(result.threshold, 0.8); });
    if (peers.length < 3) continue;
    const counts = new Map();
    peers.forEach(other => counts.set(other.category, (counts.get(other.category) || 0) + 1));
    if (counts.has(entry.category)) continue;
    const [category, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (count / peers.length >= 0.8) found.push({ entry, suggested: category, peers: peers.length });
  }
  return found.slice(0, limit);
}

export function biggestEntry(entries, type) {
  return (entries || []).filter(entry => entry.entryType === type)
    .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))[0] || null;
}

export const isOtherCategory = entry => fold(entry?.category || 'Inne') === 'inne';
