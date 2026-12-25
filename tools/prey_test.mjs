// Flucht, Sprünge und Landungen mit der echten Karte und Physik.
// node tools/prey_test.mjs [http://127.0.0.1:3000/] [Grafikstufe]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((gfx) => {
    localStorage.setItem('top_gfx', gfx);
    localStorage.setItem('top_muted', '1');
    window.requestAnimationFrame = () => 1;
  }, process.argv[3] || '1');
  await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
  await page.waitForFunction(() => window.__game?.world?.minimap, null, { timeout: 90000, polling: 200 });

  const r = await page.evaluate(async () => {
    const { Creature } = await import('/src/entities.js');
    const { WILD } = await import('/src/data.js');
    const { borders, edgeDist } = await import('/src/world.js');
    const { GARDEN } = await import('/src/farlands.js');
    const { TRAIL } = await import('/src/mountain.js');
    const { surfaceOf } = await import('/src/props.js');
    const { makeDecorGeometry, DECOR_INFO } = await import('/src/decor.js');
    const g = __game, w = g.world;
    g.newGame({ species: 'fox', palette: 'red', name: 'Fährte' });
    g.s.bosses.fill(true);
    Math.random = () => 0.5;
    const p = g.player;
    const out = { birds: {}, sea: {}, fighters: {}, jumps: {} };
    function chase(key, x, z, heading = 0) {
      const def = WILD[key];
      const m = new Creature(g, { kind: 'wild', key, def, colors: def.c, x, z, heading, dmg: def.dmg });
      p.pos.set(x - 2 * Math.sin(heading), m.pos.y, z - 2 * Math.cos(heading));
      g.threats = [p];
      return m;
    }
    function step(m, i) {
      m.think(1 / 30, i / 30);
      m.physics(1 / 30);
      m.updateVisual(1 / 30, i / 30);
    }
    for (const [key, def] of Object.entries(WILD)) {
      if (def.model === 'bird' && def.behavior === 'prey') {
        const m = chase(key, 0, 0);
        let start, high = false;
        for (let i = 0; i < 150; i++) {
          step(m, i);
          if (m.air) {
            start ||= m.pos.clone();
            high ||= m.pos.y > start.y + 2 && m.aboveReach(p);
          } else if (start) {
            out.birds[key] = [start.z > 1, high, start.distanceTo(m.pos) > 9, m.dist(p) >= 10, Math.abs(m.pos.y - w.groundAt(m.pos.x, m.pos.z)) < 0.01];
            break;
          }
        }
        out.birds[key] ||= [];
      }
      if (def.behavior === 'grumpy' || def.behavior === 'brave') {
        const m = chase(key, 0, 0);
        m.takeHit(m.maxHp / 2 - 1, p);
        const fight = m.state === 'fight';
        m.windup = 0.2;
        m.takeHit(1, p);
        const flee = m.state === 'flee' && !m.target && !m.windup;
        for (let i = 0; i < 15; i++) step(m, i);
        const away = m.dist(p) > 3 && m.state === 'flee';
        m.takeHit(1, p);
        out.fighters[key] = [fight, flee, away, m.state === 'flee'];
      }
    }
    // Die erste Position dieser Folge lag zu nah an der Randwand für den Anlauf der Mandarinente.
    let seed = 60599;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const spot = w.randomPointInBiome(GARDEN, rnd, { water: true });
    out.edge = edgeDist(spot.x, spot.z);
    let z = 175;
    while (z < 215 && borders(0, z).deep > 4) z += 0.25;
    for (const key of ['shorecrab', 'hermitcrab', 'seabream', 'redmullet']) {
      const m = chase(key, 0, z);
      const depth = () => borders(m.pos.x, m.pos.z).deep;
      let wet = true;
      for (let i = 0; i < 45; i++) {
        step(m, i);
        wet &&= w.isSwimmable(m.pos.x, m.pos.z);
      }
      const escaped = depth() < 0 && !p.canEnter(m.pos.x, m.pos.z);
      g.threats = [];
      for (let i = 45; i < 390; i++) step(m, i);
      out.sea[key] = [wet, escaped, depth() >= 2.5];
    }
    const goat = chase('chamois', ...TRAIL[570], -Math.PI / 2);
    const y = goat.pos.y;
    out.climb = 0;
    for (let i = 0; i < 90; i++) {
      step(goat, i);
      if (!goat.air) out.climb = Math.max(out.climb, goat.pos.y - y);
    }

    // Ein echter Baumstamm quer über die freie Startwiese.
    const { long, r } = DECOR_INFO.log;
    const prop = w.props.add(surfaceOf(makeDecorGeometry('log')), 0, w.groundAt(0, 0), 0);
    for (const k of [1, -1, 0]) w._addCollider(long * k, 0, r, prop);
    for (const key of ['rabbit', 'snowhare', 'templerabbit', 'frog', 'pondfrog', 'chamois']) {
      const m = chase(key, 0, -4);
      let over = false;
      for (let i = 0; i < 60; i++) {
        step(m, i);
        if (Math.abs(m.pos.z) < 0.3 && m.air && m.pos.y > prop.y + 0.6) over = true;
        if (over && !m.air) break;
      }
      out.jumps[key] = [over, m.pos.z > 0.8, !m.air];
      // Auch beim Umherstreifen reicht der Anlauf für den Sprung.
      const walker = chase(key, 0, -4);
      g.threats = [];
      Object.assign(walker, { state: 'wander', stateT: 7, tx: 0, tz: 4 });
      for (let i = 0; i < 180 && walker.pos.z < 2; i++) step(walker, i);
      out.jumps[key].push(walker.pos.z >= 2);
    }
    return out;
  });

  assert.deepEqual(errors, []);
  for (const group of [r.birds, r.fighters, r.sea, r.jumps]) {
    assert.ok(Object.keys(group).length);
    for (const [key, checks] of Object.entries(group)) assert.ok(checks.length && checks.every(Boolean), key + ' ' + JSON.stringify(checks));
  }
  assert.ok(r.edge >= 2.5, 'Startpunkt innerhalb der begehbaren Fläche');
  assert.ok(r.climb >= 5.5, 'Gämse erreicht das Gipfelplateau');
  console.log('✅ Anlauf, Flug und Landung, Tiefwasser und Rückweg, Flucht bei halben Lebenspunkten, Baumstamm und Felsstufen');
} finally {
  await browser.close();
}
