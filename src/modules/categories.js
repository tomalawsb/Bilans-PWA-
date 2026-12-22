import { CATEGORIES, CUSTOM_CATEGORIES_KEY, CUSTOM_CATEGORIES_UPDATED_AT_KEY } from './config.js?v=3.0-2212261747';
import { getAllEntries } from './db.js?v=3.0-2212261747';
import { el } from './dom.js?v=3.0-2212261747';
import { isValidDateISO } from './entry-move.js?v=3.0-2212261747';
import { fillSelect } from './form.js?v=3.0-2212261747';
import { normalizeText } from './learning.js?v=3.0-2212261747';
import { cleanEntryTags } from './money.js?v=3.0-2212261747';
import { detectExplicitEntryType } from './parser.js?v=3.0-2212261747';
import { getMainReportSettings, renderMainReport, renderMainReportSettings, saveMainReportSettings } from './reports.js?v=3.0-2212261747';
import { state } from './state.js?v=3.0-2212261747';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2212261747';
import { confirmDialog, escapeHtml, reportError, showMessage } from './ui-common.js?v=3.0-2212261747';

export function categoryKey(value) {
  return normalizeText(value).replace(/[^a-z0-9]+/g, ' ').trim();
}

export function sanitizeCategoryName(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 40);
}

export function uniqueCategoryList(values) {
  const result = [];
  const seen = new Set();
  for (const value of values || []) {
    const name = sanitizeCategoryName(value);
    const key = categoryKey(name);
    if (!name || !key || seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

export function loadCustomCategories() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CUSTOM_CATEGORIES_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    const defaults = new Set(CATEGORIES.map(categoryKey));
    return uniqueCategoryList(parsed)
      .filter(name => !defaults.has(categoryKey(name)))
      .sort((a, b) => a.localeCompare(b, 'pl'));
  } catch (_) {
    return [];
  }
}

export function saveCustomCategories(categories = state.customCategories, options = {}) {
  const defaults = new Set(CATEGORIES.map(categoryKey));
  state.customCategories = uniqueCategoryList(categories)
    .filter(name => !defaults.has(categoryKey(name)))
    .sort((a, b) => a.localeCompare(b, 'pl'));
  try { localStorage.setItem(CUSTOM_CATEGORIES_KEY, JSON.stringify(state.customCategories)); } catch (error) { reportError('categories:saveCustomCategories', error, { silent: true }); }
  try {
    localStorage.setItem(
      CUSTOM_CATEGORIES_UPDATED_AT_KEY,
      options.preserveTimestamp && options.updatedAt ? options.updatedAt : new Date().toISOString()
    );
  } catch (error) { reportError('categories:saveCustomCategories', error, { silent: true }); }
  if (!options.skipSync) scheduleDropboxAutoSync();
}

export function getCustomCategoriesUpdatedAt() {
  try { return String(localStorage.getItem(CUSTOM_CATEGORIES_UPDATED_AT_KEY) || ''); } catch (_) { return ''; }
}

function sortCategoriesPl(list) {
  return [...list].sort((a, b) => a.localeCompare(b, 'pl'));
}

// Wszystkie listy kategorii (listy rozwijane, podgląd rozpoznania, grupy/tagi ze zdjęcia)
// pochodzą z tej jednej funkcji: kategorie domyślne + własne, zawsze alfabetycznie (PL).
export function getAllCategories() {
  const dynamic = [
    ...CATEGORIES,
    ...state.customCategories,
    ...(state.allEntries || []).map(entry => entry.category),
    ...(state.tagRules || []).map(rule => rule.category),
    ...(state.learningRules || []).map(rule => rule.category)
  ];
  return sortCategoriesPl(uniqueCategoryList(dynamic));
}

export function isKnownCategory(value) {
  const key = categoryKey(value);
  return Boolean(key && getAllCategories().some(category => categoryKey(category) === key));
}

export function normalizeKnownCategory(value, fallback = 'Inne') {
  const key = categoryKey(value);
  if (!key) return fallback;
  return getAllCategories().find(category => categoryKey(category) === key) || fallback;
}

const STANDARD_BILANS_CATEGORY_ALIASES = [
  { category: 'Jedzenie', words: ['jedzenie', 'karp', 'karpie', 'ryba', 'ryby', 'łosoś', 'losos', 'pstrąg', 'pstrag', 'śledź', 'sledz', 'makrela', 'dorsz', 'tuńczyk', 'tunczyk', 'spożywka', 'spozywka', 'żywność', 'zywnosc', 'chleb', 'mleko', 'ser', 'mięso', 'mieso', 'wędlina', 'wedlina', 'warzywa', 'owoce', 'biedronka', 'lidl', 'dino', 'żabka', 'zabka', 'sklep spożywczy', 'paragon spożywczy'] },
  { category: 'Chemia', words: ['chemia', 'proszek', 'płyn do prania', 'plyn do prania', 'płyn do naczyń', 'plyn do naczyn', 'domestos', 'papier toaletowy', 'ręcznik papierowy', 'recznik papierowy', 'środek czystości', 'srodek czystosci', 'detergent'] },
  { category: 'Paliwo', words: ['paliwo', 'benzyna', 'diesel', 'ropa', 'lpg', 'orlen', 'bp', 'shell', 'stacja paliw'] },
  { category: 'Części', words: ['części', 'czesci', 'część', 'czesc', 'filtr oleju', 'olej silnikowy', 'klocki', 'tarcze', 'akumulator', 'opona', 'opony', 'samochodowe'] },
  { category: 'Narzędzia', words: ['narzędzia', 'narzedzia', 'wiertarka', 'wkrętarka', 'wkretarka', 'miernik', 'zaciskarka', 'tester', 'śrubokręt', 'srubokret', 'klucz', 'lutownica'] },
  { category: 'Elektronika', words: ['elektronika', 'kamera', 'kamery', 'monitoring', 'rejestrator', 'router', 'switch', 'komputer', 'laptop', 'dysk', 'ssd', 'ram', 'tablet', 'kabel hdmi', 'ładowarka', 'ladowarka'] },
  { category: 'Telefony', words: ['telefony', 'telefon', 'smartfon', 'smartphone', 'iphone', 'samsung galaxy', 'galaxy s', 'redmi', 'etui na telefon', 'karta sim'] },
  { category: 'Usługi', words: ['usługa', 'usluga', 'serwis', 'naprawa', 'montaż', 'montaz', 'instalacja', 'robocizna', 'konfiguracja', 'dojazd'] },
  { category: 'Szkoła', words: ['szkoła', 'szkola', 'zeszyt', 'podręcznik', 'podrecznik', 'książka szkolna', 'ksiazka szkolna', 'składka szkolna', 'skladka szkolna', 'rada rodziców', 'rada rodzicow'] },
  { category: 'Zdrowie', words: ['zdrowie', 'apteka', 'lek', 'leki', 'lekarz', 'badanie', 'dentysta', 'witamina', 'syrop', 'ibuprofen', 'paracetamol'] },
  { category: 'Firma', words: ['firma', 'na firmę', 'na firme', 'faktura', 'nip', 'vat', 'zus', 'podatek', 'księgowość', 'ksiegowosc', 'hurtownia'] },
  { category: 'Odzież', words: ['odzież', 'odziez', 'ubranie', 'ubrania', 'ciuchy', 'spodnie', 'koszula', 'koszulka', 'bluza', 'sweter', 'kurtka', 'płaszcz', 'plaszcz', 'sukienka', 'spódnica', 'spodnica', 'bielizna', 'skarpetki', 'buty', 'obuwie', 'adidasy', 'czapka', 'rękawiczki', 'rekawiczki'] },
  { category: 'Inne', words: ['inne', 'pozostałe', 'pozostale'] }
];

const STANDARD_BILANS_CATEGORY_DIRECT = STANDARD_BILANS_CATEGORY_ALIASES.reduce((map, item) => {
  map.set(categoryKey(item.category), item.category);
  for (const word of item.words) map.set(categoryKey(word), item.category);
  return map;
}, new Map());

export function inferStandardBilansCategoryFromText(text = '') {
  const normalized = normalizeText(text);
  if (!normalized) return '';
  let best = { category: '', score: 0 };
  for (const item of STANDARD_BILANS_CATEGORY_ALIASES) {
    let score = 0;
    for (const word of item.words) {
      const pattern = normalizeText(word);
      if (pattern && normalized.includes(pattern)) score += pattern.length > 7 ? 3 : 2;
    }
    if (score > best.score) best = { category: item.category, score };
  }
  return best.score ? best.category : '';
}

export function normalizeStandardBilansCategory(value = '', sourceText = '', fallback = 'Inne') {
  // Deliberate category wins over aliases, e.g. Monitoring must not become Elektronika.
  if (isKnownCategory(value)) return normalizeKnownCategory(value, fallback);
  const direct = STANDARD_BILANS_CATEGORY_DIRECT.get(categoryKey(value));
  if (direct) return normalizeKnownCategory(direct, direct);

  const inferred = inferStandardBilansCategoryFromText(`${value} ${sourceText}`);
  if (inferred) return normalizeKnownCategory(inferred, inferred);

  return normalizeKnownCategory(fallback, 'Inne');
}

function detectReceiptLikeText(text = '') {
  const normalized = normalizeText(text);
  return /\b(paragon|faktura|rachunek|sklep|market|biedronka|lidl|dino|zabka|apteka|orlen|bp|shell)\b/.test(normalized);
}

export function estimateBilansAiConfidence(entry = {}, sourceText = '') {
  const normalized = normalizeText(sourceText);
  let score = 0.55;
  if (Number(entry.amount || 0) > 0) score += 0.15;
  if (entry.entryDate && isValidDateISO(entry.entryDate)) score += 0.08;
  if (entry.category && entry.category !== 'Inne') score += 0.08;
  if (entry.scope && entry.scope !== 'nieokreślone') score += 0.05;
  if (detectReceiptLikeText(sourceText)) score += 0.04;
  if (/\b(nip|vat|faktura|firmow|na firme|na firme)\b/.test(normalized)) score += 0.04;
  if (/\b(nieczytel|brak|nie wiem|chyba|moze|może)\b/.test(normalized)) score -= 0.18;
  return Math.max(0.35, Math.min(0.98, score));
}

export function applyBilansAiRules(entry = {}, sourceText = '') {
  const normalized = normalizeText(sourceText);
  const next = { ...entry };
  const category = normalizeStandardBilansCategory(next.category, sourceText, next.category || 'Inne');
  next.category = category;

  if (detectExplicitEntryType(sourceText)) {
    next.entryType = detectExplicitEntryType(sourceText);
  } else if (detectReceiptLikeText(sourceText) || /\b(kupil|zakup|zaplacil|wydalem|koszt)\b/.test(normalized)) {
    next.entryType = 'wydatek';
  }

  const firmSignal = /\b(firmow|firma|na firme|faktura|nip|vat|hurtownia|towar|klient|montaz|monitoring|kamera|antena|router|narzedz|czesci)\b/.test(normalized);
  const homeSignal = /\b(domow|prywatn|jedzenie|spozyw|chemia|apteka|szkola|dziecko|biedronka|lidl|dino|zabka)\b/.test(normalized);
  if (firmSignal && !homeSignal) next.scope = 'firmowe';
  if (homeSignal && !firmSignal) next.scope = 'domowe';
  if (next.entryType === 'przychód' && next.scope === 'nieokreślone') next.scope = 'firmowe';
  if (category === 'Jedzenie' && !firmSignal) next.scope = 'domowe';
  if (['Chemia', 'Szkoła', 'Zdrowie', 'Odzież'].includes(category) && !firmSignal) next.scope = 'domowe';
  if (['Narzędzia', 'Elektronika', 'Firma', 'Części'].includes(category) && firmSignal) next.scope = 'firmowe';

  const confidence = estimateBilansAiConfidence(next, sourceText);
  const notes = [];
  if (detectReceiptLikeText(sourceText)) notes.push('paragon/faktura');
  if (category !== entry.category) notes.push(`kategoria: ${category}`);
  if (confidence < 0.75) notes.push('sprawdź ręcznie');

  next.aiConfidence = confidence;
  next.aiNotes = notes.join(' · ');
  next.tags = cleanEntryTags([...(next.tags ?? []), ...(detectReceiptLikeText(sourceText) ? ['paragon'] : [])], category);
  if (!next.recognitionMethod) next.recognitionMethod = 'parser';
  next.updatedAt = new Date().toISOString();
  return next;
}

function addCustomCategory(name) {
  const category = sanitizeCategoryName(name);
  if (!category) throw new Error('Podaj nazwę kategorii.');
  if (isKnownCategory(category)) throw new Error('Taka kategoria już istnieje.');
  state.customCategories.push(category);
  saveCustomCategories();
  return category;
}

function canDeleteCustomCategory(category, entries = state.allEntries) {
  const key = categoryKey(category);
  if (!key) return false;
  if (CATEGORIES.some(item => categoryKey(item) === key)) return false;
  const usedInEntries = (entries || []).some(entry => categoryKey(entry.category) === key);
  const usedInTagRules = (state.tagRules || []).some(rule => categoryKey(rule.category) === key);
  const usedInLearningRules = (state.learningRules || []).some(rule => categoryKey(rule.category) === key);
  return !usedInEntries && !usedInTagRules && !usedInLearningRules;
}

function deleteCustomCategory(category, entries = state.allEntries) {
  if (!canDeleteCustomCategory(category, entries)) {
    throw new Error('Nie można usunąć tej kategorii, bo jest użyta we wpisach, regułach tagów albo nauce programu.');
  }
  const key = categoryKey(category);
  saveCustomCategories(state.customCategories.filter(item => categoryKey(item) !== key));
  const settings = getMainReportSettings();
  settings.categoryRows = (settings.categoryRows || []).filter(item => categoryKey(item) !== key);
  saveMainReportSettings(settings);
}

export function refreshCategorySelects() {
  const categories = getAllCategories();
  const oldCategory = el.category?.value || 'Inne';
  const oldFilterCategory = el.filterCategory?.value || '';
  const oldTagCategory = el.tagRuleCategory?.value || 'Inne';

  if (el.category) {
    fillSelect(el.category, categories);
    el.category.value = normalizeKnownCategory(oldCategory, 'Inne');
  }
  if (el.filterCategory) {
    fillSelect(el.filterCategory, categories, true);
    el.filterCategory.value = oldFilterCategory && isKnownCategory(oldFilterCategory) ? normalizeKnownCategory(oldFilterCategory, '') : '';
  }
  if (el.tagRuleCategory) {
    fillSelect(el.tagRuleCategory, categories);
    el.tagRuleCategory.value = normalizeKnownCategory(oldTagCategory, 'Inne');
  }
}

export function renderCustomCategoriesList() {
  if (!el.customCategoriesList) return;
  const categories = getAllCategories();
  const customKeys = new Set(state.customCategories.map(categoryKey));
  const defaultKeys = new Set(CATEGORIES.map(categoryKey));

  el.customCategoriesList.innerHTML = categories.map(category => {
    const key = categoryKey(category);
    const custom = customKeys.has(key);
    const defaultCategory = defaultKeys.has(key);
    const canDelete = custom && canDeleteCustomCategory(category);
    return `
      <article class="tag-rule-card compact-category-card">
        <div>
          <strong>${escapeHtml(category)}</strong>
          <small>${custom ? 'Kategoria własna' : (defaultCategory ? 'Kategoria domyślna' : 'Kategoria z wpisów/importu')}</small>
        </div>
        <div class="row-actions">
          ${custom ? `<button class="danger" type="button" data-category-action="delete" data-category="${escapeHtml(category)}" ${canDelete ? '' : 'disabled'} data-help="Kategorię można usunąć tylko wtedy, gdy nie jest użyta we wpisach ani regułach.">Usuń</button>` : '<span class="muted-small">stała</span>'}
        </div>
      </article>
    `;
  }).join('');
}

export async function handleCategoryFormSubmit(event) {
  event.preventDefault();
  const category = addCustomCategory(el.newCategoryName?.value || '');
  el.categoryForm?.reset();

  const settings = getMainReportSettings();
  const selected = new Set(settings.categoryRows || []);
  selected.add(category);
  settings.categoryRows = Array.from(selected).sort((a, b) => a.localeCompare(b, 'pl'));
  saveMainReportSettings(settings);

  refreshCategorySelects();
  renderCustomCategoriesList();
  renderMainReportSettings();
  renderMainReport();
  showMessage(`Dodano kategorię: ${category}.`);
}

export async function handleCustomCategoryClick(event) {
  const button = event.target.closest('button[data-category-action="delete"]');
  if (!button) return;
  const category = button.dataset.category;
  if (!(await confirmDialog(`Usunąć kategorię: ${category}?`))) return;
  try {
    // allEntries zawiera wyłącznie aktualnie podpięte lata. Przed usunięciem
    // sprawdzamy pełne IndexedDB, aby nie osierocić wpisów archiwalnych.
    const completeEntries = await getAllEntries();
    deleteCustomCategory(category, completeEntries);
    refreshCategorySelects();
    renderCustomCategoriesList();
    renderMainReportSettings();
    renderMainReport();
    showMessage('Kategoria usunięta.');
  } catch (error) {
    showMessage(error.message, 'error');
  }
}