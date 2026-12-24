// Testname CHEATER: zehnfacher Schaden für das ganze Rudel. Läuft ohne Internet.
// node tools/cheater_test.mjs [http://127.0.0.1:3000/]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('top_gfx', '1');
    localStorage.setItem('top_muted', '1');
    window.requestAnimationFrame = () => 1;
  });
  await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
  await page.waitForFunction(() => window.__game?.world?.minimap, null, { timeout: 60000, polling: 200 });
  const r = await page.evaluate(() => {
    const g = __game, out = {};
    Math.random = () => 0.5; // Bisse ohne Streuung
    const start = (name) => {
      g.newGame({ species: 'fox', palette: 'red', name });
      g.s.partner = { name: 'Pia', palette: 'red' };
      g.addPartnerCreature();
      const kid = { name: 'Kim', palette: 'red', stage: 'kid', fed: 3 };
      g.s.kids.push(kid);
      g.addKidCreature(kid);
    };
    const values = () => [g.player, ...g.pack].map((m) => m.dmg);
    const health = () => [g.player, ...g.pack].map((m) => m.maxHp);
    start('Rubi');
    out.normal = values(); out.hp = health();
    start('cheater');
    out.lower = values();
    start('CHEATER');
    out.cheat = values(); out.cheatHp = health();
    // Echter Biss gegen den ersten König
    const b = g.bosses.find((x) => x.index === 0);
    g.player.pos.copy(b.pos);
    const before = b.hp;
    g.playerBite();
    out.bite = before - b.hp;
    // Gäste: Der Gastgeber rechnet mit dem gemeldeten Namen
    const c = g.coop, hits = [];
    const t = { kind: 'remote', pos: b.pos, radius: 0.4, down: false };
    c.active = c.isHost = true;
    c.present = () => true;
    b.engaged = true; b.state = 'chase';
    const real = b.takeHit;
    b.takeHit = (n) => hits.push(n);
    for (const name of ['Rubi', 'CHEATER']) for (const slot of [-1, 0, 1]) {
      t.down = false; t.nextBite = 0;
      c.peers.set('x', { info: { name, species: 'fox', level: 1, avatar: 1 }, team: new Map([[-1, { ...t }], [slot, { ...t }]]) });
      c.bossSync.receiveHit({ index: 0, slot, avatar: 1 }, 'x');
    }
    c.peers.clear(); c.active = c.isHost = false; b.takeHit = real;
    out.guest = hits;
    // Umbenennen wirkt sofort
    g.save();
    out.renamed = [g.renameFamily(g.s.id, ['Rubi', 'Pia', 'Kim']), values()];
    out.back = [g.renameFamily(g.s.id, ['CHEATER', 'Pia', 'Kim']), values()];
    return out;
  });
  const near = (a, b) => a.length === b.length && a.every((n, i) => Math.abs(n - b[i]) <= 0.6);
  const ten = r.normal.map((n) => n * 10);
  assert.equal(r.normal.length, 3);
  assert.deepEqual(r.lower, r.normal);
  assert.ok(near(r.cheat, ten), JSON.stringify(r));
  assert.deepEqual(r.cheatHp, r.hp);
  assert.equal(r.bite, ten[0]);
  assert.equal(r.guest.length, 6);
  assert.ok(near(r.guest.slice(3), r.guest.slice(0, 3).map((n) => n * 10)), JSON.stringify(r.guest));
  assert.deepEqual(r.renamed, [true, r.normal]);
  assert.deepEqual(r.back, [true, r.cheat]);
  assert.deepEqual(errors, []);
  console.log('✅ CHEATER: zehnfacher Schaden für Spieler, Partner, Junge und Gäste', JSON.stringify(r));
} finally {
  await browser.close();
}
