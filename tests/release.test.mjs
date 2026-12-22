// P2: jedno źródło wersji (version.json) i spójność wszystkich ?v= oraz APP_VERSION.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, release } from './helpers/env.mjs';

const bump = await import(pathToFileURL(path.join(root, 'tools/bump_version.mjs')).href);

test('wersja w projekcie jest spójna', () => {
  assert.deepEqual(bump.collectVersionIssues(root), []);
  assert.match(release.version, /^\d+(?:\.\d+)? v\d{2}\.\d{2}\.\d{2}\.\d{4}$/);
  assert.equal(release.timezone, 'Europe/Warsaw');
});

test('znacznik czasu liczony w strefie Europe/Warsaw (także latem)', () => {
  assert.deepEqual(bump.makeRelease(163, new Date('2026-12-16T13:05:00Z')), { version: '163 v16.12.26.1405', cache: '163-1612261405', timezone: 'Europe/Warsaw' });
  assert.equal(bump.makeRelease(170, new Date('2027-07-01T22:30:00Z')).version, '170 v02.07.27.0030');
  // 3.0: główny numer wersji z kropką (wersja i znacznik pamięci podręcznej).
  assert.deepEqual(bump.makeRelease('3.0', new Date('2026-12-17T14:30:00Z')), { version: '3.0 v17.12.26.1530', cache: '3.0-1712261530', timezone: 'Europe/Warsaw' });
});

test('podbicie wersji zmienia wszystkie miejsca i odświeża listę modułów w service workerze', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bilans-wersja-'));
  try {
    for (const item of ['index.html', 'voice', 'manifest.webmanifest', 'manifest-voice.webmanifest', 'service-worker.js', 'src', 'icons', 'version.json']) {
      fs.cpSync(path.join(root, item), path.join(tmp, item), { recursive: true });
    }
    fs.writeFileSync(path.join(tmp, 'src/modules/nowy-modul.js'), 'export const x = 1;\n');
    const next = { version: '9.9 v01.01.30.0101', cache: '9.9-0101300101', timezone: 'Europe/Warsaw' };
    bump.applyRelease(tmp, release, next);
    assert.deepEqual(bump.collectVersionIssues(tmp), []);
    const worker = fs.readFileSync(path.join(tmp, 'service-worker.js'), 'utf8');
    assert.match(worker, /'\.\/src\/modules\/nowy-modul\.js' \+ V/);
    for (const file of bump.versionedFiles(tmp)) {
      const text = fs.readFileSync(path.join(tmp, file), 'utf8');
      assert.ok(!text.includes(release.cache) && !text.includes(release.version), 'stara wersja w ' + file);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('S1/P4/P5: bez skryptów inline, statyczny manifest, stały adres service workera', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(html, /document\.write/);
  assert.match(html, /<link id="appManifest" rel="manifest" href="\.\/manifest\.webmanifest\?v=/);
  const pwa = fs.readFileSync(path.join(root, 'src/modules/pwa.js'), 'utf8');
  assert.match(pwa, /register\('\.\/service-worker\.js', \{ scope: '\.\/', updateViaCache: 'none' \}\)/);
});

test('P1/S9: service worker – nawigacja z sieci z limitem czasu, bez skipWaiting przy instalacji', () => {
  const worker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
  assert.match(worker, /NAVIGATION_TIMEOUT_MS/);
  assert.match(worker, /event\.data\.type === 'SKIP_WAITING'\) self\.skipWaiting\(\)/);
  const install = worker.slice(worker.indexOf("addEventListener('install'"), worker.indexOf("addEventListener('message'"));
  assert.doesNotMatch(install, /self\.skipWaiting/);
  assert.doesNotMatch(worker, /ignoreSearch/);
  assert.match(worker, /cache\.put\(key, response\.clone\(\)\)/);
});
