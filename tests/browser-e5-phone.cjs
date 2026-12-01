// Opcjonalny test integracyjny etapu 162: pełny E5 w przeglądarce, widok telefonu 390 px, podścieżka jak GitHub Pages.
// Uruchomienie (Playwright z NODE_PATH, pliki modelu poza projektem):
//   BILANS_TEST_DIR=<wyniki> BILANS_E5_MODEL_DIR=<folder z onnx/> BILANS_E5_WASM=<ort-wasm-simd-threaded.asyncify.wasm>
//   BILANS_TEST_KEY=<key.pem> BILANS_TEST_CERT=<cert.pem> node tests/browser-e5-phone.cjs
// Pliki z Hugging Face / jsDelivr są w teście podawane z dysku przez lokalne lustro HTTPS pod tymi samymi adresami
// (te same bajty; aplikacja i tak sprawdza SHA-256 każdej części). Wszystkie inne hosty są w teście zablokowane.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = process.env.BILANS_TEST_DIR;
const modelDir = process.env.BILANS_E5_MODEL_DIR;
const wasmFile = process.env.BILANS_E5_WASM;
if (!output || !modelDir || !wasmFile || !process.env.BILANS_TEST_KEY || !process.env.BILANS_TEST_CERT) throw new Error('Ustaw BILANS_TEST_DIR, BILANS_E5_MODEL_DIR, BILANS_E5_WASM oraz BILANS_TEST_KEY/BILANS_TEST_CERT (certyfikat testowy) — wszystko poza projektem.');
if (path.resolve(output).startsWith(root)) throw new Error('BILANS_TEST_DIR musi być poza projektem.');
fs.mkdirSync(output, { recursive: true });
const SUB = '/Bilans-PWA-/';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain' };
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args);

// Statyczny serwer jak GitHub Pages: tylko pliki, brak /api, aplikacja pod podścieżką repozytorium.
function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith(SUB)) { res.writeHead(404); return res.end(); }
    let rel = decodeURIComponent(url.pathname.slice(SUB.length)) || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(root, rel);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const sources = {
  'model.onnx': path.join(modelDir, 'onnx', 'model.onnx'),
  'tokenizer.json': path.join(modelDir, 'onnx', 'tokenizer.json'),
  'tokenizer_config.json': path.join(modelDir, 'onnx', 'tokenizer_config.json'),
  'ort-wasm-simd-threaded.asyncify.wasm': wasmFile
};
const remote = { requests: [], failAfterModelChunks: Infinity, servedModelChunks: 0, ranges: [] };
// Lustro HTTPS pod nazwami huggingface.co i cdn.jsdelivr.net (Chromium: --host-resolver-rules); prawdziwy TLS, CORS i Range.
function startMirror() {
  const https = require('node:https');
  const server = https.createServer({ key: fs.readFileSync(process.env.BILANS_TEST_KEY), cert: fs.readFileSync(process.env.BILANS_TEST_CERT) }, (req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      remote.requests.push({ method: req.method, url: `https://${req.headers.host}${req.url}`, body, range: req.headers.range || '' });
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': '*' };
      if (req.method === 'OPTIONS') { res.writeHead(204, { ...cors, 'Access-Control-Allow-Headers': '*' }); return res.end(); }
      const name = req.url.split('?')[0].split('/').pop();
      const file = sources[name];
      if (!file || req.method !== 'GET') { res.writeHead(404, cors); return res.end(); }
      // Jak prawdziwe HF: duże pliki LFS/Xet przekierowują na CDN *.hf.co (sprawdza też CSP connect-src dla przekierowań).
      if (req.headers.host.startsWith('huggingface.co') && ['model.onnx', 'tokenizer.json'].includes(name)) {
        res.writeHead(302, { ...cors, Location: `https://us.aws.cdn.hf.co/xet-bridge-us/test/${name}?Expires=1&Signature=test` });
        return res.end();
      }
      const size = fs.statSync(file).size;
      const match = /bytes=(\d+)-(\d+)/.exec(req.headers.range || '');
      const start = match ? Number(match[1]) : 0;
      const end = match ? Math.min(Number(match[2]), size - 1) : size - 1;
      if (name === 'model.onnx') {
        if (remote.servedModelChunks >= remote.failAfterModelChunks) { req.socket.destroy(); return; }
        remote.servedModelChunks += 1;
        remote.ranges.push(start);
      }
      res.writeHead(match ? 206 : 200, { ...cors, 'Content-Type': 'application/octet-stream', 'Content-Length': end - start + 1,
        ...(match ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) });
      fs.createReadStream(file, { start, end }).pipe(res);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const errors = [];
(async () => {
  const server = await startServer();
  const mirror = await startMirror();
  const mirrorPort = mirror.address().port;
  const address = `http://bilans.localhost:${server.address().port}${SUB}`;
  // Trwały profil (jak zainstalowana przeglądarka): okno incognito ma za mały limit miejsca na 1,16 GB.
  const profile = path.join(output, 'profil-chromium');
  fs.rmSync(profile, { recursive: true, force: true });
  const context = await chromium.launchPersistentContext(profile, { headless: true, executablePath: process.env.BILANS_TEST_CHROME || undefined,
    args: [`--host-resolver-rules=MAP bilans.localhost 127.0.0.1, MAP huggingface.co 127.0.0.1:${mirrorPort}, MAP cdn.jsdelivr.net 127.0.0.1:${mirrorPort}, MAP us.aws.cdn.hf.co 127.0.0.1:${mirrorPort}, MAP * ~NOTFOUND`,
      '--ignore-certificate-errors'],
    ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
  try {
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    page.on('requestfailed', request => { if (process.env.E5_DEBUG) log('requestfailed', request.url().slice(0, 90), request.failure()?.errorText); });
    page.on('worker', worker => log('worker:', worker.url().replace(address, './')));
    const openSettings = async () => {
      await page.evaluate(() => document.querySelector('[data-tab="settings"]').click());
      await page.locator('#e5BrowserModel').scrollIntoViewIfNeeded();
    };
    const modelStatus = () => page.locator('#e5ModelStatus').innerText();
    const waitStatus = async (pattern, timeout = 120000) => {
      const timer = setInterval(() => modelStatus().then(text => log('…', text.slice(0, 160))).catch(() => {}), 20000);
      try { await page.waitForFunction(source => new RegExp(source).test(document.getElementById('e5ModelStatus').textContent), pattern, { timeout }); }
      finally { clearInterval(timer); }
    };

    await page.goto(address, { waitUntil: 'networkidle' });
    await page.locator('#chooseLocalModeButton').click();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await openSettings();
    if (process.env.E5_DEBUG) {
      log('controller', await page.evaluate(() => !!navigator.serviceWorker.controller));
      log('probe', await page.evaluate(() => fetch('https://huggingface.co/intfloat/multilingual-e5-base/resolve/d128750597153bb5987e10b1c3493a34e5a4502a/onnx/tokenizer_config.json', { headers: { Range: 'bytes=0-9' } }).then(r => r.status).catch(e => String(e))));
      log('probe2', await page.evaluate(() => fetch('https://huggingface.co/intfloat/multilingual-e5-base/resolve/d128750597153bb5987e10b1c3493a34e5a4502a/onnx/tokenizer_config.json', { headers: { Range: 'bytes=0-9' }, credentials: 'omit', mode: 'cors', cache: 'no-store', referrerPolicy: 'no-referrer' }).then(r => r.status).catch(e => String(e))));
      remote.requests.length = 0;
    }
    assert.match(await page.locator('#e5ModelDownload').innerText(), /Pobierz model \(1,16 GB\)/);
    assert.deepEqual(remote.requests, [], 'model must not download before a click');
    await page.screenshot({ path: path.join(output, '01-przed-pobraniem.png'), fullPage: false });
    log('OK: brak pobierania przed kliknięciem; widok 390 px');

    // 1) Przerwanie sieci po 3 częściach modelu → komunikat + wznowienie.
    remote.failAfterModelChunks = 3;
    await page.locator('#e5ModelDownload').click();
    await waitStatus('Pobieranie przerwane', 60000);
    log('Status:', await modelStatus(), 'podano części:', remote.servedModelChunks);
    assert.match(await page.locator('#e5ModelDownload').innerText(), /Wznów pobieranie/);
    log('OK: przerwanie sieci →', (await modelStatus()).slice(0, 120));

    // 2) Anulowanie w trakcie i ponowne uruchomienie aplikacji (zamknięcie).
    remote.failAfterModelChunks = Infinity;
    await page.locator('#e5ModelDownload').click();
    await page.waitForFunction(() => document.getElementById('e5ModelProgress').value > 300e6, null, { timeout: 120000 });
    await page.locator('#e5ModelCancel').click();
    await waitStatus('Pobieranie anulowane');
    const partial = await page.evaluate(() => document.getElementById('e5ModelProgress').value);
    await page.reload({ waitUntil: 'networkidle' });
    await openSettings();
    await waitStatus('Pobrano .* z 1,16 GB');
    log('OK: anulowanie i restart aplikacji →', await modelStatus());

    // 3) Wznowienie bez ponownego pobierania gotowych części.
    const stored = await page.evaluate(async () => (await (await caches.open('bilans-e5-model-d1287505')).keys())
      .map(request => request.url).filter(url => url.includes('/model.onnx/')).map(url => Number(url.split('/').pop()) * 33554432));
    assert(stored.length >= 3, 'chunks from the interrupted download are kept');
    const before = remote.ranges.length;
    await page.locator('#e5ModelDownload').click();
    await waitStatus('Model pobrany i sprawdzony', 600000);
    const resumed = remote.ranges.slice(before);
    assert.equal(resumed.length, 34 - stored.length, 'resume fetches only missing chunks');
    assert(resumed.every(start => !stored.includes(start)), 'already stored chunks are not re-downloaded');
    const caches = await page.evaluate(async () => (await caches.keys()));
    assert(caches.includes('bilans-e5-model-d1287505'), 'separate model cache');
    assert(caches.some(name => name.startsWith('portfel-pro-')), 'app cache present');
    await page.screenshot({ path: path.join(output, '02-model-pobrany.png') });
    log('OK: wznowienie, pobrano części:', resumed.length, 'cache:', caches.join(', '));

    // 4) Wczytanie modelu w Web Workerze.
    let started = Date.now();
    await page.locator('#e5ModelLoad').click();
    await waitStatus('Model działa na tym urządzeniu', 600000);
    log('OK: wczytanie', ((Date.now() - started) / 1000).toFixed(1), 's →', await modelStatus());

    // 5) Podpowiedź w podglądzie, jawne polecenia mają pierwszeństwo, płatność nie jest zgadywana.
    await page.evaluate(() => document.querySelector('[data-tab="start"]').click());
    await page.locator('#quickText').fill('firmowe przewód do instalacji monitoringu u klienta 40 zł gotówką');
    await page.locator('#parseButton').click();
    await page.locator('[data-parse-index="0"]').waitFor();
    await page.locator('[data-parse-open="category"]').click();
    await page.locator('[data-field="category"]').selectOption('Monitoring');
    await page.locator('[data-parse-action="approve"]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-parse-index]').length === 0);
    started = Date.now();
    await page.locator('#quickText').fill('nowy przewód do podłączenia kamer u klienta 50 zł');
    await page.locator('#parseButton').click();
    await page.locator('.e5-suggestion').waitFor({ timeout: 300000 });
    log('OK: podpowiedź po', ((Date.now() - started) / 1000).toFixed(1), 's; status:', await page.locator('#e5QuickStatus').innerText());
    assert.equal(await page.locator('[data-parse-display="paymentMethod"]').innerText(), 'nieokreślona');
    await page.locator('.e5-suggestion').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, '03-podpowiedz-telefon.png') });
    await page.locator('[data-parse-action="e5-apply"]').click();
    assert.equal(await page.locator('[data-parse-display="categoryChip"]').innerText(), 'Monitoring');
    assert.equal(await page.locator('[data-parse-display="scopeChip"]').innerText(), 'firmowe');
    assert.equal(await page.locator('[data-parse-display="paymentMethod"]').innerText(), 'nieokreślona');
    await page.locator('[data-parse-action="approve"]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-parse-index]').length === 0);
    await page.locator('#quickText').fill('prywatnie przewód do kamer 30 zł karta');
    await page.locator('#parseButton').click();
    await page.locator('[data-parse-index="0"]').waitFor();
    await page.waitForFunction(() => /porównano|podgląd zmienił|przerwano/.test(document.getElementById('e5QuickStatus').textContent), null, { timeout: 120000 });
    assert.equal(await page.locator('[data-parse-display="scopeChip"]').innerText(), 'domowe');
    assert.equal(await page.locator('[data-parse-display="paymentMethod"]').innerText(), 'karta');
    if (await page.locator('[data-parse-action="e5-apply"]').count()) {
      await page.locator('[data-parse-action="e5-apply"]').click();
      assert.equal(await page.locator('[data-parse-display="scopeChip"]').innerText(), 'domowe');
      assert.equal(await page.locator('[data-parse-display="paymentMethod"]').innerText(), 'karta');
    }
    // Stara odpowiedź: rozpoznanie i natychmiastowa edycja tekstu/nowe rozpoznanie nie mogą wstawić podpowiedzi do nowego podglądu.
    await page.locator('#quickText').fill('kabel do kamer u klienta 45 zł');
    await page.locator('#parseButton').click();
    await page.locator('#quickText').fill('Dino 85 zł');
    await page.locator('#parseButton').click();
    await page.waitForTimeout(8000);
    assert.equal(await page.locator('.e5-suggestion').count(), 0, 'stale suggestion must not appear for Dino');
    assert.equal(await page.locator('[data-parse-display="paymentMethod"]').innerText(), 'nieokreślona');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'horizontal overflow on mobile');
    log('OK: jawne polecenia, brak zgadywania płatności, ochrona przed starą odpowiedzią');

    // 6) Offline: ponowne uruchomienie aplikacji bez sieci, model i runtime z urządzenia.
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#quickText').waitFor();
    assert.match(await page.locator('#e5QuickStatus').innerText(), /pełny model na tym urządzeniu/);
    started = Date.now();
    await page.locator('#quickText').fill('przewód do kamer monitoringu dla klienta 60 zł');
    await page.locator('#parseButton').click();
    await page.locator('.e5-suggestion').waitFor({ timeout: 600000 });
    log('OK: offline po restarcie, podpowiedź po', ((Date.now() - started) / 1000).toFixed(1), 's:', await page.locator('#e5QuickStatus').innerText());
    await page.screenshot({ path: path.join(output, '04-offline-podpowiedz.png') });
    await context.setOffline(false);

    // 7) Mało RAM i przerwane wczytywanie: konkretne komunikaty, parser działa, brak zamiany modelu.
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 2, configurable: true }));
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#quickText').fill('kabel do kamer 20 zł');
    await page.locator('#parseButton').click();
    await page.waitForFunction(() => /2 GB RAM/.test(document.getElementById('e5QuickStatus').textContent), null, { timeout: 30000 });
    assert.equal(await page.locator('.e5-suggestion').count(), 0);
    assert.equal(await page.locator('[data-parse-display="paymentMethod"]').innerText(), 'nieokreślona');
    log('OK: mało RAM →', (await page.locator('#e5QuickStatus').innerText()).slice(0, 140));
    await page.evaluate(() => localStorage.setItem('bilans-e5-browser-loading-v1', new Date().toISOString()));
    await page.reload({ waitUntil: 'networkidle' });
    assert.match(await page.locator('#e5QuickStatus').innerText(), /przerwane/);
    await openSettings();
    assert.match(await modelStatus(), /poprzednie wczytywanie zostało przerwane/);
    log('OK: wykrycie przerwanego wczytywania (np. iOS zamknął kartę)');

    // 8) Sprawdzenie kompletności i usunięcie samego modelu.
    await page.locator('#e5ModelVerify').click();
    await waitStatus('kompletne i zgodne', 300000);
    const entriesBefore = await page.evaluate(() => new Promise(resolve => {
      const request = indexedDB.open('bilans-pwa-etap1');
      request.onsuccess = () => { const db = request.result; const get = db.transaction('entries').objectStore('entries').count(); get.onsuccess = () => { resolve(get.result); db.close(); }; };
    }));
    await page.locator('#e5ModelDelete').click();
    await waitStatus('Model usunięty');
    const after = await page.evaluate(async () => ({ caches: await caches.keys(), dbs: (await indexedDB.databases?.() || []).map(db => db.name) }));
    assert(!after.caches.includes('bilans-e5-model-d1287505'));
    assert(after.caches.some(name => name.startsWith('portfel-pro-')), 'app cache kept');
    assert(!after.dbs.includes('bilans-e5-vectors-d1287505'));
    const entriesAfter = await page.evaluate(() => new Promise(resolve => {
      const request = indexedDB.open('bilans-pwa-etap1');
      request.onsuccess = () => { const db = request.result; const get = db.transaction('entries').objectStore('entries').count(); get.onsuccess = () => { resolve(get.result); db.close(); }; };
    }));
    assert.equal(entriesAfter, entriesBefore);
    assert.match(await page.locator('#e5ModelDownload').innerText(), /Pobierz model/);
    await page.screenshot({ path: path.join(output, '05-po-usunieciu.png') });
    log('OK: kontrola SHA-256, usunięcie tylko modelu; wpisy:', entriesAfter);

    // 9) Prywatność: do serwerów plików trafiły wyłącznie GET-y przypiętych plików, bez treści i bez opisów.
    const allowed = /^https:\/\/(us\.aws\.cdn\.hf\.co\/xet-bridge-us\/test\/(model\.onnx|tokenizer\.json)\?Expires=1&Signature=test|huggingface\.co\/intfloat\/multilingual-e5-base\/resolve\/d128750597153bb5987e10b1c3493a34e5a4502a\/onnx\/(model\.onnx|tokenizer\.json|tokenizer_config\.json)|cdn\.jsdelivr\.net\/npm\/onnxruntime-web@1\.31\.1\/dist\/ort-wasm-simd-threaded\.asyncify\.wasm)$/;
    assert.deepEqual(remote.requests.filter(item => item.method !== 'GET' || item.body || !allowed.test(item.url)), [], 'no unexpected outgoing requests');
    assert(remote.requests.every(item => /^bytes=\d+-\d+$/.test(item.range)), 'every download uses a Range request');
    assert(remote.requests.some(item => item.url.startsWith('https://us.aws.cdn.hf.co/')), 'redirect to HF CDN was followed');
    assert.deepEqual(errors, []);
    log('OK: do serwerów plików tylko GET przypiętych plików (żądań:', remote.requests.length + '); brak błędów JS. Inne hosty zablokowane w teście (MAP * ~NOTFOUND).');
    console.log('OK: pełny E5 w przeglądarce — telefon 390 px, podścieżka, pobieranie/przerwanie/anulowanie/wznowienie, Web Worker, podpowiedzi, offline, RAM, usunięcie.');
  } finally {
    await context.close();
    fs.rmSync(profile, { recursive: true, force: true });
    server.close();
    mirror.close();
  }
})().catch(error => { console.error(error); console.error('Błędy strony:', errors); process.exitCode = 1; });
