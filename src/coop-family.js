// Familien der Mitspieler: Partner, Junge und Babys in der eigenen Welt.
// Jeder Spieler meldet verbindlich, wer zu seiner Familie gehört und wer gerade einsatzbereit ist.
// Diese Liste gilt bei allen gleich, auch für den Kampf beim Gastgeber.
// Laufwege rechnet jeder selbst aus. Genaue Positionen kommen nur im Kampf.
import { Creature, PACK_FOLLOW_RANGE } from './entities.js';
import { PLAYABLE } from './data.js';
import { startFlight, fleeStep, endFlight, placeOffscreen } from './flight.js';
import { nestRadius, sleepingPlaces, updateSleep } from './den.js';

export const FIT = 0, DOWN = 1, RESTING = 2; // einsatzbereit, flieht aus dem Kampf, ruht sich aus
const FIGHT_RANGE = 40;

const round = (n) => Math.round(n * 100) / 100;
const finite = (n) => Number.isFinite(n) && Math.abs(n) < 10000;
const stateOf = (m) => (m.resting ? RESTING : m.down ? DOWN : FIT);

// ---------------------------------------------------------------------------
// Senden
// ---------------------------------------------------------------------------
// pack: [Rudelplatz (0 = Partner, 1..6 = Junge), Fellfarbe, Zustand, Level], babies: Fellfarben
export function describeFamily(g) {
  return {
    pack: g.pack.map((m) => [m.slot, m.data.palette, stateOf(m), m.data.level]),
    babies: g.babies.map((b) => b.data.palette),
    den: g.s.den, sleeping: !!g.bedtime,
  };
}

// Kämpfende Rudelmitglieder: [Rudelplatz, x, z, Richtung, Bisse, Lebenspunkte in Prozent]
export function describeFight(g) {
  if (!g.packTarget && !g.bosses.some((b) => b.state !== 'defeated' && b.dist(g.player) < FIGHT_RANGE)) return [];
  return g.pack.filter((m) => stateOf(m) === FIT && !m.returning).map((m) => [
    m.slot, round(m.pos.x), round(m.pos.z), round(m.heading), m.biteCount, Math.ceil(m.hp / m.maxHp * 100),
  ]);
}

// ---------------------------------------------------------------------------
// Empfangen
// ---------------------------------------------------------------------------
export function readFamily(d, caves) {
  const pack = new Map(), babies = [];
  if (Array.isArray(d?.pack)) {
    for (const m of d.pack.slice(0, 7)) {
      if (!Array.isArray(m)) continue;
      const [slot, palette, state, level = 1] = m;
      if (!Number.isInteger(level) || level < 1 || level > 10000) continue;
      if (Number.isInteger(slot) && slot >= 0 && slot <= 6 && [FIT, DOWN, RESTING].includes(state)) {
        pack.set(slot, { palette: String(palette), state, level });
      }
    }
  }
  const den = Number.isInteger(d?.den) && caves[d.den] ? d.den : null;
  if (den != null && Array.isArray(d.babies)) babies.push(...d.babies.slice(0, 6).map(String));
  return { pack, babies, den, sleeping: den != null && d.sleeping === true };
}

// Nur einsatzbereite Mitglieder aus der gemeldeten Familie dürfen mitkämpfen
export function readFight(list, family, x, z) {
  const out = new Map();
  if (!Array.isArray(list)) return out;
  for (const item of list.slice(0, 7)) {
    if (!Array.isArray(item) || item.length < 6 || !item.every(finite)) continue;
    const [slot, px, pz, heading, bites, hp] = item;
    if (family.pack.get(slot)?.state !== FIT || Math.hypot(px - x, pz - z) >= PACK_FOLLOW_RANGE) continue;
    out.set(slot, { x: px, z: pz, heading, bites, hp });
  }
  return out;
}

// Anzahl der Tiere vor Ort, das Spielertier zählt mit
export function familyCount(family) {
  const fit = [...family.pack.values()].filter((m) => m.state === FIT).length;
  return { fit: 1 + fit, all: 1 + family.pack.size, babies: family.babies.length };
}

// ---------------------------------------------------------------------------
// Anzeigen
// ---------------------------------------------------------------------------
class RemoteMember extends Creature {
  constructor(game, species, palette, size, slot, at) {
    const def = PLAYABLE[species];
    super(game, {
      kind: 'remote', key: species, def, colors: game.paletteColors(species, palette),
      x: at.x, z: at.z, size: def.size * size,
    });
    this.palette = palette;
    this.slot = slot; // null = Baby
    this.memberState = null;
    this.fight = null;
    this.stuckT = 0;
  }

  place(at) {
    this.pos.set(at.x, this.game.world.groundAt(at.x, at.z, at.y), at.z);
    this.vel.set(0, 0, 0);
    this.speedNow = 0;
    this.stuckT = 0;
  }

  // Platz neben dem Mitspieler, an Klippen direkt bei ihm
  besideFox(fox) {
    const at = this.game.slotPosition(this, fox);
    const world = this.game.world;
    if (Math.abs(world.heightAt(at.x, at.z, fox.pos.y) - fox.pos.y) > 1.5 || world.isLava(at.x, at.z)) return fox.pos;
    return { ...at, y: fox.pos.y };
  }

  setState(state, fox) {
    if (state === this.memberState) return;
    const before = this.memberState;
    this.memberState = state;
    this.down = state !== FIT;
    this.fight = null;
    if (state === FIT) {
      if (before === null) return;
      this.returning = true;
      this.tries = 3;
      // Wer noch auf der Flucht ist, dreht um. Sonst kommt das Tier vom Bildrand gelaufen.
      if (!this.flight) this.fetch(fox);
      endFlight(this);
    } else if (before === FIT && this.root.visible) startFlight(this, this.game.engagedBoss);
  }

  fetch(fox) {
    if (this.returning && this.tries-- > 0 && fox.dist(this.game.player) < this.game.viewR
      && placeOffscreen(this.game, this, fox.pos)) return;
    this.returning = false;
    this.place(this.besideFox(fox));
  }

  // Gemeldete Position ansteuern, Bisse und Treffer zeigen
  followFight(dt, f) {
    if (this.fight) {
      if (f.bites !== this.fight.bites) this.startAttack();
      if (f.hp < this.fight.hp) this.flash = this.squash = 0.2;
    }
    this.fight = f;
    // Nach der Rückkehr nicht über das halbe Bild rutschen
    const d = Math.hypot(f.x - this.pos.x, f.z - this.pos.z);
    if (d < 1) this.returning = false;
    const k = Math.min(1, dt * 9, this.returning ? this.def.stats.run * 1.4 * dt / d : 1);
    const dx = (f.x - this.pos.x) * k, dz = (f.z - this.pos.z) * k;
    this.pos.x += dx;
    this.pos.z += dz;
    this.pos.y += (this.game.world.groundAt(this.pos.x, this.pos.z, this.pos.y) - this.pos.y) * Math.min(1, dt * 14);
    this.speedNow = Math.hypot(dx, dz) / Math.max(dt, 1e-3);
    this.vel.set(0, 0, 0);
    this.heading += Math.atan2(Math.sin(f.heading - this.heading), Math.cos(f.heading - this.heading)) * k;
  }

  followFox(dt, fox) {
    this.fight = null;
    const at = this.besideFox(fox);
    const dx = at.x - this.pos.x, dz = at.z - this.pos.z, d = Math.hypot(dx, dz);
    const { walk, run } = this.def.stats;
    let speed = 0;
    if (d > 6) speed = Math.max(run, fox.speedNow) * 1.15;
    else if (d > 1) speed = Math.max(fox.speedNow * 1.05, Math.min(walk, d * 2.2));
    if (speed > 0) this.leap(dx, dz);
    this.steer(dx, dz, speed, dt, 8);
    this.physics(dt);
    this.stuckT = d > 3 && this.speedNow < 0.3 || this.blocked && d > 3 ? this.stuckT + dt : 0;
    if (d < 3) this.returning = false;
    if (d > (this.returning ? 45 : 25) || this.stuckT > 2) this.fetch(fox);
  }

  show(dt, near) {
    this.root.visible = near && (this.memberState === FIT || !!this.flight);
    if (!this.root.visible) return;
    this.nearShadow(this.dist(this.game.player));
    this.updateVisual(dt, this.game.time);
  }
}

export class RemoteFamily {
  constructor(game) {
    this.game = game;
    this.members = new Map(); // Rudelplatz oder 'b' + Nummer -> RemoteMember
  }

  // Tiere anlegen, austauschen und entfernen, bis sie zur gemeldeten Familie passen
  sync(species, family, fox) {
    const wanted = new Map();
    for (const [slot, m] of family.pack) wanted.set(slot, { slot, palette: m.palette, size: slot === 0 ? 0.94 : 0.66 });
    family.babies.forEach((palette, i) => wanted.set('b' + i, { slot: null, palette, size: 0.45 }));
    for (const [key, m] of this.members) {
      if (wanted.get(key)?.palette === m.palette) continue;
      m.remove();
      this.members.delete(key);
    }
    const cave = family.den != null ? this.game.world.caves[family.den] : null;
    for (const [key, w] of wanted) {
      let m = this.members.get(key);
      if (!m) {
        m = new RemoteMember(this.game, species, w.palette, w.size, w.slot, fox.pos);
        m.place(w.slot === null ? { x: cave.denX, z: cave.denZ } : m.besideFox(fox));
        this.members.set(key, m);
      }
      if (w.slot === null) {
        if (m.homeX !== cave.denX || m.homeZ !== cave.denZ) m.place({ x: cave.denX, z: cave.denZ });
        m.homeX = cave.denX;
        m.homeZ = cave.denZ;
        m.memberState = FIT;
      } else m.setState(family.pack.get(w.slot).state, fox);
    }
    const elapsed = this.bedtime?.elapsed || 0;
    this.endSleep();
    if (family.sleeping) {
      const group = [fox, ...Array.from(wanted.keys(), key => this.members.get(key))];
      const nest = this.game.world.makeNest(cave, nestRadius(group));
      this.bedtime = { cave, nest, elapsed, places: sleepingPlaces(group, cave) };
    }
  }

  endSleep() {
    if (!this.bedtime) return;
    this.bedtime.nest.removeFromParent();
    for (const { m } of this.bedtime.places) { m.sleepPose = null; m.returning = false; }
    this.bedtime = null;
  }

  // Schlafplätze aus der gemeinsamen Höhlennummer berechnen, ohne weitere
  // Positionspakete. Bei derselben Höhle nur ein Nest zeichnen.
  sleep(dt, fox) {
    const b = this.bedtime;
    b.nest.visible = fox.root.visible;
    updateSleep(b, dt, fox.root.visible);
  }

  update(dt, fox, fight, present) {
    const g = this.game;
    for (const m of this.members.values()) {
      const baby = m.slot === null;
      const near = present && Math.min(m.dist(g.player), baby ? Infinity : fox.dist(g.player)) < g.viewR;
      // Außer Sicht genügt der Platz neben dem Mitspieler
      if (!near) {
        endFlight(m);
        m.returning = false;
        if (!baby && !m.down) m.place(fox.pos);
      }
      else if (baby) { m.wander(dt, 1.4, 2.2); m.physics(dt); }
      else if (!m.down) {
        m.crouch = fox.crouch;
        const f = fight.get(m.slot);
        if (f) m.followFight(dt, f);
        else m.followFox(dt, fox);
      }
      else if (m.flight) fleeStep(g, m, dt);
      m.show(dt, near);
    }
  }

  remove() {
    this.endSleep();
    for (const m of this.members.values()) m.remove();
    this.members.clear();
  }
}
