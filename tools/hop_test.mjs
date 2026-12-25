// Springen auf und über kleine Hindernisse: Steine, Baumstämme, Baumstümpfe, Büsche, Kisten, Boot. Läuft ohne Internet.
// python3 -m http.server 3000
// node tools/hop_test.mjs [http://127.0.0.1:3000/] [Grafikstufe]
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
    const { DECOR_INFO } = await import('/src/decor.js');
    const g = __game, w = g.world, out = { kinds: {} };
    g.newGame({ species: 'fox', palette: 'red', name: 'Hopser' });
    g.s.bosses = g.s.bosses.map(() => true);
    const p = g.player;
    // Eigene Steuerung, ohne Beute in der Nähe
    const prey = g.findPounceTarget;
    g.findPounceTarget = () => null;
    const stick = { x: 0, y: 0 };
    const input = { axes: () => stick, sprint: false, sneak: false, jump: false, take(a) { const on = a === 'jump' && this.jump; if (on) this.jump = false; return on; } };
    const spot = (x, z, r2 = 0.4) => { const o = w.resolveCollision(x, z, r2, [0, 0]); return Math.hypot(o[0] - x, o[1] - z) < 0.01; };
    const place = (m, x, z, heading) => {
      m.pos.set(x, w.groundAt(x, z), z);
      m.vel.set(0, 0, 0); m.knock.set(0, 0, 0);
      Object.assign(m, { heading, air: false, perch: null, vy: 0, bump: null });
    };
    // Läuft (stick) in Richtung a auf x/z zu und springt `jump` Meter davor
    const run = (x, z, a, { from, jump = null, move = 1, sprint = false, secs = 1.6, dt = 1 / 60 }) => {
      const dx = Math.sin(a), dz = Math.cos(a);
      place(p, x - dx * from, z - dz * from, a);
      p.energy = 100; p.exhausted = false; p.hop = p.pounceTarget = null;
      stick.y = move; input.sprint = sprint; input.jump = false;
      const at = () => (p.pos.x - x) * dx + (p.pos.z - z) * dz;
      let jumped = false, on = false, sunk = 0, high = 0;
      for (let t = 0; t < secs; t += dt) {
        if (!jumped && jump !== null && at() > -jump) input.jump = jumped = true;
        p.control(dt, input, a + Math.PI);
        p.physics(dt);
        if (!p.perch) continue;
        on = true;
        if (move && !sprint) stick.y = 0; // oben angekommen: loslassen
        high = Math.max(high, p.pos.y - w.groundAt(p.pos.x, p.pos.z));
        sunk = Math.max(sunk, w.props.height(p.perch, p.pos.x, p.pos.z) - p.pos.y);
      }
      return { at: at(), on, top: !!p.perch && !p.air, high, sunk };
    };

    // Alle Arten von allen Seiten, soweit ringsum Platz ist
    const M = p.root.matrix.clone();
    for (const [kind, info] of Object.entries(DECOR_INFO)) {
      if (!info.climb && !info.over) continue;
      const k = out.kinds[kind] = { climb: !!info.climb, n: 0, stand: 0, walk: 0, over: 0, solid: 0, high: 0, sunk: 0 };
      for (const m of w.decorMeshes[kind] || []) for (let i = 0; i < m.count && k.n < 12; i += 2) {
        m.getMatrixAt(i, M);
        const x = M.elements[12], z = M.elements[14], s = Math.hypot(M.elements[0], M.elements[2]), h0 = w.heightAt(x, z);
        const a = i * 1.7 + 0.3, dx = Math.sin(a), dz = Math.cos(a);
        let free = true;
        for (let t = -6; t <= 6; t += 0.5) {
          free &&= Math.abs(w.heightAt(x + dx * t, z + dz * t) - h0) < 0.6 && (Math.abs(t) < 2.8 || spot(x + dx * t, z + dz * t));
        }
        if (!free) continue;
        k.n++;
        const stand = run(x, z, a, { from: (info.r + 0.45) * s + 0.4, jump: 99, move: 0 });
        const walk = run(x, z, a, { from: 5, jump: 2.8 });
        const over = run(x, z, a, { from: 6, jump: 2.6, sprint: true, secs: 1.2 });
        const slow = run(x, z, a, { from: 5, jump: 2.4, sprint: true, secs: 1.2, dt: 1 / 20 });
        const solid = run(x, z, a, { from: 4, secs: 1.2 });
        k.stand += stand.top; k.walk += walk.on;
        k.over += over.at > 1.5 && slow.at > 1.5; k.solid += !solid.on;
        if (!(over.at > 1.5 && slow.at > 1.5)) (k.fails ||= []).push([+over.at.toFixed(2), +slow.at.toFixed(2), +s.toFixed(2)]);
        k.high = Math.max(k.high, walk.high); k.sunk = Math.max(k.sunk, stand.sunk, walk.sunk);
      }
    }

    // Freie Stelle: ringsum oder nur in einer Bahn (von Westen nach Osten)
    const free = (kind, lane = 0) => {
      for (const m of w.decorMeshes[kind]) for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, M);
        const x = M.elements[12], z = M.elements[14], h = w.heightAt(x, z);
        let ok = Math.hypot(x, z) > 12;
        const good = (px, pz) => Math.abs(w.heightAt(px, pz) - h) < 0.3 && spot(px, pz);
        for (let d = 2.2; lane && d < lane; d += 0.5) for (const s of [-1, 1]) for (const o of [-0.5, 0, 0.5]) ok &&= good(x + d * s, z + o);
        for (let t = 0; !lane && ok && t < 12; t++) for (let d = 2.2; d < 5; d += 0.8) ok &&= good(x + Math.sin(t / 2) * d, z + Math.cos(t / 2) * d);
        if (ok) return { x, z };
      }
      return null;
    };
    // Seitlich herunterlaufen: kurzer Fall bis auf den Boden, danach ist der Stein wieder fest
    const rock = free('rock');
    run(rock.x, rock.z, 1, { from: 1.6, jump: 99, move: 0 });
    out.top = !!p.perch;
    stick.y = 1;
    let fell = false;
    for (let i = 0; i < 50; i++) { p.control(1 / 60, input, 1 + Math.PI); p.physics(1 / 60); fell ||= p.air; }
    out.off = [fell, !p.perch && !p.air, Math.abs(p.pos.y - w.groundAt(p.pos.x, p.pos.z)) < 0.15, Math.hypot(p.pos.x - rock.x, p.pos.z - rock.z) > 2];

    // Beute geht vor: Mit einem Tier vor der Nase bleibt es beim Sprungangriff
    g.findPounceTarget = prey;
    g.spawnWild(0);
    const c = g.wild.at(-1);
    place(p, rock.x - 4, rock.z, Math.PI / 2);
    c.pos.set(rock.x + 1.8, w.groundAt(rock.x + 1.8, rock.z), rock.z);
    p.vel.set(p.runSpeed, 0, 0); p.speedNow = p.runSpeed; stick.y = 1; input.jump = true;
    p.control(1 / 60, input, Math.PI * 1.5);
    out.prey = [p.pounceTarget === c, p.hop === null, p.pouncing];
    g.findPounceTarget = () => null;

    // Kiste, Fass und Boot am Strand, Trümmer im Dschungel
    const low = new Set();
    for (const l of w.props.cells.values()) for (const q of l) if (q.surface.top !== undefined || q.surface.r > 3) low.add(q);
    out.built = [...low].map((q) => {
      let ok = 0;
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        ok += run(q.x, q.z, a, { from: q.surface.r > 3 ? 4.6 : 1.9, jump: q.surface.r > 3 ? 3.2 : 99, move: q.surface.r > 3 ? 1 : 0 }).on;
      }
      return ok;
    });

    // Das Rudel kommt über einen Baumstamm und einen Busch nach, ohne geholt zu werden
    g.s.partner = { name: 'Pia', palette: 'red' };
    g.addPartnerCreature();
    const mate = g.pack[0];
    out.pack = [];
    {
      let fetched = 0;
      g.fetch = () => { fetched++; };
      for (const kind of ['log', 'bush', 'rock', 'stump']) {
        const o = free(kind, 5);
        if (!o) { out.pack.push([kind, 'kein Platz']); continue; }
        place(mate, o.x - 3.5, o.z, Math.PI / 2);
        place(p, o.x + 4.5, o.z, Math.PI / 2);
        p.speedNow = 0; mate.blockT = 0; mate.bestD = Infinity; mate.stuckT = 0;
        let hops = 0, was = false, t = 0;
        for (; t < 5 && mate.pos.x < o.x + 1.8; t += 1 / 60) {
          mate.follow(1 / 60, o.x + 4, o.z, p);
          mate.physics(1 / 60);
          if (mate.air && !was) hops++;
          was = mate.air;
        }
        out.pack.push([kind, hops, +t.toFixed(1), fetched]);
      }
    }

    // Nur Hasen, Frösche und Gämsen können ebenfalls über Hindernisse springen.
    const jumpers = new Set(['rabbit', 'snowhare', 'templerabbit', 'frog', 'pondfrog', 'chamois']);
    out.wild = g.wild.every((x) => x.climbs === jumpers.has(x.key) && !x.perch) && g.bosses.every((x) => !x.climbs);
    // Hinweis beim ersten Anstoßen
    delete g.s.seenTips.hop;
    place(p, rock.x - 1.5, rock.z, Math.PI / 2);
    p.vel.set(6, 0, 0);
    for (let i = 0; i < 10 && !g.s.seenTips.hop; i++) { p.vel.set(6, 0, 0); p.physics(1 / 60); g.updateScenery(1 / 60, 0); }
    out.tip = g.s.seenTips.hop;
    return out;
  });

  for (const [kind, k] of Object.entries(r.kinds)) {
    const near = (n) => n >= k.n - Math.max(1, k.n * 0.15); // eng stehende Nachbarn dürfen einmal stören
    assert.ok(k.n > 0 && near(k.over) && near(k.solid), `${kind}: ${JSON.stringify(k)}`);
    if (!k.climb) continue;
    assert.ok(near(k.stand) && near(k.walk) && k.high > 0.25 && k.sunk < 0.3, `${kind}: ${JSON.stringify(k)}`);
  }
  console.log(`✅ ${Object.keys(r.kinds).length} Arten: hinauf im Stehen und Laufen, darüber im Rennen, ohne Sprung fest`);
  assert.ok(r.top);
  assert.deepEqual(r.off, [true, true, true, true]);
  assert.deepEqual(r.prey, [true, true, true]);
  console.log('✅ Herunterlaufen, Sprungangriff auf Beute hat Vorrang');
  assert.ok(r.built.length >= 5 && r.built.every((n) => n >= 3), JSON.stringify(r.built));
  console.log('✅ Kiste, Fass, Boot und Trümmer');
  assert.ok(r.pack.every(([, hops, t, fetched]) => hops >= 1 && hops <= 3 && t < 3 && !fetched), JSON.stringify(r.pack));
  assert.ok(r.wild && r.tip);
  console.log('✅ Rudel springt mit:', JSON.stringify(r.pack));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
