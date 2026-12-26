// Anzeige: Texte bei der Jagd, Warteschlange der Meldungen, nichts überdeckt sich, Knöpfe groß genug. Läuft ohne Internet.
// python3 -m http.server 3000
// node tools/ui_test.mjs [http://127.0.0.1:3000/] [Ordner-für-Bilder]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
const shots = process.argv[3];
const touch = { hasTouch: true, isMobile: true };
const SCREENS = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phone: { viewport: { width: 812, height: 375 }, ...touch },
  small: { viewport: { width: 667, height: 320 }, ...touch },
  portrait: { viewport: { width: 390, height: 844 }, ...touch },
  tablet: { viewport: { width: 1180, height: 820 }, ...touch },
};

async function check(name, options) {
  const page = await (await browser.newContext(options)).newPage();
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
  await page.waitForFunction(() => window.__game?.world?.minimap, null, { timeout: 90000, polling: 200 });
  const hunt = await page.evaluate(async () => {
    const g = __game, render = g.renderer.render;
    document.body.classList.add('allow-portrait');
    g.renderer.render = () => {};
    step(1);
    document.getElementById('btn-new').click();
    while (g.mode !== 'create') await new Promise((f) => setTimeout(f, 50));
    document.getElementById('btn-start').click();
    const emptyPack = document.getElementById('pack-panel').classList.contains('hidden');
    const s = JSON.parse(JSON.stringify(g.s));
    const { xpForLevel } = await import('/src/data.js');
    Object.assign(s, { level: 6, xp: 0, partner: { name: 'Luna', palette: 'sand', level: 2, xp: xpForLevel(2) - 1 },
      kids: [1, 2, 3].map((k) => ({ name: 'Kiro' + k, palette: 'red', stage: 'grown', fed: 3, level: 2, xp: xpForLevel(2) - 1 })) });
    s.stats.caught.mouse = 4;
    g.loadFamily(s);
    g.ui.refreshAll();
    g.checkQuests();
    step(10);
    const p = g.player, out = { emptyPack, most: 0, over: [], seen: new Set() };
    p.control = function () { this.vel.set(0, 0, 0); };
    const look = (n) => {
      while (n--) {
        step(1);
        const all = [...document.querySelectorAll('.floater')].map((e) => ({ text: e.textContent, x: e.style.transform, r: e.getBoundingClientRect() }));
        out.most = Math.max(out.most, all.length);
        for (const a of all) out.seen.add(a.text);
        for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) {
          const a = all[i].r, b = all[j].r;
          // Beim Aufploppen sind die Texte kurz etwas größer
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 8 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.over.push([all[i].text, all[j].text]);
        }
      }
    };
    // Drei Tiere kurz nacheinander: das Rudel beißt mit, der Spieler springt überraschend dazu
    const prey = ['mouse', 'rabbit', 'rabbit'].map((key, i) => {
      const c = g.wild.filter((w) => w.key === key)[i] || g.wild[i];
      c.think = () => {};
      c.vel.set(0, 0, 0);
      c.pos.set(p.pos.x + Math.sin(p.heading + (i - 1) * 0.6) * 1.8, p.pos.y, p.pos.z + Math.cos(p.heading + (i - 1) * 0.6) * 1.8);
      c.hp = 1000;
      return c;
    });
    for (const c of prey) {
      for (const m of g.pack) { if (c.alive) c.takeHit(4, m); look(2); }
      if (!c.alive) continue;
      c.hp = 1;
      p.sneakPounce = p.pouncing = true;
      g.playerPounceLand(c);
      p.sneakPounce = p.pouncing = false;
      look(9);
    }
    out.packUp = document.querySelectorAll('.pk-up').length;
    look(90);
    out.seen = [...out.seen];
    out.packBar = [...document.querySelectorAll('.pk')].length;
    g.renderer.render = render;
    return out;
  });
  const shot = (what) => shots && page.screenshot({ path: `${shots}/${name}-${what}.png` });

  // Warteschlange: nie zwei zugleich, nichts doppelt, Warnungen zuerst, nichts geht verloren
  const queue = await page.evaluate(async () => {
    const ui = __game.ui, order = [], wait = (ms) => new Promise((f) => setTimeout(f, ms));
    let most = 0;
    ui.clearToasts();
    const real = performance.now.bind(performance);
    const t0 = real();
    performance.now = () => t0 + (real() - t0) * 20; // schneller lesen
    const timeout = window.setTimeout;
    window.setTimeout = (f, ms, ...a) => timeout(f, ms / 20, ...a);
    ui.toast('Tipp', 'tip'); ui.toast('Aufgabe', 'big'); ui.toast('Aufgabe', 'big');
    ui.levelUp(7); ui.levelUp(8); ui.toast('Achtung', 'warn');
    for (let i = 0; i < 400 && (ui.toastNow || ui.toastQueue.length); i++) {
      const now = document.querySelectorAll('.toast:not(.out)');
      most = Math.max(most, now.length);
      if (now[0] && order.at(-1) !== now[0].textContent) order.push(now[0].textContent);
      await new Promise((f) => timeout(f, 5));
    }
    window.setTimeout = timeout;
    delete performance.now;
    return { order, most };
  });

  // Schwieriger Fall: König, lange Warnung, Gebietsname, Hinweis und gemeinsames Spiel zugleich
  const layout = await page.evaluate(async () => {
    const ui = __game.ui, $ = (id) => document.getElementById(id);
    step(1);
    ui.clearToasts();
    ui.bossBar(__game.bosses[5]);
    ui.toast('⚠️ Spezialangriff! Die leuchtende Fläche reicht über den Steinkreis hinaus. Bring dein Rudel in Sicherheit!', 'warn');
    ui.banner('👑 Moospanzer', 'Hüter des Gartens');
    ui.prompt('<span class="act" data-act="interact"><b>E</b> 💔 Rudel heilen (3 verletzt, 🍖 12)</span>');
    $('coop-hud').classList.remove('hidden');
    $('coop-code').textContent = 'ABCD';
    $('coop-count').textContent = '3/4';
    // Einblendungen in ihre Ruhelage bringen, unabhängig vom Tempo des Rechners
    for (const e of [$('banner'), $('toasts').firstChild, $('hud-left')]) for (const an of e.getAnimations()) { an.pause(); an.currentTime = 1500; }
    await new Promise((f) => setTimeout(f, 100));
    const isTouch = document.body.classList.contains('touch');
    const ids = ['hud-left', 'quest-tracker', 'minimap-wrap', 'btn-menu', 'btn-quests-m', 'coop-hud', 'bossbar', 'toasts', 'banner', 'prompt', 'pack-panel', ...(isTouch ? ['t-stick', 't-bite', 't-jump', 't-use', 't-sneak'] : [])];
    const box = (id) => (id === 'toasts' ? $(id).firstChild : $(id)).getBoundingClientRect();
    const boxes = ids.map((id) => [id, box(id)]).filter(([, r]) => r.width);
    const over = [], outside = [];
    boxes.forEach(([a, r], i) => {
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) outside.push(a);
      for (const [b, q] of boxes.slice(0, i)) if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1) over.push([a, b]);
    });
    // Ständig sichtbare Fläche in Prozent des Bildschirms
    const always = ['hud-left', 'quest-tracker', 'minimap-wrap', 'btn-menu', 'btn-quests-m', 'pack-panel'];
    const area = boxes.filter(([id]) => always.includes(id)).reduce((a, [, r]) => a + r.width * r.height, 0) / innerWidth / innerHeight * 100;
    // Trefferfläche der Knöpfe: 21 Pixel neben der Mitte muss noch derselbe Knopf reagieren
    const missed = [];
    for (const id of isTouch ? ['btn-menu', 'btn-quests-m', 't-bite', 't-jump', 't-use', 't-sneak'] : ['btn-menu', 'btn-quests-m']) {
      const r = $(id).getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, d = isTouch ? 21 : 18;
      if (![[d, 0], [-d, 0], [0, d], [0, -d]].every(([dx, dy]) => document.elementFromPoint(x + dx, y + dy)?.closest('button')?.id === id)) missed.push(id);
    }
    return { over, outside, area: +area.toFixed(1), missed };
  });
  await shot('koenig');
  await page.close();

  const say = (x) => `${name}: ${JSON.stringify(x)}`;
  assert.deepEqual(errors, [], say(errors));
  assert.ok(hunt.emptyPack, say('Leere Rudelleiste ist sichtbar'));
  assert.equal(hunt.packBar, 5, say(hunt.packBar)); // Partner, drei Junge, ein freier Platz
  assert.ok(hunt.packUp >= 1, say('Neues Level fehlt in der Rudelleiste'));
  assert.deepEqual(hunt.over, [], say(hunt.over));
  assert.ok(hunt.most <= 5, say([hunt.most, hunt.seen]));
  assert.ok(hunt.seen.some((x) => /^(Überraschung|Gefangen)! \+\d+ EP$/.test(x)) && hunt.seen.some((x) => /^[23]× gefangen! \+\d+ EP$/.test(x)), say(hunt.seen));
  assert.equal(queue.most, 1, say(queue));
  assert.deepEqual(queue.order, ['Tipp', 'Achtung', 'Tipp', 'Aufgabe', '⭐ Level 8! Du bist stärker geworden.'].slice(queue.order[0] === 'Tipp' ? 0 : 1), say(queue));
  assert.deepEqual(layout.over, [], say(layout.over));
  assert.deepEqual(layout.outside, [], say(layout.outside));
  assert.deepEqual(layout.missed, [], say(layout.missed));
  return `${name} ${layout.area} %, höchstens ${hunt.most} Texte`;
}

try {
  // Zwei zugleich, damit es auch auf kleinen Rechnern sauber läuft
  const todo = Object.entries(SCREENS), done = [], failed = [];
  await Promise.all([0, 1].map(async () => {
    for (let job; (job = todo.shift());) await check(...job).then((x) => done.push(x), (e) => failed.push(e.message));
  }));
  for (const f of failed) console.log('❌ ' + f);
  assert.equal(failed.length, 0);
  console.log('✅ Jagd ohne überlappende Texte, Meldungen einzeln, Warnungen zuerst');
  console.log(`✅ Nichts überdeckt sich, alle Knöpfe gut zu treffen. Dauerhaft bedeckt: ${done.join(' · ')}`);
} finally { await browser.close(); }
