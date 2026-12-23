import { getPrivacySettings, getSessionAiKey, setSessionAiKey } from './privacy.js?v=3.0-2312260933';
import { AI_SETTINGS_KEY } from './config.js?v=3.0-2312260933';
import { el } from './dom.js?v=3.0-2312260933';
import { parseDateTimeMs } from './entry-meta.js?v=3.0-2312260933';
import { safeJsonParseLocalStorage, setJsonLocalStorage } from './storage.js?v=3.0-2312260933';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2312260933';
import { escapeHtml, isNetworkAvailable, showMessage } from './ui-common.js?v=3.0-2312260933';

export const AI_MODEL_OPTIONS = {
  gemini: ['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-2.0-flash', 'gemini-2.5-flash'],
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1']
};

export function getAiSettings() {
  const saved = safeJsonParseLocalStorage(AI_SETTINGS_KEY, {});
  const provider = ['gemini', 'openai'].includes(saved.provider) ? saved.provider : 'gemini';
  const models = AI_MODEL_OPTIONS[provider] || [];
  return {
    provider,
    apiKey: String(saved.apiKey || getSessionAiKey() || '').trim(),
    model: String(saved.model || models[0] || '').trim(),
    customModel: String(saved.customModel || '').trim(),
    updatedAt: String(saved.updatedAt || '')
  };
}

export function getAiSettingsForExport() {
  const settings = getAiSettings();
  return {
    provider: settings.provider,
    model: settings.model,
    customModel: settings.customModel,
    apiKeySaved: Boolean(settings.apiKey),
    updatedAt: settings.updatedAt
  };
}

export function importAiSettingsFromPayload(payload, replace = false) {
  const incoming = payload?.aiSettings || payload?.ai_settings;
  if (!incoming || typeof incoming !== 'object') return;
  const current = getAiSettings();
  const incomingUpdatedAt = String(incoming.updatedAt || incoming.updated_at || '');
  const shouldApply = replace
    || (parseDateTimeMs(incomingUpdatedAt) && parseDateTimeMs(incomingUpdatedAt) >= parseDateTimeMs(current.updatedAt))
    || (!incomingUpdatedAt && !current.updatedAt);
  if (!shouldApply) return;
  const provider = ['gemini', 'openai'].includes(incoming.provider) ? incoming.provider : current.provider;
  const models = AI_MODEL_OPTIONS[provider] || [];
  setJsonLocalStorage(AI_SETTINGS_KEY, {
    ...current,
    provider,
    model: String(incoming.model || models[0] || current.model || '').trim(),
    customModel: String(incoming.customModel || incoming.custom_model || '').trim(),
    apiKey: current.apiKey,
    updatedAt: replace ? new Date().toISOString() : (incomingUpdatedAt || current.updatedAt || new Date().toISOString())
  });
  renderAiSettings();
}

export function getSelectedAiModel(settings = getAiSettings()) {
  return String(settings.customModel || settings.model || '').trim();
}

// S3: automatyczne wysyłanie tekstu do AI tylko po świadomym włączeniu w Ustawieniach.
export function isExternalAiEnabled(settings = getAiSettings()) {
  return Boolean(getPrivacySettings().useExternalAi && settings.apiKey && getSelectedAiModel(settings));
}

export function saveAiSettingsFromForm() {
  const current = getAiSettings();
  const provider = el.aiProviderSelect?.value || current.provider;
  const settings = {
    provider,
    apiKey: String(el.aiApiKeyInput?.value || current.apiKey || '').trim(),
    model: String(el.aiModelSelect?.value || current.model || '').trim(),
    customModel: String(el.aiCustomModelInput?.value || '').trim(),
    updatedAt: new Date().toISOString()
  };
  // S2: przy opcji „tylko na czas sesji” klucz trafia do sessionStorage, a nie do trwałej pamięci.
  if (getPrivacySettings().aiKeySessionOnly) {
    setSessionAiKey(settings.apiKey);
    setJsonLocalStorage(AI_SETTINGS_KEY, { ...settings, apiKey: '' });
  } else {
    setJsonLocalStorage(AI_SETTINGS_KEY, settings);
  }
  renderAiSettings();
  scheduleDropboxAutoSync();
  showMessage('Zapisano ustawienia AI.');
  return settings;
}

function renderAiModelOptions(provider) {
  if (!el.aiModelSelect) return;
  const current = getAiSettings();
  const models = AI_MODEL_OPTIONS[provider] || [];
  el.aiModelSelect.innerHTML = models.map(model => `<option value="${escapeHtml(model)}">${escapeHtml(model)}</option>`).join('');
  if (models.includes(current.model)) el.aiModelSelect.value = current.model;
}

export function renderAiSettings() {
  const settings = getAiSettings();
  if (el.aiProviderSelect) el.aiProviderSelect.value = settings.provider;
  renderAiModelOptions(settings.provider);
  if (el.aiModelSelect && settings.model) el.aiModelSelect.value = settings.model;
  if (el.aiApiKeyInput) el.aiApiKeyInput.value = settings.apiKey;
  if (el.aiCustomModelInput) el.aiCustomModelInput.value = settings.customModel;
  if (el.aiSettingsStatus) {
    const model = getSelectedAiModel(settings) || 'brak modelu';
    el.aiSettingsStatus.textContent = settings.apiKey ? `Klucz zapisany · ${settings.provider} · ${model}` : `Brak zapisanego klucza · ${settings.provider} · ${model}`;
  }
}

export async function testAiKey() {
  if (!isNetworkAvailable()) throw new Error('Sprawdzenie klucza AI wymaga internetu.');
  const settings = saveAiSettingsFromForm();
  if (!settings.apiKey) throw new Error('Wpisz klucz API.');
  const provider = settings.provider;
  if (el.aiSettingsStatus) el.aiSettingsStatus.textContent = 'Sprawdzam klucz...';
  let response;
  if (provider === 'openai') {
    response = await fetch('https://api.openai.com/v1/models', {
      headers: { Authorization: `Bearer ${settings.apiKey}` }
    });
  } else {
    response = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': settings.apiKey }
    });
  }
  if (!response.ok) throw new Error(`Klucz nie przeszedł testu. Kod HTTP: ${response.status}.`);
  if (el.aiSettingsStatus) el.aiSettingsStatus.textContent = 'Klucz API działa.';
  showMessage('Klucz API działa.');
}