import { kvSet } from './kv-store.js?v=3.0-2212261747';
import { makeExportPayload } from './dropbox.js?v=3.0-2212261747';
import { importAiSettingsFromPayload } from './ai-settings.js?v=3.0-2212261747';
import { DROPBOX_YEARLY_SCHEMA } from './config.js?v=3.0-2212261747';
import { applyEntryChanges, getAllEntries, getEntriesForYear, importTagRulesFromPayload } from './db.js?v=3.0-2212261747';
import { el } from './dom.js?v=3.0-2212261747';
import { applyImportedDeletions, collectDeletedEntries, deletedEntriesMap, forgetDeletedEntriesForImportedEntries, getDeletedEntries, isEntryBlockedByDeletion, rememberDeletedEntries, rememberDeletedEntry, saveDeletedEntries, stripLocalId } from './entry-meta.js?v=3.0-2212261747';
import { reloadEntries } from './form.js?v=3.0-2212261747';
import { renderHistoryYearFilters } from './history.js?v=3.0-2212261747';
import { collectImportedEntries, entrySignature, isImportableEntry, isIncomingEntryNewer, normalizeImportedEntry } from './import-normalize.js?v=3.0-2212261747';
import { getInventoryItems, getInventoryMovements, getInventoryPending, importInventoryFromPayload, normalizeInventoryPayload } from './inventory-store.js?v=3.0-2212261747';
import { importLearningRulesFromPayload } from './learning.js?v=3.0-2212261747';
import { state } from './state.js?v=3.0-2212261747';
import { importThemeFromPayload } from './theme.js?v=3.0-2212261747';
import { confirmDialog, downloadJsonFile, reportError, showMessage } from './ui-common.js?v=3.0-2212261747';
import { importCustomCategoriesFromPayload, importWalletStateFromPayload, importWalletYearSummaries } from './wallet.js?v=3.0-2212261747';
import { markDataYearDirty, markDataYearsCached, normalizeDataYear, registerKnownDataYears } from './years.js?v=3.0-2212261747';

function hasImportableSettingsPayload(payload) {
  if (!payload || typeof payload !== 'object') return false;
  return Boolean(
    payload.walletState || payload.wallet_state || payload.walletMonths || payload.wallet_months ||
    payload.customCategories || payload.custom_categories ||
    payload.mainReportSettings || payload.main_report_settings ||
    payload.tagRules || payload.learningRules || payload.walletYearSummaries || payload.wallet_year_summaries ||
    payload.knownYears || payload.dataYears || payload.theme || payload.orphanEntryTombstones ||
    payload.inventoryItems || payload.inventory || payload.inventoryMovements || payload.inventoryMovementTombstones || payload.inventory_movement_tombstones || payload.inventoryAnalysis || payload.inventoryPending
  );
}

// 3.0: poprawne wpisy z pliku (w tej samej kolejności co przy imporcie) – do sprawdzenia duplikatów przed importem.
export function importableEntries(payload) {
  const importedRaw = collectImportedEntries(payload);
  const now = new Date().toISOString();
  return Array.isArray(importedRaw) ? importedRaw.map(item => normalizeImportedEntry(item, now)).filter(isImportableEntry) : [];
}

export function buildImportPreview(payload, options = {}) {
  const { replace = false, applyDeletions = true } = options;
  const importedRaw = collectImportedEntries(payload);
  const now = new Date().toISOString();
  const normalizedEntries = Array.isArray(importedRaw) ? importedRaw.map(item => normalizeImportedEntry(item, now)) : [];
  const cleanedEntries = normalizedEntries.filter(isImportableEntry);
  const rejectedEntries = normalizedEntries.filter(item => !isImportableEntry(item));
  const inventory = normalizeInventoryPayload(payload || {});
  const pendingResults = Array.isArray(inventory.pending?.results) ? inventory.pending.results.length : 0;
  const deletedEntries = applyDeletions ? collectDeletedEntries(payload).length : 0;
  const customCategoriesRaw = payload?.customCategories || payload?.custom_categories;
  const walletStateRaw = payload?.walletState || payload?.wallet_state;
  const walletMonthsRaw = payload?.walletMonths || payload?.wallet_months;
  return {
    mode: replace ? 'replace' : 'merge',
    entriesRaw: Array.isArray(importedRaw) ? importedRaw.length : 0,
    entriesValid: cleanedEntries.length,
    entriesRejected: rejectedEntries.length,
    rejectedExamples: rejectedEntries.slice(0, 3).map(item => (item.description || item.originalText || 'wpis') + ': ' + (item.importError || 'brak kwoty')),
    entriesNeedReview: cleanedEntries.filter(item => item.importNeedsReview).length,
    deletedEntries,
    tagRules: Array.isArray(payload?.tagRules) ? payload.tagRules.length : 0,
    learningRules: Array.isArray(payload?.learningRules) ? payload.learningRules.length : 0,
    customCategories: Array.isArray(customCategoriesRaw) ? customCategoriesRaw.length : 0,
    walletState: Boolean(walletStateRaw || (walletMonthsRaw && typeof walletMonthsRaw === 'object' && !Array.isArray(walletMonthsRaw) && Object.keys(walletMonthsRaw).length)),
    mainReportSettings: Boolean(payload?.mainReportSettings || payload?.main_report_settings),
    inventoryItems: inventory.items.length,
    inventoryMovements: inventory.movements.length,
    inventoryPending: pendingResults,
    hasInventory: inventory.hasItems || inventory.hasMovements || inventory.hasMovementTombstones || inventory.hasAnalysis || inventory.hasPending,
    hasSettingsOnly: hasImportableSettingsPayload(payload)
  };
}

function formatImportPreviewLines(preview) {
  return [
    `Wpisy bilansu: ${preview.entriesValid}${preview.entriesRaw !== preview.entriesValid ? ` poprawne z ${preview.entriesRaw}` : ''}`,
    ...(preview.entriesRejected ? [`Pominięte (błędna data lub kwota): ${preview.entriesRejected} – np. ${preview.rejectedExamples.join('; ')}`] : []),
    ...(preview.entriesNeedReview ? [`Do potwierdzenia (brak typu, przyjęto „wydatek”): ${preview.entriesNeedReview}`] : []),
    ...(preview.possibleDuplicates ? [`Możliwe duplikaty już zapisanych wpisów: ${preview.possibleDuplicates}${preview.skipDuplicates ? ' (zostaną pominięte)' : ''}`] : []),
    `Kategorie własne: ${preview.customCategories}`,
    `Reguły tagów: ${preview.tagRules}`,
    `Reguły uczenia: ${preview.learningRules}`,
    `Stan portfela: ${preview.walletState ? 'tak' : 'nie'}`,
    `Ustawienia raportu: ${preview.mainReportSettings ? 'tak' : 'nie'}`,
    `Magazyn — stany: ${preview.inventoryItems}`,
    `Magazyn — ruchy: ${preview.inventoryMovements}`,
    `Magazyn — do ręcznego sprawdzenia: ${preview.inventoryPending}`,
    `Usunięcia z kopii: ${preview.deletedEntries}`
  ];
}

function formatImportPreviewText(preview) {
  const mode = preview.mode === 'replace'
    ? 'ZASTĄPIENIE — obecne dane wpisów zostaną wyczyszczone i zastąpione plikiem.'
    : 'SCALANIE — nowe dane zostaną dopisane, a starsze wersje tych samych wpisów mogą zostać zaktualizowane.';
  return ['Podgląd importu JSON', mode, '', ...formatImportPreviewLines(preview), '', 'Kontynuować import?'].join('\n');
}

export function renderImportPreview(preview, fileName = '') {
  const title = fileName ? `Podgląd pliku: ${fileName}` : 'Podgląd importu';
  const text = `${title}\n${formatImportPreviewLines(preview).join('\n')}`;
  if (el.importPreviewBox) {
    el.importPreviewBox.textContent = text;
    el.importPreviewBox.classList.remove('hidden');
  }
  if (el.syncInfo) {
    el.syncInfo.textContent = `${preview.mode === 'replace' ? 'Zastąpienie' : 'Scalanie'}: wpisy ${preview.entriesValid}, ruchy magazynowe ${preview.inventoryMovements}, do ręcznego sprawdzenia ${preview.inventoryPending}.`;
  }
}

export function getInventoryImportCounts() {
  return {
    inventoryItems: getInventoryItems().length,
    inventoryMovements: getInventoryMovements().length,
    inventoryPending: getInventoryPending().results.length
  };
}

export function formatImportResultMessage(result = {}) {
  const inventory = result.inventory || {};
  const rejected = result.rejected ? `, odrzucono (błędna data lub kwota) ${result.rejected}` : '';
  const review = result.needsReview ? `, do sprawdzenia typu ${result.needsReview}` : '';
  return `Zaimportowano ${result.added || 0} wpisów, zaktualizowano ${result.updated || 0}, pominięto ${result.skipped || 0}${rejected}${review}, usunięto ${result.deleted || 0}. Magazyn: ${inventory.inventoryItems || 0} pozycji, ${inventory.inventoryMovements || 0} ruchów, ${inventory.inventoryPending || 0} pozycji do sprawdzenia.`;
}

export async function confirmImportPreview(preview, fileName = '') {
  renderImportPreview(preview, fileName);
  const raf = window.requestAnimationFrame || (callback => window.setTimeout(callback, 0));
  await new Promise(resolve => raf(() => resolve()));
  return (await confirmDialog(formatImportPreviewText(preview)));
}

export async function importPayload(payload, options = {}) {
  const { replace = false, silent = false, applyDeletions = true, confirmReplace = true, skipDirty = false, skipImportIndexes = null } = options;
  const imported = collectImportedEntries(payload);
  const now = new Date().toISOString();
  const normalized = Array.isArray(imported) ? imported.map(item => normalizeImportedEntry(item, now)) : [];
  // 3.0: pozycje oznaczone przez użytkownika jako duplikaty pomijamy (indeksy liczone w liście poprawnych wpisów).
  const cleaned = normalized.filter(isImportableEntry).filter((_, index) => !skipImportIndexes?.has?.(index));
  const rejected = normalized.filter(item => !isImportableEntry(item));
  const isYearPayload = payload?.schema === DROPBOX_YEARLY_SCHEMA;
  const payloadYear = isYearPayload ? normalizeDataYear(payload?.year) : '';
  const isCompleteBackup = payload?.completeBackup === true && Array.isArray(payload?.entries);
  const importedSettingsOnly = hasImportableSettingsPayload(payload);

  if (isYearPayload && !payloadYear) {
    throw new Error('Roczny plik danych nie zawiera poprawnego pola year.');
  }
  if (isYearPayload && cleaned.some(entry => String(entry.entryDate || '').slice(0, 4) !== payloadYear)) {
    throw new Error(`Plik roku ${payloadYear} zawiera wpis z datą należącą do innego roku.`);
  }

  if (Array.isArray(imported) && imported.length && !cleaned.length) {
    throw new Error('Nie znaleziono poprawnych wpisów do importu. Sprawdź, czy rekordy mają kwotę oraz datę/opis.');
  }

  if ((!Array.isArray(imported) || !imported.length) && !importedSettingsOnly && !isYearPayload && !isCompleteBackup) {
    throw new Error('Plik JSON nie zawiera listy wpisów ani danych programu. Obsługiwane pola: entries, items, data, records, rows, transactions, wpisy, lista oraz pola kopii Portfel PRO.');
  }

  if (replace && confirmReplace) {
    const preview = buildImportPreview(payload, { replace, applyDeletions });
    const shouldReplace = await confirmImportPreview(preview);
    if (!shouldReplace) return { canceled: true, added: 0, updated: 0, skipped: 0, deleted: 0, inventory: getInventoryImportCounts() };
  }

  const deletionResult = applyDeletions ? await applyImportedDeletions(payload, { skipDirty }) : { deleted: 0 };
  importCustomCategoriesFromPayload(payload, replace);
  await importLearningRulesFromPayload(payload, replace);
  importWalletStateFromPayload(payload, replace);
  importWalletYearSummaries(payload, replace);
  importAiSettingsFromPayload(payload, replace);
  importThemeFromPayload(payload, replace);
  const hasInventorySection = [
    'inventoryItems', 'inventory', 'magazyn',
    'inventoryMovements', 'inventory_movements', 'ruchyMagazynowe',
    'inventoryMovementTombstones', 'inventory_movement_tombstones',
    'inventoryAnalysis', 'inventory_analysis',
    'inventoryPending', 'inventory_pending', 'doRecznegoSprawdzenia'
  ].some(key => Object.prototype.hasOwnProperty.call(payload || {}, key));
  const inventoryResult = hasInventorySection
    ? importInventoryFromPayload(payload, replace, { remote: skipDirty })
    : getInventoryImportCounts();
  await importTagRulesFromPayload(payload, replace);

  if (replace && (cleaned.length || isYearPayload || isCompleteBackup) && !skipDirty) {
    // F2: automatyczna kopia JSON przed zastąpieniem danych (ostatnia w IndexedDB + plik do pobrania).
    await backupBeforeReplace({ download: !silent });
  }

  // F2/W3: wszystkie zmiany wpisów w JEDNEJ transakcji (czyszczenie + zapis).
  // Znaczniki usunięcia zapisujemy dopiero po udanym commicie.
  const plan = { clearAll: false, clearYear: '', puts: [] };
  let previousEntries = [];
  if (replace && (cleaned.length || isYearPayload || isCompleteBackup)) {
    previousEntries = payloadYear ? await getEntriesForYear(payloadYear) : await getAllEntries();
    if (payloadYear) plan.clearYear = payloadYear;
    else plan.clearAll = true;
  }

  if (!cleaned.length && !plan.clearAll && !plan.clearYear) {
    await reloadEntries();
    renderHistoryYearFilters();
    const result = { added: 0, updated: 0, skipped: 0, rejected: rejected.length, deleted: deletionResult.deleted, inventory: inventoryResult };
    if (!silent) showMessage(formatImportResultMessage(result));
    return result;
  }

  if (!applyDeletions) {
    forgetDeletedEntriesForImportedEntries(cleaned);
  }

  state.allEntries = replace ? [] : await getAllEntries();

  const existingBySyncId = new Map(state.allEntries.filter(entry => entry.syncId).map(entry => [entry.syncId, entry]));
  const existingBySignature = new Map(state.allEntries.filter(entry => !entry.syncId).map(entry => [entrySignature(entry), entry]));
  const localDeletedBySyncId = deletedEntriesMap();
  const movedAcrossYears = [];
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const incoming of cleaned) {
    if (!replace && applyDeletions && isEntryBlockedByDeletion(incoming, localDeletedBySyncId)) {
      skipped += 1;
      continue;
    }

    const currentBySyncId = incoming.syncId ? existingBySyncId.get(incoming.syncId) : null;
    const currentBySignature = incoming.syncId ? null : existingBySignature.get(entrySignature(incoming));
    const current = currentBySyncId || currentBySignature || null;

    if (current && !replace) {
      if (currentBySyncId && isIncomingEntryNewer(incoming, current)) {
        const saved = { ...incoming, id: current.id, syncId: current.syncId || incoming.syncId };
        if (String(current.entryDate || '').slice(0, 4) !== String(saved.entryDate || '').slice(0, 4)) movedAcrossYears.push(current);
        plan.puts.push(saved);
        existingBySyncId.set(saved.syncId, saved);
        updated += 1;
      } else {
        skipped += 1;
      }
      continue;
    }

    const stored = stripLocalId(incoming);
    plan.puts.push(stored);
    if (!stored.syncId) existingBySignature.set(entrySignature(stored), stored);
    if (stored.syncId) existingBySyncId.set(stored.syncId, stored);
    added += 1;
  }

  await applyEntryChanges(plan, { skipDirty });

  // Dopiero po commicie: znaczniki usunięcia dla zastąpionych wpisów.
  if (plan.clearAll || plan.clearYear) {
    const importedShardKeys = new Set(cleaned.map(item => `${String(item.entryDate || '').slice(0, 4)}:${item.syncId}`));
    const importedDeleted = collectDeletedEntries(payload)
      .filter(item => !importedShardKeys.has(`${item.entryYear || '*'}:${item.syncId}`));
    const retainedDeleted = payloadYear ? getDeletedEntries().filter(item => item.entryYear !== payloadYear) : [];
    saveDeletedEntries([...retainedDeleted, ...importedDeleted]);
    rememberDeletedEntries(previousEntries.filter(entry => !importedShardKeys.has(`${String(entry.entryDate || '').slice(0, 4)}:${entry.syncId}`)));
    if (payloadYear) markDataYearDirty(payloadYear);
  }
  movedAcrossYears.forEach(entry => rememberDeletedEntry(entry));

  registerKnownDataYears(cleaned.map(entry => String(entry.entryDate || '').slice(0, 4)));
  markDataYearsCached(cleaned.map(entry => String(entry.entryDate || '').slice(0, 4)));
  renderHistoryYearFilters();
  await reloadEntries();
  const result = { added, updated, skipped, rejected: rejected.length, needsReview: cleaned.filter(entry => entry.importNeedsReview).length, deleted: deletionResult.deleted, inventory: inventoryResult };
  if (!silent) showMessage(formatImportResultMessage(result));
  return result;
}

// F2: kopia bezpieczeństwa przed importem „zastąp”.
export const REPLACE_BACKUP_KEY = 'portfelPro.lastReplaceBackup.v1';
export async function backupBeforeReplace({ download = true } = {}) {
  const entries = await getAllEntries();
  const payload = makeExportPayload(entries);
  const createdAt = new Date().toISOString();
  await kvSet(REPLACE_BACKUP_KEY, { createdAt, payload });
  if (download && entries.length) {
    const name = `portfel-pro-kopia-przed-importem-${createdAt.slice(0, 19).replace(/[:T]/g, '-')}.json`;
    // Samo pobranie, bez arkusza udostępniania w środku importu; w tle,
    // żeby ewentualny błąd pobrania nie blokował ani nie przerywał importu
    // (kopia i tak jest zapisana w kv powyżej).
    downloadJsonFile(payload, name, { preferDownload: true })
      .catch(error => reportError('kopia-przed-importem', error));
  }
  return { createdAt, entries: entries.length };
}
