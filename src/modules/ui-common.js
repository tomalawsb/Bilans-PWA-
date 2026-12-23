import { ERROR_LOG_KEY, safeJsonParseLocalStorage, setJsonLocalStorage } from './storage.js?v=3.0-2312260913';
import { el } from './dom.js?v=3.0-2312260913';
import { getStorageMode, hasDropboxConnection, updateCloudUi } from './dropbox.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2312260913';
import { handlePossibleYearRollover } from './years.js?v=3.0-2312260913';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function formatDateTime(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || '');
  return date.toLocaleString('pl-PL', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

export function formatInventoryAction(action) {
  const value = String(action || '').trim();
  const labels = {
    dodaj_do_magazynu: 'Dodanie do magazynu',
    zdejmij_z_magazynu: 'Zdjęcie z magazynu',
    zwrot_do_magazynu: 'Zwrot do magazynu',
    zwrot_do_sklepu: 'Zwrot do sklepu',
    korekta_reczna: 'Korekta ręczna',
    brak_ruchu: 'Bez ruchu',
    wymaga_sprawdzenia: 'Do ręcznego sprawdzenia',
    zakup: 'Zakup',
    sprzedaz: 'Sprzedaż',
    sprzedaż: 'Sprzedaż'
  };
  return labels[value] || value.replace(/_/g, ' ');
}

export function normalizeInventoryConfidence(value = 0) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric)) return 0;
  const normalized = numeric > 1 ? numeric / 100 : numeric;
  return Math.max(0, Math.min(1, normalized));
}

export function formatInventoryConfidence(value = 0) {
  const normalized = normalizeInventoryConfidence(value);
  return normalized ? `${Math.round(normalized * 100)}%` : '';
}

export function showMessage(text, type = 'success') {
  if (!el.messageBox) return;
  el.messageBox.innerHTML = '<span class="message-text"></span><button type="button" class="message-close" aria-label="Zamknij komunikat">×</button>';
  el.messageBox.querySelector('.message-text').textContent = text;
  el.messageBox.querySelector('.message-close').onclick = () => {
    window.clearTimeout(showMessage.timer);
    el.messageBox.classList.add('hidden');
  };
  el.messageBox.classList.toggle('error', type === 'error');
  el.messageBox.classList.remove('hidden');
  window.clearTimeout(showMessage.timer);
  showMessage.timer = window.setTimeout(() => el.messageBox.classList.add('hidden'), type === 'error' ? 7000 : 4200);
}

export function isNetworkAvailable() {
  return navigator.onLine !== false;
}

function updateNetworkUi() {
  if (!el.networkStatus) return;
  const offline = !isNetworkAvailable();
  el.networkStatus.classList.toggle('hidden', !offline);
  el.networkStatus.textContent = offline ? 'Offline — dane zapisują się lokalnie' : '';
}

export function setupNetworkLifecycle() {
  updateNetworkUi();
  window.addEventListener('offline', () => {
    window.clearTimeout(state.dropboxSyncTimer);
    updateNetworkUi();
    updateCloudUi();
  });
  window.addEventListener('online', () => {
    updateNetworkUi();
    updateCloudUi();
    if (getStorageMode() === 'dropbox' && hasDropboxConnection()) {
      scheduleDropboxAutoSync({ delay: 500, reason: 'connection-restored' });
    }
  });
  window.addEventListener('focus', () => {
    handlePossibleYearRollover().catch(error => showMessage(error.message, 'error'));
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      handlePossibleYearRollover().catch(error => showMessage(error.message, 'error'));
    }
  });
}

function getHelpText(target) {
  const node = target?.closest?.('[data-help], [title], button, input, select, textarea, summary, .summary-card, .theme-card');
  if (!node) return { node: null, text: '' };

  const explicit = node.dataset?.help || node.getAttribute('title') || '';
  if (explicit.trim()) return { node, text: explicit.trim() };

  const label = node.closest?.('label')?.firstChild?.textContent?.trim();
  if (label) return { node, text: `Pole „${label}”. Dotknij i wpisz albo wybierz wartość.` };

  const text = node.textContent?.replace(/\s+/g, ' ').trim();
  if (!text) return { node: null, text: '' };

  const lower = text.toLowerCase();
  if (lower.includes('edytuj')) return { node, text: 'Otwiera element do edycji.' };
  if (lower.includes('usuń')) return { node, text: 'Usuwa wybrany element po potwierdzeniu.' };
  if (lower.includes('zapisz')) return { node, text: 'Zapisuje dane albo tworzy kopię, zależnie od miejsca użycia.' };
  if (lower.includes('wyczyść')) return { node, text: 'Czyści pole, filtr albo wybrany zakres danych.' };
  return { node: null, text: '' };
}

export function setupSmartTooltips() {
  const tooltip = document.createElement('div');
  tooltip.className = 'smart-tooltip';
  tooltip.setAttribute('role', 'tooltip');
  document.body.appendChild(tooltip);

  let activeNode = null;
  let pendingNode = null;
  let hideTimer = null;
  let showTimer = null;
  let longPressTimer = null;
  let longPressFired = false;
  let suppressClickNode = null;
  let lastPointerType = '';

  function isTouchTooltipMode() {
    return window.matchMedia?.('(pointer: coarse)')?.matches || window.matchMedia?.('(hover: none)')?.matches;
  }

  const staticHelp = [
    ['#entryDate', 'Data wpisu. W raportach i kalendarzu wpis trafi właśnie na ten dzień.'],
    ['#entryType', 'Przychód zwiększa wynik, wydatek go pomniejsza.'],
    ['#entryScope', 'Firmowe wpływa na wynik firmy. Domowe jest pokazywane osobno i nie obniża wypłaty firmy.'],
    ['#category', 'Kategoria używana w raportach.'],
    ['#amount', 'Kwota wpisu. Rozpoznaje zapis 3 zł 46 gr, 3,46 zł, 3.46 zł oraz kwoty z groszami.'],
    ['#paymentMethod', 'Sposób płatności, pomocny przy późniejszym filtrowaniu.'],
    ['#tags', 'Tagi pomagają grupować podobne wydatki, np. paliwo, klient, antena.'],
    ['#description', 'Krótki opis pozycji, widoczny w historii i raportach.'],
    ['#originalText', 'Oryginalna notatka albo dyktowany tekst, z którego powstał wpis.'],
    ['#filterFrom', 'Początek zakresu dat w historii.'],
    ['#filterTo', 'Koniec zakresu dat w historii.'],
    ['#filterType', 'Filtruje przychody albo wydatki.'],
    ['#filterScope', 'Filtruje wpisy domowe, firmowe albo nieokreślone.'],
    ['#filterCategory', 'Filtruje historię po kategorii.'],
    ['#filterPayment', 'Filtruje historię po sposobie płatności.'],
    ['#clearFiltersButton', 'Usuwa wszystkie aktywne filtry historii.'],
    ['#calendarPrevButton', 'Pokazuje poprzedni miesiąc.'],
    ['#calendarTodayButton', 'Wraca do bieżącego miesiąca i dzisiejszej daty.'],
    ['#calendarNextButton', 'Pokazuje następny miesiąc.'],
    ['#calendarClearDayButton', 'Usuwa filtr wybranego dnia.'],
    ['#yearPrevButton', 'Pokazuje poprzedni rok.'],
    ['#yearTodayButton', 'Wraca do bieżącego roku.'],
    ['#yearNextButton', 'Pokazuje następny rok.'],
    ['#exportMonthPngButton', 'Zapisuje miesięczny kalendarz jako obraz PNG.'],
    ['#printMonthPdfButton', 'Otwiera miesięczny kalendarz do wydruku lub zapisu jako PDF.'],
    ['#exportYearPngButton', 'Zapisuje roczny kalendarz jako obraz PNG.'],
    ['#printYearPdfButton', 'Otwiera roczny kalendarz do wydruku lub zapisu jako PDF.'],
    ['#tagGroupName', 'Nazwa grupy raportowej, np. Hotdog.'],
    ['#tagAliases', 'Różne wersje nazwy po przecinku, np. hotdog, hot-dog, hot doga.'],
    ['#tagRuleCategory', 'Kategoria, którą program ma przypisywać tej grupie.'],
    ['#tagRuleType', 'Opcjonalny domyślny typ wpisu dla tej reguły.'],
    ['#voiceRecordButton', 'Uruchamia rozpoznawanie mowy w szybkim panelu.'],
    ['#voiceStopButton', 'Zatrzymuje nagrywanie głosu.'],
    ['#voiceParseButton', 'Zamienia rozpoznany tekst na propozycje wpisów.'],
    ['#voiceSaveButton', 'Zapisuje rozpoznane wpisy z panelu głosowego.'],
    ['#voiceText', 'Tu możesz poprawić rozpoznany tekst przed analizą.'],
    ['#voiceCloseButton', 'Zamyka szybki panel głosowy i wraca do programu.']
  ];

  for (const [selector, text] of staticHelp) {
    const node = document.querySelector(selector);
    if (node && !node.dataset.help) node.dataset.help = text;
  }

  // U3: objaśnienia dostępne także dla czytników ekranu (aria-describedby), bez czekania na tooltip.
  const helpStore = document.createElement('div');
  helpStore.className = 'sr-only';
  helpStore.id = 'helpDescriptions';
  document.body.appendChild(helpStore);
  let helpCounter = 0;
  document.querySelectorAll('[data-help], button[title], input[title], select[title], textarea[title]').forEach(node => {
    node.classList.add('has-help');
    if (node.hasAttribute('title')) {
      node.dataset.help = node.dataset.help || node.getAttribute('title');
      node.removeAttribute('title');
    }
    if (!node.dataset.help) return;
    helpCounter += 1;
    const description = document.createElement('span');
    description.id = 'help-' + helpCounter;
    description.textContent = node.dataset.help;
    helpStore.appendChild(description);
    const describedBy = (node.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    node.setAttribute('aria-describedby', [...describedBy, description.id].join(' '));
  });

  function positionTooltip(node) {
    const rect = node.getBoundingClientRect();
    const margin = 10;
    const topPreferred = rect.bottom + 8;
    let left = rect.left + rect.width / 2 - tooltip.offsetWidth / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - tooltip.offsetWidth - margin));
    let top = topPreferred;
    if (top + tooltip.offsetHeight + margin > window.innerHeight) {
      top = Math.max(margin, rect.top - tooltip.offsetHeight - 8);
    }
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
  }

  function showTooltipFor(node, text, autoHide = false) {
    if (!node || !text) return;
    window.clearTimeout(hideTimer);
    activeNode = node;
    tooltip.textContent = text;
    tooltip.classList.add('visible');
    positionTooltip(node);
    if (autoHide) hideTimer = window.setTimeout(hideTooltip, 4200);
  }

  function hideTooltip() {
    window.clearTimeout(hideTimer);
    window.clearTimeout(showTimer);
    pendingNode = null;
    tooltip.classList.remove('visible');
    activeNode = null;
  }

  function scheduleTooltipFor(node, text, delay = 650) {
    if (!node || !text) return;
    window.clearTimeout(showTimer);
    pendingNode = node;
    showTimer = window.setTimeout(() => {
      if (pendingNode !== node) return;
      showTooltipFor(node, text);
    }, delay);
  }

  document.addEventListener('pointerdown', event => {
    lastPointerType = event.pointerType || '';
  }, { passive: true });

  document.addEventListener('mouseover', event => {
    if (isTouchTooltipMode() || lastPointerType === 'touch') return;
    const { node, text } = getHelpText(event.target);
    if (node && text) scheduleTooltipFor(node, text, 700);
  });

  document.addEventListener('mouseout', event => {
    const related = event.relatedTarget;
    if (pendingNode && !pendingNode.contains(related)) {
      window.clearTimeout(showTimer);
      pendingNode = null;
    }
    if (!activeNode) return;
    if (!activeNode.contains(related)) hideTooltip();
  });

  document.addEventListener('focusin', event => {
    if (isTouchTooltipMode() || lastPointerType === 'touch') return;
    const { node, text } = getHelpText(event.target);
    if (node && text) scheduleTooltipFor(node, text, 700);
  });

  document.addEventListener('focusout', hideTooltip);

  document.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    const { node, text } = getHelpText(event.target);
    if (!node || !text) return;
    longPressFired = false;
    window.clearTimeout(longPressTimer);
    longPressTimer = window.setTimeout(() => {
      longPressFired = true;
      suppressClickNode = node;
      showTooltipFor(node, text, true);
    }, 560);
  }, { passive: true });

  document.addEventListener('pointerup', () => {
    window.clearTimeout(longPressTimer);
    if (longPressFired) window.setTimeout(() => { longPressFired = false; }, 80);
  });

  document.addEventListener('pointercancel', () => {
    window.clearTimeout(longPressTimer);
    longPressFired = false;
  });

  document.addEventListener('click', event => {
    if (suppressClickNode && suppressClickNode.contains(event.target)) {
      event.preventDefault();
      event.stopPropagation();
      suppressClickNode = null;
    }
  }, true);

  window.addEventListener('scroll', hideTooltip, true);
  window.addEventListener('resize', () => activeNode ? positionTooltip(activeNode) : undefined);
}
// ===== Dziennik błędów (A2) =====
// Wszystkie przechwycone błędy trafiają tutaj zamiast pustych bloków catch.
// Ostatnie 50 wpisów jest w IndexedDB (Ustawienia → Diagnostyka).
const ERROR_LOG_LIMIT = 50;

export function reportError(context, error, options = {}) {
  const message = String(error?.message || error || 'nieznany błąd');
  if (options.silent) console.debug('[' + context + ']', message);
  else console.warn('[' + context + ']', error);
  try {
    const log = safeJsonParseLocalStorage(ERROR_LOG_KEY, []);
    const list = Array.isArray(log) ? log : [];
    list.unshift({ at: new Date().toISOString(), context: String(context), message: message.slice(0, 500), name: String(error?.name || '') });
    setJsonLocalStorage(ERROR_LOG_KEY, list.slice(0, ERROR_LOG_LIMIT));
  } catch (logError) {
    console.debug('Nie zapisano dziennika błędów:', logError?.message);
  }
  if (options.userMessage) showMessage(options.userMessage, 'error');
}

export function getErrorLog() {
  const log = safeJsonParseLocalStorage(ERROR_LOG_KEY, []);
  return Array.isArray(log) ? log : [];
}

export function clearErrorLog() {
  setJsonLocalStorage(ERROR_LOG_KEY, []);
}

export function formatErrorLog(log = getErrorLog()) {
  if (!log.length) return 'Brak zapisanych błędów.';
  return log.map(item => item.at + ' · ' + item.context + ' · ' + (item.name ? item.name + ': ' : '') + item.message).join('\n');
}

// ===== Trwały komunikat (np. brak miejsca na dane) =====
export function showPersistentAlert(text) {
  let banner = document.querySelector('#persistentAlert');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'persistentAlert';
    banner.className = 'persistent-alert';
    banner.setAttribute('role', 'alert');
    document.body.prepend(banner);
  }
  banner.textContent = text;
  banner.classList.remove('hidden');
}

// ===== Komunikat z możliwością cofnięcia =====
let undoTimer = null;
export function showUndoToast(message, onUndo, duration = 8000) {
  let toast = document.querySelector('#undoToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'undoToast';
    toast.className = 'undo-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }
  toast.innerHTML = '<span>' + escapeHtml(message) + '</span><button type="button" data-undo>Cofnij</button>';
  toast.classList.add('show');
  const hide = () => { toast.classList.remove('show'); window.clearTimeout(undoTimer); };
  toast.querySelector('[data-undo]').addEventListener('click', () => {
    hide();
    Promise.resolve(onUndo?.()).catch(error => reportError('cofnij', error, { userMessage: 'Nie udało się cofnąć: ' + (error?.message || error) }));
  }, { once: true });
  window.clearTimeout(undoTimer);
  undoTimer = window.setTimeout(hide, duration);
}

// ===== Okna dialogowe programu (U5) – zamiast window.confirm / window.prompt =====
function ensureAppDialog() {
  let dialog = document.querySelector('#appDialog');
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'appDialog';
  dialog.className = 'app-dialog';
  dialog.setAttribute('aria-labelledby', 'appDialogTitle');
  dialog.innerHTML = '<form method="dialog" class="app-dialog-form">'
    + '<h2 id="appDialogTitle"></h2><p id="appDialogText"></p>'
    + '<div id="appDialogField"></div>'
    + '<div class="form-actions"><button type="submit" value="cancel" class="ghost" id="appDialogCancel">Anuluj</button>'
    + '<button type="submit" value="ok" id="appDialogOk">OK</button></div></form>';
  document.body.appendChild(dialog);
  return dialog;
}

function runDialog({ title, text, okLabel = 'OK', cancelLabel = 'Anuluj', showCancel = true, danger = false, fieldHtml = '' }) {
  const dialog = ensureAppDialog();
  dialog.querySelector('#appDialogTitle').textContent = title;
  dialog.querySelector('#appDialogText').textContent = text || '';
  dialog.querySelector('#appDialogField').innerHTML = fieldHtml;
  const ok = dialog.querySelector('#appDialogOk');
  ok.textContent = okLabel;
  ok.classList.toggle('danger', danger);
  const cancel = dialog.querySelector('#appDialogCancel');
  cancel.textContent = cancelLabel;
  cancel.hidden = !showCancel;
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    dialog.returnValue = 'cancel';
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    (dialog.querySelector('#appDialogField input') || ok).focus();
  });
}

export function confirmDialog(text, options = {}) {
  return runDialog({ title: options.title || 'Potwierdź', text, okLabel: options.okLabel || 'Tak', cancelLabel: options.cancelLabel || 'Anuluj', showCancel: true, danger: options.danger !== false });
}

export function alertDialog(text, options = {}) {
  return runDialog({ title: options.title || 'Informacja', text, okLabel: options.okLabel || 'Rozumiem', showCancel: false, danger: Boolean(options.danger) });
}

export async function promptDateDialog(text, currentValue, options = {}) {
  const fieldHtml = '<label for="appDialogDate">' + escapeHtml(options.label || 'Nowa data') + '</label>'
    + '<input id="appDialogDate" type="date" value="' + escapeHtml(currentValue || '') + '" required>';
  const accepted = await runDialog({ title: options.title || 'Wybierz datę', text, okLabel: options.okLabel || 'Zapisz', danger: false, fieldHtml });
  if (!accepted) return null;
  return document.querySelector('#appDialogDate')?.value || null;
}

export async function promptNumberDialog(text, currentValue, options = {}) {
  const fieldHtml = '<label for="appDialogNumber">' + escapeHtml(options.label || 'Wartość') + '</label>'
    + '<input id="appDialogNumber" type="text" inputmode="decimal" value="' + escapeHtml(currentValue ?? '') + '">';
  const accepted = await runDialog({ title: options.title || 'Podaj wartość', text, okLabel: options.okLabel || 'Zapisz', danger: false, fieldHtml });
  if (!accepted) return null;
  return document.querySelector('#appDialogNumber')?.value ?? null;
}

export async function promptTextDialog(text, currentValue = '', options = {}) {
  const fieldHtml = '<label for="appDialogText2">' + escapeHtml(options.label || 'Wartość') + '</label>'
    + '<input id="appDialogText2" type="' + (options.type === 'password' ? 'password' : 'text') + '" autocomplete="off" value="' + escapeHtml(currentValue ?? '') + '">';
  const accepted = await runDialog({ title: options.title || 'Podaj wartość', text, okLabel: options.okLabel || 'OK', danger: false, fieldHtml });
  if (!accepted) return null;
  return document.querySelector('#appDialogText2')?.value ?? null;
}

// ===== Zapis pliku na urządzeniu (kopia JSON, PNG kalendarza) =====
// Na telefonie samo <a download> z adresem Blob bywa ignorowane (PWA/Android)
// i plik nie powstaje w folderze Pobrane, mimo komunikatu o eksporcie.
// Dlatego najpierw próbujemy systemowego arkusza udostępniania pliku
// (Zapisz w Pobrane / Dropbox / menedżer plików), a pobranie przez link
// zostaje zapasem: gdy share jest niedostępne, odrzucone przez przeglądarkę
// albo anulowane przez użytkownika, plik i tak trafia do pobrania.
const OBJECT_URL_REVOKE_DELAY_MS = 60000;

function canShareFile(file) {
  try {
    return typeof navigator !== 'undefined'
      && typeof navigator.share === 'function'
      && typeof navigator.canShare === 'function'
      && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function downloadViaLink(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 60 s: telefon/przeglądarka zdąży rozpocząć pobieranie, zanim adres Blob zniknie.
  setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_REVOKE_DELAY_MS);
}

// Zwraca Promise z wynikiem { method, filename }, gdzie method to:
// 'share' – plik przekazany do systemowego arkusza udostępniania,
// 'download' – plik przekazany do pobrania przez <a download>,
// 'download-after-cancel' – użytkownik anulował arkusz, więc pobrano zapasowo.
// Opcja preferDownload pomija arkusz (np. kopia w tle przed importem).
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Nie udało się odczytać danych pliku.'));
    reader.readAsDataURL(blob);
  });
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('Przeglądarka nie pozwoliła skopiować tekstu do schowka.');
}

async function tryNativeAndroidSave(blob, filename, options = {}) {
  const bridge = typeof window !== 'undefined' ? window.BilansNativeExport : null;
  if (!bridge) return null;
  const mime = blob?.type || 'application/octet-stream';
  if (typeof options.textContent === 'string' && typeof bridge.saveTextFile === 'function') {
    const raw = bridge.saveTextFile(filename, mime, options.textContent);
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed && parsed.ok) return { method: 'native', filename, location: parsed.path || filename };
    throw new Error(parsed?.error || 'Nie udało się zapisać pliku w folderze Pobrane.');
  }
  if (typeof bridge.saveBase64File === 'function') {
    const b64 = await blobToBase64(blob);
    const raw = bridge.saveBase64File(filename, mime, b64);
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed && parsed.ok) return { method: 'native', filename, location: parsed.path || filename };
    throw new Error(parsed?.error || 'Nie udało się zapisać pliku w folderze Pobrane.');
  }
  return null;
}

export async function saveBlobFile(blob, filename, options = {}) {
  const { preferDownload = false, title = filename } = options;
  const nativeResult = await tryNativeAndroidSave(blob, filename, options);
  if (nativeResult) return nativeResult;

  if (!preferDownload && typeof File === 'function') {
    const types = [...new Set([blob.type || 'application/octet-stream', 'application/octet-stream', 'text/plain'])];
    let file = null;
    for (const type of types) {
      const candidate = new File([blob], filename, { type });
      if (canShareFile(candidate)) { file = candidate; break; }
    }
    if (file) {
      try {
        await navigator.share({ files: [file], title });
        return { method: 'share', filename };
      } catch (error) {
        downloadViaLink(blob, filename);
        return { method: error?.name === 'AbortError' ? 'download-after-cancel' : 'download', filename };
      }
    }
  }
  downloadViaLink(blob, filename);
  return { method: 'download', filename };
}

export function downloadBlob(blob, filename, options = {}) {
  return saveBlobFile(blob, filename, options);
}

export function downloadJsonFile(payload, filename, options = {}) {
  const textContent = JSON.stringify(payload, null, 2);
  return saveBlobFile(new Blob([textContent], { type: 'application/json' }), filename, { ...options, textContent });
}

// Okno „plik gotowy – dotknij, aby zapisać”. Daje świeży gest użytkownika,
// nie zamyka okna przed zakończeniem udostępniania i oferuje awaryjne kopiowanie JSON.
export function savePreparedFileDialog(blob, filename, options = {}) {
  return new Promise((resolve, reject) => {
    let overlay = document.querySelector('#saveFileDialog');
    if (!overlay) {
      overlay = document.createElement('dialog');
      overlay.id = 'saveFileDialog';
      overlay.className = 'app-dialog';
      overlay.innerHTML = '<div class="app-dialog-form"><h2 id="saveFileTitle"></h2><p id="saveFileText"></p>'
        + '<p id="saveFileStatus" class="field-help hidden" role="status"></p>'
        + '<div class="form-actions save-file-actions">'
        + '<button type="button" class="ghost" id="saveFileCancel">Anuluj</button>'
        + '<button type="button" class="secondary hidden" id="saveFileCopy">Kopiuj JSON</button>'
        + '<button type="button" id="saveFileOk">Zapisz plik</button>'
        + '</div></div>';
      document.body.appendChild(overlay);
    }
    overlay.querySelector('#saveFileTitle').textContent = options.title || 'Plik gotowy do zapisania';
    overlay.querySelector('#saveFileText').textContent = options.text
      || `Dotknij „Zapisz plik”, aby zapisać ${filename} na urządzeniu (folder Pobrane, Dropbox albo menedżer plików).`;
    const statusEl = overlay.querySelector('#saveFileStatus');
    const okButton = overlay.querySelector('#saveFileOk');
    const copyButton = overlay.querySelector('#saveFileCopy');
    const cancelButton = overlay.querySelector('#saveFileCancel');

    statusEl.textContent = '';
    statusEl.classList.add('hidden');
    okButton.disabled = false;
    cancelButton.disabled = false;
    okButton.textContent = options.okLabel || 'Zapisz plik';

    const canCopy = Boolean(options.allowCopy && typeof options.textContent === 'string');
    copyButton.classList.toggle('hidden', !canCopy);
    copyButton.disabled = false;

    let settled = false;
    const closeDialog = () => {
      try { overlay.close(); } catch { overlay.removeAttribute('open'); }
    };
    const finish = value => {
      if (settled) return;
      settled = true;
      closeDialog();
      resolve(value);
    };
    const fail = error => {
      if (settled) return;
      settled = true;
      closeDialog();
      reject(error);
    };

    okButton.onclick = () => {
      if (settled) return;
      okButton.disabled = true;
      copyButton.disabled = true;
      cancelButton.disabled = true;
      okButton.textContent = 'Zapisywanie…';
      // Zapis startuje synchronicznie w geście kliknięcia; okno zamykamy dopiero po zakończeniu.
      Promise.resolve()
        .then(() => saveBlobFile(blob, filename, options))
        .then(result => finish(result))
        .catch(error => fail(error));
    };

    copyButton.onclick = () => {
      if (settled || !canCopy) return;
      copyButton.disabled = true;
      copyTextToClipboard(options.textContent)
        .then(() => {
          statusEl.textContent = 'Skopiowano zawartość kopii JSON do schowka.';
          statusEl.classList.remove('hidden');
          finish({ method: 'copy', filename });
        })
        .catch(error => {
          copyButton.disabled = false;
          statusEl.textContent = error?.message || 'Nie udało się skopiować JSON do schowka.';
          statusEl.classList.remove('hidden');
        });
    };

    cancelButton.onclick = () => finish(null);
    overlay.oncancel = () => finish(null);
    if (typeof overlay.showModal === 'function') { if (!overlay.open) overlay.showModal(); }
    else overlay.setAttribute('open', '');
    okButton.focus();
  });
}
