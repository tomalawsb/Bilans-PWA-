import { getEntryById, saveEntry } from './db.js?v=3.0-2212261546';
import { el } from './dom.js?v=3.0-2212261546';
import { rememberDeletedEntry } from './entry-meta.js?v=3.0-2212261546';
import { reloadEntries } from './form.js?v=3.0-2212261546';
import { renderHistoryYearFilters } from './history.js?v=3.0-2212261546';
import { state } from './state.js?v=3.0-2212261546';
import { scheduleDropboxAutoSync } from './sync.js?v=3.0-2212261546';
import { enrichEntryWithTagRules } from './tag-rules.js?v=3.0-2212261546';
import { promptDateDialog, showMessage } from './ui-common.js?v=3.0-2212261546';
import { getWeekday } from './years.js?v=3.0-2212261546';

export function isValidDateISO(dateISO) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateISO ?? ''))) return false;
  const date = new Date(`${dateISO}T12:00:00`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === dateISO;
}

async function moveEntryToDate(id, newDateISO) {
  if (!isValidDateISO(newDateISO)) {
    throw new Error('Podaj poprawną datę w formacie RRRR-MM-DD.');
  }

  const entry = getEntryById(id);
  if (!entry) {
    throw new Error('Nie znaleziono wpisu do przeniesienia.');
  }

  if (entry.entryDate === newDateISO) {
    showMessage('Wpis jest już przypisany do tego dnia.');
    return;
  }

  const updated = enrichEntryWithTagRules({
    ...entry,
    entryDate: newDateISO,
    weekday: getWeekday(newDateISO),
    updatedAt: new Date().toISOString()
  });

  if (String(entry.entryDate || '').slice(0, 4) !== String(newDateISO).slice(0, 4)) rememberDeletedEntry(entry);
  await saveEntry(updated, { localEdit: true });
  state.selectedCalendarDate = newDateISO;
  state.calendarMonth = newDateISO.slice(0, 7);
  state.calendarYear = Number(newDateISO.slice(0, 4));

  if (el.filterFrom.value && el.filterTo.value && el.filterFrom.value === el.filterTo.value) {
    el.filterFrom.value = newDateISO;
    el.filterTo.value = newDateISO;
  }

  renderHistoryYearFilters();
  await reloadEntries();
  showMessage(`Wpis przeniesiony na ${newDateISO}.`);
  scheduleDropboxAutoSync();
}

export async function promptMoveEntry(id) {
  const entry = getEntryById(id);
  if (!entry) return;
  const description = entry.description || entry.category || 'wpis';
  const newDate = await promptDateDialog(`Na jaką datę przenieść wpis: ${description}?`, entry.entryDate, { title: 'Przenieś wpis' });
  if (!newDate) return;
  moveEntryToDate(id, newDate.trim()).catch(error => showMessage(error.message, 'error'));
}

export function clearDropTargets() {
  document.querySelectorAll('.is-drop-target').forEach(node => node.classList.remove('is-drop-target'));
  document.querySelectorAll('.dragging-source').forEach(node => node.classList.remove('dragging-source'));
}

export function handleEntryDragStart(event) {
  const source = event.target.closest('[data-entry-id]');
  if (!source) return;
  state.draggedEntryId = source.dataset.entryId;
  source.classList.add('dragging-source');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', state.draggedEntryId);
}

export function handleEntryDragEnd() {
  state.draggedEntryId = null;
  clearDropTargets();
}

export function handleCalendarDragOver(event) {
  const dayButton = event.target.closest('button[data-date]');
  if (!dayButton || !state.draggedEntryId) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  clearDropTargets();
  dayButton.classList.add('is-drop-target');
}

export function handleCalendarDrop(event) {
  const dayButton = event.target.closest('button[data-date]');
  if (!dayButton) return;
  const entryId = event.dataTransfer.getData('text/plain') || state.draggedEntryId;
  if (!entryId) return;
  event.preventDefault();
  clearDropTargets();
  moveEntryToDate(entryId, dayButton.dataset.date).catch(error => showMessage(error.message, 'error'));
}