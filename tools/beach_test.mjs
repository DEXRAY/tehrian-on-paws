// Muschelstrand: Zugang, flaches und tiefes Wasser, Beute, Rotschere und die Fellfarbe Weinrot. Läuft ohne Internet.
// python3 -m http.server 3000
// node tools/beach_test.mjs [http://127.0.0.1:3000/]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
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

  const r = await page.evaluate(async () => {
    const { biomeAt, borders, bayPoint, WATER_Y } = await import('/src/world.js');
    const { PATHS, BEACH, JUNGLE } = await import('/src/farlands.js');
    const { BIOMES, BOSSES, WILD, PALETTES } = await import('/src/data.js');
    const { EAST, WEST, SEA_FLOOR } = await import('/src/coast.js');
    const g = __game, w = g.world, out = {};
    g.newGame({ species: 'fox', palette: 'red', name: 'Strandfuchs' });
    const p = g.player, boss = g.bosses.find((b) => b.index === BEACH);
    const put = (x, z) => { p.pos.set(x, w.groundAt(x, z), z); p.vel.set(0, 0, 0); p.knock.set(0, 0, 0); };

    // Der Strand öffnet sich erst mit dem Sieg über Schattenpranke
    out.locked = g.isBiomeOpen(BEACH);
    g.s.bosses[JUNGLE] = true;
    out.open = g.isBiomeOpen(BEACH);

    // Der Pfad führt ohne Hindernis vom Dschungel bis zur Arena
    put(...PATHS.at(-7).pts[0]);
    out.start = biomeAt(p.pos.x, p.pos.z);
    for (const [x, z] of PATHS.at(-7).pts) {
      for (let i = 0; i < 90 && Math.hypot(x - p.pos.x, z - p.pos.z) > 0.7; i++) {
        p.steer(x - p.pos.x, z - p.pos.z, 6, 1 / 30, 30);
        p.physics(1 / 30);
      }
    }
    out.walked = [biomeAt(p.pos.x, p.pos.z), Math.hypot(p.pos.x - boss.arena.x, p.pos.z - boss.arena.z)];

    // Von überall geradeaus ins Meer: das flache Wasser ist begehbar, vor dem tiefen ist Schluss
    out.sea = [];
    for (let k = 1; k < 24; k++) {
      const a = WEST + 0.12 + (k / 24) * (EAST - WEST - 0.24);
      let [x, z] = bayPoint(a, 0), r0 = 172;
      while (r0 > 155 && w.heightAt(...bayPoint(a, r0)) < WATER_Y) r0--;
      [x, z] = bayPoint(a, r0);
      put(x, z);
      const l = Math.hypot(x, z);
      let wet = 0;
      for (let i = 0; i < 1500; i++) {
        p.steer(x / l + Math.sin(i * 0.05) * 0.7, z / l, 9, 1 / 30, 30);
        p.physics(1 / 30);
        if (p.inWater) wet++;
      }
      const e = borders(p.pos.x, p.pos.z);
      out.sea.push([wet, e.deep, e.rock, p.pos.y]);
    }
    // Hinter der Grenze ist es wirklich tief
    out.depth = [];
    for (let k = 1; k < 24; k++) {
      const a = WEST + 0.12 + (k / 24) * (EAST - WEST - 0.24);
      out.depth.push(w.groundAt(...bayPoint(a, 218)));
    }
    out.floor = SEA_FLOOR;

    // Alles Erreichbare von der Arena aus: nur Strand und die Nachbargebiete, nirgends hinter dem Rand
    g.s.bosses = g.s.bosses.map(() => true);
    const seen = new Set(), todo = [[Math.round(boss.arena.x), Math.round(boss.arena.z)]], areas = new Set();
    let worst = Infinity, shallow = 0;
    p.air = false;
    while (todo.length) {
      const [x, z] = todo.pop(), key = x + ',' + z;
      if (seen.has(key)) continue;
      seen.add(key);
      const b = biomeAt(x, z);
      areas.add(b);
      const e = borders(x, z);
      worst = Math.min(worst, e.rock, e.deep);
      if (b === BEACH && w.heightAt(x, z) < WATER_Y) shallow++;
      if (b !== BEACH) continue;
      p.pos.set(x, w.groundAt(x, z), z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (p.canEnter(x + dx, z + dz)) todo.push([x + dx, z + dz]);
    }
    out.reach = { areas: [...areas].sort(), worst, shallow, cells: seen.size };
    // Höhlen und Glückspilze am Strand sind erreichbar
    const near = (x, z) => [-2, -1, 0, 1, 2].some((i) => [-2, -1, 0, 1, 2].some((j) => seen.has(Math.round(x + i) + ',' + Math.round(z + j))));
    out.caves = w.caves.filter((c) => c.biome === BEACH).map((c) => near(c.denX, c.denZ));
    out.shrooms = w.shrooms.filter((s) => s.biome === BEACH).map((s) => near(s.x, s.z));
    out.ids = [w.caves.every((c, i) => c.id === i), w.shrooms.every((s, i) => s.id === i), w.caves.length, w.shrooms.length];

    // Beute: alle Arten kommen vor, Fische bleiben auch auf der Flucht im Wasser, niemand verlässt den Strand
    const wild = () => g.wild.filter((c) => c.home === BEACH);
    for (let i = 0; i < 300 && new Set(wild().map((c) => c.key)).size < BIOMES[BEACH].spawns.length; i++) g.spawnWild(BEACH);
    out.kinds = [...new Set(wild().map((c) => c.key))].sort();
    out.models = [...new Set(BIOMES[BEACH].spawns.map(([k]) => WILD[k].model))].sort();
    p.invuln = 1e9;
    out.fish = { n: 0, dry: 0, moved: 0, fled: 0 };
    const fish = wild().filter((c) => c.def.aquatic);
    out.fish.n = fish.length;
    for (const f of fish.slice(0, 8)) {
      const x0 = f.pos.x, z0 = f.pos.z;
      put(x0 + 2, z0);
      g.threats = [p];
      for (let i = 0; i < 240; i++) {
        if (i % 60 === 0) p.pos.set(f.pos.x + Math.sin(i) * 3, f.pos.y, f.pos.z + Math.cos(i) * 3);
        f.think(1 / 30, i / 30);
        f.physics(1 / 30);
        if (f.state === 'flee') out.fish.fled++;
        if (!w.isSwimmable(f.pos.x, f.pos.z)) out.fish.dry++;
      }
      if (Math.hypot(f.pos.x - x0, f.pos.z - z0) > 2) out.fish.moved++;
    }
    out.strays = wild().filter((c) => biomeAt(c.pos.x, c.pos.z) !== BEACH).length;

    // Rotschere: riesige rote Krabbe mit zwei Scheren
    out.boss = { title: BOSSES[BEACH].title, model: boss.def.model, claws: boss.rig.claws.length, legs: boss.rig.legs.length, passive: boss.passive };
    // Scheren gehen beim Ausholen auf und beim Zuschnappen zu
    const open = () => boss.rig.claws.map((c) => c.userData.open);
    boss.castShow = null;
    boss.engaged = true;
    put(boss.arena.x, boss.arena.z + 5);
    boss.target = p;
    boss.players = [p];
    boss.cast('pincers');
    for (let i = 0; i < 28; i++) { boss.castShow.t = i / 28; boss.updateVisual(1 / 30, i / 30); }
    out.wide = Math.min(...open());
    boss.state = 'chase';
    boss.startAttack();
    for (let i = 0; i < 4; i++) boss.updateVisual(1 / 30, 1 + i / 30);
    out.shut = Math.max(...open());
    boss.clearWarning();

    // Sieg schaltet Weinrot für alle drei Tiere frei
    g.s.bosses[BEACH] = false;
    const wine = () => Object.keys(PALETTES).map((k) => g.isPaletteUnlocked(k, 'wine'));
    out.before = wine();
    boss.hp = 1;
    boss.takeHit(5, p);
    out.after = wine();
    out.names = Object.values(PALETTES).map((l) => l.find((o) => o.id === 'wine').name);
    out.done = [g.s.bosses[BEACH], g.s.done.includes('boss7'), BOSSES.length, BIOMES.length];
    g.update(1 / 60);
    // Beute im Wasser rollt nicht ins Tiefe
    const spot = out.sea.length && (() => { const [x, z] = bayPoint(-1.3, 190); return { x, z }; })();
    const l = Math.hypot(spot.x, spot.z);
    const f = g.addFood({ id: 'test', x: spot.x, z: spot.z, vx: spot.x / l * 30, vz: spot.z / l * 30, t: 0 });
    put(0, 40);
    for (let i = 0; i < 90; i++) g.updateFoods(1 / 30);
    out.food = borders(f.x, f.z).deep;

    // Spielstände von früher kennen nur sieben Könige
    const old = structuredClone(g.s);
    old.bosses = [true, true, true, true, true, true, true];
    g.loadFamily(old);
    out.migrated = [g.s.bosses.length, g.s.bosses[BEACH], g.isBiomeOpen(BEACH)];
    // Farbe im Menü wählbar und beim neuen Abenteuer am Tier
    g.newGame({ species: 'wolf', palette: 'wine', name: 'Merlot' });
    out.color = g.player.colors.main;
    return out;
  });

  assert.deepEqual([r.locked, r.open], [false, true]);
  assert.equal(r.start, 6);
  assert.equal(r.walked[0], 7);
  assert.ok(r.walked[1] < 18, `Pfad endet ${r.walked[1]} vor der Arena`);
  for (const [wet, deep, rock, y] of r.sea) {
    assert.ok(wet > 100, `kaum im Wasser: ${wet}`);
    assert.ok(deep >= 2.5 && rock >= 2.5, `zu weit draußen: ${deep} / ${rock}`);
    assert.ok(y >= -0.55, `zu tief: ${y}`);
  }
  assert.ok(r.depth.every((h) => h < r.floor + 1.2), JSON.stringify(r.depth));
  assert.deepEqual(r.reach.areas, [1, 2, 6, 7, 8]); // Wald nur an der Ecke, an der alle vier Gebiete zusammentreffen
  assert.ok(r.reach.worst >= 2.5 && r.reach.shallow > 1500, JSON.stringify(r.reach));
  assert.deepEqual(r.caves, [true, true]);
  assert.deepEqual(r.shrooms, [true, true, true]);
  assert.deepEqual(r.ids, [true, true, 18, 30]);
  assert.deepEqual(r.kinds, ['hermitcrab', 'pelican', 'redmullet', 'seabream', 'seagull', 'shorecrab']);
  assert.deepEqual(r.models, ['bird', 'crab', 'fish']);
  assert.ok(r.fish.n > 3 && r.fish.dry === 0 && r.fish.fled > 200 && r.fish.moved >= Math.min(8, r.fish.n) / 2, JSON.stringify(r.fish));
  assert.equal(r.strays, 0);
  assert.deepEqual(r.boss, { title: 'Rotschere', model: 'crab', claws: 2, legs: 6, passive: false });
  assert.ok(r.wide > 0.6 && r.shut < 0.3, `Scheren: ${r.wide} / ${r.shut}`);
  assert.deepEqual([r.before, r.after], [[false, false, false], [true, true, true]]);
  assert.deepEqual(r.names, ['Weinrotfuchs', 'Weinrotluchs', 'Weinrotwolf']);
  assert.deepEqual(r.done, [true, true, 9, 10]);
  assert.ok(r.food > 2.5, `Futter liegt im Tiefen: ${r.food}`);
  assert.deepEqual(r.migrated, [9, false, true]);
  assert.equal(r.color, 0x7e1a30);
  assert.deepEqual(errors, []);
  console.log('Strand:', JSON.stringify({ ...r, sea: r.sea.length, depth: Math.max(...r.depth) }));
} finally {
  await browser.close();
}
