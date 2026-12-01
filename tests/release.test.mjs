import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const release = JSON.parse(read('version.json'));
assert.match(release.version, /^\d+ v\d{2}\.\d{2}\.\d{2}\.\d{4}$/);
assert.equal(release.timezone, 'Europe/Warsaw');
for (const file of ['src/app.js', 'service-worker.js']) assert(read(file).includes(`const APP_VERSION = '${release.version}';`), file);
assert(read('index.html').includes(`class="version-badge">${release.version}</span>`));
for (const file of ['manifest.webmanifest','manifest-voice.webmanifest']) {
  const manifest = JSON.parse(read(file));
  assert.equal(manifest.version, release.version, file);
  assert(manifest.start_url.includes(release.cache), file);
}
const worker = read('service-worker.js');
assert(worker.includes(`const CACHE_NAME = 'portfel-pro-${release.cache}';`));
const shell = worker.slice(worker.indexOf('const APP_SHELL'), worker.indexOf("self.addEventListener('install'"));
for (const match of shell.matchAll(/'\.\/([^']*)'/g)) {
  const [file] = match[1].split('?');
  if (file) assert(fs.existsSync(path.join(root, file)), `missing cached asset ${file}`);
}
assert(shell.includes(`./src/e5.js?v=${release.cache}`));
assert(read('index.html').includes(`./src/e5.js?v=${release.cache}`));
for (const file of ['e5-core.js', 'e5-worker.js']) assert(shell.includes(`./src/${file}?v=${release.cache}`), file);
assert(read('index.html').includes(`./src/e5-core.js?v=${release.cache}`));
assert(read('src/e5.js').includes(`./src/e5-worker.js?v=${release.cache}`), 'worker URL version');
assert(read('src/e5-worker.js').includes(`import './e5-core.js?v=${release.cache}';`), 'worker core import version');
const previous = '161-0112261418';
if (release.cache !== previous) for (const file of ['index.html','service-worker.js','voice/index.html','manifest.webmanifest','manifest-voice.webmanifest','src/e5.js','src/e5-worker.js','src/app.js']) {
  assert(!read(file).includes(previous) && !read(file).includes('161 v01.12.26.1418'), `stale 161 version in ${file}`);
}
for (const file of ['index.html','service-worker.js','voice/index.html','manifest.webmanifest','manifest-voice.webmanifest']) {
  assert(!/[?&]v=(160|155)(?:["'&<]|$)/.test(read(file)), `stale version in ${file}`);
}
console.log(`OK: wersja ${release.version}, manifesty i komplet plików PWA`);
