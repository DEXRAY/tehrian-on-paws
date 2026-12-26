// Silberzinnen: Zugang, Spiralpfad, Felswände, Beute, Rudel am Berg, Donnerhorn und die Fellfarbe Glanzsilber.
// Läuft ohne Internet.
// python3 -m http.server 3000
// node tools/mountain_test.mjs [http://127.0.0.1:3000/]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
// Eckiges und weiches Gelände: die Felswände müssen in beiden halten
const levels = process.env.GFX ? [process.env.GFX] : ['1', '3'];
try {
  for (const gfx of levels) {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((level) => {
      localStorage.setItem('top_gfx', level);
      localStorage.setItem('top_muted', '1');
      window.requestAnimationFrame = () => 1;
    }, gfx);
    await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
    await page.waitForFunction(() => window.__game?.world?.minimap, null, { timeout: 60000, polling: 200 });

    const r = await page.evaluate(async () => {
      const { biomeAt, borders, N, EXT } = await import('/src/world.js');
      const { PATHS, BEACH, MOUNTAIN } = await import('/src/farlands.js');
      const { onBridge } = await import('/src/valley.js');
      const { TRAIL, PEAK_Y, PEAK } = await import('/src/mountain.js');
      const { BIOMES, BOSSES, PALETTES } = await import('/src/data.js');
      const g = __game, w = g.world, out = {};
      g.newGame({ species: 'fox', palette: 'red', name: 'Gipfelfuchs' });
      g.findPounceTarget = () => null;
      let p = g.player, boss = g.bosses.find((b) => b.index === MOUNTAIN);
      const put = (x, z, y) => { p.pos.set(x, w.groundAt(x, z, y), z); p.vel.set(0, 0, 0); p.knock.set(0, 0, 0); p.air = false; p.vy = 0; };
      const walk = (pts, each) => {
        const stuck = [];
        for (const [x, z] of pts) {
          let i = 0;
          for (; i < 90 && Math.hypot(x - p.pos.x, z - p.pos.z) > 0.7; i++) {
            p.steer(x - p.pos.x, z - p.pos.z, 6, 1 / 30, 30);
            p.physics(1 / 30);
            each?.();
          }
          if (i === 90) stuck.push([x, z, p.pos.x, p.pos.y, p.pos.z].map((v) => +v.toFixed(1)).join('/'));
        }
        return stuck;
      };

      // Die Silberzinnen öffnen sich erst mit dem Sieg über Rotschere
      out.locked = g.isBiomeOpen(MOUNTAIN);
      g.s.bosses[BEACH] = true;
      out.open = g.isBiomeOpen(MOUNTAIN);

      g.s.bosses = g.s.bosses.map((_, i) => i !== MOUNTAIN);

      // Aus der Glutschlucht an den Fuß des Berges, dann dem Spiralpfad folgen bis zur Arena
      const [desert, trail, north, south, beach] = PATHS.slice(-5).map((o) => o.pts);
      put(...desert[0]);
      out.start = biomeAt(p.pos.x, p.pos.z);
      out.stuck = [walk(desert)];
      let drop = 0, last = p.pos.y, angle = 0;
      const bearing = ([x, z]) => Math.atan2(z - PEAK.z, x + PEAK.u);
      for (let i = 1; i < trail.length; i++) {
        const d = bearing(trail[i]) - bearing(trail[i - 1]);
        const delta = Math.atan2(Math.sin(d), Math.cos(d));
        if (delta <= 0) throw new Error('Richtungswechsel am Pfadpunkt ' + i);
        angle += delta;
      }
      out.stuck.push(walk(trail, () => {
        drop = Math.max(drop, last - p.pos.y);
        last = p.pos.y;
      }));
      out.trail = { angle, y: p.pos.y, peak: PEAK_Y, drop, toBoss: Math.hypot(p.pos.x - boss.arena.x, p.pos.z - boss.arena.z) };
      // Die übrigen Wege: Nordtal, Südtal und zum Strand
      for (const pts of [north, south, beach]) { put(...pts[0]); out.stuck.push(walk(pts)); }
      out.beach = biomeAt(p.pos.x, p.pos.z);

      // Alles gehend Erreichbare von der Arena aus. block sperrt den Pfad, dann kommt man nicht mehr hinunter
      g.s.bosses = g.s.bosses.map(() => true);
      const flood = (from, block) => {
        const seen = new Set(), todo = [from.map((v) => Math.floor(v) + 0.5)], areas = new Set();
        let worst = Infinity, low = Infinity, high = 0;
        while (todo.length) {
          // Oberhalb des Spiralpfads gibt es jetzt ein zweites, unabhängiges Stockwerk.
          const [x, z, y] = todo.pop(), key = x + ',' + z + (onBridge(x, z, y) ? ',Brücke' : '');
          if (seen.has(key) || block?.(x, z)) continue; // von Kachelmitte zu Kachelmitte
          seen.add(key);
          const b = biomeAt(x, z), h = w.heightAt(x, z, y);
          areas.add(b);
          worst = Math.min(worst, borders(x, z).rock);
          if (b !== MOUNTAIN) continue;
          low = Math.min(low, h);
          high = Math.max(high, h);
          put(x, z, y);
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (p.canEnter(x + dx, z + dz)) todo.push([x + dx, z + dz, p.pos.y]);
        }
        return { seen, areas: [...areas].sort(), worst, low, high };
      };
      const top = [boss.arena.x, boss.arena.z], all = flood(top);
      out.reach = { areas: all.areas, worst: all.worst, low: all.low, high: all.high, cells: all.seen.size };
      // Den Pfad nacheinander an mehreren Stellen sperren. Keine Abkürzung ins Tal.
      out.shortcuts = [0.18, 0.32, 0.47, 0.62, 0.75].map((t) => {
        const [px, pz] = TRAIL[Math.floor(t * TRAIL.length)];
        return flood(top, (x, z) => Math.hypot(x - px, z - pz) < 6).low;
      });
      const near = (x, z, y) => {
        const level = onBridge(x, z, y) ? ',Brücke' : '';
        for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
          if (all.seen.has((Math.floor(x + i) + 0.5) + ',' + (Math.floor(z + j) + 0.5) + level)) return true;
        }
        return false;
      };
      out.bridge = near(-210, 0, PEAK_Y);
      out.caves = w.caves.filter((c) => c.biome === MOUNTAIN).map((c) => near(c.denX, c.denZ));
      out.shrooms = w.shrooms.filter((s) => s.biome === MOUNTAIN).map((s) => near(s.x, s.z));
      out.ids = [w.caves.every((c, i) => c.id === i), w.shrooms.every((s, i) => s.id === i)];
      // Auf dem Pfad steht kein Hindernis im Weg, das Plateau ist eben und groß
      let flat = 0;
      for (let x = -15; x <= 15; x++) for (let z = -15; z <= 15; z++) if (Math.hypot(x, z) < 15.5 && w.heightAt(top[0] + x, top[1] + z) === PEAK_Y) flat++;
      out.plateau = flat;

      // An einer Felskante bleibt man gehend stehen, mit einem Sprung geht es ins Tal
      const ledge = TRAIL.findIndex(([x, z]) => x > top[0] && Math.abs(z - top[1]) < 0.2);
      const run = (jump) => {
        put(...TRAIL[ledge]);
        const y0 = p.pos.y;
        let v = 0;
        for (let i = 0; i < 90; i++) {
          p.steer(1, 0, 7, 1 / 30, 30);
          if (jump && i === 6) { p.vy = 8; p.air = true; }
          p.physics(1 / 30);
          v = Math.max(v, y0 - p.pos.y);
        }
        return v;
      };
      out.edge = [run(false), run(true)];
      // Hinauf auf die nächste Ebene springen geht in der Mitte der Wand nicht
      out.climb = [];
      for (const t of [0.17, 0.35, 0.48]) {
        const [x, z] = TRAIL[Math.floor(t * TRAIL.length)];
        put(x, z);
        const y0 = p.pos.y;
        for (let i = 0; i < 240; i++) {
          p.steer(top[0] - x, top[1] - z, 9, 1 / 30, 30);
          if (!p.air && i % 20 === 0) { p.vy = 9.5; p.air = true; }
          p.physics(1 / 30);
        }
        if (!p.air) out.climb.push(p.pos.y - y0);
      }

      // Das Rudel läuft mit bis zum Gipfel, ohne in den Wänden hängen zu bleiben
      const fam = structuredClone(g.s);
      Object.assign(fam, { level: 11, den: 0, caves: [0], partner: { name: 'P', palette: 'sand' }, bosses: fam.bosses.map(() => true),
        kids: [1, 2, 3].map((k) => ({ name: 'K' + k, palette: 'red', stage: 'grown', fed: 3 })) });
      g.loadFamily(fam);
      const lead = g.player, control = lead.control;
      lead.invuln = 1e9;
      let warps = 0, far = 0, goal = 0, wait = 0;
      const warp = g.teleportNearPlayer;
      g.teleportNearPlayer = function (m) { warps++; return warp.call(this, m); };
      lead.pos.set(TRAIL[0][0], w.groundAt(...TRAIL[0]), TRAIL[0][1]);
      for (const m of g.pack) warp.call(g, m);
      lead.control = function (dt) {
        const [x, z] = TRAIL[goal];
        this.steer(x - this.pos.x, z - this.pos.z, 7.5, dt, 30);
        if (Math.hypot(x - this.pos.x, z - this.pos.z) < 0.8) goal = Math.min(goal + 1, TRAIL.length - 12);
      };
      const levels = () => Math.max(...g.pack.map((m) => Math.abs(m.pos.y - lead.pos.y)));
      g.bosses = g.bosses.filter((b) => b.index !== MOUNTAIN);
      for (let i = 0; i < 4000 && goal < TRAIL.length - 12; i++) {
        g.update(1 / 30);
        far = Math.max(far, ...g.pack.map((m) => m.dist(lead)));
      }
      lead.control = function () { this.vel.set(0, 0, 0); };
      for (; wait < 200 && levels() > 1.5; wait++) g.update(1 / 30);
      out.pack = { n: g.pack.length, warps, far, wait, y: g.pack.map((m) => m.pos.y), goal: goal === TRAIL.length - 12 };
      // Springt der Spieler ins Tal, kommt das Rudel hinterher
      lead.pos.set(TRAIL[ledge][0], w.groundAt(...TRAIL[ledge]), TRAIL[ledge][1]);
      for (const m of g.pack) warp.call(g, m);
      for (let i = 0; i < 20; i++) g.update(1 / 30);
      warps = 0;
      let n = 0;
      lead.control = function (dt) { this.steer(1, 0, n < 40 ? 7 : 0, dt, 30); if (n++ === 6) { this.vy = 8; this.air = true; } };
      for (let i = 0; i < 40; i++) g.update(1 / 30);
      const down = w.groundAt(...TRAIL[ledge]) - lead.pos.y;
      for (wait = 0; wait < 240 && levels() > 1.5; wait++) g.update(1 / 30);
      out.follow = { down, wait, warps, off: levels() };
      lead.control = control;
      g.teleportNearPlayer = warp;

      // Kampf auf dem Gipfel: Donnerhorn und das Rudel bleiben oben
      g.newGame({ species: 'fox', palette: 'red', name: 'Gipfelfuchs' });
      fam.bosses[MOUNTAIN] = false;
      g.loadFamily(fam);
      const hero = g.player, king = g.bosses.find((b) => b.index === MOUNTAIN);
      hero.invuln = 1e9;
      hero.pos.set(top[0], PEAK_Y, top[1] + 9);
      for (const m of g.pack) { m.invuln = 1e9; g.teleportNearPlayer(m); }
      const moves = new Set();
      out.fight = { low: 99, fallen: 0, away: 0 };
      for (let i = 0; i < 1800; i++) {
        hero.control = function (dt) { this.steer(Math.sin(i / 60), Math.cos(i / 47), 6, dt, 30); };
        g.update(1 / 30);
        if (king.lastAttack) moves.add(king.lastAttack);
        out.fight.low = Math.min(out.fight.low, king.pos.y);
        out.fight.fallen += g.pack.filter((m) => m.pos.y < PEAK_Y - 3).length / (1800 * g.pack.length);
        out.fight.away = Math.max(out.fight.away, Math.hypot(king.pos.x - top[0], king.pos.z - top[1]));
      }
      out.fight.bites = g.pack.map((m) => m.biteCount || 0);
      out.fight.moves = [...moves].sort();
      hero.control = control;
      g.newGame({ species: 'fox', palette: 'red', name: 'Gipfelfuchs' });
      g.s.bosses = g.s.bosses.map(() => true);
      p = g.player;
      boss = g.bosses.find((b) => b.index === MOUNTAIN);

      // Beute: alle Arten kommen vor, alle stehen auf erreichbarem Boden und bleiben im Gebiet
      const wild = () => g.wild.filter((c) => c.home === MOUNTAIN);
      for (let i = 0; i < 400 && new Set(wild().map((c) => c.key)).size < BIOMES[MOUNTAIN].spawns.length; i++) g.spawnWild(MOUNTAIN);
      out.kinds = [...new Set(wild().map((c) => c.key))].sort();
      out.unreachable = wild().filter((c) => !near(c.pos.x, c.pos.z, c.pos.y)).map((c) => [c.key, c.pos.x, c.pos.z, c.pos.y]);
      p.invuln = 1e9;
      for (const c of wild().slice(0, 12)) {
        for (let i = 0; i < 200; i++) {
          if (i % 50 === 0) p.pos.set(c.pos.x + Math.sin(i) * 3, c.pos.y, c.pos.z + Math.cos(i) * 3);
          g.threats = [p];
          c.think(1 / 30, i / 30);
          c.physics(1 / 30);
        }
      }
      out.strays = wild().filter((c) => biomeAt(c.pos.x, c.pos.z) !== MOUNTAIN).length;

      // Donnerhorn bemerkt niemanden, der auf dem Pfad unter dem Gipfel steht
      out.boss = { title: BOSSES[MOUNTAIN].title, model: boss.def.model, horns: boss.def.params.horns, beard: !!boss.def.params.beard, h: boss.arena.h };
      const under = { x: 0, z: 0, d: 99 };
      for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) {
        const d = Math.hypot(x, z);
        if (d < 24 && d < under.d && w.heightAt(top[0] + x, top[1] + z) < PEAK_Y - 8) Object.assign(under, { x: top[0] + x, z: top[1] + z, d });
      }
      put(under.x, under.z);
      const below = boss.inArena(p);
      put(top[0], top[1] + 8);
      out.notice = [under.d < 24, below, boss.inArena(p)];

      // Sieg schaltet Glanzsilber für alle drei Tiere frei
      g.s.bosses[MOUNTAIN] = false;
      const chrome = () => Object.keys(PALETTES).map((k) => g.isPaletteUnlocked(k, 'chrome'));
      out.before = chrome();
      boss.hp = 1;
      boss.takeHit(5, p);
      out.after = chrome();
      out.names = Object.values(PALETTES).map((l) => l.find((o) => o.id === 'chrome').name);
      out.done = [g.s.bosses[MOUNTAIN], g.s.done.includes('boss8'), BOSSES.length, BIOMES.length];
      g.update(1 / 60);

      // Futter rollt nicht in die Felswand
      const [fx, fz] = TRAIL[ledge], f = g.addFood({ id: 'test', x: fx, z: fz, vx: -30, vz: 0, t: 0 }), h0 = w.heightAt(fx, fz);
      put(0, 40);
      for (let i = 0; i < 90; i++) g.updateFoods(1 / 30);
      out.food = Math.abs(w.heightAt(f.x, f.z) - h0);

      // Spielstände von früher kennen nur acht Könige
      const old = structuredClone(g.s);
      old.bosses = [true, true, true, true, true, true, true, true];
      old.done = old.done.filter((q) => q !== 'boss8');
      g.loadFamily(old);
      out.migrated = [g.s.bosses.length, g.s.bosses[MOUNTAIN], g.isBiomeOpen(MOUNTAIN)];
      // Farbe im Menü wählbar, beim neuen Abenteuer glänzt das Tier
      g.newGame({ species: 'wolf', palette: 'chrome', name: 'Silber' });
      out.shine = [g.player.colors.shine, g.player.material.customProgramCacheKey().includes('shine')];
      g.newGame({ species: 'wolf', palette: 'grey', name: 'Grau' });
      out.shine.push(g.player.material.customProgramCacheKey().includes('shine'));
      return out;
    });
    assert.deepEqual([r.locked, r.open], [false, true]);
    assert.equal(r.start, 3);
    assert.deepEqual(r.stuck, [[], [], [], [], []]);
    assert.ok(r.trail.angle > 2 * Math.PI && r.trail.y > r.trail.peak - 0.5 && r.trail.drop < 0.1 && r.trail.toBoss < 14, JSON.stringify(r.trail));
    assert.equal(r.beach, 7);
    assert.ok(r.reach.areas.every((b) => [2, 3, 7, 8, 9].includes(b)) && r.reach.areas.includes(7) && r.reach.areas.includes(9) && r.reach.worst >= 2.5 && r.reach.low < 1.5, JSON.stringify(r.reach));
    r.shortcuts.forEach((low, i) => assert.ok(low > 3 + i * 4.3, `Abkürzung an Sperre ${i + 1}: ${low}`));
    assert.deepEqual([r.caves, r.shrooms, r.ids], [[true, true], [true, true, true], [true, true]]);
    assert.ok(r.plateau > 700, `Plateau zu klein: ${r.plateau}`);
    assert.ok(r.edge[0] < 1 && r.edge[1] > 3, `Felskante: ${r.edge}`);
    assert.ok(r.climb.length >= 3 && r.climb.every((h) => h < 2.5), `Wand hinauf: ${r.climb}`);
    assert.ok(r.pack.goal && r.pack.n === 4 && r.pack.warps <= 1 && r.pack.far < 36 && r.pack.y.every((y) => y > r.trail.peak - 2), JSON.stringify(r.pack));
    assert.ok(r.follow.down > 3 && r.follow.off <= 1.5, JSON.stringify(r.follow));
    assert.ok(r.fight.low > r.trail.peak - 0.6 && r.fight.fallen < 0.15 && r.fight.away < 19 && r.fight.bites.some((n) => n > 0), JSON.stringify(r.fight));
    assert.ok(r.fight.moves.length >= 4, JSON.stringify(r.fight.moves));
    assert.deepEqual(r.kinds, ['chamois', 'chough', 'eagle', 'marmot', 'rockpartridge']);
    assert.ok(r.bridge);
    assert.deepEqual(r.unreachable, []);
    assert.equal(r.strays, 0);
    assert.deepEqual(r.boss, { title: 'Donnerhorn', model: 'quad', horns: 'ram', beard: true, h: r.trail.peak });
    assert.deepEqual(r.notice, [true, false, true]);
    assert.deepEqual([r.before, r.after], [[false, false, false], [true, true, true]]);
    assert.deepEqual(r.names, ['Glanzsilberfuchs', 'Glanzsilberluchs', 'Glanzsilberwolf']);
    assert.deepEqual(r.done, [true, true, 9, 10]);
    assert.ok(r.food < 3, `Futter in der Wand: ${r.food}`);
    assert.deepEqual(r.migrated, [9, false, true]);
    assert.deepEqual(r.shine, [1, true, false]);
    assert.deepEqual(errors, []);
    console.log(`Silberzinnen (Stufe ${gfx}):`, JSON.stringify(r));
    await page.close();
  }
} finally {
  await browser.close();
}
