// Der Gastgeber simuliert alle neun Arenen, auch außerhalb seiner Sichtweite.
// Die Position in BOSSES ist die feste Nummer des Königs im Raum.
import { MOVES, validZones } from './moves.js';
import { BOSSES, PLAYABLE, biteDamage, packDamage, playerDamage } from './data.js';

const round = n => Math.round(n * 100) / 100;
const finite = n => Number.isFinite(n) && Math.abs(n) < 10000;
const states = ['idle', 'chase', 'windCharge', 'charging', 'windSwipe', 'windStomp', 'slam', 'cast', 'recover'];
const shapes = { ring: 4, line: 6, zones: 2 }; // Anzahl der Werte je Form

export class BossSync {
  constructor(coop) {
    this.coop = coop;
    this.game = coop.game;
    this.reset();
    const net = coop.net;
    net.on('bs', (d, id) => this.receive(d, id));
    net.on('hit', (d, id) => this.receiveHit(d, id));
    net.on('hurt', (d, id) => this.receiveHurt(d, id));
    net.on('win', (d, id) => this.receiveVictory(d, id));
  }

  reset() {
    this.ready = false;
    this.sequence = 0;
    this.rewarded = new Set();
  }

  send(target) {
    const list = BOSSES.map(() => null);
    for (const b of this.game.bosses) {
      if (b.state === 'defeated') continue;
      list[b.index] = [
        round(b.pos.x), round(b.pos.y), round(b.pos.z), round(b.heading),
        round(b.vel.x), round(b.vel.z), round(b.hp), b.state, b.air, b.warning || null, b.passive, b.teamBonus,
      ];
    }
    const open = this.game.room.beaten.map(Number);
    this.coop.net.send('bs', { seq: ++this.sequence, list, open }, target);
  }

  receive(d, id) {
    if (!this.coop.fromHost(id) || !Number.isSafeInteger(d?.seq) || d.seq <= this.sequence
      || !Array.isArray(d.list) || d.list.length !== BOSSES.length
      || !Array.isArray(d.open) || d.open.length !== BOSSES.length) return;
    this.sequence = d.seq;
    const g = this.game;
    d.open.forEach((won, i) => { if (won) g.room.beaten[i] = true; });
    for (const [i, snap] of d.list.entries()) {
      let b = g.bosses.find(b => b.index === i);
      if (snap === null && (!b || b.state === 'defeated')) continue;
      if (snap === null) {
        // Auch beim späten Beitritt die Wege öffnen, aber keine Belohnung nachreichen.
        if (this.ready) g.bossDefeated(b);
        else {
          b.state = 'defeated';
          b.defeatT = 0;
        }
        continue;
      }
      if (!Array.isArray(snap)) continue;
      const [x, y, z, h, vx, vz, hp, state, air, warning, passive, teamBonus] = snap;
      if (![x, y, z, h, vx, vz, hp].every(finite) || hp < 0 || hp > BOSSES[i].hp || !states.includes(state)) continue;
      if (!b || b.state === 'defeated') {
        if (b) {
          b.remove();
          g.bosses.splice(g.bosses.indexOf(b), 1);
        }
        b = g.spawnBoss(i);
        this.rewarded.delete(i);
      }
      b.passive = !!passive;
      b.setTeamBonus(teamBonus === true);
      b.pos.set(x, y, z);
      b.heading = h;
      b.vel.set(vx, 0, vz);
      b.speedNow = Math.hypot(vx, vz);
      b.air = !!air;
      if (this.ready && hp < b.hp && b.dist(g.player) < 30) {
        b.flash = b.squash = 0.2;
        g.onHit(b, b.hp - hp, null);
      }
      const next = state === 'cast' && warning?.no !== b.warning?.no; // Folgeangriff ohne Zustandswechsel
      if (state !== b.state || next) {
        const old = b.state === 'cast' && (next || state === 'recover') && b.warning?.move;
        if (old) b.showImpact(old, b.areaAttack().zones);
        if (state === 'recover') {
          if (b.state === 'windSwipe') b.startAttack();
          if (b.state === 'slam' || b.state === 'windStomp') b.showShockwave(b.state === 'slam' ? 3.6 : 4.2);
        }
        b.clearWarning();
        b.state = state;
        if (warning) this.showWarning(b, warning);
      }
      b.hp = hp;
      b.state = state;
      b.engaged = state !== 'idle';
    }
    this.ready = true;
  }

  showWarning(b, { shape, args, remaining, move, no }) {
    if (!Object.hasOwn(shapes, shape) || (shape === 'zones' && !Object.hasOwn(MOVES, move))) return;
    if (!Array.isArray(args) || args.length !== shapes[shape]
      || !(shape === 'zones' ? finite(args[0]) && validZones(args[1], finite) : args.every(finite)) || !finite(remaining) || remaining <= 0 || remaining > 4) return;
    b.warn(shape, ...args, remaining);
    if (shape === 'zones') {
      Object.assign(b.warning, { move, no });
      b.announce(move, remaining);
    }
  }

  // Aktuelle Kollisionsziele statt der zeitverzögert gezeichneten Mitspieler.
  // Slot -1 = Spieler, 0 = Partner, 1..6 = Junge. Stabile Objekte für den Ansturm (hitSet).
  updateTeam(id, peer, x, z, down, paused) {
    const team = peer.team;
    for (const t of team.values()) t.down = true;
    peer.paused = paused ? { pos: { x, z } } : null;
    if (down || paused) return;
    const update = (slot, x, z) => {
      if (!team.has(slot)) {
        const radius = PLAYABLE[peer.info.species].size * (slot > 0 ? 0.26 : 0.38);
        team.set(slot, {
          kind: 'remote', peerId: id, pos: {}, radius, alive: true,
          takeHit: (amount, boss) => this.coop.net.send('hurt', {
            index: boss.index, slot, amount, avatar: peer.info.avatar,
          }, id),
        });
      }
      const t = team.get(slot);
      t.pos.x = x;
      t.pos.z = z;
      t.down = false;
    };
    update(-1, x, z);
    for (const [slot, f] of peer.fight) update(slot, f.x, f.z);
  }

  addGuests(players, threats, paused) {
    for (const peer of this.coop.peers.values()) {
      if (!this.coop.present(peer)) continue;
      if (peer.paused) paused.push(peer.paused);
      for (const [slot, t] of peer.team) {
        if (t.down) continue;
        if (slot === -1) players.push(t);
        threats.push(t);
      }
    }
  }

  requestHit(boss, from) {
    const c = this.coop, g = this.game;
    if (!this.ready || !c.hostId || !from || boss.state === 'defeated') return false;
    const slot = from === g.player ? -1 : from.slot;
    c.net.send('hit', { index: boss.index, slot, avatar: c.avatar,
      pounce: !!g.pounceHit, jumping: !!from.pouncing }, c.hostId);
    if (from === g.player) g.packTarget = boss;
    return true;
  }

  receiveHit(d, id) {
    const c = this.coop, peer = c.peers.get(id);
    if (!c.active || !c.isHost || !peer || !c.present(peer) || d?.avatar !== peer.info.avatar) return;
    const b = this.game.bosses.find(b => b.index === d.index);
    const t = peer.team.get(d.slot);
    if (!b || (!b.engaged && !b.passive) || b.state === 'defeated' || !t || t.down || !this.game.isBiomeOpen(b.index)) return;
    // Etwas Spielraum für die Laufzeit der letzten Positionsnachricht.
    if (b.dist(t) > b.radius + t.radius + 3.2) return;
    const player = d.slot === -1, pounce = player && d.pounce;
    // Auch verspätete Rudelbisse müssen zum Angriffsfenster und zur Position ihres Spielers passen.
    if (!player && !b.canPackAttack(peer.team.get(-1))) return;
    const cooldown = pounce ? 'nextPounce' : 'nextBite';
    if (t[cooldown] > c.clock) return;
    t[cooldown] = c.clock + (pounce ? 0.45 : player ? 0.3 : d.slot === 0 ? 0.9 : 1.1);
    const stats = PLAYABLE[peer.info.species].stats;
    const level = player ? peer.info.level : peer.info.family?.pack.get(d.slot)?.level ?? 1;
    const dmg = playerDamage(stats, level, peer.info.name);
    const amount = player
      ? (pounce ? Math.round(dmg * stats.pounce) : biteDamage(dmg, d.jumping))
      : packDamage(dmg, stats.packBonus, d.slot === 0);
    b.takeHit(amount, t);
  }

  receiveHurt(d, id) {
    if (!this.coop.fromHost(id) || d?.avatar !== this.coop.avatar || this.game.ui.isBlocking()) return;
    const b = this.game.bosses.find(b => b.index === d.index);
    const t = d.slot === -1 ? this.game.player : this.game.pack.find(m => m.slot === d.slot);
    if (b && t && b.canDeal(d.amount)) t.takeHit(d.amount, b);
  }

  // Beteiligte merken: Mitspieler mit der Familie, die gerade kämpft
  witness(b, players) {
    for (const t of players) {
      if (t.down || !b.inArena(t)) continue;
      if (t.kind !== 'remote') b.witnesses.set('me', this.game.s.id);
      else b.witnesses.set(t.peerId, this.coop.peers.get(t.peerId)?.info.avatar);
    }
  }

  victory(b) {
    const g = this.game, players = g.ui.isBlocking() ? [] : [g.player];
    this.addGuests(players, [], []);
    this.witness(b, players);
    let guests = 0;
    for (const [id, peer] of this.coop.peers) {
      if (!this.coop.present(peer) || b.witnesses.get(id) !== peer.info.avatar) continue;
      guests++;
      this.coop.net.send('win', { index: b.index, avatar: peer.info.avatar, x: b.pos.x, y: b.pos.y, z: b.pos.z }, id);
    }
    this.send();
    return { me: b.witnesses.get('me') === g.s.id, guests };
  }

  receiveVictory(d, id) {
    if (!this.coop.fromHost(id) || d?.avatar !== this.coop.avatar || this.rewarded.has(d.index)
      || !Number.isInteger(d.index) || !BOSSES[d.index] || ![d.x, d.y, d.z].every(finite)) return;
    this.rewarded.add(d.index);
    const b = this.game.bosses.find(b => b.index === d.index);
    if (b) {
      b.pos.set(d.x, d.y, d.z);
      this.game.bossDefeated(b);
    }
    this.game.rewardBoss(d.index, d);
  }
}
