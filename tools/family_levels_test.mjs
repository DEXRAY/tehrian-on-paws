// Eigene Level, anwesendes Rudel, alte Spielstände und Koop-Schaden.
// node tools/family_levels_test.mjs [http://127.0.0.1:3000/]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 844, height: 600 } });
  const errors = [];
  page.on('pageerror', e => { console.error(e); errors.push(e.message); });
  await page.addInitScript(() => {
    localStorage.setItem('top_gfx', '1');
    localStorage.setItem('top_muted', '1');
    window.requestAnimationFrame = () => 1;
  });
  await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
  await page.waitForFunction(() => window.__game?.world?.minimap, null, { timeout: 60000, polling: 200 });
  const result = await page.evaluate(async () => {
    const { xpForLevel } = await import('/src/data.js');
    const { familyMembers } = await import('/src/families.js');
    const { describeFamily, readFamily } = await import('/src/coop-family.js');
    const g = __game, out = {};
    g.newGame({ species: 'fox', palette: 'red', name: 'Rubi' });
    const save = structuredClone(g.s);
    Object.assign(save, {
      level: 8, xp: xpForLevel(8) - 10, den: 0, caves: [0], food: 1, done: ['partner', 'den', 'fullpack'],
      partner: { name: 'Milo', palette: 'sand' },
      kids: ['Klee', 'Nora', 'Mira', 'Pünktchen', 'Moos'].map(name => ({ name, palette: 'red', stage: 'young', fed: 3 })),
    });
    Object.assign(save.kids[0], { level: 4, xp: 17 });
    save.kids.push({ name: 'Flocke', palette: 'sand', stage: 'baby', fed: 2 });
    localStorage.setItem('tehrian_families_v1', JSON.stringify([save]));
    g.ui.openFamilies('title');
    out.legacy = [...document.querySelectorAll('.family-level')].map(el => el.textContent);
    g.continueGame(save.id);
    g.ui.showScreen(null);
    const progress = () => familyMembers(g.s).map(m => [m.level, m.xp]);
    const stats = () => g.pack.map(m => [m.maxHp, m.dmg]);
    out.start = progress();
    const [partner, active, fleeing, resting, returning, far] = g.pack;
    g.packDown(fleeing);
    g.restMember(resting);
    returning.returning = true;
    far.pos.x += 100;
    out.before = stats();
    partner.hp = active.hp = 5;
    g.addXp(xpForLevel(1) + xpForLevel(2) + 10);
    out.after = stats();
    out.awarded = progress();
    out.healed = partner.hp === partner.maxHp && active.hp === 5;
    returning.returning = false;
    g.addXp(12);
    out.returned = [returning.data.xp, fleeing.data.xp, resting.data.xp, far.data.xp];
    // Ein Junges erhält erst nach der dritten Fütterung die EP der Aufgabe.
    g.player.pos.copy(g.babies[0].pos);
    g.feedBaby(g.babies[0]);
    out.grown = progress().at(-1);
    g.save();
    g.ui.openFamilies('pause');
    const expected = progress(), expectedStats = stats();
    g.continueGame(g.s.id);
    out.persisted = JSON.stringify([progress(), stats()]) === JSON.stringify([expected, expectedStats]);
    g.enterRoom();
    g.addXp(5);
    const inRoom = progress();
    g.exitRoom();
    out.room = JSON.stringify(inRoom) === JSON.stringify(progress());

    // Der Gastgeber berechnet jeden Biss mit dem Level des jeweiligen Gasts oder Rudelmitglieds.
    const c = g.coop, b = g.bosses[0], hits = [];
    const family = readFamily(describeFamily(g), g.world.caves);
    c.active = c.isHost = true;
    c.present = () => true;
    b.engaged = true; b.state = 'chase';
    b.takeHit = amount => hits.push(amount);
    const team = new Map([-1, 0, 1].map(slot => [slot, { pos: b.pos, radius: 0.4, down: false }]));
    c.peers.set('guest', { info: { ...g.s, family, avatar: 1 }, team });
    for (const slot of [0, 1]) c.bossSync.receiveHit({ index: 0, slot, avatar: 1 }, 'guest');
    out.hits = hits;
    out.local = g.pack.slice(0, 2).map(m => m.dmg);
    return out;
  });
  assert.equal(result.legacy[1], 'Level 1 · 0/87 EP');
  assert.equal(result.legacy.at(-1), 'Level 1 · 0/87 EP');
  assert.deepEqual(result.start.slice(1), [[1, 0], [4, 17], ...Array(5).fill([1, 0])]);
  assert.deepEqual(result.awarded, [[9, 229], [3, 10], [4, 256], ...Array(5).fill([1, 0])]);
  assert.ok(result.after[0].every((v, i) => v > result.before[0][i]));
  assert.deepEqual(result.after.slice(1), result.before.slice(1));
  assert.ok(result.healed);
  assert.deepEqual(result.returned, [12, 0, 0, 0]);
  assert.deepEqual(result.grown, [1, 60]);
  assert.ok(result.persisted && result.room);
  assert.deepEqual(result.hits, result.local);
  const levels = await page.locator('.family-level').allTextContents();
  assert.equal(levels.length, 8);
  assert.match(levels[1], /Level 3 · 82\//);
  assert.match(levels.at(-1), /Level 1 · 60\/87 EP/);
  assert.deepEqual(errors, []);
  console.log('✅ Individuelle Level und EP, Anwesenheit, Wachstum, Familienverwaltung, Speichern und Koop-Schaden');
} finally {
  await browser.close();
}
