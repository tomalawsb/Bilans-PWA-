// Połączenie modelu znaczeniowego (window.BilansEmbed) z programem: pamięć wektorów, indeksowanie w tle,
// podpowiedzi sklepu i magazynu, wyszukiwanie po znaczeniu, wykrywanie duplikatów.
// Każda funkcja ma rezerwę bez modelu (dopasowanie tekstowe) i nigdy nie blokuje zapisu ani interfejsu.
import { deleteEntry, saveEntry } from './db.js?v=3.0-2212261747';
import { findDuplicatePairs, findDuplicatesForNew, mergeEntries, pairKey, textsNeedingVectors } from './duplicates.js?v=3.0-2212261747';
import { rememberDeletedEntry } from './entry-meta.js?v=3.0-2212261747';
import { reloadEntries } from './form.js?v=3.0-2212261747';
import { getInventoryItems } from './inventory-store.js?v=3.0-2212261747';
import { kvGet, kvSet } from './kv-store.js?v=3.0-2212261747';
import { formatMoney } from './money.js?v=3.0-2212261747';
import { recentHistory } from './neighbors.js?v=3.0-2212261747';
import { entryMeaningText, rankEntriesByMeaning, rankEntriesByText, scorePercent, SEARCH_THRESHOLD } from './semantic-search.js?v=3.0-2212261747';
import { fold, textSimilarity } from './text-match.js?v=3.0-2212261747';
import { state } from './state.js?v=3.0-2212261747';
import { learnAliases, matchInventory, matchStore, storeCandidates } from './store-match.js?v=3.0-2212261747';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2212261747';
import { confirmDialog, escapeHtml, reportError, showMessage } from './ui-common.js?v=3.0-2212261747';
import { cosine, createVectorStore } from './vector-store.js?v=3.0-2212261747';

export const STORE_ALIASES_KEY = 'embedStoreAliases';
export const INVENTORY_ALIASES_KEY = 'embedInventoryAliases';
export const IGNORED_PAIRS_KEY = 'duplicateIgnoredPairs';

const byId = id => document.getElementById(id);
const embedApi = () => window.BilansEmbed;
const safeKvGet = (key, fallback) => { try { return kvGet(key, fallback); } catch (_) { return fallback; } };

export const vectorStore = createVectorStore({
  embed: (texts, options) => embedApi().embed(texts, options)
});

export const modelEnabled = () => Boolean(embedApi()?.enabled?.());
export async function modelReady() {
  try { return Boolean(await embedApi()?.ready?.()); } catch (_) { return false; }
}

// Wektory albo null (brak modelu / błąd / przekroczony czas). Nigdy nie rzuca.
export async function vectorsFor(texts, { autoLoad = false, timeoutMs = 0, onProgress, signal } = {}) {
  if (!modelEnabled() || !texts.length) return null;
  if (!autoLoad && !(await modelReady())) return null;
  const work = vectorStore.get(texts, { autoLoad, onProgress, signal }).catch(error => {
    if (error?.name !== 'AbortError') console.debug('[semantic:vectorsFor]', error?.message || error);
    return null;
  });
  if (!timeoutMs) return work;
  return Promise.race([work, new Promise(resolve => setTimeout(() => resolve(null), timeoutMs))]);
}

// ---------- sklep i magazyn ----------
const inventoryNames = () => [...new Set(getInventoryItems().map(item => String(item?.name || item?.product || '').trim()).filter(Boolean))];
export const draftText = entry => String(entry.originalText || entry.description || '').trim();

function scoreFn(vectors, text) {
  const query = vectors?.get(text);
  if (!query) return null;
  return name => {
    const vector = vectors.get(name);
    return vector ? cosine(query, vector) : NaN;
  };
}

// Podpowiedzi dla jednego szkicu: zmienia entry.storeSuggestion / entry.inventorySuggestion. Zwraca true przy zmianie.
export function suggestForDraft(entry, vectors = null) {
  const before = JSON.stringify([entry.storeSuggestion, entry.inventorySuggestion]);
  const text = draftText(entry);
  const vectorScore = scoreFn(vectors, text);
  if (!entry.store) {
    const store = matchStore(text, { candidates: storeCandidates(state.allEntries), learned: safeKvGet(STORE_ALIASES_KEY, {}), vectorScore });
    if (store) { entry.storeSuggestion = store; entry.storeHint = store; } else delete entry.storeSuggestion;
  } else delete entry.storeSuggestion;
  const items = getInventoryItems();
  if (!entry.inventoryProduct && items.length) {
    const product = matchInventory(text, items, { learned: safeKvGet(INVENTORY_ALIASES_KEY, {}), vectorScore });
    if (product) { entry.inventorySuggestion = product; entry.inventoryHint = product; } else delete entry.inventorySuggestion;
  } else delete entry.inventorySuggestion;
  return before !== JSON.stringify([entry.storeSuggestion, entry.inventorySuggestion]);
}

// Po rozpoznaniu: od razu podpowiedzi tekstowe, potem (gdy model jest dostępny) dokładniejsze z modelem.
export async function refineDraftSuggestions(drafts, isCurrent, rerender) {
  if (!drafts.length || !modelEnabled()) return;
  const names = [...storeCandidates(state.allEntries).map(candidate => candidate.name), ...inventoryNames()];
  const vectors = await vectorsFor([...drafts.map(draftText), ...names], { autoLoad: true, timeoutMs: 120000 });
  if (!vectors || !isCurrent()) return;
  let changed = false;
  for (const entry of drafts) changed = suggestForDraft(entry, vectors) || changed;
  if (changed) rerender();
}

export function storeOptionsHtml() {
  return storeCandidates(state.allEntries).map(candidate => '<option value="' + escapeHtml(candidate.name) + '"></option>').join('');
}
export const hasInventory = () => getInventoryItems().length > 0;
export const inventoryOptions = () => inventoryNames().sort((a, b) => a.localeCompare(b, 'pl'));

// Nauka po zapisie: zapamiętujemy tylko to, czego dopasowanie tekstowe samo nie znalazło
// (użytkownik zmienił/wpisał wartość albo zaakceptował podpowiedź modelu) – działa potem także bez modelu.
export function learnFromSavedDrafts(drafts) {
  let stores = safeKvGet(STORE_ALIASES_KEY, {});
  let products = safeKvGet(INVENTORY_ALIASES_KEY, {});
  let changed = 0;
  for (const entry of drafts) {
    const text = draftText(entry);
    const storeHint = entry.storeHint;
    if (entry.store && (!storeHint || storeHint.name !== entry.store || storeHint.source === 'model')) { stores = learnAliases(stores, text, entry.store); changed += 1; }
    const productHint = entry.inventoryHint;
    if (entry.inventoryProduct && (!productHint || productHint.name !== entry.inventoryProduct || productHint.source === 'model')) { products = learnAliases(products, text, entry.inventoryProduct); changed += 1; }
  }
  if (changed) {
    try { kvSet(STORE_ALIASES_KEY, stores); kvSet(INVENTORY_ALIASES_KEY, products); } catch (error) { reportError('semantic:learn', error, { silent: true }); }
  }
  return changed;
}

// ---------- indeksowanie w tle ----------
let indexGeneration = 0;
// Polska odmiana: 1 wynik, 2–4 wyniki (bez 12–14), pozostałe – wyników.
const resultsWord = n => (n === 1 ? 'wynik' : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? 'wyniki' : 'wyników');

const idle = () => new Promise(resolve => (globalThis.requestIdleCallback ? globalThis.requestIdleCallback(() => resolve(), { timeout: 1500 }) : setTimeout(resolve, 60)));

// Liczy wektory opisów z historii, gdy model jest już dostępny (nie wczytuje go sam). Nie blokuje interfejsu:
// partie po 16 opisów, przerwy na bezczynność przeglądarki. Ponowne wywołanie przerywa poprzednie.
export async function scheduleBackgroundIndexing() {
  const generation = ++indexGeneration;
  if (!(await modelReady())) return;
  const texts = [...new Set(state.allEntries.map(entryMeaningText).filter(Boolean))];
  const status = byId('embedIndexStatus');
  const setStatus = text => { if (status) status.textContent = text; };
  try {
    for (let start = 0; start < texts.length; start += 64) {
      if (generation !== indexGeneration) return;
      await idle();
      await vectorStore.get(texts.slice(start, start + 64), { autoLoad: false });
      setStatus('Indeks znaczeniowy historii: ' + Math.min(texts.length, start + 64) + ' z ' + texts.length + ' opisów (liczony w tle, zapisany na tym urządzeniu).');
    }
    if (generation === indexGeneration) setStatus('Indeks znaczeniowy historii gotowy: ' + texts.length + ' opisów (model ' + vectorStore.modelId() + ').');
  } catch (error) {
    if (generation === indexGeneration) setStatus('Indeksowanie wstrzymane: ' + (error?.message || 'błąd modelu') + '. Wyszukiwanie działa tekstowo.');
  }
}

// ---------- wyszukiwanie po znaczeniu ----------
let searchGeneration = 0;
let searchTimer = 0;

export function semanticSearchEnabled() {
  return Boolean(byId('semanticSearch')?.checked);
}

function setSearchStatus(text) {
  const node = byId('semanticStatus');
  if (node) { node.textContent = text; node.hidden = !text; }
}

// Wywoływane z applyFilters: base = wpisy po pozostałych filtrach. Od razu wynik tekstowy, po chwili – po znaczeniu.
export function semanticFilter(query, base, render) {
  const generation = ++searchGeneration;
  clearTimeout(searchTimer);
  const textRanked = rankEntriesByText(query, base);
  state.semanticScores = new Map(textRanked.map(item => [item.entry.id, { score: item.score, method: 'tekst' }]));
  if (!modelEnabled()) {
    setSearchStatus('Model znaczeniowy jest wyłączony lub niepobrany – wyniki z dopasowania tekstowego (z tolerancją literówek, bez synonimów). Model pobierzesz w Ustawieniach.');
    return textRanked.map(item => item.entry);
  }
  setSearchStatus('Szukam po znaczeniu… Na razie widać wyniki tekstowe.');
  searchTimer = setTimeout(async () => {
    const texts = [query, ...base.map(entryMeaningText)];
    const vectors = await vectorsFor(texts, {
      autoLoad: true,
      onProgress: (done, total) => { if (generation === searchGeneration && total > 20) setSearchStatus('Szukam po znaczeniu… przeliczono ' + done + ' z ' + total + ' opisów (tylko za pierwszym razem, potem z pamięci).'); }
    });
    if (generation !== searchGeneration) return;
    if (!vectors?.get(query)) {
      setSearchStatus('Model znaczeniowy jest teraz niedostępny – wyniki z dopasowania tekstowego.');
      return;
    }
    const ranked = rankEntriesByMeaning(query, vectors.get(query), base, vectors);
    state.semanticScores = new Map(ranked.map(item => [item.entry.id, { score: item.score, method: 'model' }]));
    render(ranked.map(item => item.entry));
    setSearchStatus('Po znaczeniu (EmbeddingGemma 2): ' + ranked.length + ' ' + resultsWord(ranked.length) + ' z podobieństwem co najmniej ' + scorePercent(SEARCH_THRESHOLD) + ', od najlepiej pasujących.');
  }, 350);
  return textRanked.map(item => item.entry);
}

export function clearSemanticSearch() {
  ++searchGeneration;
  clearTimeout(searchTimer);
  state.semanticScores = null;
  setSearchStatus('');
}

export function scoreBadgeHtml(entry) {
  const info = state.semanticScores?.get(entry.id);
  if (!info) return '';
  return ' <span class="score-badge" title="' + (info.method === 'model' ? 'Podobieństwo znaczenia (model)' : 'Podobieństwo tekstu') + '">' + scorePercent(info.score) + '</span>';
}

// ---------- duplikaty ----------
const ignoredPairs = () => new Set(safeKvGet(IGNORED_PAIRS_KEY, []));
function ignorePair(key) {
  const list = [...ignoredPairs(), key].slice(-2000);
  try { kvSet(IGNORED_PAIRS_KEY, [...new Set(list)]); } catch (error) { reportError('semantic:ignorePair', error, { silent: true }); }
}

const entryLine = entry => escapeHtml(entry.entryDate) + ' · <b>' + escapeHtml(formatMoney(entry.amount)) + '</b> · ' + escapeHtml(entry.description || entry.category || '—')
  + (entry.store ? ' · ' + escapeHtml(entry.store) : '') + ' <small>(' + escapeHtml(entry.category || 'Inne') + ', ' + escapeHtml(entry.paymentMethod || 'nieokreślona') + ')</small>';

function choiceDialog({ title, html, choices }) {
  let dialog = byId('duplicateDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'duplicateDialog';
    dialog.className = 'app-dialog duplicate-dialog';
    dialog.setAttribute('aria-labelledby', 'duplicateDialogTitle');
    document.body.appendChild(dialog);
  }
  dialog.innerHTML = '<form method="dialog"><h2 id="duplicateDialogTitle"></h2><div class="duplicate-dialog-body"></div><div class="form-actions"></div></form>';
  dialog.querySelector('h2').textContent = title;
  dialog.querySelector('.duplicate-dialog-body').innerHTML = html;
  dialog.querySelector('.form-actions').innerHTML = choices.map(choice => '<button type="submit" value="' + choice.value + '" class="' + (choice.className || '') + '">' + escapeHtml(choice.label) + '</button>').join('');
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue || 'cancel'), { once: true });
    dialog.returnValue = 'cancel';
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    dialog.querySelector('button')?.focus();
  });
}

// 3.0: duplikaty w obrębie jednej partii (np. ta sama pozycja podyktowana dwa razy). Oznaczamy późniejszą pozycję.
export function findDuplicatesWithinBatch(drafts, { vectors = null, ignored = new Set() } = {}) {
  const indexed = drafts.map((entry, index) => ({ ...entry, __batchIndex: index, syncId: entry.syncId || 'partia-' + index }));
  const found = new Map();
  for (const pair of findDuplicatePairs(indexed, { vectors, ignored })) {
    const [first, second] = pair.a.__batchIndex < pair.b.__batchIndex ? [pair.a, pair.b] : [pair.b, pair.a];
    if (found.has(second.__batchIndex)) continue;
    found.set(second.__batchIndex, { index: second.__batchIndex, entry: drafts[second.__batchIndex], match: drafts[first.__batchIndex], matchIndex: first.__batchIndex, inBatch: true, score: pair.score, reason: pair.reason, method: pair.method });
  }
  return [...found.values()].sort((a, b) => a.index - b.index);
}

// Duplikaty nowych wpisów (zapisane wpisy + ta sama partia). Model, gdy jest wczytany; inaczej porównanie tekstowe.
export async function detectDuplicates(drafts, existing = state.allEntries) {
  if (!drafts.length) return [];
  const texts = [...new Set([...textsNeedingVectors(existing, drafts), ...textsNeedingVectors(drafts)])];
  const vectors = texts.length ? await vectorsFor(texts, { autoLoad: false, timeoutMs: 4000 }) : null;
  const ignored = ignoredPairs();
  const found = existing.length ? findDuplicatesForNew(drafts, existing, { vectors, ignored }) : [];
  const flagged = new Set(found.map(item => item.index));
  for (const item of findDuplicatesWithinBatch(drafts, { vectors, ignored })) if (!flagged.has(item.index)) found.push(item);
  return found.sort((a, b) => a.index - b.index);
}

// Przed zapisem: zwraca listę szkiców do zapisania (wszystkie, bez podejrzanych) albo null (anulowano).
export async function confirmDuplicatesBeforeSave(drafts, existing = state.allEntries) {
  if (!drafts.length) return drafts;
  const found = await detectDuplicates(drafts, existing);
  if (!found.length) return drafts;
  const single = drafts.length === 1;
  const html = '<p>' + (single ? 'Ten wpis wygląda na już zapisany:' : found.every(item => item.inBatch) ? 'Część pozycji powtarza się w tej partii:' : 'Część pozycji wygląda na już zapisane albo powtarza się w tej partii:') + '</p><ul class="duplicate-list">'
    + found.map(item => '<li>' + (single ? '' : '<b>Pozycja ' + (item.index + 1) + ':</b> ') + entryLine(item.entry)
      + '<br>↔ ' + (item.inBatch ? 'pozycja ' + (item.matchIndex + 1) + ' w tej partii: ' : 'zapisany: ') + entryLine(item.match) + '<br><small>' + escapeHtml(item.reason) + (item.method === 'model' ? ' · podobieństwo ' + scorePercent(item.score) : '') + '</small></li>').join('')
    + '</ul><p><small>Program niczego nie usuwa sam. Wybierz, co zrobić.</small></p>';
  const choices = single
    ? [{ value: 'all', label: 'Zapisz mimo to' }, { value: 'cancel', label: 'Nie zapisuj', className: 'ghost' }]
    : [{ value: 'all', label: 'Zapisz wszystkie' }, { value: 'skip', label: 'Zapisz bez podejrzanych (' + found.length + ')', className: 'secondary' }, { value: 'cancel', label: 'Anuluj', className: 'ghost' }];
  const answer = await choiceDialog({ title: 'Możliwy duplikat', html, choices });
  if (answer === 'all') return drafts;
  if (answer === 'skip') {
    const skip = new Set(found.map(item => item.index));
    return drafts.filter((_, index) => !skip.has(index));
  }
  return null;
}

// 3.0: import – możliwe duplikaty już zapisanych wpisów (wpisy o tym samym identyfikatorze to aktualizacje, nie duplikaty).
export async function findImportDuplicates(entries) {
  return detectDuplicates(entries || [], state.allEntries);
}

export function duplicateChoiceDialog(options) {
  return choiceDialog(options);
}
export { entryLine as duplicateEntryLine };

// ---------- wektory do podpowiedzi z historii i do raportów ----------
// Tylko gdy model jest już dostępny (nie wczytuje go sam). Wektory historii pochodzą z indeksu liczonego w tle.
export async function neighborVectors(drafts, history) {
  if (!modelEnabled() || !(await modelReady())) return null;
  const texts = [...new Set([...drafts, ...recentHistory(history)].map(entryMeaningText).filter(Boolean))];
  return vectorsFor(texts, { autoLoad: false, timeoutMs: 20000 });
}

export async function descriptionVectors(texts, timeoutMs = 8000) {
  if (!modelEnabled() || !(await modelReady())) return null;
  const unique = [...new Set(texts.map(text => String(text || '').trim()).filter(Boolean))];
  return unique.length ? vectorsFor(unique, { autoLoad: false, timeoutMs }) : null;
}

// ---------- wyszukiwanie po znaczeniu w krótkich nazwach (magazyn, baza reguł) ----------
export const NAME_TEXT_THRESHOLD = 0.62;
export const NAME_MODEL_THRESHOLD = 0.8;
const nameSearchState = new Map();

// Zwraca Map nazwa → { score, method } od razu (tekst), a gdy model jest dostępny – po chwili wywołuje onUpdate z wynikiem po znaczeniu.
export function semanticNameMatches(scope, query, names, onUpdate) {
  const clean = String(query || '').trim();
  const result = new Map();
  if (!clean) { nameSearchState.delete(scope); return result; }
  const literal = fold(clean);
  for (const name of names) {
    const score = Math.max(textSimilarity(clean, name), fold(name).includes(literal) ? 1 : 0);
    if (score >= NAME_TEXT_THRESHOLD) result.set(name, { score, method: 'tekst' });
  }
  const key = clean + '|' + names.length;
  const cached = nameSearchState.get(scope);
  if (cached?.key === key && cached.model) {
    for (const [name, value] of cached.model) if (!result.has(name) || result.get(name).score < value.score) result.set(name, value);
    return result;
  }
  if (modelEnabled() && typeof onUpdate === 'function') {
    nameSearchState.set(scope, { key, model: null });
    setTimeout(async () => {
      const vectors = await descriptionVectors([clean, ...names], 15000);
      if (nameSearchState.get(scope)?.key !== key || !vectors?.get(clean)) return;
      const queryVector = vectors.get(clean);
      const model = new Map();
      for (const name of names) {
        const vector = vectors.get(String(name).trim());
        const score = vector ? cosine(queryVector, vector) : 0;
        if (score >= NAME_MODEL_THRESHOLD) model.set(name, { score, method: 'model' });
      }
      nameSearchState.set(scope, { key, model });
      onUpdate();
    }, 300);
  }
  return result;
}

let duplicatePairs = [];

function renderDuplicatesPanel(message = '') {
  const panel = byId('duplicatesPanel');
  if (!panel) return;
  panel.hidden = false;
  const head = '<div class="panel-title-row"><h3>Możliwe duplikaty</h3><button type="button" class="ghost" data-dup-action="close">Zamknij</button></div>'
    + '<p class="field-help" role="status">' + escapeHtml(message) + '</p>';
  panel.innerHTML = head + (duplicatePairs.length
    ? '<ol class="duplicate-pairs">' + duplicatePairs.map((pair, index) => '<li class="duplicate-pair" data-dup-index="' + index + '">'
      + '<div class="duplicate-entry">A: ' + entryLine(pair.a) + '</div><div class="duplicate-entry">B: ' + entryLine(pair.b) + '</div>'
      + '<small>' + escapeHtml(pair.reason) + (pair.method === 'model' ? ' · podobieństwo ' + scorePercent(pair.score) : '') + '</small>'
      + '<div class="form-actions"><button type="button" class="secondary" data-dup-action="merge">Scal (zostaw A)</button>'
      + '<button type="button" class="danger-outline" data-dup-action="delete-a">Usuń A</button>'
      + '<button type="button" class="danger-outline" data-dup-action="delete-b">Usuń B</button>'
      + '<button type="button" class="ghost" data-dup-action="ignore">To nie duplikat</button></div></li>').join('') + '</ol>'
    : '');
}

export async function findDuplicatesInHistory() {
  const entries = state.allEntries;
  duplicatePairs = [];
  renderDuplicatesPanel('Szukam duplikatów we wczytanych latach (' + entries.length + ' wpisów)…');
  const texts = textsNeedingVectors(entries);
  const vectors = texts.length ? await vectorsFor(texts, {
    autoLoad: true,
    onProgress: (done, total) => renderDuplicatesPanel('Porównuję znaczenie opisów… ' + done + ' z ' + total + '.')
  }) : null;
  duplicatePairs = findDuplicatePairs(entries, { vectors, ignored: ignoredPairs() });
  const method = vectors ? 'kwota ±1%, data ±3 dni i podobne znaczenie opisu (model EmbeddingGemma 2)' : 'kwota ±1%, data ±3 dni i podobny tekst opisu (model niedostępny – porównanie tekstowe)';
  renderDuplicatesPanel(duplicatePairs.length
    ? 'Znaleziono par: ' + duplicatePairs.length + ' (' + method + '). Nic nie zostanie usunięte bez Twojej decyzji.'
    : 'Nie znaleziono podejrzanych par (' + method + ').');
}

async function removeEntry(entry) {
  rememberDeletedEntry(entry);
  await deleteEntry(entry.id, { entry });
}

export async function handleDuplicatesClick(event) {
  const button = event.target.closest('[data-dup-action]');
  if (!button) return;
  const action = button.dataset.dupAction;
  if (action === 'close') { byId('duplicatesPanel').hidden = true; return; }
  const index = Number(button.closest('[data-dup-index]')?.dataset.dupIndex);
  const pair = duplicatePairs[index];
  if (!pair) return;
  try {
    if (action === 'ignore') {
      ignorePair(pair.key);
      duplicatePairs.splice(index, 1);
      renderDuplicatesPanel('Para oznaczona jako „to nie duplikat” – nie pokażemy jej ponownie.');
      return;
    }
    if (action === 'merge') {
      if (!(await confirmDialog('Scalić wpisy? Zostanie wpis A (kwota i data bez zmian), uzupełniony o brakujące dane i znaczniki z B. Wpis B zostanie usunięty.', { okLabel: 'Scal' }))) return;
      await saveEntry(mergeEntries(pair.a, pair.b), { localEdit: true });
      await removeEntry(pair.b);
    } else {
      const target = action === 'delete-a' ? pair.a : pair.b;
      if (!(await confirmDialog('Usunąć wpis: ' + (target.description || target.category) + ' (' + formatMoney(target.amount) + ', ' + target.entryDate + ')?', { okLabel: 'Usuń' }))) return;
      await removeEntry(target);
    }
    const gone = action === 'delete-a' ? pair.a : pair.b;
    duplicatePairs = duplicatePairs.filter(item => item.a.syncId !== gone.syncId && item.b.syncId !== gone.syncId);
    await reloadEntries();
    scheduleDropboxAutoSync();
    renderDuplicatesPanel(action === 'merge' ? 'Wpisy scalone.' : 'Wpis usunięty.');
  } catch (error) {
    showMessage(error.message || 'Nie udało się wykonać operacji.', 'error');
  }
}

export { pairKey };
