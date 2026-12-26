// Drei Spieler teilen sich Beute, Siege und Wege. Lokaler Transport, kein Internet nötig.
// python3 -m http.server 3000
// node tools/loot_coop_test.mjs [http://127.0.0.1:3000/]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { localTransport } from './local_transport.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
const errors = [];

async function start(name) {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  page.setDefaultTimeout(15000);
  await localTransport(page);
  await page.addInitScript(() => {
    localStorage.setItem('top_gfx', '1');
    localStorage.setItem('top_shadows', 'off');
    localStorage.setItem('top_muted', '1');
  });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
  await page.waitForSelector('#loading.hidden', { state: 'attached', timeout: 60000 });
  await page.evaluate(() => { __game.renderer.render = () => {}; });
  await page.click('#btn-new');
  await page.fill('#inp-name', name);
  await page.click('#btn-start');
  await page.waitForFunction(() => __game.s);
  return page;
}
const foods = (page) => page.evaluate(() => __game.foods.map((f) => f.id).sort());
const all = (pages, fn, arg) => Promise.all(pages.map((p) => p.waitForFunction(fn, arg, { timeout: 15000 })));

try {
  const [a, b, c] = await Promise.all(['Host', 'Gast', 'Dritt'].map(start));
  // Regeln der Gebiete im Einzelspiel
  assert.deepEqual(await a.evaluate(async () => {
    const { areaOpen } = await import('./src/data.js');
    const open = (...won) => [0, 1, 2, 3, 4, 5, 6].filter((i) => areaOpen([0, 1, 2, 3, 4, 5, 6].map((k) => won.includes(k)), i));
    return [open(), open(0), open(0, 1, 2), open(4), open(5)];
  }), [[0], [0, 1], [0, 1, 2, 3], [0, 4, 5], [0, 4, 5, 6]]);
  console.log('✅ Gebiete öffnen sich nach dem vorherigen König und bleiben erreichbar');

  await a.evaluate(() => { __game.s.bosses = [true, true, true, true, true, false, false]; __game.s.level = 9; return __game.coop.host(); });
  const code = await a.evaluate(() => __game.coop.code);
  // Beute, die schon vor dem Beitritt lag
  await a.evaluate(() => __game.spawnFood(20, 20));
  await b.evaluate((k) => { __game.coop.join(k); }, code);
  await c.evaluate((k) => { __game.coop.join(k); }, code);
  await all([a, b, c], () => __game.coop.count === 3 && __game.foods.length === 1);
  console.log('✅ Neue Mitspieler sehen vorhandene Beute');

  // Ein Gast fängt ein Tier: Alle sehen dieselben Bündel.
  const n = await b.evaluate(() => {
    const g = __game, w = g.wild.find((x) => x.home === 0);
    w.pos.set(-20, 1, 20);
    g.caught(w, g.player);
    return g.foods.length;
  });
  await all([a, b, c], (k) => __game.foods.length === k, n);
  const list = await foods(a);
  assert.deepEqual(await foods(b), list);
  assert.deepEqual(await foods(c), list);
  // Zwei greifen gleichzeitig zu: Nur einer bekommt das Bündel, dann ist es überall weg.
  await Promise.all([b, c].map((p) => p.evaluate(() => {
    const f = __game.foods[0];
    f.t = 1; f.x = __game.player.pos.x; f.z = __game.player.pos.z;
  })));
  await all([a, b, c], (k) => __game.foods.length === k, n - 1);
  await b.waitForTimeout(300);
  const got = async () => (await Promise.all([a, b, c].map((p) => p.evaluate(() => __game.s.food)))).reduce((x, y) => x + y, 0);
  assert.equal(await got(), 1);
  // Der Gastgeber nimmt ein Bündel, das ein Gast erzeugt hat.
  await a.evaluate(() => { const f = __game.foods.at(-1); f.t = 1; f.x = __game.player.pos.x; f.z = __game.player.pos.z; });
  await all([a, b, c], (k) => __game.foods.length === k, n - 2);
  assert.equal(await got(), 2);
  console.log('✅ Beute aller Spieler ist gemeinsam, jedes Bündel gibt es nur einmal');

  // Futter abgeben: Taste halten wirft es ab, der Werfer bekommt es erst nach 5 Sekunden zurück
  for (const p of [a, b, c]) await p.evaluate(() => {
    const g = __game, i = [...'HGD'].indexOf(g.s.name[0]);
    for (const f of [...g.foods]) { f.x = 60; f.z = 0; }
    g.wild.forEach((w) => { w.think = () => {}; });
    g.player.control = function () { this.vel.set(0, 0, 0); };
    g.player.pos.set(i * 12 - 6, g.world.groundAt(i * 12 - 6, 6), 6);
    g.player.energy = 100;
  });
  const lying = await a.evaluate(() => __game.foods.length);
  const has = (p) => p.evaluate(() => __game.s.food);
  await b.evaluate(() => { __game.s.food = 4; __game.player.hp = __game.player.maxHp / 2; });
  const had = await has(c);
  // Kurz drücken frisst weiterhin
  await b.keyboard.press('KeyE');
  await b.waitForFunction(() => __game.s.food === 3);
  assert.equal(await a.evaluate(() => __game.foods.length), lying);
  await b.keyboard.down('KeyE');
  await b.waitForFunction(() => __game.s.food === 1);
  await b.keyboard.up('KeyE');
  await all([a, b, c], (k) => __game.foods.length === k, lying + 2);
  assert.equal(await has(b), 1);
  const given = await b.evaluate(() => __game.foods.filter((f) => f.given).map((f) => f.id));
  assert.equal(given.length, 2);
  // Der Werfer stellt sich darauf und bekommt nichts, ein anderer Gast nimmt das erste sofort
  await b.evaluate(() => { const g = __game; for (const f of g.foods) if (f.given) { f.x = g.player.pos.x; f.z = g.player.pos.z; f.vx = f.vz = 0; } });
  await b.waitForTimeout(1200);
  assert.equal(await has(b), 1);
  await c.evaluate((id) => { const g = __game, f = g.foods.find((o) => o.id === id); f.x = g.player.pos.x; f.z = g.player.pos.z; }, given[0]);
  await all([a, b, c], (k) => __game.foods.length === k, lying + 1);
  assert.deepEqual([await has(b), await has(c)], [1, had + 1]);
  // Nach 5 Sekunden (und nicht früher) sammelt der Werfer das zweite selbst wieder ein
  const back = await b.evaluate((id) => new Promise((done) => {
    const g = __game, f = g.foods.find((o) => o.id === id);
    const timer = setInterval(() => { if (g.s.food === 2) { clearInterval(timer); done(f.t); } }, 5);
  }), given[1]);
  assert.ok(back >= 5 && back < 7, `Nach ${back} Sekunden zurück`);
  // Im Königskampf wird sofort gefressen und nichts abgegeben
  await b.evaluate(() => { __game.canGive = function () { this.engagedBoss = this.bosses[0]; const ok = Object.getPrototypeOf(this).canGive.call(this); this.engagedBoss = null; return ok; }; __game.player.hp = 1; });
  await b.keyboard.down('KeyE');
  await b.waitForFunction(() => __game.s.food === 1);
  await b.waitForTimeout(700);
  await b.keyboard.up('KeyE');
  await b.evaluate(() => { delete __game.canGive; });
  assert.equal(await has(b), 1);
  assert.deepEqual(await Promise.all([a, b, c].map((p) => p.evaluate(() => __game.foods.length))), [lying, lying, lying]);
  for (const p of [a, b, c]) await p.evaluate(() => { delete __game.player.control; });
  console.log('✅ Futter abgeben: Mitspieler sofort, selbst erst nach 5 Sekunden, nicht im Königskampf');

  // Moospanzer: Gast ist dabei und fällt um, der Dritte bleibt fern. Der Sieg zählt nur für Beteiligte.
  await all([b, c], () => __game.isBiomeOpen(5) && !__game.isBiomeOpen(6));
  for (const p of [a, b]) await p.evaluate(() => {
    const k = __game.bosses.find((x) => x.index === 5);
    __game.player.pos.set(k.arena.x + 7, k.pos.y, k.arena.z);
    __game.player.invuln = 1e9;
  });
  await a.waitForFunction(() => { const k = __game.bosses.find((x) => x.index === 5); return k.engaged && k.witnesses.size === 2; });
  await b.evaluate(() => { __game.player.invuln = 0; __game.player.takeHit(1e6, null); });
  await b.waitForFunction(() => !__game.player.down && __game.player.pos.z > -50, null, { timeout: 15000 });
  const before = (await foods(a)).length;
  await a.evaluate(() => { __game.player.pos.x += 9; const k = __game.bosses.find((x) => x.index === 5); k.takeHit(1e6, __game.player); });
  await all([a, b], () => __game.s.bosses[5] && __game.meta.done.includes('boss5') && __game.isPaletteUnlocked('fox', 'sakura'));
  await all([a, b, c], () => __game.isBiomeOpen(6));
  assert.deepEqual(await c.evaluate(() => [__game.s.bosses[5], __game.isPaletteUnlocked('fox', 'sakura'), __game.isPaletteUnlocked('fox', 'jungle')]), [false, false, false]);
  await all([a, b, c], (k) => __game.foods.length === k, before + 18);
  console.log('✅ Sieg zählt für Beteiligte (Fellfarbe Rosa), Weg und Beute für alle');

  // Die Uhr des Gastgebers bestimmt die Rückkehr für alle.
  await a.evaluate(() => { __game.room.bossRespawnAt[5] = Date.now(); });
  await all([a, b, c], () => {
    const k = __game.bosses.find(x => x.index === 5);
    return k?.passive && !k.engaged && k.hp === k.maxHp;
  });
  console.log('✅ König kehrt bei allen friedlich zurück');

  // Zurück im Einzelspiel: eigener Fortschritt
  await a.evaluate(() => __game.coop.leave());
  await all([b, c], () => !__game.coop.active);
  const solo = (p) => p.evaluate(() => [[1, 2, 3, 4, 5, 6, 7, 8].filter((i) => __game.isBiomeOpen(i)), __game.bosses.map((x) => x.index), __game.foods.length]);
  assert.deepEqual(await solo(a), [[1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 4, 6, 7, 8], 0]);
  assert.deepEqual(await solo(b), [[4, 5, 6], [0, 1, 2, 3, 4, 6, 7, 8], 0]);
  assert.deepEqual(await solo(c), [[], [0, 1, 2, 3, 4, 5, 6, 7, 8], 0]);
  // Solo-Sieg über den Dschungel-König gibt Grün und öffnet den Muschelstrand
  await a.evaluate(() => { const k = __game.bosses.find(x => x.index === 6); __game.player.pos.copy(k.pos); k.takeHit(1e6, __game.player); });
  assert.deepEqual(await a.evaluate(() => [__game.s.bosses[6], __game.isPaletteUnlocked('wolf', 'jungle'), __game.isBiomeOpen(7), __game.foods.length]), [true, true, true, 10]);
  // Allein gibt es niemanden, dem man etwas abgeben könnte
  assert.equal(await a.evaluate(() => { __game.s.food = 3; return __game.canGive(); }), false);
  assert.deepEqual(errors, []);
  console.log('✅ Einzelspiel: Jede Familie behält ihre eigenen Siege und Wege, Fellfarbe Grün');
} finally {
  await browser.close();
}
