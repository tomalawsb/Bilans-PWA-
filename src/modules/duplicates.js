// Wykrywanie zdublowanych wpisów: ta sama lub prawie ta sama kwota, bliska data, ten sam typ
// i podobne znaczenie opisu – także przy innym opisie („Lidl zakupy 45,20” i „spożywcze lidl 45.2”).
// Program niczego nie usuwa sam: zwraca pary, decyzję podejmuje użytkownik. Pominięte pary pamięta kv-store.
import { textSimilarity } from './text-match.js?v=3.0-2312260913';
import { cosine } from './vector-store.js?v=3.0-2312260913';
import { entrySearchText } from './semantic-search.js?v=3.0-2312260913';
import { KNOWN_STORES, matchStore } from './store-match.js?v=3.0-2312260913';

export const MAX_DAYS_APART = 3;
export const AMOUNT_TOLERANCE = 0.01;       // 1% (min. 1 grosz)
export const MEANING_THRESHOLD = 0.88;      // model: najniższe podobieństwo par „ten sam wydatek” w ocenie to 0,885
export const TEXT_THRESHOLD = 0.5;          // bez modelu

const dayMs = 86400000;
export function daysApart(a, b) {
  const x = Date.parse(String(a || '') + 'T00:00:00Z');
  const y = Date.parse(String(b || '') + 'T00:00:00Z');
  if (!Number.isFinite(x) || !Number.isFinite(y)) return Infinity;
  return Math.abs(x - y) / dayMs;
}

export function amountsClose(a, b) {
  const x = Math.abs(Number(a) || 0);
  const y = Math.abs(Number(b) || 0);
  if (!x || !y) return false;
  return Math.abs(x - y) <= Math.max(0.01, AMOUNT_TOLERANCE * Math.max(x, y)) + 1e-9;
}

export function entryKey(entry) {
  return String(entry?.syncId || entry?.id || '');
}

export function pairKey(a, b) {
  return [entryKey(a), entryKey(b)].sort().join('|');
}

function storeOf(entry) {
  if (entry.store) return entry.store;
  return matchStore(entrySearchText(entry), { candidates: KNOWN_STORES })?.name || '';
}

// Ocena pary: null (to nie duplikat) albo { score, reason, method }.
// vectors (opcjonalnie): Map tekst → wektor; bez wektorów porównanie tekstowe.
export function compareEntries(a, b, vectors = null) {
  if (!a || !b || a === b || (entryKey(a) && entryKey(a) === entryKey(b))) return null;
  if ((a.entryType || 'wydatek') !== (b.entryType || 'wydatek')) return null;
  if (!amountsClose(a.amount, b.amount)) return null;
  const days = daysApart(a.entryDate, b.entryDate);
  if (days > MAX_DAYS_APART) return null;
  const storeA = storeOf(a);
  const storeB = storeOf(b);
  if (storeA && storeB && storeA !== storeB) return null;   // różne rozpoznane sklepy – to różne zakupy
  const textA = entrySearchText(a);
  const textB = entrySearchText(b);
  const va = vectors?.get(textA);
  const vb = vectors?.get(textB);
  let score;
  let method;
  if (va && vb) {
    score = cosine(va, vb);
    method = 'model';
    if (score < MEANING_THRESHOLD && !(textA && textA.toLowerCase() === textB.toLowerCase())) return null;
  } else {
    score = !textA && !textB ? 1 : textSimilarity(textA, textB);
    method = 'tekst';
    if (score < TEXT_THRESHOLD) return null;
  }
  const sameAmount = Math.abs(Number(a.amount) - Number(b.amount)) < 0.005;
  const reason = [sameAmount ? 'ta sama kwota' : 'prawie ta sama kwota',
    days === 0 ? 'ten sam dzień' : 'różnica ' + days + (days === 1 ? ' dzień' : ' dni'),
    storeA && storeA === storeB ? 'ten sam sklep (' + storeA + ')' : '',
    method === 'model' ? 'podobne znaczenie opisu' : 'podobny opis'].filter(Boolean).join(', ');
  return { score: Math.round(score * 1000) / 1000, reason, method };
}

// Duplikaty nowych wpisów (przed zapisem) wśród istniejących. Zwraca [{ index, entry, match, score, reason }].
export function findDuplicatesForNew(newEntries, existing, { vectors = null, ignored = new Set() } = {}) {
  const found = [];
  newEntries.forEach((entry, index) => {
    let best = null;
    for (const other of existing) {
      if (ignored.has(pairKey(entry, other))) continue;
      const result = compareEntries(entry, other, vectors);
      if (result && (!best || result.score > best.score)) best = { index, entry, match: other, ...result };
    }
    if (best) found.push(best);
  });
  return found;
}

// Wszystkie pary w historii. Sortowanie po kwocie ogranicza porównania do sąsiadów o podobnej kwocie.
export function findDuplicatePairs(entries, { vectors = null, ignored = new Set(), limit = 200 } = {}) {
  const sorted = entries.filter(entry => Number(entry.amount) > 0).sort((a, b) => Number(a.amount) - Number(b.amount));
  const pairs = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const a = sorted[i];
    for (let j = i + 1; j < sorted.length; j += 1) {
      const b = sorted[j];
      if (Number(b.amount) - Number(a.amount) > Math.max(0.01, AMOUNT_TOLERANCE * Number(b.amount)) + 1e-9) break;
      if (ignored.has(pairKey(a, b))) continue;
      const result = compareEntries(a, b, vectors);
      if (result) pairs.push({ a, b, key: pairKey(a, b), ...result });
    }
  }
  pairs.sort((x, y) => y.score - x.score || String(y.a.entryDate).localeCompare(String(x.a.entryDate)));
  return pairs.slice(0, limit);
}

// Teksty, dla których warto policzyć wektory: tylko wpisy, które mają kandydata o zbliżonej kwocie i dacie.
export function textsNeedingVectors(entries, newEntries = null) {
  const texts = new Set();
  const consider = (a, b) => {
    if ((a.entryType || 'wydatek') === (b.entryType || 'wydatek') && amountsClose(a.amount, b.amount) && daysApart(a.entryDate, b.entryDate) <= MAX_DAYS_APART) {
      texts.add(entrySearchText(a));
      texts.add(entrySearchText(b));
    }
  };
  if (newEntries) {
    for (const entry of newEntries) for (const other of entries) consider(entry, other);
  } else {
    const sorted = entries.filter(entry => Number(entry.amount) > 0).sort((a, b) => Number(a.amount) - Number(b.amount));
    for (let i = 0; i < sorted.length; i += 1) {
      for (let j = i + 1; j < sorted.length; j += 1) {
        if (Number(sorted[j].amount) - Number(sorted[i].amount) > Math.max(0.01, AMOUNT_TOLERANCE * Number(sorted[j].amount)) + 1e-9) break;
        consider(sorted[i], sorted[j]);
      }
    }
  }
  texts.delete('');
  return [...texts];
}

// Scalenie: zostaje wpis „keep”, uzupełniony o brakujące pola i znaczniki z „drop”. Kwota, data, typ zostają z „keep”.
export function mergeEntries(keep, drop) {
  const merged = { ...keep };
  for (const field of ['description', 'originalText', 'store', 'inventoryProduct', 'paymentMethod', 'reportGroup']) {
    const empty = !merged[field] || merged[field] === 'nieokreślona';
    if (empty && drop[field]) merged[field] = drop[field];
  }
  if ((!merged.category || merged.category === 'Inne') && drop.category) merged.category = drop.category;
  merged.tags = [...new Set([...(keep.tags || []), ...(drop.tags || [])])];
  if (drop.description && keep.description && drop.description !== keep.description && !String(merged.originalText || '').includes(drop.description)) {
    merged.originalText = [merged.originalText || keep.description, 'scalono z: ' + drop.description].filter(Boolean).join(' · ').slice(0, 2000);
  }
  return merged;
}
