// Ustawienia → Prywatność i Diagnostyka.
import { APP_VERSION, AI_SETTINGS_KEY, DROPBOX_TOKEN_KEY } from './config.js?v=3.0-2212261725';
import { getAiSettings, renderAiSettings } from './ai-settings.js?v=3.0-2212261725';
import { updateCloudUi } from './dropbox.js?v=3.0-2212261725';
import { getPrivacySettings, savePrivacySettings, setSessionAiKey } from './privacy.js?v=3.0-2212261725';
import { state } from './state.js?v=3.0-2212261725';
import { setJsonLocalStorage } from './storage.js?v=3.0-2212261725';
import { clearErrorLog, confirmDialog, formatErrorLog, getErrorLog, reportError, showMessage } from './ui-common.js?v=3.0-2212261725';

const TOGGLES = {
  privacyExternalAi: 'useExternalAi',
  privacyAiSessionOnly: 'aiKeySessionOnly',
  privacyOnlineNamedays: 'onlineNamedays',
  privacyEncryptDropbox: 'encryptDropbox'
};

export function renderPrivacySettings() {
  const settings = getPrivacySettings();
  for (const [id, key] of Object.entries(TOGGLES)) {
    const input = document.getElementById(id);
    if (input) input.checked = settings[key];
  }
  const status = document.getElementById('privacyStatus');
  if (!status) return;
  const ai = getAiSettings();
  status.textContent = settings.useExternalAi
    ? 'Zewnętrzne AI włączone: tekst rozpoznawanych wpisów trafia do ' + (ai.provider === 'openai' ? 'OpenAI' : 'Google Gemini') + '.'
    : (ai.apiKey ? 'Klucz AI jest zapisany, ale zewnętrzne AI jest wyłączone – nic nie jest wysyłane.' : 'Zewnętrzne AI wyłączone – rozpoznawanie działa tylko na urządzeniu.');
}

async function forgetSecrets() {
  const ok = await confirmDialog('Usunąć z tego urządzenia połączenie z Dropbox (token) oraz klucz AI? Dane w programie i w Dropbox zostają.', { title: 'Wyloguj i usuń klucze', okLabel: 'Usuń' });
  if (!ok) return;
  try { localStorage.removeItem(DROPBOX_TOKEN_KEY); } catch (error) { reportError('privacy:forgetDropbox', error, { silent: true }); }
  setJsonLocalStorage(AI_SETTINGS_KEY, { ...getAiSettings(), apiKey: '' });
  setSessionAiKey('');
  state.dropboxPassphrase = '';
  renderAiSettings();
  updateCloudUi('Wylogowano z Dropbox na tym urządzeniu.');
  renderPrivacySettings();
  showMessage('Usunięto token Dropbox i klucz AI z tego urządzenia.');
}

async function storageEstimateText() {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate) return 'brak danych';
    const mb = value => (Number(value || 0) / 1048576).toFixed(1).replace('.', ',') + ' MB';
    return mb(estimate.usage) + ' z ' + mb(estimate.quota);
  } catch (_) {
    return 'brak danych';
  }
}

export async function renderDiagnostics() {
  const info = document.getElementById('diagnosticsInfo');
  const log = document.getElementById('diagnosticsLog');
  if (info) {
    const worker = navigator.serviceWorker?.controller ? 'aktywny' : 'brak';
    const persisted = await navigator.storage?.persisted?.().catch(() => false);
    info.textContent = 'Wersja: ' + APP_VERSION
      + ' · Pamięć: ' + await storageEstimateText()
      + ' · Trwała pamięć: ' + (persisted ? 'tak' : 'nie')
      + ' · Service worker: ' + worker
      + ' · Wpisy w pamięci: ' + (state.allEntries?.length || 0)
      + (state.storageWriteFailed ? ' · BŁĄD ZAPISU' : '');
  }
  if (log) {
    const entries = getErrorLog();
    log.textContent = entries.length ? formatErrorLog(entries) : 'Brak zapisanych błędów.';
  }
}

export function setupPrivacySettings() {
  for (const [id, key] of Object.entries(TOGGLES)) {
    document.getElementById(id)?.addEventListener('change', event => {
      savePrivacySettings({ [key]: event.target.checked });
      if (key === 'aiKeySessionOnly' && event.target.checked) {
        const ai = getAiSettings();
        if (ai.apiKey) {
          setSessionAiKey(ai.apiKey);
          setJsonLocalStorage(AI_SETTINGS_KEY, { ...ai, apiKey: '' });
        }
      }
      if (key === 'encryptDropbox' && !event.target.checked) state.dropboxPassphrase = '';
      renderPrivacySettings();
      showMessage('Zapisano ustawienia prywatności.');
    });
  }
  document.getElementById('forgetSecretsButton')?.addEventListener('click', () => {
    forgetSecrets().catch(error => showMessage(error.message, 'error'));
  });
  document.getElementById('diagnosticsRefreshButton')?.addEventListener('click', () => {
    renderDiagnostics().catch(error => reportError('diagnostyka', error));
  });
  document.getElementById('diagnosticsCopyButton')?.addEventListener('click', async () => {
    const text = (document.getElementById('diagnosticsInfo')?.textContent || '') + '\n\n' + formatErrorLog(getErrorLog());
    try {
      await navigator.clipboard.writeText(text);
      showMessage('Skopiowano raport diagnostyczny.');
    } catch (error) {
      reportError('diagnostyka:kopiuj', error, { userMessage: 'Nie udało się skopiować – zaznacz tekst ręcznie.' });
    }
  });
  document.getElementById('diagnosticsClearButton')?.addEventListener('click', async () => {
    if (!await confirmDialog('Wyczyścić dziennik błędów?', { okLabel: 'Wyczyść' })) return;
    clearErrorLog();
    renderDiagnostics().catch(error => reportError('diagnostyka', error, { silent: true }));
  });
  renderPrivacySettings();
  renderDiagnostics().catch(error => reportError('diagnostyka', error, { silent: true }));
}
