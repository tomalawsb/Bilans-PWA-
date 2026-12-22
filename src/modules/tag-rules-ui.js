import { deleteTagRule, reloadTagRules, saveTagRule } from './db.js?v=3.0-2212261747';
import { el } from './dom.js?v=3.0-2212261747';
import { applyFilters } from './history.js?v=3.0-2212261747';
import { renderMainReportSettings } from './reports.js?v=3.0-2212261747';
import { state } from './state.js?v=3.0-2212261747';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2212261747';
import { ruleIdFromName, touchRuleSection } from './tag-rules.js?v=3.0-2212261747';
import { confirmDialog, escapeHtml, showMessage } from './ui-common.js?v=3.0-2212261747';
import { semanticNameMatches } from './semantic.js?v=3.0-2212261747';
import { fold } from './text-match.js?v=3.0-2212261747';

// 3.0: tekst reguły do wyszukiwania po znaczeniu: nazwa grupy, kategoria i warianty nazw.
const ruleSearchText = rule => [rule.name, rule.category, ...(rule.aliases || [])].join(', ');

export function renderTagRules() {
  if (!el.tagRulesList) return;

  if (!state.tagRules.length) {
    el.tagRulesList.innerHTML = '<div class="empty-state">Brak reguł tagów.</div>';
    return;
  }

  const query = String(document.getElementById('tagRulesSearch')?.value || '').trim();
  const status = document.getElementById('tagRulesSearchStatus');
  let rules = state.tagRules;
  if (query) {
    const texts = state.tagRules.map(ruleSearchText);
    const matches = semanticNameMatches('reguly', query, texts, () => renderTagRules());
    const literal = fold(query);
    rules = state.tagRules
      .map((rule, index) => ({ rule, score: Math.max(matches.get(texts[index])?.score || 0, fold(texts[index]).includes(literal) ? 1 : 0), model: matches.get(texts[index])?.method === 'model' }))
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(item => item.rule);
    if (status) status.textContent = rules.length ? 'Znaleziono reguł: ' + rules.length + ([...matches.values()].some(match => match.method === 'model') ? ' (także po znaczeniu – model EmbeddingGemma 2)' : ' (dopasowanie tekstowe)') + '.' : 'Brak pasujących reguł.';
    if (!rules.length) { el.tagRulesList.innerHTML = '<div class="empty-state">Brak reguł pasujących do „' + escapeHtml(query) + '”.</div>'; return; }
  } else if (status) status.textContent = '';

  el.tagRulesList.innerHTML = rules.map(rule => `
    <article class="tag-rule-card">
      <div>
        <strong>${escapeHtml(rule.name)}</strong>
        <small>${escapeHtml(rule.category)}${rule.entryType ? ` · ${escapeHtml(rule.entryType)}` : ''}${rule.system ? ' · domyślna' : ''}</small>
        <div class="tag-list">${rule.aliases.map(alias => `<span class="tag">${escapeHtml(alias)}</span>`).join('')}</div>
      </div>
      <div class="row-actions">
        <button class="secondary" type="button" data-rule-action="edit" data-id="${escapeHtml(rule.id)}" data-help="Edytuje regułę tagów i wariantów nazw.">Edytuj</button>
        <button class="danger" type="button" data-rule-action="delete" data-id="${escapeHtml(rule.id)}" data-help="Usuwa tę regułę tagów. Nie usuwa wpisów finansowych.">Usuń</button>
      </div>
    </article>
  `).join('');
}

function editTagRule(id) {
  const rule = state.tagRules.find(item => item.id === id);
  if (!rule) return;
  el.tagGroupName.value = rule.name;
  el.tagAliases.value = rule.aliases.join(', ');
  el.tagRuleCategory.value = rule.category;
  el.tagRuleType.value = rule.entryType || '';
  el.tagRuleForm.dataset.editingId = rule.id;
  el.tagGroupName.focus();
}

export async function handleTagRuleSubmit(event) {
  event.preventDefault();
  const editingId = el.tagRuleForm.dataset.editingId;
  const existing = editingId ? state.tagRules.find(rule => rule.id === editingId) : null;
  const rule = {
    ...(existing ?? {}),
    id: editingId || ruleIdFromName(el.tagGroupName.value),
    name: el.tagGroupName.value,
    aliases: el.tagAliases.value,
    category: el.tagRuleCategory.value,
    entryType: el.tagRuleType.value,
    system: existing?.system ?? false,
    updatedAt: new Date().toISOString()
  };

  await saveTagRule(rule);
  touchRuleSection('tag', rule.updatedAt);
  el.tagRuleForm.reset();
  delete el.tagRuleForm.dataset.editingId;
  el.tagRuleCategory.value = 'Inne';
  el.tagRuleType.value = '';
  await reloadTagRules();
  renderMainReportSettings();
  applyFilters();
  scheduleDropboxAutoSync();
  showMessage('Reguła tagów zapisana.');
}

async function handleTagRuleDelete(id) {
  const rule = state.tagRules.find(item => item.id === id);
  if (!rule) return;
  if (!(await confirmDialog(`Usunąć regułę: ${rule.name}? Wpisy nie zostaną usunięte.`))) return;
  await deleteTagRule(id);
  touchRuleSection('tag');
  await reloadTagRules();
  renderMainReportSettings();
  applyFilters();
  scheduleDropboxAutoSync();
  showMessage('Reguła tagów usunięta.');
}

export function handleTagRulesClick(event) {
  const button = event.target.closest('button[data-rule-action]');
  if (!button) return;
  const { ruleAction, id } = button.dataset;
  if (ruleAction === 'edit') editTagRule(id);
  if (ruleAction === 'delete') handleTagRuleDelete(id).catch(error => showMessage(error.message, 'error'));
}