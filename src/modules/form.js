import { getEntriesForYears } from './db.js?v=3.0-2212261725';
import { el } from './dom.js?v=3.0-2212261725';
import { getDeviceId, makeSyncId } from './entry-meta.js?v=3.0-2212261725';
import { applyFilters } from './history.js?v=3.0-2212261725';
import { normalizeTags, parseAmount } from './money.js?v=3.0-2212261725';
import { scheduleBackgroundIndexing } from './semantic.js?v=3.0-2212261725';
import { state } from './state.js?v=3.0-2212261725';
import { enrichEntryWithTagRules } from './tag-rules.js?v=3.0-2212261725';
import { escapeHtml } from './ui-common.js?v=3.0-2212261725';
import { refreshWalletYearSummariesFromDatabase } from './wallet.js?v=3.0-2212261725';
import { getRequiredLoadedYears, getWeekday, todayISO } from './years.js?v=3.0-2212261725';

export function fillSelect(select, values, includeEmpty = false) {
  const empty = includeEmpty ? '<option value="">Wszystko</option>' : '';
  select.innerHTML = empty + values.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('');
}

export function resetForm() {
  state.editingId = null;
  el.formTitle.textContent = 'Edytuj wpis';
  el.saveButton.textContent = 'Zapisz zmiany';
  el.entryForm.reset();
  el.entryDate.value = todayISO();
  el.entryType.value = 'wydatek';
  el.entryScope.value = 'domowe';
  el.category.value = 'Inne';
  el.paymentMethod.value = 'gotówka';
  const store = document.getElementById('entryStore');
  if (store) store.value = '';
  if (el.entryEditDialog?.dataset) delete el.entryEditDialog.dataset.reportGroup;
  if (el.entryEditDialog?.open) el.entryEditDialog.close();
}

export async function reloadEntries() {
  state.allEntries = await getEntriesForYears(getRequiredLoadedYears());
  state.allEntries.sort((a, b) => {
    if (a.entryDate !== b.entryDate) return b.entryDate.localeCompare(a.entryDate);
    return String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''));
  });
  await refreshWalletYearSummariesFromDatabase();
  applyFilters({ deferHeavy: true });
  // 164: wektory nowych opisów w tle (tylko gdy model jest już dostępny – nie wczytuje go sam).
  scheduleBackgroundIndexing().catch(error => console.debug('[form:reloadEntries] indeksowanie', error?.message || error));
}

export function makeEntryFromForm() {
  const now = new Date().toISOString();
  const entryDate = el.entryDate.value || todayISO();
  const existing = state.editingId ? state.allEntries.find(entry => entry.id === state.editingId) : null;
  // 3.0: sklep i grupa wybrana z podpowiedzi w formularzu.
  const storeInput = document.getElementById('entryStore');
  const store = storeInput ? storeInput.value.trim().slice(0, 80) : (existing?.store || '');
  const chosenGroup = el.entryEditDialog?.dataset?.reportGroup || '';

  return enrichEntryWithTagRules({
    ...(existing ?? {}),
    id: state.editingId ?? existing?.id,
    entryDate,
    weekday: getWeekday(entryDate),
    entryType: el.entryType.value,
    scope: el.entryScope.value || 'domowe',
    category: el.category.value,
    amount: parseAmount(el.amount.value),
    paymentMethod: el.paymentMethod.value,
    description: el.description.value.trim(),
    originalText: el.originalText.value.trim(),
    tags: normalizeTags(el.tags.value),
    store,
    ...(chosenGroup ? { reportGroup: chosenGroup, reportGroupManual: true } : {}),
    syncId: existing?.syncId || makeSyncId('entry'),
    sourceDeviceId: existing?.sourceDeviceId || getDeviceId(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  });
}