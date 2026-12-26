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
  const r = await page.evaluate(async () => {
    const { biomeAt, edgeDist, STONE_RING_RADIUS } = await import('/src/world.js');
    const g = __game;
    g.renderer.render = () => {};
    step(1);
    // Der Startbildschirm öffnet sich erst nach der Prüfung auf Updates
    document.getElementById('btn-new').click();
    while (g.mode !== 'create') await new Promise((f) => setTimeout(f, 50));
    document.getElementById('btn-start').click();
    const s = JSON.parse(JSON.stringify(g.s));
    Object.assign(s, { level: 11, food: 6, hunger: 100, partner: { name: 'P', palette: 'sand' },
      bosses: s.bosses.map((_, i) => i < 5),
      kids: [1, 2, 3, 4, 5, 6].map((k) => ({ name: 'K' + k, palette: 'red', stage: 'grown', fed: 3 })) });
    g.loadFamily(s);
    const p = g.player, pack = g.pack, out = { cap: g.foodCap(), bushes: g.world.berryBushes.length };
    const pct = () => [p, pack[2], pack[4]].map((m) => Math.round(100 * m.hp / m.maxHp));
    out.hunger = 'hunger' in g.s;
    // Ältere Spielstände verlieren ihren Hunger. Das Spielertier erholt sich langsam von selbst.
    p.hp = p.maxHp / 2;
    step(600);
    out.idle = p.hp / p.maxHp;
    // Auch unverletzt kann man für die Ausdauer fressen.
    p.hp = p.maxHp;
    g.eat();
    out.full = s.food;
    Object.assign(p, { energy: 0, exhausted: true, tired: 1 });
    g.doInteract(null);
    out.meal = [s.food, p.energy, p.exhausted, p.tired];
    p.energy = 35;
    g.eat();
    out.chewing = [s.food, p.energy];
    const bush = g.world.berryBushes[0];
    g.doInteract({ type: 'berry', bush });
    out.berries = [s.food, bush.has, p.energy, p.exhausted];
    g.input.keys.add('KeyW');
    g.input.keys.add('ShiftLeft');
    step(1);
    out.sprint = p.sprinting;
    g.input.keys.clear();
    step(30);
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
    // Jede Gefahrenzone: Spieler und Rudel auf der sicheren Seite bleiben heil, in der Zone wird es getroffen
    const { MOVES, inZone, inZones } = await import('/src/moves.js');
    out.zones = [];
    for (const key of Object.keys(MOVES)) {
      for (const safe of [true, false]) {
        boss.clearWarning();
        boss.pos.set(a.x, a.h, a.z);
        boss.vel.set(0, 0, 0);
        boss.knock.set(0, 0, 0);
        Object.assign(boss, { air: false, engaged: true, hp: boss.maxHp, heading: 0, target: p, players: [p] });
        run = [0, 0];
        p.pos.set(a.x, a.h, a.z + 3);
        g.packTarget = boss;
        boss.cast(key);
        const zones = boss.zones, no = boss.castNo;
        if (boss.areaAttack().full) break; // Rundumangriffe sind oben geprüft
        // Nächster Platz für den Spieler: sicher bzw. gefährlich
        let spot = null;
        for (let d = 1.6; d < 9 && !spot; d += 0.4) {
          for (let k = 0; k < 24 && !spot; k++) {
            const x = a.x + Math.sin(k * Math.PI / 12) * d, z = a.z + Math.cos(k * Math.PI / 12) * d;
            if (safe ? !inZones(zones, x, z, 0.9) : inZones(zones, x, z, -0.3)) spot = [x, z];
          }
        }
        p.pos.set(spot[0], a.h, spot[1]);
        // Das Rudel steht in beiden Fällen in der Gefahrenzone
        const o = zones[0], h = o.heading, r = o.inner ? o.inner + 0.8 : o.arc >= Math.PI && !o.w ? 0 : 2;
        for (const m of pack) { m.down = false; m.resting = 0; m.hp = m.maxHp; m.windup = 0; m.vel.set(0, 0, 0); m.pos.set(o.x + Math.sin(h) * r, a.h, o.z + Math.cos(h) * r); }
        const hp = pack.map((m) => m.hp), php = p.hp;
        p.invuln = 0;
        for (let f = 0; f < 260 && boss.castNo === no && boss.state === 'cast'; f++) step(1);
        out.zones.push([key, safe, p.hp < php, pack.filter((m, i) => m.hp < hp[i]).length / pack.length]);
        p.hp = p.maxHp;
        p.down = false;
        p.invuln = 1e9;
      }
    }
    out.edge = [inZone({ x: 0, z: 0, r: 5, inner: 0, heading: 3, arc: 0.5 }, 0, -4), inZone({ x: 0, z: 0, r: 5, inner: 0, heading: 3, arc: 0.5 }, 0, 4), inZone({ x: 0, z: 0, r: 5, inner: 2, heading: 0, arc: Math.PI }, 0, 1),
      inZone({ x: 0, z: 0, r: 5, heading: Math.PI / 2, w: 2 }, 4, 0.8), inZone({ x: 0, z: 0, r: 5, heading: Math.PI / 2, w: 2 }, 4, 1.2)];
    // Alle Könige kennen eigene Angriffe, genau einer davon ist ein Spezialangriff
    const { BOSSES } = await import('/src/data.js');
    out.sets = BOSSES.map((b) => b.attacks.filter((k) => MOVES[k]));
    out.heavies = out.sets.map((l) => l.filter((k) => MOVES[k].heavy).length);
    // Außen am Steinkreis liegt jetzt noch die tatsächliche Trefferzone, auch beim Rückschlag.
    out.specials = [];
    for (const [key, move] of Object.entries(MOVES)) {
      if (!move.heavy && key !== 'shadowBack') continue;
      boss.clearWarning();
      boss.pos.set(a.x, a.h, a.z);
      boss.cast(key);
      const zone = boss.zones[0], d = STONE_RING_RADIUS + 0.75;
      const outside = inZone(zone, a.x + Math.sin(zone.heading) * d, a.z + Math.cos(zone.heading) * d);
      out.specials.push([key, outside, boss.warning.remaining, boss.telegraph[0].m.children.length]);
    }

    // Selbst ein bereits angesetzter Biss muss ausfallen. Ein Teil der Tiere
    // hat noch kein Angriffsziel, der Spieler steht selbst in der Warnfläche.
    boss.clearWarning();
    g.engagedBoss = boss;
    p.pos.set(a.x, a.h, a.z + 4);
    out.recall = [];
    for (const state of ['windCharge', 'charging', 'windSwipe', 'windStomp', 'slam', 'cast']) {
      boss.state = state;
      if (state === 'cast') boss.cast('dig');
      const before = pack.map(m => m.biteCount);
      for (const [i, m] of pack.entries()) {
        g.packTarget = i % 2 ? boss : null;
        m.pos.copy(boss.pos);
        m.vel.set(0, 0, 0);
        m.knock.set(0, 0, 0);
        m.windup = 0.01;
        for (let j = 0; j < 42; j++) { m.thinkPack(1 / 60); m.physics(1 / 60); }
        if (m.biteCount !== before[i] || m.windup || m.dist(p) > 1.8) out.recall.push([state, i]);
      }
    }

    // Schwer verletzte greifen nicht an, bleiben beim Spieler und kämpfen nach dem Heilen wieder mit
    boss.clearWarning();
    Object.assign(boss, { air: false, state: 'chase', nextAtk: 1e9, hp: boss.maxHp });
    boss.pos.set(a.x - 8, a.h, a.z);
    boss.def = { ...boss.def, walk: 0 };
    p.pos.set(a.x + 4, a.h, a.z);
    run = [0, 0];
    for (const m of pack) { m.down = false; m.resting = 0; m.hp = m.maxHp; m.pos.copy(p.pos); }
    pack[1].hp = pack[1].maxHp * 0.4;
    g.packTarget = boss;
    const far = pack.map(m => m.biteCount);
    step(180);
    out.stayed = pack.every((m, i) => m.biteCount === far[i] && m.dist(p) < 6);
    p.pos.set(a.x - 4, a.h, a.z);
    let bites = pack[1].biteCount;
    const others = pack[0].biteCount;
    step(240);
    out.hurt = { bites: pack[1].biteCount - bites, others: pack[0].biteCount - others, dist: pack[1].dist(p) };
    g.s.food = 1; p.hp = p.maxHp; g.eatT = 0;
    for (const m of pack) if (m !== pack[1]) m.hp = m.maxHp;
    g.eat();
    bites = pack[1].biteCount;
    g.packTarget = boss;
    step(240);
    out.healed = pack[1].biteCount - bites;

    // Erschöpfte kommen nacheinander mit 49 % zurück, Schlafen macht alle auf einmal gesund
    boss.engaged = false; boss.state = 'idle'; g.packTarget = null; g.engagedBoss = null;
    p.pos.set(0, g.world.groundAt(0, 3), 3);
    for (const m of pack.slice(0, 3)) { m.hp = 0; g.packDown(m); }
    out.back = [];
    for (let f = 0, seen = 0; f < 60 * 45 && seen < 3; f++) {
      const before = pack.map((m) => m.down);
      step(1);
      pack.forEach((m, i) => { if (before[i] && !m.down) { seen++; out.back.push([i, Math.round(f / 60), Math.round(100 * m.hp / m.maxHp)]); } });
    }
    for (const m of pack) { m.hp = 0; g.packDown(m); }
    step(200);
    g.sleep();
    for (let f = 0; f < 60 * 20 && g.mode === 'sleeping'; f++) step(1);
    out.slept = pack.every((m) => !m.down && !m.resting && m.hp === m.maxHp && m.root.visible);

    // Steile Kanten: Spieler steht oben, das Rudel unten
    const w = g.world;
    let seed = 7, spots = 0, up = 0, warped = 0;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const warp = g.teleportNearPlayer;
    g.teleportNearPlayer = function (m) { warped++; warp.call(this, m); };
    for (let i = 0; i < 300000 && spots < 12; i++) {
      const x = (rnd() * 2 - 1) * 170, z = (rnd() * 2 - 1) * 170, an = rnd() * 6.283, ux = Math.cos(an), uz = Math.sin(an);
      const h = (k) => w.heightAt(x + ux * k, z + uz * k);
      const rise = h(2) - h(0);
      if (rise < 1.6 || rise > 5 || h(0) < 1 || Math.abs(h(-3) - h(0)) > 1 || Math.abs(h(7) - h(2)) > 1) continue;
      if ([-4, 0, 4, 8].some((k) => edgeDist(x + ux * k, z + uz * k) < 4 || !g.isBiomeOpen(biomeAt(x + ux * k, z + uz * k)))) continue;
      spots++;
      p.pos.set(x + ux * 7, h(7), z + uz * 7);
      p.heading = Math.atan2(ux, uz);
      p.air = false;
      for (const m of pack) { m.pos.set(x - ux * 3, h(-3), z - uz * 3); m.air = false; m.stuckT = 0; m.bestD = Infinity; }
      for (let f = 0; f < 240; f++) { g.packTarget = null; step(1); }
      up += pack.filter((m) => m.dist(p) < 7).length / pack.length;
    }
    g.teleportNearPlayer = warp;
    out.climb = { spots, up: up / spots, warped: warped / spots / pack.length };

    // Der König folgt niemandem aus seinem Steinkreis
    boss.def = { ...boss.def, walk: 2 };
    boss.engaged = true; boss.nextAtk = 1e9; boss.state = 'chase'; boss.air = false; boss.clearWarning(); run = [0, 0];
    p.pos.set(a.x, a.h, a.z + 20);
    for (const m of pack) m.resting = 1e9;
    step(900);
    out.leash = Math.hypot(boss.pos.x - a.x, boss.pos.z - a.z);
    return out;
  });
  assert.equal(r.cap, 20);
  assert.ok(r.bushes > 20 && r.bushes < 90, `${r.bushes} Beerensträucher`);
  assert.equal(r.hunger, false);
  assert.ok(r.idle > 0.55 && r.idle < 0.57, `Erholung in 10 Sekunden: ${r.idle}`);
  console.log('✅ Kein Hunger mehr, auch nicht mit älteren Spielständen');
  assert.equal(r.full, 6);
  assert.deepEqual(r.meal, [5, 100, false, 0]);
  assert.deepEqual(r.chewing, [5, 35]);
  assert.deepEqual(r.berries, [5, false, 100, false]);
  assert.ok(r.sprint);
  console.log('✅ Futter und Beeren füllen die Ausdauer komplett auf und ermöglichen sofortiges Sprinten');
  assert.deepEqual(r.marks, [false, false, true, false, true, false, false]);
  assert.match(r.prompt, /Rudel heilen \(2 verletzt/);
  assert.deepEqual([r.first, r.tooFast, r.second], [[100, 65, 40], 4, [100, 80, 100]]);
  assert.ok(r.after.every((on) => !on));
  console.log('✅ Verletzt-Symbol, Heilung erst für den Spieler, dann für das schwächste Tier');
  for (const [away, stay] of r.hits) assert.ok(away <= 0.1 && stay >= 0.9, JSON.stringify(r.hits));
  console.log('✅ Rudel folgt dem Spieler aus dem Rundumangriff und wird sonst getroffen');
  // Steht der Spieler gefährlich, trifft es zumindest ihn. das Rudel kommt zu ihm
  for (const [key, safe, hit, share] of r.zones) assert.ok(safe ? !hit && share <= 0.15 : hit, JSON.stringify([key, safe, hit, share]));
  assert.deepEqual(r.edge, [true, false, false, true, false]);
  assert.deepEqual(r.heavies, [0, 1, 1, 1, 1, 1, 1, 1, 1]);
  assert.equal(r.specials.length, 9);
  for (const [key, outside, seconds, walls] of r.specials) {
    assert.ok(outside && walls === 1 && seconds > (key === 'shadowBack' ? 1.4 : 2.1), key);
  }
  assert.deepEqual(r.recall, []);
  console.log('✅ Spezialangriffe reichen über den Steinkreis hinaus, das Rudel bricht Bisse ab und sammelt sich');
  const own = r.sets.flatMap((l) => [...new Set(l)]);
  assert.equal(new Set(own).size, own.length); // kein König teilt sich einen Angriff
  console.log(`✅ ${r.zones.filter(([, safe]) => safe).length} Gefahrenzonen: Rudel kommt auf die sichere Seite des Spielers`);
  assert.ok(r.stayed, 'Auch gesunde Tiere warten, solange der Spieler zu weit vom König entfernt ist');
  assert.ok(r.hurt.bites === 0 && r.hurt.others > 0 && r.hurt.dist < 7 && r.healed > 0, JSON.stringify([r.hurt, r.healed]));
  console.log('✅ Schwer verletzte bleiben beim Spieler und kämpfen nach dem Heilen weiter');
  assert.deepEqual(r.back.map(([i, , hp]) => [i, hp]), [[0, 49], [1, 49], [2, 49]]);
  const gaps = r.back.map(([, t], i) => t - (i ? r.back[i - 1][1] : 0));
  assert.ok(gaps.every((t) => t >= 11 && t <= 15), JSON.stringify(r.back));
  assert.ok(r.slept);
  console.log('✅ Erschöpfte kommen nacheinander mit 49 % zurück, Schlafen macht alle gesund');
  assert.ok(r.climb.spots >= 8 && r.climb.up > 0.97 && r.climb.warped < 0.1, JSON.stringify(r.climb));
  console.log('✅ Rudel springt steile Kanten hinauf');
  assert.ok(r.leash <= 14, `König ${r.leash} entfernt`);
  assert.deepEqual(errors, []);
  console.log('✅ König bleibt in seinem Steinkreis');
} finally {
  await browser.close();
}
