import { isKnownCategory, normalizeKnownCategory } from './categories.js?v=3.0-2312260913';
import { LEARNING_AUTO_CONFIRMATIONS, LEARNING_MAX_EXAMPLES, LEARNING_RULE_STORE, normalizeScope } from './config.js?v=3.0-2312260913';
import { txNamedStore } from './db.js?v=3.0-2312260913';
import { el } from './dom.js?v=3.0-2312260913';
import { parseDateTimeMs } from './entry-meta.js?v=3.0-2312260913';
import { normalizeTags } from './money.js?v=3.0-2312260913';
import { GROSZ_WORDS, MONEY_NUMBER_PATTERN, ZLOTY_WORDS, detectCategoryFromRules, detectExplicitEntryType, detectExplicitScope } from './parser.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2312260913';
import { getRuleSectionUpdatedAt, inferReportGroup, normalizeAlias, resolveReportGroup, touchRuleSection } from './tag-rules.js?v=3.0-2312260913';
import { confirmDialog, escapeHtml, showMessage } from './ui-common.js?v=3.0-2312260913';

export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const LEARNING_STOP_WORDS = new Set([
  'kupilem', 'kupilam', 'kupione', 'kupiony', 'kupiona', 'kupic', 'zakup', 'zakupy', 'zaplacilem', 'zaplacilam',
  'wydalem', 'wydalam', 'koszt', 'kosztowalo', 'paragon', 'faktura', 'rachunek', 'rachunki', 'dostalem', 'otrzymalem',
  'zarobilem', 'zarobek', 'przychod', 'dochod', 'zysk', 'utarg', 'wynagrodzenie', 'pensja', 'wplata', 'wplyw', 'gotowka', 'karta', 'bank', 'blik', 'inne',
  'domowe', 'firmowe', 'domowy', 'firmowy', 'domowa', 'firmowa', 'nieokreslone', 'dzieci', 'dziecko', 'dzieciom',
  'oraz', 'albo', 'czyli', 'jest', 'bylo', 'byla', 'byly', 'ten', 'ta', 'to', 'tego', 'tej', 'tych', 'dla', 'przez',
  'przy', 'nad', 'pod', 'bez', 'oraz', 'wraz', 'jako', 'szt', 'sztuk', 'sztuki', 'zlotych', 'zlote', 'zloty', 'pln'
]);

function learningStem(token) {
  let value = normalizeText(token).replace(/[^a-z0-9]/g, '');
  if (value.length <= 3) return value;
  const suffixes = ['ciom', 'ami', 'ach', 'ego', 'emu', 'owa', 'owe', 'owy', 'ych', 'ymi', 'owi', 'owego', 'owej', 'owym', 'ami', 'om', 'ow', 'em', 'ie', 'ia', 'iu', 'go', 'ej', 'y', 'a', 'e', 'i', 'u'];
  for (const suffix of suffixes) {
    if (value.endsWith(suffix) && value.length - suffix.length >= 3) {
      value = value.slice(0, -suffix.length);
      break;
    }
  }
  return value;
}

const LEARNING_STOP_STEMS = new Set(Array.from(LEARNING_STOP_WORDS, learningStem));

function learningTokens(value) {
  return normalizeText(value)
    .replace(new RegExp(`\\b${MONEY_NUMBER_PATTERN}\\s*(?:${ZLOTY_WORDS}|${GROSZ_WORDS})?\\b`, 'gi'), ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .map(learningStem)
    .filter(token => token.length >= 3 && !LEARNING_STOP_STEMS.has(token))
    .filter((token, index, array) => array.indexOf(token) === index);
}

export function normalizeLearningPhrase(value) {
  return learningTokens(value).join(' ');
}

function makeLearningPhrase(entryOrText) {
  const text = typeof entryOrText === 'string'
    ? entryOrText
    : [entryOrText?.description, entryOrText?.originalText].filter(Boolean).join(' ');
  const tokens = learningTokens(text);
  if (tokens.length >= 2) return tokens.slice(0, 7).join(' ');
  if (tokens.length === 1) return tokens[0];
  return normalizeAlias(text).split(/\s+/).slice(0, 7).join(' ');
}

function learningConfidence(rule) {
  const confirmations = Number(rule?.confirmations || 0);
  const misses = Number(rule?.misses || 0);
  const base = 52 + confirmations * 18 - misses * 20;
  return Math.max(15, Math.min(99, Math.round(base)));
}

export function normalizeLearningRule(rule) {
  const phrase = String(rule?.phrase || rule?.text || '').trim();
  const now = new Date().toISOString();
  const normalizedPhrase = normalizeLearningPhrase(phrase || rule?.normalizedPhrase || '');
  const idBase = normalizedPhrase || normalizeAlias(phrase) || String(Date.now());
  const rawScope = rule?.scope ?? rule?.entryScope ?? rule?.kind ?? '';
  const scope = rawScope ? normalizeScope(rawScope) : '';
  // Sposób płatności nie jest cechą sprzedawcy/kategorii i nie może być uczony.
  // Inaczej pojedyncza korekta np. sklepu utrwalałaby 'karta' dla kolejnych zakupów.
  const paymentMethod = '';
  const disabled = Boolean(rule?.disabled) || Number(rule?.misses || 0) >= 4 && Number(rule?.misses || 0) > Number(rule?.confirmations || 0);
  return {
    id: rule?.id || `learn-${idBase.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
    phrase: phrase || normalizedPhrase,
    normalizedPhrase,
    category: isKnownCategory(rule?.category) ? normalizeKnownCategory(rule.category, 'Inne') : 'Inne',
    entryType: ['przychód', 'wydatek', ''].includes(rule?.entryType) ? rule.entryType : '',
    scope,
    paymentMethod,
    reportGroup: String(rule?.reportGroup || '').trim(),
    confirmations: Math.max(1, Number(rule?.confirmations || 1)),
    misses: Math.max(0, Number(rule?.misses || 0)),
    examples: Array.isArray(rule?.examples) ? rule.examples.slice(-LEARNING_MAX_EXAMPLES).map(String) : [],
    source: rule?.source || 'correction',
    disabled,
    createdAt: rule?.createdAt || rule?.created_at || now,
    updatedAt: rule?.updatedAt || rule?.updated_at || now,
    lastMatchedAt: rule?.lastMatchedAt || '',
    lastMissedAt: rule?.lastMissedAt || ''
  };
}

function tokenMatchesLearning(ruleToken, sourceTokens) {
  if (sourceTokens.includes(ruleToken)) return true;
  if (ruleToken.length < 4) return false;
  return sourceTokens.some(token => {
    if (token === ruleToken) return true;
    if (token.length >= 4 && (token.startsWith(ruleToken) || ruleToken.startsWith(token))) return true;
    return Math.abs(token.length - ruleToken.length) <= 1 && levenshteinDistance(token, ruleToken) <= 1;
  });
}

export function levenshteinDistance(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let old = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = prev[j];
      prev[j] = Math.min(
        prev[j] + 1,
        prev[j - 1] + 1,
        old + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      old = temp;
    }
  }
  return prev[b.length];
}

function scoreLearningRule(rule, text, context = {}) {
  if (!rule || rule.disabled || !isKnownCategory(rule.category)) return 0;
  if (Number(rule.confirmations || 0) < LEARNING_AUTO_CONFIRMATIONS) return 0;
  if (isGenericLearningSource(text)) return 0;

  const sourceTokens = learningTokens(text);
  const ruleTokens = learningTokens(rule.normalizedPhrase || rule.phrase);
  if (!sourceTokens.length || !ruleTokens.length) return 0;

  const sourcePhrase = ` ${sourceTokens.join(' ')} `;
  const rulePhrase = ` ${ruleTokens.join(' ')} `;
  let phraseScore = sourcePhrase.includes(rulePhrase.trim()) ? 1 : 0;

  if (!phraseScore) {
    const matched = ruleTokens.filter(token => tokenMatchesLearning(token, sourceTokens)).length;
    const required = Math.max(1, Math.ceil(ruleTokens.length * 0.65));
    if (matched >= required) phraseScore = matched / ruleTokens.length;
  }

  if (phraseScore < 0.65) return 0;

  let score = Math.round(phraseScore * learningConfidence(rule));
  const explicitType = context.explicitType || detectExplicitEntryType(text);
  const explicitScope = context.explicitScope || detectExplicitScope(text);
  const currentType = context.entryType || explicitType || '';
  const currentScope = context.scope ? normalizeScope(context.scope) : '';

  // Jawny przychód/wydatek ma bezwzględny priorytet. Reguła sprzeczna z tekstem odpada.
  if (explicitType && rule.entryType && rule.entryType !== explicitType) return 0;
  if (explicitScope && rule.scope && normalizeScope(rule.scope) !== normalizeScope(explicitScope)) return 0;
  // Bez jawnego słowa „przychód/wydatek” bieżący typ jest tylko domyślną
  // propozycją parsera, więc nie może blokować nauczonej decyzji użytkownika.
  if (rule.entryType && currentType && rule.entryType === currentType) score += 12;
  if (rule.scope && currentScope && rule.scope === currentScope) score += 8;
  // Rodzaj nadany domyślnie przez parser nie jest decyzją użytkownika i nie
  // może obniżać wyniku zapisanej korekty.
  if (phraseScore === 1) score += 10;
  if (Number(rule.misses || 0) > 0) score -= Number(rule.misses || 0) * 5;

  return Math.max(0, Math.min(99, Math.round(score)));
}

function findBestLearningRule(text, context = {}) {
  const candidates = state.learningRules
    .map(rule => ({ rule, score: scoreLearningRule(rule, text, context) }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score
      || Number(b.rule.confirmations || 0) - Number(a.rule.confirmations || 0)
      || parseDateTimeMs(b.rule.updatedAt) - parseDateTimeMs(a.rule.updatedAt));
  return candidates[0] || null;
}

function trainingSimilarity(rule, phrase) {
  const ruleTokens = learningTokens(rule?.normalizedPhrase || rule?.phrase || '');
  const phraseTokens = learningTokens(phrase);
  if (!ruleTokens.length || !phraseTokens.length) return 0;
  const matched = ruleTokens.filter(token => tokenMatchesLearning(token, phraseTokens)).length;
  return matched / Math.max(ruleTokens.length, phraseTokens.length);
}

function findSimilarLearningRuleForTraining(phrase, category, entryType = '', scope = '') {
  return state.learningRules
    .filter(rule => rule.category === category)
    .filter(rule => !entryType || !rule.entryType || rule.entryType === entryType)
    .filter(rule => !scope || !rule.scope || rule.scope === normalizeScope(scope))
    .map(rule => ({ rule, score: trainingSimilarity(rule, phrase) }))
    .filter(item => item.score >= 0.55)
    .sort((a, b) => b.score - a.score || Number(b.rule.confirmations || 0) - Number(a.rule.confirmations || 0))[0]?.rule || null;
}

function findLearningRuleToCorrect(phrase) {
  return state.learningRules
    .map(rule => ({ rule, score: trainingSimilarity(rule, phrase) }))
    .filter(item => item.score >= 0.82)
    .sort((a, b) => b.score - a.score
      || parseDateTimeMs(b.rule.updatedAt) - parseDateTimeMs(a.rule.updatedAt))[0]?.rule || null;
}

function isGenericLearningSource(text) {
  const normalized = normalizeText(text);
  const tokens = learningTokens(normalized);
  if (!tokens.length) return true;
  if (/\bwpis\s+z\s+tekstu\b/.test(normalized) && tokens.length <= 2) return true;
  if (tokens.every(token => ['wpis', 'tekst', 'parser', 'inne', 'nauczon'].includes(token))) return true;
  return false;
}

function shouldAllowLearningOverride(entry, sourceText, match) {
  if (!match?.rule?.category) return false;
  if (match.rule.disabled) return false;
  if (isGenericLearningSource(sourceText)) return false;

  const explicitType = detectExplicitEntryType(sourceText);
  if (explicitType && match.rule.entryType && match.rule.entryType !== explicitType) return false;

  const currentCategory = entry?.category || 'Inne';
  const detectedCategory = detectCategoryFromRules(sourceText, { entryType: entry.entryType, scope: entry.scope });

  // Dokładna, zapisana przez użytkownika poprawka może wygrać już przy następnym
  // podobnym wpisie. Luźne dopasowania nadal nie osiągną tego progu.
  if (detectedCategory && detectedCategory !== 'Inne' && detectedCategory !== match.rule.category && match.score < 80) return false;
  if (currentCategory !== 'Inne' && currentCategory !== 'Dom' && currentCategory !== match.rule.category && match.score < 80) return false;

  return match.score >= 70;
}

export function applyLearningToEntry(entry, options = {}) {
  const sourceText = options.sourceText || [entry.description, entry.originalText].filter(Boolean).join(' ');
  const originalCategory = options.originalCategory || entry.category || 'Inne';
  const explicitType = detectExplicitEntryType(sourceText);
  const explicitScope = detectExplicitScope(sourceText);
  const match = findBestLearningRule(sourceText, {
    entryType: entry.entryType,
    scope: entry.scope,
    explicitType,
    explicitScope
  });

  const updated = {
    ...entry,
    learningOriginalCategory: originalCategory,
    learningOriginalType: entry.entryType || '',
    learningOriginalScope: normalizeScope(entry.scope),
    learningOriginalPaymentMethod: entry.paymentMethod || '',
    learningSourceText: makeLearningPhrase(sourceText)
  };

  // Słowa krytyczne typu „przychód” i „wydatek” zawsze wygrywają z nauką.
  if (explicitType) updated.entryType = explicitType;

  if (match?.rule) {
    const rule = match.rule;
    let applied = false;

    if (!explicitType && rule.entryType && match.score >= 70 && rule.entryType !== updated.entryType) {
      updated.entryType = rule.entryType;
      applied = true;
    }

    if (shouldAllowLearningOverride(updated, sourceText, match) && rule.category !== updated.category) {
      updated.category = rule.category;
      updated.tags = normalizeTags([...(updated.tags ?? []), rule.category, 'nauczone'].join(','));
      updated.reportGroup = rule.reportGroup || updated.reportGroup || inferReportGroup(updated.description || updated.originalText || updated.category);
      applied = true;
    }

    if (rule.scope && !explicitScope && match.score >= 70 && normalizeScope(rule.scope) !== normalizeScope(updated.scope)) {
      updated.scope = normalizeScope(rule.scope);
      applied = true;
    }

    // Płatność nigdy nie jest nadpisywana przez naukę programu.

    if (applied) {
      updated.learningAppliedRuleId = rule.id;
      updated.learningConfidence = match.score;
      updated.learningSuggestionNote = rule.phrase;
      updated.learningAppliedSnapshot = {
        category: rule.category,
        entryType: rule.entryType || '',
        scope: rule.scope || '',
        paymentMethod: rule.paymentMethod || ''
      };
    }
  }

  return updated;
}

async function saveLearningRule(rule, options = {}) {
  const normalized = normalizeLearningRule(rule);
  const hasLearnedDecision = normalized.category !== 'Inne'
    || Boolean(normalized.entryType || normalized.scope || normalized.paymentMethod || normalized.reportGroup);
  if (!normalized.normalizedPhrase || !hasLearnedDecision) return null;
  return new Promise((resolve, reject) => {
    const request = txNamedStore(LEARNING_RULE_STORE, 'readwrite').put(normalized);
    request.onsuccess = () => {
      if (!options.skipSectionTouch) touchRuleSection('learning', normalized.updatedAt || new Date().toISOString());
      resolve(normalized);
    };
    request.onerror = event => reject(event.target.error);
  });
}

function getAllLearningRules() {
  return new Promise((resolve, reject) => {
    const request = txNamedStore(LEARNING_RULE_STORE).getAll();
    request.onsuccess = () => resolve(request.result ?? []);
    request.onerror = event => reject(event.target.error);
  });
}

function deleteLearningRule(id, options = {}) {
  return new Promise((resolve, reject) => {
    const request = txNamedStore(LEARNING_RULE_STORE, 'readwrite').delete(id);
    request.onsuccess = () => {
      if (!options.skipSectionTouch) touchRuleSection('learning');
      resolve();
    };
    request.onerror = event => reject(event.target.error);
  });
}

function clearLearningRulesStore(options = {}) {
  return new Promise((resolve, reject) => {
    const request = txNamedStore(LEARNING_RULE_STORE, 'readwrite').clear();
    request.onsuccess = () => {
      if (!options.skipSectionTouch) touchRuleSection('learning');
      resolve();
    };
    request.onerror = event => reject(event.target.error);
  });
}

export async function reloadLearningRules() {
  state.learningRules = (await getAllLearningRules())
    .map(normalizeLearningRule)
    .filter(rule => rule.normalizedPhrase && isKnownCategory(rule.category))
    .sort((a, b) => learningConfidence(b) - learningConfidence(a) || b.updatedAt.localeCompare(a.updatedAt));
  renderLearningRules();
}

export async function importLearningRulesFromPayload(payload, replace = false) {
  if (!Array.isArray(payload?.learningRules)) return;
  const incomingUpdatedAt = String(payload.learningRulesUpdatedAt || payload.learning_rules_updated_at || '');
  const currentUpdatedAt = getRuleSectionUpdatedAt('learning');
  const incomingTime = parseDateTimeMs(incomingUpdatedAt);
  const currentTime = parseDateTimeMs(currentUpdatedAt);
  const authoritative = replace || (incomingTime && incomingTime >= currentTime);

  if (authoritative) {
    await clearLearningRulesStore({ skipSectionTouch: true });
    for (const incoming of payload.learningRules) {
      await saveLearningRule(normalizeLearningRule(incoming), { skipSectionTouch: true });
    }
    touchRuleSection('learning', replace ? new Date().toISOString() : (incomingUpdatedAt || new Date().toISOString()));
    await reloadLearningRules();
    return;
  }

  if (currentTime && (!incomingTime || incomingTime < currentTime)) return;
  const existing = new Map((await getAllLearningRules()).map(rule => [rule.id, normalizeLearningRule(rule)]));
  for (const incoming of payload.learningRules) {
    const normalized = normalizeLearningRule(incoming);
    const current = existing.get(normalized.id);
    if (!current || Date.parse(normalized.updatedAt || '') >= Date.parse(current.updatedAt || '')) {
      await saveLearningRule(normalized, { skipSectionTouch: true });
    }
  }
  touchRuleSection('learning', incomingUpdatedAt || new Date().toISOString());
  await reloadLearningRules();
}

async function penalizeAppliedLearningRule(entry) {
  const ruleId = entry?.learningAppliedRuleId;
  if (!ruleId) return false;
  const rule = state.learningRules.find(item => item.id === ruleId);
  if (!rule) return false;

  const snapshot = entry.learningAppliedSnapshot || {};
  const categoryChanged = snapshot.category && entry.category && snapshot.category !== entry.category;
  const typeChanged = snapshot.entryType && entry.entryType && snapshot.entryType !== entry.entryType;
  const scopeChanged = snapshot.scope && entry.scope && normalizeScope(snapshot.scope) !== normalizeScope(entry.scope);
  // Płatność nie bierze udziału w nauce reguł.

  if (!categoryChanged && !typeChanged && !scopeChanged) return false;

  const now = new Date().toISOString();
  await saveLearningRule({
    ...rule,
    misses: Number(rule.misses || 0) + 1,
    disabled: Number(rule.misses || 0) + 1 >= 4 && Number(rule.misses || 0) + 1 > Number(rule.confirmations || 0),
    lastMissedAt: now,
    updatedAt: now
  });
  return true;
}

async function learnFromCorrection(entry, previousCategory) {
  const nextCategory = entry?.category || 'Inne';
  const oldCategory = previousCategory || entry?.learningOriginalCategory || 'Inne';
  if (!entry || !isKnownCategory(nextCategory)) return null;

  const learningSource = entry.learningSourceText || entry.description || entry.originalText || '';
  if (isGenericLearningSource(learningSource)) return null;

  const phrase = makeLearningPhrase(learningSource);
  if (!phrase) return null;

  const normalizedPhrase = normalizeLearningPhrase(phrase);
  if (!normalizedPhrase || isGenericLearningSource(normalizedPhrase)) return null;

  const nextType = entry.entryType || '';
  const nextScope = normalizeScope(entry.scope || '');
  const categoryChanged = nextCategory !== oldCategory;
  const typeChanged = entry.learningOriginalType && nextType && entry.learningOriginalType !== nextType;
  const scopeChanged = entry.learningOriginalScope && nextScope && entry.learningOriginalScope !== nextScope;
  // Płatności celowo nie uczymy. Każda transakcja może być zapłacona inaczej,
  // nawet w tym samym sklepie i dla identycznego opisu.

  // Jeżeli użytkownik nic poza płatnością nie poprawił, nie tworzymy reguły nauki.
  if (!categoryChanged && !typeChanged && !scopeChanged) return null;

  const id = `learn-${normalizedPhrase.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${normalizeAlias(nextCategory)}-${normalizeAlias(nextType || 'typ')}-${normalizeAlias(nextScope || 'scope')}`;
  // Korekta użytkownika ma zastąpić wcześniejszą decyzję dla praktycznie tego
  // samego sformułowania. Dzięki temu nie zostają dwie sprzeczne reguły, z
  // których starsza mogłaby ponownie wygrać remisem.
  const correctedRule = findLearningRuleToCorrect(normalizedPhrase);
  const similar = findSimilarLearningRuleForTraining(normalizedPhrase, nextCategory, nextType, nextScope);
  const existing = correctedRule || similar || state.learningRules.find(rule => rule.id === id) || null;
  const now = new Date().toISOString();
  const examples = [...(existing?.examples ?? []), entry.description || entry.originalText || phrase]
    .filter(Boolean)
    .filter((item, index, array) => array.findIndex(x => normalizeText(x) === normalizeText(item)) === index)
    .slice(-LEARNING_MAX_EXAMPLES);

  const saved = await saveLearningRule({
    ...(existing ?? {}),
    id: existing?.id || id,
    phrase: existing?.phrase || phrase,
    normalizedPhrase: existing?.normalizedPhrase || normalizedPhrase,
    category: nextCategory,
    entryType: nextType,
    scope: nextScope,
    paymentMethod: '',
    reportGroup: resolveReportGroup(entry),
    confirmations: Number(existing?.confirmations || 0) + 1,
    misses: Math.max(0, Number(existing?.misses || 0) - 1),
    examples,
    source: 'correction-full-decision',
    disabled: false,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    lastMatchedAt: now
  });

  await reloadLearningRules();
  scheduleDropboxAutoSync();
  return saved;
}

export async function learnFromParsedEntries(entries) {
  let learned = 0;
  let penalized = 0;
  for (const entry of entries) {
    const wasPenalized = await penalizeAppliedLearningRule(entry);
    if (wasPenalized) penalized += 1;
    const saved = await learnFromCorrection(entry, entry.learningOriginalCategory);
    if (saved) learned += 1;
  }
  if (penalized && !learned) await reloadLearningRules();
  return learned + penalized;
}

function renderLearningRules() {
  if (el.learningSummary) {
    const active = state.learningRules.filter(rule => !rule.disabled && Number(rule.confirmations || 0) >= LEARNING_AUTO_CONFIRMATIONS).length;
    const disabled = state.learningRules.filter(rule => rule.disabled).length;
    el.learningSummary.textContent = `Reguły: ${state.learningRules.length} · aktywne automatycznie: ${active} · wyłączone po błędach: ${disabled} · próg: ${LEARNING_AUTO_CONFIRMATIONS === 1 ? '1 potwierdzenie' : `${LEARNING_AUTO_CONFIRMATIONS} potwierdzenia`}.`;
  }

  if (!el.learningRulesList) return;
  if (!state.learningRules.length) {
    el.learningRulesList.innerHTML = '<div class="empty-state">Brak nauczonych reguł. Popraw rozpoznany wpis, zapisz go i program zacznie uczyć się pełnej decyzji: typu, rodzaju, kategorii i płatności.</div>';
    return;
  }

  el.learningRulesList.innerHTML = state.learningRules.map(rule => {
    const confidence = learningConfidence(rule);
    const active = !rule.disabled && Number(rule.confirmations || 0) >= LEARNING_AUTO_CONFIRMATIONS;
    const examples = (rule.examples || []).slice(-2).map(example => `<span class="tag">${escapeHtml(example)}</span>`).join('');
    const decision = [
      rule.entryType ? `typ: ${rule.entryType}` : '',
      rule.scope ? `rodzaj: ${rule.scope}` : '',
      rule.category ? `kategoria: ${rule.category}` : '',
      rule.paymentMethod ? `płatność: ${rule.paymentMethod}` : ''
    ].filter(Boolean).join(' · ');
    return `
      <article class="tag-rule-card learning-rule-card${rule.disabled ? ' muted-card' : ''}">
        <div>
          <strong>${escapeHtml(rule.phrase)}</strong>
          <small>${escapeHtml(decision)} · potwierdzenia: ${Number(rule.confirmations || 0)} · błędy: ${Number(rule.misses || 0)} · pewność: ${confidence}% · ${rule.disabled ? 'wyłączona' : active ? 'aktywna' : 'uczy się'}</small>
          <div class="tag-list"><span class="tag learning-tag">${escapeHtml(rule.normalizedPhrase)}</span>${examples}</div>
        </div>
        <div class="row-actions">
          <button type="button" data-learning-action="toggle" data-id="${escapeHtml(rule.id)}">${rule.disabled ? 'Włącz' : 'Wyłącz'}</button>
          <button class="danger" type="button" data-learning-action="delete" data-id="${escapeHtml(rule.id)}" data-help="Usuwa tę nauczoną regułę. Wpisy finansowe zostają bez zmian.">Usuń</button>
        </div>
      </article>
    `;
  }).join('');
}

async function handleLearningRuleToggle(id) {
  const rule = state.learningRules.find(item => item.id === id);
  if (!rule) return;
  await saveLearningRule({
    ...rule,
    disabled: !rule.disabled,
    updatedAt: new Date().toISOString()
  });
  await reloadLearningRules();
  showMessage(rule.disabled ? 'Nauczona reguła włączona.' : 'Nauczona reguła wyłączona.');
  scheduleDropboxAutoSync();
}

async function handleLearningRuleDelete(id) {
  const rule = state.learningRules.find(item => item.id === id);
  if (!rule) return;
  if (!(await confirmDialog(`Usunąć nauczoną regułę: ${rule.phrase} → ${rule.category}?`))) return;
  await deleteLearningRule(id);
  await reloadLearningRules();
  showMessage('Nauczona reguła usunięta.');
  scheduleDropboxAutoSync();
}

export function handleLearningRulesClick(event) {
  const button = event.target.closest('button[data-learning-action]');
  if (!button) return;
  const { learningAction, id } = button.dataset;
  if (learningAction === 'delete') handleLearningRuleDelete(id).catch(error => showMessage(error.message, 'error'));
  if (learningAction === 'toggle') handleLearningRuleToggle(id).catch(error => showMessage(error.message, 'error'));
}

export async function clearAllLearningRules() {
  if (!state.learningRules.length) {
    showMessage('Nie ma nauczonych reguł do usunięcia.');
    return;
  }
  if (!(await confirmDialog('Usunąć wszystkie nauczone reguły kategorii? Wpisy finansowe zostaną bez zmian.'))) return;
  await clearLearningRulesStore();
  await reloadLearningRules();
  showMessage('Wyczyszczono nauczone reguły.');
  scheduleDropboxAutoSync();
}