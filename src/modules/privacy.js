// Ustawienia prywatności (S2, S3, S6, S7): co może opuścić urządzenie.
import { safeJsonParseLocalStorage, setJsonLocalStorage } from './storage.js?v=3.0-2212261747';

export const PRIVACY_SETTINGS_KEY = 'portfel-pro-privacy-v1';
export const AI_SESSION_KEY = 'portfel-pro-ai-key-session';

const DEFAULT_PRIVACY = Object.freeze({
  useExternalAi: false,
  aiKeySessionOnly: false,
  onlineNamedays: false,
  encryptDropbox: false
});

export function getPrivacySettings() {
  const saved = safeJsonParseLocalStorage(PRIVACY_SETTINGS_KEY, {}) || {};
  const result = {};
  for (const key of Object.keys(DEFAULT_PRIVACY)) result[key] = typeof saved[key] === 'boolean' ? saved[key] : DEFAULT_PRIVACY[key];
  return result;
}

export function savePrivacySettings(changes = {}) {
  const next = { ...getPrivacySettings() };
  for (const key of Object.keys(DEFAULT_PRIVACY)) {
    if (typeof changes[key] === 'boolean') next[key] = changes[key];
  }
  setJsonLocalStorage(PRIVACY_SETTINGS_KEY, next);
  return next;
}

// Klucz tylko na czas sesji: znika po zamknięciu karty/aplikacji.
export function getSessionAiKey() {
  try { return globalThis.sessionStorage?.getItem(AI_SESSION_KEY) || ''; } catch (_) { return ''; }
}

export function setSessionAiKey(value) {
  try {
    if (value) globalThis.sessionStorage?.setItem(AI_SESSION_KEY, value);
    else globalThis.sessionStorage?.removeItem(AI_SESSION_KEY);
  } catch (_) { /* brak sessionStorage – klucz nie zostanie zapamiętany */ }
}
