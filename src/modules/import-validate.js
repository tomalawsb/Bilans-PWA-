// Walidacja pól importowanych wpisów (F1, F5, F6). Czyste funkcje – bez DOM i bazy.
import { normalizeText } from './learning.js?v=3.0-2312260933';

export const PAYMENT_METHODS = ['nieokreślona', 'gotówka', 'karta', 'bank', 'blik', 'inne'];
const PAYMENT_ALIASES = {
  gotowka: 'gotówka', cash: 'gotówka', 'w gotowce': 'gotówka',
  karta: 'karta', card: 'karta', 'karta platnicza': 'karta', terminal: 'karta',
  bank: 'bank', przelew: 'bank', transfer: 'bank', konto: 'bank', 'z konta': 'bank',
  blik: 'blik', inne: 'inne', other: 'inne', nieokreslona: 'nieokreślona', '': 'nieokreślona'
};
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2100;
const DAY_MS = 86400000;

function isRealDate(year, month, day) {
  if (!(year >= MIN_YEAR && year <= MAX_YEAR && month >= 1 && month <= 12 && day >= 1 && day <= 31)) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const pad = value => String(value).padStart(2, '0');

// F1: ścisłe daty RRRR-MM-DD (także / i .), DD.MM.RRRR (także - i /), znacznik ISO z godziną.
// Zwraca { ok, date } albo { ok: false, error } – bez zgadywania i bez „dzisiaj” w miejsce pustej daty.
export function parseImportDate(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return { ok: false, error: 'brak daty' };
  let match = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  let year; let month; let day;
  if (match) {
    [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/))) {
    [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3].length === 2 ? '20' + match[3] : match[3])];
  } else {
    return { ok: false, error: 'nieobsługiwany format daty: ' + raw.slice(0, 30) };
  }
  if (!isRealDate(year, month, day)) return { ok: false, error: 'nieistniejąca data: ' + raw.slice(0, 30) };
  return { ok: true, date: year + '-' + pad(month) + '-' + pad(day) };
}

// F5: typ wpisu. Kwota ujemna bez typu = wydatek; dodatnia bez typu = wydatek „do potwierdzenia”.
export function resolveImportType(typeValue, amountValue) {
  const normalized = normalizeText(typeValue).trim();
  if (normalized) {
    if (['przychod', 'przychody', 'income', 'in', 'plus', 'zarobek', 'wplyw', 'wplata'].includes(normalized)) return { type: 'przychód', needsReview: false };
    if (['wydatek', 'wydatki', 'expense', 'out', 'minus', 'koszt', 'koszty'].includes(normalized)) return { type: 'wydatek', needsReview: false };
    if (/przych|zarob|wplyw/.test(normalized)) return { type: 'przychód', needsReview: false };
    if (/wydat|koszt|zakup/.test(normalized)) return { type: 'wydatek', needsReview: false };
  }
  const rawAmount = typeof amountValue === 'number' ? amountValue : String(amountValue ?? '').trim();
  const negative = typeof rawAmount === 'number' ? rawAmount < 0 : rawAmount.startsWith('-');
  if (negative) return { type: 'wydatek', needsReview: false };
  return { type: 'wydatek', needsReview: true };
}

export function normalizePaymentMethod(value) {
  const raw = String(value ?? '').trim();
  if (PAYMENT_METHODS.includes(raw)) return raw;
  const alias = PAYMENT_ALIASES[normalizeText(raw).replace(/ł/g, 'l').trim()];
  return alias || 'nieokreślona';
}

// F6: znacznik czasu ISO; z przyszłości (ponad dobę) albo błędny → wartość zastępcza.
export function sanitizeTimestamp(value, fallback, nowMs = Date.now()) {
  const raw = String(value ?? '').trim();
  const time = Date.parse(raw);
  if (!raw || !Number.isFinite(time)) return fallback;
  if (time > nowMs + DAY_MS) return fallback;
  if (new Date(time).getUTCFullYear() < MIN_YEAR) return fallback;
  return new Date(time).toISOString();
}

export function sanitizeTags(value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(',');
  const tags = [];
  for (const item of list) {
    let text = item;
    if (item && typeof item === 'object') text = item.name ?? item.label ?? item.tag ?? '';
    if (typeof text !== 'string' && typeof text !== 'number') continue;
    const clean = String(text).trim().replace(/^#/, '').replace(/\s+/g, ' ').slice(0, 40);
    if (clean && !tags.some(tag => tag.toLowerCase() === clean.toLowerCase())) tags.push(clean);
    if (tags.length >= 20) break;
  }
  return tags;
}

export function sanitizeText(value, maxLength) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, maxLength);
}

export function sanitizeRevision(value) {
  const rev = Number(value);
  return Number.isInteger(rev) && rev > 0 && rev < 1e9 ? rev : 1;
}
