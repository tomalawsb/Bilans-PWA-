import { getInventoryAnalysis, getInventoryItems, getInventoryMovements, getInventoryPending, inferInventoryCategory, inventoryProductKey, normalizeInventoryCategory, normalizeInventoryProductName, saveInventoryAnalysis, saveInventoryItems, saveInventoryMovements, saveInventoryPending } from './inventory-store.js?v=3.0-2212261725';
import { renderInventory } from './inventory-ui.js?v=3.0-2212261725';
import { state } from './state.js?v=3.0-2212261725';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2212261725';
import { escapeHtml, normalizeInventoryConfidence, promptTextDialog, showMessage } from './ui-common.js?v=3.0-2212261725';
import { todayISO } from './years.js?v=3.0-2212261725';

function createInventoryMovement({ entryKey = '', entryHash = '', entry = null, action = 'korekta_reczna', product, quantity, unit = 'szt', unitCost = 0, category = '', confidence = 1, reason = '', sourceDescription = 'Korekta ręczna magazynu' }) {
  const now = new Date().toISOString();
  const movement = {
    id: `mov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    entryKey: entryKey || '',
    entrySyncId: entry?.syncId || '',
    entryLocalId: entry?.id || '',
    entryHash: entryHash || '',
    entryDate: entry?.entryDate || todayISO(),
    entryType: entry?.entryType || '',
    action,
    product: normalizeInventoryProductName(product),
    category: normalizeInventoryCategory(category || inferInventoryCategory(product)),
    quantity: Number(quantity || 0),
    unit: unit || 'szt',
    unitCost: Number(unitCost || 0),
    confidence: normalizeInventoryConfidence(confidence || 1),
    reason,
    sourceDescription,
    createdAt: now
  };
  const movements = getInventoryMovements();
  movements.push(movement);
  saveInventoryMovements(movements);
  rebuildInventoryItemsFromMovements(false, { skipSync: true });
  renderInventory();
  scheduleDropboxAutoSync();
  return movement;
}

async function promptInventoryNumber(label, currentValue = '') {
  const raw = (await promptTextDialog(label, String(currentValue ?? '').replace('.', ',')));
  if (raw === null) return null;
  const value = Number(String(raw).replace(',', '.'));
  if (!Number.isFinite(value)) {
    showMessage('Podano nieprawidłową liczbę.', 'error');
    return null;
  }
  return value;
}

export async function addManualInventoryItem() {
  const product = normalizeInventoryProductName((await promptTextDialog('Nazwa produktu / materiału:', '')) || '');
  if (!product) return;
  const quantity = await promptInventoryNumber('Ilość:', '1');
  if (quantity === null) return;
  const unit = ((await promptTextDialog('Jednostka:', 'szt')) || 'szt').trim() || 'szt';
  const unitCost = await promptInventoryNumber('Cena jednostkowa / średni koszt:', '0');
  if (unitCost === null) return;
  const category = normalizeInventoryCategory((await promptTextDialog('Kategoria:', inferInventoryCategory(product))) || inferInventoryCategory(product));
  createInventoryMovement({
    action: quantity >= 0 ? 'korekta_reczna' : 'korekta_reczna',
    product,
    quantity,
    unit,
    unitCost,
    category,
    reason: 'Dodano ręcznie z zakładki Magazyn.',
    sourceDescription: 'Dodanie ręczne'
  });
  showMessage('Dodano ręczny ruch magazynowy.');
}

export function setInventoryItemState(item, { product, quantity, unit = 'szt', unitCost = 0, category = '', reason = 'Ręczna korekta magazynu.' }) {
  if (!item) return;
  const oldQty = Number(item.quantity || 0);
  if (Math.abs(oldQty) > 0.0001) {
    createInventoryMovement({
      action: 'korekta_reczna',
      product: item.name,
      quantity: -oldQty,
      unit: item.unit || 'szt',
      unitCost: Number(item.avgCost || 0),
      category: item.category || inferInventoryCategory(item.name),
      reason: 'Wyzerowanie starego stanu przed korektą ręczną.',
      sourceDescription: reason
    });
  }
  if (Math.abs(Number(quantity || 0)) > 0.0001) {
    createInventoryMovement({
      action: 'korekta_reczna',
      product,
      quantity,
      unit,
      unitCost,
      category,
      reason: 'Ustawienie nowego stanu po korekcie ręcznej.',
      sourceDescription: reason
    });
  } else {
    rebuildInventoryItemsFromMovements(false, { skipSync: true });
    renderInventory();
    scheduleDropboxAutoSync();
  }
}

function showInventoryUndoToast(message = 'Usunięto pozycję.', duration = 1000) {
  let toast = document.querySelector('#inventoryUndoToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'inventoryUndoToast';
    toast.className = 'inventory-undo-toast';
    document.body.appendChild(toast);
  }
  toast.innerHTML = `<span>${escapeHtml(message)}</span><button type="button">Cofnij</button>`;
  toast.classList.add('show');
  const button = toast.querySelector('button');
  button.addEventListener('click', () => {
    if (state.inventoryUndoSnapshot) {
      saveInventoryMovements(state.inventoryUndoSnapshot.movements || []);
      saveInventoryItems(state.inventoryUndoSnapshot.items || []);
      state.inventoryUndoSnapshot = null;
      renderInventory();
      scheduleDropboxAutoSync();
      showMessage('Cofnięto usunięcie pozycji magazynowej.');
    }
    toast.classList.remove('show');
    if (state.inventoryUndoTimer) clearTimeout(state.inventoryUndoTimer);
  }, { once: true });
  if (state.inventoryUndoTimer) clearTimeout(state.inventoryUndoTimer);
  state.inventoryUndoTimer = setTimeout(() => {
    toast.classList.remove('show');
    state.inventoryUndoSnapshot = null;
  }, duration);
}

export function deleteInventoryItem(index) {
  const items = getInventoryItems();
  const item = items[index];
  if (!item) return;
  state.inventoryUndoSnapshot = { items: getInventoryItems(), movements: getInventoryMovements() };
  const oldQty = Number(item.quantity || 0);
  if (Math.abs(oldQty) > 0.0001) {
    createInventoryMovement({
      action: 'korekta_reczna',
      product: item.name,
      quantity: -oldQty,
      unit: item.unit || 'szt',
      unitCost: Number(item.avgCost || 0),
      category: item.category || inferInventoryCategory(item.name),
      reason: 'Usunięcie pozycji magazynowej przez użytkownika.',
      sourceDescription: 'Usunięcie ręczne z magazynu'
    });
  } else {
    const filtered = getInventoryItems().filter((_, itemIndex) => itemIndex !== index);
    saveInventoryItems(filtered);
    renderInventory();
    scheduleDropboxAutoSync();
  }
  showInventoryUndoToast(`Usunięto: ${item.name}`, 1000);
}

export async function applyPendingInventoryItem(index) {
  const pending = getInventoryPending();
  const item = pending.results[index];
  if (!item) return;
  const direction = ((await promptTextDialog('Ruch magazynowy: wpisz + aby dodać albo - aby zdjąć:', item.movementType === 'out' ? '-' : '+')) || '').trim();
  if (!['+', '-'].includes(direction)) return;
  const product = normalizeInventoryProductName((await promptTextDialog('Produkt:', item.product || '')) || '');
  if (!product) return;
  const quantityValue = await promptInventoryNumber('Ilość:', item.quantity || 1);
  if (quantityValue === null) return;
  const unit = ((await promptTextDialog('Jednostka:', item.unit || 'szt')) || 'szt').trim() || 'szt';
  const unitCost = await promptInventoryNumber('Cena jednostkowa / koszt:', item.unitCost || 0);
  if (unitCost === null) return;
  const category = normalizeInventoryCategory((await promptTextDialog('Kategoria:', item.category || inferInventoryCategory(product))) || item.category || inferInventoryCategory(product));
  const quantity = direction === '-' ? -Math.abs(quantityValue) : Math.abs(quantityValue);
  const movement = createInventoryMovement({
    entryKey: item.id_wpisu || '',
    entryHash: item.entryHash || '',
    entry: item.entry || null,
    action: direction === '-' ? 'zdejmij_z_magazynu' : 'dodaj_do_magazynu',
    product,
    quantity,
    unit,
    unitCost,
    category,
    confidence: normalizeInventoryConfidence(item.confidence || 1),
    reason: `Ręcznie zastosowano wynik AI: ${item.reason || ''}`,
    sourceDescription: item.entry?.description || item.entry?.originalText || 'Ręczne zastosowanie wyniku AI'
  });
  const analysis = getInventoryAnalysis();
  analysis[item.id_wpisu] = {
    entryHash: item.entryHash || '',
    checkedAt: new Date().toISOString(),
    decision: direction === '-' ? 'zdejmij_z_magazynu' : 'dodaj_do_magazynu',
    movementIds: [movement.id],
    confidence: normalizeInventoryConfidence(item.confidence || 1),
    reason: 'Ręcznie zastosowano po analizie AI.'
  };
  saveInventoryAnalysis(analysis);
  pending.results.splice(index, 1);
  saveInventoryPending(pending);
  renderInventory();
  showMessage('Zastosowano ręcznie wynik AI.');
}

export function markPendingInventoryNoMove(index) {
  const pending = getInventoryPending();
  const item = pending.results[index];
  if (!item) return;
  const analysis = getInventoryAnalysis();
  analysis[item.id_wpisu] = {
    entryHash: item.entryHash || '',
    checkedAt: new Date().toISOString(),
    decision: 'brak_ruchu',
    movementIds: [],
    confidence: normalizeInventoryConfidence(item.confidence || 0),
    reason: 'Użytkownik oznaczył ręcznie jako bez ruchu magazynowego.'
  };
  saveInventoryAnalysis(analysis);
  pending.results.splice(index, 1);
  saveInventoryPending(pending);
  renderInventory();
  scheduleDropboxAutoSync();
  showMessage('Oznaczono wpis jako bez ruchu magazynowego.');
}

export function removePendingInventoryItem(index) {
  const pending = getInventoryPending();
  if (!pending.results[index]) return;
  pending.results.splice(index, 1);
  saveInventoryPending(pending);
  renderInventory();
  showMessage('Usunięto pozycję z listy ręcznego sprawdzenia.');
}

export function applyInventoryMovementsFromPending(pending) {
  const createdAtBase = Date.now();
  const now = new Date(createdAtBase).toISOString();
  let createdAtOffset = 0;
  const nextMovementCreatedAt = () => new Date(createdAtBase + createdAtOffset++).toISOString();
  const movements = getInventoryMovements();
  const analysis = getInventoryAnalysis();
  const sourceResults = Array.isArray(pending?.results) ? pending.results : [];
  let newMovements = movements.slice();
  const movementById = new Map(newMovements.filter(item => item?.id).map(item => [String(item.id), item]));
  const compensatedIds = new Set(newMovements.map(item => String(item?.compensatesMovementId || '')).filter(Boolean));
  let applied = 0;
  const unresolved = [];

  for (const item of sourceResults) {
    const key = item.id_wpisu;
    const isAutoMovement = Boolean(item.canApply && item.movementType && item.product && Number(item.quantity || 0) > 0);
    if (!isAutoMovement) {
      unresolved.push({ ...item, canApply: false, manualReview: true });
      continue;
    }

    const previousIds = new Set(analysis[key]?.movementIds || []);
    for (const previousIdRaw of previousIds) {
      const previousId = String(previousIdRaw || '');
      const previous = movementById.get(previousId);
      const previousQuantity = Number(previous?.quantity || 0);
      if (!previous || !Number.isFinite(previousQuantity) || previousQuantity === 0 || compensatedIds.has(previousId)) continue;
      const compensation = {
        id: `mov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        entryKey: key || previous.entryKey || '',
        entrySyncId: item.entry?.syncId || previous.entrySyncId || '',
        entryLocalId: item.entry?.id || previous.entryLocalId || '',
        entryHash: item.entryHash || previous.entryHash || '',
        entryDate: item.entry?.entryDate || previous.entryDate || todayISO(),
        entryType: item.entry?.entryType || previous.entryType || '',
        action: 'korekta_anuluj_poprzedni_ruch',
        product: previous.product,
        category: normalizeInventoryCategory(previous.category || inferInventoryCategory(previous.product)),
        quantity: -previousQuantity,
        unit: previous.unit || 'szt',
        unitCost: Number(previous.unitCost || 0),
        confidence: 1,
        reason: `Korekta kompensująca wcześniejszy ruch ${previousId} przed ponownym zastosowaniem analizy.`,
        sourceDescription: item.entry?.description || item.entry?.originalText || previous.sourceDescription || '',
        compensatesMovementId: previousId,
        createdAt: nextMovementCreatedAt()
      };
      newMovements.push(compensation);
      movementById.set(compensation.id, compensation);
      compensatedIds.add(previousId);
    }
    const quantity = item.movementType === 'out' ? -Math.abs(Number(item.quantity || 0)) : Math.abs(Number(item.quantity || 0));
    const movement = {
      id: `mov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      entryKey: key,
      entrySyncId: item.entry?.syncId || '',
      entryLocalId: item.entry?.id || '',
      entryHash: item.entryHash,
      entryDate: item.entry?.entryDate || todayISO(),
      entryType: item.entry?.entryType || '',
      action: item.decision,
      product: item.product,
      category: normalizeInventoryCategory(item.category || inferInventoryCategory(item.product)),
      quantity,
      unit: item.unit || 'szt',
      unitCost: Number(item.unitCost || 0),
      confidence: normalizeInventoryConfidence(item.confidence),
      reason: item.reason || '',
      sourceDescription: item.entry?.description || item.entry?.originalText || '',
      createdAt: nextMovementCreatedAt()
    };
    newMovements.push(movement);
    movementById.set(movement.id, movement);
    applied += 1;
    analysis[key] = {
      entryHash: item.entryHash,
      checkedAt: movement.createdAt,
      decision: item.decision,
      movementIds: [movement.id],
      confidence: normalizeInventoryConfidence(item.confidence),
      reason: item.reason
    };
  }

  saveInventoryMovements(newMovements);
  saveInventoryAnalysis(analysis);
  saveInventoryPending({ ...(pending && typeof pending === 'object' ? pending : {}), results: unresolved, updatedAt: now });
  rebuildInventoryItemsFromMovements(false, { skipSync: true });
  renderInventory();
  scheduleDropboxAutoSync();
  return { applied, checkedNoMove: 0, pendingReview: unresolved.length };
}

export function rebuildInventoryItemsFromMovements(show = true, options = {}) {
  const movements = getInventoryMovements().slice().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const map = new Map();
  for (const movement of movements) {
    const key = inventoryProductKey(movement.product, movement.unit);
    if (!map.has(key)) {
      map.set(key, { id: `item-${key}`, name: movement.product, category: normalizeInventoryCategory(movement.category || inferInventoryCategory(movement.product)), unit: movement.unit || 'szt', quantity: 0, totalCost: 0, lastUpdated: movement.createdAt || '' });
    }
    const item = map.get(key);
    const qty = Number(movement.quantity || 0);
    item.quantity += qty;
    if (qty > 0) item.totalCost += qty * Number(movement.unitCost || 0);
    if (qty < 0 && item.quantity >= 0) item.totalCost = Math.max(0, item.totalCost + qty * (item.totalCost / Math.max(item.quantity - qty, 1)));
    item.category = normalizeInventoryCategory(movement.category || item.category || inferInventoryCategory(item.name));
    item.lastUpdated = movement.createdAt || item.lastUpdated;
  }
  const items = Array.from(map.values()).map(item => ({
    ...item,
    quantity: Number(item.quantity.toFixed(3)),
    avgCost: item.quantity > 0 ? item.totalCost / item.quantity : 0,
    value: item.quantity > 0 ? item.totalCost : 0
  })).filter(item => Math.abs(Number(item.quantity || 0)) > 0.0001).sort((a, b) => String(a.category || 'Inne').localeCompare(String(b.category || 'Inne'), 'pl') || a.name.localeCompare(b.name, 'pl'));
  saveInventoryItems(items, options);
  if (show) showMessage('Przeliczono stan magazynu z historii ruchów.');
  return items;
}

function normalizeInventorySearchText(value = '') {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function expandInventorySearchTerms(query = '') {
  const base = normalizeInventorySearchText(query).split(/\s+/).filter(Boolean);
  const extra = [];
  const aliases = {
    kamera: ['kamery', 'kamerka', 'ezviz', 'svis', 'hikvision', 'dahua', 'tubowa', 'obrotowa'],
    kamery: ['kamera', 'kamerka', 'ezviz', 'svis', 'hikvision', 'dahua'],
    router: ['tp link', 'tplink', 'sieci', 'wifi', 'access point', 'ap'],
    antena: ['anteny', 'konwerter', 'wzmacniacz', 'separator', 'czasza'],
    kabel: ['kable', 'przewod', 'przewody', 'utp', 'ftp', 'skretka', 'koncentryk'],
    zasilanie: ['zasilacz', 'ladowarka', 'akumulator', 'bateria', 'gniazdko', 'listwa'],
    pamiec: ['pamieci', 'microsd', 'sd', 'karta', 'dysk', 'ssd'],
    montaz: ['adapter', 'puszka', 'kolki', 'uchwyt', 'wtyk', 'koncowki']
  };
  for (const term of base) {
    if (aliases[term]) extra.push(...aliases[term].map(normalizeInventorySearchText));
  }
  return Array.from(new Set([...base, ...extra].filter(Boolean)));
}

function inventoryItemSearchText(item) {
  return normalizeInventorySearchText([
    item?.name,
    item?.category,
    item?.unit,
    inferInventoryCategory(item?.name || '')
  ].join(' '));
}

export function inventoryItemMatchesSearch(item, query = '') {
  const cleanQuery = normalizeInventorySearchText(query);
  if (!cleanQuery) return true;
  const itemText = inventoryItemSearchText(item);
  const directTerms = normalizeInventorySearchText(query).split(/\s+/).filter(Boolean);
  const expandedTerms = expandInventorySearchTerms(query);
  if (!directTerms.length) return true;
  const allDirectMatch = directTerms.every(term => itemText.includes(term) || term.includes(itemText));
  if (allDirectMatch) return true;
  return expandedTerms.some(term => itemText.includes(term));
}