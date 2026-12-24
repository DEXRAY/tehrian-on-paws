// Gemeinsames Spiel mit Mitspielern, Emotes, gemeinsamer Tageszeit und Königen.
// Jeder steuert seinen eigenen Fuchs und schickt seine Position an die anderen.
import { BossSync } from './boss-sync.js';
import { LootSync } from './loot-sync.js';
import { RemoteFamily, describeFamily, describeFight, readFamily, readFight } from './coop-family.js';
import { Creature, isHurt } from './entities.js';
import { PLAYABLE } from './data.js';
import { MAX_NAME_LENGTH } from './families.js';
import { Net, makeRoomCode } from './net.js';
import { BUILD } from './version.js';
import { angleDiff } from './util.js';

export const MAX_PLAYERS = 4;
export const EMOTES = ['👋', '❤️', '😄', '🎉'];
const SEND_HZ = 12;
const INTERP_DELAY = 0.15; // Sekunden: so weit hinter dem Empfang wird gezeichnet (weiche Bewegung)
const STALE = 8; // Sekunden ohne Nachricht: Mitspieler ausblenden
const F_AIR = 1, F_CROUCH = 2, F_DOWN = 4, F_TIRED = 8, F_PAUSED = 16;
const HURT_SHIFT = 5; // ab hier je ein Bit für schwer verletzte Tiere: Spieler, Partner, Junge 1..6

const r2 = (v) => Math.round(v * 100) / 100;

// Ein Mitspieler in der eigenen Welt: wird nur angezeigt, nicht simuliert
class RemoteFox extends Creature {
  constructor(game, info, x, z) {
    super(game, {
      kind: 'remote', key: info.species, def: PLAYABLE[info.species], colors: info.colors,
      x, z, name: info.name, home: 0,
    });
    this.radius = 0.38 * this.def.size;
    this.snaps = [];
    this.bites = 0;
    this.tag = game.overlay.marker(info.name, 'nametag');
    this.tag.target = this;
    this.tag.offset = 0.15;
  }

  setName(name) {
    this.name = name;
    this.tag.el.textContent = name;
  }

  push(snap) {
    this.snaps.push(snap);
    if (this.snaps.length > 30) this.snaps.shift();
  }

  // Zustand zur Zeit t (lokale Uhr) aus den empfangenen Schnappschüssen
  sample(t) {
    const S = this.snaps;
    if (!S.length) return;
    let a = S[0], b = null;
    for (let i = S.length - 1; i >= 0; i--) {
      if (S[i].t <= t) { a = S[i]; b = S[i + 1] || null; break; }
    }
    if (b) {
      const k = (t - a.t) / Math.max(1e-3, b.t - a.t);
      this.pos.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
      this.heading = a.h + angleDiff(a.h, b.h) * k;
    } else {
      // nichts Neueres: kurz weiterlaufen lassen, dann stehen bleiben
      const dt = Math.min(0.25, t - a.t);
      this.pos.set(a.x + Math.sin(a.h) * a.v * dt, a.y, a.z + Math.cos(a.h) * a.v * dt);
      this.heading = a.h;
    }
    const s = b || a;
    this.speedNow = a.v;
    this.air = !!(s.f & F_AIR);
    this.crouch = !!(s.f & F_CROUCH);
    this.down = !!(s.f & F_DOWN);
    this.tired = s.f & F_TIRED ? 1 : 0;
    if (s.b !== this.bites) { this.bites = s.b; this.startAttack(); }
  }

  remove() {
    this.game.overlay.removeMarker(this.tag);
    super.remove();
  }
}

export class Coop {
  constructor(game) {
    this.game = game;
    this.net = new Net();
    this.bossSync = new BossSync(this);
    this.loot = new LootSync(this);
    this.active = false;
    this.isHost = false;
    this.code = null;
    this.peers = new Map(); // peerId -> { info, fox, last, team, pack, fight }
    this.hostId = null;
    this.hostTime = null; // { frac, at }
    this.sendT = 0;
    this.timeT = 0;
    this.clock = 0;
    this.bites = 0;
    this.rev = 0; // laufende Nummer der eigenen Vorstellung
    this.sentStatus = '';
    this.waitT = 0;
    this.onChange = null; // UI aktualisieren
    const n = this.net;
    n.onPeerJoin = (id) => this.sendHello(id);
    n.onPeerLeave = (id) => this.dropPeer(id, true);
    n.on('hi', (d, id) => this.onHello(d, id));
    n.on('st', (d, id) => this.onState(d, id));
    n.on('tm', (d, id) => this.onTime(d, id));
    n.on('em', (d, id) => this.onEmote(d, id));
    n.on('full', (d, id) => this.onFull(id));
    n.on('ver', (d, id) => this.onVersion(d, id));
  }

  get count() { return 1 + [...this.peers.values()].filter((p) => p.fox).length; }

  async host() {
    this.code = makeRoomCode();
    this.isHost = true;
    await this.start();
  }

  async join(code) {
    this.code = code;
    this.isHost = false;
    await this.start();
  }

  async start() {
    this.game.enterRoom();
    this.active = true;
    this.avatar = 1;
    this.bossSync.reset();
    this.waitWarned = false;
    this.versionWarned = false;
    this.hostId = null;
    this.hostTime = null;
    this.waitT = 0;
    this.sentStatus = '';
    this.changed();
    try {
      await this.net.join(this.code);
    } catch (e) {
      console.error(e);
      await this.leave();
      this.game.ui.toast('Gemeinsames Spiel konnte nicht starten. Bist du online?', 'warn');
      return false;
    }
    return true;
  }

  async leave() {
    if (!this.active) return;
    this.active = false;
    for (const id of [...this.peers.keys()]) this.dropPeer(id, false);
    this.code = null;
    this.game.exitRoom();
    this.changed();
    await this.net.leave();
  }

  changed() {
    if (this.onChange) this.onChange();
  }

  // ---------------------------------------------------------------------------
  // Nachrichten
  // ---------------------------------------------------------------------------
  familyChanged() {
    this.avatar++;
    this.sentStatus = this.status();
    this.sendT = 0;
    this.sendHello();
  }

  // Ändert sich davon etwas, erfahren es alle Mitspieler
  status() {
    return JSON.stringify([this.game.s.level, describeFamily(this.game)]);
  }

  myInfo() {
    const s = this.game.s;
    return {
      v: BUILD, rev: ++this.rev, avatar: this.avatar, host: this.isHost, name: s.name,
      species: s.species, palette: s.palette, level: s.level, family: describeFamily(this.game),
    };
  }

  sendHello(target) {
    if (!this.active || !this.game.s) return;
    this.net.send('hi', this.myInfo(), target);
    if (target && this.peers.has(target)) this.loot.greet(target);
    if (this.isHost && target && this.peers.has(target)) {
      this.sendTime(target);
      this.bossSync.send(target);
    }
  }

  onHello(d, id) {
    if (!this.active || !d || typeof d !== 'object') return;
    if (d.v !== BUILD) {
      this.net.send('ver', { v: BUILD }, id);
      this.versionHint(d.v);
      return;
    }
    if (!Object.hasOwn(PLAYABLE, d.species) || !Number.isSafeInteger(d.avatar) || !Number.isSafeInteger(d.rev)
      || !Number.isInteger(d.level) || d.level < 1 || d.level > 10000) return;
    if (d.host && (this.isHost || (this.hostId && this.hostId !== id))) return;
    let p = this.peers.get(id);
    if (!p && this.isHost && this.peers.size + 1 >= MAX_PLAYERS) { this.net.send('full', 1, id); return; }
    const name = String(d.name || PLAYABLE[d.species].name).slice(0, MAX_NAME_LENGTH);
    if (p && (d.avatar < p.info.avatar || d.rev <= p.info.rev)) return;
    const info = {
      name, rev: d.rev, avatar: d.avatar, species: d.species, palette: String(d.palette || ''), level: d.level | 0, host: !!d.host,
      family: readFamily(d.family, this.game.world.caves),
    };
    if (info.host && !this.isHost) this.hostId = id;
    if (!p) {
      p = { info, fox: null, last: this.clock, team: new Map(), pack: new RemoteFamily(this.game), fight: new Map() };
      this.peers.set(id, p);
      // Beim ersten Kontakt auch selbst vorstellen (falls der andere uns noch nicht kennt)
      this.sendHello(id);
      this.game.ui.toast(`🐾 ${name} ist da!`, 'big');
      this.game.audio.play('heart');
    }
    const look = p.info.avatar !== info.avatar || p.info.species !== info.species || p.info.palette !== info.palette;
    p.info = info;
    if (look) {
      p.team.clear();
      p.fight.clear();
      p.pack.remove();
      if (p.fox) { p.fox.remove(); p.fox = null; }
    }
    if (p.fox) {
      p.fox.setName(name);
      p.pack.sync(info.species, info.family, p.fox);
    }
    this.changed();
  }

  onState(d, id) {
    const p = this.peers.get(id);
    if (!this.active || !p || !Array.isArray(d) || d.length < 7) return;
    const [x, y, z, h, v, f, b, avatar, pack] = d;
    if (avatar !== p.info.avatar || ![x, y, z, h, v].every(n => Number.isFinite(n) && Math.abs(n) < 10000)) return;
    p.fight = readFight(pack, p.info.family, x, z);
    if (this.isHost) this.bossSync.updateTeam(id, p, x, z, f & F_DOWN, f & F_PAUSED);
    if (!p.fox) {
      p.fox = new RemoteFox(this.game, { ...p.info, colors: this.game.paletteColors(p.info.species, p.info.palette) }, x, z);
      p.fox.bites = b;
      p.fox.pos.y = y;
      p.pack.sync(p.info.species, p.info.family, p.fox);
      this.changed();
    }
    p.hurt = f >> HURT_SHIFT;
    p.last = this.clock;
    p.fox.push({ t: this.clock, x, y, z, h, v, f, b });
  }

  onTime(d, id) {
    if (!this.fromHost(id) || !d || !Number.isFinite(d.t)) return;
    this.hostTime = { frac: d.t, at: this.clock };
  }

  sendTime(target) {
    const s = this.game.s;
    if (s) this.net.send('tm', { t: s.time % 1 }, target);
  }

  onEmote(d, id) {
    const p = this.peers.get(id);
    const e = EMOTES[d | 0];
    if (!p || !p.fox || !e) return;
    this.floatEmote(p.fox, e);
    if (p.fox.dist(this.game.player) < 30) this.game.audio.play('pickup');
  }

  onFull() {
    if (this.isHost) return;
    this.game.ui.toast('Der Raum ist schon voll (4 Spieler).', 'warn');
    this.leave();
  }

  onVersion(d) {
    this.versionHint(d && d.v);
  }

  versionHint(other) {
    if (this.versionWarned) return;
    this.versionWarned = true;
    const newer = String(other || '') > BUILD;
    this.game.ui.toast(newer
      ? 'Ein Mitspieler hat eine neuere Spielversion. Speichere und lade das Spiel neu, dann klappt es.'
      : 'Ein Mitspieler hat eine ältere Spielversion. Er muss das Spiel neu laden.', 'warn');
  }

  emote(i) {
    const e = EMOTES[i];
    if (!e || !this.game.player) return;
    this.floatEmote(this.game.player, e);
    if (this.active) this.net.send('em', i);
  }

  floatEmote(c, e) {
    this.game.overlay.float(e, c.pos.x, c.pos.y + c.rig.height + 0.9, c.pos.z, 'emote');
  }

  dropPeer(id, announce) {
    const p = this.peers.get(id);
    if (!p) return;
    if (p.fox) p.fox.remove();
    p.pack.remove();
    this.peers.delete(id);
    if (id === this.hostId) {
      this.hostId = null;
      this.hostTime = null;
      if (announce) {
        this.leave();
        this.game.ui.toast('Der Gastgeber hat das Spiel verlassen. Du spielst in deiner eigenen Welt weiter.', 'warn');
      }
    } else if (announce) this.game.ui.toast(`${p.info.name} ist gegangen.`, 'tip');
    this.changed();
  }

  // ---------------------------------------------------------------------------
  // Jedes Bild
  // ---------------------------------------------------------------------------
  update(dt) {
    if (!this.active) return;
    this.clock += dt;
    const g = this.game, me = g.player;
    if (!me) return;

    // eigene Position senden
    this.sendT -= dt;
    if (this.sendT <= 0 && this.peers.size) {
      this.sendT = 1 / SEND_HZ;
      if (me.atkT > 0.2 && !this.atkSent) { this.bites++; this.atkSent = true; }
      if (me.atkT <= 0) this.atkSent = false;
      const f = (me.air ? F_AIR : 0) | (me.crouch ? F_CROUCH : 0) | (me.down ? F_DOWN : 0)
        | (me.tired > 0.6 ? F_TIRED : 0) | (g.ui.isBlocking() ? F_PAUSED : 0)
        | [me, ...g.pack].reduce((bits, m) => bits | (isHurt(m) ? 1 << (HURT_SHIFT + (m === me ? 0 : m.slot + 1)) : 0), 0);
      // Zuerst die Familie melden: Neue Mitglieder dürfen erst danach mitkämpfen.
      const status = this.status();
      if (status !== this.sentStatus) {
        this.sentStatus = status;
        this.sendHello();
      }
      this.net.send('st', [r2(me.pos.x), r2(me.pos.y), r2(me.pos.z), r2(me.heading), r2(me.speedNow), f, this.bites, this.avatar, describeFight(g)]);
      if (this.isHost) this.bossSync.send();
    }

    // Tageszeit: Gastgeber gibt sie vor
    if (this.isHost) {
      this.timeT -= dt;
      if (this.timeT <= 0 && this.peers.size) { this.timeT = 2; this.sendTime(); }
    } else if (this.hostTime && g.s) {
      const want = (this.hostTime.frac + (this.clock - this.hostTime.at) / g.dayLen) % 1;
      let t = Math.floor(g.s.time) + want;
      if (t < g.s.time - 0.5) t += 1;
      else if (t > g.s.time + 0.5) t -= 1;
      g.s.time = t;
    } else if (!this.hostId) {
      this.waitT += dt;
      if (this.waitT > 20 && !this.waitWarned) {
        this.waitWarned = true;
        g.ui.toast(`Im Raum ${this.code} ist noch niemand. Stimmt der Code? Ihr braucht beide Internet.`, 'warn');
      }
    }

    // Mitspieler zeichnen
    const t = this.clock - INTERP_DELAY;
    // Bei gleichzeitigem Schlafen in derselben Höhle gehört die Nahaufnahme
    // der eigenen Familie. Nie mehrere Nester übereinander zeichnen.
    const occupied = new Set();
    if (g.bedtime) occupied.add(g.bedtime.cave.id);
    if (g.world.nestMesh) g.world.nestMesh.visible = true;
    for (const p of this.peers.values()) {
      const fox = p.fox;
      if (!fox) continue;
      const stale = this.clock - p.last > STALE;
      fox.sample(t);
      const d = fox.dist(me);
      fox.root.visible = !stale && d < g.viewR;
      fox.tag.visible = fox.root.visible;
      if (p.pack.bedtime) {
        const den = p.pack.bedtime.cave.id;
        if (occupied.has(den)) fox.root.visible = fox.tag.visible = false;
        if (fox.root.visible) {
          occupied.add(den);
          if (den === g.s.den) g.world.nestMesh.visible = false;
        }
        p.pack.sleep(dt, fox);
        continue;
      }
      if (fox.root.visible) fox.updateVisual(dt, g.time);
      p.pack.update(dt, fox, p.fight, !stale);
      fox.showHurt(!!(p.hurt & 1) && !fox.down);
      for (const m of p.pack.members.values()) if (m.slot !== null) m.showHurt(!!(p.hurt & (2 << m.slot)) && !m.down);
    }
  }

  fromHost(id) {
    return this.active && !this.isHost && this.hostId != null && id === this.hostId;
  }

  present(peer) {
    return peer.fox && this.clock - peer.last <= STALE;
  }

  // Für Karte und Minikarte
  foxes() {
    const out = [];
    for (const p of this.peers.values()) if (this.present(p)) out.push(p.fox);
    return out;
  }

  // Partner, Junge und Babys aller Mitspieler
  familyMembers() {
    return [...this.peers.values()].flatMap((p) => [...p.pack.members.values()]);
  }

  shareLink() {
    const u = new URL(window.location.href);
    u.search = '';
    u.hash = '';
    u.searchParams.set('raum', this.code);
    return u.toString();
  }
}
