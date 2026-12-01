import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let code = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\ninit\(\)\.catch\([\s\S]*$/, '\n');
const store = new Map();
const ctx = {
  console, URL, URLSearchParams, setTimeout, clearTimeout, Intl, crypto: globalThis.crypto,
  navigator: { onLine: false, userAgent: 'node' },
  localStorage: { getItem: k => store.get(k) ?? null, setItem: (k,v) => store.set(k,String(v)), removeItem: k => store.delete(k) },
  document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
    documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } } },
  location: { href: 'http://localhost/', search: '' }, matchMedia: () => ({ matches: false, addEventListener() {} })
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(code + `
globalThis.api = { parseNaturalText, applyBilansAiAnalysis, applyE5Suggestion, requestE5Suggestions, e5Examples,
  renderE5SuggestionHtml, isCashPayment, normalizeStandardBilansCategory, getAllCategories,
  state: () => ({ drafts: parsedDrafts, requestId: parseRequestId }),
  setup: (drafts, entries = [], rules = []) => { parsedDrafts = drafts; allEntries = entries; learningRules = rules.map(normalizeLearningRule); parseSaveInProgress = false; parseRequestId = 1; },
  save: () => { parseSaveInProgress = true; ++parseRequestId; },
  newRequest: () => ++parseRequestId };
tagRules = DEFAULT_TAG_RULES.map(normalizeRule);
renderParsePreview = () => {};
`, ctx);
const { api } = ctx;
const plain = value => JSON.parse(JSON.stringify(value));

for (const text of ['Dino 85 zł', 'zakup laptopa 3500 zł', 'zakupy online 100 zł']) {
  const [entry] = api.parseNaturalText(text);
  assert.equal(entry.paymentMethod, 'nieokreślona', text);
  assert.equal(api.isCashPayment(entry), false);
  const [ai] = api.applyBilansAiAnalysis([entry], { wpisy: [{ indeks: 0, typ: 'wydatek', kategoria: 'Dom', platnosc: 'gotówka', rodzaj: 'domowe' }] });
  assert.equal(ai.paymentMethod, 'nieokreślona');
}
console.log('OK: brak płatności nie staje się gotówką ani po zewnętrznym AI');

const malicious = { category: { value: 'Komputerowe', example: '<img onerror="x">' }, scope: { value: 'firmowe', example: 'firma' }, paymentMethod: 'karta', amount: 999 };
const [explicit] = api.parseNaturalText('prywatnie kabel 40 zł blik');
explicit.e5Suggestion = malicious;
const applied = api.applyE5Suggestion(explicit);
assert.equal(applied.scope, 'domowe');
assert.equal(applied.category, 'Komputerowe');
for (const field of ['amount','entryDate','entryType','paymentMethod','description']) assert.equal(applied[field], explicit[field], field);
assert.equal(applied.e5Suggestion, undefined);
assert.equal(explicit.e5Suggestion, malicious, 'must not mutate original');
assert(!api.renderE5SuggestionHtml(malicious).includes('<img'));
console.log('OK: E5 respektuje jawny rodzaj i nie zmienia kwoty, daty, typu ani płatności; HTML jest escapowany');

const history = [
  { description: 'komputer', category: 'Komputerowe', scope: 'firmowe', entryType: 'wydatek' },
  { description: 'komputer', category: 'Komputerowe', scope: 'domowe', entryType: 'wydatek' }
];
api.setup([], history);
assert.equal(api.e5Examples().length, 2, 'contradictory approved examples must both reach E5');
api.setup([], history, [{ phrase: 'komputer', category: 'Komputerowe', scope: 'domowe', updatedAt: '2026-12-01' }]);
assert.equal(api.e5Examples().length, 1, 'user correction supersedes old examples of same phrase');
assert.equal(api.e5Examples()[0].scope, 'domowe');
api.setup([], history, [{ phrase: 'komputer', category: 'Komputerowe', scope: 'firmowe', disabled: true }]);
assert.equal(api.e5Examples().length, 0, 'disabled correction must not be reintroduced through history');
console.log('OK: sprzeczne przykłady, nowsza korekta i wyłączone reguły');

for (const change of ['none', 'edit', 'save', 'discard', 'new-request', 'disable']) {
  let resolve;
  let enabled = true;
  ctx.BilansE5 = { enabled: () => enabled, status() {}, suggest: () => new Promise(r => { resolve = r; }) };
  const [entry] = api.parseNaturalText('nowy przewód 40 zł');
  api.setup([entry], history);
  const pending = api.requestE5Suggestions();
  if (change === 'edit') entry.description = 'zmieniony opis';
  if (change === 'save') api.save();
  if (change === 'discard') api.state().drafts.splice(0, 1);
  if (change === 'new-request') api.newRequest();
  if (change === 'disable') enabled = false;
  resolve([{ category: { value: 'Monitoring', example: 'kamery' }, scope: { value: 'firmowe', example: 'kamery' } }]);
  await pending;
  if (change === 'none') {
    assert.equal(entry.e5Suggestion.category.value, 'Monitoring');
    assert.notEqual(entry.category, 'Monitoring', 'suggestion is not automatically applied');
  } else assert.equal(entry.e5Suggestion, undefined, change);
}
console.log('OK: spóźnione sugestie po edycji, zapisie, odrzuceniu, nowym rozpoznaniu i wyłączeniu są pomijane');

const clientSource = fs.readFileSync(path.join(root, 'src/e5.js'), 'utf8');
for (const failure of ['network', 'unavailable', 'bad-json', 'timeout']) {
  const statuses = [];
  const client = { AbortController, setTimeout, clearTimeout, console,
    location: { hostname: '127.0.0.1', protocol: 'http:' },
    localStorage: { getItem: () => null },
    document: { getElementById: id => id === 'e5Enabled' ? null : { set textContent(text) { statuses.push(text); } } },
    fetch: async () => {
      if (failure === 'network') throw new TypeError('Failed to fetch');
      if (failure === 'timeout') { const error = new Error(); error.name = 'AbortError'; throw error; }
      return { ok: true, json: async () => { if (failure === 'bad-json') throw new SyntaxError('bad JSON'); return { available: false }; } };
    }
  };
  client.window = client;
  vm.createContext(client); vm.runInContext(clientSource, client);
  assert.deepEqual(plain(await client.BilansE5.suggest([{text:'kabel'}], [{text:'przewód'}])), []);
  assert(statuses.at(-1).startsWith('E5:'));
}
console.log('OK: awaria sieci, brak modelu, błędna odpowiedź i limit czasu nie blokują parsera');

for (const category of api.getAllCategories()) assert.equal(api.normalizeStandardBilansCategory(category, 'kamera monitoring', 'Inne'), category);
console.log('OK: zapis zachowuje wszystkie świadomie wybrane kategorie, w tym Monitoring');
