// Zwei Veröffentlichungen rund um die Zeitumstellung in Deutschland nachstellen.
// CHROMIUM=/usr/bin/chromium node tools/version_test.mjs http://127.0.0.1:8000/
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--enable-unsafe-swiftshader'],
});

try {
  const page = await browser.newPage({ viewport: { width: 812, height: 375 }, timezoneId: 'Europe/Berlin' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('top_gfx', '1');
    localStorage.setItem('top_muted', '1');
  });
  let published = '20260329-005959';
  let requests = 0;
  await page.route('**/src/version.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `export const BUILD = '${published}'; export const FILES = {};`,
  }));
  await page.route('**/version.json*', route => {
    requests++;
    if (!published) return; // Der Server antwortet erst einmal nicht.
    return route.fulfill({ json: { version: published, files: {} } });
  });
  const status = text => page.waitForFunction(
    expected => document.querySelector('#version-status').textContent === expected, text);
  const ready = async () => {
    await page.waitForSelector('#loading.hidden', { state: 'attached', timeout: 60000 });
    await page.evaluate(() => { __game.renderer.render = () => {}; });
  };
  await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
  await ready();
  await status('✓ Aktuell');
  assert.equal(await page.textContent('#version-time'), '29.03.2026, 01:59:59');
  await page.context().setOffline(true);
  await status('Offline');
  assert.equal(await page.textContent('#version-time'), '29.03.2026, 01:59:59');

  const before = requests;
  published = null;
  await page.context().setOffline(false);
  await status('Wird geprüft …');
  await page.click('#btn-new');
  await page.waitForSelector('#screen-create:not(.hidden)');
  assert.equal(requests, before + 1);
  assert.equal(await page.textContent('#version-status'), 'Prüfung nicht möglich');
  console.log('✅ Ortszeit, Offline-Anzeige und Spielstart bei Zeitüberschreitung');

  published = '20260329-010001';
  await page.click('#btn-create-back');
  await status('Update verfügbar');
  assert.equal(await page.textContent('#version-time'), '29.03.2026, 01:59:59');
  await Promise.all([page.waitForEvent('load'), page.click('#btn-new')]);
  await ready();
  await page.click('#btn-create-back');
  await status('✓ Aktuell');
  assert.equal(await page.textContent('#version-time'), '29.03.2026, 03:00:01');
  assert.deepEqual(errors, []);
  console.log('✅ Neuer Zeitstempel erst nach dem Update, inklusive Sommerzeit');
} finally {
  await browser.close();
}
