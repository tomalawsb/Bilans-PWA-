import { normalizeText } from './learning.js?v=3.0-2212261747';
export const DB_NAME = 'bilans-pwa-etap1';
export const DB_VERSION = 5;
export const APP_VERSION = '3.0 v22.12.26.1747';
const RAW_DROPBOX_DEFAULT_APP_KEY = String(globalThis.PORTFEL_PRO_CONFIG?.dropboxAppKey || '').trim();
export const DROPBOX_DEFAULT_APP_KEY = /^WSTAW_TUTAJ/i.test(RAW_DROPBOX_DEFAULT_APP_KEY) ? '' : RAW_DROPBOX_DEFAULT_APP_KEY; // Ustaw w src/config.js, wtedy użytkownik klika tylko Połącz z Dropbox.
export const MAIN_INSTALL_KEY = 'portfel-pro-main-installed';
export const VOICE_INSTALL_KEY = 'portfel-pro-voice-installed';

export const STORE = 'entries';
export const TAG_RULE_STORE = 'tagRules';
export const LEARNING_RULE_STORE = 'learningRules';
export const TAG_RULES_UPDATED_AT_KEY = 'portfel-pro-tag-rules-updated-at-v1';
export const LEARNING_RULES_UPDATED_AT_KEY = 'portfel-pro-learning-rules-updated-at-v1';
export const DEVICE_ID_KEY = 'bilans-pwa-device-id';
export const THEME_KEY = 'bilans-pwa-theme';
export const THEME_UPDATED_AT_KEY = 'portfel-pro-theme-updated-at-v1';
export const STORAGE_MODE_KEY = 'bilans-pwa-storage-mode';
export const DROPBOX_CONFIG_KEY = 'bilans-pwa-dropbox-config';
export const DROPBOX_TOKEN_KEY = 'bilans-pwa-dropbox-token';
export const DROPBOX_OAUTH_KEY = 'bilans-pwa-dropbox-oauth';
export const DELETED_ENTRIES_KEY = 'bilans-pwa-deleted-entries';
export const DROPBOX_FORCE_LOCAL_UPLOAD_KEY = 'portfel-pro-dropbox-force-local-upload-v1';
export const DROPBOX_SYNC_STATE_KEY = 'portfel-pro-dropbox-sync-state-v1';
export const MAIN_REPORT_SETTINGS_KEY = 'portfel-pro-main-report-settings-v1';
export const CUSTOM_CATEGORIES_KEY = 'portfel-pro-custom-categories-v1';
export const CUSTOM_CATEGORIES_UPDATED_AT_KEY = 'portfel-pro-custom-categories-updated-at-v1';
export const WALLET_STATE_KEY = 'portfel-pro-wallet-state-v2';
export const LEGACY_WALLET_MONTHS_KEY = 'portfel-pro-wallet-months-v1';
export const WALLET_YEAR_SUMMARIES_KEY = 'portfel-pro-wallet-year-summaries-v1';
export const HISTORY_YEARS_KEY = 'portfel-pro-history-years-v1';
export const LAST_ACTIVE_YEAR_KEY = 'portfel-pro-last-active-year-v1';
export const KNOWN_DATA_YEARS_KEY = 'portfel-pro-known-data-years-v1';
export const CACHED_DATA_YEARS_KEY = 'portfel-pro-cached-data-years-v1';
export const DIRTY_DATA_YEARS_KEY = 'portfel-pro-dirty-data-years-v1';
export const ENTRY_SYNC_BACKFILL_KEY = 'portfel-pro-entry-sync-backfill-v1';
export const DROPBOX_YEARLY_MIGRATION_KEY = 'portfel-pro-dropbox-yearly-migration-v1';
export const DROPBOX_SETTINGS_FILE = 'portfel-pro-ustawienia.json';
export const DROPBOX_INVENTORY_FILE = 'portfel-pro-magazyn.json';
export const DROPBOX_YEAR_FILE_PREFIX = 'portfel-pro-wpisy-';
export const DROPBOX_YEARLY_SCHEMA = 'portfel-pro-yearly-v1';
export const LEARNING_AUTO_CONFIRMATIONS = 1;
export const LEARNING_MAX_EXAMPLES = 8;
export const AI_SETTINGS_KEY = 'portfel-pro-ai-settings-v1';
export const INVENTORY_ITEMS_KEY = 'portfel-pro-inventory-items-v1';
export const INVENTORY_MOVEMENTS_KEY = 'portfel-pro-inventory-movements-v1';
export const INVENTORY_MOVEMENT_TOMBSTONES_KEY = 'portfel-pro-inventory-movement-tombstones-v1';
export const INVENTORY_ANALYSIS_KEY = 'portfel-pro-inventory-analysis-v1';
export const INVENTORY_PENDING_KEY = 'portfel-pro-inventory-pending-v1';
export const INVENTORY_UPDATED_AT_KEY = 'portfel-pro-inventory-updated-at-v1';
export const INVENTORY_SOURCE_DEVICE_KEY = 'portfel-pro-inventory-source-device-v1';
export const INVENTORY_LEGACY_ITEMS_KEYS = ['portfel-pro-inventory-v1', 'portfel-pro-inventory', 'inventory'];

export const THEMES = {
  classic: { name: 'Jasny klasyczny', color: '#f6f3ea' },
  blue: { name: 'Błękitny firmowy', color: '#edf5ff' },
  green: { name: 'Zielony bilans', color: '#eef8f1' },
  gold: { name: 'Złoty', color: '#fff6d7' },
  ruby: { name: 'Rubinowy', color: '#fff1f5' },
  amber: { name: 'Bursztynowy', color: '#fff7ed' },
  diamond: { name: 'Diamentowy', color: '#f5fbff' },
  contrast: { name: 'Kontrastowy', color: '#ffffff' },
  dark: { name: 'Ciemny', color: '#101827' }
};

export const CATEGORIES = [
  'Jedzenie',
  'Chemia',
  'Paliwo',
  'Części',
  'Narzędzia',
  'Odzież',
  'Elektronika',
  'Usługi',
  'Szkoła',
  'Zdrowie',
  'Firma',
  'Komputerowe',
  'Antenowe',
  'Montaże',
  'Monitoring',
  'TV',
  'Telewizja',
  'Telefony',
  'Internetowe',
  'Kamery',
  'Mechanik',
  'Dom',
  'Bank',
  'Hurtownia',
  'Podatki/ZUS',
  'Inne'
];

export const SCOPES = ['nieokreślone', 'domowe', 'firmowe'];

export function formatScope(value) {
  const normalized = normalizeScope(value);
  if (normalized === 'domowe') return 'Domowe';
  if (normalized === 'firmowe') return 'Firmowe';
  return 'Nie określono';
}

export function normalizeScope(value) {
  const raw = normalizeText(value);
  if (['domowe', 'domowy', 'domowa', 'dom', 'prywatne', 'prywatny', 'prywatna'].includes(raw)) return 'domowe';
  if (['firmowe', 'firmowy', 'firmowa', 'firma', 'sluzbowe', 'sluzbowy', 'sluzbowa'].includes(raw)) return 'firmowe';
  return 'nieokreślone';
}

export const DEFAULT_TAG_RULES = [
  {
    id: 'default-hotdog',
    name: 'Hotdog',
    aliases: ['hotdog', 'hot dog', 'hot-dog', 'hot doga', 'hot-doga', 'hotdogi'],
    category: 'Jedzenie',
    entryType: 'wydatek',
    system: true
  },
  {
    id: 'default-kamera',
    name: 'Kamera',
    aliases: ['kamera', 'kamery', 'kamerę', 'kamere', 'kamera ezviz', 'ezviz', 'hikvision', 'dahua'],
    category: 'Monitoring',
    entryType: 'wydatek',
    system: true
  },
  {
    id: 'default-router',
    name: 'Router',
    aliases: ['router', 'routery', 'routera', 'routerów', 'routerow', 'routerami', 'router wifi', 'wi-fi'],
    category: 'Komputerowe',
    entryType: 'wydatek',
    system: true
  },
  {
    id: 'default-antena',
    name: 'Antena satelitarna',
    // 3.0: bez samego słowa „antena” – zwykłe ustawienie anteny nie wpada już do „Antena satelitarna”.
    aliases: ['antena satelitarna', 'antene satelitarna', 'antenę satelitarną', 'anteny satelitarnej', 'antena sat', 'talerz sat', 'talerz satelitarny', 'konwerter'],
    category: 'Antenowe',
    entryType: 'wydatek',
    system: true
  },
  {
    id: 'default-paliwo',
    name: 'Paliwo',
    aliases: ['paliwo', 'benzyna', 'diesel', 'ropa', 'lpg', 'orlen', 'shell', 'bp'],
    category: 'Paliwo',
    entryType: 'wydatek',
    system: true
  },
  {
    id: 'default-ustawienie-anteny',
    name: 'Ustawienie anteny',
    aliases: ['ustawienie anteny', 'ustawianie anteny', 'montaz anteny', 'montaż anteny', 'serwis anteny'],
    category: 'Montaże',
    entryType: 'przychód',
    system: true
  }
];