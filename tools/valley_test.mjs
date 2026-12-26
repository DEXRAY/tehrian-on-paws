// Vom Gipfel über die Brücke, um den Krater, in beide Grotten und wieder zurück.
// CHROMIUM=/usr/bin/chromium node tools/valley_test.mjs http://127.0.0.1:3000/
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
try {
  for (const gfx of process.env.GFX ? [process.env.GFX] : ['1', '3']) {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(level => {
      localStorage.setItem('top_gfx', level);
      localStorage.setItem('top_muted', '1');
      window.requestAnimationFrame = () => 1;
    }, gfx);
    await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
    await page.waitForFunction(() => window.__game?.world?.minimap, null, { polling: 200, timeout: 60000 });

    const r = await page.evaluate(async () => {
      const { biomeAt } = await import('/src/world.js');
      const { MOUNTAIN } = await import('/src/farlands.js');
      const { VALLEY, CRATER, PASS_X, VALLEY_PATHS, BRIDGE } = await import('/src/valley.js');
      const g = __game, w = g.world, out = {};
      g.newGame({ species: 'fox', palette: 'red', name: 'Funke' });
      g.s.bosses.fill(true);
      g.s.bosses[MOUNTAIN] = false;
      const boss = g.bosses.find(m => m.index === MOUNTAIN), gate = w.gates.find(k => k.guards.includes(VALLEY));
      const put = (x, z, y) => {
        const p = g.player;
        p.pos.set(x, w.groundAt(x, z, y), z);
        p.vel.set(0, 0, 0);
        p.air = false;
        p.heading = -Math.PI / 2;
      };
      const walk = (path, family = false) => {
        const p = g.player;
        for (const [x, z] of path) {
          let n = 0;
          while (n++ < 320 && Math.hypot(x - p.pos.x, z - p.pos.z) > 0.4) {
            p.steer(x - p.pos.x, z - p.pos.z, 6, 1 / 30, 30);
            if (family) g.updateFamily(1 / 30);
            else p.physics(1 / 30);
            for (const m of [p, ...g.pack]) {
              if (w.isLava(m.pos.x, m.pos.z)) throw new Error('Tier in der Lava');
              if (m.pos.x < -197 && m.pos.x > -207 && m.pos.y < 21) throw new Error('Von der Brücke gefallen');
            }
          }
          if (n > 320) return false;
        }
        return true;
      };
      // Laufen und Springen dürfen die Hecke vor dem Sieg nicht überwinden.
      put(boss.arena.x, 0);
      const blocked = !walk([[PASS_X - 4, 0]]);
      const hint = g.interactionPrompt(null);
      g.player.air = true;
      g.player.vy = 9;
      out.locked = [!g.isBiomeOpen(VALLEY), blocked, g.player.pos.x < PASS_X + 1, hint.includes('Donnerhorn'),
        !walk([[PASS_X - 4, 0]]), gate.mesh.visible];
      put(boss.arena.x, 3);
      boss.takeHit(1e6, g.player);
      w.updateGates(b => g.isBiomeOpen(b), 2);
      out.open = [g.isBiomeOpen(VALLEY), !gate.mesh.visible, CRATER.x < boss.arena.x, w.isLava(CRATER.x, CRATER.z)];
      // Im Raum gilt der gemeinsame Fortschritt.
      g.room = { beaten: g.s.bosses.map(() => false) };
      out.room = [g.isBiomeOpen(VALLEY)];
      g.room.beaten[MOUNTAIN] = true;
      out.room.push(g.isBiomeOpen(VALLEY));
      g.room = null;

      // Gleiche x/z-Koordinaten: Laden auf dem Spiralpfad und auf der Brücke.
      const reload = () => { g.save(); g.continueGame(g.s.id); };
      out.heights = [];
      for (const y of [undefined, BRIDGE.y]) {
        put(-202, 0, y);
        reload();
        out.heights.push(g.player.pos.y);
      }
      // Wer schräg auf die Brücke läuft, kommt vom Geländer wieder weg.
      out.rails = [-1, 1].every(side => {
        put(-202, side * (BRIDGE.halfWidth - 0.05), BRIDGE.y);
        return !g.player.canEnter(-202, side * BRIDGE.halfWidth)
          && g.player.canEnter(-202, side * (BRIDGE.halfWidth - 0.1)) && walk([[-202, 0]]);
      });
      // Ein weitergereichtes Bündel kommt auch beim Mitspieler oben an.
      put(-202, 0, BRIDGE.y);
      g.s.food = 1;
      g.giveFood();
      const gift = g.foods.at(-1), [id, x, z, vx, vz, t, y] = g.coop.loot.pack(gift);
      g.dropFood(gift);
      const food = g.addFood({ id, x, z, vx, vz, t, y });
      put(x, z);
      for (let i = 0; i < 40; i++) g.updateFoods(1 / 30);
      out.gift = [g.foods.includes(food), food.y === BRIDGE.y, g.s.food];
      put(food.x, food.z, BRIDGE.y);
      g.updateFoods(1 / 30);
      out.gift.push(g.s.food);
      put(-182, 0);
      g.s.partner = { name: 'Luna', palette: 'sand' };
      g.s.kids = [{ name: 'Flocke', palette: 'red', stage: 'young', fed: 3 }];
      reload();
      const [west, north, south, loop] = VALLEY_PATHS;
      const back = pts => [...pts].reverse();
      out.path = [walk(west, true), walk([west.at(-2), ...north], true), walk(loop, true), walk(back(south), true),
        walk(back(west.slice(0, -1)), true)];
      out.pack = g.pack.map(m => m.dist(g.player));
      const bush = w.berryBushes.find(b => b.ember);
      put(bush.x, bush.z - 1.15);
      const it = g.findInteraction();
      g.player.energy = 30;
      g.player.hp = g.player.maxHp - 10;
      const hp = g.player.hp;
      g.doInteract(it);
      out.berries = [it?.type, bush.has, g.player.energy, g.player.hp - hp, bush.regrow];
      bush.regrow = 0.01;
      g.update(0.05);
      out.berries.push(bush.has);
      out.shrooms = w.shrooms.filter(s => s.biome === VALLEY && w.canStand(s.x, s.z)).map(s => s.id);
      out.wild = g.wild.filter(c => c.home === VALLEY && c.key === 'salamander' && w.canStand(c.pos.x, c.pos.z)).length;
      // Am Rand der Lava stehen bleiben.
      put(-224, 0);
      out.bank = !walk([[-224, 7]]) && g.player.pos.z > 3 && !w.isLava(g.player.pos.x, g.player.pos.z);
      out.caves = [];
      for (const c of w.caves.filter(c => c.biome === VALLEY)) {
        put(c.denX, c.denZ);
        g.update(0.05);
        g.doInteract(g.findInteraction());
        reload();
        const day = g.s.day;
        g.sleep();
        for (let i = 0; i < 310 && g.mode === 'sleeping'; i++) g.update(0.05);
        out.caves.push([g.s.den, g.s.day - day, biomeAt(g.player.pos.x, g.player.pos.z), g.isBiomeOpen(VALLEY)]);
      }
      put(-224, 0);
      g.camYaw = Math.PI / 2;
      g.update(0.05);
      g.ui.openMap();
      g.renderer.render(g.scene, g.camera);
      return out;
    });
    assert.ok(r.locked.every(Boolean), JSON.stringify(r.locked));
    assert.ok(r.open.every(Boolean));
    assert.deepEqual(r.room, [false, true]);
    assert.ok(r.heights[0] < 12 && r.heights[1] >= 25);
    assert.ok(r.rails);
    assert.deepEqual(r.gift, [true, true, 0, 1]);
    assert.ok(r.path.every(Boolean), JSON.stringify(r.path));
    assert.ok(r.pack.length === 2 && r.pack.every(d => d < 12), JSON.stringify(r.pack));
    assert.deepEqual(r.berries, ['berry', false, 100, 4, 150, true]);
    assert.deepEqual(r.shrooms, [27, 28, 29]);
    assert.ok(r.wild > 0 && r.bank);
    assert.deepEqual(r.caves, [[16, 1, 9, true], [17, 1, 9, true]]);
    assert.deepEqual(errors, []);
    console.log('Glutherz-Tal (Stufe ' + gfx + ')', JSON.stringify(r));
    await page.close();
  }
} finally {
  await browser.close();
}
