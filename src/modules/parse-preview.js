import { applyBilansAiAnalysis, callBilansAi, renderModelSuggestionHtml, requestModelSuggestions, scrollToParseResult } from './ai-parse.js?v=3.0-2312260913';
import { getAiSettings, isExternalAiEnabled } from './ai-settings.js?v=3.0-2312260913';
import { estimateBilansAiConfidence, getAllCategories, normalizeStandardBilansCategory } from './categories.js?v=3.0-2312260913';
import { SCOPES, normalizeScope } from './config.js?v=3.0-2312260913';
import { addManyEntries, deleteManyEntries, ensureDatabaseReady } from './db.js?v=3.0-2312260913';
import { el } from './dom.js?v=3.0-2312260913';
import { getDeviceId, makeSyncId, stripLocalId } from './entry-meta.js?v=3.0-2312260913';
import { isValidDateISO } from './entry-move.js?v=3.0-2312260913';
import { reloadEntries } from './form.js?v=3.0-2312260913';
import { learnFromParsedEntries } from './learning.js?v=3.0-2312260913';
import { formatMoney, normalizeTags } from './money.js?v=3.0-2312260913';
import { parseLooseAmount, parseNaturalText } from './parser.js?v=3.0-2312260913';
import { summarize } from './reports.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { confirmDuplicatesBeforeSave, hasInventory, inventoryOptions, learnFromSavedDrafts, refineDraftSuggestions, storeOptionsHtml, suggestForDraft } from './semantic.js?v=3.0-2312260913';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2312260913';
import { resolveReportGroup } from './tag-rules.js?v=3.0-2312260913';
import { escapeHtml, formatInventoryConfidence, isNetworkAvailable, reportError, showMessage, showUndoToast } from './ui-common.js?v=3.0-2312260913';
import { renderVoicePreview, setVoiceButtonsState } from './voice.js?v=3.0-2312260913';
import { getWeekday } from './years.js?v=3.0-2312260913';

function optionsHtml(values, selectedValue) {
  const selected = String(selectedValue ?? '');
  const list = selected && !values.includes(selected) ? [selected, ...values] : values;
  return list.map(value => {
    const isSelected = value === selected ? ' selected' : '';
    return `<option value="${escapeHtml(value)}"${isSelected}>${escapeHtml(value)}</option>`;
  }).join('');
}

// Kafelki podsumowania aktualizują się bez przebudowy formularza i utraty fokusu.
function renderParseSummaryHtml() {
  const total = summarize(state.parsedDrafts);
  const amountClass = total.balance >= 0 ? 'amount-income' : 'amount-expense';
  return `<span class="parse-summary-count" aria-label="Liczba rozpoznanych pozycji">Rozpoznane pozycje: <b>${state.parsedDrafts.length}</b></span>
    <span class="parse-summary-balance">Bilans: <b class="${amountClass}">${formatMoney(total.balance)}</b></span>`;
}

function updateParseSummary() {
  const summary = document.querySelector('#parseSummaryText');
  if (summary) summary.innerHTML = renderParseSummaryHtml();
}

function parseDisplayDate(value) {
  return isValidDateISO(value) ? value.split('-').reverse().join('.') : String(value || '');
}

function parseUiIcon(name) {
  const icons = {
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',
    wallet: '<rect x="3" y="6" width="18" height="15" rx="2"/><path d="M3 10h18M16 15h5M5 6V4h13"/>',
    list: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    home: '<path d="m3 10 9-7 9 7v11h-7v-7h-4v7H3V10Z"/>',
    edit: '<path d="M12 20h9M16 4l4 4L9 19l-5 1 1-5L16 4Z"/>',
    file: '<path d="M7 3h8l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M15 3v6h5M9 13h8M9 17h8"/>',
    tag: '<path d="M12 3H4a1 1 0 0 0-1 1v8l9 9 9-9-9-9Z"/><circle cx="7.5" cy="7.5" r="1"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    pill: '<rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="m8.5 8.5 7 7"/>',
    fuel: '<path d="M5 21V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v15M3.5 21h13M15 10l3.5 3.5V18a1.8 1.8 0 0 0 3.5 0V9.5L19 6.5"/><path d="M8 8h4v4H8z"/>',
    cart: '<path d="M3 4h2.5l2.2 11h10.6l2-8H7"/><circle cx="9.5" cy="20" r="1.4"/><circle cx="17.5" cy="20" r="1.4"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
    bolt: '<path d="M13 2.5 4.5 13.5H11L9.5 21.5 19 10h-6.5L13 2.5Z"/>',
    trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/>',
    close: '<path d="M5 5l14 14M19 5 5 19"/>'
  };
  return `<svg class="parse-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${icons[name] || icons.file}</svg>`;
}

function parseExpenseIcon(entry) {
  if (entry.entryType === 'przychód') return parseUiIcon('trend');
  const text = `${entry.description || ''} ${entry.category || ''}`.toLocaleLowerCase('pl');
  if (/aptek|lek(?!ki)|farmac|medycz/.test(text)) return parseUiIcon('pill');
  if (/paliw|benzyn|diesel|tankowan/.test(text)) return parseUiIcon('fuel');
  if (/jedzen|żywno|zakup|spożyw|sklep/.test(text)) return parseUiIcon('cart');
  if (/telefon|smartfon/.test(text)) return parseUiIcon('phone');
  if (/prąd|energi|elektrycz/.test(text)) return parseUiIcon('bolt');
  return parseUiIcon('cash');
}

function renderParsedTagChips(tags) {
  const values = Array.isArray(tags) ? tags : normalizeTags(String(tags || ''));
  return values.length
    ? values.map(tag => `<span class="parse-tag-chip">${escapeHtml(tag)}</span>`).join('')
    : '<span class="parse-none">Brak tagów</span>';
}

function refreshMatchSuggestions(card, entry) {
  const node = card?.querySelector('[data-match-suggestions]');
  if (node) node.outerHTML = renderMatchSuggestionsHtml(entry);
}

function refreshParsedCardDisplay(card, entry) {
  if (!card || !entry) return;
  const display = (field, value) => {
    const node = card.querySelector(`[data-parse-display="${field}"]`);
    if (node) node.textContent = value;
  };
  const isIncome = entry.entryType === 'przychód';
  const amount = `${isIncome ? '+' : '-'}${formatMoney(entry.amount || 0)}`;
  const category = entry.category || 'Inne';
  const scope = normalizeScope(entry.scope);
  const heroIcon = card.querySelector('.parse-hero-badge');
  if (heroIcon) heroIcon.innerHTML = parseExpenseIcon(entry);
  display('title', entry.description || 'Bez opisu');
  display('type', `${isIncome ? 'Przychód' : 'Wydatek'} ${scope} · ${paymentLabel(entry)} · ${parseDisplayDate(entry.entryDate)}`);
  display('amount', formatMoney(entry.amount || 0));
  display('heroAmount', amount);
  display('entryDate', parseDisplayDate(entry.entryDate));
  display('entryType', isIncome ? 'Przychód' : 'Wydatek');
  display('scope', scope);
  display('category', category);
  display('paymentMethod', paymentLabel(entry));
  display('quantity', String(entry.quantity || 1).replace('.', ','));
  display('description', entry.description || 'Bez opisu');
  display('store', entry.store || (entry.storeSuggestion ? 'Propozycja: ' + entry.storeSuggestion.name : '—'));
  display('inventoryProduct', entry.inventoryProduct || (entry.inventorySuggestion ? 'Propozycja: ' + entry.inventorySuggestion.name : '—'));
  display('originalText', entry.originalText || 'Brak tekstu źródłowego');
  const amountNode = card.querySelector('[data-parse-display="heroAmount"]');
  if (amountNode) {
    amountNode.classList.toggle('amount-income', isIncome);
    amountNode.classList.toggle('amount-expense', !isIncome);
  }
  const tagNode = card.querySelector('[data-parse-chips]');
  if (tagNode) tagNode.innerHTML = renderParsedTagChips(entry.tags);
  const meta = card.querySelector('[data-parse-metadata]');
  if (meta) {
    const parts = [entry.weekday || '', `grupa: ${resolveReportGroup(entry)}`];
    if (entry.quantity > 1) parts.push(`ilość ${entry.quantity} · cena ${formatMoney(entry.unitAmount)}`);
    if (entry.learningAppliedRuleId) parts.push(`nauczona reguła: ${entry.learningSuggestionNote || ''} (${entry.learningConfidence || ''}%)`);
    parts.push(recognitionText(entry));
    meta.textContent = parts.filter(Boolean).join(' · ');
  }
}

export function updateParsedDraftFromElement(target) {
  if (state.parseSaveInProgress) return;
  const card = target.closest('[data-parse-index]');
  if (!card) return;

  const index = Number(card.dataset.parseIndex);
  const entry = state.parsedDrafts[index];
  if (!entry) return;

  const field = target.dataset.field;
  if (!field) return;
  // 3.0: sklep, pozycja magazynu i tagi nie wpływają na podpowiedzi modelu – ich zmiana nie przerywa analizy.
  if (!['store', 'inventoryProduct', 'tags'].includes(field)) {
    invalidatePendingRecognition();
    delete entry.modelSuggestion;
    card.querySelector('.model-suggestion')?.remove();
  }
  const value = target.value;

  if (field === 'entryDate') {
    entry.entryDate = value;
    entry.weekday = isValidDateISO(value) ? getWeekday(value) : entry.weekday;
  } else if (field === 'entryType') {
    entry.entryType = value === 'przychód' ? 'przychód' : 'wydatek';
  } else if (field === 'scope') {
    entry.scope = normalizeScope(value);
  } else if (field === 'category') {
    entry.category = value || 'Inne';
  } else if (field === 'amount') {
    const amount = parseLooseAmount(value);
    if (amount) {
      entry.amount = amount;
      if (!entry.unitAmount || entry.quantity <= 1) entry.unitAmount = amount;
    }
  } else if (field === 'quantity') {
    const quantity = parseLooseAmount(value) || 1;
    entry.quantity = quantity;
  } else if (field === 'paymentMethod') {
    entry.paymentMethod = value || 'gotówka';
    delete entry.paymentDefaulted;
    card.querySelector('.payment-choice')?.remove();
  } else if (field === 'description') {
    entry.description = value.trim();
    if (suggestForDraft(entry)) refreshMatchSuggestions(card, entry);
  } else if (field === 'store') {
    entry.store = value.trim().slice(0, 80);
    if (!entry.store) suggestForDraft(entry); else delete entry.storeSuggestion;
    refreshMatchSuggestions(card, entry);
  } else if (field === 'inventoryProduct') {
    entry.inventoryProduct = value;
    if (!entry.inventoryProduct) suggestForDraft(entry); else delete entry.inventorySuggestion;
    refreshMatchSuggestions(card, entry);
  } else if (field === 'tags') {
    entry.tags = normalizeTags(value);
  } else if (field === 'originalText') {
    entry.originalText = value;
  }

  entry.updatedAt = new Date().toISOString();
  refreshParsedCardDisplay(card, entry);
  updateParseSummary();
}

function collectParsedDraftsFromPreview(selectedIndex = null) {
  const cards = Array.from(el.parsePreview.querySelectorAll('[data-parse-index]'));
  if (!cards.length) return;

  state.parsedDrafts = cards.map((card, index) => {
    const current = state.parsedDrafts[index] || {};
    // Zatwierdzenie jednej pozycji nie wymaga poprawiania pozostałych.
    if (selectedIndex !== null && index !== selectedIndex) return current;
    const read = field => card.querySelector(`[data-field="${field}"]`)?.value ?? '';
    const entryDate = read('entryDate');
    const amount = parseLooseAmount(read('amount'));
    const quantity = parseLooseAmount(read('quantity')) || 1;
    const description = read('description').trim();

    if (!isValidDateISO(entryDate)) throw new Error(`Pozycja ${index + 1}: popraw datę.`);
    if (!amount) throw new Error(`Pozycja ${index + 1}: popraw kwotę.`);
    if (!description) throw new Error(`Pozycja ${index + 1}: wpisz opis.`);

    return {
      ...current,
      entryDate,
      weekday: getWeekday(entryDate),
      entryType: read('entryType') === 'przychód' ? 'przychód' : 'wydatek',
      scope: normalizeScope(read('scope')),
      category: normalizeStandardBilansCategory(read('category') || current.category || 'Inne', `${description} ${read('originalText')}`, read('category') || 'Inne'),
      amount,
      unitAmount: current.unitAmount || amount,
      quantity,
      paymentMethod: read('paymentMethod') || 'gotówka',
      description,
      originalText: read('originalText'),
      tags: normalizeTags(read('tags')),
      store: read('store').trim().slice(0, 80),
      inventoryProduct: card.querySelector('[data-field="inventoryProduct"]') ? read('inventoryProduct') : (current.inventoryProduct || ''),
      aiConfidence: current.aiConfidence || estimateBilansAiConfidence(current, `${description} ${read('originalText')}`),
      aiNotes: current.aiNotes || '',
      updatedAt: new Date().toISOString()
    };
  });
}

// Pływający pasek zatwierdzania: widoczny nad dolnym menu, gdy są pozycje do zatwierdzenia.
export function parsedBatchSummary(drafts = state.parsedDrafts) {
  const total = summarize(drafts);
  const parts = [];
  if (total.expense) parts.push('wydatki ' + formatMoney(total.expense));
  if (total.income) parts.push('przychody ' + formatMoney(total.income));
  return { count: drafts.length, total, text: drafts.length + ' poz. · ' + (parts.join(' · ') || formatMoney(0)) };
}

function setParsedSaveButtonsState(enabled) {
  const count = state.parsedDrafts.length;
  const canSave = enabled && count > 0 && !state.parseSaveInProgress;
  const show = enabled && count > 0;
  if (el.addParsedBottomButton) {
    el.addParsedBottomButton.disabled = !canSave;
    el.addParsedBottomButton.textContent = count > 1 ? 'Zatwierdź wszystkie (' + count + ')' : 'Zatwierdź pozycję';
  }
  if (el.parseFloatingSummary) el.parseFloatingSummary.textContent = show ? parsedBatchSummary().text : '';
  if (el.parseBottomActions) el.parseBottomActions.classList.toggle('hidden', !show);
  document.body?.classList.toggle('has-floating-bar', show);
}

function setParsedSaveInProgress(inProgress) {
  state.parseSaveInProgress = inProgress;
  // Blokujemy CAŁY podgląd, nie tylko przycisk klikniętego wpisu.
  // W przeciwnym razie drugi indeks może po zapisie wskazywać inną pozycję.
  if (el.parsePreview) {
    el.parsePreview.setAttribute('aria-busy', String(inProgress));
    for (const control of el.parsePreview.querySelectorAll('button, input, select, textarea')) {
      control.disabled = inProgress;
    }
  }
  if (el.quickText) el.quickText.disabled = inProgress;
  if (el.parseButton) {
    el.parseButton.disabled = inProgress;
    if (!inProgress) el.parseButton.textContent = 'Rozpoznaj';
  }
  setParsedSaveButtonsState(state.parsedDrafts.length > 0);
  setVoiceButtonsState(state.voiceIsRecording);
}

export function invalidatePendingRecognition() {
  ++state.parseRequestId;
  globalThis.BilansEmbed?.cancel();
  if (!state.parseSaveInProgress && el.parseButton) {
    el.parseButton.disabled = false;
    el.parseButton.textContent = 'Rozpoznaj';
  }
}

const PAYMENT_OPTIONS = ['nieokreślona', 'gotówka', 'karta', 'bank', 'blik', 'inne'];
const RECOGNITION_LABELS = { parser: 'parser lokalny', ai: 'zewnętrzne AI', model: 'podpowiedź modelu znaczeniowego', nauka: 'nauczona reguła' };

// Kafelek edytowany w miejscu: przycisk pokazuje wartość, a po kliknięciu rozwija
// w sobie pole wyboru (lista, data, liczba lub tekst). Zmiana od razu odświeża podgląd.
function inlineTileHtml(index, field, label, icon, displayHtml, controlHtml, extraClass = '') {
  const id = 'pf-' + index + '-' + field;
  return '<div class="parse-info-tile parse-inline-tile ' + extraClass + '" data-tile="' + field + '">'
    + '<button class="parse-tile-toggle" type="button" data-parse-open="' + field + '" aria-expanded="false" aria-controls="' + id + '-editor">'
    + '<span class="parse-info-icon">' + parseUiIcon(icon) + '</span>'
    + '<span class="parse-info-copy"><span>' + label + '</span><strong data-parse-display="' + field + '">' + displayHtml + '</strong></span>'
    + '<span class="parse-tile-caret" aria-hidden="true">⌄</span></button>'
    + '<div class="parse-tile-editor" id="' + id + '-editor" hidden>'
    + '<label class="sr-only" for="' + id + '">' + label + ' – pozycja ' + (index + 1) + '</label>'
    + controlHtml.replace('data-field=', 'id="' + id + '" data-field=')
    + '</div></div>';
}

function recognitionText(entry) {
  const method = RECOGNITION_LABELS[entry.recognitionMethod] || RECOGNITION_LABELS.parser;
  const confidence = entry.aiConfidence ? ' · pewność ' + formatInventoryConfidence(entry.aiConfidence) : '';
  return 'Rozpoznanie: ' + method + confidence + (entry.aiNotes ? ' · ' + entry.aiNotes : '');
}

// 3.0: „Gotówka (domyślnie)”, gdy w tekście nie było słowa o płatności.
export function paymentLabel(entry) {
  const method = entry?.paymentMethod || 'gotówka';
  return entry?.paymentDefaulted && method === 'gotówka' ? 'gotówka (domyślnie)' : method;
}

const SOURCE_LABELS = { nauka: 'zapamiętany wybór', tekst: 'podobna nazwa', model: 'model znaczeniowy' };

// Propozycje sklepu i pozycji magazynu: użytkownik przyjmuje albo zmienia (otwiera kafelek).
export function renderMatchSuggestionsHtml(entry) {
  const rows = [];
  if (entry.storeSuggestion && !entry.store) rows.push(['store', 'Sklep', entry.storeSuggestion]);
  if (entry.inventorySuggestion && !entry.inventoryProduct && hasInventory()) rows.push(['inventory', 'Magazyn', entry.inventorySuggestion]);
  return '<div class="match-suggestions" data-match-suggestions>' + rows.map(([kind, label, suggestion]) => '<div class="match-suggestion">'
    + '<span>' + label + ': <b>' + escapeHtml(suggestion.name) + '</b>? <small>(' + SOURCE_LABELS[suggestion.source] + ')</small></span>'
    + '<button type="button" data-parse-action="' + kind + '-accept">Przyjmij</button>'
    + '<button type="button" class="ghost" data-parse-action="' + kind + '-change">Zmień</button></div>').join('') + '</div>';
}

function renderParseCard(entry, index, count) {
  const isIncome = entry.entryType === 'przychód';
  const category = entry.category || 'Inne';
  const scope = normalizeScope(entry.scope);
  const amountText = String(entry.amount).replace('.', ',');
  const quantityText = String(entry.quantity || 1).replace('.', ',');
  const staticTile = (label, value) => '<div class="parse-info-tile parse-static-tile"><span class="parse-info-copy"><span>' + label + '</span><strong>' + escapeHtml(value) + '</strong></span></div>';
  const quantityLabel = entry.quantityKg
    ? quantityText + ' sztuk · ' + (entry.quantityKgApprox ? 'ok. ' : '') + String(entry.quantityKg).replace('.', ',') + ' kg'
    : quantityText + ' sztuk';
  const mainTiles = [
    inlineTileHtml(index, 'category', 'Kategoria', 'home', escapeHtml(category),
      '<select data-field="category">' + optionsHtml(getAllCategories(), category) + '</select>'),
    (entry.quantity > 1 || entry.quantityKg) ? inlineTileHtml(index, 'quantity', 'Ilość', 'list', escapeHtml(quantityLabel),
      '<input data-field="quantity" type="text" inputmode="decimal" autocomplete="off" value="' + escapeHtml(quantityText) + '">') : '',
    entry.quantity > 1 && entry.unitAmount ? staticTile('Cena za sztukę', formatMoney(entry.unitAmount)) : '',
    entry.pricePerKg ? staticTile('Cena za kilo', (entry.quantityKgApprox ? 'ok. ' : '') + formatMoney(entry.pricePerKg)) : ''
  ].join('');
  const detailTiles = [
    !(entry.quantity > 1 || entry.quantityKg) ? inlineTileHtml(index, 'quantity', 'Ilość', 'list', escapeHtml(quantityText),
      '<input data-field="quantity" type="text" inputmode="decimal" autocomplete="off" value="' + escapeHtml(quantityText) + '">') : '',
    inlineTileHtml(index, 'entryType', 'Typ', 'file', isIncome ? 'Przychód' : 'Wydatek',
      '<select data-field="entryType">' + optionsHtml(['wydatek', 'przychód'], entry.entryType) + '</select>'),
    inlineTileHtml(index, 'amount', 'Kwota', 'wallet', escapeHtml(formatMoney(entry.amount || 0)),
      '<input data-field="amount" type="text" inputmode="decimal" autocomplete="off" value="' + escapeHtml(amountText) + '">'),
    inlineTileHtml(index, 'entryDate', 'Data', 'calendar', escapeHtml(parseDisplayDate(entry.entryDate)),
      '<input data-field="entryDate" type="date" value="' + escapeHtml(entry.entryDate) + '">'),
    inlineTileHtml(index, 'paymentMethod', 'Płatność', 'wallet', escapeHtml(paymentLabel(entry)),
      '<select data-field="paymentMethod">' + optionsHtml(PAYMENT_OPTIONS, entry.paymentMethod || 'gotówka') + '</select>'),
    inlineTileHtml(index, 'scope', 'Rodzaj', 'list', escapeHtml(scope),
      '<select data-field="scope">' + optionsHtml(SCOPES, scope) + '</select>'),
    inlineTileHtml(index, 'store', 'Sklep', 'home', escapeHtml(entry.store || (entry.storeSuggestion ? 'Propozycja: ' + entry.storeSuggestion.name : '—')),
      '<input data-field="store" type="text" list="storeOptions" autocomplete="off" placeholder="np. Biedronka" value="' + escapeHtml(entry.store || '') + '">'),
    hasInventory() ? inlineTileHtml(index, 'inventoryProduct', 'Magazyn', 'list', escapeHtml(entry.inventoryProduct || (entry.inventorySuggestion ? 'Propozycja: ' + entry.inventorySuggestion.name : '—')),
      '<select data-field="inventoryProduct">' + '<option value="">— bez pozycji magazynu —</option>' + optionsHtml(inventoryOptions(), entry.inventoryProduct || '') + '</select>') : '',
    inlineTileHtml(index, 'description', 'Opis', 'edit', escapeHtml(entry.description || 'Bez opisu'),
      '<input data-field="description" type="text" autocomplete="off" value="' + escapeHtml(entry.description) + '">', 'wide')
  ].join('');
  const paymentChoice = entry.paymentDefaulted && entry.paymentMethod === 'gotówka'
    ? '<div class="payment-choice payment-choice-default"><span>Nie podano płatności – przyjęto <b>gotówkę</b>. Inna?</span>'
      + [['karta', 'Karta'], ['blik', 'BLIK'], ['bank', 'Przelew']].map(([value, label]) => '<button type="button" data-payment-choice="' + value + '">' + label + '</button>').join('')
      + '</div>'
    : entry.paymentMethod === 'nieokreślona'
      ? '<div class="payment-choice"><span>Płatność nieokreślona. Wybierz:</span>'
        + [['gotówka', 'Gotówka'], ['karta', 'Karta'], ['blik', 'BLIK'], ['bank', 'Przelew']].map(([value, label]) => '<button type="button" data-payment-choice="' + value + '">' + label + '</button>').join('')
        + '</div>'
      : '';
  return '<article class="parse-card parse-card-modern" data-parse-index="' + index + '" aria-label="Pozycja ' + (index + 1) + ' z ' + count + '">'
    + '<div class="parse-item-counter">Pozycja ' + (index + 1) + ' z ' + count + ' · do zatwierdzenia</div>'
    + (entry.modelSuggestion ? renderModelSuggestionHtml(entry.modelSuggestion) : '')
    + paymentChoice
    + '<div class="parse-hero">'
    + '<div class="parse-hero-badge" aria-hidden="true">' + parseExpenseIcon(entry) + '</div>'
    + '<div class="parse-hero-copy">'
    + '<strong class="parse-hero-title" data-parse-display="title">' + escapeHtml(entry.description || 'Bez opisu') + '</strong>'
    +  '<span class="parse-hero-subtitle" data-parse-display="type">' + (isIncome ? 'Przychód' : 'Wydatek') + ' ' + escapeHtml(scope) + ' · ' + escapeHtml(paymentLabel(entry)) + ' · ' + escapeHtml(parseDisplayDate(entry.entryDate)) + '</span>'
    + '</div>'
    + '<strong class="parse-hero-amount ' + (isIncome ? 'amount-income' : 'amount-expense') + '" data-parse-display="heroAmount">' + (isIncome ? '+' : '-') + formatMoney(entry.amount) + '</strong>'
    + '</div>'
    + renderMatchSuggestionsHtml(entry)
    + '<div class="parse-info-grid" aria-label="Najważniejsze dane pozycji">' + mainTiles + '</div>'
    + '<details class="parse-details parse-more-details"><summary><span>Więcej szczegółów</span> <span class="parse-details-arrow" aria-hidden="true">⌄</span></summary>'
    + '<div class="parse-info-grid" aria-label="Szczegóły pozycji – edycja w miejscu">' + detailTiles + '</div></details>'
    + '<div class="parse-extra-row parse-tags-row"><span>Tagi</span><div class="parse-tag-chips" data-parse-chips>' + renderParsedTagChips(entry.tags) + '</div></div>'
    + '<details class="parse-details parse-rare-details">'
    + '<summary>' + parseUiIcon('tag') + ' <span>Tagi i tekst źródłowy</span> <span class="parse-details-arrow" aria-hidden="true">⌄</span></summary>'
    + '<div class="parse-edit-grid">'
    + '<label class="wide">Tagi (oddziel przecinkami)<input data-field="tags" type="text" autocomplete="off" value="' + escapeHtml((entry.tags ?? []).join(', ')) + '"></label>'
    + '<label class="wide">Tekst źródłowy<textarea data-field="originalText" rows="2">' + escapeHtml(entry.originalText || '') + '</textarea></label>'
    + '</div></details>'
    + '<small class="parse-card-metadata" data-parse-metadata></small>'
    + '<div class="parse-card-actions">'
    + '<button class="parse-reject-btn" type="button" data-parse-action="discard">' + parseUiIcon('close') + ' Popraw</button>'
    + '<button class="parse-approve-btn" type="button" data-parse-action="approve">' + parseUiIcon('check') + ' Zatwierdź</button>'
    + '</div></article>';
}

export function renderParsePreview() {
  if (!state.parsedDrafts.length) {
    el.parsePreview.innerHTML = '';
    el.parsePreview.classList.add('hidden');
    setParsedSaveButtonsState(false);
    if (state.parseSaveInProgress) setParsedSaveInProgress(true);
    return;
  }

  el.parsePreview.classList.remove('hidden');
  el.parsePreview.innerHTML = '<div class="parse-summary parse-summary-modern" id="parseSummaryText">' + renderParseSummaryHtml() + '</div>'
    + state.parsedDrafts.map((entry, index) => renderParseCard(entry, index, state.parsedDrafts.length)).join('')
    + '<datalist id="storeOptions">' + storeOptionsHtml() + '</datalist>';
  for (const card of el.parsePreview.querySelectorAll('[data-parse-index]')) {
    refreshParsedCardDisplay(card, state.parsedDrafts[Number(card.dataset.parseIndex)]);
  }
  setParsedSaveButtonsState(true);
  if (state.parseSaveInProgress) setParsedSaveInProgress(true);
}

// Rozwija edytor w kafelku (tylko jeden naraz w karcie). Lista rozwija się od razu,
// gdy przeglądarka obsługuje showPicker(); w innym wypadku pole dostaje fokus.
export function openInlineTile(button) {
  const tile = button.closest('[data-tile]');
  const card = button.closest('[data-parse-index]');
  if (!tile || !card) return;
  const editor = tile.querySelector('.parse-tile-editor');
  const willOpen = editor.hidden;
  for (const other of card.querySelectorAll('[data-tile].editing')) closeInlineTile(other);
  if (!willOpen) return;
  editor.hidden = false;
  tile.classList.add('editing');
  button.setAttribute('aria-expanded', 'true');
  const control = editor.querySelector('[data-field]');
  if (!control) return;
  control.focus({ preventScroll: true });
  if (typeof control.showPicker === 'function' && (control.tagName === 'SELECT' || control.type === 'date')) {
    try { control.showPicker(); } catch (error) { reportError('showPicker', error, { silent: true }); }
  }
  if (control.select && control.type === 'text') control.select();
}

export function closeInlineTile(tile, { focusButton = false } = {}) {
  if (!tile) return;
  const editor = tile.querySelector('.parse-tile-editor');
  const button = tile.querySelector('[data-parse-open]');
  if (editor) editor.hidden = true;
  tile.classList.remove('editing');
  button?.setAttribute('aria-expanded', 'false');
  if (focusButton) button?.focus({ preventScroll: true });
}

export async function handleParseText() {
  if (state.parseSaveInProgress) {
    showMessage('Poczekaj na zakończenie zapisywania wpisu.', 'error');
    return false;
  }
  const requestId = ++state.parseRequestId;
  const originalButtonText = el.parseButton?.textContent || 'Rozpoznaj';
  try {
    state.parsedDrafts = parseNaturalText(el.quickText.value);
    state.parsedDrafts.forEach(entry => suggestForDraft(entry));
    renderParsePreview();
    const settings = getAiSettings();
    if (isExternalAiEnabled(settings) && isNetworkAvailable()) {
      if (el.parseButton) {
        el.parseButton.disabled = true;
        el.parseButton.textContent = 'Analizuję przez AI…';
      }
      try {
        const payload = await callBilansAi(el.quickText.value, state.parsedDrafts);
        if (requestId !== state.parseRequestId) return;
        state.parsedDrafts = applyBilansAiAnalysis(state.parsedDrafts, payload);
        state.parsedDrafts.forEach(entry => suggestForDraft(entry));
        renderParsePreview();
        renderVoicePreview();
        showMessage(`AI rozpoznała pozycji: ${state.parsedDrafts.length}. Sprawdź podgląd i zapisz.`);
      } catch (aiError) {
        if (requestId !== state.parseRequestId) return;
        showMessage(`Użyto parsera lokalnego. AI nie odpowiedziała: ${aiError.message || 'nieznany błąd'}`, 'error');
      }
    } else {
      const suffix = !isNetworkAvailable()
        ? ' Tryb offline — zewnętrzne AI zostało pominięte.'
        : ' Klucz AI możesz dodać w Ustawieniach.';
      showMessage(`Rozpoznano lokalnie pozycji: ${state.parsedDrafts.length}. Sprawdź podgląd i zapisz.${suffix}`);
    }
  } catch (error) {
    state.parsedDrafts = [];
    renderParsePreview();
    showMessage(error.message || 'Nie udało się rozpoznać tekstu.', 'error');
  } finally {
    if (requestId === state.parseRequestId && el.parseButton) {
      el.parseButton.disabled = false;
      el.parseButton.textContent = originalButtonText;
    }
  }
  if (requestId === state.parseRequestId) {
    refineDraftSuggestions(state.parsedDrafts, () => requestId === state.parseRequestId && !state.parseSaveInProgress && !el.parsePreview.querySelector('.editing'), renderParsePreview)
      .catch(error => reportError('parse:refineDraftSuggestions', error, { silent: true }));
  }
  if (requestId === state.parseRequestId) requestModelSuggestions(requestId).catch(() => {
    window.BilansEmbed?.status('Model znaczeniowy jest niedostępny. Możesz zapisać wynik parsera.');
  });
  // Jedno przewinięcie dopiero po wyniku końcowym (także po odpowiedzi AI).
  if (requestId === state.parseRequestId && state.parsedDrafts.length) scrollToParseResult();
}

// Cofnięcie zapisu: usuwa zapisane wpisy jedną transakcją i przywraca je do podglądu.
export async function undoParsedSave(savedIds, drafts) {
  await deleteManyEntries(savedIds);
  state.parsedDrafts = [...drafts.map(draft => ({ ...draft })), ...state.parsedDrafts];
  renderParsePreview();
  renderVoicePreview();
  await reloadEntries();
  scheduleDropboxAutoSync();
  showMessage('Cofnięto zapis. Pozycje wróciły do zatwierdzenia.');
}

export async function handleAddParsedEntries(selectedIndex = null) {
  // Ustawiamy blokadę synchronicznie, zanim nastąpi pierwszy await.
  // Kolejne szybkie kliknięcia nie mogą uruchomić równoległego zapisu.
  if (state.parseSaveInProgress) return false;
  if (!state.parsedDrafts.length) {
    showMessage('Najpierw rozpoznaj tekst.', 'error');
    return false;
  }

  setParsedSaveInProgress(true);
  ++state.parseRequestId; // Odrzuć spóźnioną odpowiedź AI dla starego podglądu.
  try {
    collectParsedDraftsFromPreview(selectedIndex);
    const chosen = selectedIndex === null ? [...state.parsedDrafts] : [state.parsedDrafts[selectedIndex]].filter(Boolean);
    if (!chosen.length) throw new Error('Nie znaleziono wybranej pozycji.');
    await ensureDatabaseReady();
    // 164: ostrzeżenie o możliwych duplikatach (nigdy nie usuwa niczego samo).
    const selected = await confirmDuplicatesBeforeSave(chosen);
    if (!selected) { showMessage('Nie zapisano. Pozycje zostały w podglądzie.'); return false; }
    if (!selected.length) { showMessage('Nie zapisano – wszystkie pozycje wyglądały na już zapisane. Zostały w podglądzie.'); return false; }

    const now = new Date().toISOString();
    let learnedCount = 0;
    const entries = selected.map(entry => {
      const cleanEntry = stripLocalId(entry);
      delete cleanEntry.paymentDefaulted;
      return {
        ...cleanEntry,
        syncId: cleanEntry.syncId || makeSyncId('entry'),
        sourceDeviceId: cleanEntry.sourceDeviceId || getDeviceId(),
        walletRecordedAt: cleanEntry.walletRecordedAt || now,
        createdAt: cleanEntry.createdAt || now,
        updatedAt: now
      };
    });

    const savedIds = await addManyEntries(entries);
    // Learn only after the actual transaction succeeds. Learning failure cannot
    // turn a completed financial save into a retry (and a duplicate transaction).
    try { learnedCount = await learnFromParsedEntries(selected); }
    catch (error) { console.error('Zapisano wpisy, ale nie zaktualizowano nauki:', error); }
    try { learnFromSavedDrafts(selected); }
    catch (error) { console.error('Zapisano wpisy, ale nie zapamiętano sklepów:', error); }
    // Usuwamy podgląd dopiero po zakończeniu transakcji w bazie (pominięte duplikaty zostają).
    state.parsedDrafts = state.parsedDrafts.filter(entry => !selected.includes(entry));
    if (!state.parsedDrafts.length) el.quickText.value = '';
    renderParsePreview();
    renderVoicePreview();
    // Nie sygnalizuj awarii zapisu, gdy zapis już się powiódł, a błąd
    // dotyczy wyłącznie odświeżenia historii.
    try {
      await reloadEntries();
    } catch (refreshError) {
      console.error('Zapisano, ale nie udało się odświeżyć historii:', refreshError);
      showMessage('Wpis zapisano, lecz nie udało się odświeżyć historii. Odśwież widok.', 'error');
      scheduleDropboxAutoSync();
      return true;
    }
    if (!state.parsedDrafts.length) el.quickText.focus({ preventScroll: true });
    const summaryText = parsedBatchSummary(entries).text;
    showUndoToast(`Zapisano: ${summaryText}${learnedCount ? ` · nauka: ${learnedCount}` : ''}.`, () => undoParsedSave(savedIds, selected));
    scheduleDropboxAutoSync();
    return true;
  } finally {
    // Także nieudana walidacja albo błąd bazy musi odblokować formularz.
    setParsedSaveInProgress(false);
  }
}