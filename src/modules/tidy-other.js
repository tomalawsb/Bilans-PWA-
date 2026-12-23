// 3.0: „Uporządkuj Inne” – łączy podobne wpisy z kategorii „Inne” i podpowiada im kategorię
// na podstawie najbardziej podobnych wpisów historii (model po znaczeniu albo podobieństwo tekstu) i reguł kategorii.
// Nic nie zmienia się samo: użytkownik wybiera kategorię i klika „Zastosuj”.
import { getAllCategories, inferStandardBilansCategoryFromText } from './categories.js?v=3.0-2312260913';
import { saveEntry } from './db.js?v=3.0-2312260913';
import { reloadEntries } from './form.js?v=3.0-2312260913';
import { formatMoney } from './money.js?v=3.0-2312260913';
import { nearestEntries, recentHistory, voteFromNeighbors } from './neighbors.js?v=3.0-2312260913';
import { buildWordIndex, clusterName, clusterSimilar, descriptionOf, isOtherCategory, makeSimilarity } from './report-calc.js?v=3.0-2312260913';
import { state } from './state.js?v=3.0-2312260913';
import { descriptionVectors, neighborVectors } from './semantic.js?v=3.0-2312260913';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2312260913';
import { escapeHtml, showMessage } from './ui-common.js?v=3.0-2312260913';
import { cosine } from './vector-store.js?v=3.0-2312260913';

const byId = id => document.getElementById(id);
let tidyGroups = [];

// Propozycja kategorii dla skupiska: głosowanie sąsiadów spoza „Inne”, a bez sąsiadów – reguły kategorii.
export function suggestCategoryForCluster(entries, history, { vectors = null, index = null } = {}) {
  const pool = history.filter(entry => !isOtherCategory(entry));
  const neighbors = entries.flatMap(entry => nearestEntries(entry, pool, { vectors, index, k: 5, filter: other => other.entryType === entry.entryType }));
  const vote = voteFromNeighbors(neighbors, entry => entry.category, { minVotes: 2, minShare: 0.55 });
  if (vote) return { category: vote.value, source: 'podobne wpisy', example: vote.example, votes: vote.votes };
  for (const entry of entries) {
    const inferred = inferStandardBilansCategoryFromText(descriptionOf(entry) + ' ' + (entry.originalText || ''));
    if (inferred && inferred !== 'Inne') return { category: inferred, source: 'reguły kategorii', example: '', votes: 0 };
  }
  return null;
}

export function buildTidyGroups(otherEntries, history, { vectors = null, similarity = makeSimilarity() } = {}) {
  const pool = recentHistory(history);
  const index = vectors ? null : buildWordIndex(pool.filter(entry => !isOtherCategory(entry)));
  return clusterSimilar(otherEntries, similarity)
    .map(cluster => ({
      name: clusterName(cluster),
      entries: cluster.entries,
      total: cluster.entries.reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0),
      suggestion: suggestCategoryForCluster(cluster.entries, pool, { vectors, index })
    }))
    .sort((a, b) => b.entries.length - a.entries.length || b.total - a.total);
}

function renderTidyPanel(message = '') {
  const panel = byId('tidyOtherPanel');
  if (!panel) return;
  panel.hidden = false;
  const categories = getAllCategories().filter(category => category !== 'Inne');
  panel.innerHTML = '<div class="panel-title-row"><div><h2>Uporządkuj „Inne”</h2><p>Podobne wpisy są połączone. Wybierz kategorię i kliknij „Zastosuj” – bez Twojej zgody nic się nie zmieni.</p></div>'
    + '<button type="button" class="ghost" data-tidy-action="close">Zamknij</button></div>'
    + '<p class="field-help" role="status">' + escapeHtml(message) + '</p>'
    + (tidyGroups.length ? tidyGroups.map((group, index) => {
      const names = [...new Set(group.entries.map(entry => descriptionOf(entry) || 'Bez opisu'))];
      const shown = names.slice(0, 3).map(name => '„' + escapeHtml(name) + '”').join(', ') + (names.length > 3 ? ' i ' + (names.length - 3) + ' innych' : '');
      const suggested = group.suggestion?.category || '';
      return '<article class="tidy-group" data-tidy-index="' + index + '">'
        + '<div class="tidy-head"><b>' + escapeHtml(group.name) + '</b><span>' + group.entries.length + ' ' + (group.entries.length === 1 ? 'wpis' : 'wpisy') + ' · ' + escapeHtml(formatMoney(group.total)) + '</span></div>'
        + '<small>' + shown + '</small>'
        + (group.suggestion ? '<small class="tidy-hint">Podpowiedź: <b>' + escapeHtml(suggested) + '</b> (' + escapeHtml(group.suggestion.source) + (group.suggestion.example ? ', np. „' + escapeHtml(group.suggestion.example) + '”' : '') + ')</small>' : '<small class="tidy-hint">Brak podpowiedzi – wybierz kategorię sam.</small>')
        + '<div class="tidy-actions"><label class="sr-only" for="tidyCategory' + index + '">Kategoria</label><select id="tidyCategory' + index + '" data-tidy-category>'
        + '<option value="">— wybierz kategorię —</option>'
        + categories.map(category => '<option value="' + escapeHtml(category) + '"' + (category === suggested ? ' selected' : '') + '>' + escapeHtml(category) + '</option>').join('')
        + '</select><button type="button" data-tidy-action="apply">Zastosuj</button><button type="button" class="ghost" data-tidy-action="skip">Pomiń</button></div></article>';
    }).join('') : '<div class="empty-state small-empty">Wszystko uporządkowane.</div>');
  panel.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
}

export async function openTidyOther(otherEntries, range) {
  if (!otherEntries.length) { showMessage('Brak wpisów w kategorii „Inne” w tym okresie.'); return; }
  tidyGroups = buildTidyGroups(otherEntries, state.allEntries || []);
  renderTidyPanel('Wpisów w „Inne” (' + (range?.label || 'okres') + '): ' + otherEntries.length + ' · grup: ' + tidyGroups.length + '. Liczę podpowiedzi modelu znaczeniowego, jeśli jest wczytany…');
  const vectors = await neighborVectors(otherEntries, state.allEntries || []);
  const textVectors = vectors ? await descriptionVectors(otherEntries.map(descriptionOf), 10000) : null;
  if (vectors) {
    tidyGroups = buildTidyGroups(otherEntries, state.allEntries || [], { vectors, similarity: textVectors ? makeSimilarity(textVectors, cosine) : makeSimilarity() });
    renderTidyPanel('Wpisów w „Inne”: ' + otherEntries.length + ' · grup: ' + tidyGroups.length + ' · podpowiedzi z modelu EmbeddingGemma 2 (podobne znaczenie).');
  } else {
    renderTidyPanel('Wpisów w „Inne”: ' + otherEntries.length + ' · grup: ' + tidyGroups.length + ' · podpowiedzi z podobnych opisów (model znaczeniowy niewczytany).');
  }
}

export async function handleTidyClick(event) {
  const button = event.target.closest('[data-tidy-action]');
  if (!button) return;
  const action = button.dataset.tidyAction;
  if (action === 'close') { byId('tidyOtherPanel').hidden = true; return; }
  const card = button.closest('[data-tidy-index]');
  const index = Number(card?.dataset.tidyIndex);
  const group = tidyGroups[index];
  if (!group) return;
  if (action === 'skip') { tidyGroups.splice(index, 1); renderTidyPanel('Pominięto grupę „' + group.name + '”.'); return; }
  const category = card.querySelector('[data-tidy-category]')?.value || '';
  if (!category) { showMessage('Wybierz kategorię dla tej grupy.', 'error'); return; }
  button.disabled = true;
  const now = new Date().toISOString();
  for (const entry of group.entries) await saveEntry({ ...entry, category, updatedAt: now }, { localEdit: true });
  tidyGroups.splice(index, 1);
  await reloadEntries();
  scheduleDropboxAutoSync();
  renderTidyPanel('Zmieniono kategorię na „' + category + '” dla wpisów: ' + group.entries.length + '.');
}
