// Flucht, Rückkehr und Heimkehr vor dem Schlafen. Läuft ohne Internet.
// python3 -m http.server 3000
// node tools/flight_test.mjs [http://127.0.0.1:3000/]      SHOTS=ordner speichert Bilder
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const { SHOTS } = process.env;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('top_gfx', '1');
    localStorage.setItem('top_muted', '1');
    window.requestAnimationFrame = () => 1;
  });
  await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
  await page.waitForFunction(() => window.__game?.world?.minimap, null, { timeout: 60000, polling: 200 });
  await page.evaluate(async () => {
    const g = __game;
    document.getElementById('btn-new').click();
    while (g.mode !== 'create') await new Promise((f) => setTimeout(f, 50));
    document.getElementById('btn-start').click();
    const s = structuredClone(g.s);
    Object.assign(s, { level: 11, den: 0, caves: [0], partner: { name: 'P', palette: 'sand' }, bosses: s.bosses.map(() => true),
      kids: [1, 2, 3].map((k) => ({ name: 'K' + k, palette: 'red', stage: 'grown', fed: 3 })) });
    g.loadFamily(s);
    g.player.control = function () { this.vel.set(0, 0, 0); };
    window.step = (n) => { while (n--) g.update(1 / 60); };
    window.seen = (m) => m.root.visible && g.onScreen(m.pos.x, m.pos.y + 0.4, m.pos.z, 0.1);
    window.setup = (x, z, yaw) => {
      const p = g.player;
      p.hp = p.maxHp; p.invuln = 1e9;
      p.pos.set(x, g.world.groundAt(x, z), z);
      g.camYaw = yaw; g.camDist = 12; g.camPitch = 0.45;
      for (const m of g.pack) {
        Object.assign(m, { down: false, resting: 0, returning: false, flight: null, hp: m.maxHp, air: false });
        m.root.visible = true;
        g.teleportNearPlayer(m);
      }
      g.camTarget.copy(p.pos);
      step(5);
    };
  });
  const shot = async (name) => {
    if (!SHOTS) return;
    await page.evaluate(() => __game.renderer.render(__game.scene, __game.camera));
    await page.screenshot({ path: `${SHOTS}/${name}.png` });
  };

  const r = await page.evaluate(async () => {
    const { TRAIL } = await import('/src/mountain.js');
    const g = __game, out = { places: 0, runs: 0, popped: 0, lying: 0, slow: 0, flight: 0, backs: 0, poppedIn: 0, jumps: 0, lost: 0, back: 0 };
    const spots = [[0, 3], ...g.bosses.map((b) => [b.arena.x + 5, b.arena.z]), ...g.world.caves.slice(0, 5).map((c) => [c.denX + c.fwdX * 6, c.denZ + c.fwdZ * 6]),
      TRAIL[300], TRAIL[600]]; // auch mitten auf dem Spiralpfad
    for (const b of g.bosses) b.think = () => {};
    for (const [x, z] of spots) for (const yaw of [0.4, 3.5]) {
      setup(x, z, yaw);
      out.places++;
      for (const m of g.pack) { m.lastHitBy = null; m.takeHit(1e6, { pos: { x: x + 3, z } }); }
      for (let f = 0; f < 540 && g.pack.some((m) => !m.resting); f++) {
        const before = g.pack.map((m) => [m.resting, seen(m)]);
        step(1);
        g.pack.forEach((m, i) => {
          if (!before[i][0] && f > 30 && m.rig.lie > 0.1) out.lying++;
          if (!before[i][0] && m.resting) { out.runs++; out.flight += (f + 1) / 60; if (before[i][1]) out.popped++; if (m.root.visible) out.lost++; }
        });
      }
      out.slow += g.pack.filter((m) => !m.resting).length;
      // Rückkehr, jeweils nur ein Tier
      for (const m of g.pack) {
        g.recoverMember(m, 0.49);
        out.backs++;
        if (seen(m)) out.poppedIn++;
        let f = 0, last = m.pos.clone();
        for (; f < 600 && m.returning; f++) {
          const was = seen(m);
          step(1);
          if (last.distanceTo(m.pos) > 1.5 && (was || seen(m))) out.jumps++;
          last = m.pos.clone();
        }
        if (m.returning || m.dist(g.player) > 6) out.lost++;
        out.back += f / 60;
      }
    }
    out.flight /= out.runs; out.back /= out.backs;
    return out;
  });
  console.log(JSON.stringify(r));
  assert.equal(r.slow, 0);
  assert.equal(r.lying, 0);
  assert.equal(r.lost, 0);
  assert.ok(r.popped <= r.runs * 0.03 && r.flight < 5, 'Flucht endet außerhalb des Bildes');
  assert.ok(r.poppedIn <= r.backs * 0.03 && r.jumps <= r.backs * 0.03 && r.back < 6, 'Rückkehr beginnt außerhalb des Bildes');
  console.log('✅ Erschöpfte rennen aus dem Bild und kommen vom Bildrand zurück');

  // Wer aufgeweckt wird, während er noch flieht, dreht um
  assert.ok(await page.evaluate(() => {
    const g = __game, m = g.pack[0];
    setup(0, 3, 0.4);
    g.packDown(m);
    step(12);
    const at = m.pos.clone();
    g.recoverMember(m);
    return at.distanceTo(m.pos) === 0 && !m.flight && !m.down;
  }));

  if (SHOTS) {
    await page.evaluate(() => { const b = __game.bosses[0]; setup(b.arena.x + 5, b.arena.z, 1.2); for (const m of __game.pack) { m.takeHit(1e6, b); } step(25); });
    await shot('flucht');
    await page.evaluate(() => { const g = __game; for (let i = 0; i < 500; i++) step(1); g.recoverMember(g.pack[0], 0.49); g.recoverMember(g.pack[1], 0.49); while (!seen(g.pack[0])) step(1); step(20); });
    await shot('rueckkehr');
  }

  const sleeping = [];
  for (const cave of [0, 1, 2, 3, 4]) {
    sleeping.push(await page.evaluate((id) => {
      const g = __game, cave = g.world.caves[id];
      g.engagedBoss = null;
      g.doInteract({ type: 'claim', cave });
      setup(cave.denX + cave.fwdX, cave.denZ + cave.fwdZ, cave.rot + 0.3);
      g.packDown(g.pack[0]);
      g.packDown(g.pack[1]);
      for (let i = 0; i < 540 && !(g.pack[0].resting && g.pack[1].resting); i++) step(1);
      g.packDown(g.pack[2]);
      step(20);
      window.day = g.s.day;
      g.sleep();
      return { popped: g.pack.slice(0, 2).filter(seen).length, waiting: !!g.gathering && !g.bedtime && !g.pack.some((m) => m.resting || m.down) };
    }, cave));
    if (cave === 0) { await page.evaluate(() => step(60)); await shot('heimkehr'); }
    Object.assign(sleeping.at(-1), await page.evaluate(() => {
      const g = __game;
      let t = 0;
      for (; t < 600 && g.gathering; t++) step(1);
      const home = Math.max(...g.bedtime.places.map(({ m, x, z }) => Math.hypot(m.pos.x - x, m.pos.z - z)));
      step(150);
      return { t: t / 60, home, asleep: [g.player, ...g.pack].every((m) => m.rig.sleep === 1 && m.root.visible) };
    }));
    if (cave === 0) await shot('nest');
    sleeping.at(-1).awake = await page.evaluate(() => {
      const g = __game;
      for (let i = 0; i < 600 && g.mode === 'sleeping'; i++) step(1);
      return g.mode === 'play' && g.s.day === window.day + 1 && g.pack.every((m) => m.hp === m.maxHp && !m.returning && !m.down && !m.resting && !m.flight);
    });
  }
  console.log(JSON.stringify(sleeping));
  for (const s of sleeping) assert.ok(!s.popped && s.waiting && s.asleep && s.awake && s.t < 6 && s.home < 7, JSON.stringify(s));
  console.log('✅ Vor dem Schlafen laufen alle Fehlenden nach Hause und liegen mit im Nest');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
