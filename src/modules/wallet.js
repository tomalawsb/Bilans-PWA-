import { safeJsonParseLocalStorage, setJsonLocalStorage } from './storage.js?v=3.0-2312260913';
import { categoryKey, getCustomCategoriesUpdatedAt, isKnownCategory, refreshCategorySelects, renderCustomCategoriesList, sanitizeCategoryName, saveCustomCategories, uniqueCategoryList } from './categories.js?v=3.0-2312260913';
import { CATEGORIES, LEGACY_WALLET_MONTHS_KEY, WALLET_STATE_KEY, WALLET_YEAR_SUMMARIES_KEY } from './config.js?v=3.0-2312260913';
import { getEntriesForYears } from './db.js?v=3.0-2312260913';
import { el } from './dom.js?v=3.0-2312260913';
import { parseDateTimeMs } from './entry-meta.js?v=3.0-2312260913';
import { formatMoney } from './money.js?v=3.0-2312260913';
import { parseLooseAmount } from './parser.js?v=3.0-2312260913';
import { DEFAULT_MAIN_REPORT_SETTINGS, getMainReportSettings, normalizeMainReportTileOrder, renderMainReportSettings, saveMainReportSettings } from './reports.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2312260913';
import { confirmDialog, escapeHtml, reportError, showMessage } from './ui-common.js?v=3.0-2312260913';
import { activeAnchor, addAnchor, addMove, anchorKey, balanceFrom, cashEntriesAfterAnchor, cashFlowInRange, computeWalletBalance, isCashPayment, localDateOf, makeAnchor, makeMove, mergeWalletStates, movesAfterAnchor, normalizeWalletState, removeWalletItem, sumCash, sumMoves } from './wallet-calc.js?v=3.0-2312260913';
import { getCachedDataYears, getDirtyDataYears, normalizeDataYear, registerKnownDataYears, todayISO } from './years.js?v=3.0-2312260913';

export { isCashPayment };

function parseMoneyInputValue(raw) {
  const source = String(raw ?? '').trim();
  const sign = /^\s*[-−]/.test(source) ? -1 : 1;
  const value = parseLooseAmount(source.replace(/^\s*[-−]/, ''));
  return Number.isFinite(value) ? Math.round(value * sign * 100) / 100 : NaN;
}

function legacyWalletState() {
  try {
    const months = safeJsonParseLocalStorage(LEGACY_WALLET_MONTHS_KEY, {});
    if (!months || typeof months !== 'object' || Array.isArray(months)) return null;
    const month = Object.keys(months).filter(key => /^20\d{2}-\d{2}$/.test(key)).sort().at(-1);
    if (!month) return null;
    const record = months[month] || {};
    return normalizeWalletState({
      initialBalance: record.initialBalance ?? record.initial_balance ?? 0,
      adjustment: record.adjustment ?? record.korekta ?? 0,
      baselineAt: `${month}-01T00:00:00`,
      configured: true,
      updatedAt: record.updatedAt || record.updated_at
    });
  } catch (error) {
    reportError('portfel: stary format', error, { silent: true });
    return null;
  }
}

// Stan portfela (3.0): punkty „Ustaw stan”, ruchy bankomat/bank. Starszy stan v2 jest migrowany przy odczycie.
export function getWalletState() {
  const saved = safeJsonParseLocalStorage(WALLET_STATE_KEY, null);
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    const normalized = normalizeWalletState(saved);
    if (saved.version !== normalized.version) saveWalletState(normalized, { skipSync: true, preserveTimestamp: true });
    return normalized;
  }

  const migrated = legacyWalletState();
  if (migrated) saveWalletState(migrated);
  return migrated || normalizeWalletState();
}

function saveWalletState(walletState, options = {}) {
  const normalized = normalizeWalletState({
    ...walletState,
    updatedAt: options.preserveTimestamp && walletState?.updatedAt ? walletState.updatedAt : new Date().toISOString()
  });
  setJsonLocalStorage(WALLET_STATE_KEY, normalized);
  if (!options.skipSync) scheduleDropboxAutoSync();
  return normalized;
}

export function getWalletYearSummaries() {
  const parsed = safeJsonParseLocalStorage(WALLET_YEAR_SUMMARIES_KEY, {});
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
}

function saveWalletYearSummaries(summaries) {
  const safe = summaries && typeof summaries === 'object' && !Array.isArray(summaries) ? summaries : {};
  setJsonLocalStorage(WALLET_YEAR_SUMMARIES_KEY, safe);
  return safe;
}

export function importWalletYearSummaries(payload, replace = false) {
  const incoming = payload?.walletYearSummaries || payload?.wallet_year_summaries;
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return;
  const merged = replace ? {} : { ...getWalletYearSummaries() };
  const replacementTime = replace ? new Date().toISOString() : '';
  for (const [rawYear, rawSummary] of Object.entries(incoming)) {
    const year = normalizeDataYear(rawYear);
    if (!year || !rawSummary || typeof rawSummary !== 'object') continue;
    const current = merged[year];
    const incomingTime = Date.parse(rawSummary.updatedAt || '') || 0;
    const currentTime = Date.parse(current?.updatedAt || '') || 0;
    if (replace || !current || incomingTime >= currentTime) {
      merged[year] = replace ? { ...rawSummary, updatedAt: replacementTime } : rawSummary;
    }
  }
  saveWalletYearSummaries(merged);
}

// Podsumowania gotówki na rok liczone względem AKTUALNEGO punktu „Ustaw stan” (klucz anchorKey).
// Odświeżamy lata zmienione, brakujące i policzone dla innego punktu odniesienia.
export async function refreshWalletYearSummariesFromDatabase(years = null) {
  const walletState = getWalletState();
  const anchor = activeAnchor(walletState);
  const key = anchorKey(anchor);
  const cachedYears = getCachedDataYears();
  if (!cachedYears.size) return getWalletYearSummaries();
  const currentSummaries = getWalletYearSummaries();
  const requestedYears = years === null
    ? new Set([
        ...getDirtyDataYears(),
        ...[...cachedYears].filter(year => !currentSummaries[year] || currentSummaries[year].anchorKey !== key)
      ])
    : new Set(Array.from(years || []).map(normalizeDataYear).filter(Boolean));
  const yearsToRefresh = new Set([...requestedYears].filter(year => cachedYears.has(year)));
  if (!yearsToRefresh.size) return currentSummaries;
  const relevantYears = new Set([...yearsToRefresh].filter(year => anchor && year >= anchor.date.slice(0, 4)));
  const entries = relevantYears.size ? await getEntriesForYears(relevantYears) : [];
  const next = { ...currentSummaries };
  const now = new Date().toISOString();
  for (const year of yearsToRefresh) {
    const yearEntries = relevantYears.has(year) ? entries.filter(entry => String(entry.entryDate || '').startsWith(`${year}-`)) : [];
    const counted = cashEntriesAfterAnchor(yearEntries, anchor);
    const summary = sumCash(counted);
    next[year] = { cashIncome: summary.income, cashExpense: summary.expense, count: counted.length, anchorKey: key, updatedAt: now };
  }
  return saveWalletYearSummaries(next);
}

export function importWalletStateFromPayload(payload, replace = false) {
  let incoming = payload?.walletState || payload?.wallet_state || null;

  // Starsze kopie przechowywały osobny portfel dla każdego miesiąca. Bierzemy
  // ostatni zapis jako punkt startowy i od tej chwili prowadzimy już jeden stan.
  if (!incoming) {
    const months = payload?.walletMonths || payload?.wallet_months;
    if (months && typeof months === 'object' && !Array.isArray(months)) {
      const month = Object.keys(months).filter(key => /^20\d{2}-\d{2}$/.test(key)).sort().at(-1);
      if (month) {
        const record = months[month] || {};
        incoming = {
          initialBalance: record.initialBalance ?? record.initial_balance ?? 0,
          adjustment: record.adjustment ?? record.korekta ?? 0,
          baselineAt: `${month}-01T00:00:00`,
          configured: true,
          updatedAt: record.updatedAt || record.updated_at
        };
      }
    }
  }

  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return;
  const next = normalizeWalletState(incoming);
  const current = getWalletState();
  if (replace || !current.configured) {
    saveWalletState(next, { skipSync: true, preserveTimestamp: !replace });
    return;
  }
  // 3.0: scalanie list korekt i ruchów (usunięte na jednym urządzeniu pozostają usunięte).
  saveWalletState(mergeWalletStates(current, next), { skipSync: true, preserveTimestamp: true });
}

export function importCustomCategoriesFromPayload(payload, replace = false) {
  const incoming = Array.isArray(payload?.customCategories)
    ? payload.customCategories
    : Array.isArray(payload?.custom_categories)
      ? payload.custom_categories
      : null;
  if (incoming) {
    const incomingUpdatedAt = String(payload?.customCategoriesUpdatedAt || payload?.custom_categories_updated_at || '');
    const currentUpdatedAt = getCustomCategoriesUpdatedAt();
    const incomingIsAuthoritative = replace
      || (parseDateTimeMs(incomingUpdatedAt) && parseDateTimeMs(incomingUpdatedAt) >= parseDateTimeMs(currentUpdatedAt));
    const next = incomingIsAuthoritative ? [] : [...state.customCategories];
    const defaultKeys = new Set(CATEGORIES.map(categoryKey));
    const seen = new Set(next.map(categoryKey));
    for (const item of incoming) {
      const name = sanitizeCategoryName(item);
      const key = categoryKey(name);
      if (name && key && !defaultKeys.has(key) && !seen.has(key)) {
        next.push(name);
        seen.add(key);
      }
    }
    if (incomingIsAuthoritative || !incomingUpdatedAt || !currentUpdatedAt) {
      saveCustomCategories(next, {
        skipSync: true,
        preserveTimestamp: Boolean(incomingUpdatedAt) && !replace,
        updatedAt: replace ? '' : incomingUpdatedAt
      });
    }
  }

  const importedSettings = payload?.mainReportSettings || payload?.main_report_settings || null;
  if (importedSettings && typeof importedSettings === 'object') {
    const currentSettings = replace ? structuredClone(DEFAULT_MAIN_REPORT_SETTINGS) : getMainReportSettings();
    const incomingTime = Date.parse(importedSettings.updatedAt || '') || 0;
    const currentTime = Date.parse(currentSettings.updatedAt || '') || 0;
    if (replace || incomingTime >= currentTime) {
      const categoryRows = uniqueCategoryList(Array.isArray(importedSettings.categoryRows) ? importedSettings.categoryRows : [])
        .filter(category => isKnownCategory(category));
      const nextSettings = {
        ...currentSettings,
        rows: importedSettings.rows && typeof importedSettings.rows === 'object'
          ? { ...DEFAULT_MAIN_REPORT_SETTINGS.rows, ...Object.fromEntries(Object.entries(importedSettings.rows).map(([key, value]) => [key, Boolean(value)])) }
          : currentSettings.rows,
        categoryRows,
        tileOrder: normalizeMainReportTileOrder(importedSettings.tileOrder || importedSettings.order, categoryRows),
        updatedAt: replace ? new Date().toISOString() : (importedSettings.updatedAt || currentSettings.updatedAt)
      };
      saveMainReportSettings(nextSettings, { skipSync: true, preserveTimestamp: !replace });
    }
  }

  const importedYears = payload?.dataYears || payload?.data_years || payload?.years || [];
  if (Array.isArray(importedYears)) registerKnownDataYears(importedYears);

  refreshCategorySelects();
  renderCustomCategoriesList();
  renderMainReportSettings();
}


// ---------- obliczenia i widok ----------
function summarizeWallet() {
  const walletState = getWalletState();
  const anchor = activeAnchor(walletState);
  const key = anchorKey(anchor);
  const summaries = Object.values(getWalletYearSummaries()).filter(summary => summary && summary.anchorKey === key);
  const cash = summaries.reduce((sum, item) => ({ income: sum.income + (Number(item.cashIncome) || 0), expense: sum.expense + (Number(item.cashExpense) || 0) }), { income: 0, expense: 0 });
  const moves = sumMoves(movesAfterAnchor(walletState.moves, anchor));
  return { ...walletState, ...balanceFrom(walletState, anchor, { income: Math.round(cash.income * 100) / 100, expense: Math.round(cash.expense * 100) / 100 }, moves) };
}

export function getWalletBalance() {
  return summarizeWallet().balance;
}

const formatDatePl = date => (/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? date.split('-').reverse().join('.') : String(date || ''));
const signed = value => (value > 0 ? '+' : value < 0 ? '−' : '') + formatMoney(Math.abs(value));

let lastFlowRange = null;

// range (opcjonalnie): okres z zakładki Raporty – do wiersza „ruch gotówki w okresie”.
export function renderWalletReport(range = lastFlowRange) {
  if (range) lastFlowRange = range;
  const summary = summarizeWallet();

  if (el.startWalletBalance) {
    el.startWalletBalance.textContent = summary.configured ? formatMoney(summary.balance) : 'Ustaw stan';
    el.startWalletBalance.classList.toggle('amount-expense', summary.configured && summary.balance < 0);
    el.startWalletBalance.classList.toggle('wallet-unset-cta', !summary.configured);
  }
  if (el.startWalletDetails) {
    el.startWalletDetails.textContent = summary.configured ? 'Ciągły · gotówka' : 'Gotówka · dotknij';
  }

  if (!el.walletReport) return;
  const anchor = summary.anchor;
  const flowRange = lastFlowRange || { from: todayISO().slice(0, 7) + '-01', to: todayISO().slice(0, 7) + '-31', inLabel: 'w tym miesiącu' };
  const flow = cashFlowInRange(state.allEntries, summary.moves, flowRange);
  const history = [
    ...summary.anchors.map(item => ({ kind: 'anchor', date: item.date, sort: item.date + (item.at || item.createdAt), item })),
    ...summary.moves.map(item => ({ kind: 'move', date: item.date, sort: item.date + item.at, item }))
  ].sort((a, b) => b.sort.localeCompare(a.sort));

  const historyHtml = history.length ? history.map(({ kind, item }) => {
    if (kind === 'anchor') {
      const diff = item.difference === null ? (item.legacy ? 'stan początkowy (z wcześniejszej wersji)' : 'pierwsze ustawienie') : 'korekta ' + signed(item.difference);
      const active = anchor && item.id === anchor.id;
      return '<div class="wallet-history-row"><div><b>' + escapeHtml(formatDatePl(item.date)) + ' · Ustaw stan: ' + escapeHtml(formatMoney(item.amount)) + '</b>'
        + '<small>' + escapeHtml(diff + (item.computed !== null ? ' (wyliczone było ' + formatMoney(item.computed) + ')' : '') + (active ? ' · obowiązuje' : '')) + '</small></div>'
        + '<button type="button" class="ghost small-button" data-wallet-action="remove" data-id="' + escapeHtml(item.id) + '" data-kind="anchor">' + (active ? 'Cofnij' : 'Usuń') + '</button></div>';
    }
    const label = item.kind === 'wplata' ? 'Wpłata do banku' : 'Wypłata z bankomatu';
    return '<div class="wallet-history-row"><div><b>' + escapeHtml(formatDatePl(item.date)) + ' · ' + label + ': <span class="' + (item.kind === 'wplata' ? 'amount-expense' : 'amount-income') + '">' + (item.kind === 'wplata' ? '−' : '+') + escapeHtml(formatMoney(item.amount)) + '</span></b>'
      + (item.note ? '<small>' + escapeHtml(item.note) + '</small>' : '') + '</div>'
      + '<button type="button" class="ghost small-button" data-wallet-action="remove" data-id="' + escapeHtml(item.id) + '" data-kind="move">Usuń</button></div>';
  }).join('') : '<div class="empty-state small-empty">Brak korekt i ruchów gotówki.</div>';

  el.walletReport.innerHTML = `
    <div class="wallet-now-row">
      <span class="report-label">W portfelu teraz</span>
      <strong id="walletNowValue" class="wallet-now-value${summary.balance < 0 ? ' amount-expense' : ''}">${summary.configured ? formatMoney(summary.balance) : '—'}</strong>
    </div>
    <p class="wallet-note">${summary.configured
      ? 'Stan ciągły – niezależny od wybranego okresu · od ' + escapeHtml(formatDatePl(anchor.date)) + ' · gotówka i wpisy bez podanej płatności'
      : 'Kliknij „Ustaw stan” i wpisz, ile masz teraz w portfelu. Dalej program liczy sam.'}</p>
    <div class="wallet-flow">${escapeHtml(flowRange.inLabel ? flowRange.inLabel.charAt(0).toUpperCase() + flowRange.inLabel.slice(1) : 'W okresie')}: <b class="amount-income">+${escapeHtml(formatMoney(flow.inflow))}</b> weszło · <b class="amount-expense">−${escapeHtml(formatMoney(flow.outflow))}</b> wyszło</div>
    <details class="wallet-history"><summary>Historia korekt i ruchów gotówki (${history.length})</summary>${historyHtml}</details>
  `;
}

function walletDialog(id) {
  const dialog = document.getElementById(id);
  if (!dialog) throw new Error('Brak okna ' + id);
  return dialog;
}

function waitForDialog(dialog) {
  return new Promise(resolve => {
    dialog.returnValue = 'cancel';
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true });
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
  });
}

// Stan wyliczony na koniec dnia „date” – z wpisów wszystkich lat od punktu odniesienia (zapisanych na urządzeniu).
async function computeBalanceOn(walletState, date) {
  const anchor = activeAnchor(walletState);
  if (!anchor) return null;
  const years = [...getCachedDataYears()].filter(year => year >= anchor.date.slice(0, 4) && year <= date.slice(0, 4));
  const entries = years.length ? await getEntriesForYears(new Set(years)) : [];
  return computeWalletBalance(walletState, entries, { until: date }).balance;
}

async function refreshAfterWalletChange(message) {
  await refreshWalletYearSummariesFromDatabase([...getCachedDataYears()]);
  renderWalletReport();
  scheduleDropboxAutoSync();
  if (message) showMessage(message);
}

// „Ustaw stan”: „Teraz mam w portfelu X zł” + data. Program liczy różnicę i zapisuje ją w historii korekt.
export async function openWalletSetDialog() {
  const dialog = walletDialog('walletSetDialog');
  const amountInput = document.getElementById('walletTargetInput');
  const dateInput = document.getElementById('walletTargetDate');
  const info = document.getElementById('walletSetInfo');
  const current = summarizeWallet();
  amountInput.value = current.configured ? String(current.balance).replace('.', ',') : '';
  dateInput.value = todayISO();
  dateInput.max = todayISO();
  if (info) info.textContent = current.configured ? 'Wyliczony stan: ' + formatMoney(current.balance) + '. Wpisz, ile faktycznie masz – różnica zapisze się jako korekta (nie zmienia przychodów ani wydatków).' : 'Pierwsze ustawienie: od tego dnia program sam dolicza gotówkę.';
  window.setTimeout(() => { amountInput.focus(); amountInput.select?.(); }, 30);
  if (await waitForDialog(dialog) !== 'ok') return false;
  const amount = parseMoneyInputValue(amountInput.value);
  const date = dateInput.value || todayISO();
  if (!Number.isFinite(amount)) { showMessage('Podaj kwotę, np. 1840 albo 1 840,50.', 'error'); return false; }
  try {
    const walletState = getWalletState();
    const computed = await computeBalanceOn(walletState, date);
    const anchor = makeAnchor({ date, amount, computed, today: todayISO() });
    saveWalletState(addAnchor(walletState, anchor));
    await refreshAfterWalletChange(computed === null
      ? 'Ustawiono stan portfela: ' + formatMoney(amount) + '.'
      : 'Ustawiono stan portfela: ' + formatMoney(amount) + ' (korekta ' + signed(anchor.difference) + ').');
    return true;
  } catch (error) {
    showMessage(error.message || 'Nie udało się ustawić stanu.', 'error');
    return false;
  }
}

// „Bankomat / Bank”: wypłata z bankomatu (portfel +) albo wpłata do banku (portfel −). Nie jest przychodem ani wydatkiem.
export async function openWalletMoveDialog() {
  const dialog = walletDialog('walletMoveDialog');
  const amountInput = document.getElementById('walletMoveAmount');
  const dateInput = document.getElementById('walletMoveDate');
  const noteInput = document.getElementById('walletMoveNote');
  amountInput.value = '';
  noteInput.value = '';
  dateInput.value = todayISO();
  const first = dialog.querySelector('input[name="walletMoveKind"][value="wyplata"]');
  if (first) first.checked = true;
  window.setTimeout(() => amountInput.focus(), 30);
  if (await waitForDialog(dialog) !== 'ok') return false;
  const kind = dialog.querySelector('input[name="walletMoveKind"]:checked')?.value === 'wplata' ? 'wplata' : 'wyplata';
  const amount = Math.abs(parseMoneyInputValue(amountInput.value));
  if (!Number.isFinite(amount) || !amount) { showMessage('Podaj kwotę ruchu gotówki.', 'error'); return false; }
  const move = makeMove({ date: dateInput.value || todayISO(), kind, amount, note: noteInput.value.trim() });
  saveWalletState(addMove(getWalletState(), move));
  await refreshAfterWalletChange((kind === 'wplata' ? 'Wpłata do banku: −' : 'Wypłata z bankomatu: +') + formatMoney(amount) + ' (nie liczy się do przychodów ani wydatków).');
  return true;
}

export async function handleWalletReportClick(event) {
  const button = event.target.closest('[data-wallet-action="remove"]');
  if (!button) return;
  const isAnchor = button.dataset.kind === 'anchor';
  const question = isAnchor ? 'Cofnąć to ustawienie stanu portfela? Obowiązywać będzie poprzednie (jeśli jest).' : 'Usunąć ten ruch gotówki?';
  if (!(await confirmDialog(question, { okLabel: isAnchor ? 'Cofnij' : 'Usuń' }))) return;
  saveWalletState(removeWalletItem(getWalletState(), button.dataset.id));
  await refreshAfterWalletChange(isAnchor ? 'Cofnięto ustawienie stanu.' : 'Usunięto ruch gotówki.');
}

export { localDateOf };
