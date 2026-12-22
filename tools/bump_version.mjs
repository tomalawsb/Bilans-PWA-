#!/usr/bin/env node
// P2: jedno źródło numeru wersji – plik version.json.
// Użycie:
//   node tools/bump_version.mjs 3.0      – nowa wersja 3.0 z bieżącą datą i godziną (Europe/Warsaw); dawny zapis 163 też działa
//   node tools/bump_version.mjs --sync   – przepisuje wersję z version.json do plików i odświeża listę modułów w SW
//   node tools/bump_version.mjs --check  – tylko sprawdza spójność (kod wyjścia 1 przy błędzie)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODULES_START = '  // MODULY-START';
const MODULES_END = '  // MODULY-KONIEC';

const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8');

export function warsawStamp(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('pl-PL', {
    timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).map(part => [part.type, part.value]));
  return { day: parts.day, month: parts.month, year: parts.year, time: parts.hour + parts.minute };
}

export function makeRelease(major, date = new Date()) {
  const s = warsawStamp(date);
  return {
    version: `${String(major)} v${s.day}.${s.month}.${s.year}.${s.time}`,
    cache: `${String(major)}-${s.day}${s.month}${s.year}${s.time}`,
    timezone: 'Europe/Warsaw'
  };
}

// Pliki, w których występuje numer wersji (dokumentacja celowo pominięta – opisuje historię).
export function versionedFiles(root = PROJECT_ROOT) {
  const fixed = ['index.html', 'voice/index.html', 'voice/redirect.js', 'manifest.webmanifest', 'manifest-voice.webmanifest', 'service-worker.js'];
  const jsIn = dir => fs.readdirSync(path.join(root, dir)).filter(name => name.endsWith('.js')).sort().map(name => dir + '/' + name);
  return [...fixed, ...jsIn('src'), ...jsIn('src/modules')].filter(file => fs.existsSync(path.join(root, file)));
}

export function moduleFiles(root = PROJECT_ROOT) {
  return fs.readdirSync(path.join(root, 'src/modules')).filter(name => name.endsWith('.js')).sort();
}

function syncServiceWorkerModules(root) {
  const file = path.join(root, 'service-worker.js');
  const text = fs.readFileSync(file, 'utf8');
  const start = text.indexOf(MODULES_START);
  const end = text.indexOf(MODULES_END);
  if (start < 0 || end < start) throw new Error('service-worker.js: brak znaczników MODULY-START / MODULY-KONIEC');
  const lines = moduleFiles(root).map(name => `  './src/modules/${name}' + V,`);
  const next = text.slice(0, start + MODULES_START.length) + '\n' + lines.join('\n') + '\n' + text.slice(end);
  if (next !== text) fs.writeFileSync(file, next);
}

function addVersionToManifestIcons(root, cache) {
  for (const file of ['manifest.webmanifest', 'manifest-voice.webmanifest']) {
    const full = path.join(root, file);
    const text = fs.readFileSync(full, 'utf8');
    const next = text.replace(/"(\.\/icons\/[^"?]+\.png)"/g, `"$1?v=${cache}"`);
    if (next !== text) fs.writeFileSync(full, next);
  }
}

export function applyRelease(root, previous, next) {
  for (const file of versionedFiles(root)) {
    const full = path.join(root, file);
    const text = fs.readFileSync(full, 'utf8');
    const updated = text.split(previous.version).join(next.version).split(previous.cache).join(next.cache);
    if (updated !== text) fs.writeFileSync(full, updated);
  }
  fs.writeFileSync(path.join(root, 'version.json'), JSON.stringify(next, null, 2) + '\n');
  addVersionToManifestIcons(root, next.cache);
  syncServiceWorkerModules(root);
}

// Zwraca listę niespójności (pusta = wszystko w porządku).
export function collectVersionIssues(root = PROJECT_ROOT) {
  const issues = [];
  const release = JSON.parse(read(root, 'version.json'));
  if (!/^\d+(?:\.\d+)? v\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(release.version)) issues.push('version.json: zły format version');
  if (!/^\d+(?:\.\d+)?-\d{10}$/.test(release.cache)) issues.push('version.json: zły format cache');
  const [major, stamp] = release.version.split(' v');
  if (release.cache !== major + '-' + String(stamp || '').replaceAll('.', '')) issues.push('version.json: version i cache nie pasują do siebie');
  if (release.timezone !== 'Europe/Warsaw') issues.push('version.json: strefa musi być Europe/Warsaw');

  for (const file of versionedFiles(root)) {
    const text = read(root, file);
    for (const match of text.matchAll(/[?&]v=(\d[\w.-]*)/g)) {
      if (match[1] !== release.cache) issues.push(`${file}: parametr ?v=${match[1]} zamiast ?v=${release.cache}`);
    }
    for (const match of text.matchAll(/APP_VERSION\s*=\s*'([^']*)'/g)) {
      if (match[1] !== release.version) issues.push(`${file}: APP_VERSION '${match[1]}'`);
    }
    if (/^src\/modules\//.test(file) || file === 'src/app.js') {
      for (const match of text.matchAll(/from\s+'(\.\.?\/[^']+)'/g)) {
        if (!match[1].includes('?v=' + release.cache)) issues.push(`${file}: import bez ?v= (${match[1]})`);
      }
    }
  }

  const html = read(root, 'index.html');
  if (!html.includes(`class="version-badge">${release.version}</span>`)) issues.push('index.html: etykieta wersji');
  for (const match of html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)) {
    if (!match[1].includes('?v=')) issues.push(`index.html: zasób bez ?v= (${match[1]})`);
  }
  if (/<script>(?!\s*<\/script>)/.test(html)) issues.push('index.html: skrypt inline (S1)');

  for (const file of ['manifest.webmanifest', 'manifest-voice.webmanifest']) {
    const manifest = JSON.parse(read(root, file));
    if (manifest.version !== release.version) issues.push(file + ': version');
    if (!String(manifest.start_url || '').includes(release.cache)) issues.push(file + ': start_url');
    for (const icon of [...(manifest.icons || []), ...(manifest.shortcuts || []).flatMap(item => item.icons || [])]) {
      if (!String(icon.src).includes('?v=' + release.cache)) issues.push(`${file}: ikona bez ?v= (${icon.src})`);
    }
  }

  const worker = read(root, 'service-worker.js');
  if (!worker.includes(`const CACHE_VERSION = '${release.cache}';`)) issues.push('service-worker.js: CACHE_VERSION');
  const shellText = worker.slice(worker.indexOf('const APP_SHELL'), worker.indexOf('];', worker.indexOf('const APP_SHELL')));
  for (const match of shellText.matchAll(/'\.\/([^']*)'/g)) {
    if (match[1] && !fs.existsSync(path.join(root, match[1]))) issues.push('service-worker.js: brak pliku ' + match[1]);
  }
  for (const name of moduleFiles(root)) {
    if (!shellText.includes(`'./src/modules/${name}' + V`)) issues.push('service-worker.js: brak modułu ' + name + ' w APP_SHELL');
  }
  return issues;
}

function main(argv) {
  const root = PROJECT_ROOT;
  const arg = argv[0] || '--check';
  if (arg === '--check') {
    const issues = collectVersionIssues(root);
    issues.forEach(issue => console.error('BŁĄD: ' + issue));
    if (!issues.length) console.log('OK: wersja spójna – ' + JSON.parse(read(root, 'version.json')).version);
    return issues.length ? 1 : 0;
  }
  if (arg !== '--sync' && !/^\d+(\.\d+)?$/.test(arg)) {
    console.error('Podaj numer wersji, np. 3.0, albo --sync / --check.');
    return 2;
  }
  const previous = JSON.parse(read(root, 'version.json'));
  const next = arg === '--sync' ? previous : makeRelease(arg);
  applyRelease(root, previous, next);
  console.log(`Ustawiono wersję ${next.version} (?v=${next.cache}).`);
  const issues = collectVersionIssues(root);
  issues.forEach(issue => console.error('BŁĄD: ' + issue));
  return issues.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
