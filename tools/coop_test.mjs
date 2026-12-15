// Test für das gemeinsame Spiel: zwei Browser verbinden sich über einen Raum-Code.
// Aufruf (im Projektordner, Webserver läuft auf Port 8000):
//   python3 -m http.server 8000 &
//   node tools/coop_test.mjs [http://localhost:8000/] [Ordner-für-Bilder]
// Braucht Playwright und Internet (die Browser finden sich über öffentliche Nostr-Relays).
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const URL_ = process.argv[2] || 'http://localhost:8000/';
const SHOTS = process.argv[3] || null;
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;

const browser = await chromium.launch({
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
});

const fail = (msg) => { console.error('❌ ' + msg); process.exitCode = 1; };

async function player(name) {
  // Eigener Kontext = eigener Speicher (wie zwei verschiedene Geräte)
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 680 } });
  await ctx.addInitScript(() => { localStorage.setItem('top_gfx', '1'); localStorage.setItem('top_muted', '1'); });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fail(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') console.log(`[${name}] ${m.text()}`); });
  await page.goto(URL_);
  await page.waitForFunction(() => window.__game && document.getElementById('loading').classList.contains('hidden'), null, { timeout: 60000 });
  // neues Abenteuer anlegen
  await page.click('#btn-new');
  await page.fill('#inp-name', name);
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__game.mode === 'play');
  return page;
}

const a = await player('Rubi');
const b = await player('Luna');

// A öffnet einen Raum über das Pausenmenü
await a.keyboard.press('Escape');
await a.click('#btn-coop-pause');
await a.waitForSelector('#screen-invite:not(.hidden)');
const code = (await a.textContent('#invite-code')).trim();
console.log('Raum-Code:', code);
if (!/^[A-Z2-9]{4}$/.test(code)) fail('Ungültiger Raum-Code: ' + code);
await a.click('#btn-invite-close');

// B geht ins Hauptmenü und tritt über den Code bei
await b.keyboard.press('Escape');
await b.click('#btn-quit');
await b.click('#btn-coop');
await b.fill('#inp-code', code.toLowerCase());
await b.click('#btn-coop-join');

const t0 = Date.now();
try {
  await a.waitForFunction(() => window.__game.coop.foxes().length === 1, null, { timeout: 60000 });
  await b.waitForFunction(() => window.__game.coop.foxes().length === 1, null, { timeout: 30000 });
  console.log(`✅ verbunden nach ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} catch (e) {
  fail('Keine Verbindung zustande gekommen');
}

if (!process.exitCode) {
  // A läuft ein Stück nach vorne. B muss den Fuchs dort sehen.
  await a.keyboard.down('KeyW');
  await a.waitForTimeout(1500);
  await a.keyboard.up('KeyW');
  await a.waitForTimeout(800);
  const real = await a.evaluate(() => { const p = window.__game.player.pos; return [p.x, p.z]; });
  const seen = await b.evaluate(() => { const f = window.__game.coop.foxes()[0]; return [f.pos.x, f.pos.z, f.name]; });
  const d = Math.hypot(real[0] - seen[0], real[1] - seen[1]);
  console.log(`A ist bei (${real.map((v) => v.toFixed(1))}), B sieht ${seen[2]} bei (${seen.slice(0, 2).map((v) => v.toFixed(1))}), Abstand ${d.toFixed(2)}`);
  if (seen[2] !== 'Rubi') fail('Falscher Name: ' + seen[2]);
  if (d > 0.5) fail('Position kommt nicht richtig an');

  // Emote von B
  await b.keyboard.press('Digit2');
  await a.waitForTimeout(600);

  // Tageszeit: B übernimmt die Zeit von A
  const ta = await a.evaluate(() => window.__game.s.time % 1);
  const tb = await b.evaluate(() => window.__game.s.time % 1);
  console.log(`Tageszeit A ${ta.toFixed(4)}, B ${tb.toFixed(4)}`);
  if (Math.abs(ta - tb) > 0.003) fail('Tageszeit nicht abgeglichen');

  const hud = await b.textContent('#coop-hud');
  console.log('HUD bei B:', hud.replace(/\s+/g, ' ').trim());

  if (SHOTS) {
    // B schaut auf A
    await b.evaluate(() => {
      const g = window.__game, f = g.coop.foxes()[0], p = g.player;
      g.camYaw = Math.atan2(p.pos.x - f.pos.x, p.pos.z - f.pos.z);
    });
    await a.keyboard.press('Digit3');
    await b.waitForTimeout(500);
    await b.screenshot({ path: `${SHOTS}/coop-b.png` });
    await a.screenshot({ path: `${SHOTS}/coop-a.png` });
  }

  // B verlässt den Raum, A bekommt das mit
  await b.evaluate(() => window.__game.coop.leave());
  try {
    await a.waitForFunction(() => window.__game.coop.foxes().length === 0, null, { timeout: 20000 });
    console.log('✅ Verlassen wird erkannt');
  } catch (e) {
    fail('Verlassen nicht erkannt');
  }
}

await browser.close();
if (!process.exitCode) console.log('✅ Alles in Ordnung');
