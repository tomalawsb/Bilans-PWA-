import { parseLooseAmount } from './parser.js?v=3.0-2312260933';

// F4: kwoty liczymy w groszach (liczby całkowite), żeby uniknąć błędów typu 0,1 + 0,2.
export function toCents(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  // Drobna poprawka: 1,005 zł w zapisie binarnym to 100,4999… gr – zaokrąglamy „od zera”.
  return Math.sign(number) * Math.round(Math.abs(number) * 100 + 1e-7);
}

export function fromCents(cents) {
  const value = Math.round(Number(cents) || 0) / 100;
  return Object.is(value, -0) ? 0 : value;
}

export function sumMoney(values) {
  let cents = 0;
  for (const value of values || []) cents += toCents(value);
  return fromCents(cents);
}

export function formatMoney(value) {
  const number = fromCents(toCents(value));
  return number.toLocaleString('pl-PL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }) + ' zł';
}

export function parseAmount(raw) {
  const value = parseLooseAmount(raw);

  if (!Number.isFinite(value) || value <= 0) {
    throw new Error('Podaj poprawną kwotę większą od zera.');
  }

  return Math.round(value * 100) / 100;
}

// Znaczniki techniczne (sposób rozpoznania) nie są tagami użytkownika – trzymamy je w recognitionMethod.
export const TECHNICAL_TAGS = new Set(['parser', 'ai', 'model', 'e5', 'nauka'])  // 'e5': znaczniki ze starszych kopii;

export function cleanEntryTags(tags, category = '') {
  const list = Array.isArray(tags) ? tags.map(String) : normalizeTags(tags);
  const categoryKey = String(category || '').toLocaleLowerCase('pl');
  return normalizeTags(list.filter(tag => {
    const key = String(tag).trim().replace(/^#/, '').toLocaleLowerCase('pl');
    return key && !TECHNICAL_TAGS.has(key) && key !== categoryKey;
  }).join(','));
}

export function normalizeTags(raw) {
  return String(raw ?? '')
    .split(',')
    .map(item => item.trim().replace(/^#/, ''))
    .filter(Boolean)
    .filter((item, index, array) => array.findIndex(x => x.toLowerCase() === item.toLowerCase()) === index);
}