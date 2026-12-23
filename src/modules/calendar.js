import { formatScope } from './config.js?v=3.0-2312260933';
import { el } from './dom.js?v=3.0-2312260933';
import { downloadDropboxYear, getStorageMode, hasDropboxConnection } from './dropbox.js?v=3.0-2312260933';
import { reloadEntries } from './form.js?v=3.0-2312260933';
import { renderHistoryYearFilters } from './history.js?v=3.0-2312260933';
import { formatMoney } from './money.js?v=3.0-2312260933';
import { summarize, summarizePayout } from './reports.js?v=3.0-2312260933';
import { state } from './state.js?v=3.0-2312260933';
import { escapeHtml, isNetworkAvailable, showMessage } from './ui-common.js?v=3.0-2312260933';
import { getCachedDataYears, getSelectedHistoryYears, markDataYearsCached, normalizeDataYear, saveSelectedHistoryYears, todayISO } from './years.js?v=3.0-2312260933';

export const CALENDAR_MONTHS_PL = [
  'styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec',
  'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'
];

export function splitMonthKey(value) {
  const [year, month] = String(value || todayISO().slice(0, 7)).split('-').map(Number);
  return {
    year: Number.isFinite(year) ? year : Number(todayISO().slice(0, 4)),
    monthIndex: Number.isFinite(month) ? Math.max(0, Math.min(11, month - 1)) : Number(todayISO().slice(5, 7)) - 1
  };
}

export function buildMonthKey(year, monthIndex) {
  const date = new Date(year, monthIndex, 1, 12, 0, 0);
  const fixedYear = date.getFullYear();
  const fixedMonth = String(date.getMonth() + 1).padStart(2, '0');
  return `${fixedYear}-${fixedMonth}`;
}

export async function ensureDataYearAvailable(year, context = 'dane') {
  const normalizedYear = normalizeDataYear(year);
  if (!normalizedYear) return false;
  if (getCachedDataYears().has(normalizedYear)) return true;

  if (getStorageMode() !== 'dropbox') {
    markDataYearsCached([normalizedYear]);
    return true;
  }

  if (hasDropboxConnection() && isNetworkAvailable()) {
    await downloadDropboxYear(normalizedYear, { silent: true });
    if (getCachedDataYears().has(normalizedYear)) return true;
    showMessage(`W Dropboxie nie znaleziono danych dla roku ${normalizedYear}. ${context} pozostaje bez zmian.`, 'error');
    return false;
  }

  showMessage(`Rok ${normalizedYear} nie jest zapisany na tym urządzeniu. Połącz internet, aby otworzyć ${context}.`, 'error');
  return false;
}

export async function shiftCalendarMonth(offset) {
  const { year, monthIndex } = splitMonthKey(state.calendarMonth);
  const previousMonth = state.calendarMonth;
  const nextMonth = buildMonthKey(year, monthIndex + offset);
  state.calendarMonth = nextMonth;
  const ready = await ensureDataYearAvailable(nextMonth.slice(0, 4), 'kalendarz');
  if (!ready) {
    state.calendarMonth = previousMonth;
    return;
  }
  state.selectedCalendarDate = '';
  await reloadEntries();
  renderCalendar();
}

export function entriesForDate(dateISO) {
  return state.allEntries.filter(entry => entry.entryDate === dateISO);
}

export function entriesForYear(year) {
  const prefix = `${year}-`;
  return state.allEntries.filter(entry => String(entry.entryDate || '').startsWith(prefix));
}

export function summarizeDayActivity(entries) {
  const summary = summarize(entries);
  return {
    ...summary,
    count: entries.length,
    activity: summary.income + summary.expense
  };
}

export function getHeatLevel(activity, maxActivity) {
  if (!activity || !maxActivity) return 0;
  const ratio = activity / maxActivity;
  if (ratio >= 0.8) return 5;
  if (ratio >= 0.6) return 4;
  if (ratio >= 0.4) return 3;
  if (ratio >= 0.2) return 2;
  return 1;
}

export function getHeatTone(dayData) {
  const income = Number(dayData?.income || 0);
  const expense = Number(dayData?.expense || 0);
  if (!dayData?.count || (!income && !expense)) return 'neutral';
  if (income > 0 && expense <= 0) return 'income';
  if (expense > 0 && income <= 0) return 'expense';
  return income >= expense ? 'income' : 'expense';
}

export function getHeatValueForTone(dayData, tone) {
  if (tone === 'income') return Number(dayData?.income || 0);
  if (tone === 'expense') return Number(dayData?.expense || 0);
  return Number(dayData?.activity || 0);
}

function renderCalendarDayDetails(dayEntries) {
  if (!el.calendarDayDetails) return;

  if (!state.selectedCalendarDate) {
    el.calendarDayDetails.innerHTML = '<div class="empty-state">Wybierz dzień w kalendarzu, żeby zobaczyć szczegóły.</div>';
    return;
  }

  if (!dayEntries.length) {
    el.calendarDayDetails.innerHTML = `<div class="empty-state">${escapeHtml(state.selectedCalendarDate)} — brak wpisów.</div>`;
    return;
  }

  const summary = summarize(dayEntries);
  const payout = summarizePayout(dayEntries);
  el.calendarDayDetails.innerHTML = `
    <div class="calendar-day-summary">
      <strong>${escapeHtml(state.selectedCalendarDate)}</strong>
      <span>Wpisy: ${dayEntries.length} · Przychody ${formatMoney(summary.income)} · Wydatki ${formatMoney(summary.expense)} · Bilans ${formatMoney(summary.balance)} · Wypłata ${formatMoney(payout.balance)}</span>
    </div>
    <div class="calendar-day-list">
      ${dayEntries.slice(0, 6).map(entry => {
        const sign = entry.entryType === 'przychód' ? '+' : '-';
        const amountClass = entry.entryType === 'przychód' ? 'amount-income' : 'amount-expense';
        return `
          <div class="calendar-day-entry" draggable="true" data-entry-id="${entry.id}" title="Przeciągnij wpis na inny dzień w kalendarzu">
            <span>${escapeHtml(entry.description || entry.category || 'Wpis')}<br><small>${escapeHtml(formatScope(entry.scope))} · ${escapeHtml(entry.category)}</small></span>
            <strong class="${amountClass}">${sign}${formatMoney(entry.amount)}</strong>
            <div class="calendar-entry-actions">
              <button class="secondary" type="button" data-action="edit" data-id="${entry.id}" data-help="Otwiera ten wpis w formularzu edycji.">Edytuj</button>
              <button class="ghost" type="button" data-action="move" data-id="${entry.id}">Przenieś</button>
            </div>
          </div>
        `;
      }).join('')}
      ${dayEntries.length > 6 ? `<small>Pokazano 6 z ${dayEntries.length} wpisów. Pełna lista jest niżej w historii.</small>` : ''}
    </div>
  `;
}

export function renderCalendar() {
  if (!el.calendarGrid) return;

  const today = todayISO();
  const { year, monthIndex } = splitMonthKey(state.calendarMonth);
  const firstDay = new Date(year, monthIndex, 1, 12, 0, 0);
  const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0).getDate();
  const leadingBlanks = (firstDay.getDay() + 6) % 7;
  const monthPrefix = buildMonthKey(year, monthIndex);
  const monthEntries = state.allEntries.filter(entry => entry.entryDate?.startsWith(monthPrefix));
  const monthSummary = summarize(monthEntries);
  const monthPayout = summarizePayout(monthEntries);

  el.calendarMonthLabel.textContent = `${CALENDAR_MONTHS_PL[monthIndex]} ${year}`;
  el.calendarMonthSummary.textContent = `Wpisy: ${monthEntries.length} · Przychody ${formatMoney(monthSummary.income)} · Wydatki ${formatMoney(monthSummary.expense)} · Bilans ${formatMoney(monthSummary.balance)} · Wypłata ${formatMoney(monthPayout.balance)}`;

  const cells = [];
  for (let i = 0; i < leadingBlanks; i += 1) {
    cells.push('<div class="calendar-day is-empty" aria-hidden="true"></div>');
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateISO = `${monthPrefix}-${String(day).padStart(2, '0')}`;
    const dayEntries = entriesForDate(dateISO);
    const daySummary = summarize(dayEntries);
    const hasEntries = dayEntries.length > 0;
    const isToday = dateISO === today;
    const isSelected = dateISO === state.selectedCalendarDate;
    const balanceClass = daySummary.balance >= 0 ? 'amount-income' : 'amount-expense';
    const classes = [
      'calendar-day',
      hasEntries ? 'has-entries' : '',
      isToday ? 'is-today' : '',
      isSelected ? 'is-selected' : ''
    ].filter(Boolean).join(' ');

    cells.push(`
      <button class="${classes}" type="button" data-date="${dateISO}" title="Kliknij, aby filtrować. Upuść tutaj wpis, aby zmienić jego datę.">
        <span class="calendar-day-number">${day}</span>
        ${hasEntries ? `
          <span class="calendar-day-count">${dayEntries.length} wpis${dayEntries.length === 1 ? '' : 'y'}</span>
          <strong class="${balanceClass}">${formatMoney(daySummary.balance)}</strong>
        ` : '<span class="calendar-day-empty">—</span>'}
      </button>
    `);
  }

  el.calendarGrid.innerHTML = cells.join('');
  renderCalendarDayDetails(state.selectedCalendarDate ? entriesForDate(state.selectedCalendarDate) : []);
}

export function renderYearCalendar() {
  if (!el.yearCalendarGrid) return;

  const year = Number(state.calendarYear) || Number(todayISO().slice(0, 4));
  const today = todayISO();
  const yearEntries = entriesForYear(year);
  const yearSummary = summarize(yearEntries);
  const yearPayout = summarizePayout(yearEntries);
  const entriesByDate = new Map();
  const activityByDate = new Map();

  yearEntries.forEach(entry => {
    const dateKey = entry.entryDate;
    if (!dateKey) return;
    if (!entriesByDate.has(dateKey)) entriesByDate.set(dateKey, []);
    entriesByDate.get(dateKey).push(entry);
  });

  let maxActivity = 0;
  let maxIncome = 0;
  let maxExpense = 0;
  entriesByDate.forEach((items, dateKey) => {
    const dayActivity = summarizeDayActivity(items);
    activityByDate.set(dateKey, dayActivity);
    if (dayActivity.activity > maxActivity) maxActivity = dayActivity.activity;
    if (dayActivity.income > maxIncome) maxIncome = dayActivity.income;
    if (dayActivity.expense > maxExpense) maxExpense = dayActivity.expense;
  });

  el.yearCalendarLabel.textContent = `Rok ${year}`;
  el.yearCalendarSummary.textContent = `Wpisy: ${yearEntries.length} · Przychody ${formatMoney(yearSummary.income)} · Wydatki ${formatMoney(yearSummary.expense)} · Bilans ${formatMoney(yearSummary.balance)} · Wypłata ${formatMoney(yearPayout.balance)}`;

  const monthsHtml = CALENDAR_MONTHS_PL.map((monthName, monthIndex) => {
    const monthPrefix = buildMonthKey(year, monthIndex);
    const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0).getDate();
    const firstDay = new Date(year, monthIndex, 1, 12, 0, 0);
    const leadingBlanks = (firstDay.getDay() + 6) % 7;
    const monthEntries = yearEntries.filter(entry => entry.entryDate?.startsWith(monthPrefix));
    const monthSummary = summarize(monthEntries);
    const monthPayout = summarizePayout(monthEntries);
    const monthBalanceClass = monthSummary.balance >= 0 ? 'amount-income' : 'amount-expense';

    const dayCells = [];
    for (let i = 0; i < leadingBlanks; i += 1) {
      dayCells.push('<span class="year-day is-empty" aria-hidden="true"></span>');
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateISO = `${monthPrefix}-${String(day).padStart(2, '0')}`;
      const dayData = activityByDate.get(dateISO) || { income: 0, expense: 0, balance: 0, count: 0, activity: 0 };
      const heatTone = getHeatTone(dayData);
      const heatValue = getHeatValueForTone(dayData, heatTone);
      const heatMax = heatTone === 'income' ? maxIncome : heatTone === 'expense' ? maxExpense : maxActivity;
      const heatLevel = getHeatLevel(heatValue, heatMax);
      const isToday = dateISO === today;
      const isSelected = dateISO === state.selectedCalendarDate;
      const title = `${dateISO}\nWpisy: ${dayData.count}\nPrzychody: ${formatMoney(dayData.income)}\nWydatki: ${formatMoney(dayData.expense)}\nBilans: ${formatMoney(dayData.balance)}`;
      const classes = [
        'year-day',
        `heat-level-${heatLevel}`,
        `heat-tone-${heatTone}`,
        dayData.count ? 'has-entries' : '',
        isToday ? 'is-today' : '',
        isSelected ? 'is-selected' : ''
      ].filter(Boolean).join(' ');

      dayCells.push(`<button class="${classes}" type="button" data-date="${dateISO}" title="${escapeHtml(title)}"><span>${day}</span></button>`);
    }

    return `
      <article class="year-month-card">
        <div class="year-month-head">
          <strong>${escapeHtml(monthName)}</strong>
          <span class="${monthBalanceClass}">${formatMoney(monthSummary.balance)}</span>
        </div>
        <small>Wpisy: ${monthEntries.length} · Obrót ${formatMoney(monthSummary.income + monthSummary.expense)} · Wypłata ${formatMoney(monthPayout.balance)}</small>
        <div class="mini-weekdays" aria-hidden="true"><span>P</span><span>W</span><span>Ś</span><span>C</span><span>P</span><span>S</span><span>N</span></div>
        <div class="year-month-days">${dayCells.join('')}</div>
      </article>
    `;
  }).join('');

  el.yearCalendarGrid.innerHTML = monthsHtml;
  renderYearTopDays(activityByDate);
}

function renderYearTopDays(activityByDate) {
  if (!el.yearTopDays) return;

  const rows = Array.from(activityByDate.entries())
    .map(([dateISO, data]) => ({ dateISO, ...data }))
    .filter(row => row.count > 0)
    .sort((a, b) => b.activity - a.activity)
    .slice(0, 8);

  if (!rows.length) {
    el.yearTopDays.innerHTML = '<div class="empty-state">Brak wpisów w wybranym roku.</div>';
    return;
  }

  el.yearTopDays.innerHTML = `
    <div class="year-top-title">Największy obrót w roku</div>
    <div class="year-top-list">
      ${rows.map(row => `
        <button class="year-top-row" type="button" data-date="${row.dateISO}">
          <span><strong>${escapeHtml(row.dateISO)}</strong><br><small>${row.count} wpis${row.count === 1 ? '' : 'ów'}</small></span>
          <span>Obrót ${formatMoney(row.activity)}<br><small>Bilans ${formatMoney(row.balance)}</small></span>
        </button>
      `).join('')}
    </div>
  `;
}

export async function shiftCalendarYear(offset) {
  const previousYear = state.calendarYear;
  const nextYear = (Number(state.calendarYear) || Number(todayISO().slice(0, 4))) + offset;
  state.calendarYear = nextYear;
  const ready = await ensureDataYearAvailable(nextYear, 'kalendarz roczny');
  if (!ready) {
    state.calendarYear = previousYear;
    return;
  }
  state.selectedCalendarDate = '';
  await reloadEntries();
  renderYearCalendar();
}

export async function selectCalendarDate(dateISO) {
  const year = normalizeDataYear(String(dateISO || '').slice(0, 4));
  if (!await ensureDataYearAvailable(year, 'wybrany dzień')) return;
  const selectedYears = getSelectedHistoryYears();
  if (!selectedYears.has(year)) {
    selectedYears.add(year);
    saveSelectedHistoryYears(selectedYears);
    renderHistoryYearFilters();
  }
  state.selectedCalendarDate = dateISO;
  state.calendarMonth = dateISO.slice(0, 7);
  state.calendarYear = Number(dateISO.slice(0, 4));
  el.filterFrom.value = dateISO;
  el.filterTo.value = dateISO;
  await reloadEntries();
  showMessage(`Pokazuję wpisy z dnia ${dateISO}.`);
}