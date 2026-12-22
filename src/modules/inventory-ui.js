import { setSessionAiKey } from './privacy.js?v=3.0-2212261546';
import { AI_MODEL_OPTIONS, getAiSettings, renderAiSettings, saveAiSettingsFromForm, testAiKey } from './ai-settings.js?v=3.0-2212261546';
import { AI_SETTINGS_KEY, formatScope } from './config.js?v=3.0-2212261546';
import { el } from './dom.js?v=3.0-2212261546';
import { addManualInventoryItem, applyPendingInventoryItem, deleteInventoryItem, inventoryItemMatchesSearch, markPendingInventoryNoMove, rebuildInventoryItemsFromMovements, removePendingInventoryItem, setInventoryItemState } from './inventory-actions.js?v=3.0-2212261546';
import { runInventoryRecognition } from './inventory-ai.js?v=3.0-2212261546';
import { getInventoryItems, getInventoryMovements, getInventoryPending, inferInventoryCategory, normalizeInventoryCategory, normalizeInventoryProductName, renderInventoryCategoryOptions, saveInventoryItems, setInventoryStatus, updateInventoryPeriodInputs } from './inventory-store.js?v=3.0-2212261546';
import { formatMoney } from './money.js?v=3.0-2212261546';
import { semanticNameMatches } from './semantic.js?v=3.0-2212261546';
import { setJsonLocalStorage } from './storage.js?v=3.0-2212261546';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2212261546';
import { confirmDialog, escapeHtml, formatDateTime, formatInventoryAction, formatInventoryConfidence, reportError, showMessage } from './ui-common.js?v=3.0-2212261546';

export function renderInventory() {
  const sortedItems = getInventoryItems().map(item => ({ ...item, category: normalizeInventoryCategory(item.category || inferInventoryCategory(item.name)) }))
    .sort((a, b) => String(a.category || 'Inne').localeCompare(String(b.category || 'Inne'), 'pl') || String(a.name || '').localeCompare(String(b.name || ''), 'pl'));
  saveInventoryItems(sortedItems, { skipSync: true, skipTouch: true });
  const movements = getInventoryMovements().slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const searchQuery = el.inventorySearchInput?.value || '';
  // 3.0: wyszukiwanie po znaczeniu (model) z zapasem tekstowym – uzupełnia dotychczasowe dopasowanie słów.
  const meaningMatches = semanticNameMatches('magazyn', searchQuery, sortedItems.map(item => String(item.name || '')), () => renderInventory());
  const items = sortedItems.map((item, originalIndex) => ({ ...item, _inventoryIndex: originalIndex }))
    .filter(item => inventoryItemMatchesSearch(item, searchQuery) || meaningMatches.has(String(item.name || '')));
  if (el.inventorySummary) {
    const totalValue = sortedItems.reduce((sum, item) => sum + Number(item.value || 0), 0);
    const negative = sortedItems.filter(item => Number(item.quantity || 0) < 0).length;
    const categoryCount = new Set(sortedItems.map(item => item.category || 'Inne')).size;
    const byModel = [...meaningMatches.values()].some(match => match.method === 'model');
    const searchInfo = searchQuery ? ` · Wyniki wyszukiwania: <b>${items.length}</b> z ${sortedItems.length}${byModel ? ' (także po znaczeniu)' : ''}` : '';
    el.inventorySummary.innerHTML = `Pozycji: <b>${sortedItems.length}</b> · Kategorii: <b>${categoryCount}</b> · Wartość: <b>${formatMoney(totalValue)}</b>${searchInfo}${negative ? ` · <b class="danger-text">Ujemne stany: ${negative}</b>` : ''}`;
  }
  if (el.inventoryItemsBody) {
    if (!items.length) {
      el.inventoryItemsBody.innerHTML = searchQuery ? '<tr><td colspan="8" class="empty-state">Brak wyników wyszukiwania w magazynie.</td></tr>' : '<tr><td colspan="8" class="empty-state">Brak pozycji magazynowych.</td></tr>';
    } else {
      let lastCategory = '';
      const rows = [];
      items.forEach((item) => {
        const index = item._inventoryIndex;
        const category = normalizeInventoryCategory(item.category || inferInventoryCategory(item.name));
        if (category !== lastCategory) {
          lastCategory = category;
          rows.push(`<tr class="inventory-category-row"><td colspan="8">${escapeHtml(category)}</td></tr>`);
        }
        rows.push(`
          <tr data-inventory-row="1" data-inventory-index="${index}">
            <td data-inventory-cell="name" data-index="${index}" title="Przytrzymaj, aby edytować nazwę.">${escapeHtml(item.name)}</td>
            <td data-inventory-cell="quantity" data-index="${index}" title="Przytrzymaj, aby edytować ilość.">${Number(item.quantity || 0).toLocaleString('pl-PL')}</td>
            <td data-inventory-cell="unit" data-index="${index}" title="Przytrzymaj, aby zmienić jednostkę.">${escapeHtml(item.unit || 'szt')}</td>
            <td data-inventory-cell="avgCost" data-index="${index}" title="Przytrzymaj, aby edytować średni koszt.">${formatMoney(Number(item.avgCost || 0))}</td>
            <td data-inventory-cell="category" data-index="${index}" title="Przytrzymaj, aby zmienić kategorię.">${escapeHtml(category)}</td>
            <td>${formatMoney(Number(item.value || 0))}</td>
            <td>${escapeHtml(formatDateTime(item.lastUpdated || ''))}</td>
            <td class="inventory-actions">
              <button class="tiny-button danger-button" type="button" data-inventory-action="delete" data-index="${index}">Usuń</button>
            </td>
          </tr>`);
      });
      el.inventoryItemsBody.innerHTML = rows.join('');
    }
  }
  if (el.inventoryPendingBody) {
    const pending = getInventoryPending();
    const rows = Array.isArray(pending.results) ? pending.results : [];
    el.inventoryPendingBody.innerHTML = rows.length ? rows.slice(0, 200).map((item) => {
      const originalIndex = (pending.results || []).indexOf(item);
      const entryText = item.entry?.description || item.entry?.originalText || item.id_wpisu || '';
      const bilansInfo = item.bilans ? `<br><small>Bilans AI: ${escapeHtml(item.bilans.entryType || '')} · ${escapeHtml(formatScope(item.bilans.scope || ''))} · ${escapeHtml(item.bilans.category || '')}${item.bilans.confidence ? ` · ${escapeHtml(formatInventoryConfidence(item.bilans.confidence))}` : ''}${item.bilans.notes ? ` · ${escapeHtml(item.bilans.notes)}` : ''}</small>` : '';
      return `
      <tr>
        <td>${escapeHtml(entryText)}${bilansInfo}</td>
        <td>${escapeHtml(formatInventoryAction(item.decision) || item.decision || '')}</td>
        <td>${escapeHtml(item.product || '')}</td>
        <td>${item.quantity ? `${Number(item.quantity || 0).toLocaleString('pl-PL')} ${escapeHtml(item.unit || 'szt')}` : ''}</td>
        <td>${formatInventoryConfidence(item.confidence)}</td>
        <td>${escapeHtml(item.reason || '')}</td>
        <td class="inventory-actions">
          <button class="tiny-button" type="button" data-pending-action="apply" data-index="${originalIndex}">Zastosuj ręcznie</button>
          <button class="tiny-button" type="button" data-pending-action="nomove" data-index="${originalIndex}">Bez ruchu</button>
          <button class="tiny-button danger-button" type="button" data-pending-action="remove" data-index="${originalIndex}">Usuń</button>
        </td>
      </tr>`;
    }).join('') : '<tr><td colspan="7" class="empty-state">Brak pozycji do ręcznego sprawdzenia.</td></tr>';
  }

  if (el.inventoryMovementsBody) {
    el.inventoryMovementsBody.innerHTML = movements.length ? movements.slice(0, 100).map(movement => `
      <tr>
        <td>${escapeHtml(formatDateTime(movement.createdAt || ''))}</td>
        <td>${escapeHtml(formatInventoryAction(movement.action))}</td>
        <td>${escapeHtml(movement.product)}</td>
        <td>${escapeHtml(normalizeInventoryCategory(movement.category || inferInventoryCategory(movement.product)))}</td>
        <td>${Number(movement.quantity || 0).toLocaleString('pl-PL')} ${escapeHtml(movement.unit || 'szt')}</td>
        <td>${escapeHtml(movement.sourceDescription || movement.entryKey || '')}</td>
      </tr>
    `).join('') : '<tr><td colspan="6" class="empty-state">Brak ruchów magazynowych.</td></tr>';
  }
}

function saveInventoryCellValue(index, field, rawValue) {
  const items = getInventoryItems();
  const item = items[index];
  if (!item) return;
  const next = {
    product: item.name,
    quantity: Number(item.quantity || 0),
    unit: item.unit || 'szt',
    unitCost: Number(item.avgCost || 0),
    category: item.category || inferInventoryCategory(item.name)
  };

  if (field === 'name') {
    next.product = normalizeInventoryProductName(rawValue || '');
    if (!next.product) {
      showMessage('Nazwa produktu nie może być pusta.', 'error');
      renderInventory();
      return;
    }
  }
  if (field === 'quantity') {
    next.quantity = Number(String(rawValue || '0').replace(',', '.'));
    if (!Number.isFinite(next.quantity)) {
      showMessage('Ilość musi być liczbą.', 'error');
      renderInventory();
      return;
    }
  }
  if (field === 'unit') {
    next.unit = String(rawValue || 'szt').trim() || 'szt';
  }
  if (field === 'avgCost') {
    next.unitCost = Number(String(rawValue || '0').replace(',', '.'));
    if (!Number.isFinite(next.unitCost)) {
      showMessage('Średni koszt musi być liczbą.', 'error');
      renderInventory();
      return;
    }
  }
  if (field === 'category') {
    next.category = normalizeInventoryCategory(rawValue || inferInventoryCategory(next.product));
  }

  setInventoryItemState(item, { ...next, reason: `Edycja pola ${field} przez dłuższe przytrzymanie komórki.` });
  showMessage('Zapisano zmianę magazynu.');
}

function startInventoryCellEdit(cell) {
  if (!cell || cell.dataset.editing === '1') return;
  const index = Number(cell.dataset.index);
  const field = cell.dataset.inventoryCell;
  const item = getInventoryItems()[index];
  if (!item || !field) return;

  cell.dataset.editing = '1';
  cell.classList.add('inventory-cell-editing');
  const originalHtml = cell.innerHTML;
  let editor;

  if (field === 'unit') {
    editor = document.createElement('select');
    editor.className = 'inline-edit-input';
    const units = ['szt', 'm', 'kpl', 'rolka', 'opak', 'usł'];
    const current = item.unit || 'szt';
    const list = units.includes(current) ? units : [...units, current];
    editor.innerHTML = list.map(unit => `<option value="${escapeHtml(unit)}" ${unit === current ? 'selected' : ''}>${escapeHtml(unit)}</option>`).join('');
  } else if (field === 'category') {
    editor = document.createElement('select');
    editor.className = 'inline-edit-input';
    editor.innerHTML = renderInventoryCategoryOptions(item.category || inferInventoryCategory(item.name));
  } else {
    editor = document.createElement('input');
    editor.className = 'inline-edit-input';
    if (field === 'quantity' || field === 'avgCost') editor.inputMode = 'decimal';
    editor.value = field === 'name'
      ? item.name
      : field === 'quantity'
        ? String(Number(item.quantity || 0)).replace('.', ',')
        : String(Number(item.avgCost || 0).toFixed(2)).replace('.', ',');
  }

  const save = () => {
    if (!cell.dataset.editing) return;
    const value = editor.value;
    cell.dataset.editing = '';
    saveInventoryCellValue(index, field, value);
  };
  const cancel = () => {
    cell.dataset.editing = '';
    cell.classList.remove('inventory-cell-editing');
    cell.innerHTML = originalHtml;
  };

  cell.innerHTML = '';
  cell.appendChild(editor);
  editor.focus();
  if (editor.select) editor.select();
  editor.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); save(); }
    if (event.key === 'Escape') { event.preventDefault(); cancel(); }
  });
  editor.addEventListener('change', save);
  editor.addEventListener('blur', save);
}

export async function showInventoryPendingPopup(pending, skippedChecked = 0) {
  const results = Array.isArray(pending?.results) ? pending.results : [];
  const applicable = results.filter(item => item.canApply);
  const review = results.filter(item => !item.canApply);
  const noMove = review.filter(item => item.decision === 'brak_ruchu');
  const lines = [];
  lines.push(`Rozpoznano wpisów: ${results.length}`);
  lines.push(`Pewne ruchy do automatycznego zastosowania: ${applicable.length}`);
  lines.push(`Do ręcznego sprawdzenia: ${review.length}`);
  if (noMove.length) lines.push(`W tym sugestie „bez ruchu” do potwierdzenia ręcznie: ${noMove.length}`);
  lines.push(`Pominięte jako już sprawdzone: ${skippedChecked}`);
  if (applicable.length) {
    lines.push('');
    lines.push('Ruchy, które zostaną zastosowane automatycznie:');
    for (const item of applicable.slice(0, 12)) {
      const sign = item.movementType === 'out' ? '-' : '+';
      lines.push(`${sign}${item.quantity} ${item.unit} · ${item.product} · ${formatInventoryConfidence(item.confidence)}`);
    }
    if (applicable.length > 12) lines.push(`...i jeszcze ${applicable.length - 12} pozycji.`);
  }
  lines.push('');
  lines.push('OK = zastosuj tylko pewne ruchy.');
  lines.push('Anuluj = nic nie stosuj, wszystko zostaw do ręcznej kontroli.');
  return (await confirmDialog(lines.join('\n')));
}

export function setupAiAndInventory() {
  renderAiSettings();
  renderInventory();
  updateInventoryPeriodInputs(true);
  if (el.inventoryPeriodSelect) el.inventoryPeriodSelect.addEventListener('change', () => updateInventoryPeriodInputs(true));
  if (el.inventoryFromDate) el.inventoryFromDate.addEventListener('change', () => updateInventoryPeriodInputs(false));
  if (el.inventoryToDate) el.inventoryToDate.addEventListener('change', () => updateInventoryPeriodInputs(false));
  if (el.inventorySearchInput) el.inventorySearchInput.addEventListener('input', () => renderInventory());
  if (el.aiProviderSelect) el.aiProviderSelect.addEventListener('change', () => {
    const settings = getAiSettings();
    setJsonLocalStorage(AI_SETTINGS_KEY, {
      ...settings,
      provider: el.aiProviderSelect.value,
      model: (AI_MODEL_OPTIONS[el.aiProviderSelect.value] || [])[0] || '',
      customModel: '',
      updatedAt: new Date().toISOString()
    });
    renderAiSettings();
    scheduleDropboxAutoSync();
  });
  if (el.aiSaveSettingsButton) el.aiSaveSettingsButton.addEventListener('click', event => {
    event.preventDefault();
    saveAiSettingsFromForm();
  });
  if (el.aiTestKeyButton) el.aiTestKeyButton.addEventListener('click', event => {
    event.preventDefault();
    testAiKey().catch(error => {
      if (el.aiSettingsStatus) el.aiSettingsStatus.textContent = error.message;
      showMessage(error.message, 'error');
    });
  });
  if (el.aiClearKeyButton) el.aiClearKeyButton.addEventListener('click', event => {
    event.preventDefault();
    const settings = getAiSettings();
    setJsonLocalStorage(AI_SETTINGS_KEY, { ...settings, apiKey: '' });
    setSessionAiKey('');
    renderAiSettings();
    showMessage('Usunięto zapisany klucz API.');
  });
  if (el.inventoryRecognizeButton) el.inventoryRecognizeButton.addEventListener('click', event => {
    event.preventDefault();
    runInventoryRecognition().catch(error => showMessage(error.message || 'Nie udało się rozpoznać magazynu.', 'error'));
  });
  if (el.inventoryPendingButton) el.inventoryPendingButton.addEventListener('click', event => {
    event.preventDefault();
    renderInventory();
    document.querySelector('#inventoryPendingPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const count = getInventoryPending().results.length;
    setInventoryStatus(count ? `Do ręcznego sprawdzenia: ${count} pozycji.` : 'Brak pozycji do ręcznego sprawdzenia.', 'ready');
  });
  if (el.inventoryAddManualButton) el.inventoryAddManualButton.addEventListener('click', event => {
    event.preventDefault();
    addManualInventoryItem().catch(error => reportError('magazyn: dodawanie', error, { userMessage: error.message }));
  });
  if (el.inventoryRebuildButton) el.inventoryRebuildButton.addEventListener('click', event => {
    event.preventDefault();
    rebuildInventoryItemsFromMovements(true);
    renderInventory();
  });
  if (el.inventoryItemsBody) el.inventoryItemsBody.addEventListener('click', event => {
    const button = event.target.closest('[data-inventory-action]');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const index = Number(button.dataset.index);
    if (button.dataset.inventoryAction === 'delete') deleteInventoryItem(index);
  });
  if (el.inventoryItemsBody) {
    let inventoryHoldTimer = null;
    let inventoryHoldStartX = 0;
    let inventoryHoldStartY = 0;
    let inventoryHoldCell = null;

    const clearInventoryHold = () => {
      if (inventoryHoldTimer) window.clearTimeout(inventoryHoldTimer);
      inventoryHoldTimer = null;
      inventoryHoldCell = null;
    };

    el.inventoryItemsBody.addEventListener('pointerdown', event => {
      if (event.target.closest('button, input, select, textarea')) return;
      const cell = event.target.closest('[data-inventory-cell]');
      if (!cell) return;
      clearInventoryHold();
      inventoryHoldStartX = event.clientX || 0;
      inventoryHoldStartY = event.clientY || 0;
      inventoryHoldCell = cell;
      inventoryHoldTimer = window.setTimeout(() => {
        if (!inventoryHoldCell) return;
        startInventoryCellEdit(inventoryHoldCell);
        clearInventoryHold();
      }, 650);
    }, { passive: true });

    el.inventoryItemsBody.addEventListener('pointermove', event => {
      if (!inventoryHoldTimer) return;
      const dx = Math.abs((event.clientX || 0) - inventoryHoldStartX);
      const dy = Math.abs((event.clientY || 0) - inventoryHoldStartY);
      if (dx > 10 || dy > 10) clearInventoryHold();
    }, { passive: true });

    ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => {
      el.inventoryItemsBody.addEventListener(type, clearInventoryHold, { passive: true });
    });

    el.inventoryItemsBody.addEventListener('contextmenu', event => {
      const cell = event.target.closest('[data-inventory-cell]');
      if (!cell || event.target.closest('button, input, select, textarea')) return;
      event.preventDefault();
      startInventoryCellEdit(cell);
    });
  }
  if (el.inventoryPendingBody) el.inventoryPendingBody.addEventListener('click', event => {
    const button = event.target.closest('[data-pending-action]');
    if (!button) return;
    event.preventDefault();
    const index = Number(button.dataset.index);
    if (button.dataset.pendingAction === 'apply') applyPendingInventoryItem(index).catch(error => reportError('magazyn: zastosowanie', error, { userMessage: error.message }));
    if (button.dataset.pendingAction === 'nomove') markPendingInventoryNoMove(index);
    if (button.dataset.pendingAction === 'remove') removePendingInventoryItem(index);
  });
}