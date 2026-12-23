import { getAllCategories, normalizeKnownCategory } from './categories.js?v=3.0-2312260933';
import { MAIN_REPORT_SETTINGS_KEY } from './config.js?v=3.0-2312260933';
import { el } from './dom.js?v=3.0-2312260933';
import { formatMoney, fromCents, sumMoney, toCents } from './money.js?v=3.0-2312260933';
import { state } from './state.js?v=3.0-2312260933';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2312260933';
import { isFirmEntry, isHomeExpense } from './report-calc.js?v=3.0-2312260933';
import { escapeHtml, reportError, showMessage } from './ui-common.js?v=3.0-2312260933';
import { monthKey, todayISO } from './years.js?v=3.0-2312260933';

export function summarize(entries) {
  let incomeCents = 0;
  let expenseCents = 0;
  for (const entry of entries || []) {
    if (entry.entryType === 'przychód') incomeCents += toCents(entry.amount);
    else expenseCents += toCents(entry.amount);
  }
  return { income: fromCents(incomeCents), expense: fromCents(expenseCents), balance: fromCents(incomeCents - expenseCents) };
}

const MAIN_REPORT_INSTALL_CATEGORIES = ['Montaże', 'Antenowe', 'Monitoring', 'Usługi'];
export { isFirmEntry, isHomeExpense };

export const DEFAULT_MAIN_REPORT_SETTINGS = {
  rows: {
    computers: true,
    installations: true,
    homeExpense: true,
    companyResult: true
  },
  categoryRows: [],
  tileOrder: [
    'row:computers',
    'row:installations',
    'row:homeExpense',
    'row:companyResult'
  ]
};

const MAIN_REPORT_FIXED_KEYS = Object.freeze([
  'row:computers',
  'row:installations',
  'row:homeExpense',
  'row:companyResult'
]);

function mainReportCategoryKey(category) {
  return `category:${String(category || '').trim()}`;
}

export function normalizeMainReportTileOrder(rawOrder, categoryRows = []) {
  const selectedCategoryKeys = categoryRows.map(mainReportCategoryKey);
  const allowed = new Set([...MAIN_REPORT_FIXED_KEYS, ...selectedCategoryKeys]);
  const normalized = [];
  for (const key of Array.isArray(rawOrder) ? rawOrder : []) {
    const value = String(key || '').trim();
    if (allowed.has(value) && !normalized.includes(value)) normalized.push(value);
  }
  for (const key of [...MAIN_REPORT_FIXED_KEYS, ...selectedCategoryKeys]) {
    if (!normalized.includes(key)) normalized.push(key);
  }
  return normalized;
}

export function getMainReportSettings() {
  try {
    const parsed = JSON.parse(localStorage.getItem(MAIN_REPORT_SETTINGS_KEY) || '{}');
    const categoryRows = Array.isArray(parsed.categoryRows)
      ? parsed.categoryRows.map(item => normalizeKnownCategory(item, String(item))).filter(Boolean)
      : [];
    return {
      rows: {
        ...DEFAULT_MAIN_REPORT_SETTINGS.rows,
        ...(parsed.rows && typeof parsed.rows === 'object' ? parsed.rows : {})
      },
      categoryRows,
      tileOrder: normalizeMainReportTileOrder(parsed.tileOrder || parsed.order, categoryRows),
      updatedAt: String(parsed.updatedAt || '')
    };
  } catch (_) {
    return structuredClone(DEFAULT_MAIN_REPORT_SETTINGS);
  }
}

export function saveMainReportSettings(settings, options = {}) {
  const value = {
    ...settings,
    updatedAt: options.preserveTimestamp && settings.updatedAt ? settings.updatedAt : new Date().toISOString()
  };
  try {
    localStorage.setItem(MAIN_REPORT_SETTINGS_KEY, JSON.stringify(value));
  } catch (error) { reportError('reports:saveMainReportSettings', error, { silent: true }); }
  if (!options.skipSync) scheduleDropboxAutoSync();
}

export function resetMainReportSettings() {
  saveMainReportSettings(DEFAULT_MAIN_REPORT_SETTINGS);
  renderMainReportSettings();
  renderMainReport();
  showMessage('Przywrócono domyślny raport główny.');
}

export function renderMainReportSettings() {
  if (!el.mainReportSettings) return;
  const settings = getMainReportSettings();
  const selectedCategories = new Set(settings.categoryRows || []);
  const categories = getAllCategories();

  const fixedRows = [
    ['computers', 'Komputerowe', 'Pokazuje bilans kategorii Komputerowe.'],
    ['installations', 'Montaże', 'Pokazuje bilans montażowy: Montaże, Antenowe, Monitoring i Usługi.'],
    ['homeExpense', 'Wydatki domowe', 'Pokazuje wydatki domowe oddzielnie od wyniku firmy.'],
    ['companyResult', 'Wynik firmy / wypłata', 'Pokazuje przychody firmowe minus koszty firmowe, bez wydatków domowych.']
  ];

  const fixedHtml = fixedRows.map(([key, label, help]) => `
    <label class="report-option">
      <input type="checkbox" data-report-row="${escapeHtml(key)}" ${settings.rows[key] ? 'checked' : ''}>
      <span><b>${escapeHtml(label)}</b><small>${escapeHtml(help)}</small></span>
    </label>
  `).join('');

  const categoryHtml = categories.map(category => `
    <label class="report-option compact-report-option">
      <input type="checkbox" data-report-category="${escapeHtml(category)}" ${selectedCategories.has(category) ? 'checked' : ''}>
      <span><b>${escapeHtml(category)}</b><small>Dokładna kategoria na stronie startowej</small></span>
    </label>
  `).join('');

  el.mainReportSettings.innerHTML = `
    <div class="report-settings-block">
      <h3>Stałe podsumowania</h3>
      <div class="report-option-grid">${fixedHtml}</div>
    </div>
    <div class="report-settings-block">
      <h3>Kategorie widoczne na stronie startowej</h3>
      <p class="muted-small">Tu wybierasz pełnoprawne kategorie, które mają mieć osobny kafelek w raporcie głównym.</p>
      <div class="report-option-grid">${categoryHtml}</div>
    </div>
    <p class="muted-small main-report-order-hint">Kolejność zmienisz na stronie Start: na telefonie i tablecie przytrzymaj dłużej kafelek i przeciągnij go, a na komputerze złap myszką uchwyt ⠿ po lewej stronie kafelka.</p>
  `;
}

export function handleMainReportSettingsChange(event) {
  const input = event.target.closest('input[type="checkbox"]');
  if (!input) return;
  const settings = getMainReportSettings();

  if (input.dataset.reportRow) {
    settings.rows[input.dataset.reportRow] = input.checked;
  }

  if (input.dataset.reportCategory) {
    const category = input.dataset.reportCategory;
    const selectedCategories = new Set(settings.categoryRows || []);
    if (input.checked) selectedCategories.add(category);
    else selectedCategories.delete(category);
    settings.categoryRows = Array.from(selectedCategories).sort((a, b) => a.localeCompare(b, 'pl'));
    settings.tileOrder = normalizeMainReportTileOrder(settings.tileOrder, settings.categoryRows);
  }

  saveMainReportSettings(settings);
  renderMainReport();
}

function isComputerReportEntry(entry) {
  return !isHomeExpense(entry) && entry.category === 'Komputerowe';
}

function isInstallationReportEntry(entry) {
  return !isHomeExpense(entry) && MAIN_REPORT_INSTALL_CATEGORIES.includes(entry.category);
}

function summarizeMainReport(entries) {
  const computers = summarize(entries.filter(isComputerReportEntry));
  const installations = summarize(entries.filter(isInstallationReportEntry));
  const company = summarize(entries.filter(isFirmEntry));
  const homeExpense = entries
    .filter(isHomeExpense)
    .map(entry => entry.amount);
  const homeExpenseTotal = sumMoney(homeExpense);

  return { computers, installations, company, homeExpense: homeExpenseTotal };
}

function mainReportRow(key, title, note, value, extraClass = '') {
  const amountClass = value >= 0 ? 'amount-income' : 'amount-expense';
  return `
    <div class="category-row main-report-row ${extraClass}" data-main-report-key="${escapeHtml(key)}">
      <button class="main-report-drag-handle" type="button" aria-label="Zmień kolejność kafelka ${escapeHtml(title)}">⠿</button>
      <div>
        <b>${escapeHtml(title)}</b><br>
        <span>${escapeHtml(note)}</span>
      </div>
      <strong class="${amountClass}">${formatMoney(value)}</strong>
    </div>
  `;
}

function getMainReportEntries() {
  const currentMonth = monthKey(todayISO());
  return state.allEntries.filter(entry => monthKey(entry.entryDate) === currentMonth);
}

export function summarizePayout(entries) {
  return summarize(entries.filter(isFirmEntry));
}

export function renderMainReport() {
  if (!el.mainReport) return;

  const reportEntries = getMainReportEntries();

  const mainReportWrap = el.mainReport.closest('.start-main-report');
  if (!reportEntries.length) {
    el.mainReport.innerHTML = '';
    if (mainReportWrap) mainReportWrap.classList.add('hidden');
    return;
  }

  const settings = getMainReportSettings();
  const report = summarizeMainReport(reportEntries);
  const rows = new Map();

  if (settings.rows.computers) {
    rows.set('row:computers', mainReportRow(
      'row:computers',
      'Komputerowe',
      `Przychody ${formatMoney(report.computers.income)} · koszty ${formatMoney(report.computers.expense)}`,
      report.computers.balance
    ));
  }

  if (settings.rows.installations) {
    rows.set('row:installations', mainReportRow(
      'row:installations',
      'Montaże',
      `Przychody ${formatMoney(report.installations.income)} · koszty ${formatMoney(report.installations.expense)} · obejmuje: Montaże, Antenowe, Monitoring, Usługi`,
      report.installations.balance
    ));
  }

  if (settings.rows.homeExpense) {
    rows.set('row:homeExpense', mainReportRow(
      'row:homeExpense',
      'Wydatki domowe',
      'Nie są odejmowane od wyniku firmy.',
      -report.homeExpense,
      'home-report-row'
    ));
  }

  if (settings.rows.companyResult) {
    rows.set('row:companyResult', mainReportRow(
      'row:companyResult',
      'Wynik firmy / wypłata',
      `Przychody firmowe ${formatMoney(report.company.income)} - koszty firmowe ${formatMoney(report.company.expense)}. Wydatki domowe pominięte.`,
      report.company.balance,
      'company-result-row'
    ));
  }

  for (const categoryName of settings.categoryRows || []) {
    const categorySummary = summarize(reportEntries.filter(entry => entry.category === categoryName));
    if (!categorySummary.income && !categorySummary.expense) continue;
    const key = mainReportCategoryKey(categoryName);
    rows.set(key, mainReportRow(
      key,
      categoryName,
      `Kategoria · przychody ${formatMoney(categorySummary.income)} · koszty ${formatMoney(categorySummary.expense)}`,
      categorySummary.balance,
      'category-report-row'
    ));
  }

  const orderedRows = normalizeMainReportTileOrder(settings.tileOrder, settings.categoryRows)
    .map(key => rows.get(key))
    .filter(Boolean);

  if (mainReportWrap) mainReportWrap.classList.toggle('hidden', !orderedRows.length);
  el.mainReport.innerHTML = orderedRows.join('');
}

function saveVisibleMainReportOrder() {
  const visibleKeys = Array.from(el.mainReport?.querySelectorAll('[data-main-report-key]') || [])
    .map(node => node.dataset.mainReportKey)
    .filter(Boolean);
  if (!visibleKeys.length) return;

  const settings = getMainReportSettings();
  const visibleSet = new Set(visibleKeys);
  let visibleIndex = 0;
  const merged = settings.tileOrder.map(key => visibleSet.has(key) ? visibleKeys[visibleIndex++] : key);
  while (visibleIndex < visibleKeys.length) merged.push(visibleKeys[visibleIndex++]);
  settings.tileOrder = normalizeMainReportTileOrder(merged, settings.categoryRows);
  saveMainReportSettings(settings);
}

export function clearMainReportReorderState() {
  if (state.mainReportReorderState?.timer) window.clearTimeout(state.mainReportReorderState.timer);
  state.mainReportReorderState?.source?.classList.remove('main-report-row-dragging', 'main-report-row-armed');
  document.body.classList.remove('main-report-reordering');
  state.mainReportReorderState = null;
}

export function handleMainReportPointerDown(event) {
  const isMouse = event.pointerType === 'mouse';
  const handle = event.target.closest('.main-report-drag-handle');
  // Myszka: tylko uchwyt ⠿. Dotyk/rysik: długie przytrzymanie dowolnego miejsca kafelka.
  if (isMouse && (!handle || event.button !== 0)) return;
  const source = event.target.closest('[data-main-report-key]');
  if (!source) return;
  clearMainReportReorderState();
  const state = {
    pointerId: event.pointerId,
    source,
    startX: event.clientX,
    startY: event.clientY,
    startOrder: Array.from(source.parentElement.children).indexOf(source),
    touch: !isMouse,
    active: false,
    timer: 0
  };
  const activate = () => {
    if (state.mainReportReorderState !== state) return;
    state.active = true;
    source.classList.remove('main-report-row-armed');
    source.classList.add('main-report-row-dragging');
    document.body.classList.add('main-report-reordering');
    // Przechwyt na kontenerze, bo przesuwany kafelek jest przenoszony w DOM (to zwalnia przechwyt na nim).
    try { el.mainReport.setPointerCapture(state.pointerId); } catch (error) { reportError('reports:linia 422', error, { silent: true }); }
    if (state.touch && navigator.vibrate) navigator.vibrate(20);
  };
  state.mainReportReorderState = state;
  if (isMouse) {
    event.preventDefault();
    activate();
    return;
  }
  source.classList.add('main-report-row-armed');
  state.timer = window.setTimeout(activate, 450);
}

export function handleMainReportPointerMove(event) {
  const state = state.mainReportReorderState;
  if (!state || event.pointerId !== state.pointerId) return;
  if (!state.active) {
    if (Math.hypot(event.clientX - state.startX, event.clientY - state.startY) > 10) clearMainReportReorderState();
    return;
  }

  event.preventDefault();
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-main-report-key]');
  if (!target || target === state.source || target.parentElement !== state.source.parentElement) return;
  const targetRect = target.getBoundingClientRect();
  const insertAfter = event.clientY > targetRect.top + targetRect.height / 2;
  target.parentElement.insertBefore(state.source, insertAfter ? target.nextSibling : target);
}

export function handleMainReportPointerEnd(event) {
  const state = state.mainReportReorderState;
  if (!state || event.pointerId !== state.pointerId) return;
  const wasActive = state.active;
  const moved = wasActive && Array.from(state.source.parentElement.children).indexOf(state.source) !== state.startOrder;
  if (moved) saveVisibleMainReportOrder();
  clearMainReportReorderState();
  if (wasActive) renderMainReport();
  if (moved) showMessage('Zapisano nową kolejność kafelków raportu głównego.');
}

export function renderSummary() {
  const currentMonth = monthKey(todayISO());
  const monthEntries = state.allEntries.filter(entry => monthKey(entry.entryDate) === currentMonth);
  const monthSummary = summarize(monthEntries);
  const payoutSummary = summarize(monthEntries.filter(isFirmEntry));
  const setText = (node, text) => { if (node) node.textContent = text; };
  const setAmount = (node, value, signed = false) => {
    if (!node) return;
    node.textContent = (signed && value > 0 ? '+' : '') + formatMoney(value);
    node.classList.toggle('amount-income', signed && value >= 0);
    node.classList.toggle('amount-expense', signed && value < 0);
  };

  setAmount(el.monthBalance, monthSummary.balance, true);
  const monthCard = el.monthBalance?.closest?.('.month-start-card');
  if (monthCard) {
    monthCard.classList.toggle('balance-positive', monthSummary.balance > 0);
    monthCard.classList.toggle('balance-negative', monthSummary.balance < 0);
  }
  setText(el.monthDetails, new Intl.DateTimeFormat('pl-PL', { month: 'long', year: 'numeric' }).format(new Date(currentMonth + '-15T12:00:00')));
  setAmount(el.allBalance, payoutSummary.balance, true);
  setText(el.allDetails, 'na czysto');
  setAmount(el.startIncome, monthSummary.income);
  if (el.startIncome) el.startIncome.classList.toggle('amount-income', monthSummary.income > 0);
  setAmount(el.startExpense, monthSummary.expense);
  if (el.startExpense) el.startExpense.classList.toggle('amount-expense', monthSummary.expense > 0);
  renderRecentEntries();
}

// 3.0: skrót „Ostatnie 3 wpisy” na ekranie Start (z kwotą i metodą płatności).
export function renderRecentEntries() {
  if (!el.recentEntries) return;
  const recent = state.allEntries.slice()
    .sort((a, b) => String(b.entryDate).localeCompare(String(a.entryDate)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 3);
  el.recentEntries.innerHTML = recent.length
    ? recent.map(entry => {
      const income = entry.entryType === 'przychód';
      const date = String(entry.entryDate || '').slice(8, 10) + '.' + String(entry.entryDate || '').slice(5, 7);
      return '<div class="recent-row"><span class="recent-icon" aria-hidden="true">' + '<svg class="icon" aria-hidden="true"><use href="#i-' + (entry.paymentMethod === 'karta' || entry.paymentMethod === 'blik' ? 'card' : entry.paymentMethod === 'bank' ? 'bank' : 'cash') + '"/></svg>' + '</span>'
        + '<div class="recent-copy"><b>' + escapeHtml(entry.description || entry.category || 'Wpis') + '</b><small>' + escapeHtml(date + ' · ' + (entry.category || 'Inne') + ' · ' + (entry.paymentMethod || 'gotówka')) + '</small></div>'
        + '<strong class="' + (income ? 'amount-income' : 'amount-expense') + '">' + (income ? '+' : '−') + escapeHtml(formatMoney(entry.amount)) + '</strong></div>';
    }).join('')
    : '<div class="empty-state small-empty">Brak wpisów. Dodaj pierwszy przez „Rozpoznaj”.</div>';
}
