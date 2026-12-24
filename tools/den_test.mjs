// Lokaler Test mit kontrollierten Zeitschritten. Zuvor python3 -m http.server 3000 starten.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 720, height: 440 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(level => {
    localStorage.top_gfx = level;
    localStorage.top_muted = '1';
    window.requestAnimationFrame = () => 1;
  }, process.env.GFX || '1');
  await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
  await page.waitForFunction(() => window.__game?.world?.minimap, null, { polling: 200, timeout: 60000 });
  const result = await page.evaluate(async () => {
    const g = __game;
    document.getElementById('btn-new').click();
    while (g.mode !== 'create') await new Promise(resolve => setTimeout(resolve, 50));
    document.getElementById('btn-start').click();
    const step = n => { while (n--) g.update(0.05); };
    const nest = () => g.world.nestMesh;
    const den = g.world.caves[0];
    g.doInteract({ type: 'claim', cave: den });
    const solo = nest().scale.x;
    g.player.pos.copy(nest().position);
    g.s.time = 0;
    step(8);
    const lit = g.world.caveLight.intensity;
    g.s.time = 0.4;
    step(2);
    const nightLight = lit > g.world.caveLight.intensity;
    const base = structuredClone(g.s);
    Object.assign(base, { partner: { name: 'Flocke', palette: 'sand' }, level: 8 });
    g.loadFamily(structuredClone(base));
    const pair = nest().scale.x;
    // Richtige Aktionstaste einschließlich Haltezeit und Kamerafahrt prüfen.
    const hud = document.getElementById('hud');
    const before = g.player.pos.clone();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
    step(1);
    g.useHold.t0 -= 3000;
    step(9);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' }));
    const target = g.bedtime.places[0];
    const approaching = g.mode === 'sleeping' && hud.classList.contains('hidden')
      && before.distanceTo(g.player.pos) > 0.02 && Math.hypot(g.player.pos.x - target.x, g.player.pos.z - target.z) > 0.02;
    step(136);
    const born = nest().scale.x;
    g.s.food = 3;
    for (let i = 0; i < 3; i++) g.feedBaby(g.babies[0]);
    const grew = solo < pair && pair < born && born < nest().scale.x;
    const kid = i => ({ name: 'K' + i, palette: 'red', stage: i % 2 ? 'baby' : 'young', fed: i % 2 ? 0 : 3 });
    const cases = [];
    for (const species of ['fox', 'lynx', 'wolf']) {
      for (let count = 1; count <= 8; count++) {
        const s = structuredClone(base);
        if (count === 1) s.partner = null;
        if (count % 2) s.time = 0.87;
        Object.assign(s, { species, kids: Array.from({ length: count - 2 }, (_, i) => kid(i)) });
        g.loadFamily(s);
        const members = [g.player, ...g.pack, ...g.babies];
        if (g.pack.length) {
          g.packDown(g.pack[0]);
          if (count === 8) step(43);
        }
        const heads = members.map(m => m.rig.head.children[0].geometry);
        const day = g.s.day;
        g.sleep();
        // Erst wenn alle Fehlenden nach Hause gelaufen sind, legt sich die Familie hin
        const waited = !!g.gathering === count > 1;
        for (let i = 0; i < 160 && g.gathering; i++) step(1);
        let visible = true, signs = 0, breathing = false;
        const watch = () => {
          g.update(0.05);
          if (document.getElementById('fade').classList.contains('on')) visible = false;
          if (g.overlay.floaters.some(f => f.sleep && f.el.textContent === 'zzZ' && f.t <= 0.05)) signs++;
        };
        for (let i = 0; i < 38; i++) watch();
        const depth = members.map(m => (m.pos.x - den.x) * den.fwdX + (m.pos.z - den.z) * den.fwdZ);
        const sheltered = Math.min(...depth) < 1.75 && (count < 2 || Math.max(...depth) > 1.8);
        const firstBreath = g.player.rig.body.scale.y;
        const together = waited && members.every((m, i) => m.root.visible && m.rig.sleep === 1 && !m.marker?.visible
          && heads[i] !== m.rig.head.children[0].geometry && m.pos.distanceTo(nest().position) < nest().scale.x
          && members.slice(i + 1).every(other => m.dist(other) > 0.2));
        for (let i = 0; i < 110; i++) {
          watch();
          if (i < 38 && Math.abs(firstBreath - g.player.rig.body.scale.y) > 0.03) breathing = true;
        }
        const awake = g.mode === 'play' && !hud.classList.contains('hidden') && g.s.day === day + 1
          && Math.abs(g.s.time % 1 - 0.27) < 0.01 && members.every((m, i) =>
            !m.down && !m.resting && m.hp === m.maxHp && !m.rig.sleep && heads[i] === m.rig.head.children[0].geometry);
        if (!together || !sheltered || !visible || !awake || !breathing || signs !== 3) cases.push({ species, count, together, sheltered, visible, awake, breathing, signs });
      }
    }
    g.doInteract({ type: 'claim', cave: g.world.caves[1] });
    const moved = nest().position.x === g.world.caves[1].denX;
    return { nightLight, approaching, grew, cases, moved };
  });
  assert.deepEqual(result, { nightLight: true, approaching: true, grew: true, cases: [], moved: true });
  assert.deepEqual(errors, []);
  console.log('✅ Höhlenlicht, wachsendes Nest, Schlafen und Aufwachen in 24 Familien');
} finally {
  await browser.close();
}
