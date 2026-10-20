import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
const start = app.indexOf('function renderParseSummaryHtml()');
const end = app.indexOf('function getBilansAiResponseSchema()');
assert(start >= 0 && end > start, 'Nie znaleziono modułu podglądu');
const parsedDrafts = [{
  entryDate: '2026-10-20', weekday: 'wtorek', entryType: 'wydatek',
  scope: 'domowe', category: 'Dom', amount: 87.98, unitAmount: 87.98,
  quantity: 1, paymentMethod: 'gotówka', description: 'apteka',
  originalText: 'Wydatek domowy apteka 87 zł 98 gr',
  tags: ['Dom', 'parser', 'apteka', 'ai', 'paragon']
}];
const preview = { innerHTML: '', querySelectorAll: () => [] };
const vmContext = vm.createContext({
  parsedDrafts,
  parseSaveInProgress: false,
  el: { parsePreview: preview },
  normalizeTags: input => String(input).split(',').map(part => part.trim()).filter(Boolean),
  normalizeScope: value => value || 'domowe',
  getAllCategories: () => ['Dom', 'Inne', 'Telefony'],
  SCOPES: ['domowe', 'firmowe', 'nieokreślone'],
  isValidDateISO: value => /^\d{4}-\d{2}-\d{2}$/.test(value),
  summarize: data => ({ balance: data.reduce((acc, entry) => acc + (entry.entryType === 'przychód' ? entry.amount : -entry.amount), 0) }),
  formatMoney: value => Number(value).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' zł',
  escapeHtml: value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;'),
  optionsHtml: (options, current) => options.map(value => `<option value="${value}"${value === current ? ' selected' : ''}>${value}</option>`).join(''),
  resolveReportGroup: entry => entry.category,
  formatInventoryConfidence: value => `${value}%`,
  document: { querySelector: () => null }
});
vm.runInContext(app.slice(start, end) + '\nrenderParsePreview();', vmContext);
const html = preview.innerHTML;
for (const value of ['Apteka', '-87,98 zł', 'Płatność', 'Gotówka', 'Kategoria', 'Szczegóły', 'Tekst źródłowy', 'Edytuj szczegóły', 'Zatwierdź', 'Odrzuć']) {
  assert(html.toLocaleLowerCase('pl').includes(value.toLocaleLowerCase('pl')), `Brak informacji: ${value}`);
}
assert.equal((html.match(/data-field="/g) || []).length, 10, 'Nie wszystkie pola zachowały edycję');
assert.equal((html.match(/class="parse-info-tile"/g) || []).length, 4, 'Nie ma czterech kafelków');
assert(html.includes('data-parse-action="approve"') && html.includes('data-parse-action="discard"'));
assert(!html.includes('onerror='), 'Podgląd nie powinien zawierać niebezpiecznych zdarzeń');
console.log('OK podgląd 1/1: pola, kafelki, kwota, tagi i działania.');
