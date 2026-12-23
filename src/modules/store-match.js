// Dopasowanie wpisu do sklepu i do pozycji magazynu (np. „biedra” → Biedronka, „orlenie” → Orlen).
// Kolejność: 1) zapamiętane wybory użytkownika (nauka), 2) dopasowanie tekstowe z tolerancją literówek
// i odmiany, 3) gdy model znaczeniowy jest dostępny – wynik łączony 0,5·tekst + 0,5·model.
// Funkcje są czyste (bez DOM i bazy); zapis nauki robi parse-preview.js przez kv-store.
import { fold, nameInTextScore, tokens, wordSimilarity } from './text-match.js?v=3.0-2312260933';

// Najpopularniejsze sieci w Polsce; aliasy to potoczne nazwy i dawne marki, których nie da się wyprowadzić z pisowni.
export const KNOWN_STORES = Object.freeze([
  ['Biedronka', ['biedra']], ['Lidl', []], ['Żabka', []], ['Kaufland', []], ['Auchan', []], ['Carrefour', []],
  ['Dino', []], ['Netto', []], ['Stokrotka', []], ['Lewiatan', []], ['Polomarket', ['polo market']], ['Intermarché', ['intermarche']],
  ['Aldi', []], ['Orlen', ['pkn orlen']], ['BP', []], ['Shell', []], ['Circle K', ['statoil']], ['Moya', []], ['Lotos', []], ['Amic', []],
  ['Castorama', []], ['Leroy Merlin', ['leroy']], ['OBI', []], ['Bricomarché', ['bricomarche']], ['PSB Mrówka', []],
  ['Media Expert', []], ['RTV Euro AGD', ['euro rtv agd', 'rtv euro']], ['Media Markt', []], ['x-kom', ['xkom']], ['Komputronik', []],
  ['Allegro', []], ['Amazon', []], ['AliExpress', ['ali express']], ['Temu', []], ['Rossmann', []], ['Hebe', []], ['Decathlon', []],
  ['Pepco', []], ['Action', []], ['Empik', []], ['IKEA', []], ['Apteka DOZ', ['doz']], ['Super-Pharm', ['superpharm']],
  ['McDonald\'s', ['mcdonalds', 'maczek']], ['KFC', []], ['Inter Cars', ['intercars']]
].map(([name, aliases]) => Object.freeze({ name, aliases: Object.freeze(aliases) })));

export const TEXT_THRESHOLD = 0.7;          // samo dopasowanie tekstowe (bez modelu)
export const HYBRID_THRESHOLD = 0.77;       // 0,5·tekst + 0,5·model (ocena: 0 błędnych podpowiedzi na zestawie testowym)
export const INVENTORY_TEXT_THRESHOLD = 0.8;
export const INVENTORY_HYBRID_THRESHOLD = 0.8;
const MIN_MARGIN = 0.03;

// Słowa ogólne, których nie zapamiętujemy jako nazw sklepów.
const STOP_WORDS = new Set(['zakupy', 'zakup', 'sklep', 'sklepie', 'market', 'paliwo', 'tankowanie', 'zl', 'pln', 'karta', 'karte', 'gotowka', 'blik',
  'przelew', 'firmowe', 'domowe', 'prywatnie', 'dla', 'oraz', 'jest', 'byl', 'bylo', 'sztuk', 'szt', 'kg', 'litr', 'litry', 'litrow', 'chleb', 'mleko',
  'jedzenie', 'obiad', 'kawa', 'wydatek', 'przychod', 'dzis', 'wczoraj', 'rano', 'wieczorem']);

// Lista kandydatów: sklepy znane + nazwy sklepów, które użytkownik wpisał wcześniej (pole store we wpisach).
export function storeCandidates(entries = [], extra = []) {
  const byKey = new Map(KNOWN_STORES.map(store => [fold(store.name), store]));
  for (const name of [...extra, ...entries.map(entry => entry?.store)]) {
    const clean = String(name || '').trim().slice(0, 80);
    if (clean && !byKey.has(fold(clean))) byKey.set(fold(clean), { name: clean, aliases: [] });
  }
  return [...byKey.values()];
}

// Nazwa jednowyrazowa: dopasowanie słowa z tolerancją literówek i odmiany.
// Nazwa wielowyrazowa („Apteka DOZ”, „Media Expert”): okno słów tekstu sklejone i porównane z całą nazwą, ale tylko
// gdy okno ma co najmniej 75% jej długości i każde słowo nazwy ma odpowiednik – samo „apteka” nie wskazuje sieci.
export function nameScore(text, name) {
  const parts = tokens(name);
  if (parts.length <= 1) return nameInTextScore(text, name);
  // Każde znaczące słowo nazwy musi mieć odpowiednik w tekście („apteka leki” to nie „Apteka DOZ”).
  if (parts.filter(part => part.length > 1).some(part => nameInTextScore(text, part) < 0.5)) return 0;
  const words = tokens(text);
  const glued = parts.join('');
  let best = 0;
  for (let size = 1; size <= Math.min(parts.length + 1, words.length); size += 1) {
    for (let start = 0; start + size <= words.length; start += 1) {
      const window = words.slice(start, start + size).join('');
      if (window.length < 0.75 * glued.length) continue;
      best = Math.max(best, wordSimilarity(window, glued));
    }
  }
  return best;
}

// Odmiana nazw zakończonych na „-ka” (Żabka → w Żabce, z Żabki, Żabkę; Biedronka → w Biedronce).
// Tolerancja literówek tego nie łapie, bo zmienia się końcówka wraz ze spółgłoską (k → c).
function inflectedForms(name) {
  const clean = String(name || '').trim();
  if (!/ka$/i.test(clean) || clean.length < 4) return [];
  const stem = clean.slice(0, -2);
  return [stem + 'ce', stem + 'ki', stem + 'kę'];
}

function textScore(text, candidate) {
  const names = [candidate.name, ...candidate.aliases];
  return Math.max(...names.flatMap(name => [name, ...inflectedForms(name)]).map(name => nameScore(text, name)));
}

// Zapamiętane słowo w tekście → sklep/produkt (dokładne słowo po złożeniu znaków; niejednoznaczne słowa są pomijane).
export function learnedMatch(text, learned = {}) {
  const words = tokens(text);
  for (let size = 3; size >= 1; size -= 1) {
    for (let start = 0; start + size <= words.length; start += 1) {
      const hit = learned[words.slice(start, start + size).join(' ')];
      if (hit && hit.value && !hit.ambiguous) return hit.value;
    }
  }
  return '';
}

// Wynik: { name, score, source: 'nauka' | 'tekst' | 'model' } albo null, gdy brak pewnego dopasowania.
// vectorScore(name) – opcjonalnie podobieństwo modelu (0–1) tekstu wpisu do nazwy; bez niego tylko tekst.
export function matchStore(text, { candidates = KNOWN_STORES, learned = {}, vectorScore = null } = {}) {
  if (!String(text || '').trim()) return null;
  const remembered = learnedMatch(text, learned);
  if (remembered) return { name: remembered, score: 1, source: 'nauka' };
  return bestCandidate(text, candidates, vectorScore, TEXT_THRESHOLD, HYBRID_THRESHOLD, textScore);
}

function bestCandidate(text, candidates, vectorScore, textThreshold, hybridThreshold, scoreText) {
  const ranked = candidates.map(candidate => {
    const t = scoreText(text, candidate);
    const v = vectorScore ? vectorScore(candidate.name) : null;
    const hybrid = Number.isFinite(v) ? 0.5 * t + 0.5 * v : null;
    return { name: candidate.name, t, hybrid };
  });
  const byText = [...ranked].sort((a, b) => b.t - a.t);
  const textBest = byText[0];
  const textSecond = byText.find(item => item.name !== textBest?.name);
  if (textBest && textBest.t >= textThreshold && textBest.t - (textSecond?.t ?? 0) >= MIN_MARGIN) {
    return { name: textBest.name, score: round(textBest.t), source: 'tekst' };
  }
  if (!vectorScore) return null;
  const byHybrid = ranked.filter(item => item.hybrid !== null).sort((a, b) => b.hybrid - a.hybrid);
  const best = byHybrid[0];
  const second = byHybrid[1];
  if (best && best.hybrid >= hybridThreshold && best.hybrid - (second?.hybrid ?? 0) >= MIN_MARGIN) {
    return { name: best.name, score: round(best.hybrid), source: 'model' };
  }
  return null;
}

const round = value => Math.round(value * 1000) / 1000;

const productName = item => String(item?.name || item?.product || '').trim();

// Pozycja magazynu: te same zasady, ale ostrzejsze progi (nazwy produktów są ogólniejsze niż nazwy sklepów).
export function matchInventory(text, items = [], { learned = {}, vectorScore = null } = {}) {
  if (!String(text || '').trim() || !items.length) return null;
  const names = [...new Set(items.map(productName).filter(Boolean))];
  const remembered = learnedMatch(text, learned);
  if (remembered && names.includes(remembered)) return { name: remembered, score: 1, source: 'nauka' };
  const candidates = names.map(name => ({ name, aliases: [] }));
  return bestCandidate(text, candidates, vectorScore, INVENTORY_TEXT_THRESHOLD, INVENTORY_HYBRID_THRESHOLD,
    (value, candidate) => productTextScore(value, candidate.name));
}

// Produkt wielowyrazowy („kabel HDMI 2 m”): średnia najlepszych dopasowań jego znaczących słów w tekście.
function productTextScore(text, name) {
  const parts = tokens(name).filter(word => word.length > 1 && !/^\d+$/.test(word));
  if (!parts.length) return 0;
  if (parts.length === 1) return nameInTextScore(text, parts[0]);
  return parts.reduce((sum, word) => sum + nameInTextScore(text, word), 0) / parts.length;
}

// Nauka po zapisie: słowa z opisu, które nie są ogólne, zapamiętujemy dla wybranej wartości.
// Słowo przypisane wcześniej innej wartości staje się niejednoznaczne i przestaje działać.
// Zwraca nowy obiekt (nie zmienia wejścia). Limit 500 słów – najstarsze są usuwane.
export function learnAliases(learned = {}, text, value, now = new Date().toISOString()) {
  const next = { ...learned };
  const clean = String(value || '').trim();
  if (!clean) return next;
  const valueKey = fold(clean);
  const words = tokens(text).filter(word => word.length >= 3 && !/^\d/.test(word) && !STOP_WORDS.has(word));
  for (const word of words) {
    // Słowo będące częścią samej nazwy nie wymaga nauki – rozpozna je dopasowanie tekstowe.
    if (valueKey.split(' ').includes(word)) continue;
    const current = next[word];
    if (!current) next[word] = { value: clean, count: 1, updatedAt: now };
    else if (current.value === clean) next[word] = { ...current, count: current.count + 1, updatedAt: now };
    else next[word] = { ...current, ambiguous: true, updatedAt: now };
  }
  const keys = Object.keys(next);
  if (keys.length > 500) {
    keys.sort((a, b) => String(next[a].updatedAt).localeCompare(String(next[b].updatedAt)));
    for (const key of keys.slice(0, keys.length - 500)) delete next[key];
  }
  return next;
}
