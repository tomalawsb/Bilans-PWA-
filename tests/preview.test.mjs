// Podgląd rozpoznanych pozycji: kafelki edytowane w miejscu, etykiety, brak tagów technicznych.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, useFakeDom } from './helpers/env.mjs';

useFakeDom();
const { bindElements, el } = await load('dom');
const { state } = await load('state');
const preview = await load('parse-preview');
const { parseNaturalText } = await load('parser');
bindElements();

function render(text) {
  state.parseSaveInProgress = false;
  state.parsedDrafts = parseNaturalText(text);
  preview.renderParsePreview();
  return el.parsePreview.innerHTML;
}

test('kafelki Data, Płatność, Rodzaj, Kategoria, Typ, Kwota, Opis, Ilość edytowane w miejscu', () => {
  const html = render('Wydatki firmowy 13 zł karta spodnie');
  for (const field of ['entryDate', 'paymentMethod', 'scope', 'category', 'entryType', 'amount', 'description', 'quantity']) {
    assert.match(html, new RegExp('data-tile="' + field + '"'), field);
    assert.match(html, new RegExp('data-parse-open="' + field + '"[^>]*aria-expanded="false"[^>]*aria-controls="pf-0-' + field + '-editor"'), field + ' – przycisk z aria');
    assert.match(html, new RegExp('<label class="sr-only" for="pf-0-' + field + '">'), field + ' – etykieta');
    assert.match(html, new RegExp('id="pf-0-' + field + '" data-field="' + field + '"'), field + ' – pole');
  }
  assert.doesNotMatch(html, /Edytuj szczegóły/);
  assert.match(html, /Kategoria<\/span><strong data-parse-display="category">Odzież/);
  assert.match(html, /data-parse-action="approve"/);
  assert.match(html, /data-parse-action="discard"/);
});

test('bez tagów „parser” i „ai”; metoda rozpoznania w metadanych', () => {
  render('Wydatki firmowy 13 zł karta spodnie');
  const [entry] = state.parsedDrafts;
  assert.equal(entry.category, 'Odzież');
  assert.equal(entry.recognitionMethod, 'parser');
  for (const tag of entry.tags) assert.ok(!['parser', 'ai', 'Odzież'].includes(tag), tag);
});

test('tekst użytkownika jest escapowany', () => {
  const html = render('<img src=x onerror=alert(1)> 10 zł');
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /<[^>]*onerror=/);
});

test('podsumowanie partii liczy w groszach', () => {
  const summary = preview.parsedBatchSummary([
    { entryType: 'wydatek', amount: 0.1 }, { entryType: 'wydatek', amount: 0.2 }, { entryType: 'przychód', amount: 1 }
  ]);
  assert.equal(summary.count, 3);
  assert.equal(summary.total.expense, 0.3);
  assert.match(summary.text, /wydatki 0,30 zł · przychody 1,00 zł/);
});
