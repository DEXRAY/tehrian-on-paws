// Zwei getrennte Browser-Speicher. Lokaler Transport für den Test ohne öffentliche Relays.
// python3 -m http.server 3000
// CHROMIUM=/usr/bin/chromium node tools/families_coop_test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { localTransport } from './local_transport.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--enable-unsafe-swiftshader'],
});
const errors = [];
async function start() {
  const page = await browser.newPage({ viewport: { width: 800, height: 480 } });
  await localTransport(page);
  await page.addInitScript(() => {
    localStorage.setItem('top_gfx', '1');
    localStorage.setItem('top_shadows', 'off');
    localStorage.setItem('top_muted', '1');
  });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !errors.includes(m.text())) {
      console.error(m.text());
      errors.push(m.text());
    }
  });
  await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
  await ready(page);
  return page;
}

async function ready(page) {
  await page.waitForSelector('#loading.hidden', { state: 'attached', timeout: 60000 });
  // Der Test prüft die Spielsimulation und das DOM, auch ohne schnelle GPU.
  if (process.env.RENDER) await page.evaluate(() => __game.renderer.setSize(400, 240, false));
  else await page.evaluate(() => { __game.renderer.render = () => {}; });
}

async function create(page, name) {
  await page.click('#btn-new');
  await page.fill('#inp-name', name);
  await page.click('#btn-start');
  await page.waitForFunction(n => __game.s?.name === n, name);
}

async function pick(page, name) {
  await page.locator('.family-option').filter({ hasText: name + ' ·' }).click();
}

async function quit(page) {
  await page.click('#btn-menu');
  await page.click('#btn-quit');
}

async function arena(page) {
  await page.evaluate(() => {
    const b = __game.bosses[0];
    __game.player.pos.copy(b.pos);
    __game.player.pos.z += 1;
    __game.player.heading = Math.PI;
  });
}

try {
  const a = await start();
  await create(a, 'Rubi');
  // Früheren Einzelspielstand mit Partner, Jungtier, Höhle und erstem Sieg nachstellen.
  await a.evaluate(() => {
    const s = __game.s;
    Object.assign(s, { level: 4, den: 1, partner: { name: 'Milo', palette: 'sand' },
      kids: [{ name: 'Moos', palette: 'red', stage: 'baby', fed: 2 }], done: ['partner', 'den', 'boss0'] });
    s.bosses[0] = true;
  });
  await quit(a);
  await a.evaluate(() => {
    const [s] = JSON.parse(localStorage.getItem('tehrian_families_v1'));
    delete s.id;
    localStorage.setItem('tehrian_save_v1', JSON.stringify(s));
    localStorage.removeItem('tehrian_families_v1');
  });
  await a.reload();
  await ready(a);
  await create(a, 'Klee');
  await quit(a);
  await a.click('#btn-continue');
  const rubi = a.locator('.family-card').filter({ hasText: 'Rubi ·' });
  const pack = rubi.locator('.family-pack .family-member');
  assert.match(await pack.first().innerText(), /Milo.*Partner · Sandfuchs/s);
  assert.match(await pack.last().innerText(), /Moos.*Baby 2\/3 · Rotfuchs/s);
  const colors = await pack.locator('.family-swatch').evaluateAll(els => els.map(el => el.style.backgroundImage));
  assert.ok(colors.every(color => color.startsWith('linear-gradient(')));
  assert.notEqual(colors[0], colors[1]);
  await rubi.locator('.family-delete').click();
  assert.match(await a.textContent('#ask-text'), /Rubi.*Milo und Moos/);
  assert.equal(await a.evaluate(() => document.activeElement.id), 'ask-no');
  await a.click('#ask-no');
  assert.equal(await a.locator('.family-card').count(), 2);
  console.log('✅ Fellfarben von Partner und Baby, Fütterungsstand und Abbrechen');
  const fields = a.locator('#name-fields input');
  const saveNames = a.locator('#names-form button[type=submit]');
  await rubi.locator('.family-edit').click();
  assert.deepEqual(await fields.evaluateAll(inputs => inputs.map(i => i.maxLength)), [14, 14, 14]);
  await fields.first().fill('123456789012345');
  assert.equal(await fields.first().inputValue(), '12345678901234');
  await fields.last().fill('   ');
  await saveNames.click();
  assert.equal(await a.isVisible('#family-names'), true);
  await a.click('#names-cancel');
  await pick(a, 'Rubi');
  assert.deepEqual(await a.evaluate(() => [__game.s.level, __game.pack[0].name, __game.babies[0].data.fed,
    __game.s.den, __game.bosses[0].passive]), [4, 'Milo', 2, 1, true]);
  console.log('✅ Alter Spielstand und zweite Familie');
  await a.click('#btn-menu');
  await a.click('#btn-coop-pause');
  await a.waitForSelector('#screen-invite:not(.hidden)');
  const code = await a.textContent('#invite-code');
  await a.click('#btn-invite-close');
  assert.equal(await a.evaluate(() => __game.bosses[0].index), 0);
  const b = await start();
  await create(b, 'Luna');
  await quit(b);
  await create(b, 'Taps');
  await quit(b);
  await b.click('#btn-coop');
  await b.fill('#inp-code', code);
  await b.click('#btn-coop-family');
  await pick(b, 'Luna');
  await b.click('#btn-coop-join');
  await b.waitForFunction(() => __game.coop.bossSync.ready);
  await a.waitForFunction(() => __game.coop.foxes()[0]?.name === 'Luna');
  console.log('✅ Raum mit ausgewählter Familie betreten');

  await a.click('#btn-menu');
  await a.click('#btn-family-switch');
  await rubi.locator('.family-edit').click();
  assert.deepEqual(await fields.evaluateAll(inputs => inputs.map(i => i.value)), ['Rubi', 'Milo', 'Moos']);
  await fields.first().fill('  Rubina ');
  await fields.nth(1).fill('Milo & Flo');
  await fields.last().fill('<b>Moos</b>');
  await saveNames.click();
  const rubina = a.locator('.family-card').filter({ hasText: 'Rubina ·' });
  assert.equal(await rubina.locator('.family-active').innerText(), 'Aktiv');
  assert.equal(await a.textContent('#hud-name'), 'Rubina');
  // Die Rudelleiste beginnt mit dem Partner, das eigene Tier steht schon oben links
  assert.equal(await a.locator('.pk-name').nth(1).textContent(), '<b>Moos</b>');
  assert.deepEqual(await a.evaluate(() => [__game.solo.name, __game.pack[0].name, __game.babies[0].name,
    __game.babies[0].data.fed]), ['Rubina', 'Milo & Flo', '<b>Moos</b>', 2]);
  await b.waitForFunction(() => __game.coop.foxes()[0]?.tag.el.textContent === 'Rubina');
  await pick(a, 'Rubina');
  console.log('✅ Namen begrenzen, abbrechen und im laufenden Koop-Raum für alle ändern');

  // Offene Wege gibt der Gastgeber vor: Rubina hat den ersten König solo besiegt, Luna nicht.
  await b.waitForFunction(() => __game.isBiomeOpen(1));
  assert.deepEqual(await b.evaluate(() => [__game.s.bosses[0], __game.isBiomeOpen(2)]), [false, false]);
  // Nähe allein weckt den zurückgekehrten König nicht.
  await arena(b);
  await a.waitForFunction(() => { const t = [...__game.coop.peers.values()][0].team.get(-1); return t && __game.bosses[0].inArena(t, 5); });
  await b.waitForTimeout(1200);
  assert.deepEqual(await a.evaluate(() => [__game.bosses[0].engaged, __game.bosses[0].hp === __game.bosses[0].maxHp]), [false, true]);
  // Der Gast kann ihn durch einen Treffer herausfordern.
  await b.evaluate(() => __game.playerBite());
  await arena(a);
  await a.waitForFunction(() => __game.bosses[0].engaged);
  await a.evaluate(() => { __game.player.pos.set(0, 1, 3); });
  console.log('✅ Wege vom Gastgeber, Gast weckt den besiegten König durch Treffer');
  await a.evaluate(() => {
    const b = __game.bosses[0];
    b.attacks = ['swipe'];
    b.pos.x += 1.75;
  });
  await b.waitForFunction(() => __game.bosses[0].pos.x - __game.bosses[0].arena.x > 1.5);
  await arena(b);
  await b.waitForFunction(() => __game.engagedBoss && __game.telegraphs.items.length > 0);
  await b.waitForFunction(() => __game.player.hp < __game.player.maxHp);
  await a.evaluate(() => {
    const boss = __game.bosses[0];
    boss.state = 'chase';
    boss.nextAtk = 100;
  });
  await arena(b);
  await b.evaluate(() => __game.playerBite());
  await a.waitForFunction(() => __game.bosses[0].hp < __game.bosses[0].maxHp);
  const hp = await a.evaluate(() => __game.bosses[0].hp);
  await b.waitForFunction(h => __game.bosses[0].hp === h, hp);
  assert.equal(await a.evaluate(() => __game.engagedBoss), null);
  console.log('✅ Bossposition, Angriffswarnung, Gastschaden und gemeinsame Lebensleiste');

  await arena(a);
  await a.evaluate(() => __game.playerBite());
  await b.waitForFunction(h => __game.bosses[0].hp < h, hp);
  for (const [page, name, other] of [[a, 'Klee', b], [b, 'Taps', a]]) {
    await page.click('#btn-menu');
    await page.click('#btn-family-switch');
    await pick(page, name);
    await other.waitForFunction(n => __game.coop.foxes()[0]?.name === n, name);
    assert.equal(await page.evaluate(() => __game.coop.code), code);
    assert.ok(await page.evaluate(() => __game.bosses[0].hp < __game.bosses[0].maxHp));
  }
  console.log('✅ Beide Familien im laufenden Kampf gewechselt');
  await a.evaluate(() => { __game.bosses[0].hp = 20; });
  await b.waitForFunction(() => __game.bosses[0].hp === 20);
  await arena(b);
  await b.evaluate(() => __game.playerPounceLand(__game.bosses[0]));
  for (const p of [a, b]) {
    await p.waitForFunction(() => __game.s.bosses[0] && __game.s.level === 2);
    assert.deepEqual(await p.evaluate(() => [__game.isBiomeOpen(1), __game.s.xp, __game.foods.length + __game.s.food]), [true, 73, 8]);
  }
  // Nur je vier Plätze frei, damit sich beide die acht Bündel teilen
  for (const p of [a, b]) {
    await p.evaluate(() => {
      __game.foodCap = () => 4;
      for (const f of __game.foods) {
        f.x = __game.player.pos.x;
        f.z = __game.player.pos.z;
        f.t = 1;
      }
    });
    await p.waitForFunction(() => __game.s.food === 4);
  }
  for (const p of [a, b]) await p.waitForFunction(() => __game.foods.length === 0);
  console.log('✅ Gemeinsamer Sieg durch Sprungangriff, EP und geteilte Beute');
  // Doppelte Siegesnachrichten und eine fremde Absender-ID dürfen nichts vergeben.
  await b.evaluate(() => {
    const c = __game.coop;
    const event = { avatar: c.avatar, index: 0, x: 0, y: 1, z: 0 };
    c.bossSync.receiveVictory(event, c.hostId);
    c.bossSync.receiveVictory({ ...event, index: 1 }, 'fremd');
  });
  assert.equal(await b.evaluate(() => __game.s.xp), 73);
  await b.evaluate(() => __game.coop.leave());
  await a.waitForFunction(() => __game.coop.count === 1);
  await quit(b);
  await b.click('#btn-coop');
  await b.fill('#inp-code', code);
  await b.click('#btn-coop-join');
  await b.waitForFunction(() => __game.isBiomeOpen(1) && __game.coop.bossSync.ready);
  assert.equal(await b.evaluate(() => __game.s.xp), 73);

  // Ein entfernter Gast sieht den Sieg und den offenen Weg, bekommt aber keine EP.
  await a.evaluate(() => {
    const boss = __game.bosses.find(m => m.index === 1);
    __game.player.pos.copy(boss.pos);
    boss.takeHit(boss.hp, __game.player);
  });
  await b.waitForFunction(() => __game.isBiomeOpen(2));
  assert.equal(await b.evaluate(() => __game.s.xp), 73);
  assert.equal(await a.evaluate(() => __game.s.level), 3);
  console.log('✅ Später Beitritt, keine doppelten oder entfernten Belohnungen');
  // Partner finden, ein Junges bekommen und großziehen. Die Solo-Bosse bleiben erhalten.
  await a.evaluate(() => {
    const g = __game;
    g.doInteract({ type: 'befriend' });
    g.doInteract({ type: 'claim', cave: g.world.caves[0] });
    g.sleep();
  });
  await b.waitForFunction(() => {
    const peer = [...__game.coop.peers.values()][0];
    return peer.pack.bedtime?.places.length === 2 && peer.pack.bedtime.places.every(({ m }) => m.rig.sleep === 1);
  });
  await a.waitForFunction(() => __game.mode === 'play' && __game.babies.length === 1);
  await b.waitForFunction(() => {
    const peer = [...__game.coop.peers.values()][0];
    return !peer.pack.bedtime && peer.pack.members.has('b0') && !peer.fox.rig.sleep;
  });
  console.log('✅ Mitspieler sehen das Paar einschlafen und mit dem Baby aufwachen');
  const family = await a.evaluate(() => {
    const g = __game;
    g.s.food = 3;
    for (let i = 0; i < 3; i++) g.feedBaby(g.babies[0]);
    return [g.s.partner.name, g.s.kids[0].name, g.s.level];
  });
  await a.evaluate(() => __game.coop.leave());
  await b.waitForFunction(() => !__game.coop.active);
  for (const p of [a, b]) {
    await p.reload();
    await ready(p);
    await p.click('#btn-continue');
    await pick(p, p === a ? 'Klee' : 'Taps');
    assert.deepEqual(await p.evaluate(() => [__game.s.level, __game.s.food, __game.isBiomeOpen(1),
      __game.isBiomeOpen(2), __game.bosses[0].index, __game.s.done.includes('boss0'), __game.meta.done.includes('boss0')]),
    [p === a ? family[2] : 2, p === a ? 0 : 4, true, p === a, p === a ? 2 : 1, true, true]);
  }
  assert.deepEqual(await a.evaluate(() => [__game.pack[0].name, __game.pack[1].name, __game.s.level]), family);
  assert.equal(await a.evaluate(() => __game.s.stats.raised), 1);
  assert.equal(await b.evaluate(() => __game.pack.length), 0);
  console.log('✅ Im Raum gegründete Familie bleibt zusammen');
  // Siege aus dem Raum zählen auch solo, aber nur für die Familie, die dabei war.
  // Ein Solo-Sieg darf nur die gerade aktive Familie betreffen.
  await b.evaluate(() => {
    const boss = __game.bosses[0];
    __game.player.pos.copy(boss.pos);
    boss.takeHit(boss.hp, __game.player);
  });
  assert.equal(await b.evaluate(() => __game.isBiomeOpen(2)), true);
  await b.click('#btn-menu');
  await b.click('#btn-family-switch');
  await pick(b, 'Luna');
  assert.equal(await b.evaluate(() => __game.isBiomeOpen(1)), false);
  await a.click('#btn-menu');
  await a.click('#btn-family-switch');
  await pick(a, 'Rubina');
  assert.deepEqual(await a.evaluate(() => [__game.s.level, __game.isBiomeOpen(1), __game.pack[0].name,
    __game.babies[0].name]), [4, true, 'Milo & Flo', '<b>Moos</b>']);
  console.log('✅ Gastgeber-Ausstieg, Neuladen und getrennte Solo-Fortschritte');

  await a.click('#btn-menu');
  await a.click('#btn-family-switch');
  assert.equal(await rubina.locator('.family-active').innerText(), 'Aktiv');
  assert.equal(await rubina.locator('.family-delete').count(), 0);
  await a.click('.family-delete');
  await a.keyboard.press('Escape');
  await a.waitForSelector('#ask', { state: 'hidden' });
  await a.click('#btn-family-back');
  await a.click('#btn-quit');
  await a.click('#btn-coop');
  await a.click('#btn-coop-family');
  assert.equal(await a.locator('.family-card').count(), 2);
  await rubina.locator('.family-delete').click();
  await a.click('#ask-yes');
  assert.equal(await a.locator('.family-card').count(), 1);
  assert.match(await a.locator('.family-pack').innerText(), /Jungtier/);
  await a.click('.family-edit');
  await fields.first().fill('Kleeblatt');
  await fields.last().fill('Fünkchen');
  await saveNames.click();
  await a.click('#btn-family-back');
  assert.match(await a.textContent('#btn-coop-family'), /Kleeblatt/);
  console.log('✅ Aktive Familie geschützt, Escape und neue Koop-Auswahl nach dem Löschen');

  await a.reload();
  await ready(a);
  await a.click('#btn-continue');
  await a.waitForSelector('#screen-families:not(.hidden)');
  assert.equal(await a.locator('.family-card').count(), 1);
  assert.match(await a.textContent('.family-option'), /Kleeblatt.*Fünkchen/s);
  await a.click('.family-delete');
  await a.click('#ask-yes');
  await a.reload();
  await ready(a);
  assert.equal(await a.isVisible('#btn-continue'), false);
  assert.equal(await a.evaluate(() => localStorage.getItem('tehrian_save_v1')), null);
  assert.deepEqual(await a.evaluate(() => JSON.parse(localStorage.getItem('tehrian_families_v1'))), []);
  assert.deepEqual(errors, []);
  console.log('✅ Letzte Familie gelöscht, auch der frühere Einzelspielstand bleibt gelöscht');
} finally {
  await browser.close();
}
