// 3.0: formularz ręczny (nowy wpis i edycja): podpowiedzi kategorii, sklepu, rodzaju, tagów i grupy
// z najbardziej podobnych wpisów historii (model po znaczeniu, gdy wczytany; inaczej tekst) – do kliknięcia, nic nie zmienia się samo.
import { isKnownCategory } from './categories.js?v=3.0-2312260933';
import { normalizeScope } from './config.js?v=3.0-2312260933';
import { el } from './dom.js?v=3.0-2312260933';
import { resetForm } from './form.js?v=3.0-2312260933';
import { normalizeTags, parseAmount } from './money.js?v=3.0-2312260933';
import { neighborSuggestionsFor } from './neighbors.js?v=3.0-2312260933';
import { state } from './state.js?v=3.0-2312260933';
import { neighborVectors, storeOptionsHtml, suggestForDraft } from './semantic.js?v=3.0-2312260933';
import { hasRuleGroup, resolveReportGroup } from './tag-rules.js?v=3.0-2312260933';
import { escapeHtml } from './ui-common.js?v=3.0-2312260933';
import { todayISO } from './years.js?v=3.0-2312260933';

const byId = id => document.getElementById(id);
let timer = 0;
let generation = 0;
let current = {};

export function openNewEntryForm() {
  resetForm();
  state.editingId = null;
  el.formTitle.textContent = 'Dodaj wpis ręcznie';
  el.saveButton.textContent = 'Zapisz wpis';
  const hint = byId('entryFormHint');
  if (hint) hint.textContent = 'Nowy wpis. Podpowiedzi z podobnych wpisów pojawią się pod formularzem – kliknij, aby użyć.';
  el.entryDate.value = todayISO();
  el.paymentMethod.value = 'gotówka';
  const store = byId('entryStore');
  if (store) store.value = '';
  clearFormSuggestions();
  if (typeof el.entryEditDialog?.showModal === 'function') el.entryEditDialog.showModal();
  else el.entryEditDialog?.setAttribute('open', '');
  el.description?.focus();
}

export function clearFormSuggestions() {
  ++generation;
  current = {};
  const box = byId('entryFormSuggestions');
  if (box) { box.innerHTML = ''; box.hidden = true; }
  const list = byId('entryStoreOptions');
  if (list) list.innerHTML = storeOptionsHtml();
}

function formDraft() {
  return {
    id: state.editingId ?? undefined,
    syncId: state.editingId ? state.allEntries.find(entry => entry.id === state.editingId)?.syncId : undefined,
    description: el.description.value.trim(),
    originalText: el.originalText.value.trim(),
    entryType: el.entryType.value,
    scope: el.entryScope.value,
    category: el.category.value,
    amount: parseAmount(el.amount.value),
    tags: normalizeTags(el.tags.value),
    store: byId('entryStore')?.value.trim() || ''
  };
}

const chip = (kind, label, value, note) => '<button type="button" class="form-suggest-chip" data-form-suggest="' + kind + '" data-value="' + escapeHtml(Array.isArray(value) ? value.join(', ') : value) + '">'
  + label + ': <b>' + escapeHtml(Array.isArray(value) ? value.join(', ') : value) + '</b>' + (note ? ' <small>' + escapeHtml(note) + '</small>' : '') + '</button>';

function render(suggestions) {
  const box = byId('entryFormSuggestions');
  if (!box) return;
  current = suggestions;
  const parts = [];
  if (suggestions.category) parts.push(chip('category', 'Kategoria', suggestions.category.value, 'np. „' + suggestions.category.example + '”'));
  if (suggestions.store) parts.push(chip('store', 'Sklep', suggestions.store.name, suggestions.store.source === 'model' ? 'model' : 'podobna nazwa'));
  if (suggestions.scope) parts.push(chip('scope', 'Rodzaj', suggestions.scope.value));
  if (suggestions.reportGroup) parts.push(chip('reportGroup', 'Grupa', suggestions.reportGroup.value));
  if (suggestions.tags) parts.push(chip('tags', 'Tagi', suggestions.tags.value));
  box.hidden = !parts.length;
  box.innerHTML = parts.length ? '<span class="form-suggest-title">Podpowiedzi z podobnych wpisów (kliknij, aby użyć):</span>' + parts.join('') : '';
}

async function compute() {
  const run = ++generation;
  const draft = formDraft();
  if (!draft.description || draft.description.length < 3) { render({}); return; }
  const history = state.allEntries || [];
  const textOnly = neighborSuggestionsFor([draft], history, { groupOf: resolveReportGroup, hasRuleGroup })[0]?.suggestion || {};
  const storeDraft = { ...draft };
  if (!draft.store) suggestForDraft(storeDraft);
  const merged = { ...textOnly, ...(storeDraft.storeSuggestion ? { store: storeDraft.storeSuggestion } : {}) };
  if (merged.category && !isKnownCategory(merged.category.value)) delete merged.category;
  render(merged);
  const vectors = await neighborVectors([draft], history);
  if (!vectors || run !== generation) return;
  const byModel = neighborSuggestionsFor([draft], history, { vectors, groupOf: resolveReportGroup, hasRuleGroup })[0]?.suggestion || {};
  render({ ...merged, ...byModel });
}

// Wywoływane przy wpisywaniu w formularzu (z opóźnieniem, żeby nie liczyć przy każdym znaku).
export function scheduleFormSuggestions() {
  clearTimeout(timer);
  timer = setTimeout(() => { compute().catch(error => console.debug('[form-assist]', error?.message || error)); }, 350);
}

export function handleFormSuggestionClick(event) {
  const button = event.target.closest('[data-form-suggest]');
  if (!button) return;
  const kind = button.dataset.formSuggest;
  const value = button.dataset.value || '';
  if (kind === 'category' && isKnownCategory(value)) el.category.value = value;
  if (kind === 'store' && byId('entryStore')) byId('entryStore').value = value;
  if (kind === 'scope') el.entryScope.value = normalizeScope(value);
  if (kind === 'tags') el.tags.value = normalizeTags([el.tags.value, value].filter(Boolean).join(',')).join(', ');
  if (kind === 'reportGroup') el.entryEditDialog.dataset.reportGroup = value;
  delete current[kind];
  button.remove();
}

export function chosenReportGroup() {
  return el.entryEditDialog?.dataset.reportGroup || '';
}
