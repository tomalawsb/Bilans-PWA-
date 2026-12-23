// 3.0: zakładka Raporty – jeden wspólny okres (miesiąc/rok) dla wszystkich sekcji:
// podsumowanie 2×2 z porównaniem, portfel gotówkowy, kategorie, grupy (tematy i usługi) oraz wnioski.
import { ensureDataYearAvailable } from './calendar.js?v=3.0-2312260913';
import { el } from './dom.js?v=3.0-2312260913';
import { reloadEntries } from './form.js?v=3.0-2312260913';
import { showHistoryFiltered } from './history.js?v=3.0-2312260913';
import { formatMoney } from './money.js?v=3.0-2312260913';
import {
  biggestEntry, buildWordIndex, categoryBreakdown, descriptionOf, entriesInRange, filterByScope, findCategoryMismatches, findUnusualAmounts,
  groupBreakdown, isOtherCategory, makeSimilarity, percentChange, periodRange, previousPeriod, shiftPeriod, summarizePeriod
} from './report-calc.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { descriptionVectors, modelEnabled } from './semantic.js?v=3.0-2312260913';
import { hasRuleGroup, resolveReportGroup } from './tag-rules.js?v=3.0-2312260913';
import { openTidyOther } from './tidy-other.js?v=3.0-2312260913';
import { escapeHtml, showMessage } from './ui-common.js?v=3.0-2312260913';
import { cosine } from './vector-store.js?v=3.0-2312260913';
import { renderWalletReport } from './wallet.js?v=3.0-2312260913';
import { normalizeDataYear, todayISO } from './years.js?v=3.0-2312260913';

const byId = id => document.getElementById(id);
const SCOPE_LABELS = { all: 'Wszystko', firm: 'Firmowe', home: 'Domowe' };

export function getReportRange() {
  return periodRange(state.reportMode === 'year' ? 'year' : 'month', state.reportMonth || todayISO().slice(0, 7));
}

const signed = value => (value > 0 ? '+' : value < 0 ? '−' : '') + formatMoney(Math.abs(value));

function deltaHtml(current, previous, previousLabel, goodWhenUp) {
  const change = percentChange(current, previous);
  if (change === null) return '<span class="report-delta neutral">brak porównania</span>';
  const up = change > 0;
  const good = change === 0 ? 'neutral' : (up === goodWhenUp ? 'good' : 'bad');
  return '<span class="report-delta ' + good + '">' + (change === 0 ? '= ' : up ? '▲ +' : '▼ −') + Math.abs(change) + '% vs ' + escapeHtml(previousLabel) + '</span>';
}

function summaryTile(label, value, delta, extra = '') {
  return '<div class="report-tile ' + extra + '"><span class="report-label">' + label + '</span><strong class="report-value">' + value + '</strong>' + delta + '</div>';
}

function renderSummaryGrid(range, current, previous, previousRange) {
  const node = byId('reportSummary');
  if (!node) return;
  const prevLabel = previousRange.shortLabel;
  const result = current.companyResult;
  node.innerHTML = '<div class="report-summary-grid">'
    + summaryTile('Przychody', escapeHtml(formatMoney(current.income)), deltaHtml(current.income, previous.income, prevLabel, true))
    + summaryTile('Wydatki', escapeHtml(formatMoney(current.expense)), deltaHtml(current.expense, previous.expense, prevLabel, false))
    + summaryTile('Wynik firmy na czysto', '<span class="' + (result >= 0 ? 'amount-income' : 'amount-expense') + '">' + escapeHtml(signed(result)) + '</span>', deltaHtml(result, previous.companyResult, prevLabel, true), 'report-tile-result')
    + summaryTile('Wydatki domowe', escapeHtml(formatMoney(current.homeExpense)), deltaHtml(current.homeExpense, previous.homeExpense, prevLabel, false))
    + '</div>';
  const label = byId('reportSummaryLabel');
  if (label) label.textContent = range.label;
}

function categoryRowsHtml(rows, type, colorClass) {
  if (!rows.length) return '<div class="empty-state small-empty">Brak ' + (type === 'przychód' ? 'przychodów' : 'wydatków') + ' w tym okresie.</div>';
  const max = rows[0]?.total || 1;
  return rows.map(row => '<button type="button" class="report-cat-row" data-report-category="' + escapeHtml(row.name) + '" data-report-type="' + type + '" aria-label="Pokaż w Historii: ' + escapeHtml(row.name) + '">'
    + '<span class="report-cat-top"><span class="report-cat-name">' + escapeHtml(row.name) + ' <small>(' + row.count + ')</small></span>'
    + '<span class="report-cat-value"><b>' + escapeHtml(formatMoney(row.total)) + '</b> <span class="report-pct">' + row.share + '%</span></span><span class="report-chev" aria-hidden="true">›</span></span>'
    + '<span class="report-bar"><i class="' + colorClass + '" style="width:' + Math.max(2, Math.round((row.total / max) * 100)) + '%"></i></span></button>').join('');
}

function renderCategories(range, entries) {
  const node = el.categoryReport;
  if (!node) return;
  const scope = ['firm', 'home'].includes(state.reportScope) ? state.reportScope : 'all';
  document.querySelectorAll('[data-report-scope]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.reportScope === scope)));
  const data = categoryBreakdown(entries, scope);
  if (!data.expenses.rows.length && !data.incomes.rows.length) {
    node.innerHTML = '<div class="empty-state">Brak wpisów (' + escapeHtml(SCOPE_LABELS[scope].toLowerCase()) + ') w okresie: ' + escapeHtml(range.label) + '.</div>';
    return;
  }
  node.innerHTML = '<div class="report-sub-head"><span>Wydatki</span><span>razem ' + escapeHtml(formatMoney(data.expenses.total)) + '</span></div>'
    + categoryRowsHtml(data.expenses.rows, 'wydatek', 'bar-expense')
    + '<div class="report-sub-head"><span>Przychody</span><span>razem ' + escapeHtml(formatMoney(data.incomes.total)) + '</span></div>'
    + categoryRowsHtml(data.incomes.rows, 'przychód', 'bar-income')
    + '<div class="report-sum-row" aria-label="Suma"><div><span>Przychody</span><b>' + escapeHtml(formatMoney(data.incomes.total)) + '</b></div>'
    + '<div><span>Wydatki</span><b>' + escapeHtml(formatMoney(data.expenses.total)) + '</b></div>'
    + '<div><span>Suma</span><b class="' + (data.balance >= 0 ? 'amount-income' : 'amount-expense') + '">' + escapeHtml(signed(data.balance)) + '</b></div></div>';
}

// Wektory opisów dla grup i wniosków – liczone raz na okres (tylko gdy model jest już dostępny).
let vectorCache = { key: '', vectors: null, pending: false };

function similarityFor(range, entries) {
  const key = range.key + '|' + entries.length;
  if (vectorCache.key === key && vectorCache.vectors) return makeSimilarity(vectorCache.vectors, cosine);
  if (modelEnabled() && !(vectorCache.key === key && vectorCache.pending)) {
    vectorCache = { key, vectors: null, pending: true };
    descriptionVectors(entries.map(descriptionOf), 20000).then(vectors => {
      if (vectorCache.key !== key) return;
      vectorCache = { key, vectors, pending: false };
      if (vectors) renderGroupsAndInsights();
    }).catch(() => { vectorCache.pending = false; });
  }
  return makeSimilarity();
}

function renderGroups(range, entries, similarity) {
  const node = byId('groupReport');
  if (!node) return;
  const rows = groupBreakdown(entries, { groupOf: resolveReportGroup, hasRule: hasRuleGroup, similarity, limit: 8 });
  if (!rows.length) { node.innerHTML = '<div class="empty-state">Brak wpisów w okresie: ' + escapeHtml(range.label) + '.</div>'; return; }
  node.innerHTML = rows.map((row, index) => '<div class="report-group-row"><span class="report-rank">' + (index + 1) + '</span>'
    + '<div><b>' + escapeHtml(row.name) + '</b><small>' + row.count + ' ' + (row.count === 1 ? 'wpis' : row.count % 10 >= 2 && row.count % 10 <= 4 && (row.count % 100 < 12 || row.count % 100 > 14) ? 'wpisy' : 'wpisów')
    + ' · ' + escapeHtml(row.kind === 'reguła' ? 'reguła z bazy grup' : row.kind === 'kategoria' ? 'kategoria (brak reguły)' : row.kind === 'podobne (model)' ? 'podobne opisy (model)' : 'podobne opisy') + '</small></div>'
    + '<strong class="' + (row.net >= 0 ? 'amount-income' : 'amount-expense') + '">' + escapeHtml(signed(row.net)) + '</strong></div>').join('');
}

const insightIcon = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
function insightRow(icon, label, html, action = '') {
  return '<div class="report-insight"><span class="report-insight-icon" aria-hidden="true">' + icon + '</span><div class="report-insight-body"><span class="report-insight-label">' + label + '</span><div>' + html + '</div></div>' + action + '</div>';
}

const shortDate = date => String(date || '').slice(8, 10) + '.' + String(date || '').slice(5, 7);

function renderInsights(range, entries, similarity) {
  const node = el.smartReport;
  if (!node) return;
  const title = byId('smartReportTitle');
  if (title) title.textContent = 'Wnioski — ' + range.label;
  if (!entries.length) { node.innerHTML = '<div class="empty-state">Brak danych za okres: ' + escapeHtml(range.label) + '.</div>'; return; }
  const rows = [];
  const income = biggestEntry(entries, 'przychód');
  const expense = biggestEntry(entries, 'wydatek');
  if (income) rows.push(insightRow(insightIcon('trend-up'), 'Największy przychód', escapeHtml(shortDate(income.entryDate) + ' · ' + (income.description || income.category)) + ' · <b class="amount-income">+' + escapeHtml(formatMoney(income.amount)) + '</b>'));
  if (expense) rows.push(insightRow(insightIcon('trend-down'), 'Największy wydatek', escapeHtml(shortDate(expense.entryDate) + ' · ' + (expense.description || expense.category)) + ' · <b class="amount-expense">−' + escapeHtml(formatMoney(expense.amount)) + '</b>'));
  const history = state.allEntries || [];
  const index = buildWordIndex(history);
  const unusual = findUnusualAmounts(entries, history, { similarity, groupOf: resolveReportGroup, hasRule: hasRuleGroup, index, limit: 2 });
  unusual.forEach(item => rows.push(insightRow(insightIcon('alert'), 'Nietypowa kwota', '<b>' + escapeHtml(item.entry.description || item.entry.category) + ' ' + escapeHtml(formatMoney(item.entry.amount)) + '</b> (zwykle ok. ' + escapeHtml(formatMoney(item.typical)) + ', podobnych wpisów: ' + item.peers + ')')));
  const mismatches = findCategoryMismatches(entries, history, { similarity, index, limit: 2 });
  mismatches.forEach(item => rows.push(insightRow(insightIcon('search'), 'Opis nie pasuje do kategorii', '<b>' + escapeHtml(item.entry.description || '') + '</b> w „' + escapeHtml(item.entry.category) + '” – podobne wpisy są zwykle w „' + escapeHtml(item.suggested) + '”')));
  if (!unusual.length && !mismatches.length) rows.push(insightRow(insightIcon('check'), 'Nietypowe kwoty i opisy', 'Brak – kwoty i kategorie wyglądają typowo.'));
  const others = entries.filter(isOtherCategory);
  rows.push(insightRow(insightIcon('folder'), 'Do uporządkowania', others.length
    ? '<b>' + others.length + '</b> ' + (others.length === 1 ? 'wpis' : [2, 3, 4].includes(others.length % 10) && ![12, 13, 14].includes(others.length % 100) ? 'wpisy' : 'wpisów') + ' w kategorii „Inne” (' + escapeHtml(formatMoney(others.reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0))) + ')'
    : 'Brak wpisów w kategorii „Inne”.',
  others.length ? '<button type="button" class="secondary small-button" id="tidyOtherButton" data-report-action="tidy">Uporządkuj</button>' : ''));
  node.innerHTML = rows.join('');
}

let lastRender = null;
function renderGroupsAndInsights() {
  if (!lastRender) return;
  const { range, entries } = lastRender;
  const similarity = similarityFor(range, entries);
  renderGroups(range, entries, similarity);
  renderInsights(range, entries, similarity);
}

export function renderReportsTab() {
  const range = getReportRange();
  const previousRange = previousPeriod(range.mode, state.reportMonth || todayISO().slice(0, 7));
  const all = state.allEntries || [];
  const entries = entriesInRange(all, range);
  const current = summarizePeriod(entries);
  const previous = summarizePeriod(entriesInRange(all, previousRange));
  const label = byId('reportPeriodLabel');
  if (label) label.textContent = range.mode === 'year' ? range.key : range.label;
  document.querySelectorAll('[data-report-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.reportMode === range.mode)));
  if (el.reportMonth && el.reportMonth.value !== state.reportMonth) el.reportMonth.value = state.reportMonth;
  const catLabel = byId('categoryReportLabel');
  if (catLabel) catLabel.textContent = 'za ' + (range.mode === 'year' ? range.key + ' r.' : range.label);
  const groupLabel = byId('groupReportLabel');
  if (groupLabel) groupLabel.textContent = range.mode === 'year' ? range.key : range.label;
  renderSummaryGrid(range, current, previous, previousRange);
  renderWalletReport(range);
  renderCategories(range, entries);
  lastRender = { range, entries };
  renderGroupsAndInsights();
}

async function changeReportPeriod(nextMonth, nextMode = state.reportMode) {
  const previousMonth = state.reportMonth;
  const previousMode = state.reportMode;
  state.reportMonth = nextMonth;
  state.reportMode = nextMode === 'year' ? 'year' : 'month';
  if (el.reportMonth) el.reportMonth.value = nextMonth;
  const year = normalizeDataYear(nextMonth.slice(0, 4));
  if (year && !await ensureDataYearAvailable(year, 'raport')) {
    state.reportMonth = previousMonth;
    state.reportMode = previousMode;
    if (el.reportMonth) el.reportMonth.value = previousMonth;
    renderReportsTab();
    return;
  }
  await reloadEntries();
  renderReportsTab();
}

export function shiftReportPeriod(delta) {
  return changeReportPeriod(shiftPeriod(state.reportMode, state.reportMonth || todayISO().slice(0, 7), delta));
}

export function setReportMode(mode) {
  return changeReportPeriod(state.reportMonth || todayISO().slice(0, 7), mode);
}

export function handleReportsClick(event) {
  const modeButton = event.target.closest('[data-report-mode]');
  if (modeButton) { setReportMode(modeButton.dataset.reportMode).catch(error => showMessage(error.message, 'error')); return; }
  const shift = event.target.closest('[data-report-shift]');
  if (shift) { shiftReportPeriod(Number(shift.dataset.reportShift)).catch(error => showMessage(error.message, 'error')); return; }
  const scope = event.target.closest('[data-report-scope]');
  if (scope) { state.reportScope = scope.dataset.reportScope; renderCategories(getReportRange(), entriesInRange(state.allEntries || [], getReportRange())); return; }
  const category = event.target.closest('[data-report-category]');
  if (category) {
    const range = getReportRange();
    showHistoryFiltered({ category: category.dataset.reportCategory, type: category.dataset.reportType, from: range.from, to: range.to, scope: state.reportScope });
    return;
  }
  const action = event.target.closest('[data-report-action="tidy"]');
  if (action) {
    const range = getReportRange();
    openTidyOther(entriesInRange(state.allEntries || [], range).filter(isOtherCategory), range).catch(error => showMessage(error.message, 'error'));
  }
}

export { filterByScope };
