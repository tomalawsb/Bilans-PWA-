// „Zatwierdź wszystkie (N)”: jedna transakcja, podsumowanie kwot, odrzucanie, blokada podwójnego
// kliknięcia, atomowość przy błędzie i cofnięcie zapisu. Wymaga fake-indexeddb (BILANS_NODE_MODULES).
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, useFakeDom, useFakeIndexedDb } from './helpers/env.mjs';

const hasDb = await useFakeIndexedDb();
const dom = useFakeDom();
const { bindElements, el } = await load('dom');
const { state } = await load('state');
const db = await load('db');
const preview = await load('parse-preview');
const { parseNaturalText } = await load('parser');
bindElements();
if (hasDb) state.db = await db.openDatabase(globalThis.indexedDB);
const skip = hasDb ? false : 'brak fake-indexeddb – ustaw BILANS_NODE_MODULES';

const THREE = 'Dino 13 zł karta, paliwo 200 zł blik, apteka 20 zł gotówka';
async function reset(text = THREE) {
  await db.applyEntryChanges({ clearAll: true }, { skipDirty: true });
  state.allEntries = [];   // historia pusta jak baza – bez ostrzeżeń o duplikatach (164)
  state.parseSaveInProgress = false;
  state.parsedDrafts = parseNaturalText(text);
  preview.renderParsePreview();
}
const count = async () => (await db.getAllEntries()).length;

test('etykieta i podsumowanie pływającego paska', { skip }, async () => {
  await reset();
  assert.equal(state.parsedDrafts.length, 3);
  assert.equal(el.addParsedBottomButton.textContent, 'Zatwierdź wszystkie (3)');
  assert.equal(el.addParsedBottomButton.disabled, false);
  assert.match(el.parseFloatingSummary.textContent, /3 poz\. · wydatki 233,00 zł/);
  assert.equal(el.parseBottomActions.classList.contains('hidden'), false);
  assert.equal(document.body.classList.contains('has-floating-bar'), true);
  state.parsedDrafts.splice(1, 1);
  preview.renderParsePreview();
  assert.equal(el.addParsedBottomButton.textContent, 'Zatwierdź wszystkie (2)');
  state.parsedDrafts.splice(0, 1);
  preview.renderParsePreview();
  assert.equal(el.addParsedBottomButton.textContent, 'Zatwierdź pozycję');
});

test('Zatwierdź wszystkie zapisuje N pozycji naraz i pozwala cofnąć', { skip }, async () => {
  await reset();
  assert.equal(await preview.handleAddParsedEntries(), true);
  assert.equal(await count(), 3);
  assert.equal(state.parsedDrafts.length, 0);
  const toast = dom.get('#undoToast');
  assert.match(toast.innerHTML, /Zapisano: 3 poz\. · wydatki 233,00 zł/);
  assert.match(toast.innerHTML, /Cofnij/);
  toast.querySelector('[data-undo]').click();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(await count(), 0, 'cofnięcie usuwa zapisane wpisy');
  assert.equal(state.parsedDrafts.length, 3, 'pozycje wracają do zatwierdzenia');
});

test('odrzucona pozycja nie jest zapisywana', { skip }, async () => {
  await reset();
  state.parsedDrafts.splice(1, 1);
  preview.renderParsePreview();
  assert.equal(await preview.handleAddParsedEntries(), true);
  const saved = await db.getAllEntries();
  assert.deepEqual(saved.map(entry => entry.amount).sort((a, b) => a - b), [13, 20]);
});

test('podwójne kliknięcie nie tworzy duplikatów', { skip }, async () => {
  await reset();
  const [first, second] = await Promise.all([preview.handleAddParsedEntries(), preview.handleAddParsedEntries()]);
  assert.equal(first, true);
  assert.equal(second, false);
  assert.equal(await count(), 3);
});

test('błąd jednej pozycji = nic nie zapisane, formularz odblokowany', { skip }, async () => {
  await reset();
  state.parsedDrafts[2].nieKlonowalne = () => 'x';
  await assert.rejects(preview.handleAddParsedEntries());
  assert.equal(await count(), 0, 'transakcja wycofana w całości');
  assert.equal(state.parsedDrafts.length, 3);
  assert.equal(state.parseSaveInProgress, false);
  delete state.parsedDrafts[2].nieKlonowalne;
  assert.equal(await preview.handleAddParsedEntries(), true, 'ponowna próba działa');
  assert.equal(await count(), 3);
});

test('Zatwierdź pojedynczą pozycję', { skip }, async () => {
  await reset();
  assert.equal(await preview.handleAddParsedEntries(1), true);
  const saved = await db.getAllEntries();
  assert.deepEqual(saved.map(entry => entry.amount), [200]);
  assert.equal(state.parsedDrafts.length, 2);
  assert.equal(el.addParsedBottomButton.textContent, 'Zatwierdź wszystkie (2)');
});

test('w trakcie zapisu podgląd jest zablokowany (aria-busy), potem odblokowany', { skip }, async () => {
  await reset();
  const pending = preview.handleAddParsedEntries();
  assert.equal(state.parseSaveInProgress, true);
  assert.equal(el.parsePreview.getAttribute('aria-busy'), 'true');
  assert.equal(await preview.handleAddParsedEntries(0), false, 'drugie kliknięcie w trakcie zapisu jest ignorowane');
  await pending;
  assert.equal(state.parseSaveInProgress, false);
  assert.equal(el.parsePreview.getAttribute('aria-busy'), 'false');
});

test('nieudany zapis nie uczy programu, brak pozycji nie otwiera transakcji', { skip }, async () => {
  await reset('Sklep Abc 15 zł karta');
  const before = JSON.stringify(state.learningRules || []);
  state.parsedDrafts[0].nieKlonowalne = () => 'x';
  await assert.rejects(preview.handleAddParsedEntries());
  assert.equal(JSON.stringify(state.learningRules || []), before);
  state.parsedDrafts = [];
  assert.equal(await preview.handleAddParsedEntries(), false);
  assert.equal(await count(), 0);
});

