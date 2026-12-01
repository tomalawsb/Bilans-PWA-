// Optional integration test. Uses an existing Playwright installation via NODE_PATH.
// Set PLAYWRIGHT_BROWSERS_PATH and TEMP to Środowiska before running.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const address = process.env.BILANS_TEST_URL || 'http://127.0.0.1:8766';
const output = process.env.BILANS_TEST_DIR;
if (!output) throw new Error('BILANS_TEST_DIR must point outside the source project.');
fs.mkdirSync(output, { recursive: true });
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BILANS_TEST_CHROME || undefined });
  try {
    const context = await browser.newContext({ viewport: { width: 1365, height: 1000 }, serviceWorkers: 'block' });
    await context.route('**/*', route => new URL(route.request().url()).origin === address ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(address, { waitUntil: 'networkidle' });
    await page.locator('#chooseLocalModeButton').click();
    await page.locator('#quickText').fill('firmowe przewód do instalacji monitoringu u klienta 40 zł gotówką');
    await page.locator('#parseButton').click();
    await page.locator('[data-parse-index="0"]').waitFor();
    // Give the approved example a deliberate category different from parser's next guess.
    await page.locator('[data-parse-open="category"]').click();
    await page.locator('[data-field="category"]').selectOption('Monitoring');
    await page.locator('[data-parse-action="approve"]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-parse-index]').length === 0);
    await page.locator('#quickText').fill('nowy przewód do podłączenia kamer u klienta 50 zł');
    await page.locator('#parseButton').click();
    await page.locator('.e5-suggestion').waitFor({ timeout: 60000 });
    assert.equal(await page.locator('[data-parse-display="paymentMethod"]').innerText(), 'nieokreślona');
    await page.locator('#parsePreview').screenshot({ path: path.join(output, 'e5-desktop.png') });
    await page.locator('[data-parse-action="e5-apply"]').click();
    assert.equal(await page.locator('[data-parse-display="categoryChip"]').innerText(), 'Monitoring');
    assert.equal(await page.locator('[data-parse-display="scopeChip"]').innerText(), 'firmowe');
    assert.equal(await page.locator('[data-parse-display="paymentMethod"]').innerText(), 'nieokreślona');
    await page.locator('[data-payment-choice="blik"]').click();
    assert.equal(await page.locator('[data-parse-display="paymentMethod"]').innerText(), 'blik');
    await page.locator('[data-parse-action="approve"]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-parse-index]').length === 0);
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('[data-tab="history"]').click();
    const saved = await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open('bilans-pwa-etap1');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('entries');
        const get = tx.objectStore('entries').getAll();
        get.onsuccess = () => resolve(get.result);
        tx.oncomplete = () => db.close();
      };
    }));
    assert.equal(saved.length, 2);
    const second = saved.find(entry => entry.amount === 50);
    assert.equal(second.paymentMethod, 'blik');
    assert.equal(second.scope, 'firmowe');
    assert.equal(second.category, 'Monitoring');
    assert.equal(second.e5Suggestion, undefined);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-tab="start"]').click();
    await page.locator('#quickText').fill('Dino 85 zł');
    await page.locator('#parseButton').click();
    await page.locator('.payment-choice').waitFor();
    await page.waitForFunction(() => !document.getElementById('e5QuickStatus').textContent.includes('szukam'));
    await page.locator('[data-parse-index="0"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, 'payment-mobile.png') });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'horizontal overflow on mobile');
    assert.deepEqual(errors, []);
    await context.close();

    // A real service worker must never cache API tokens; the basic parser works offline.
    const offline = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const offlinePage = await offline.newPage();
    await offlinePage.goto(address, { waitUntil: 'networkidle' });
    await offlinePage.locator('#chooseLocalModeButton').click();
    await offlinePage.evaluate(() => navigator.serviceWorker.ready);
    await offlinePage.reload({ waitUntil: 'networkidle' });
    await offlinePage.evaluate(() => fetch('/api/e5/status').then(r => r.json()));
    const cachedApi = await offlinePage.evaluate(async () => {
      const urls = [];
      for (const name of await caches.keys()) for (const req of await (await caches.open(name)).keys()) urls.push(req.url);
      return urls.filter(url => new URL(url).pathname.startsWith('/api/'));
    });
    assert.deepEqual(cachedApi, []);
    await offline.setOffline(true);
    await offlinePage.reload({ waitUntil: 'domcontentloaded' });
    await offlinePage.locator('#quickText').fill('Dino 85 zł');
    await offlinePage.locator('#parseButton').click();
    await offlinePage.locator('[data-parse-display="paymentMethod"]').waitFor();
    assert.equal(await offlinePage.locator('[data-parse-display="paymentMethod"]').innerText(), 'nieokreślona');
    await offline.close();
    console.log('OK: real E5 → apply → BLIK → save → reload; mobile 390px; no page errors; offline PWA; API excluded from cache.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
