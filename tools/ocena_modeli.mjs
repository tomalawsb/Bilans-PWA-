// Porównanie modeli znaczeniowych na zestawie tests/data/ocena-modeli.json.
// Wektory liczy wcześniej skrypt Pythona (tools/ocena_modeli.py) do plików JSON {zadanie: {tekst: wektor}}.
// Użycie: node tools/ocena_modeli.mjs wektory-gemma.json [wektory-innego-modelu.json ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nameInTextScore, textSimilarity } from '../src/modules/text-match.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'tests/data/ocena-modeli.json'), 'utf8'));
const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
const pct = value => (value * 100).toFixed(1) + '%';

function categoryMetrics(score) {
  const examples = Object.entries(data.kategorie.przyklady).flatMap(([category, list]) => list.map(text => ({ text, category })));
  const rows = data.kategorie.zapytania.map(([text, gold]) => {
    const ranked = examples.map(example => ({ ...example, s: score(text, example.text) })).sort((a, b) => b.s - a.s);
    const best = ranked[0];
    const competing = ranked.find(item => item.category !== best.category)?.s ?? -1;
    return { ok: best.category === gold, s: best.s, margin: best.s - competing };
  });
  const top1 = rows.filter(row => row.ok).length / rows.length;
  // Próg pewności: największe pokrycie przy precyzji ≥ 90 % (podpowiedź pokazywana tylko powyżej progu).
  let bestThreshold = null;
  for (const t of [...new Set(rows.map(row => row.s))].sort((a, b) => a - b)) {
    const shown = rows.filter(row => row.s >= t);
    const precision = shown.filter(row => row.ok).length / shown.length;
    if (precision >= 0.9) { bestThreshold = { t, coverage: shown.length / rows.length, precision }; break; }
  }
  return { top1, bestThreshold };
}

function storeMetrics(score) {
  const ok = data.sklepy.zapytania.filter(([text, gold]) => {
    const ranked = data.sklepy.lista.map(name => ({ name, s: score(text, name) })).sort((a, b) => b.s - a.s);
    return ranked[0].name === gold;
  }).length;
  return ok / data.sklepy.zapytania.length;
}

function searchMetrics(score) {
  const docs = data.wyszukiwanie.wpisy;
  let apSum = 0;
  let pSum = 0;
  for (const [query, relevant] of data.wyszukiwanie.zapytania) {
    const ranked = docs.map(doc => ({ doc, s: score(query, doc) })).sort((a, b) => b.s - a.s);
    let hits = 0;
    let ap = 0;
    ranked.forEach((item, index) => { if (relevant.includes(item.doc)) { hits += 1; ap += hits / (index + 1); } });
    apSum += ap / relevant.length;
    pSum += ranked.slice(0, relevant.length).filter(item => relevant.includes(item.doc)).length / relevant.length;
  }
  const n = data.wyszukiwanie.zapytania.length;
  return { map: apSum / n, rprec: pSum / n };
}

function duplicateAuc(score) {
  const same = data.duplikaty.pary_te_same.map(([a, b]) => score(a, b));
  const diff = data.duplikaty.pary_rozne.map(([a, b]) => score(a, b));
  let wins = 0;
  for (const s of same) for (const d of diff) wins += s > d ? 1 : s === d ? 0.5 : 0;
  return { auc: wins / (same.length * diff.length), minSame: Math.min(...same), maxDiff: Math.max(...diff) };
}

const report = [];
report.push(['bez modelu (tekst)', {
  kategorie: categoryMetrics(textSimilarity), sklepy: storeMetrics(nameInTextScore),
  wyszukiwanie: searchMetrics(textSimilarity), duplikaty: duplicateAuc(textSimilarity)
}]);
for (const file of process.argv.slice(2)) {
  const vectors = JSON.parse(fs.readFileSync(file, 'utf8'));
  const sim = task => (a, b) => dot(vectors[task][a], vectors[task][b]);
  const name = path.basename(file, '.json');
  for (const task of ['sim', 'cls', 'clu']) {
    report.push([name + ' [' + task + ']', {
      kategorie: categoryMetrics(sim(task)), sklepy: storeMetrics(sim(task)),
      sklepyHybryda: storeMetrics((a, b) => 0.5 * nameInTextScore(a, b) + 0.5 * sim(task)(a, b)),
      wyszukiwanie: searchMetrics((q, d) => dot(vectors.q[q], vectors.doc[d])),
      wyszukiwanieSym: searchMetrics(sim(task)),
      duplikaty: duplicateAuc(sim(task))
    }]);
  }
}
for (const [name, m] of report) {
  const t = m.kategorie.bestThreshold;
  console.log([name,
    'kategorie top-1 ' + pct(m.kategorie.top1) + (t ? ' | próg ' + t.t.toFixed(3) + ' pokrycie ' + pct(t.coverage) + ' przy precyzji ' + pct(t.precision) : ' | brak progu z precyzją ≥90%'),
    'sklepy ' + pct(m.sklepy) + (m.sklepyHybryda !== undefined ? ' (z tekstem ' + pct(m.sklepyHybryda) + ')' : ''),
    'wyszukiwanie MAP ' + pct(m.wyszukiwanie.map) + ' R-prec ' + pct(m.wyszukiwanie.rprec) + (m.wyszukiwanieSym ? ' (symetrycznie MAP ' + pct(m.wyszukiwanieSym.map) + ')' : ''),
    'duplikaty AUC ' + pct(m.duplikaty.auc) + ' (min te same ' + m.duplikaty.minSame.toFixed(3) + ', max różne ' + m.duplikaty.maxDiff.toFixed(3) + ')'
  ].join('\n   '));
}
