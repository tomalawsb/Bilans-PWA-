// Wyszukiwanie w historii po znaczeniu („jedzenie na mieście” → pizza, kebab).
// Z modelem: podobieństwo wektorów zapytania i tekstu „Kategoria: opis sklep”, próg SEARCH_THRESHOLD, sortowanie od najlepszych.
// Kategoria na początku wyraźnie rozdziela wyniki (np. „jedzenie na mieście”: pizza/kebab ≥ 0,879, paliwo/kurtka/zakupy ≤ 0,862);
// sam opis dawał zbyt zbliżone podobieństwa (0,83–0,85) i nie dało się dobrać progu.
// Bez modelu: dopasowanie tekstowe z tolerancją literówek i odmiany (słabsze – nie zna synonimów).
import { fold, textSimilarity } from './text-match.js?v=3.0-2212261546';
import { cosine } from './vector-store.js?v=3.0-2212261546';

export const SEARCH_THRESHOLD = 0.87;        // dobrany na tekstach „Kategoria: opis” (FP32 i FP16 dają te same wyniki)
export const TEXT_SEARCH_THRESHOLD = 0.6;

// Tekst wpisu porównywany z zapytaniem: opis (albo tekst źródłowy) i sklep.
export function entrySearchText(entry) {
  const description = String(entry?.description || entry?.originalText || '').trim();
  const store = String(entry?.store || '').trim();
  return (store && !fold(description).includes(fold(store)) ? description + ' ' + store : description).trim().slice(0, 500);
}

// Tekst wpisu dla wyszukiwania po znaczeniu: kategoria (bez „Inne”) + opis + sklep.
export function entryMeaningText(entry) {
  const text = entrySearchText(entry);
  const category = String(entry?.category || '').trim();
  if (!text || !category || /^inne$/i.test(category) || fold(text).startsWith(fold(category))) return text;
  return (category + ': ' + text).slice(0, 500);
}

// vectors: Map tekst → wektor (klucze z entryMeaningText); queryVector: wektor zapytania. Zwraca [{ entry, score }] posortowane malejąco.
// Wpisy zawierające dosłownie zapytanie są zawsze w wynikach (z wynikiem nie niższym niż próg).
export function rankEntriesByMeaning(query, queryVector, entries, vectors, threshold = SEARCH_THRESHOLD) {
  const literal = fold(query);
  const ranked = [];
  for (const entry of entries) {
    const text = entrySearchText(entry);
    const vector = vectors.get(entryMeaningText(entry));
    const contains = literal && fold(text + ' ' + (entry.category || '')).includes(literal);
    const score = vector ? cosine(queryVector, vector) : 0;
    if (score >= threshold || contains) ranked.push({ entry, score: Math.max(score, contains ? threshold : 0) });
  }
  return ranked.sort((a, b) => b.score - a.score || String(b.entry.entryDate).localeCompare(String(a.entry.entryDate)));
}

export function rankEntriesByText(query, entries, threshold = TEXT_SEARCH_THRESHOLD) {
  const literal = fold(query);
  const ranked = [];
  for (const entry of entries) {
    const text = entrySearchText(entry);
    const contains = literal && fold(text + ' ' + (entry.category || '')).includes(literal);
    const score = Math.max(textSimilarity(query, text), contains ? 1 : 0);
    if (score >= threshold) ranked.push({ entry, score });
  }
  return ranked.sort((a, b) => b.score - a.score || String(b.entry.entryDate).localeCompare(String(a.entry.entryDate)));
}

export const scorePercent = score => Math.round(Math.max(0, Math.min(1, score)) * 100) + '%';
