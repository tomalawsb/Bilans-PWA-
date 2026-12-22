import { applyBilansAiRules, getAllCategories, isKnownCategory, normalizeKnownCategory } from './categories.js?v=3.0-2212261725';
import { normalizeScope } from './config.js?v=3.0-2212261725';
import { el } from './dom.js?v=3.0-2212261725';
import { callJsonAi } from './inventory-ai.js?v=3.0-2212261725';
import { applyLearningToEntry, normalizeLearningPhrase } from './learning.js?v=3.0-2212261725';
import { cleanEntryTags, normalizeTags } from './money.js?v=3.0-2212261725';
import { neighborSuggestionsFor } from './neighbors.js?v=3.0-2212261725';
import { neighborVectors } from './semantic.js?v=3.0-2212261725';
import { hasRuleGroup, resolveReportGroup } from './tag-rules.js?v=3.0-2212261725';
import { renderParsePreview } from './parse-preview.js?v=3.0-2212261725';
import { applyExplicitUserRules, detectExplicitCommands, detectExplicitEntryType, detectExplicitScope, validateParsedEntry } from './parser.js?v=3.0-2212261725';
import { state } from './state.js?v=3.0-2212261725';
import { escapeHtml, normalizeInventoryConfidence } from './ui-common.js?v=3.0-2212261725';

function getBilansAiResponseSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      wpisy: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            indeks: { type: 'integer' },
            typ: { type: 'string', enum: ['wydatek', 'przychód'] },
            rodzaj: { type: 'string', enum: ['domowe', 'firmowe', 'nieokreślone'] },
            kategoria: { type: 'string' },
            platnosc: { type: 'string', enum: ['nieokreślona', 'gotówka', 'karta', 'bank', 'blik', 'inne'] },
            opis: { type: 'string' },
            pewnosc: { type: 'number' },
            uwagi: { type: 'string' }
          },
          required: ['indeks', 'typ', 'rodzaj', 'kategoria', 'platnosc', 'opis', 'pewnosc', 'uwagi']
        }
      }
    },
    required: ['wpisy']
  };
}

function buildBilansAiPrompt(sourceText, drafts) {
  const compact = drafts.map((entry, index) => ({
    indeks: index,
    tekst: entry.learningSourceText || entry.originalText || entry.description || '',
    propozycja: {
      typ: entry.entryType,
      rodzaj: normalizeScope(entry.scope),
      kategoria: entry.category,
      platnosc: entry.paymentMethod,
      opis: entry.description,
      kwota: entry.amount,
      data: entry.entryDate
    }
  }));

  return `Jesteś polskim modułem klasyfikacji wpisów finansowych. Popraw propozycje parsera i zwróć wyłącznie JSON zgodny ze schematem.

Najważniejsze reguły:
- Jawne słowa określające typ są bezwzględne. „dochód”, „przychód”, „zarobek”, „zysk”, „utarg”, „wynagrodzenie” i „pensja” oznaczają przychód. „wydatek”, „koszt”, „koszty”, „koszta”, „zakup” i „zapłaciłem” oznaczają wydatek.
- Nie zmieniaj znaczenia jawnych słów nawet wtedy, gdy pozostała treść wygląda inaczej.
- Rodzaj wybierz jako domowe, firmowe albo nieokreślone.
- Pole platnosc przepisz dokładnie z propozycji lokalnej. Nie wolno Ci zgadywać ani zmieniać sposobu płatności na podstawie sklepu, kategorii lub historii. Jawne słowa płatności rozpoznaje parser lokalny: karta/kartą → karta, gotówka/gotówką → gotówka, BLIK → blik, przelew/bank/z konta → bank.
- Jawne słowa rodzaju są bezwzględne: firmowe/do firmy/na firmę/służbowe → firmowe; domowe/prywatne/prywatnie/do domu/dla domu → domowe. Program i tak nadpisze Twoją odpowiedź tymi słowami.
- Kategorię wybierz wyłącznie z tej listy: ${getAllCategories().join(', ')}.
- Nie wymyślaj danych. Przy niepewności zachowaj propozycję lokalną i obniż pewność.
- Kwoty i daty są już rozpoznane lokalnie; nie zwracaj ich i nie próbuj ich przeliczać.

Pełny tekst użytkownika:
${String(sourceText || '')}

Pozycje do klasyfikacji:
${JSON.stringify(compact, null, 2)}`;
}

export function applyBilansAiAnalysis(drafts, payload) {
  const results = Array.isArray(payload?.wpisy) ? payload.wpisy : [];
  const byIndex = new Map(results.map(item => [Number(item?.indeks), item]));

  return drafts.map((entry, index) => {
    const raw = byIndex.get(index);
    if (!raw) return entry;

    const sourceText = entry.learningSourceText || entry.originalText || entry.description || '';
    const explicitType = detectExplicitEntryType(sourceText);
    const explicitScope = detectExplicitScope(sourceText);
    const explicitPayment = detectExplicitCommands(sourceText).paymentMethod;
    const aiCategory = isKnownCategory(raw.kategoria) ? normalizeKnownCategory(raw.kategoria, entry.category) : entry.category;
    const confidence = normalizeInventoryConfidence(raw.pewnosc);
    let next = {
      ...entry,
      entryType: explicitType || (raw.typ === 'przychód' ? 'przychód' : 'wydatek'),
      scope: explicitScope || normalizeScope(raw.rodzaj || entry.scope),
      category: aiCategory || entry.category || 'Inne',
      // AI nie zgaduje płatności. Jawne słowo z bieżącego tekstu wygrywa,
      // a bez niego zachowujemy wynik lokalnego parsera (bez informacji: nieokreślona).
      paymentMethod: explicitPayment || entry.paymentMethod,
      description: String(raw.opis || entry.description || '').trim() || entry.description,
      aiConfidence: confidence,
      aiNotes: String(raw.uwagi || '').trim(),
      tags: cleanEntryTags(entry.tags ?? [], aiCategory || entry.category),
      recognitionMethod: 'ai'
    };

    // Nauczone przez użytkownika reguły mają pierwszeństwo przed zewnętrzną AI,
    // z wyjątkiem jawnych słów typu/rodzaju obecnych w aktualnym tekście.
    next = applyLearningToEntry(next, { originalCategory: next.category, sourceText });
    if (explicitType) next.entryType = explicitType;
    if (explicitScope) next.scope = explicitScope;
    next = applyBilansAiRules(next, sourceText);
    // Jawne słowa użytkownika (płatność, domowe/firmowe, typ) zawsze wygrywają z AI.
    next = validateParsedEntry(applyExplicitUserRules(next, entry.explicitCommands || detectExplicitCommands(sourceText)));
    if (!next.amount) next.amount = entry.amount;
    if (confidence > 0) next.aiConfidence = confidence;
    if (String(raw.uwagi || '').trim()) next.aiNotes = String(raw.uwagi).trim();

    return {
      ...next,
      learningOriginalCategory: next.category || 'Inne',
      learningOriginalType: next.entryType || '',
      learningOriginalScope: normalizeScope(next.scope),
      learningOriginalPaymentMethod: next.paymentMethod || '',
      learningSourceText: sourceText,
      explicitCommands: entry.explicitCommands
    };
  });
}

export async function callBilansAi(sourceText, drafts) {
  return callJsonAi({
    prompt: buildBilansAiPrompt(sourceText, drafts),
    schema: getBilansAiResponseSchema(),
    schemaName: 'bilans_analysis'
  });
}

export function modelExamples() {
  const seen = new Set();
  const examples = [];
  const corrected = new Set(state.learningRules.map(rule => normalizeLearningPhrase(rule.phrase)));
  const sources = [
    ...state.learningRules.filter(rule => !rule.disabled).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .map(rule => ({ ...rule, text: rule.phrase, correction: true })),
    ...[...state.allEntries].sort((a, b) => String(b.updatedAt || b.entryDate).localeCompare(String(a.updatedAt || a.entryDate)))
      .map(entry => ({ ...entry, text: entry.description || entry.originalText }))
  ];
  for (const source of sources) {
    const text = String(source.text || '').trim().slice(0, 512);
    const key = normalizeLearningPhrase(text);
    const identity = source.correction ? key : JSON.stringify([key, source.category, source.scope, source.entryType]);
    if (!text || !key || seen.has(identity) || !isKnownCategory(source.category)) continue;
    if (!source.correction && corrected.has(key)) continue;
    if (state.learningRules.some(rule => rule.disabled && normalizeLearningPhrase(rule.phrase) === key)) continue;
    seen.add(identity);
    examples.push({ text, category: source.category, scope: source.scope || '', entryType: source.entryType || '' });
    if (examples.length === 200) break;
  }
  return examples;
}

// 3.0: odcisk tylko tych pól, które wpisuje lub zmienia użytkownik (tekst, typ, rodzaj, kategoria, kwota, data).
// Propozycje sklepu i magazynu dopisywane w tle przez model NIE unieważniają podpowiedzi kategorii.
export function draftFingerprint(drafts) {
  return JSON.stringify((drafts || []).map(entry => [
    String(entry.originalText || ''), String(entry.description || ''), entry.entryType || '', normalizeScope(entry.scope),
    entry.category || '', Number(entry.amount) || 0, entry.entryDate || ''
  ]));
}

// Model przyjmuje najwyżej 30 pozycji naraz – dłuższe listy dzielimy na partie (każda pozycja dostaje podpowiedź).
export const MODEL_SUGGEST_BATCH = 30;

export async function suggestInBatches(queries, examples, isCurrent) {
  const results = [];
  for (let start = 0; start < queries.length; start += MODEL_SUGGEST_BATCH) {
    const part = queries.slice(start, start + MODEL_SUGGEST_BATCH);
    const answer = await window.BilansEmbed.suggest(part, examples);
    if (!isCurrent()) return null;
    for (let index = 0; index < part.length; index += 1) results.push((answer || [])[index] || {});
  }
  return results;
}

function explicitScopeOf(entry) {
  const commands = entry.explicitCommands || detectExplicitCommands(entry.originalText || entry.description);
  return commands.scope || '';
}

// Podpowiedzi: kategoria i rodzaj z modelu (gdy włączony) + tagi, grupa i rodzaj z najbardziej podobnych wpisów historii
// (z modelem po znaczeniu, bez modelu po tekście). Użytkownik decyduje przyciskiem „Zastosuj podpowiedź”.
export async function requestModelSuggestions(requestId = state.parseRequestId) {
  if (state.parseSaveInProgress || !state.parsedDrafts.length) return;
  const drafts = state.parsedDrafts;
  const fingerprint = draftFingerprint(drafts);
  const isCurrent = () => requestId === state.parseRequestId && !state.parseSaveInProgress;
  const modelOn = Boolean(window.BilansEmbed?.enabled?.());
  let suggestions = [];
  if (modelOn) {
    const queries = drafts.map(entry => {
      const text = String(entry.originalText || entry.description || '').trim().slice(0, 512);
      const commands = entry.explicitCommands || detectExplicitCommands(text);
      return { text, entryType: commands.entryType || entry.entryType || '', scope: commands.scope || '' };
    });
    const batched = await suggestInBatches(queries, modelExamples(), isCurrent);
    if (!batched) return;
    suggestions = batched;
  }
  const vectors = modelOn ? await neighborVectors(drafts, state.allEntries) : null;
  if (!isCurrent()) return;
  if (draftFingerprint(state.parsedDrafts) !== fingerprint) {
    window.BilansEmbed?.status?.('Model: podgląd zmienił się podczas analizy. Możesz ponowić podpowiedzi.');
    return;
  }
  const neighborResults = neighborSuggestionsFor(state.parsedDrafts, state.allEntries, { vectors, groupOf: resolveReportGroup, hasRuleGroup, explicitScopeOf });
  let changed = false;
  state.parsedDrafts.forEach((entry, index) => {
    const raw = suggestions[index] || {};
    const near = neighborResults[index]?.suggestion || {};
    const explicitScope = explicitScopeOf(entry);
    const suggestion = {};
    if (isKnownCategory(raw.category?.value) && raw.category.value !== 'Inne' && raw.category.value !== entry.category) suggestion.category = raw.category;
    else if (!modelOn && near.category && isKnownCategory(near.category.value)) suggestion.category = near.category;
    if (!explicitScope && ['firmowe', 'domowe'].includes(raw.scope?.value) && raw.scope.value !== entry.scope) suggestion.scope = raw.scope;
    else if (!explicitScope && near.scope) suggestion.scope = near.scope;
    if (near.tags) suggestion.tags = near.tags;
    if (near.reportGroup) suggestion.reportGroup = near.reportGroup;
    if (Object.keys(suggestion).length || entry.modelSuggestion) changed = true;
    if (Object.keys(suggestion).length) entry.modelSuggestion = suggestion;
    else delete entry.modelSuggestion;
  });
  if (changed) renderParsePreview();
}

export function renderModelSuggestionHtml(suggestion) {
  const rows = [['category', 'Kategoria'], ['scope', 'Rodzaj'], ['reportGroup', 'Grupa'], ['tags', 'Tagi']].filter(([key]) => suggestion[key]);
  const valueText = item => (Array.isArray(item.value) ? item.value.join(', ') : String(item.value));
  return `<aside class="model-suggestion"><strong>Podpowiedź z podobnych wpisów</strong>
    ${rows.map(([key, label]) => `<p>${label}: <b>${escapeHtml(valueText(suggestion[key]))}</b><br><small>Podobny przykład: „${escapeHtml(suggestion[key].example)}”</small></p>`).join('')}
    <small>To podobieństwo opisów, nie pewność poprawnego przypisania.</small>
    <div class="form-actions"><button type="button" data-parse-action="model-apply">Zastosuj podpowiedź</button>
    <button type="button" class="ghost" data-parse-action="model-dismiss">Pomiń</button></div></aside>`;
}

export function applyModelSuggestion(entry) {
  const suggestion = entry.modelSuggestion;
  if (!suggestion) return entry;
  const commands = entry.explicitCommands || detectExplicitCommands(entry.originalText || entry.description);
  const next = { ...entry };
  if (isKnownCategory(suggestion.category?.value)) next.category = suggestion.category.value;
  if (!commands.scope && ['firmowe', 'domowe'].includes(suggestion.scope?.value)) next.scope = suggestion.scope.value;
  if (commands.scope) next.scope = commands.scope;
  if (Array.isArray(suggestion.tags?.value)) next.tags = normalizeTags([...(next.tags || []), ...suggestion.tags.value].join(','));
  if (suggestion.reportGroup?.value) { next.reportGroup = suggestion.reportGroup.value; next.reportGroupManual = true; }
  // Do not change amount, date, type, description or payment method.
  delete next.modelSuggestion;
  next.modelApplied = true;
  next.recognitionMethod = 'model';
  return next;
}

function getStickyTopOffset() {
  let offset = 0;
  for (const node of document.querySelectorAll('.app-header, .app-tabs')) {
    const style = window.getComputedStyle(node);
    if (!['sticky', 'fixed'].includes(style.position)) continue;
    const rect = node.getBoundingClientRect();
    // Liczymy tylko elementy przyklejone u góry ekranu (dolne menu telefonu pomijamy).
    if (rect.top < window.innerHeight / 2 && rect.bottom > 0) offset = Math.max(offset, rect.bottom);
  }
  return offset;
}

export function scrollToParseResult() {
  const target = el.parsePreview;
  if (!target || !target.offsetParent) return;
  window.requestAnimationFrame(() => {
    const top = target.getBoundingClientRect().top + window.scrollY - getStickyTopOffset() - 10;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  });
}