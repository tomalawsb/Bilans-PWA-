import { normalizeStandardBilansCategory } from './categories.js?v=3.0-2312260913';
import { INVENTORY_ANALYSIS_KEY, INVENTORY_ITEMS_KEY, INVENTORY_LEGACY_ITEMS_KEYS, INVENTORY_MOVEMENTS_KEY, INVENTORY_MOVEMENT_TOMBSTONES_KEY, INVENTORY_PENDING_KEY, INVENTORY_SOURCE_DEVICE_KEY, INVENTORY_UPDATED_AT_KEY, normalizeScope } from './config.js?v=3.0-2312260913';
import { el } from './dom.js?v=3.0-2312260913';
import { getDeviceId, parseDateTimeMs } from './entry-meta.js?v=3.0-2312260913';
import { getInventoryImportCounts } from './import.js?v=3.0-2312260913';
import { rebuildInventoryItemsFromMovements } from './inventory-actions.js?v=3.0-2312260913';
import { decisionToMovementType } from './inventory-ai.js?v=3.0-2312260913';
import { normalizeText } from './learning.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { readStoredText, safeJsonParseLocalStorage, setJsonLocalStorage, writeStoredText } from './storage.js?v=3.0-2312260913';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2312260913';
import { escapeHtml, normalizeInventoryConfidence } from './ui-common.js?v=3.0-2312260913';
import { todayISO } from './years.js?v=3.0-2312260913';

export function setInventoryBusy(isBusy, message = '') {
  if (el.inventoryRecognizeButton) {
    el.inventoryRecognizeButton.disabled = Boolean(isBusy);
    el.inventoryRecognizeButton.classList.toggle('is-working', Boolean(isBusy));
    el.inventoryRecognizeButton.textContent = isBusy ? 'Rozpoznaję...' : 'Rozpoznaj zakupy i sprzedaż';
  }
  if (el.inventoryRebuildButton) el.inventoryRebuildButton.disabled = Boolean(isBusy);
  if (el.inventoryPendingButton) el.inventoryPendingButton.disabled = Boolean(isBusy);
  if (el.inventoryAddManualButton) el.inventoryAddManualButton.disabled = Boolean(isBusy);
  if (isBusy || message) setInventoryStatus(message || 'Trwa analiza AI...', isBusy ? 'working' : 'ready');
}

export function setInventoryStatus(message, mode = 'ready') {
  if (!el.inventoryStatus) return;
  el.inventoryStatus.textContent = message || '';
  el.inventoryStatus.dataset.mode = mode;
}

function calculateInventoryPeriodRange(mode = 'current') {
  const today = todayISO();
  const currentMonth = today.slice(0, 7);
  if (mode === 'previous') {
    const base = new Date(`${currentMonth}-01T12:00:00`);
    base.setMonth(base.getMonth() - 1);
    const month = base.toISOString().slice(0, 7);
    const last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
  }
  const last = new Date(Number(currentMonth.slice(0, 4)), Number(currentMonth.slice(5, 7)), 0).getDate();
  return { from: `${currentMonth}-01`, to: `${currentMonth}-${String(last).padStart(2, '0')}` };
}

export function updateInventoryPeriodInputs(force = false) {
  const mode = el.inventoryPeriodSelect?.value || 'current';
  if (!el.inventoryFromDate || !el.inventoryToDate) return;
  if (mode === 'custom') {
    el.inventoryFromDate.disabled = false;
    el.inventoryToDate.disabled = false;
    if (force && (!el.inventoryFromDate.value || !el.inventoryToDate.value)) {
      const range = calculateInventoryPeriodRange('current');
      el.inventoryFromDate.value = el.inventoryFromDate.value || range.from;
      el.inventoryToDate.value = el.inventoryToDate.value || range.to;
    }
    setInventoryStatus(`Zakres własny: ${el.inventoryFromDate.value || '—'} — ${el.inventoryToDate.value || '—'}.`, 'ready');
    return;
  }
  const range = calculateInventoryPeriodRange(mode);
  el.inventoryFromDate.disabled = true;
  el.inventoryToDate.disabled = true;
  el.inventoryFromDate.value = range.from;
  el.inventoryToDate.value = range.to;
  setInventoryStatus(`Gotowy. Okres analizy: ${range.from} — ${range.to}.`, 'ready');
}

export function getInventoryItems() {
  const items = safeJsonParseLocalStorage(INVENTORY_ITEMS_KEY, []);
  return Array.isArray(items) ? items : [];
}

export function getInventoryUpdatedAt() {
  return readStoredText(INVENTORY_UPDATED_AT_KEY);
}

export function getInventorySourceDeviceId() {
  return readStoredText(INVENTORY_SOURCE_DEVICE_KEY);
}

export function touchInventoryState(updatedAt = new Date().toISOString(), sourceDeviceId = getDeviceId()) {
  const safeUpdatedAt = String(updatedAt || new Date().toISOString());
  writeStoredText(INVENTORY_UPDATED_AT_KEY, safeUpdatedAt);
  writeStoredText(INVENTORY_SOURCE_DEVICE_KEY, String(sourceDeviceId || getDeviceId()));
  return safeUpdatedAt;
}

export function saveInventoryItems(items, options = {}) {
  setJsonLocalStorage(INVENTORY_ITEMS_KEY, Array.isArray(items) ? items : []);
  if (!options.skipTouch) touchInventoryState();
  if (!options.skipSync) scheduleDropboxAutoSync();
}

export function getInventoryMovements() {
  const items = safeJsonParseLocalStorage(INVENTORY_MOVEMENTS_KEY, []);
  return Array.isArray(items) ? items : [];
}

function normalizeInventoryMovementTombstone(raw = {}) {
  const id = String(raw.id || raw.movementId || raw.movement_id || '').trim();
  const deletedAt = String(raw.deletedAt || raw.deleted_at || '').trim();
  return id && parseDateTimeMs(deletedAt) ? { id, deletedAt, sourceDeviceId: String(raw.sourceDeviceId || raw.source_device_id || '') } : null;
}

export function getInventoryMovementTombstones() {
  const items = safeJsonParseLocalStorage(INVENTORY_MOVEMENT_TOMBSTONES_KEY, []);
  return Array.isArray(items) ? items.map(normalizeInventoryMovementTombstone).filter(Boolean) : [];
}

function saveInventoryMovementTombstones(items) {
  const byId = new Map();
  for (const raw of items || []) {
    const item = normalizeInventoryMovementTombstone(raw);
    if (!item) continue;
    const current = byId.get(item.id);
    const itemTime = parseDateTimeMs(item.deletedAt);
    const currentTime = parseDateTimeMs(current?.deletedAt);
    if (!current || itemTime > currentTime || (itemTime === currentTime && item.sourceDeviceId.localeCompare(current.sourceDeviceId) > 0)) byId.set(item.id, item);
  }
  const normalized = Array.from(byId.values()).sort((a, b) => parseDateTimeMs(b.deletedAt) - parseDateTimeMs(a.deletedAt) || a.id.localeCompare(b.id));
  setJsonLocalStorage(INVENTORY_MOVEMENT_TOMBSTONES_KEY, normalized);
  return normalized;
}

function updateInventoryMovementTombstonesForLocalSave(previous, next) {
  const nextIds = new Set((next || []).map(item => String(item?.id || '')).filter(Boolean));
  const current = getInventoryMovementTombstones().filter(item => !nextIds.has(item.id));
  const now = new Date().toISOString();
  const removed = (previous || [])
    .filter(item => item?.id && !nextIds.has(String(item.id)))
    .map(item => ({ id: String(item.id), deletedAt: now, sourceDeviceId: getDeviceId() }));
  saveInventoryMovementTombstones([...current, ...removed]);
}

export function saveInventoryMovements(items, options = {}) {
  const next = Array.isArray(items) ? items : [];
  if (!options.skipDeletionTracking) updateInventoryMovementTombstonesForLocalSave(getInventoryMovements(), next);
  setJsonLocalStorage(INVENTORY_MOVEMENTS_KEY, next);
  if (!options.skipTouch) touchInventoryState();
  if (!options.skipSync) scheduleDropboxAutoSync();
}

export function getInventoryAnalysis() {
  const data = safeJsonParseLocalStorage(INVENTORY_ANALYSIS_KEY, {});
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
}

export function saveInventoryAnalysis(data, options = {}) {
  setJsonLocalStorage(INVENTORY_ANALYSIS_KEY, data && typeof data === 'object' ? data : {});
  if (!options.skipTouch) touchInventoryState();
  if (!options.skipSync) scheduleDropboxAutoSync();
}

export function inventoryEntryKey(entry) {
  return String(entry?.syncId || entry?.id || '');
}

export function inventoryEntryHash(entry) {
  // 3.0: pozycja magazynu dopisywana tylko, gdy jest – dotychczasowe skróty wpisów bez niej się nie zmieniają.
  const source = [entry?.entryDate, entry?.entryType, entry?.scope, entry?.amount, entry?.description, entry?.originalText, entry?.category, entry?.tags?.join?.(',') || entry?.tags || ''].join('|')
    + (entry?.inventoryProduct ? '|magazyn:' + entry.inventoryProduct : '');
  let hash = 0;
  for (let i = 0; i < source.length; i += 1) {
    hash = ((hash << 5) - hash) + source.charCodeAt(i);
    hash |= 0;
  }
  return String(hash);
}

export function normalizeInventoryProductName(value) {
  const raw = String(value || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function inventoryProductKey(name, unit = '') {
  return `${normalizeText(name)}|${normalizeText(unit || 'szt')}`;
}

function getInventoryPeriodRange() {
  const mode = el.inventoryPeriodSelect?.value || 'current';
  if (mode !== 'custom') {
    const range = calculateInventoryPeriodRange(mode);
    if (el.inventoryFromDate) el.inventoryFromDate.value = range.from;
    if (el.inventoryToDate) el.inventoryToDate.value = range.to;
    return range;
  }
  const fallback = calculateInventoryPeriodRange('current');
  const from = el.inventoryFromDate?.value || fallback.from;
  const to = el.inventoryToDate?.value || fallback.to;
  return { from, to };
}

export function getInventoryCandidates() {
  const { from, to } = getInventoryPeriodRange();
  const analysis = getInventoryAnalysis();
  const candidates = [];
  let skippedChecked = 0;
  let skippedNonCompany = 0;
  for (const entry of state.allEntries || []) {
    if (!['przychód', 'wydatek'].includes(entry.entryType)) continue;
    // 3.0: wpis z wybraną pozycją magazynu analizujemy zawsze (użytkownik sam go powiązał z magazynem).
    if (normalizeScope(entry.scope) !== 'firmowe' && !entry.inventoryProduct) { skippedNonCompany += 1; continue; }
    if (entry.entryDate < from || entry.entryDate > to) continue;
    const key = inventoryEntryKey(entry);
    const hash = inventoryEntryHash(entry);
    if (analysis[key]?.entryHash === hash) { skippedChecked += 1; continue; }
    candidates.push(entry);
  }
  return { candidates, skippedChecked, skippedNonCompany, from, to };
}

export function getInventoryPending() {
  const data = safeJsonParseLocalStorage(INVENTORY_PENDING_KEY, { results: [] });
  if (!data || typeof data !== 'object') return { results: [] };
  if (!Array.isArray(data.results)) data.results = [];
  return data;
}

export function saveInventoryPending(data, options = {}) {
  setJsonLocalStorage(INVENTORY_PENDING_KEY, data && typeof data === 'object' ? data : { results: [] });
  if (!options.skipTouch) touchInventoryState();
  if (!options.skipSync) scheduleDropboxAutoSync();
}

function normalizeInventoryItemForStorage(raw = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const product = normalizeInventoryProductName(raw.name || raw.product || raw.produkt || raw.nazwa || '');
  if (!product) return null;
  const quantity = Number(String(raw.quantity ?? raw.qty ?? raw.ilosc ?? raw.ilość ?? 0).replace(',', '.'));
  const avgCost = Number(String(raw.avgCost ?? raw.unitCost ?? raw.cena ?? raw.cost ?? 0).replace(',', '.'));
  const totalCost = Number(String(raw.totalCost ?? raw.value ?? raw.wartosc ?? raw.wartość ?? 0).replace(',', '.'));
  const safeQuantity = Number.isFinite(quantity) ? quantity : 0;
  const safeAvgCost = Number.isFinite(avgCost) ? avgCost : 0;
  const safeTotalCost = Number.isFinite(totalCost) ? totalCost : safeQuantity * safeAvgCost;
  return {
    ...raw,
    id: raw.id || `item-${inventoryProductKey(product, raw.unit || raw.jednostka || 'szt')}`,
    name: product,
    category: normalizeInventoryCategory(raw.category || raw.kategoria || inferInventoryCategory(product)),
    unit: String(raw.unit || raw.jednostka || 'szt').trim() || 'szt',
    quantity: safeQuantity,
    avgCost: safeAvgCost,
    totalCost: safeTotalCost,
    value: Number.isFinite(Number(raw.value)) ? Number(raw.value) : safeTotalCost,
    lastUpdated: raw.lastUpdated || raw.updatedAt || raw.createdAt || ''
  };
}

function normalizeInventoryMovementForStorage(raw = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const product = normalizeInventoryProductName(raw.product || raw.name || raw.produkt || raw.nazwa || '');
  if (!product) return null;
  const quantity = Number(String(raw.quantity ?? raw.qty ?? raw.ilosc ?? raw.ilość ?? 0).replace(',', '.'));
  const unitCost = Number(String(raw.unitCost ?? raw.avgCost ?? raw.cena ?? raw.cost ?? 0).replace(',', '.'));
  return {
    ...raw,
    id: raw.id || `mov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    entryKey: raw.entryKey || raw.id_wpisu || raw.entrySyncId || '',
    entryHash: raw.entryHash || '',
    entryDate: raw.entryDate || raw.date || raw.data || todayISO(),
    action: raw.action || raw.decision || 'korekta_reczna',
    product,
    category: normalizeInventoryCategory(raw.category || raw.kategoria || inferInventoryCategory(product)),
    quantity: Number.isFinite(quantity) ? quantity : 0,
    unit: String(raw.unit || raw.jednostka || 'szt').trim() || 'szt',
    unitCost: Number.isFinite(unitCost) ? unitCost : 0,
    confidence: normalizeInventoryConfidence(raw.confidence ?? raw.pewnosc ?? raw.pewność ?? 1),
    reason: raw.reason || raw.uwagi || '',
    sourceDescription: raw.sourceDescription || raw.description || raw.opis || '',
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString()
  };
}

function normalizeInventoryAnalysisForStorage(raw = {}) {
  if (!raw || typeof raw !== 'object') return {};
  if (Array.isArray(raw)) {
    return raw.reduce((acc, item) => {
      const key = item?.id_wpisu || item?.entryKey || item?.entrySyncId || item?.syncId || '';
      if (key) acc[key] = item;
      return acc;
    }, {});
  }
  return { ...raw };
}

function normalizePendingInventoryItemForStorage(raw = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const product = normalizeInventoryProductName(raw.product || raw.name || raw.produkt || raw.nazwa || '');
  const confidence = normalizeInventoryConfidence(raw.confidence ?? raw.pewnosc ?? raw.pewność ?? 0);
  const decision = raw.decision || raw.action || raw.decyzja || 'wymaga_sprawdzenia';
  const movementType = raw.movementType || decisionToMovementType(decision);
  const quantity = Number(String(raw.quantity ?? raw.qty ?? raw.ilosc ?? raw.ilość ?? 0).replace(',', '.'));
  const unitCost = Number(String(raw.unitCost ?? raw.avgCost ?? raw.cena ?? 0).replace(',', '.'));
  return {
    ...raw,
    id_wpisu: raw.id_wpisu || raw.entryKey || raw.entrySyncId || raw.syncId || '',
    entryHash: raw.entryHash || '',
    decision,
    product,
    category: normalizeInventoryCategory(raw.category || raw.kategoria || (product ? inferInventoryCategory(product) : 'Inne')),
    quantity: Number.isFinite(quantity) ? quantity : 0,
    unit: String(raw.unit || raw.jednostka || 'szt').trim() || 'szt',
    unitCost: Number.isFinite(unitCost) ? unitCost : 0,
    confidence,
    reason: raw.reason || raw.uwagi || '',
    bilans: raw.bilans && typeof raw.bilans === 'object' ? {
      ...raw.bilans,
      category: normalizeStandardBilansCategory(raw.bilans.category || raw.bilans.kategoria_bilansu || '', `${raw.reason || ''} ${raw.uwagi || ''}`, raw.bilans.category || 'Inne'),
      scope: normalizeScope(raw.bilans.scope || raw.bilans.obszar_bilansu || 'nieokreślone'),
      entryType: raw.bilans.entryType === 'przychód' ? 'przychód' : 'wydatek',
      confidence: normalizeInventoryConfidence(raw.bilans.confidence ?? raw.bilans.pewnosc_wpisu ?? confidence)
    } : null,
    movementType,
    canApply: Boolean(raw.canApply && movementType && product && Number(quantity || 0) > 0),
    manualReview: Boolean(raw.manualReview || !raw.canApply)
  };
}

function normalizeInventoryPendingForStorage(raw = {}) {
  const source = Array.isArray(raw) ? { results: raw } : (raw && typeof raw === 'object' ? raw : { results: [] });
  const results = Array.isArray(source.results) ? source.results : [];
  return {
    ...source,
    results: results.map(normalizePendingInventoryItemForStorage).filter(Boolean)
  };
}

function normalizeInventoryItemsForStorage(raw) {
  return Array.isArray(raw) ? raw.map(normalizeInventoryItemForStorage).filter(Boolean) : [];
}

function normalizeInventoryMovementsForStorage(raw) {
  return Array.isArray(raw) ? raw.map(normalizeInventoryMovementForStorage).filter(Boolean) : [];
}

function readFirstLegacyInventoryItems() {
  for (const key of INVENTORY_LEGACY_ITEMS_KEYS) {
    const parsed = safeJsonParseLocalStorage(key, null);
    const items = normalizeInventoryItemsForStorage(parsed);
    if (items.length) return items;
  }
  return [];
}

export function migrateInventoryLocalStorage(options = {}) {
  const { rebuild = true, skipSync = true, skipTouch = true } = options;
  const storedItemsRaw = safeJsonParseLocalStorage(INVENTORY_ITEMS_KEY, null);
  const storedMovementsRaw = safeJsonParseLocalStorage(INVENTORY_MOVEMENTS_KEY, null);
  const storedAnalysisRaw = safeJsonParseLocalStorage(INVENTORY_ANALYSIS_KEY, null);
  const storedPendingRaw = safeJsonParseLocalStorage(INVENTORY_PENDING_KEY, null);

  const items = storedItemsRaw === null
    ? readFirstLegacyInventoryItems()
    : normalizeInventoryItemsForStorage(storedItemsRaw);
  const movements = normalizeInventoryMovementsForStorage(storedMovementsRaw);
  const analysis = normalizeInventoryAnalysisForStorage(storedAnalysisRaw);
  const pending = normalizeInventoryPendingForStorage(storedPendingRaw);

  saveInventoryItems(items, { skipSync, skipTouch });
  saveInventoryMovements(movements, { skipSync, skipTouch, skipDeletionTracking: true });
  saveInventoryAnalysis(analysis, { skipSync, skipTouch });
  saveInventoryPending(pending, { skipSync, skipTouch });

  if (rebuild && movements.length && !items.length) rebuildInventoryItemsFromMovements(false, { skipSync, skipTouch });
  return { inventoryItems: items.length, inventoryMovements: movements.length, inventoryPending: pending.results.length };
}

function getPayloadArray(payload, keys = []) {
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return { found: true, value: payload[key] };
  }
  return { found: false, value: [] };
}

function getPayloadObjectOrArray(payload, keys = []) {
  for (const key of keys) {
    const value = payload?.[key];
    if (value && typeof value === 'object') return { found: true, value };
  }
  return { found: false, value: {} };
}

export function normalizeInventoryPayload(payload = {}) {
  const itemsRaw = getPayloadArray(payload, ['inventoryItems', 'inventory', 'magazyn']);
  const movementsRaw = getPayloadArray(payload, ['inventoryMovements', 'inventory_movements', 'ruchyMagazynowe']);
  const movementTombstonesRaw = getPayloadArray(payload, ['inventoryMovementTombstones', 'inventory_movement_tombstones']);
  const analysisRaw = getPayloadObjectOrArray(payload, ['inventoryAnalysis', 'inventory_analysis']);
  const pendingRaw = getPayloadObjectOrArray(payload, ['inventoryPending', 'inventory_pending', 'doRecznegoSprawdzenia']);
  return {
    hasItems: itemsRaw.found,
    hasMovements: movementsRaw.found,
    hasMovementTombstones: movementTombstonesRaw.found,
    hasAnalysis: analysisRaw.found,
    hasPending: pendingRaw.found,
    items: normalizeInventoryItemsForStorage(itemsRaw.value),
    movements: normalizeInventoryMovementsForStorage(movementsRaw.value),
    movementTombstones: movementTombstonesRaw.value.map(normalizeInventoryMovementTombstone).filter(Boolean),
    analysis: normalizeInventoryAnalysisForStorage(analysisRaw.value),
    pending: normalizeInventoryPendingForStorage(pendingRaw.value)
  };
}

function mergeInventoryMovementTombstones(...lists) {
  const byId = new Map();
  for (const raw of lists.flat()) {
    const item = normalizeInventoryMovementTombstone(raw);
    if (!item) continue;
    const current = byId.get(item.id);
    const itemTime = parseDateTimeMs(item.deletedAt);
    const currentTime = parseDateTimeMs(current?.deletedAt);
    if (!current || itemTime > currentTime || (itemTime === currentTime && item.sourceDeviceId.localeCompare(current.sourceDeviceId) > 0)) byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => parseDateTimeMs(b.deletedAt) - parseDateTimeMs(a.deletedAt) || a.id.localeCompare(b.id));
}

function inventoryMovementConflictKey(movement = {}) {
  return JSON.stringify(Object.keys(movement).sort().map(key => [key, movement[key]]));
}

function mergeInventoryMovementEventLog(localMovements, incomingMovements, tombstones) {
  const deletedIds = new Set((tombstones || []).map(item => String(item?.id || '')).filter(Boolean));
  const byId = new Map();
  for (const movement of normalizeInventoryMovementsForStorage([...(localMovements || []), ...(incomingMovements || [])])) {
    const id = String(movement?.id || '');
    if (!id || deletedIds.has(id)) continue;
    const current = byId.get(id);
    if (!current || inventoryMovementConflictKey(movement) > inventoryMovementConflictKey(current)) byId.set(id, movement);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const timeOrder = String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    return timeOrder || String(a.id || '').localeCompare(String(b.id || ''));
  });
}

function buildInventoryReplacementTombstones(incomingMovements, incomingTombstones) {
  const incomingIds = new Set((incomingMovements || []).map(item => String(item?.id || '')).filter(Boolean));
  const retained = getInventoryMovementTombstones().filter(item => !incomingIds.has(item.id));
  const deletedAt = new Date().toISOString();
  const removed = getInventoryMovements()
    .filter(item => item?.id && !incomingIds.has(String(item.id)))
    .map(item => ({ id: String(item.id), deletedAt, sourceDeviceId: getDeviceId() }));
  return mergeInventoryMovementTombstones(retained, removed, incomingTombstones || []);
}

export function forceInventoryPendingManualReview(pending) {
  const results = Array.isArray(pending?.results) ? pending.results : [];
  return {
    ...(pending && typeof pending === 'object' ? pending : {}),
    manualReview: true,
    results: results.map(item => ({
      ...item,
      canApply: false,
      manualReview: true
    }))
  };
}

const INVENTORY_CATEGORIES = [
  'Kamery',
  'Rejestratory i dekodery',
  'Anteny i osprzęt antenowy',
  'Sieć i routery',
  'Kable i przewody',
  'Zasilanie',
  'Pamięci i komputery',
  'Montaż i akcesoria',
  'Narzędzia',
  'Inne'
];

export function normalizeInventoryCategory(category = '') {
  const value = String(category || '').trim();
  if (!value) return 'Inne';
  const found = INVENTORY_CATEGORIES.find(item => item.toLowerCase() === value.toLowerCase());
  return found || value;
}

export function inferInventoryCategory(product = '') {
  const text = String(product || '').toLowerCase();
  if (/kamera|ezviz|svis|hikvision|dahua|tubow|obrotow|kopuł|kopul|wifi/.test(text)) return 'Kamery';
  if (/rejestrator|nvr|dvr|dekoder|dvbt|tuner/.test(text)) return 'Rejestratory i dekodery';
  if (/antena|konwerter|wzmacniacz anten|separator|obejma na konwerter|czasza/.test(text)) return 'Anteny i osprzęt antenowy';
  if (/router|switch|access point|tp-link|tplink|ubiquiti|mikrotik|lan|ethernet/.test(text)) return 'Sieć i routery';
  if (/kabel|przewód|przewod|utp|ftp|koncentryk|skrętka|skretka|peszel/.test(text)) return 'Kable i przewody';
  if (/zasilacz|ładowarka|ladowarka|akumulator|bateria|ups|gniazdko|listwa/.test(text)) return 'Zasilanie';
  if (/pamięć|pamiec|microsd|sd|dysk|ssd|hdd|płyta główna|plyta glowna|thinkpad|laptop|komputer|ram/.test(text)) return 'Pamięci i komputery';
  if (/kołki|kolki|uchwyt|puszka|adapter|wtyk|końcówk|koncowk|beczka|taśma|tasma|opaska|listwa maskująca|maskuj/.test(text)) return 'Montaż i akcesoria';
  if (/wiertarka|miernik|zaciskarka|tester|klucz|śrubokręt|srubokret|narzędzie|narzedzie/.test(text)) return 'Narzędzia';
  return 'Inne';
}

export function renderInventoryCategoryOptions(selected = '') {
  const current = normalizeInventoryCategory(selected || 'Inne');
  const categories = INVENTORY_CATEGORIES.includes(current) ? INVENTORY_CATEGORIES : [...INVENTORY_CATEGORIES, current];
  return categories.map(category => `<option value="${escapeHtml(category)}" ${category === current ? 'selected' : ''}>${escapeHtml(category)}</option>`).join('');
}

export function importInventoryFromPayload(payload, replace = false, options = {}) {
  if (!payload || typeof payload !== 'object') return migrateInventoryLocalStorage({ rebuild: false, skipSync: true });
  const migrated = normalizeInventoryPayload(payload);
  const incomingUpdatedAt = String(payload.updatedAt || payload.updated_at || '');
  const incomingDeviceId = String(payload.sourceDeviceId || payload.source_device_id || '');
  const isVersionedSnapshot = payload.schema === 'portfel-pro-inventory-v1' && parseDateTimeMs(incomingUpdatedAt);
  const localUpdatedAt = getInventoryUpdatedAt();
  const incomingTime = parseDateTimeMs(incomingUpdatedAt);
  const localTime = parseDateTimeMs(localUpdatedAt);
  const incomingTie = incomingDeviceId.localeCompare(getInventorySourceDeviceId());
  // F7: snapshot bez wersji nigdy nie nadpisuje lokalnych danych, a czas z przyszłości
  // (zły zegar drugiego urządzenia) nie daje pierwszeństwa.
  const incomingTimeSane = incomingTime <= Date.now() + 86400000;
  const incomingWins = Boolean(isVersionedSnapshot) && incomingTimeSane
    && (incomingTime > localTime || (incomingTime === localTime && incomingTie >= 0));
  const saveOptions = { skipSync: true, skipTouch: true, skipDeletionTracking: true };

  if (replace) {
    const incomingMovements = migrated.hasMovements ? migrated.movements : [];
    const replacementTombstones = buildInventoryReplacementTombstones(incomingMovements, migrated.movementTombstones);
    const replacementMovements = mergeInventoryMovementEventLog([], incomingMovements, replacementTombstones);
    saveInventoryMovementTombstones(replacementTombstones);
    saveInventoryItems(migrated.hasItems ? migrated.items : [], saveOptions);
    saveInventoryMovements(replacementMovements, saveOptions);
    saveInventoryAnalysis(migrated.hasAnalysis ? migrated.analysis : normalizeInventoryAnalysisForStorage(null), saveOptions);
    saveInventoryPending(migrated.hasPending ? migrated.pending : normalizeInventoryPendingForStorage(null), saveOptions);
    migrateInventoryLocalStorage({ rebuild: false, skipSync: true, skipTouch: true });
    if (incomingMovements.length) rebuildInventoryItemsFromMovements(false, saveOptions);
    touchInventoryState();
    return getInventoryImportCounts();
  }

  const localMovements = getInventoryMovements();
  const mergedTombstones = mergeInventoryMovementTombstones(
    getInventoryMovementTombstones(),
    migrated.hasMovementTombstones ? migrated.movementTombstones : []
  );
  const mergedMovements = mergeInventoryMovementEventLog(
    localMovements,
    migrated.hasMovements ? migrated.movements : [],
    mergedTombstones
  );
  const eventLogAuthoritative = localMovements.length > 0 || migrated.movements.length > 0;
  saveInventoryMovementTombstones(mergedTombstones);
  saveInventoryMovements(mergedMovements, saveOptions);

  if (isVersionedSnapshot) {
    if (incomingWins) {
      if (!eventLogAuthoritative && migrated.hasItems) {
        // Scalanie pozycja po pozycji: nowsza kopia wygrywa tylko dla pozycji, które zawiera.
        const byKey = new Map(getInventoryItems().map(item => [inventoryProductKey(item.name, item.unit), item]));
        migrated.items.forEach(item => byKey.set(inventoryProductKey(item.name, item.unit), item));
        saveInventoryItems(Array.from(byKey.values()), saveOptions);
      }
      if (migrated.hasAnalysis) saveInventoryAnalysis({ ...getInventoryAnalysis(), ...migrated.analysis }, saveOptions);
      saveInventoryPending(migrated.hasPending ? migrated.pending : { results: [] }, saveOptions);
    }
  } else {
    if (migrated.hasItems && !eventLogAuthoritative) {
      const currentItems = getInventoryItems();
      const byKey = new Map(currentItems.map(item => [inventoryProductKey(item.name, item.unit), item]));
      for (const item of migrated.items) {
        const key = inventoryProductKey(item.name, item.unit);
        if (!byKey.has(key)) byKey.set(key, item);
      }
      saveInventoryItems(Array.from(byKey.values()), saveOptions);
    }

    if (migrated.hasAnalysis) {
      saveInventoryAnalysis({ ...getInventoryAnalysis(), ...migrated.analysis }, saveOptions);
    }

    if (migrated.hasPending) {
      const localPending = getInventoryPending();
      const remotePending = migrated.pending;
      const localResults = Array.isArray(localPending.results) ? localPending.results : [];
      const remoteResults = Array.isArray(remotePending.results) ? remotePending.results : [];
      const byKey = new Map(localResults.map(item => [`${item.id_wpisu || ''}|${item.entryHash || ''}|${item.decision || ''}|${item.product || ''}`, item]));
      for (const item of remoteResults) {
        const key = `${item.id_wpisu || ''}|${item.entryHash || ''}|${item.decision || ''}|${item.product || ''}`;
        if (!byKey.has(key)) byKey.set(key, item);
      }
      saveInventoryPending({ ...localPending, ...remotePending, results: Array.from(byKey.values()) }, saveOptions);
    }
  }

  migrateInventoryLocalStorage({ rebuild: false, skipSync: true, skipTouch: true });
  if (eventLogAuthoritative) rebuildInventoryItemsFromMovements(false, saveOptions);
  touchInventoryState();
  return getInventoryImportCounts();
}