import { reportError } from './ui-common.js?v=3.0-2312260933';
import { THEMES, THEME_KEY, THEME_UPDATED_AT_KEY } from './config.js?v=3.0-2312260933';
import { el } from './dom.js?v=3.0-2312260933';
import { parseDateTimeMs } from './entry-meta.js?v=3.0-2312260933';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2312260933';

export function getSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return THEMES[saved] ? saved : 'classic';
  } catch (_) {
    return 'classic';
  }
}

export function getThemeUpdatedAt() {
  try { return String(localStorage.getItem(THEME_UPDATED_AT_KEY) || ''); } catch (_) { return ''; }
}

function applyTheme(themeName, save = true, options = {}) {
  const safeTheme = THEMES[themeName] ? themeName : 'classic';
  document.body.dataset.theme = safeTheme;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', THEMES[safeTheme].color);
  try {
    globalThis.BilansNativeUI?.setSystemBars?.(safeTheme === 'dark', THEMES[safeTheme].color);
  } catch (_) { /* poza APK Androida mostek nie istnieje */ }
  if (el.themeSelect) el.themeSelect.value = safeTheme;
  for (const card of el.themeCards || []) {
    card.classList.toggle('active', card.dataset.themeOption === safeTheme);
  }
  if (save) {
    try { localStorage.setItem(THEME_KEY, safeTheme); } catch (error) { reportError('theme:applyTheme', error, { silent: true }); }
    try {
      localStorage.setItem(
        THEME_UPDATED_AT_KEY,
        options.preserveTimestamp && options.updatedAt ? options.updatedAt : new Date().toISOString()
      );
    } catch (error) { reportError('theme:applyTheme', error, { silent: true }); }
    if (!options.skipSync) scheduleDropboxAutoSync();
  }
}

export function importThemeFromPayload(payload, replace = false) {
  const theme = String(payload?.theme || '');
  if (!THEMES[theme]) return;
  const incomingUpdatedAt = String(payload?.themeUpdatedAt || payload?.theme_updated_at || '');
  const currentUpdatedAt = getThemeUpdatedAt();
  const shouldApply = replace
    || (parseDateTimeMs(incomingUpdatedAt) && parseDateTimeMs(incomingUpdatedAt) >= parseDateTimeMs(currentUpdatedAt))
    || (!incomingUpdatedAt && !currentUpdatedAt);
  if (!shouldApply) return;
  applyTheme(theme, true, {
    skipSync: true,
    preserveTimestamp: Boolean(incomingUpdatedAt) && !replace,
    updatedAt: replace ? '' : incomingUpdatedAt
  });
}

const FONT_SIZE_KEY = 'portfel-pro-font-size-v1';
const FONT_SCALES = { small: 0.9, normal: 1, large: 1.15, xlarge: 1.3 };

function getSavedFontSize() {
  try {
    const saved = localStorage.getItem(FONT_SIZE_KEY);
    return FONT_SCALES[saved] ? saved : 'normal';
  } catch (_) {
    return 'normal';
  }
}

function applyFontSize(size, save = true) {
  const safe = FONT_SCALES[size] ? size : 'normal';
  const root = document.documentElement;
  root.dataset.fontSize = safe;
  root.style.setProperty('--font-scale', String(FONT_SCALES[safe]));
  if (el.fontSizeSelect) el.fontSizeSelect.value = safe;
  if (save) {
    try { localStorage.setItem(FONT_SIZE_KEY, safe); } catch (error) { reportError('theme:applyFontSize', error, { silent: true }); }
  }
}

export function setupThemes() {
  applyFontSize(getSavedFontSize(), false);
  el.fontSizeSelect?.addEventListener('change', () => applyFontSize(el.fontSizeSelect.value));
  applyTheme(getSavedTheme(), false);
  if (el.themeSelect) {
    el.themeSelect.addEventListener('change', () => applyTheme(el.themeSelect.value));
  }
  for (const card of el.themeCards || []) {
    card.addEventListener('click', () => applyTheme(card.dataset.themeOption));
  }
}