import { normalizePaymentMethod, parseImportDate, resolveImportType, sanitizeRevision, sanitizeTags, sanitizeText, sanitizeTimestamp } from './import-validate.js?v=3.0-2312260913';
import { reportError } from './ui-common.js?v=3.0-2312260913';
import { categoryKey, isKnownCategory, normalizeKnownCategory, sanitizeCategoryName, saveCustomCategories, uniqueCategoryList } from './categories.js?v=3.0-2312260913';
import { CATEGORIES, ENTRY_SYNC_BACKFILL_KEY, normalizeScope } from './config.js?v=3.0-2312260913';
import { getAllEntries, saveEntry } from './db.js?v=3.0-2312260913';
import { getDeviceId, makeSyncId } from './entry-meta.js?v=3.0-2312260913';
import { normalizeText } from './learning.js?v=3.0-2312260913';
import { cleanEntryTags, normalizeTags } from './money.js?v=3.0-2312260913';
import { detectCategory, detectScope, parseLooseAmount } from './parser.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { enrichEntryWithTagRules } from './tag-rules.js?v=3.0-2312260913';
import { getWeekday, markDataYearsCached, normalizeDataYear, registerKnownDataYears } from './years.js?v=3.0-2312260913';

export function entrySignature(entry) {
  return [
    entry.entryDate,
    entry.entryType,
    normalizeScope(entry.scope),
    normalizeKnownCategory(entry.category || 'Inne'),
    Number(entry.amount || 0).toFixed(2),
    normalizeText(entry.paymentMethod || ''),
    normalizeText(entry.description || ''),
    normalizeText(entry.originalText || '')
  ].join('|');
}

function entryVersionTieBreaker(entry) {
  return [
    String(entry?.sourceDeviceId || ''),
    entrySignature(entry || {}),
    normalizeTags(Array.isArray(entry?.tags) ? entry.tags.join(',') : entry?.tags || '').map(normalizeText).sort().join(','),
    normalizeText(entry?.reportGroup || '')
  ].join('|');
}

// F7: najpierw licznik wersji wpisu (rev, zwiększany przy każdej lokalnej edycji),
// potem czas zmiany – czas z przyszłości (zły zegar urządzenia) jest ignorowany.
export function entryTimeForMerge(entry, nowMs = Date.now()) {
  const time = Date.parse(entry?.updatedAt || entry?.createdAt || '') || 0;
  return time > nowMs + 86400000 ? 0 : time;
}

export function isIncomingEntryNewer(incoming, current) {
  const incomingRev = Number(incoming?.rev) || 1;
  const currentRev = Number(current?.rev) || 1;
  if (incomingRev !== currentRev) return incomingRev > currentRev;
  const incomingTime = entryTimeForMerge(incoming);
  const currentTime = entryTimeForMerge(current);
  if (incomingTime !== currentTime) return incomingTime > currentTime;
  return entryVersionTieBreaker(incoming).localeCompare(entryVersionTieBreaker(current), 'pl') > 0;
}

function pickImportedField(item, names, fallback = '') {
  for (const name of names) {
    if (item?.[name] !== undefined && item?.[name] !== null && item?.[name] !== '') {
      return item[name];
    }
  }
  return fallback;
}

function normalizeImportedCategory(value, fallbackText = '', context = {}) {
  const raw = String(value ?? '').trim();
  if (isKnownCategory(raw)) return normalizeKnownCategory(raw, raw);

  const normalized = normalizeText(raw);
  const aliases = {
    komputery: 'Komputerowe',
    komputer: 'Komputerowe',
    komputerowe: 'Komputerowe',
    montaz: 'Montaże',
    montaze: 'Montaże',
    montazowe: 'Montaże',
    uslugi: 'Usługi',
    usluga: 'Usługi',
    antenowe: 'Antenowe',
    antena: 'Antenowe',
    monitoring: 'Monitoring',
    kamery: 'Monitoring',
    kamera: 'Monitoring',
    paliwo: 'Paliwo',
    mechanik: 'Mechanik',
    jedzenie: 'Jedzenie',
    dom: 'Dom',
    domowe: 'Dom',
    'wydatki domowe': 'Dom',
    bank: 'Bank',
    hurtownia: 'Hurtownia',
    zus: 'Podatki/ZUS',
    podatki: 'Podatki/ZUS',
    inne: 'Inne'
  };

  if (aliases[normalized]) return aliases[normalized];
  const detected = detectCategory(`${raw} ${fallbackText}`, { entryType: context.entryType || '' });
  if (detected && detected !== 'Inne') return detected;
  return raw && raw.length <= 40 ? raw : 'Inne';
}

function looksLikeImportedEntry(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const keys = Object.keys(item);
  const hasAmount = keys.some(key => ['amount', 'kwota', 'value', 'wartosc', 'suma', 'total', 'price', 'cena'].includes(key));
  const hasDate = keys.some(key => ['entryDate', 'entry_date', 'date', 'data', 'createdDate', 'created_date'].includes(key));
  const hasText = keys.some(key => ['description', 'opis', 'name', 'nazwa', 'title', 'tytul', 'text', 'tekst', 'originalText', 'original_text'].includes(key));
  const hasType = keys.some(key => ['entryType', 'entry_type', 'type', 'typ', 'rodzajWpisu', 'rodzaj_wpisu'].includes(key));
  return hasAmount && (hasDate || hasText || hasType);
}

export function collectImportedEntries(payload) {
  if (Array.isArray(payload)) return payload.filter(looksLikeImportedEntry);
  if (!payload || typeof payload !== 'object') return [];

  const directKeys = ['entries', 'items', 'data', 'records', 'rows', 'transactions', 'wpisy', 'lista'];
  for (const key of directKeys) {
    if (Array.isArray(payload[key])) {
      const entries = payload[key].filter(looksLikeImportedEntry);
      if (entries.length) return entries;
    }
  }

  for (const key of directKeys) {
    if (payload[key] && typeof payload[key] === 'object') {
      const nested = collectImportedEntries(payload[key]);
      if (nested.length) return nested;
    }
  }

  const ignoredKeys = new Set(['tagRules', 'learningRules', 'deletedEntries', 'orphanEntryTombstones', 'walletState', 'walletMonths', 'walletYearSummaries', 'customCategories', 'mainReportSettings', 'inventoryItems', 'inventory', 'inventoryMovements', 'inventoryAnalysis', 'inventoryPending', 'knownYears', 'dataYears', 'migration', 'summary']);
  for (const [key, value] of Object.entries(payload)) {
    if (ignoredKeys.has(key)) continue;
    if (Array.isArray(value)) {
      const entries = value.filter(looksLikeImportedEntry);
      if (entries.length) return entries;
    }
  }

  for (const [key, value] of Object.entries(payload)) {
    if (ignoredKeys.has(key)) continue;
    if (value && typeof value === 'object') {
      const nested = collectImportedEntries(value);
      if (nested.length) return nested;
    }
  }

  return [];
}

export function normalizeImportedEntry(item, now = new Date().toISOString()) {
  const amountSource = pickImportedField(item, ['amount', 'kwota', 'value', 'wartosc', 'suma', 'total', 'price', 'cena'], 0);
  const amount = Math.abs(typeof amountSource === 'number' ? Math.round(amountSource * 100) / 100 : (parseLooseAmount(String(amountSource).replace(/^-/, '')) || 0));
  const typeSource = pickImportedField(item, ['entryType', 'entry_type', 'type', 'typ', 'rodzajWpisu', 'rodzaj_wpisu'], '');
  const typeInfo = resolveImportType(typeSource, amountSource);
  const entryType = typeInfo.type;
  const description = sanitizeText(pickImportedField(item, ['description', 'opis', 'name', 'nazwa', 'title', 'tytul', 'text', 'tekst'], ''), 500);
  const originalText = sanitizeText(pickImportedField(item, ['originalText', 'original_text', 'sourceText', 'source_text', 'tekstZrodlowy', 'tekst_źródłowy'], description), 2000);
  const category = normalizeImportedCategory(pickImportedField(item, ['category', 'kategoria'], ''), `${description} ${originalText}`, { entryType });
  const explicitScope = pickImportedField(item, ['scope', 'entryScope', 'entry_scope', 'rodzaj', 'context', 'kontekst'], '');
  const scope = normalizeScope(explicitScope) !== 'nieokreślone'
    ? normalizeScope(explicitScope)
    : detectScope(`${description} ${originalText} ${category}`, entryType, category);
  const dateInfo = parseImportDate(pickImportedField(item, ['entryDate', 'entry_date', 'date', 'data', 'createdDate', 'created_date'], ''));
  const entryDate = dateInfo.ok ? dateInfo.date : '';
  const legacyId = item.id && Number.isFinite(Number(item.id)) ? Number(item.id) : '';
  const legacySyncId = sanitizeText(item.syncId || item.sync_id || item.uuid || '', 120);
  const createdAt = sanitizeTimestamp(item.createdAt || item.created_at, now);
  const syncId = legacySyncId || `legacy-${legacyId || entrySignature({ entryDate, entryType, scope, category, amount, description, originalText, createdAt: item.createdAt || item.created_at || '' })}`;

  const entry = enrichEntryWithTagRules({
    id: legacyId || undefined,
    syncId,
    sourceDeviceId: sanitizeText(item.sourceDeviceId || item.source_device_id || 'import', 120),
    entryDate,
    weekday: entryDate ? getWeekday(entryDate) : '',
    entryType,
    scope,
    category,
    amount,
    paymentMethod: normalizePaymentMethod(item.paymentMethod ?? item.payment_method ?? item.platnosc ?? item.płatność ?? ''),
    description,
    originalText,
    tags: cleanEntryTags(sanitizeTags(item.tags ?? item.tagi ?? ''), category),
    reportGroup: sanitizeText(item.reportGroup || item.report_group || item.grupaRaportowa || item.grupa_raportowa || '', 60),
    reportGroupManual: item.reportGroupManual === true || undefined,
    // 164: sklep i pozycja magazynu przypisane do wpisu (opcjonalne).
    store: sanitizeText(item.store || item.sklep || '', 80),
    inventoryProduct: sanitizeText(item.inventoryProduct || item.inventory_product || item.produktMagazynu || '', 120),
    // 'e5' z kopii wersji 161–163 zamieniamy na 'model' (podpowiedź modelu znaczeniowego).
    recognitionMethod: item.recognitionMethod === 'e5' ? 'model' : ['parser', 'ai', 'model', 'nauka', 'ręcznie'].includes(item.recognitionMethod) ? item.recognitionMethod : undefined,
    rev: sanitizeRevision(item.rev),
    walletRecordedAt: sanitizeTimestamp(item.walletRecordedAt || item.wallet_recorded_at, createdAt),
    createdAt,
    updatedAt: sanitizeTimestamp(item.updatedAt || item.updated_at, createdAt)
  });
  if (!entry.recognitionMethod) delete entry.recognitionMethod;
  if (!entry.store) delete entry.store;
  if (!entry.reportGroupManual) delete entry.reportGroupManual;
  if (!entry.inventoryProduct) delete entry.inventoryProduct;
  if (!dateInfo.ok) entry.importError = dateInfo.error;
  if (typeInfo.needsReview) entry.importNeedsReview = true;
  return entry;
}

// Czy wpis z importu nadaje się do zapisu (F1/F5). Błędna data = pominięcie z informacją.
export function isImportableEntry(entry) {
  return Boolean(entry && !entry.importError && entry.amount > 0 && ['przychód', 'wydatek'].includes(entry.entryType));
}

// Pola techniczne importu nie trafiają do bazy.
export function stripImportFlags(entry) {
  const clean = { ...entry };
  delete clean.importError;
  delete clean.importNeedsReview;
  return clean;
}

export async function ensureEntrySyncIds() {
  try {
    if (localStorage.getItem(ENTRY_SYNC_BACKFILL_KEY) === '1') return;
  } catch (error) { reportError('import-normalize:ensureEntrySyncIds', error, { silent: true }); }
  const entries = await getAllEntries();
  const entryYears = entries
    .map(entry => normalizeDataYear(String(entry?.entryDate || '').slice(0, 4)))
    .filter(Boolean);
  registerKnownDataYears(entryYears);
  markDataYearsCached(entryYears);
  // Po odpięciu archiwalnych lat ich kategorie nie występują już w allEntries.
  // Zachowujemy je raz jako kategorie własne, aby nadal można je było wybrać
  // w ustawieniach raportu głównego bez ponownego podpinania całego archiwum.
  const defaultCategoryKeys = new Set(CATEGORIES.map(categoryKey));
  const customCategoryKeys = new Set(state.customCategories.map(categoryKey));
  const historicalCategories = uniqueCategoryList(entries.map(entry => sanitizeCategoryName(entry?.category)))
    .filter(category => category && !defaultCategoryKeys.has(categoryKey(category)));
  if (historicalCategories.some(category => !customCategoryKeys.has(categoryKey(category)))) {
    saveCustomCategories([...state.customCategories, ...historicalCategories], { skipSync: true });
  }
  const missing = entries.filter(entry => !entry.syncId || !entry.sourceDeviceId);
  if (!missing.length) {
    try { localStorage.setItem(ENTRY_SYNC_BACKFILL_KEY, '1'); } catch (error) { reportError('import-normalize:ensureEntrySyncIds', error, { silent: true }); }
    return;
  }
  for (const entry of missing) {
    await saveEntry({
      ...entry,
      syncId: entry.syncId || makeSyncId('entry'),
      sourceDeviceId: entry.sourceDeviceId || getDeviceId(),
      updatedAt: entry.updatedAt || new Date().toISOString()
    });
  }
  try { localStorage.setItem(ENTRY_SYNC_BACKFILL_KEY, '1'); } catch (error) { reportError('import-normalize:ensureEntrySyncIds', error, { silent: true }); }
}