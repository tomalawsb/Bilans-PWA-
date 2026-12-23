// 3.0: podpowiedzi z NAJBLIŻSZYCH SĄSIADÓW w historii (najbardziej podobne zapisane wpisy):
// tagi, grupa raportowa, domowe/firmowe i kategoria. Z modelem – podobieństwo znaczenia (wektory „Kategoria: opis”),
// bez modelu – podobieństwo tekstu (z tolerancją literówek). Nic nie zmienia się samo: to tylko propozycje do kliknięcia.
import { normalizeScope } from './config.js?v=3.0-2312260913';
import { TECHNICAL_TAGS } from './money.js?v=3.0-2312260913';
import { buildWordIndex, candidatePeers } from './report-calc.js?v=3.0-2312260913';
import { entryMeaningText, entrySearchText } from './semantic-search.js?v=3.0-2312260913';
import { fold, textSimilarity } from './text-match.js?v=3.0-2312260913';
import { cosine } from './vector-store.js?v=3.0-2312260913';

export const NEIGHBOR_TEXT_THRESHOLD = 0.62;
export const NEIGHBOR_MODEL_THRESHOLD = 0.82;
export const NEIGHBOR_LIMIT = 7;
export const HISTORY_LIMIT = 1500;

const sameEntry = (a, b) => a === b || (a?.syncId && a.syncId === b?.syncId) || (a?.id !== undefined && a?.id !== null && a.id === b?.id);

// Najnowsze wpisy historii (ograniczenie kosztu liczenia na telefonie).
export function recentHistory(entries, limit = HISTORY_LIMIT) {
  return (entries || []).slice().sort((a, b) => String(b.entryDate || '').localeCompare(String(a.entryDate || ''))).slice(0, limit);
}

// Zwraca [{ entry, score, method }] od najbardziej podobnych.
export function nearestEntries(query, history, { vectors = null, k = NEIGHBOR_LIMIT, index = null, filter = null } = {}) {
  const queryVector = vectors?.get(entryMeaningText(query));
  const queryText = entrySearchText(query);
  if (!queryText) return [];
  const pool = queryVector ? history : (index ? candidatePeers({ description: queryText }, index) : history);
  const found = [];
  for (const entry of pool) {
    if (sameEntry(entry, query) || (filter && !filter(entry))) continue;
    const vector = queryVector ? vectors.get(entryMeaningText(entry)) : null;
    if (queryVector && vector) {
      const score = cosine(queryVector, vector);
      if (score >= NEIGHBOR_MODEL_THRESHOLD) found.push({ entry, score, method: 'model' });
    } else {
      const text = entrySearchText(entry);
      const score = text ? textSimilarity(queryText, text) : 0;
      if (score >= NEIGHBOR_TEXT_THRESHOLD) found.push({ entry, score, method: 'tekst' });
    }
  }
  return found.sort((a, b) => b.score - a.score).slice(0, k);
}

// Głosowanie ważone podobieństwem: wymaga min. 2 zgodnych sąsiadów i przewagi ≥ 60%.
export function voteFromNeighbors(neighbors, valueOf, { minVotes = 2, minShare = 0.6 } = {}) {
  const tally = new Map();
  let total = 0;
  for (const item of neighbors || []) {
    const value = valueOf(item.entry);
    if (!value) continue;
    total += item.score;
    const row = tally.get(value) || { value, weight: 0, votes: 0, example: item.entry };
    row.weight += item.score;
    row.votes += 1;
    tally.set(value, row);
  }
  const best = [...tally.values()].sort((a, b) => b.weight - a.weight)[0];
  if (!best || best.votes < minVotes || best.weight / total < minShare) return null;
  return { value: best.value, votes: best.votes, share: Math.round((best.weight / total) * 100) / 100, example: exampleText(best.example) };
}

const exampleText = entry => String(entry?.description || entry?.originalText || entry?.category || '').slice(0, 80);

// Podpowiedzi dla szkicu: tagi (występujące u ≥ 2 sąsiadów), grupa raportowa (gdy szkic nie ma reguły),
// domowe/firmowe (gdy nie padło jawne słowo) i kategoria (gdy różna od obecnej).
export function suggestFromNeighbors(draft, neighbors, { groupOf = null, hasRuleGroup = null, explicitScope = '' } = {}) {
  const out = {};
  if (!neighbors?.length) return out;
  const own = new Set((draft.tags || []).map(fold));
  const categoryKeys = new Set([fold(draft.category || '')]);
  const tagCounts = new Map();
  for (const item of neighbors) {
    for (const tag of new Set(item.entry.tags || [])) {
      const key = fold(tag);
      if (!key || own.has(key) || categoryKeys.has(key) || TECHNICAL_TAGS.has(key) || fold(item.entry.category || '') === key) continue;
      const row = tagCounts.get(key) || { tag, votes: 0, example: item.entry };
      row.votes += 1;
      tagCounts.set(key, row);
    }
  }
  const tags = [...tagCounts.values()].filter(row => row.votes >= 2).sort((a, b) => b.votes - a.votes).slice(0, 3);
  if (tags.length) out.tags = { value: tags.map(row => row.tag), example: exampleText(tags[0].example) };

  if (groupOf && hasRuleGroup && !hasRuleGroup(draft)) {
    const group = voteFromNeighbors(neighbors.filter(item => hasRuleGroup(item.entry)), entry => groupOf(entry));
    if (group && group.value !== groupOf(draft)) out.reportGroup = group;
  }
  if (!explicitScope) {
    const scope = voteFromNeighbors(neighbors.filter(item => item.entry.entryType === draft.entryType), entry => {
      const value = normalizeScope(entry.scope);
      return value === 'nieokreślone' ? '' : value;
    });
    if (scope && scope.value !== normalizeScope(draft.scope)) out.scope = scope;
  }
  const category = voteFromNeighbors(neighbors.filter(item => item.entry.entryType === draft.entryType), entry => (entry.category && !/^inne$/i.test(entry.category) ? entry.category : ''));
  if (category && category.value !== draft.category) out.category = category;
  return out;
}

// Podpowiedzi dla wielu szkiców naraz (jeden indeks słów dla całej partii).
export function neighborSuggestionsFor(drafts, history, options = {}) {
  const pool = recentHistory(history);
  const index = options.vectors ? null : buildWordIndex(pool);
  return drafts.map(draft => {
    const neighbors = nearestEntries(draft, pool, { vectors: options.vectors || null, index });
    return { neighbors, suggestion: suggestFromNeighbors(draft, neighbors, { ...options, explicitScope: options.explicitScopeOf ? options.explicitScopeOf(draft) : '' }) };
  });
}
