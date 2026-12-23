// Rudel heilen und Rundumangriffen ausweichen. Läuft ohne Internet und ohne Grafik.
// python3 -m http.server 3000
// node tools/heal_test.mjs [http://127.0.0.1:3000/]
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
  const r = await page.evaluate(() => {
    const g = __game;
    g.renderer.render = () => {};
    step(1);
    document.getElementById('btn-new').click();
    document.getElementById('btn-start').click();
    const s = JSON.parse(JSON.stringify(g.s));
    Object.assign(s, { level: 11, food: 5, hunger: 100, partner: { name: 'P', palette: 'sand' },
      bosses: s.bosses.map((_, i) => i < 5),
      kids: [1, 2, 3, 4, 5, 6].map((k) => ({ name: 'K' + k, palette: 'red', stage: 'grown', fed: 3 })) });
    g.loadFamily(s);
    const p = g.player, pack = g.pack, out = { cap: g.foodCap(), bushes: g.world.berryBushes.length };
    const pct = () => [p, pack[2], pack[4]].map((m) => Math.round(100 * m.hp / m.maxHp));
    p.hp = p.maxHp * 0.9;
    pack[2].hp = pack[2].maxHp * 0.2;
    pack[4].hp = pack[4].maxHp * 0.4;
    step(2);
    out.marks = pack.map((m) => !!m.hurtMarker?.visible);
    out.prompt = document.getElementById('prompt').textContent;
    g.eat(); out.first = pct();
    g.eat(); out.tooFast = g.s.food; // noch am Kauen
    step(30);
    g.eat(); out.second = pct();
    step(2);
    out.after = pack.map((m) => !!m.hurtMarker?.visible);

    // Anteil des Rudels, den ein Rundumangriff trifft
    const boss = g.bosses.find((b) => b.index === 5), a = boss.arena;
    let run = [0, 0];
    p.control = function () { this.vel.set(run[0], 0, run[1]); };
    const share = (kind, away) => {
      let hits = 0;
      for (let n = 0; n < 6; n++) {
        const an = n * 1.05;
        boss.clearWarning();
        boss.pos.set(a.x, a.h, a.z);
        Object.assign(boss, { air: false, engaged: true, state: 'chase', nextAtk: 99, hp: boss.maxHp, attacks: [kind] });
        run = [0, 0];
        p.invuln = 1e9;
        p.pos.set(a.x + Math.cos(an) * 2.6, a.h, a.z + Math.sin(an) * 2.6);
        g.packTarget = boss;
        for (const m of pack) { m.down = false; m.resting = 0; m.hp = m.maxHp; m.pos.copy(p.pos); }
        step(80);
        boss.nextAtk = 0;
        const hp = pack.map((m) => m.hp);
        let landed = false;
        boss.shockwave = function (...args) { landed = true; delete this.shockwave; this.shockwave(...args); };
        for (let f = 0; f < 120 && !landed; f++) {
          const w = boss.areaAttack();
          run = [0, 0];
          if (away && f > 18 && w) { // 0,3 s Reaktionszeit
            const dx = p.pos.x - w.x, dz = p.pos.z - w.z, d = Math.hypot(dx, dz);
            if (d < w.r * 1.5 + 0.8) run = d < 0.1 ? [p.runSpeed, 0] : [dx / d * p.runSpeed, dz / d * p.runSpeed];
          }
          step(1);
        }
        hits += pack.filter((m, i) => m.hp < hp[i]).length;
      }
      return hits / (6 * pack.length);
    };
    out.hits = ['stomp', 'slam'].map((k) => [share(k, true), share(k, false)]);
    // Der König folgt niemandem aus seinem Steinkreis
    boss.nextAtk = 1e9; boss.state = 'chase'; boss.air = false; boss.clearWarning(); run = [0, 0];
    p.pos.set(a.x, a.h, a.z + 20);
    for (const m of pack) m.resting = 1e9;
    step(900);
    out.leash = Math.hypot(boss.pos.x - a.x, boss.pos.z - a.z);
    return out;
  });
  assert.equal(r.cap, 20);
  assert.ok(r.bushes > 20 && r.bushes < 90, `${r.bushes} Beerensträucher`);
  assert.deepEqual(r.marks, [false, false, true, false, true, false, false]);
  assert.match(r.prompt, /Rudel heilen \(2 verletzt/);
  assert.deepEqual([r.first, r.tooFast, r.second], [[100, 35, 40], 4, [100, 60, 40]]);
  assert.deepEqual(r.after, [false, false, false, false, true, false, false]);
  console.log('✅ Verletzt-Symbol, Heilung erst für den Spieler, dann für das schwächste Tier');
  for (const [away, stay] of r.hits) assert.ok(away <= 0.1 && stay >= 0.9, JSON.stringify(r.hits));
  console.log('✅ Rudel folgt dem Spieler aus dem Rundumangriff und wird sonst getroffen');
  assert.ok(r.leash <= 14, `König ${r.leash} entfernt`);
  assert.deepEqual(errors, []);
  console.log('✅ König bleibt in seinem Steinkreis');
} finally {
  await browser.close();
}
