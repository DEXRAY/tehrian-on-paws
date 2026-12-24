// Drei Spieler sehen dieselben Familien. Lokaler Transport, kein Internet nötig.
// python3 -m http.server 3000
// node tools/coop_family_test.mjs [http://127.0.0.1:3000/] [Ordner-für-Bilder]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { localTransport } from './local_transport.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
const errors = [];
const SHOTS = process.argv[3];

async function player(name, species, palette, partner, kids) {
  const page = await browser.newPage({ viewport: { width: 800, height: 480 } });
  page.setDefaultTimeout(20000);
  await localTransport(page);
  await page.addInitScript(() => {
    localStorage.setItem('top_gfx', '1');
    localStorage.setItem('top_shadows', 'off');
    localStorage.setItem('top_muted', '1');
  });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  await page.goto(process.argv[2] || 'http://127.0.0.1:3000/');
  await page.waitForSelector('#loading.hidden', { state: 'attached', timeout: 60000 });
  await page.evaluate(() => { const r = __game.renderer; r.realRender = r.render; r.render = () => {}; });
  await page.click('#btn-new');
  await page.fill('#inp-name', name);
  await page.click('#btn-start');
  await page.waitForFunction(() => __game.mode === 'play');
  await page.evaluate(([species, palette, partner, kids]) => {
    const g = __game;
    Object.assign(g.s, { species, palette, level: 6, den: 0, partner: partner && { name: 'P', palette: partner }, kids });
    g.loadFamily(g.s);
  }, [species, palette, partner, kids]);
  return page;
}

// Was ein Client von der Familie eines Mitspielers zeigt
const seen = (page, name) => page.evaluate((name) => {
  const p = [...__game.coop.peers.values()].find((p) => p.info.name === name);
  return [...p.pack.members].map(([key, m]) => [String(key), m.key, m.palette, m.memberState, m.root.visible]).sort();
}, name);
const expectSeen = async (pages, name, want) => {
  for (const page of pages) {
    let got;
    for (let i = 0; i < 100; i++) {
      got = await seen(page, name);
      if (JSON.stringify(got) === JSON.stringify(want)) break;
      await page.waitForTimeout(50);
    }
    assert.deepEqual(got, want);
  }
};
const kid = (palette, fed = 3) => ({ name: 'K' + palette, palette, stage: fed < 3 ? 'baby' : 'grown', fed });

try {
  const [a, b, c] = await Promise.all([
    player('Rubi', 'fox', 'red', 'sand', [kid('red'), kid('sand', 1)]),
    player('Luna', 'wolf', 'grey', 'grey', [kid('grey')]),
    player('Taps', 'fox', 'sand', null, []),
  ]);
  await a.evaluate(() => __game.coop.host());
  const code = await a.evaluate(() => __game.coop.code);
  for (const p of [b, c]) await p.evaluate((code) => __game.coop.join(code), code);
  for (const p of [a, b, c]) await p.waitForFunction(() => __game.coop.foxes().length === 2);
  // Alle nah zusammen und in Sichtweite der Höhle
  for (const [i, p] of [a, b, c].entries()) {
    await p.evaluate((i) => {
      const g = __game, cave = g.world.caves[0];
      g.player.pos.set(cave.denX + i * 3 - 3, 0, cave.denZ + 6);
      g.pack.forEach((m) => g.teleportNearPlayer(m));
    }, i);
  }
  const wolf = await b.evaluate(() => [__game.pack[0].data.palette, __game.pack[1].data.palette]);
  const rubi = [['0', 'fox', 'sand', 0, true], ['1', 'fox', 'red', 0, true], ['b0', 'fox', 'sand', 0, true]];
  await expectSeen([b, c], 'Rubi', rubi);
  await expectSeen([a, c], 'Luna', [['0', 'wolf', wolf[0], 0, true], ['1', 'wolf', wolf[1], 0, true]]);
  await expectSeen([a, b], 'Taps', []);
  assert.match(await c.textContent('#invite-players'), /Rubi \(🐾 3\/3, 🍼 1\)/);
  assert.match(await c.textContent('#invite-players'), /Luna \(🐾 3\/3\)/);
  // Die Mitglieder bleiben auch ohne Positionsmeldung beim Mitspieler
  await c.waitForTimeout(1500);
  assert.ok(await c.evaluate(() => [...__game.coop.peers.values()].every((p) => [...p.pack.members.values()]
    .every((m) => m.slot === null || m.dist(p.fox) < 8))));
  console.log('✅ Drei Spieler sehen dieselben Familien mit Tierart und Fellfarbe');
  if (SHOTS) {
    await c.evaluate(() => { const r = __game.renderer; r.render = r.realRender; });
    await c.waitForTimeout(1500);
    await c.screenshot({ path: `${SHOTS}/familien.png` });
    await c.evaluate(() => { __game.renderer.render = () => {}; });
  }

  // Erschöpftes Junges verschwindet überall und zählt beim Gastgeber nicht mehr im Kampf
  await b.evaluate(() => {
    const g = __game, boss = g.bosses[0];
    g.player.pos.copy(boss.pos);
    g.player.pos.z += 12;
    g.player.invuln = 1e9;
    for (const m of g.pack) { m.invuln = 1e9; m.pos.copy(g.player.pos); }
  });
  const fighters = () => a.evaluate(() => {
    const p = [...__game.coop.peers.values()].find((p) => p.info.name === 'Luna');
    return [...p.team].filter(([, t]) => !t.down).map(([slot]) => slot).sort();
  });
  await a.waitForFunction(() => [...__game.coop.peers.values()].some((p) => [...p.team.values()].filter((t) => !t.down).length === 3));
  // Nur der Gastgeber beginnt den Kampf, danach kämpft Lunas Familie allein weiter
  await a.evaluate(() => { const g = __game, k = g.bosses[0]; g.player.invuln = 1e9; g.player.pos.set(k.pos.x + 9, k.pos.y, k.pos.z); });
  await a.waitForFunction(() => __game.bosses[0].engaged);
  await a.evaluate(() => { __game.player.pos.set(0, 1, 3); });
  // Der Partner beißt allein: Schaden gilt für alle, der Biss ist bei allen sichtbar
  const bitesBefore = await c.evaluate(() => [...__game.coop.peers.values()].find((p) => p.info.name === 'Luna').pack.members.get(0).biteCount);
  await a.evaluate(() => { __game.bosses[0].nextAtk = 1e9; });
  await b.evaluate(() => { __game.packTarget = __game.bosses[0]; });
  await a.waitForFunction(() => __game.bosses[0].hp < __game.bosses[0].maxHp);
  await c.waitForFunction((n) => [...__game.coop.peers.values()].find((p) => p.info.name === 'Luna').pack.members.get(0).biteCount > n, bitesBefore);
  await c.waitForFunction(() => __game.bosses[0].hp < __game.bosses[0].maxHp);
  console.log('✅ Bisse der Familie sind bei allen sichtbar und schaden dem gemeinsamen König');

  // Kombo mit Gefahrenzonen: Gäste sehen beide Schläge und melden den richtigen Schaden
  await b.evaluate(() => {
    const g = __game;
    window.__casts = [];
    window.__hurt = [];
    const boss = g.bosses[0], announce = boss.announce, impact = boss.showImpact;
    boss.announce = function (key, time) { __casts.push(key); announce.call(this, key, time); };
    boss.showImpact = function (key, zone) { __casts.push('!' + key); impact.call(this, key, zone); };
    const hit = g.player.takeHit;
    g.player.takeHit = function (n, from) { __hurt.push(n); return hit.call(this, n, from); };
  });
  const dmg = await a.evaluate(() => { const k = __game.bosses[0]; k.cast('pawLeft'); return k.dmg; });
  await b.waitForFunction(() => __casts.length >= 4);
  assert.deepEqual(await b.evaluate(() => __casts), ['pawLeft', '!pawLeft', 'pawRight', '!pawRight']);
  await b.evaluate(() => { const g = __game, k = g.bosses[0]; g.player.pos.set(k.pos.x + 2, k.pos.y, k.pos.z); });
  await a.waitForTimeout(500);
  await a.evaluate(() => { const k = __game.bosses[0]; k.nextAtk = 1e9; k.cast('shell'); });
  await b.waitForFunction((n) => __hurt.includes(n), dmg * 2);
  await a.evaluate(() => { __game.bosses[0].nextAtk = 1e9; });
  await b.evaluate(() => { const g = __game, k = g.bosses[0]; g.player.pos.set(k.pos.x, k.pos.y, k.pos.z + 12); });
  console.log('✅ Gäste sehen Gefahrenzonen und Folgeangriffe und werden davon getroffen');

  // Schwer verletzte Tiere tragen bei allen das Symbol
  await b.evaluate(() => { const m = __game.pack[0]; m.hp = m.maxHp * 0.3; });
  const marked = () => [...__game.coop.peers.values()].find((p) => p.info.name === 'Luna').pack.members.get(0).hurtMarker?.visible;
  for (const p of [a, c]) await p.waitForFunction(marked);
  await b.evaluate(() => { const g = __game; g.s.food = 1; g.player.hp = g.player.maxHp; g.eatT = 0; g.eat(); });
  for (const p of [a, c]) await p.waitForFunction(`!(${marked})()`);
  console.log('✅ Verletzt-Symbol und Heilung sind bei allen sichtbar');

  await b.evaluate(() => { const m = __game.pack[1]; m.invuln = 0; m.takeHit(1e6, __game.bosses[0]); });
  const states = async (page) => (await seen(page, 'Luna')).map((m) => m[3]);
  for (const p of [a, c]) {
    await p.waitForFunction(() => [...__game.coop.peers.values()].find((p) => p.info.name === 'Luna').pack.members.get(1).memberState === 2);
    assert.deepEqual(await states(p), [0, 2]);
    // Es rennt erst noch aus dem Bild
    await p.waitForFunction(() => !([...__game.coop.peers.values()].find((p) => p.info.name === 'Luna').pack.members.get(1).root.visible));
    assert.match(await p.textContent('#invite-players'), /Luna \(🐾 2\/3\)/);
  }
  assert.deepEqual(await fighters(), [-1, 0]);
  // Auch eine gefälschte Meldung lässt das ruhende Junge nicht mitkämpfen
  assert.deepEqual(await a.evaluate(() => {
    const c = __game.coop, [id, p] = [...c.peers].find(([, p]) => p.info.name === 'Luna');
    const { x, z } = p.fox.pos;
    c.onState([x, 0, z, 0, 0, 0, 0, p.info.avatar, [[1, x, z, 0, 0, 100], [6, x, z, 0, 0, 100], 'x']], id);
    return [...p.fight.keys()];
  }), []);
  await b.evaluate(() => { __game.recoverMember(__game.pack[1]); });
  for (const p of [a, c]) await p.waitForFunction(() => [...__game.coop.peers.values()].find((p) => p.info.name === 'Luna').pack.members.get(1).memberState === 0);
  console.log('✅ Erschöpfung und Erholung gelten bei allen, auch im Kampf');

  // Zwei große Familien sind nur zwei Spieler. Taps kommt als dritter hinzu.
  await a.evaluate(() => {
    const g = __game, k = g.bosses[0];
    k.clearWarning();
    k.pos.set(k.arena.x, k.arena.h, k.arena.z);
    k.knock.set(0, 0, 0);
    Object.assign(k, { hp: k.maxHp, state: 'recover', stateT: 100, engaged: true });
    g.player.pos.set(k.arena.x + 9, k.arena.h, k.arena.z);
  });
  await b.evaluate(() => {
    const k = __game.bosses[0];
    __game.player.pos.set(k.arena.x - 9, k.arena.h, k.arena.z);
  });
  await a.waitForFunction(() => [...__game.coop.peers.values()].some(p => Math.abs(p.team.get(-1)?.pos.x - (__game.bosses[0].arena.x - 9)) < 0.1));
  assert.equal(await a.evaluate(() => __game.bosses[0].teamBonus), false);
  await c.evaluate(() => {
    const k = __game.bosses[0];
    __game.player.pos.set(k.arena.x, k.arena.h, k.arena.z + 1);
  });
  for (const page of [a, b, c]) {
    await page.waitForFunction(() => __game.bosses[0].teamBonus && document.querySelector('#bossbar .title').textContent.includes('150 %'));
    assert.equal(await page.textContent('.marker.team-bonus'), '!!!');
  }
  await c.click('#btn-menu');
  await a.waitForFunction(() => !__game.bosses[0].teamBonus);
  await c.keyboard.press('Escape');
  await a.waitForFunction(() => __game.bosses[0].teamBonus);
  // Verspätete Bisse eines Gastes prüfen, auch wenn der Partner direkt am König steht.
  assert.deepEqual(await a.evaluate(() => {
    const g = __game, k = g.bosses[0], sync = g.coop.bossSync;
    const [id, peer] = [...g.coop.peers].find(([, p]) => p.info.name === 'Luna');
    const partner = peer.team.get(0), player = peer.team.get(-1);
    const old = [partner.pos, player.pos, k.state, partner.nextBite];
    const bite = () => {
      const before = k.hp;
      partner.nextBite = 0;
      sync.receiveHit({ index: 0, avatar: peer.info.avatar, slot: 0 }, id);
      return before - k.hp;
    };
    partner.pos = k.pos;
    const far = bite();
    player.pos = k.pos;
    k.state = 'windCharge';
    const warning = bite();
    [partner.pos, player.pos, k.state, partner.nextBite] = old;
    return [far, warning];
  }), [0, 0]);
  const hp = await a.evaluate(() => {
    const k = __game.bosses[0];
    k.takeHit(10, __game.player);
    return k.hp;
  });
  assert.equal(hp, await a.evaluate(() => __game.bosses[0].maxHp - 15));
  const pounce = await c.evaluate(() => {
    const g = __game;
    g.playerPounceLand(g.bosses[0]);
    return Math.round(g.player.dmg * g.player.stats.pounce);
  });
  for (const page of [a, b, c]) await page.waitForFunction(want => __game.bosses[0].hp === want, hp - pounce * 1.5);
  await c.evaluate(() => {
    const cave = __game.world.caves[0];
    __game.player.pos.set(cave.denX, cave.h, cave.denZ + 6);
  });
  for (const page of [a, b, c]) await page.waitForFunction(() => !__game.bosses[0].teamBonus && !document.querySelector('.marker.team-bonus'));
  assert.equal(await a.evaluate(() => {
    const k = __game.bosses[0], before = k.hp;
    k.takeHit(10, __game.player);
    return before - k.hp;
  }), 10);
  console.log('✅ Drei Spieler in derselben Arena aktivieren !!! und genau 150 % Schaden für Gastgeber und Gäste');

  // Baby wird groß, neue Zahl überall. Danach verlässt der Gast den Raum.
  await a.evaluate(() => { const g = __game; g.s.food = 9; while (g.babies.length) g.feedBaby(g.babies[0]); });
  for (const p of [b, c]) {
    await p.waitForFunction(() => { const m = [...__game.coop.peers.values()].find((p) => p.info.name === 'Rubi').pack.members; return m.size === 3 && m.has(2); });
  }
  // Zwei Familien teilen sich denselben Höhlenplatz. Der Zuschauer sieht
  // genau ein Nest, die schlafenden Spieler jeweils ihre eigene Familie.
  await Promise.all([a, b].map(page => page.evaluate(() => {
    const g = __game;
    g.player.pos.copy(g.world.nestMesh.position);
    g.engagedBoss = null;
    g.sleep();
  })));
  for (const page of [a, b, c]) {
    await page.waitForFunction(() => {
      const g = __game;
      const beds = [...g.coop.peers.values()].map(peer => peer.pack.bedtime).filter(Boolean);
      return beds.length + Number(!!g.bedtime) === 2 && beds.every(b => b.elapsed > 1.6);
    });
    assert.deepEqual(await page.evaluate(() => {
      const g = __game;
      const nests = g.world.group.children.filter(m => m.geometry === g.world.nestGeo && m.visible);
      return [nests.length, g.world.nestMesh.visible];
    }), [1, page !== c]);
  }
  await c.waitForFunction(() => __game.world.nestMesh.visible && [...__game.coop.peers.values()].every(p => !p.pack.bedtime));
  console.log('✅ Familien teilen sich eine Höhle ohne doppelte Nester');
  const before = await c.evaluate(() => __game.scene.children.length);
  await b.evaluate(() => __game.coop.leave());
  await c.waitForFunction(() => __game.coop.familyMembers().length === 4);
  assert.ok(await c.evaluate(() => __game.scene.children.length) <= before - 3);
  await a.evaluate(() => __game.coop.leave());
  await c.waitForFunction(() => !__game.coop.active && __game.coop.familyMembers().length === 0);
  assert.deepEqual(errors, []);
  console.log('✅ Heranwachsen und Verlassen räumen überall richtig auf');
} finally {
  await browser.close();
}
