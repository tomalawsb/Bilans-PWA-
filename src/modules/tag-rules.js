import { reportError } from './ui-common.js?v=3.0-2312260913';
import { isKnownCategory, normalizeKnownCategory } from './categories.js?v=3.0-2312260913';
import { LEARNING_RULES_UPDATED_AT_KEY, TAG_RULES_UPDATED_AT_KEY } from './config.js?v=3.0-2312260913';
import { makeSyncId } from './entry-meta.js?v=3.0-2312260913';
import { normalizeText } from './learning.js?v=3.0-2312260913';
import { normalizeTags } from './money.js?v=3.0-2312260913';
import { cleanDescription } from './parser.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';

export function ruleIdFromName(name) {
  return `rule-${normalizeText(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || Date.now()}`;
}

export function normalizeAlias(value) {
  return normalizeText(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeRule(rule) {
  const name = String(rule?.name ?? '').trim();
  const aliases = Array.isArray(rule?.aliases)
    ? rule.aliases
    : String(rule?.aliases ?? '').split(',');

  return {
    id: rule?.id || ruleIdFromName(name),
    name,
    aliases: normalizeTags(aliases.join(',')).filter(Boolean),
    category: isKnownCategory(rule?.category) ? normalizeKnownCategory(rule.category, 'Inne') : 'Inne',
    entryType: ['przychód', 'wydatek', ''].includes(rule?.entryType) ? rule.entryType : '',
    system: Boolean(rule?.system),
    syncId: rule?.syncId || rule?.sync_id || rule?.id || makeSyncId('rule'),
    createdAt: rule?.createdAt || rule?.created_at || new Date().toISOString(),
    updatedAt: rule?.updatedAt || rule?.updated_at || new Date().toISOString()
  };
}

export function getRuleSectionUpdatedAt(kind) {
  const key = kind === 'learning' ? LEARNING_RULES_UPDATED_AT_KEY : TAG_RULES_UPDATED_AT_KEY;
  try { return String(localStorage.getItem(key) || ''); } catch (_) { return ''; }
}

export function touchRuleSection(kind, updatedAt = new Date().toISOString()) {
  const key = kind === 'learning' ? LEARNING_RULES_UPDATED_AT_KEY : TAG_RULES_UPDATED_AT_KEY;
  try { localStorage.setItem(key, String(updatedAt || new Date().toISOString())); } catch (error) { reportError('tag-rules:touchRuleSection', error, { silent: true }); }
  return String(updatedAt || '');
}

function findTagRule(text) {
  const source = ` ${normalizeAlias(text)} `;
  if (!source.trim()) return null;

  const candidates = state.tagRules
    .flatMap(rule => [rule.name, ...(rule.aliases ?? [])].map(alias => ({ rule, alias: normalizeAlias(alias) })))
    .filter(item => item.alias.length >= 2)
    .sort((a, b) => b.alias.length - a.alias.length);

  for (const item of candidates) {
    const escaped = item.alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(^|\\s)${escaped}(\\s|$)`, 'i');
    if (pattern.test(source)) return item.rule;
  }

  return null;
}

// Dawny sposób (do 164): grupa z 3 pierwszych słów opisu. Zostaje tylko do porównań i testów –
// od 3.0 wpis bez pasującej reguły trafia do grupy o nazwie swojej kategorii.
export function inferReportGroup(description) {
  const cleaned = cleanDescription(description)
    .replace(/\b\d+(?:[,.]\d+)?\s*(?:szt|sztuk|sztuki|m|km)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return 'Inne';
  return cleaned.split(/\s+/).slice(0, 3).join(' ');
}

export function enrichEntryWithTagRules(entry, options = {}) {
  const searchText = [
    entry.description,
    entry.originalText,
    entry.category,
    ...(entry.tags ?? [])
  ].join(' ');

  const matchedRule = findTagRule(searchText);
  const updated = { ...entry, tags: normalizeTags((entry.tags ?? []).join(',')) };

  if (matchedRule) {
    if (!(updated.reportGroupManual && updated.reportGroup)) updated.reportGroup = matchedRule.name;
    if (options.overrideCategory || !updated.category || ['Inne', 'Dom'].includes(updated.category)) {
      updated.category = matchedRule.category || updated.category || 'Inne';
    }
    if (options.overrideType && matchedRule.entryType) {
      updated.entryType = matchedRule.entryType;
    }
    updated.tags = normalizeTags([...updated.tags, matchedRule.name, matchedRule.category].join(','));
  } else if (!updated.reportGroupManual) {
    // 3.0: grupa liczona dynamicznie (resolveReportGroup) – nie zamrażamy jej przy zapisie.
    delete updated.reportGroup;
  }

  return updated;
}

// 3.0: grupa raportowa liczona zawsze z AKTUALNYCH reguł – edycja albo usunięcie reguły działa od razu
// także na starszych wpisach. Zapisana grupa liczy się tylko wtedy, gdy wybrał ją użytkownik (reportGroupManual).
// Bez pasującej reguły wpis trafia do grupy o nazwie swojej kategorii.
export function resolveReportGroup(entry) {
  if (!entry) return 'Inne';
  if (entry.reportGroupManual && entry.reportGroup) return entry.reportGroup;
  const matchedRule = findTagRule([entry.description, entry.originalText, entry.category, ...(entry.tags ?? [])].join(' '));
  return matchedRule?.name || String(entry.category || '').trim() || 'Inne';
}

// Czy grupa pochodzi z reguły (a nie tylko z kategorii) – używane w raportach i podpowiedziach.
export function hasRuleGroup(entry) {
  if (!entry) return false;
  if (entry.reportGroupManual && entry.reportGroup) return true;
  return Boolean(findTagRule([entry.description, entry.originalText, entry.category, ...(entry.tags ?? [])].join(' ')));
}