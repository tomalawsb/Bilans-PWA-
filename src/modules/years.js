import { CACHED_DATA_YEARS_KEY, DIRTY_DATA_YEARS_KEY, HISTORY_YEARS_KEY, KNOWN_DATA_YEARS_KEY, LAST_ACTIVE_YEAR_KEY } from './config.js?v=3.0-2212261725';
import { el } from './dom.js?v=3.0-2212261725';
import { reloadEntries } from './form.js?v=3.0-2212261725';
import { renderHistoryYearFilters } from './history.js?v=3.0-2212261725';
import { WEEKDAYS } from './namedays.js?v=3.0-2212261725';
import { dataYearDirtyGenerations, state } from './state.js?v=3.0-2212261725';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2212261725';
import { reportError, showMessage } from './ui-common.js?v=3.0-2212261725';

export function todayISO() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function getWeekday(dateISO) {
  const date = new Date(`${dateISO}T12:00:00`);
  return WEEKDAYS[date.getDay()] ?? '';
}

export function monthKey(dateISO) {
  return String(dateISO || '').slice(0, 7);
}

export function normalizeDataYear(value) {
  const year = String(value ?? '').trim();
  return /^(19|20|21)\d{2}$/.test(year) ? year : '';
}

function readYearSet(key, fallback = []) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    const source = Array.isArray(parsed) ? parsed : [];
    const years = source.map(normalizeDataYear).filter(Boolean);
    return new Set(years.length ? years : fallback.map(normalizeDataYear).filter(Boolean));
  } catch (_) {
    return new Set(fallback.map(normalizeDataYear).filter(Boolean));
  }
}

function writeYearSet(key, values) {
  const years = Array.from(values || [])
    .map(normalizeDataYear)
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a));
  try { localStorage.setItem(key, JSON.stringify(years)); } catch (error) { reportError('years:writeYearSet', error, { silent: true }); }
  return new Set(years);
}

export function getSelectedHistoryYears() {
  return readYearSet(HISTORY_YEARS_KEY, [todayISO().slice(0, 4)]);
}

export function saveSelectedHistoryYears(values) {
  return writeYearSet(HISTORY_YEARS_KEY, values);
}

export function applyCalendarYearRollover() {
  const currentYear = todayISO().slice(0, 4);
  let lastActiveYear = '';
  try { lastActiveYear = normalizeDataYear(localStorage.getItem(LAST_ACTIVE_YEAR_KEY)); } catch (error) { reportError('years:applyCalendarYearRollover', error, { silent: true }); }
  if (lastActiveYear && lastActiveYear !== currentYear) {
    saveSelectedHistoryYears([currentYear]);
  }
  try { localStorage.setItem(LAST_ACTIVE_YEAR_KEY, currentYear); } catch (error) { reportError('years:applyCalendarYearRollover', error, { silent: true }); }
  return Boolean(lastActiveYear && lastActiveYear !== currentYear);
}

export async function handlePossibleYearRollover() {
  if (!applyCalendarYearRollover() || !state.db) return;
  const today = todayISO();
  state.reportMonth = today.slice(0, 7);
  state.calendarMonth = state.reportMonth;
  state.calendarYear = Number(today.slice(0, 4));
  state.selectedCalendarDate = today;
  if (el.reportMonth) el.reportMonth.value = state.reportMonth;
  if (el.filterFrom) el.filterFrom.value = '';
  if (el.filterTo) el.filterTo.value = '';
  renderHistoryYearFilters();
  await reloadEntries();
  scheduleDropboxAutoSync({ delay: 250, reason: 'calendar-year-rollover' });
  showMessage(`Rozpoczął się rok ${state.calendarYear}. Utworzono nowy bieżący okres, a starsze lata możesz dołączyć w Historii.`);
}

export function getKnownDataYears() {
  return readYearSet(KNOWN_DATA_YEARS_KEY, [todayISO().slice(0, 4)]);
}

export function registerKnownDataYears(values) {
  const merged = new Set([...getKnownDataYears(), ...(values || [])]);
  merged.add(todayISO().slice(0, 4));
  state.availableDataYears = writeYearSet(KNOWN_DATA_YEARS_KEY, merged);
  return state.availableDataYears;
}

export function getCachedDataYears() {
  return readYearSet(CACHED_DATA_YEARS_KEY, []);
}

export function markDataYearsCached(values) {
  return writeYearSet(CACHED_DATA_YEARS_KEY, new Set([...getCachedDataYears(), ...(values || [])]));
}

export function getDirtyDataYears() {
  return readYearSet(DIRTY_DATA_YEARS_KEY, []);
}

export function markDataYearDirty(value) {
  const year = normalizeDataYear(value);
  if (!year) return;
  dataYearDirtyGenerations.set(year, (dataYearDirtyGenerations.get(year) || 0) + 1);
  registerKnownDataYears([year]);
  markDataYearsCached([year]);
  writeYearSet(DIRTY_DATA_YEARS_KEY, new Set([...getDirtyDataYears(), year]));
}

export function clearDirtyDataYears(values = []) {
  const cleared = new Set(Array.from(values || []).map(normalizeDataYear).filter(Boolean));
  writeYearSet(DIRTY_DATA_YEARS_KEY, new Set([...getDirtyDataYears()].filter(year => !cleared.has(year))));
}

export function getRequiredLoadedYears() {
  const years = getSelectedHistoryYears();
  years.add(todayISO().slice(0, 4));
  years.add(normalizeDataYear((el.reportMonth?.value || state.reportMonth).slice(0, 4)));
  years.add(normalizeDataYear(state.calendarMonth.slice(0, 4)));
  years.add(normalizeDataYear(state.calendarYear));
  return new Set([...years].filter(Boolean));
}