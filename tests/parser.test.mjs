// Testy rozpoznawania wpisów (parser lokalny + reguły jawne + mnożniki kwot).
// Uruchomienie: node --test tests/  albo  node tests/parser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers/env.mjs';

const parser = await load('parser');
const aiParse = await load('ai-parse');
const { state } = await load('state');
const tagRules = await load('tag-rules');
const learning = await load('learning');
const config = await load('config');
const categories = await load('categories');
const money = await load('money');

state.tagRules = config.DEFAULT_TAG_RULES.map(tagRules.normalizeRule);
const parse = text => parser.parseNaturalText(text);
const withAi = (entry, ai) => aiParse.applyBilansAiAnalysis([entry], { wpisy: [{ indeks: 0, typ: 'wydatek', kategoria: 'Inne', opis: entry.description, pewnosc: 90, ...ai }] })[0];

const baseCases = [
  ['Dino 13,50 karta', { entryType: 'wydatek', amount: 13.5, paymentMethod: 'karta', scope: 'domowe', category: 'Jedzenie' }],
  ['Dino 13,50 gotówka', { entryType: 'wydatek', amount: 13.5, paymentMethod: 'gotówka', scope: 'domowe', category: 'Jedzenie' }],
  ['firmowe paliwo 200 karta', { entryType: 'wydatek', amount: 200, paymentMethod: 'karta', scope: 'firmowe', category: 'Paliwo' }],
  ['prywatnie paliwo 200 karta', { entryType: 'wydatek', amount: 200, paymentMethod: 'karta', scope: 'domowe', category: 'Paliwo' }],
  ['zarobek 150 ustawienie anteny gotówka', { entryType: 'przychód', amount: 150, paymentMethod: 'gotówka', scope: 'firmowe', category: 'Montaże' }],
  ['firmowe router 300 przelew', { entryType: 'wydatek', amount: 300, paymentMethod: 'bank', scope: 'firmowe', category: 'Komputerowe' }],
  ['hot dog 12,50', { entryType: 'wydatek', amount: 12.5, paymentMethod: 'gotówka', scope: 'domowe', category: 'Jedzenie' }],
  ['zakup dwóch routerów po 150 karta', { entryType: 'wydatek', amount: 300, paymentMethod: 'karta', scope: 'firmowe', category: 'Komputerowe' }],
  ['Dino 1 250,00 karta', { amount: 1250, paymentMethod: 'karta' }],
  ['telefon 500 karta', { entryType: 'wydatek', amount: 500, paymentMethod: 'karta', category: 'Telefony' }],
  ['smartfon 1200 gotówka', { entryType: 'wydatek', amount: 1200, paymentMethod: 'gotówka', category: 'Telefony' }],
  ['iPhone 3000 blik', { amount: 3000, paymentMethod: 'blik', category: 'Telefony' }],
  ['samsung galaxy 1500 przelew', { amount: 1500, paymentMethod: 'bank', category: 'Telefony' }],
  ['firmowe telefon 800 karta', { scope: 'firmowe', paymentMethod: 'karta', category: 'Telefony' }],
  ['przychód naprawa telefonu 100 gotówką', { entryType: 'przychód', paymentMethod: 'gotówka', category: 'Usługi' }],
  // Przykład z telefonu właściciela (wersja 162 dawała „Inne” i tagi „parser, ai”):
  ['Wydatki firmowy 13 zł karta spodnie', { entryType: 'wydatek', amount: 13, paymentMethod: 'karta', scope: 'firmowe', category: 'Odzież', description: 'spodnie' }],
  ['wydatek firmowa 13 zł karta spodnie', { scope: 'firmowe', category: 'Odzież', paymentMethod: 'karta' }],
  ['Wydatki firmoey 20 zł karta koszula', { scope: 'firmowe', category: 'Odzież', amount: 20 }],
  ['wydatkj domowy 60 zł bluza', { entryType: 'wydatek', scope: 'domowe', category: 'Odzież' }],
  ['buty 199,99 zł blik', { amount: 199.99, paymentMethod: 'blik', category: 'Odzież', scope: 'domowe' }],
  ['kurtka zimowa 350 zł gotówką', { amount: 350, paymentMethod: 'gotówka', category: 'Odzież' }],
  ['skarpetki 3 pary 25 zł', { category: 'Odzież', amount: 25 }],
  // Mnożniki i zapisy kwot (F8):
  ['paliwo 2,5 tys zł karta', { amount: 2500, category: 'Paliwo', paymentMethod: 'karta' }],
  ['laptop 3 tys. zł przelew', { amount: 3000, paymentMethod: 'bank' }],
  ['remont 1,2 tys', { amount: 1200 }],
  ['kurs 5k zł przelew', { amount: 5000 }],
  ['spodnie 50,- karta', { amount: 50, category: 'Odzież', paymentMethod: 'karta' }],
  ['tankowanie 250 PLN blik', { amount: 250, category: 'Paliwo', paymentMethod: 'blik' }],
  ['zł 40 apteka', { amount: 40, category: 'Zdrowie' }],
  // Słownik kategorii:
  ['Biedronka 87,40 zł karta', { category: 'Jedzenie', amount: 87.4 }],
  ['abonament internetowy 60 zł przelew', { category: 'Internetowe', paymentMethod: 'bank' }],
  ['netflix 43 zł karta', { category: 'Telewizja' }],
  ['czynsz 1200 zł przelew', { category: 'Dom', paymentMethod: 'bank' }],
  ['zus 1600 zł przelew', { category: 'Podatki/ZUS' }],
  ['słuchawki 150 zł', { category: 'Elektronika' }],
  ['syrop i witaminy w aptece 45 zł', { category: 'Zdrowie', amount: 45 }],
  ['proszek do prania 30 zł', { category: 'Chemia' }],
  ['wymiana oleju 180 zł', { category: 'Mechanik' }],
  ['młotek i wiertła 85 zł castorama', { category: 'Narzędzia' }]
];

test('parser: przypadki podstawowe i słownik kategorii', () => {
  const failures = [];
  for (const [text, expected] of baseCases) {
    const [entry] = parse(text);
    for (const [key, value] of Object.entries(expected)) {
      if (entry?.[key] !== value) failures.push(text + ' → ' + key + ': oczekiwano „' + value + '”, jest „' + entry?.[key] + '”');
    }
  }
  assert.deepEqual(failures, []);
});

test('parser: tagi bez technicznych śmieci, sposób rozpoznania w osobnym polu', () => {
  const [entry] = parse('Wydatki firmowy 13 zł karta spodnie');
  assert.deepEqual(entry.tags, ['spodnie']);
  assert.equal(entry.recognitionMethod, 'parser');
  for (const bad of ['parser', 'ai', 'Odzież', 'Inne', 'karta', 'firmowy']) assert(!entry.tags.includes(bad), bad);
  assert.deepEqual(money.cleanEntryTags(['Inne', 'parser', 'spodnie', 'ai'], 'Inne'), ['spodnie']);
  const [ai] = [withAi(entry, { kategoria: 'Odzież' })];
  assert.equal(ai.recognitionMethod, 'ai');
  assert(!ai.tags.includes('ai'));
});

test('parser: fałszywe trafienia podciągów nie zmieniają kategorii', () => {
  assert.notEqual(parse('ramka na zdjęcia 30 zł')[0].category, 'Komputerowe');
  assert.notEqual(parse('elektronika 100 zł')[0].category, 'Zdrowie');
});

test('parser: wiele pozycji w jednym tekście', () => {
  const list = parse('chleb 5 zł, mleko 4,50 zł; masło 8 zł');
  assert.deepEqual(list.map(e => e.amount), [5, 4.5, 8]);
  assert(list.every(e => e.category === 'Jedzenie'), list.map(e => e.category).join());
  const two = parse('spodnie 120 zł i buty 200 zł karta');
  assert.deepEqual(two.map(e => e.amount), [120, 200]);
  assert(two.every(e => e.category === 'Odzież'));
  const lines = parse('paliwo 200 zł\napteka 35 zł');
  assert.deepEqual(lines.map(e => e.category), ['Paliwo', 'Zdrowie']);
  const mixed = parse('Wydatki firmowe: paliwo 300 zł karta, kurtka robocza 250 zł gotówka');
  assert.deepEqual(mixed.map(e => e.paymentMethod), ['karta', 'gotówka']);
  assert(mixed.every(e => e.scope === 'firmowe'));
  assert.deepEqual(mixed.map(e => e.category), ['Paliwo', 'Odzież']);
  const four = parse('chleb 4 zł\nmleko 3 zł\nbuty 150 zł\nbenzyna 200 zł');
  assert.equal(four.length, 4);
});

test('parser: kwoty luźne (F8) i daty', () => {
  const cases = [['2,5 tys', 2500], ['2,5 tys zł', 2500], ['3 tys.', 3000], ['5k', 5000], ['1,2 mln', 1200000], ['50,-', 50], ['12,50 zł', 12.5], ['1 250,00', 1250], ['87 zł 98 gr', 87.98], ['abc', null]];
  for (const [raw, expected] of cases) assert.equal(parser.parseLooseAmount(raw), expected, raw);
  const [dated] = parse('15.03.2026 paliwo 100 zł');
  assert.equal(dated.entryDate, '2026-03-15');
});

test('parser: jawne słowa użytkownika wygrywają z AI', () => {
  const cases = [
    ['Dino 13,50 kartą', { paymentMethod: 'karta' }, { platnosc: 'gotówka', rodzaj: 'firmowe' }],
    ['prywatnie paliwo 200 blik', { paymentMethod: 'blik', scope: 'domowe' }, { platnosc: 'karta', rodzaj: 'firmowe' }],
    ['firmowe router 300 z konta', { paymentMethod: 'bank', scope: 'firmowe' }, { platnosc: 'gotówka', rodzaj: 'domowe' }],
    ['do firmy kabel 40 gotówką', { paymentMethod: 'gotówka', scope: 'firmowe' }, { platnosc: 'karta', rodzaj: 'domowe' }],
    ['służbowe obiad 45 blik', { paymentMethod: 'blik', scope: 'firmowe' }, { platnosc: 'gotówka', rodzaj: 'domowe' }],
    ['dla domu wiertarka 250 przelew', { paymentMethod: 'bank', scope: 'domowe' }, { platnosc: 'karta', rodzaj: 'firmowe' }],
    ['na firmę kabel 40 gotówką', { paymentMethod: 'gotówka', scope: 'firmowe' }, { platnosc: 'karta', rodzaj: 'domowe' }]
  ];
  for (const [text, expected, ai] of cases) {
    const entry = withAi(parse(text)[0], ai);
    for (const [key, value] of Object.entries(expected)) assert.equal(entry[key], value, text + ' ' + key);
  }
});

test('parser: nauka sprzedawcy nie narzuca płatności', () => {
  state.learningRules = [learning.normalizeLearningRule({
    id: 'learn-sklep-wegrzyn', phrase: 'sklep Węgrzyn', normalizedPhrase: 'sklep wegrzyn',
    category: 'Jedzenie', entryType: 'wydatek', scope: 'domowe', paymentMethod: 'karta', confirmations: 20, misses: 0, source: 'legacy'
  })];
  for (const [text, expectedPayment] of [['2,25 sklep Węgrzyn', 'gotówka'], ['2,25 sklep Węgrzyn karta', 'karta'], ['2,25 sklep Węgrzyn blik', 'blik'], ['2,25 sklep Węgrzyn gotówką', 'gotówka']]) {
    const entry = aiParse.applyBilansAiAnalysis([parse(text)[0]], { wpisy: [{ indeks: 0, typ: 'wydatek', rodzaj: 'domowe', kategoria: 'Jedzenie', platnosc: expectedPayment === 'karta' ? 'gotówka' : 'karta', opis: 'x', pewnosc: 99, uwagi: '' }] })[0];
    assert.equal(entry.paymentMethod, expectedPayment, text);
  }
  state.learningRules = [];
});

test('kategorie: alfabet PL, Telefony, Odzież i kategorie własne', () => {
  state.customCategories = ['Ćwiczenia', 'Zabawki', 'Auto'];
  const list = categories.getAllCategories();
  assert.deepEqual(list, [...list].sort((a, b) => a.localeCompare(b, 'pl')));
  assert(list.includes('Telefony') && list.includes('Odzież') && list.indexOf('Auto') < list.indexOf('Bank'));
  assert(list.indexOf('Ćwiczenia') > list.indexOf('Chemia') && list.indexOf('Ćwiczenia') < list.indexOf('Dom'));
  assert.equal(categories.normalizeStandardBilansCategory('', 'nowy smartfon'), 'Telefony');
  assert.equal(categories.normalizeStandardBilansCategory('', 'nowe spodnie'), 'Odzież');
  state.customCategories = [];
});

test('A3: detectCategory nie czyta formularza', () => {
  assert.equal(parser.detectCategory('nieznane', { fallback: 'Dom' }), 'Dom');
  assert.equal(parser.detectCategory('benzyna'), 'Paliwo');
});

test('parser: lista z kwotą bez „zł” i rodzaj tylko dla swojej linii', () => {
  const list = parse('Dino 45,90 zł karta\nWydatki firmowy 13 zł karta spodnie\nbiedronka 32,50 karta');
  assert.deepEqual(list.map(e => e.amount), [45.9, 13, 32.5]);
  assert.deepEqual(list.map(e => e.scope), ['domowe', 'firmowe', 'domowe']);
  assert.equal(list[1].category, 'Odzież');
  const header = parse('Wydatki firmowe\nkabel 40 zł\nrouter 300 zł');
  assert(header.every(e => e.scope === 'firmowe'));
});

test('parser: kwota zaplacona jest kotwica, cena jednostkowa z dzielenia (karpie)', () => {
  const list = parse('Wydatek domowy 295 zł gotówka karpie 5 sztuk 30 zł za kilo. Prawie 10 kg karpia');
  assert.equal(list.length, 1);
  const [entry] = list;
  assert.equal(entry.amount, 295);
  assert.equal(entry.scope, 'domowe');
  assert.equal(entry.paymentMethod, 'gotówka');
  assert.equal(entry.category, 'Jedzenie');
  assert.equal(entry.quantity, 5);
  assert.equal(entry.quantityKg, 10);
  assert.equal(entry.unitAmount, 59);
  assert.equal(entry.pricePerKg, 30);
});

test('parser: przecinek jedynym przecinakiem, slowa kluczowe w dowolnym miejscu segmentu', () => {
  const a = parse('Wydatek domowy 100 zł karta mleko, wydatek firmowy 200 zł karta paliwo');
  assert.deepEqual(a.map(e => [e.amount, e.scope, e.paymentMethod]), [[100, 'domowe', 'karta'], [200, 'firmowe', 'karta']]);
  const b = parse('100 zł gotówka mleko, karta 200 zł paliwo firmowe');
  assert.deepEqual(b.map(e => [e.scope, e.paymentMethod]), [['domowe', 'gotówka'], ['firmowe', 'karta']]);
  const c = parse('Wydatek firmowy 300 zł karta narzędzia, wydatek firmowy 200 zł karta paliwo, wydatek domowy 50 zł gotówka chleb');
  assert.deepEqual(c.map(e => e.scope), ['firmowe', 'firmowe', 'domowe']);
  const d = parse('Dino 13,50 zł karta, paliwo 200 zł karta firmowe');
  assert.deepEqual(d.map(e => e.amount), [13.5, 200]);
});

test('parser: mnozenie tylko przy jawnej cenie jednostkowej bez kwoty lacznej', () => {
  const [routers] = parse('firmowe 2 routery po 150 zł przelew');
  assert.equal(routers.amount, 300);
  assert.equal(routers.quantity, 2);
  assert.equal(routers.unitAmount, 150);
  const [carp] = parse('karpie 10 kg po 30 zł za kilo gotówka');
  assert.equal(carp.amount, 300);
  assert.equal(carp.pricePerKg, 30);
});
