// Prüft die Bildratengrenze mit einem nachgestellten 60- und 144-Hz-Monitor.
// node tools/fps_limit_test.mjs http://127.0.0.1:8000/ [Bild.png]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 812, height: 375 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('top_gfx', '1');
    localStorage.setItem('top_muted', '1');
    let queue = [], t = 1000;
    window.requestAnimationFrame = (f) => queue.push(f);
    window.runSecond = (hz) => {
      let n = 0;
      __game.renderer.render = () => { n++; };
      for (let i = 0; i < hz; i++) { t += 1000 / hz; const q = queue; queue = []; for (const f of q) f(t); }
      return n;
    };
  });
  await page.goto(process.argv[2] || 'http://127.0.0.1:8000/');
  await page.waitForSelector('#loading.hidden', { state: 'attached', timeout: 60000 });
  const run = async (hz) => { await page.evaluate((hz) => runSecond(hz), hz); return page.evaluate((hz) => runSecond(hz), hz); };
  const near = (n, want) => assert.ok(Math.abs(n - want) <= 3, `${n} statt ${want}`);
  near(await run(144), 30); // Titelbild
  await page.click('#btn-new');
  await page.click('#btn-start');
  near(await run(60), 60);
  near(await run(144), 60);
  await page.evaluate(() => __game.ui.togglePause());
  near(await run(144), 15); // Pause: das Bild steht
  await page.click('#btn-gfx');
  assert.match(await page.textContent('#btn-fps-limit'), /Max\. 60/);
  if (process.argv[3]) await page.screenshot({ path: process.argv[3] });
  await page.click('#btn-fps-limit');
  assert.match(await page.textContent('#btn-fps-limit'), /Max\. 30/);
  await page.evaluate(() => __game.ui.showScreen(null));
  near(await run(144), 30);
  near(await run(60), 30);
  for (let i = 0; i < 12; i++) await run(60);
  assert.equal(await page.evaluate(() => __perf.scale), 1); // die Grenze ist kein Ruckeln
  await page.evaluate(() => document.getElementById('btn-fps-limit').click());
  assert.match(await page.textContent('#btn-fps-limit'), /Ohne Grenze/);
  near(await run(144), 144);
  assert.deepEqual(errors, []);
  console.log('✅ Bildratengrenze im Titel, im Spiel und in der Pause');
} finally {
  await browser.close();
}
