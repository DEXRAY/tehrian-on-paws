// Respawn und Kampfverhalten mit kontrollierter Uhr.
// python3 -m http.server 3000
// node tools/boss_respawn_test.mjs [http://127.0.0.1:3000/]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('top_gfx', '1');
    localStorage.setItem('top_muted', '1');
    // Bilder von Hand weiterschalten
    let queue = [], t = 0;
    window.requestAnimationFrame = (f) => { queue.push(f); return queue.length; };
    window.step = (n) => { while (n--) { t += 1000 / 60; const now = queue; queue = []; for (const f of now) f(t); } };
  });
  await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
  await page.waitForFunction(() => window.__game?.world?.minimap, null, { timeout: 60000, polling: 200 });
  const r = await page.evaluate(async () => {
    const g = __game;
    g.renderer.render = () => {};
    step(1);
    // Der Startbildschirm öffnet sich erst nach der Prüfung auf Updates
    document.getElementById('btn-new').click();
    while (g.mode !== 'create') await new Promise((f) => setTimeout(f, 50));
    document.getElementById('btn-start').click();
    const now = Date.now();
    let elapsed = 0;
    Date.now = () => now + elapsed;
    const boss = () => g.bosses.find(b => b.index === 0);
    g.player.pos.copy(boss().pos);
    g.updateBosses(0.01);
    const first = boss().engaged;
    boss().takeHit(1e6, g.player);
    g.updateBosses(4);
    elapsed = 59999;
    g.loadFamily(structuredClone(g.s));
    g.updateBosses(0.01);
    const absent = !boss();
    elapsed++;
    g.updateBosses(0.01);
    g.player.pos.copy(boss().pos);
    g.updateBosses(0.01);
    const calm = !boss().engaged && boss().hp === boss().maxHp;
    boss().takeHit(1, g.player);
    const fights = boss().engaged;
    g.player.pos.set(0, 0, 3);
    g.updateBosses(0.01);
    g.player.pos.copy(boss().pos);
    g.updateBosses(0.01);
    const calmAgain = !boss().engaged;
    boss().takeHit(1e6, g.player);
    g.updateBosses(4);
    elapsed += 60000;
    g.updateBosses(0.01);
    return { first, absent, calm, fights, calmAgain, repeat: !boss().engaged && g.isBiomeOpen(1) };
  });
  assert.deepEqual(r, { first: true, absent: true, calm: true, fights: true, calmAgain: true, repeat: true });
  assert.deepEqual(errors, []);
  console.log('✅ Respawn nach 60 Sekunden, Gegenangriff und erneuter Sieg');
} finally {
  await browser.close();
}
