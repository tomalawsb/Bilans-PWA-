import { ensureDataYearAvailable, renderCalendar, renderYearCalendar } from './calendar.js?v=3.0-2312260913';
import { ENTRY_SYNC_BACKFILL_KEY, KNOWN_DATA_YEARS_KEY, formatScope, normalizeScope } from './config.js?v=3.0-2312260913';
import { deleteEntry, getAvailableEntryYears, getEntryById, saveEntry } from './db.js?v=3.0-2312260913';
import { el } from './dom.js?v=3.0-2312260913';
import { getStorageMode, hasDropboxConnection, syncDropboxYearFile } from './dropbox.js?v=3.0-2312260913';
import { rememberDeletedEntry } from './entry-meta.js?v=3.0-2312260913';
import { promptMoveEntry } from './entry-move.js?v=3.0-2312260913';
import { makeEntryFromForm, reloadEntries, resetForm } from './form.js?v=3.0-2312260913';
import { learnFromParsedEntries } from './learning.js?v=3.0-2312260913';
import { formatMoney } from './money.js?v=3.0-2312260913';
import { renderMainReport, renderSummary } from './reports.js?v=3.0-2312260913';
import { renderReportsTab } from './report-view.js?v=3.0-2312260913';
import { clearFormSuggestions } from './entry-form-assist.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { clearSemanticSearch, confirmDuplicatesBeforeSave, scoreBadgeHtml, semanticFilter, semanticSearchEnabled } from './semantic.js?v=3.0-2312260913';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2312260913';
import { resolveReportGroup } from './tag-rules.js?v=3.0-2312260913';
import { confirmDialog, escapeHtml, isNetworkAvailable, reportError, showMessage } from './ui-common.js?v=3.0-2312260913';
import { renderWalletReport } from './wallet.js?v=3.0-2312260913';
import { getCachedDataYears, getKnownDataYears, getSelectedHistoryYears, markDataYearsCached, normalizeDataYear, registerKnownDataYears, saveSelectedHistoryYears, todayISO } from './years.js?v=3.0-2312260913';

function getCurrentFilters() {
  return {
    query: el.searchQuery.value.trim().toLowerCase(),
    from: el.filterFrom.value,
    to: el.filterTo.value,
    type: el.filterType.value,
    scope: el.filterScope.value,
    category: el.filterCategory.value,
    payment: el.filterPayment.value,
    years: getSelectedHistoryYears()
  };
}

function entryMatchesFilters(entry, filters) {
  if (filters.years?.size && !filters.years.has(String(entry.entryDate || '').slice(0, 4))) return false;
  if (filters.from && entry.entryDate < filters.from) return false;
  if (filters.to && entry.entryDate > filters.to) return false;
  if (filters.type && entry.entryType !== filters.type) return false;
  if (filters.scope && normalizeScope(entry.scope) !== filters.scope) return false;
  if (filters.category && entry.category !== filters.category) return false;
  if (filters.payment && entry.paymentMethod !== filters.payment) return false;

  if (filters.query) {
    const searchable = [
      entry.entryDate,
      entry.weekday,
      entry.entryType,
      formatScope(entry.scope),
      entry.category,
      entry.description,
      entry.originalText,
      entry.paymentMethod,
      ...(entry.tags ?? [])
    ].join(' ').toLowerCase();

    if (!searchable.includes(filters.query)) return false;
  }

  return true;
}

export function renderHistoryYearFilters() {
  if (!el.historyYearFilters) return;
  const selected = getSelectedHistoryYears();
  const years = Array.from(new Set([
    ...state.availableDataYears,
    ...getKnownDataYears(),
    ...selected,
    todayISO().slice(0, 4)
  ])).filter(normalizeDataYear).sort((a, b) => b.localeCompare(a));

  el.historyYearFilters.innerHTML = years.map(year => `
    <label class="history-year-option">
      <input type="checkbox" value="${year}" ${selected.has(year) ? 'checked' : ''}>
      <span>${year}</span>
    </label>
  `).join('');
}

export async function refreshAvailableDataYears() {
  let hasKnownYearsMetadata = false;
  try { hasKnownYearsMetadata = Boolean(localStorage.getItem(KNOWN_DATA_YEARS_KEY)); } catch (error) { reportError('history:refreshAvailableDataYears', error, { silent: true }); }
  if (hasKnownYearsMetadata && localStorage.getItem(ENTRY_SYNC_BACKFILL_KEY) === '1') {
    state.availableDataYears = getKnownDataYears();
    renderHistoryYearFilters();
    return;
  }
  const indexedYears = await getAvailableEntryYears();
  registerKnownDataYears(indexedYears);
  markDataYearsCached(indexedYears);
  if (getStorageMode() !== 'dropbox') markDataYearsCached([todayISO().slice(0, 4)]);
  renderHistoryYearFilters();
}

export async function handleHistoryYearFiltersChange() {
  const checked = Array.from(el.historyYearFilters?.querySelectorAll('input[type="checkbox"]:checked') || [])
    .map(input => normalizeDataYear(input.value))
    .filter(Boolean);

  if (!checked.length) {
    const currentYear = todayISO().slice(0, 4);
    const currentInput = el.historyYearFilters?.querySelector(`input[value="${currentYear}"]`);
    if (currentInput) currentInput.checked = true;
    checked.push(currentYear);
    showMessage('Historia musi obejmować przynajmniej jeden rok. Pozostawiono rok bieżący.');
  }

  saveSelectedHistoryYears(checked);

  const missingYears = checked.filter(year => !getCachedDataYears().has(year));
  if (getStorageMode() === 'dropbox' && hasDropboxConnection() && isNetworkAvailable()) {
    for (const year of checked) await syncDropboxYearFile(year);
  } else if (missingYears.length) {
    showMessage(`Lata ${missingYears.join(', ')} nie są zapisane na tym urządzeniu. Połącz internet, aby je dołączyć.`, 'error');
  }

  await reloadEntries();
}

export function applyFilters(options = {}) {
  const isOptionsObject = options && typeof options === 'object' && !('target' in options);
  const deferHeavy = Boolean(isOptionsObject && options.deferHeavy);
  const filters = getCurrentFilters();
  if (filters.query && semanticSearchEnabled()) {
    // 164: wyszukiwanie po znaczeniu – pozostałe filtry działają normalnie, tekst zapytania ocenia model (albo dopasowanie tekstowe).
    const base = state.allEntries.filter(entry => entryMatchesFilters(entry, { ...filters, query: '' }));
    state.filteredEntries = semanticFilter(el.searchQuery.value.trim(), base, ranked => {
      state.filteredEntries = ranked;
      state.historyLimit = HISTORY_PAGE_SIZE;
      renderFilteredViews();
    });
  } else {
    clearSemanticSearch();
    state.filteredEntries = state.allEntries.filter(entry => entryMatchesFilters(entry, filters));
  }
  state.historyLimit = HISTORY_PAGE_SIZE;
  renderFilteredViews(deferHeavy);
}

function renderFilteredViews(deferHeavy = true) {
  renderSummary();
  renderMainReport();
  renderWalletReport();
  renderEntries();

  const renderHeavyViews = () => {
    renderCalendar();
    renderYearCalendar();
    renderReportsTab();
  };

  if (deferHeavy) {
    if ('requestIdleCallback' in window) window.requestIdleCallback(renderHeavyViews, { timeout: 1200 });
    else window.setTimeout(renderHeavyViews, 250);
  } else {
    renderHeavyViews();
  }
}

function getSelectedReportMonth() {
  const value = String(el.reportMonth?.value || state.reportMonth || todayISO().slice(0, 7));
  return /^\d{4}-\d{2}$/.test(value) ? value : todayISO().slice(0, 7);
}

// 3.0: kliknięcie kategorii w Raportach – Historia przefiltrowana do tej kategorii, typu i okresu.
export function showHistoryFiltered({ category = '', type = '', from = '', to = '' } = {}) {
  if (el.searchQuery) el.searchQuery.value = '';
  if (el.filterCategory) el.filterCategory.value = category;
  if (el.filterType) el.filterType.value = type;
  if (el.filterScope) el.filterScope.value = '';
  if (el.filterPayment) el.filterPayment.value = '';
  if (el.filterFrom) el.filterFrom.value = from;
  if (el.filterTo) el.filterTo.value = to;
  applyFilters();
  document.querySelector('.tab-button[data-tab="history"]')?.click();
}

export async function handleReportMonthChange() {
  const previousMonth = state.reportMonth;
  const nextMonth = getSelectedReportMonth();
  state.reportMonth = nextMonth;
  const year = normalizeDataYear(nextMonth.slice(0, 4));
  if (year && !await ensureDataYearAvailable(year, 'raport')) {
    state.reportMonth = previousMonth;
    if (el.reportMonth) el.reportMonth.value = previousMonth;
    return;
  }
  await reloadEntries();
  renderReportsTab();
}

function tagsHtml(tags) {
  if (!tags?.length) return '—';
  return `<div class="tag-list">${tags.map(tag => `<span class="tag">#${escapeHtml(tag)}</span>`).join('')}</div>`;
}

export const HISTORY_PAGE_SIZE = 100;
const MOBILE_HISTORY_QUERY = '(max-width: 640px)';

function isMobileHistoryView() {
  return Boolean(window.matchMedia?.(MOBILE_HISTORY_QUERY)?.matches);
}

function entryRowHtml(entry) {
  const amountClass = entry.entryType === 'przychód' ? 'amount-income' : 'amount-expense';
  const sign = entry.entryType === 'przychód' ? '+' : '-';
  return `
      <tr draggable="true" data-entry-id="${entry.id}" title="Przeciągnij na dzień w kalendarzu, aby zmienić datę">
        <td>${escapeHtml(entry.entryDate)}</td>
        <td>${escapeHtml(entry.weekday)}</td>
        <td>${escapeHtml(entry.entryType)}</td>
        <td>${escapeHtml(formatScope(entry.scope))}</td>
        <td>${escapeHtml(entry.category)}</td>
        <td>${escapeHtml(entry.description || '—')}${scoreBadgeHtml(entry)}${entry.store ? ' · ' + escapeHtml(entry.store) : ''}<br><small>Grupa: ${escapeHtml(resolveReportGroup(entry))}${entry.originalText ? ' · ' + escapeHtml(entry.originalText) : ''}</small></td>
        <td>${tagsHtml(entry.tags)}</td>
        <td class="${amountClass}">${sign}${formatMoney(entry.amount)}</td>
        <td>${escapeHtml(entry.paymentMethod)}</td>
        <td>
          <div class="row-actions">
            <button class="secondary" type="button" data-action="edit" data-id="${entry.id}" data-help="Otwiera ten wpis w formularzu edycji.">Edytuj</button>
            <button class="ghost" type="button" data-action="move" data-id="${entry.id}">Przenieś</button>
            <button class="danger" type="button" data-action="delete" data-id="${entry.id}" data-help="Usuwa tylko ten jeden wpis po potwierdzeniu.">Usuń</button>
          </div>
        </td>
      </tr>
    `;
}

function entryCardHtml(entry) {
  const amountClass = entry.entryType === 'przychód' ? 'amount-income' : 'amount-expense';
  const sign = entry.entryType === 'przychód' ? '+' : '−';
  const titleText = entry.description || entry.category || 'Wpis';
  const subParts = [entry.entryDate, entry.category, formatScope(entry.scope), entry.paymentMethod].filter(Boolean);
  const groupName = resolveReportGroup(entry);
  const hasTags = Array.isArray(entry.tags) && entry.tags.length > 0;
  return `
      <article class="entry-card" draggable="true" data-entry-id="${entry.id}" title="Przeciągnij na dzień w kalendarzu, aby zmienić datę">
        <div class="entry-card-head">
          <div class="entry-card-main">
            <strong class="entry-card-title">${escapeHtml(titleText)}${scoreBadgeHtml(entry)}</strong>
            <small class="entry-card-meta">${escapeHtml(subParts.join(' · '))}${entry.store ? ' · ' + escapeHtml(entry.store) : ''}</small>
          </div>
          <div class="entry-card-right">
            <strong class="entry-card-amount ${amountClass}">${sign}${formatMoney(entry.amount)}</strong>
            <details class="entry-actions-menu">
              <summary aria-label="Akcje wpisu" title="Akcje wpisu">⋯</summary>
              <div class="entry-actions-popover">
                <button class="ghost small-button" type="button" data-action="edit" data-id="${entry.id}">Edytuj</button>
                <button class="ghost small-button" type="button" data-action="move" data-id="${entry.id}">Przenieś</button>
                <button class="danger-outline small-button" type="button" data-action="delete" data-id="${entry.id}">Usuń</button>
              </div>
            </details>
          </div>
        </div>
        ${groupName && groupName !== entry.category ? `<small class="entry-card-group">Grupa: ${escapeHtml(groupName)}</small>` : ''}
        ${hasTags ? `<div class="entry-card-tags">${tagsHtml(entry.tags)}</div>` : ''}
      </article>
    `;
}

// W2: renderujemy tylko jeden widok (tabela albo karty) i najwyżej historyLimit wierszy.
function renderEntries() {
  const total = state.filteredEntries.length;
  el.entriesCounter.textContent = total
    ? `Widoczne wpisy: ${total} z ${state.allEntries.length}`
    : state.allEntries.length ? 'Brak wpisów dla wybranych filtrów.' : 'Brak wpisów.';

  if (!total) {
    el.entriesTableBody.innerHTML = '<tr><td colspan="10" class="empty-state">Brak wpisów.</td></tr>';
    el.mobileEntries.innerHTML = '<div class="empty-state">Brak wpisów.</div>';
    return;
  }

  const limit = Math.min(total, state.historyLimit || HISTORY_PAGE_SIZE);
  const visible = state.filteredEntries.slice(0, limit);
  const remaining = total - limit;
  const moreButton = remaining > 0
    ? `<div class="history-more"><button class="secondary" type="button" data-action="show-more">Pokaż kolejne ${Math.min(remaining, HISTORY_PAGE_SIZE)} (zostało ${remaining})</button></div>`
    : '';
  const mobile = isMobileHistoryView();
  state.historyRenderedView = mobile ? 'mobile' : 'table';
  if (mobile) {
    el.entriesTableBody.innerHTML = '';
    el.mobileEntries.innerHTML = visible.map(entryCardHtml).join('') + moreButton;
  } else {
    el.mobileEntries.innerHTML = '';
    el.entriesTableBody.innerHTML = visible.map(entryRowHtml).join('')
      + (moreButton ? '<tr><td colspan="10">' + moreButton + '</td></tr>' : '');
  }
}

export function showMoreEntries() {
  state.historyLimit = (state.historyLimit || HISTORY_PAGE_SIZE) + HISTORY_PAGE_SIZE;
  renderEntries();
}

// Po zmianie szerokości ekranu (obrót telefonu) przełączamy widok.
export function watchHistoryViewport() {
  window.matchMedia?.(MOBILE_HISTORY_QUERY)?.addEventListener?.('change', () => {
    if (state.historyRenderedView !== (isMobileHistoryView() ? 'mobile' : 'table')) renderEntries();
  });
}

function startEdit(id) {
  const entry = state.allEntries.find(item => item.id === Number(id));
  if (!entry) return;

  state.editingId = entry.id;
  el.formTitle.textContent = 'Edytuj wpis';
  el.saveButton.textContent = 'Zapisz zmiany';
  const hint = document.getElementById('entryFormHint');
  if (hint) hint.textContent = 'Zmiany dotyczą wyłącznie wybranego wpisu z historii.';

  el.entryDate.value = entry.entryDate;
  el.entryType.value = entry.entryType;
  el.entryScope.value = normalizeScope(entry.scope);
  el.category.value = entry.category;
  el.amount.value = String(entry.amount).replace('.', ',');
  el.paymentMethod.value = entry.paymentMethod;
  el.description.value = entry.description ?? '';
  el.originalText.value = entry.originalText ?? '';
  el.tags.value = (entry.tags ?? []).join(', ');
  const storeInput = document.getElementById('entryStore');
  if (storeInput) storeInput.value = entry.store || '';
  if (el.entryEditDialog?.dataset) delete el.entryEditDialog.dataset.reportGroup;
  clearFormSuggestions();

  if (typeof el.entryEditDialog?.showModal === 'function') el.entryEditDialog.showModal();
  else el.entryEditDialog?.setAttribute('open', '');
  el.entryType.focus();
}

async function handleDelete(id) {
  const entry = state.allEntries.find(item => item.id === Number(id));
  const label = entry?.description || entry?.category || 'ten wpis';
  if (!(await confirmDialog(`Usunąć wpis: ${label}?`))) return;

  rememberDeletedEntry(entry);
  await deleteEntry(id);
  if (state.editingId === Number(id)) resetForm();
  await reloadEntries();
  showMessage('Wpis usunięty.');
  scheduleDropboxAutoSync();
}

export function handleEntriesClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const { action, id } = button.dataset;
  if (action === 'show-more') showMoreEntries();
  if (action === 'edit') startEdit(id);
  if (action === 'move') promptMoveEntry(id).catch(error => reportError('przeniesienie wpisu', error, { userMessage: error.message }));
  if (action === 'delete') handleDelete(id).catch(error => showMessage(error.message, 'error'));
}

export async function handleFormSubmit(event) {
  event.preventDefault();

  try {
    // 3.0: formularz służy też do ręcznego dodania wpisu (bez editingId).
    const previousEntry = state.editingId ? await getEntryById(state.editingId) : null;
    const entry = makeEntryFromForm();
    if (!entry.amount) throw new Error('Podaj kwotę większą od zera.');
    const changedKeyData = !previousEntry || previousEntry.amount !== entry.amount || previousEntry.entryDate !== entry.entryDate || previousEntry.entryType !== entry.entryType;
    if (changedKeyData) {
      const others = state.allEntries.filter(item => item.id !== entry.id);
      const kept = await confirmDuplicatesBeforeSave([entry], others);
      if (!kept || !kept.length) { showMessage('Nie zapisano – wpis został w formularzu.'); return; }
    }
    const correctionCandidate = previousEntry ? {
      ...entry,
      learningOriginalCategory: previousEntry.category || 'Inne',
      learningOriginalType: previousEntry.entryType || '',
      learningOriginalScope: normalizeScope(previousEntry.scope),
      learningOriginalPaymentMethod: previousEntry.paymentMethod || '',
      learningSourceText: previousEntry.originalText || previousEntry.description || entry.originalText || entry.description || ''
    } : entry;
    let learned = 0;
    if (previousEntry && String(previousEntry.entryDate || '').slice(0, 4) !== String(entry.entryDate || '').slice(0, 4)) {
      rememberDeletedEntry(previousEntry);
    }
    await saveEntry(entry, { localEdit: true });
    if (previousEntry) {
      try { learned = await learnFromParsedEntries([correctionCandidate]); }
      catch (error) { console.error('Zapisano zmianę, ale nie zaktualizowano nauki:', error); }
    }
    renderHistoryYearFilters();
    showMessage(previousEntry ? `Zmiany zapisane${learned ? ' i zaktualizowano naukę' : ''}.` : 'Dodano wpis.');
    clearFormSuggestions();
    resetForm();
    await reloadEntries();
    scheduleDropboxAutoSync();
  } catch (error) {
    showMessage(error.message || 'Nie udało się zapisać wpisu.', 'error');
  }
}