// Tiere in der Welt: Bewegung, Kollision und Verhalten (KI).
import * as THREE from '../vendor/three.module.js';
import { createRig, animateRig } from './models.js';
import { creatureMaterial } from './materials.js';
import { GFX } from './gfx.js';
import { jumpAhead, takeOff, fly } from './prey.js';
import { biomeAt, borders, edgeDist, WATER_Y } from './world.js';
import { MOUNTAIN } from './farlands.js';
import { VALLEY, onBridge, BRIDGE, PASS_X } from './valley.js';
import { STEP } from './mountain.js';
import { LOW_DETAIL } from './device.js';
import { turnTowards, angleDiff } from './util.js';
import { MOVES, HEAVY_PAUSE, inZones, buildZones, packZones, unpackZones } from './moves.js';

export const PACK_FOLLOW_RANGE = 42; // weiter entfernte Tiere werden zum Spieler zurückgeholt
const tmp2 = [0, 0];
const tint = new THREE.Color();

export class Creature {
  constructor(game, o) {
    this.game = game;
    this.kind = o.kind; // wild | boss | player | partner | kid | baby | stranger
    this.key = o.key;
    this.def = o.def;
    this.colors = o.colors;
    this.size = o.size ?? o.def.size;
    this.material = creatureMaterial(o.kind !== 'player' && o.kind !== 'preview', !!o.colors.shine);
    this.rig = createRig(o.def.model, o.def.params, o.colors, this.size, { crown: o.crown, material: this.material, tongue: o.kind === 'player' });
    this.root = this.rig.root;
    game.scene.add(this.root);
    this.pos = new THREE.Vector3(o.x, game.world.groundAt(o.x, o.z, o.y), o.z);
    this.vel = new THREE.Vector3();
    this.knock = new THREE.Vector3();
    this.vy = 0;
    this.air = false;
    this.heading = o.heading ?? Math.random() * Math.PI * 2;
    this.radius = Math.max(0.22, this.rig.length * 0.26);
    this.maxHp = o.hp ?? o.def.hp ?? 10;
    this.hp = this.maxHp;
    this.home = o.home ?? biomeAt(o.x, o.z);
    this.homeX = o.x;
    this.homeZ = o.z;
    this.state = 'idle';
    this.stateT = Math.random() * 2;
    this.target = null;
    this.atkT = 0;
    this.atk = 0;
    this.atkCd = 0;
    this.biteCount = 0;
    this.windup = 0;
    this.flash = 0;
    this.speedNow = 0;
    this.alive = true;
    this.down = false;
    this.flight = null; // flieht gerade aus dem Kampf (flight.js)
    this.returning = false; // kommt gerade von außerhalb des Bildes zurück
    this.happy = 0;
    this.crouch = false;
    this.stamina = o.def.tire ?? 4;
    this.inWater = false;
    this.marine = o.kind === 'wild' && (o.def.aquatic || o.def.model === 'crab');
    this.smallBird = o.kind === 'wild' && o.def.model === 'bird' && o.def.behavior === 'prey';
    if (this.smallBird) {
      this.runUp = this.groundedT = 0;
      this.glide = null;
    }
    this.climbs = CLIMBERS.has(o.kind) || !!o.def.jumpHeight; // springt auf Steine, Baumstämme und Baumstümpfe
    this.perch = null; // worauf das Tier gerade steht
    this.bump = null; // niedriges Hindernis, das im Weg ist
    this.blocked = false;
    this.blockTurn = 0;
    this.blockT = 0;
    this.squash = 0;
    this.name = o.name || o.def.name;
    this.dmg = o.dmg ?? o.def.dmg ?? 5;
    this.chaseSpeed = o.chaseSpeed ?? (o.def.run || 6) * 0.85;
  }

  dist(o) {
    return Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z);
  }

  // Ein Tier hoch in der Luft oder an der Felswand ist außer Reichweite.
  aboveReach(attacker) {
    if (Math.abs(this.pos.y - attacker.pos.y) > 5 && (onBridge(attacker.pos.x, attacker.pos.z, attacker.pos.y) || onBridge(this.pos.x, this.pos.z, this.pos.y))) return true;
    return this.pos.y - attacker.pos.y > 1.8 && !!(this.glide || this.def.climber);
  }

  // Richtung + Tempo setzen (dreht weich in die Richtung)
  steer(dx, dz, speed, dt, turn = 9) {
    if (speed > 0.01 && (dx !== 0 || dz !== 0)) {
      const want = Math.atan2(dx, dz);
      this.heading = turnTowards(this.heading, want, turn * dt);
      const align = Math.max(0.25, Math.cos(angleDiff(this.heading, want)));
      this.vel.x = Math.sin(this.heading) * speed * align;
      this.vel.z = Math.cos(this.heading) * speed * align;
    } else {
      const k = Math.max(0, 1 - dt * 12);
      this.vel.x *= k;
      this.vel.z *= k;
    }
  }

  face(o, dt, turn = 10) {
    this.heading = turnTowards(this.heading, Math.atan2(o.pos.x - this.pos.x, o.pos.z - this.pos.z), turn * dt);
  }

  canEnter(x, z) {
    const w = this.game.world;
    if (this.marine) {
      // Nur die Wassergrenze ist durchlässig. Die Felsnasen und das Ende des Meeresbodens bleiben fest.
      const { rock, deep } = borders(x, z);
      if (rock < 2.5 || deep < -10) return false;
      if (deep < 2.5) {
        if (!w.isSwimmable(x, z)) return false;
        if (this.state !== 'flee' && borders(this.pos.x, this.pos.z).deep >= 2.5) return false;
      }
    } else if (edgeDist(x, z) < 2.5) return false;
    const { y } = this.pos;
    if (x < PASS_X && biomeAt(x, z) === VALLEY && !w.canStand(x, z)) return false;
    // Schmale Felsstufen bleiben zum Klettern frei, abgelegene Felsspalten
    // ohne Rückweg zum Pfad oder zur Brücke meiden die Tiere.
    if (this.kind === 'wild' && this.home === MOUNTAIN && !onBridge(x, z, y) && !w.nearMountainPath(x, z)) return false;
    // Das Geländer hält nur Tiere oben auf der Brücke zurück.
    if (onBridge(this.pos.x, this.pos.z, y) && x < BRIDGE.east && x > BRIDGE.west
        && Math.abs(z) > Math.max(BRIDGE.halfWidth - this.radius, Math.abs(this.pos.z))) return false;
    const h = w.heightAt(x, z, y);
    const cur = this.air ? y : Math.max(w.heightAt(this.pos.x, this.pos.z, y), this.perch ? this.pos.y : -Infinity);
    if (h - cur > (this.air ? 0.35 : 1.01)) return false;
    if (this.air) {
      // Mitten in einer Felswand kann man von unten nicht landen, sonst käme man Sprung für Sprung hinauf
      if (!this.def.climber && h > w.heightAt(this.pos.x, this.pos.z, y) && h - cur > -1.2 && !onBridge(x, z, y) && !w.canStand(x, z)) return false;
      // Im weichen Gelände steht man am Fuß der Wand schon höher, für den Sprung zählt trotzdem der Boden davor
      if (this.kind === 'player' && h - this.base > 2 && biomeAt(x, z) === MOUNTAIN) return false;
    } else if (!this.perch && this.steep(x, z)) return false;
    if (this.kind === 'wild' || this.kind === 'boss' || this.kind === 'stranger' || this.kind === 'baby') {
      if (biomeAt(x, z) !== this.home) return false;
      if (this.def.aquatic && !w.isSwimmable(x, z)) return false; // Fische bleiben im Wasser
      if (!this.def.swim && h < WATER_Y && !this.inWater && this.kind !== 'baby') return false;
    } else {
      const dx = x - this.pos.x, dz = z - this.pos.z;
      const d = Math.hypot(dx, dz);
      const px = d > 1e-4 ? x + (dx / d) * 0.6 : x, pz = d > 1e-4 ? z + (dz / d) * 0.6 : z;
      if (!this.game.isBiomeOpen(biomeAt(x, z)) || !this.game.isBiomeOpen(biomeAt(px, pz))) return false;
    }
    return true;
  }

  // An den Felswänden der Silberzinnen bleibt man stehen, statt hinauf- oder hinunterzurutschen. Springen geht.
  // Wer doch einmal mitten in einer Wand landet, darf hinunterrutschen.
  steep(x, z) {
    if (x > -100 || biomeAt(x, z) !== MOUNTAIN) return false;
    const w = this.game.world, { y } = this.pos;
    const from = w.heightAt(this.pos.x, this.pos.z, y), now = w.groundAt(this.pos.x, this.pos.z, y);
    const tile = w.heightAt(x, z, y), to = w.groundAt(x, z, y);
    // Im weichen Gelände ist der Rand einer Kachel schon schräg: nur zählen, wenn es wirklich steil weitergeht
    const slope = (to - now) / (Math.hypot(x - this.pos.x, z - this.pos.z) || 1);
    if (tile - from > STEP || (to - from > STEP && slope > STEP)) return true;
    return (from - tile > STEP || (from - to > STEP && slope < -STEP)) && (onBridge(this.pos.x, this.pos.z, y) || w.canStand(this.pos.x, this.pos.z));
  }

  physics(dt) {
    if (this.glide) return fly(this, dt);
    if (this.def.jumpHeight && !this.air) jumpAhead(this);
    const w = this.game.world;
    let vx = this.vel.x + this.knock.x, vz = this.vel.z + this.knock.z;
    this.knock.multiplyScalar(Math.max(0, 1 - dt * 7));
    if (this.inWater && !this.def.swim && !this.air) { vx *= 0.65; vz *= 0.65; }
    const nx = this.pos.x + vx * dt, nz = this.pos.z + vz * dt;
    this.blocked = false;
    if (this.canEnter(nx, nz)) {
      this.pos.x = nx; this.pos.z = nz;
    } else if (this.canEnter(nx, this.pos.z)) {
      this.pos.x = nx; this.blocked = true;
    } else if (this.canEnter(this.pos.x, nz)) {
      this.pos.z = nz; this.blocked = true;
    } else if (Math.abs(vx) + Math.abs(vz) > 0.1) {
      this.blocked = true;
    }
    // In der Luft und oben auf einem Stein zählen niedrige Hindernisse nicht
    const up = this.climbs && (this.air || this.perch !== null);
    w.resolveCollision(this.pos.x, this.pos.z, this.radius, tmp2, up ? this.pos.y : undefined, this.perch);
    this.bump = tmp2[2];
    if (this.climbs) {
      // Wer in einen Busch springt, rutscht sanft heraus
      const px = tmp2[0] - this.pos.x, pz = tmp2[1] - this.pos.z, push = Math.hypot(px, pz), max = (Math.hypot(vx, vz) + 5) * dt;
      if (push > max) { tmp2[0] = this.pos.x + px / push * max; tmp2[1] = this.pos.z + pz / push * max; }
    }
    if ((tmp2[0] !== this.pos.x || tmp2[1] !== this.pos.z) && this.canEnter(tmp2[0], tmp2[1])) {
      this.pos.x = tmp2[0]; this.pos.z = tmp2[1];
    }
    let ground = w.groundAt(this.pos.x, this.pos.z, this.pos.y), perch = null;
    if (up) {
      const s = w.props.under(this.pos.x, this.pos.z, this.pos.y, this.perch);
      if (s.h > ground) { ground = s.h; perch = s.prop; }
    }
    this.inWater = !perch && w.heightAt(this.pos.x, this.pos.z, this.pos.y) < WATER_Y;
    if (!this.air) this.base = perch ? this.pos.y : w.heightAt(this.pos.x, this.pos.z, this.pos.y); // von hier springt es ab
    if (this.air) {
      this.vy -= 28 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= ground && (!perch || this.vy <= 0)) {
        this.pos.y = ground;
        this.air = false;
        this.perch = perch;
        // Nach einer gemeisterten Stufe weiter bergauf, auch wenn die Wand den Anlauf gebremst hat.
        if (this.def.climber && ground > this.jumpFrom + STEP) this.blocked = false;
        this.vy = 0;
        if (this.onLand) this.onLand();
      }
    } else if (this.perch && this.pos.y - ground > 0.35) {
      // Über die Kante gelaufen: herunterspringen
      this.air = true;
      this.vy = 0;
      this.perch = null;
    } else {
      this.pos.y += (ground - this.pos.y) * Math.min(1, dt * (perch ? 22 : 14));
      this.perch = perch;
    }
    this.speedNow = Math.hypot(vx, vz);
  }

  takeHit(amount, from) {
    if (!this.alive || this.down || this.returning || this.sleepPose != null || this.invuln > 0) return false;
    if (this.kind === 'boss' && this.state === 'defeated') return false;
    this.hp -= amount;
    this.flash = 0.2;
    this.squash = 0.2;
    if (from) {
      const dx = this.pos.x - from.pos.x, dz = this.pos.z - from.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const k = (this.kind === 'boss' ? 1.2 : 4) / Math.sqrt(this.size);
      this.knock.set((dx / d) * k, 0, (dz / d) * k);
    }
    this.lastHitBy = from;
    this.game.onHit(this, amount, from);
    if (this.hp <= 0) {
      this.hp = 0;
      this.game.onDefeated(this, from);
    }
    return true;
  }

  startAttack() {
    this.atkT = 0.28;
    this.biteCount++;
  }

  // Auf dem Handy werfen nur nahe Tiere Schatten
  nearShadow(d) {
    if (!LOW_DETAIL) return;
    const sh = d < 22;
    if (this.castsShadow === sh) return;
    this.castsShadow = sh;
    this.root.traverse((o) => { if (o.isMesh) o.castShadow = sh; });
  }

  // Weich durchsichtig werden, wenn das Tier die Sicht auf die Spielfigur versperrt
  setSeeThrough(on, dt) {
    const u = this.material.userData.uSee;
    if (!u) return;
    const amt = (this.seeAmt || 0) + ((on ? 1 : 0) - (this.seeAmt || 0)) * Math.min(1, dt * 9);
    this.seeAmt = amt < 0.01 && !on ? 0 : amt;
    const tr = this.seeAmt > 0;
    if (tr !== this.material.transparent) {
      this.material.transparent = tr;
      this.material.needsUpdate = true;
    }
    u.value = this.seeAmt;
  }

  // Krabben laufen seitwärts. Zum Zuschnappen drehen sie sich nach vorn
  sidle(dt) {
    if (this.def.model !== 'crab') return 0;
    const boss = this.kind === 'boss', calm = this.speedNow > 0.4 && !this.windup && !(boss && this.attacking && this.state !== 'charging');
    const want = calm ? (this.rig.seed > 50 ? 1 : -1) * (boss && this.state !== 'charging' ? 0.8 : 1.45) : 0;
    this.sideways = (this.sideways || 0) + (want - (this.sideways || 0)) * Math.min(1, dt * 7);
    return this.sideways;
  }

  updateVisual(dt, time) {
    // Silbernes Fell funkelt ab und zu
    if (this.colors.shine && this.root.visible && this.sleepPose == null && Math.random() < dt * 2.2) {
      const a = Math.random() * 6.28, r = this.rig.length * 0.3;
      this.game.fx.spawn(this.pos.x + Math.sin(a) * r, this.pos.y + this.rig.height * (0.35 + Math.random() * 0.45), this.pos.z + Math.cos(a) * r, { color: 0xffffff, spread: 0.15, vy: 0.25, gravity: 0, size: 0.05, life: 0.45 });
    }
    if (this.atkT > 0) {
      this.atkT -= dt;
      this.atk = Math.sin(Math.max(0, this.atkT) / 0.28 * Math.PI);
    } else this.atk = this.windup > 0 ? -0.6 : 0;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.heading + this.sidle(dt);
    if (this.def.aquatic) this.root.position.y = WATER_Y - 0.08 - this.rig.height * 0.8 + Math.sin(time * 2 + this.rig.seed) * 0.02;
    const ref = this.def.run || (this.def.stats && this.def.stats.run) || 8;
    animateRig(this.rig, dt, {
      move: Math.min(1, this.speedNow / ref),
      time, attack: this.atk, crouch: this.crouch, air: this.air, flying: !!this.glide, verticalSpeed: this.vy,
      sleep: this.sleepPose, side: this.sleepSide, turn: this.sleepTurn,
      down: this.down && !this.flight && this.sleepPose == null, hop: this.def.hop && !this.air,
      happy: this.happy > 0, tired: this.sleepPose == null ? this.tired || 0 : 0, fear: this.fear || 0, cast: this.castK || 0,
    });
    if (this.happy > 0) this.happy -= dt;
    // Angst sichtbar machen: ❓ unruhig, ❗ erschrocken
    if (this.kind === 'wild') {
      const f = this.fear || 0;
      const show = f > 0.25 && this.state !== 'flee';
      if (show && !this.fearMarker) this.fearMarker = this.game.overlay.marker('❓', 'fear');
      if (this.fearMarker) {
        this.fearMarker.target = this;
        this.fearMarker.visible = show;
        const ch = this.scare > 0 ? '❗' : '❓';
        if (show && this.fearMarker.el.textContent !== ch) this.fearMarker.el.textContent = ch;
      }
    }
    // Fell nur in der Nähe der Kamera zeichnen (spart viel Grafikleistung)
    if (this.rig.fur && this.rig.fur.length) {
      const near = !this.game.furOff && !this.seeAmt && this.root.visible && this.game.camera.position.distanceToSquared(this.pos) < (GFX.lite ? 64 : 225);
      if (near !== this.furOn) { this.furOn = near; for (const f of this.rig.fur) f.visible = near; }
    }
    if (this.flash > 0) {
      this.flash -= dt;
      const f = Math.max(0, this.flash) * 4;
      this.material.emissive.setRGB(f * 0.9, f * 0.75, f * 0.85);
    } else if (this.material.emissive.r !== 0) {
      this.material.emissive.setRGB(0, 0, 0);
    }
    if (this.squash > 0) {
      this.squash -= dt;
      const s = Math.max(0, this.squash) * 1.5;
      this.rig.inner.scale.set(this.rig.scale * (1 + s * 0.5), this.rig.scale * (1 - s * 0.6), this.rig.scale * (1 + s * 0.5));
    } else {
      this.rig.inner.scale.setScalar(this.rig.scale);
    }
  }

  // Symbol über schwer verletzten Tieren
  showHurt(on) {
    if (on && !this.hurtMarker) {
      this.hurtMarker = this.game.overlay.marker('💔', 'hurt-mark');
      this.hurtMarker.target = this;
      this.hurtMarker.offset = this.tag ? 0.75 : 0.1;
    }
    if (this.hurtMarker) this.hurtMarker.visible = on;
  }

  remove() {
    this.alive = false;
    if (this.hurtMarker) { this.game.overlay.removeMarker(this.hurtMarker); this.hurtMarker = null; }
    if (this.marker) this.game.overlay.removeMarker(this.marker);
    if (this.fearMarker) { this.game.overlay.removeMarker(this.fearMarker); this.fearMarker = null; }
    this.game.scene.remove(this.root);
    this.material.dispose();
  }

  // -------------------------------------------------------------------------
  // Gemeinsame Bausteine
  // -------------------------------------------------------------------------
  wander(dt, walk, radius = 14) {
    this.stateT -= dt;
    if (this.state !== 'wander') {
      this.steer(0, 0, 0, dt);
      if (this.stateT <= 0) {
        const far = Math.hypot(this.pos.x - this.homeX, this.pos.z - this.homeZ) > radius * 1.5;
        const a = Math.random() * Math.PI * 2, r = Math.random() * radius;
        this.tx = far ? this.homeX : this.homeX + Math.cos(a) * r;
        this.tz = far ? this.homeZ : this.homeZ + Math.sin(a) * r;
        this.state = 'wander';
        this.stateT = 3 + Math.random() * 5;
      }
      return;
    }
    const dx = this.tx - this.pos.x, dz = this.tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.6 || this.stateT <= 0 || this.blocked) {
      this.state = 'idle';
      this.stateT = 1 + Math.random() * 3.5;
      this.steer(0, 0, 0, dt);
    } else {
      this.steer(dx, dz, walk, dt, 5);
    }
  }

  // Auf ein Ziel zulaufen und zuschnappen
  fightStep(dt, t, dmg, cooldown, speed) {
    const dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const reach = this.radius + t.radius + 0.55;
    if (this.windup > 0) {
      this.windup -= dt;
      this.steer(0, 0, 0, dt);
      this.face(t, dt);
      if (this.windup <= 0) {
        this.startAttack();
        if (d < reach + 0.5) t.takeHit(dmg, this);
      }
      return;
    }
    if (d > reach) {
      if (this.blocked) { this.blockT = 0.4; this.blockTurn = Math.random() < 0.5 ? 1.2 : -1.2; }
      let ax = dx, az = dz;
      if (this.blockT > 0) {
        this.blockT -= dt;
        const c = Math.cos(this.blockTurn), s = Math.sin(this.blockTurn);
        ax = dx * c - dz * s; az = dx * s + dz * c;
      }
      this.steer(ax, az, speed, dt, 10);
    } else {
      this.steer(0, 0, 0, dt);
      this.face(t, dt, 14);
      if (this.atkCd <= 0) {
        this.windup = this.kind === 'wild' || this.kind === 'boss' ? 0.38 : 0.12;
        this.atkCd = cooldown;
      }
    }
  }

  nearestThreat(radiusFn, threats = this.game.threats) {
    let best = null, bd = Infinity;
    for (const t of threats) {
      if (!t.alive || t.down) continue;
      const d = this.dist(t);
      const R = radiusFn(t);
      if (d < R && d < bd) { best = t; bd = d; }
    }
    return best;
  }

  // -------------------------------------------------------------------------
  // KI
  // -------------------------------------------------------------------------
  think(dt, time) {
    if (this.atkCd > 0) this.atkCd -= dt;
    switch (this.kind) {
      case 'wild': return this.thinkWild(dt, time);
      case 'partner':
      case 'kid': return this.thinkPack(dt, time);
      case 'baby': return this.thinkBaby(dt, time);
      case 'stranger': return this.thinkStranger(dt, time);
      default: return null;
    }
  }

  thinkWild(dt, time) {
    // Sprungrichtung und Flugbahn bleiben bis zur Landung erhalten.
    if (this.air) return;
    if (this.smallBird) {
      if (this.groundedT > 0) this.groundedT -= dt;
      if (this.state !== 'flee') this.runUp = 0;
    }
    const g = this.game;
    const beh = this.def.behavior;
    const wounded = (beh === 'grumpy' || beh === 'brave') && this.hp <= this.maxHp * 0.5;
    if (wounded && this.state === 'fight') this.breakAway(this.target);
    if (this.state === 'fight') {
      const t = this.target;
      const homeD = Math.hypot(this.pos.x - this.homeX, this.pos.z - this.homeZ);
      this.fightT = (this.fightT || 0) - dt;
      if (!t || !t.alive || t.down || this.dist(t) > 16 || homeD > 28 || (beh === 'brave' && this.fightT <= 0)) {
        this.state = beh === 'brave' ? 'flee' : 'return';
        this.target = null;
        this.windup = 0;
        return;
      }
      this.fightStep(dt, t, this.dmg, 1.4, this.chaseSpeed);
      return;
    }
    if (!wounded && this.state === 'return') {
      const dx = this.homeX - this.pos.x, dz = this.homeZ - this.pos.z;
      this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.15 * dt);
      if (Math.hypot(dx, dz) < 2 || this.blocked) { this.state = 'idle'; this.stateT = 1; }
      else this.steer(dx, dz, this.def.walk * 1.5, dt, 6);
      return;
    }
    if (beh === 'grumpy' && !wounded) {
      const t = this.nearestThreat((th) => (this.def.aggro || 5) * (th === g.player ? g.player.detectMul() : 0.9));
      if (t) {
        this.state = 'fight';
        this.target = t;
        g.overlay.float('!', this.pos.x, this.pos.y + this.rig.height + 0.4, this.pos.z, 'warn');
        return;
      }
      this.wander(dt, this.def.walk);
      return;
    }
    // Auch wehrhafte Tiere fliehen, wenn sie höchstens noch die Hälfte ihrer Lebenspunkte haben.
    const p = g.player;
    const fleeing = this.state === 'flee';
    // Schreck/Alarm: kurz erstarren und zittern, dann fliehen (gibt dem Spieler einen Moment zum Zuschnappen)
    if (this.scare > 0) {
      this.scare -= dt;
      this.steer(0, 0, 0, dt);
      if (p && p.alive && !p.down) this.face(p, dt, 12);
      this.fear = 1;
      const close = p && this.dist(p) < this.def.detect * 0.35;
      if (this.scare <= 0 || close) {
        this.scare = 0;
        this.state = 'flee';
        this.calm = 0;
        this.lastThreat = p;
      }
      return;
    }
    const threat = this.nearestThreat((th) => this.def.detect * (th === g.player ? g.player.detectMul() : 0.7) * (fleeing ? 1.8 : 1));
    if (threat) {
      // Wer sich anschleicht, wird erst bemerkt: das Tier erstarrt kurz, dann flieht es
      if (!wounded && !fleeing && threat === p && p.crouch && !p.air) {
        this.scare = 0.75;
        this.fear = 1;
        return;
      }
      this.state = 'flee';
      this.calm = 0;
      this.fear = Math.max(0, (this.fear || 0) - dt * 2);
      this.flee(dt, time, threat);
    } else if (fleeing) {
      this.calm = (this.calm || 0) + dt;
      this.fear = Math.max(0, (this.fear || 0) - dt * 2);
      if (this.lastThreat) this.flee(dt, time, this.lastThreat, 0.6);
      if (this.calm > 1.8 && !this.glide) {
        this.state = 'idle';
        this.stateT = 1 + Math.random() * 2;
      }
    } else if (this.marine && borders(this.pos.x, this.pos.z).deep < 3) {
      // Nach der Flucht zurück ins Flachwasser, wo das Rudel wieder jagen kann.
      this.steer(-this.pos.x, -this.pos.z, this.def.walk * 1.6, dt, 6);
    } else {
      // Unruhe: der Spieler schleicht knapp außerhalb der Entdeckungsweite
      let uneasy = 0;
      if (p && p.crouch && !p.down && !p.air) {
        const R = this.def.detect * p.detectMul();
        uneasy = Math.max(0, Math.min(1, 1 - (this.dist(p) - R) / (R * 0.7)));
      }
      this.fear = (this.fear || 0) + (uneasy * 0.6 - (this.fear || 0)) * Math.min(1, dt * 4);
      this.stamina = Math.min(this.def.tire ?? 4, this.stamina + dt * 0.5);
      if (this.fear > 0.25 && p) {
        // stehen bleiben und in Richtung des Geräuschs schauen
        this.steer(0, 0, 0, dt);
        this.face(p, dt, 4);
      } else this.wander(dt, this.def.walk);
    }
  }

  // Nach der Landung eines Schleichsprungs: nahe Beute erschrickt, erstarrt kurz und flieht dann
  startle(delay) {
    if (this.kind !== 'wild' || this.state === 'flee' || this.state === 'fight' || this.def.behavior === 'grumpy') return;
    this.scare = this.scare > 0 ? Math.min(this.scare, delay) : delay;
    this.fear = 1;
  }

  flee(dt, time, threat, mul = 1) {
    this.lastThreat = threat;
    let ax = this.pos.x - threat.pos.x, az = this.pos.z - threat.pos.z;
    const d = Math.hypot(ax, az);
    if (d) { ax /= d; az /= d; }
    else { ax = Math.sin(this.heading); az = Math.cos(this.heading); }
    // In der Bucht liegt das offene Meer von der Kartenmitte aus gesehen außen.
    if (this.marine) {
      const r = Math.hypot(this.pos.x, this.pos.z) || 1;
      ax += 0.85 * this.pos.x / r;
      az += 0.85 * this.pos.z / r;
    }
    if (this.def.zigzag) {
      const z = Math.sin(time * 5 + this.rig.seed) * 0.7;
      const c = Math.cos(z), s = Math.sin(z);
      [ax, az] = [ax * c - az * s, ax * s + az * c];
    }
    if (this.blocked) { this.blockT = 0.7; this.blockTurn = (Math.random() < 0.5 ? 1 : -1) * (1.0 + Math.random() * 0.8); }
    if (this.blockT > 0) {
      this.blockT -= dt;
      const c = Math.cos(this.blockTurn), s = Math.sin(this.blockTurn);
      [ax, az] = [ax * c - az * s, ax * s + az * c];
    }
    this.stamina -= dt;
    if (this.stamina < -2.4) this.stamina = this.def.tire ?? 4;
    const tired = this.stamina <= 0;
    const speed = this.def.run * (tired ? 0.52 : 1) * mul;
    this.steer(ax, az, speed, dt, 9);
    if (this.smallBird && this.groundedT <= 0) {
      this.runUp += dt;
      if (this.runUp >= 0.6) {
        this.runUp = 0;
        takeOff(this, threat);
      }
    }
  }

  breakAway(from) {
    this.state = 'flee';
    this.target = null;
    this.windup = this.calm = this.scare = 0;
    this.lastThreat = from;
  }

  onHurt(from) {
    if (this.kind !== 'wild' || !from) return;
    this.scare = 0;
    const beh = this.def.behavior;
    if ((beh === 'grumpy' || beh === 'brave') && this.hp > this.maxHp * 0.5) {
      this.state = 'fight';
      this.target = from;
      this.fightT = 5;
    } else this.breakAway(from);
  }

  thinkPack(dt) {
    const g = this.game, p = g.player;
    if (this.dist(p) > PACK_FOLLOW_RANGE && !p.down) {
      g.fetch(this);
      return;
    }
    // Zurückkehrende laufen erst einmal zum Spieler
    if (this.returning) {
      const slot = g.slotPosition(this);
      this.follow(dt, slot.x, slot.z, p);
      if (this.dist(p) < 4.5) this.returning = false;
      return;
    }
    // Eine Warnung ruft auch Tiere zurück, die noch kein Ziel haben oder gerade jagen.
    const T = g.engagedBoss?.attacking ? g.engagedBoss : g.packTarget || g.engagedBoss;
    // Beute auf einer anderen Terrasse ist nicht zu erreichen
    const ready = T?.alive && !T.down && !p.down && !T.aboveReach(this) && (T.air || Math.abs(T.pos.y - this.pos.y) < 3.5);
    if (ready && T.kind === 'boss' && T.attacking) {
      this.windup = 0;
      const area = T.areaAttack();
      if (area?.full && leadsAway(p, area)) this.retreat(dt, area, p);
      else this.shelter(dt, area, p, T);
      return;
    }
    if (ready && (T.kind === 'boss' ? T.canPackAttack(p) : T.dist(p) < 30)) {
      if (isHurt(this)) {
        // Schwer verletzt: nicht mehr angreifen, sondern hinter dem Spieler auf Futter warten
        this.windup = 0;
        const [x, z] = this.behind(T.pos, p, 2.4);
        this.follow(dt, x, z, p);
      } else {
        this.fightStep(dt, T, this.dmg, this.kind === 'kid' ? 1.3 : 1.05, this.chaseSpeed);
        this.leap(T.pos.x - this.pos.x, T.pos.z - this.pos.z);
      }
      return;
    }
    this.windup = 0;
    const slot = g.slotPosition(this);
    this.follow(dt, slot.x, slot.z, p);
    this.crouch = p.crouch;
    if (p.happy > 0 && this.dist(p) < 8) this.happy = 0.3;
  }

  // Auch während des Ansturms und zwischen zwei Schlägen eng beim eigenen
  // Spieler bleiben. In schmalen Lücken direkt auf seinen sicheren Platz laufen.
  shelter(dt, area, p, boss) {
    const slot = this.game.slotPosition(this, p);
    let x = p.pos.x + (slot.x - p.pos.x) * 0.48, z = p.pos.z + (slot.z - p.pos.z) * 0.48;
    if (area?.zones && inZones(area.zones, x, z, this.radius + 0.2) && !inZones(area.zones, p.pos.x, p.pos.z)) {
      x = p.pos.x;
      z = p.pos.z;
    }
    const dx = x - this.pos.x, dz = z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.25) { this.steer(0, 0, 0, dt); this.face(boss, dt, 8); }
    else {
      this.leap(dx, dz);
      this.steer(dx, dz, Math.min(this.chaseSpeed, d * 10), dt, 16);
    }
  }

  // Dem Spieler folgen, auch Kanten hinauf
  follow(dt, x, z, p) {
    // Am Berg nicht geradewegs gegen die Felswand, sondern in der Spur des Spielers
    this.wallT = this.blocked ? 1.5 : Math.max(0, (this.wallT || 0) - dt);
    const step = this.game.trackStep(this);
    if (step) [x, z] = step;
    const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    let speed = 0;
    if (d > 6 || step) speed = p.runSpeed * 1.08;
    else if (d > 1.0) speed = Math.max(p.speedNow * 1.05, Math.min(p.walkSpeed, d * 2.2));
    if (speed > 0) {
      const leapt = this.leap(dx, dz, !!step);
      // Baumstämme und Felsen schieben nur weg, darum zählt auch die wirklich gelaufene Strecke
      const moved = Math.hypot(this.pos.x - (this.lastX ?? x), this.pos.z - (this.lastZ ?? z));
      const held = this.blocked || moved < this.speedNow * dt * 0.4;
      this.lastX = this.pos.x; this.lastZ = this.pos.z;
      if (held && !leapt && !(this.blockT > 0)) { this.blockT = 0.5; this.blockTurn = Math.random() < 0.5 ? 1 : -1; }
      let ax = dx, az = dz;
      if (this.air) this.blockT = 0;
      else if (this.blockT > 0) {
        this.blockT -= dt;
        const c = Math.cos(this.blockTurn), s = Math.sin(this.blockTurn);
        [ax, az] = [ax * c - az * s, ax * s + az * c];
      }
      this.steer(ax, az, speed, dt, 10);
      // Kommt es trotzdem nicht näher, holt es der Spieler zu sich
      if (d < (this.bestD ?? Infinity) - 0.4 || d < (step ? 0.8 : 3)) { this.bestD = d; this.stuckT = 0; }
      else if (held || this.blockT > 0) this.stuckT = (this.stuckT || 0) + dt;
      else this.bestD = Math.max(this.bestD, d - 2);
      if (this.stuckT > 1.2) { this.game.fetch(this); this.stuckT = 0; this.bestD = Infinity; }
    } else {
      this.steer(0, 0, 0, dt);
      this.heading = turnTowards(this.heading, p.heading, dt * 3);
    }
  }

  // Versperrt eine Kante den Weg in diese Richtung, darüberspringen. Gibt zurück, ob das Tier springt.
  // tracking: es folgt am Berg der Spur des Spielers.
  leap(dx, dz, tracking = false) {
    if (this.air) return true;
    const d = Math.hypot(dx, dz), b = this.bump;
    if (d < 0.5) return false;
    // Über Steine, Baumstämme und Büsche springt das Rudel mit
    // Liegt das Ziel mitten in einem Busch, hilft Springen nicht
    const inside = b && !b.prop && Math.hypot(this.pos.x + dx - b.x, this.pos.z + dz - b.z) < b.r + this.radius + 0.4;
    if (b && !inside && b.top - this.pos.y < HOP && dx * (b.x - this.pos.x) + dz * (b.z - this.pos.z) > d * 0.3) {
      this.vy = Math.sqrt(2 * 28 * Math.max(0.6, b.top - this.pos.y + 0.35));
      this.air = true;
      return true;
    }
    if (!this.blocked) return false;
    const w = this.game.world, here = w.heightAt(this.pos.x, this.pos.z, this.pos.y);
    // Der Spieler ist eine Felswand hinuntergesprungen: hinterher. Kleine Stufen hinunter springt das Rudel immer
    const ax = this.pos.x + dx / d * 0.6, az = this.pos.z + dz / d * 0.6, drop = here - w.heightAt(ax, az, this.pos.y);
    if ((drop > 0 && drop < 1.6 && biomeAt(ax, az) === MOUNTAIN && (tracking || w.canStand(ax, az))) || (this.steep(ax, az) && this.game.player.pos.y < this.pos.y - 2)) {
      this.vy = 6;
      this.air = true;
      return true;
    }
    let top = here;
    for (const s of [0.5, 1]) top = Math.max(top, w.heightAt(this.pos.x + dx / d * s, this.pos.z + dz / d * s, this.pos.y));
    if (top - here <= (biomeAt(this.pos.x, this.pos.z) === MOUNTAIN ? STEP : 1.01) || top - here > LEAP) return false;
    if (!this.game.isBiomeOpen(biomeAt(this.pos.x + dx / d * 1.6, this.pos.z + dz / d * 1.6))) return false;
    this.vy = Math.sqrt(2 * 28 * (top - this.pos.y + 0.7));
    this.air = true;
    return true;
  }

  // Platz neben dem Spieler auf der von `from` abgewandten Seite, für jedes Mitglied ein anderer
  behind(from, p, dist) {
    const px = p.pos.x - from.x, pz = p.pos.z - from.z, pd = Math.hypot(px, pz) || 0.01;
    const side = ((this.slot || 0) - 3) * 0.7;
    return [p.pos.x + (px / pd) * dist - (pz / pd) * side, p.pos.z + (pz / pd) * dist + (px / pd) * side];
  }

  // Rundumangriff: zum Spieler in Sicherheit laufen, aber nicht quer durch die Gefahrenzone
  retreat(dt, area, p) {
    const ox = this.pos.x - area.x, oz = this.pos.z - area.z, d = Math.hypot(ox, oz) || 0.01;
    const nx = ox / d, nz = oz / d; // weg von der Mitte
    // Sammelplatz neben dem Spieler, auf der vom König abgewandten Seite
    const [tx, tz] = this.behind(area, p, 0.8);
    let dx = tx - this.pos.x, dz = tz - this.pos.z;
    const far = Math.hypot(dx, dz);
    if (far < 0.8) { this.steer(0, 0, 0, dt); this.face(area.boss, dt, 8); return; }
    dx /= far; dz /= far;
    const edge = area.r + this.radius + 0.7;
    const along = dx * nx + dz * nz; // > 0: Weg führt nach außen
    if (d < edge) {
      // Strecke bis zum Rand in Laufrichtung. Reicht die Zeit nicht, den kürzesten Weg nach draußen nehmen.
      const b = d * along, exit = -b + Math.sqrt(Math.max(0, b * b + edge * edge - d * d));
      if (exit > Math.max(0, area.t - 0.2) * this.chaseSpeed * 0.8) { dx = nx; dz = nz; }
    } else if (along < 0 && d * d - (d * along) ** 2 < edge * edge && far > -d * along) {
      // Der gerade Weg führt durch die Zone: außen herum
      const turn = nx * dz - nz * dx >= 0 ? 1 : -1;
      dx = -nz * turn + nx * 0.25; dz = nx * turn + nz * 0.25;
    }
    this.steer(dx, dz, this.chaseSpeed, dt, 14);
  }

  thinkBaby(dt) {
    const g = this.game;
    const nest = g.nestPos();
    if (!nest) return;
    this.homeX = nest.x;
    this.homeZ = nest.z;
    const dp = this.dist(g.player);
    if (dp < 5) {
      this.happy = 0.3;
      this.steer(0, 0, 0, dt);
      this.face(g.player, dt, 4);
    } else {
      this.wander(dt, 1.4, 2.2);
    }
  }

  thinkStranger(dt) {
    const g = this.game;
    const dp = this.dist(g.player);
    if (dp < 6) {
      this.steer(0, 0, 0, dt);
      this.face(g.player, dt, 4);
      this.happy = 0.3;
    } else {
      this.wander(dt, 2.2, 10);
    }
  }
}

const CLIMBERS = new Set(['player', 'partner', 'kid', 'remote']);
export const HOP = 2.9; // auf so hohe Steine springen Spieler und Rudel
const LEAP = 5; // so hohe Kanten überspringen Familienmitglieder, um dem Spieler zu folgen
const LEASH = 13; // so weit entfernt sich ein König von der Mitte seiner Arena
const PACK_RANGE = 6; // Abstand des Spielers zum König, bis zu dem das Rudel mitkämpft
// Beim Herauslaufen aus dem Warnkreis auch den Weg am Rand entlang berücksichtigen.
function leadsAway(p, area) {
  const dx = p.pos.x - area.x, dz = p.pos.z - area.z, d = Math.hypot(dx, dz) || 0.01;
  return d >= area.r + p.radius || (dx * p.vel.x + dz * p.vel.z) / d > p.runSpeed * 0.5;
}
// Stark verletzt: weniger als die Hälfte der Lebenspunkte
export const isHurt = (c) => !c.down && !c.resting && c.hp < c.maxHp / 2;

// ---------------------------------------------------------------------------
// Bosse
// ---------------------------------------------------------------------------
export class Boss extends Creature {
  constructor(game, o) {
    super(game, { ...o, kind: 'boss', crown: true });
    this.index = o.index;
    this.arena = o.arena;
    this.state = 'idle';
    this.nextAtk = 2;
    this.engaged = false;
    this.teamBonus = false;
    this.attacks = o.def.attacks;
    this.recover = 0;
    this.tempo = o.def.tempo || 1; // > 1 = kürzere Pausen zwischen den Angriffen
    this.hitSet = new Set();
    this.heavyT = HEAVY_PAUSE * 0.6; // bis zum nächsten Spezialangriff
    this.castNo = 0;
    this.witnesses = new Map(); // wer an diesem Kampf beteiligt war (siehe BossSync)
    this.radius = Math.max(0.6, this.rig.length * 0.22);
  }

  get attacking() {
    return this.engaged && this.state !== 'chase' && this.state !== 'recover';
  }

  canPackAttack(player) {
    return this.engaged && !this.attacking && player && !player.down && this.dist(player) <= PACK_RANGE;
  }

  setTeamBonus(active) {
    if (this.teamBonus === active) return;
    this.teamBonus = active;
    if (active) {
      this.marker = this.game.overlay.marker('!!!', 'team-bonus');
      this.marker.target = this;
      this.marker.offset = -0.32;
    } else {
      this.game.overlay.removeMarker(this.marker);
      this.marker = null;
    }
  }

  takeHit(amount, from) {
    const coop = this.game.coop;
    if (coop.active && !coop.isHost) return coop.bossSync.requestHit(this, from);
    // Alle Treffer laufen beim Gastgeber zusammen. Erst hier den Bonus anwenden.
    const hit = super.takeHit(this.teamBonus ? amount * 1.5 : amount, from);
    if (hit && this.passive && !this.engaged && this.hp > 0) this.engage();
    return hit;
  }

  engage() {
    this.engaged = true;
    this.witnesses.clear();
    this.state = 'chase';
    this.nextAtk = 1.2;
  }

  inArena(p, range = 24) {
    return Math.hypot(p.pos.x - this.arena.x, p.pos.z - this.arena.z) < range && this.reaches(p);
  }

  // Unter der Westbrücke verläuft der Spiralpfad. Nur die obere Ebene zählt zur Arena.
  reaches(p) {
    return this.index !== MOUNTAIN || this.game.world.heightAt(p.pos.x, p.pos.z, p.pos.y) > this.arena.h - 3;
  }

  think(dt, players, threats, waiting) {
    const g = this.game, a = this.arena;
    threats = threats.filter((t) => this.reaches(t));
    const p = this.nearestThreat(t => this.inArena(t) ? Infinity : 0, players);
    const homeD = Math.hypot(this.pos.x - a.x, this.pos.z - a.z);

    if (!this.engaged) {
      if (!waiting.some(t => this.inArena(t))) this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.02 * dt);
      if (homeD > 2) this.steer(a.x - this.pos.x, a.z - this.pos.z, this.def.walk * 1.5, dt, 5);
      else {
        this.steer(0, 0, 0, dt);
        if (p) this.face(p, dt, 2);
      }
      // Nur der Gastgeber startet den ersten Kampf durch Annäherung.
      if (!this.passive && players.some(t => t.kind !== 'remote' && !t.down && this.inArena(t, 14))) this.engage();
      return;
    }
    if (!p) {
      this.engaged = false;
      this.state = 'idle';
      this.windup = 0;
      this.clearWarning();
      this.vel.set(0, 0, 0);
      return;
    }
    // Im Kampf regenerieren nur die späteren Könige einige Lebenspunkte pro Sekunde.
    if (this.def.regen) this.hp = Math.min(this.maxHp, this.hp + this.def.regen * dt);
    this.heavyT -= dt;
    // Ziel: Spieler oder nahes Rudelmitglied
    let t = p;
    const near = this.nearestThreat(() => 4, threats);
    if (near && near !== p && this.dist(p) > 6) t = near;
    this.target = t;
    const dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const reach = this.radius + t.radius + 1.0;
    this.players = players.filter((o) => !o.down && this.inArena(o));

    switch (this.state) {
      case 'chase': {
        this.nextAtk -= dt;
        if (d > reach) {
          // Der König verlässt seinen Steinkreis nicht. Sonst bräche der Kampf ab, wenn man vor ihm wegläuft.
          const [gx, gz] = this.leash(t.pos.x, t.pos.z);
          const mx = gx - this.pos.x, mz = gz - this.pos.z;
          if (Math.hypot(mx, mz) > 0.5) this.steer(mx, mz, this.def.walk * 2.4, dt, 6);
          else { this.steer(0, 0, 0, dt); this.face(t, dt, 6); }
        }
        else { this.steer(0, 0, 0, dt); this.face(t, dt, 6); }
        if (this.nextAtk <= 0) this.chooseAttack(d, reach, threats);
        break;
      }
      case 'windCharge': {
        this.stateT -= dt;
        this.steer(0, 0, 0, dt);
        if (this.stateT > 0.35) this.face(t, dt, 5);
        if (Math.random() < dt * 20) g.fx.spawn(this.pos.x, this.pos.y + 0.2, this.pos.z, { color: 0xc8a878, spread: 3, up: 2, size: 0.18 });
        if (this.stateT <= 0) {
          this.state = 'charging';
          this.stateT = 1.1;
          this.hitSet.clear();
        }
        break;
      }
      case 'charging': {
        this.stateT -= dt;
        const sp = this.def.run;
        this.vel.x = Math.sin(this.heading) * sp;
        this.vel.z = Math.cos(this.heading) * sp;
        for (const th of threats) {
          if (th.down || this.hitSet.has(th)) continue;
          if (this.dist(th) < this.radius + th.radius + 0.4) {
            this.hitSet.add(th);
            th.takeHit(Math.round(this.dmg * 1.3), this);
          }
        }
        if (Math.random() < dt * 30) g.fx.spawn(this.pos.x, this.pos.y + 0.1, this.pos.z, { color: 0xd8c8a8, spread: 2, up: 1.5, size: 0.2 });
        if (this.stateT <= 0 || this.blocked || (homeD > LEASH + 2 && Math.sin(this.heading) * (this.pos.x - a.x) + Math.cos(this.heading) * (this.pos.z - a.z) > 0)) {
          this.vel.set(0, 0, 0);
          this.state = 'recover';
          this.stateT = 1.1;
        }
        break;
      }
      case 'windSwipe': {
        this.stateT -= dt;
        this.steer(0, 0, 0, dt);
        this.face(t, dt, 4);
        if (this.stateT <= 0) {
          this.startAttack();
          for (const th of threats) {
            if (th.down) continue;
            const dd = this.dist(th);
            const ang = Math.abs(angleDiff(this.heading, Math.atan2(th.pos.x - this.pos.x, th.pos.z - this.pos.z)));
            if (dd < this.radius + th.radius + 1.8 && ang < 1.3) th.takeHit(this.dmg, this);
          }
          this.state = 'recover';
          this.stateT = 0.6;
        }
        break;
      }
      case 'cast': {
        this.stateT -= dt;
        this.steer(0, 0, 0, dt);
        if (this.stateT <= 0) {
          const m = MOVES[this.move], zones = this.zones;
          this.showImpact(this.move, zones);
          for (const th of threats) {
            if (!th.down && inZones(zones, th.pos.x, th.pos.z, th.radius * 0.6)) th.takeHit(Math.round(this.dmg * m.dmg), this);
          }
          if (m.then) this.cast(m.then);
          else {
            this.state = 'recover';
            this.stateT = m.rest || 0.8;
            this.warning = null;
          }
        }
        break;
      }
      case 'windStomp': {
        this.stateT -= dt;
        this.steer(0, 0, 0, dt);
        if (this.stateT <= 0) {
          this.shockwave(4.2, threats);
          this.state = 'recover';
          this.stateT = 0.8;
        }
        break;
      }
      case 'slam': {
        if (!this.air) {
          this.shockwave(this.slamR, threats);
          this.vel.set(0, 0, 0);
          this.state = 'recover';
          this.stateT = 0.9;
        }
        break;
      }
      case 'recover': {
        this.stateT -= dt;
        this.steer(0, 0, 0, dt);
        if (Math.random() < dt * 6) g.fx.spawn(this.pos.x, this.pos.y + this.rig.height, this.pos.z, { color: 0xfff3a0, spread: 1.5, up: 1, gravity: 0, size: 0.16, life: 0.6 });
        if (this.stateT <= 0) { this.state = 'chase'; this.nextAtk = (0.9 + Math.random() * 1.4) / this.tempo; }
        break;
      }
      default: this.state = 'chase';
    }
  }

  // Nächster Punkt zum Ziel innerhalb des Steinkreises
  leash(x, z) {
    const a = this.arena, dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz);
    const k = d > LEASH ? LEASH / d : 1;
    return [a.x + dx * k, a.z + dz * k];
  }

  // Angekündigter Flächenangriff: Zone und Restzeit. full = rundum gefährlich, also nur weg vom König sicher
  areaAttack() {
    const w = this.warning;
    if (!w || (this.state !== 'windStomp' && this.state !== 'slam' && this.state !== 'cast')) return null;
    if (w.shape === 'ring') return { boss: this, x: w.args[0], z: w.args[2], r: w.args[3], t: w.remaining, full: true };
    const zones = unpackZones(w.args[1]), o = zones[0];
    return { boss: this, zones, x: o.x, z: o.z, r: o.r, t: w.remaining, full: zones.length === 1 && o.arc >= Math.PI && !o.inner && !o.w };
  }

  zonesOf(key) {
    return buildZones(key, this, this.target || this, this.players || [], (x, z) => this.leash(x, z));
  }

  cast(key) {
    const m = MOVES[key];
    this.zones = this.zonesOf(key);
    this.state = 'cast';
    this.stateT = m.time;
    this.move = key;
    this.castNo++;
    if (m.heavy) this.heavyT = HEAVY_PAUSE;
    this.warn('zones', this.pos.y, packZones(this.zones), m.time);
    this.warning.move = key;
    this.warning.no = this.castNo;
    this.announce(key, m.time);
  }

  // Lohnt sich der Angriff gerade? Vorn wird gezielt, hinten muss schon jemand stehen.
  useful(key, d, threats) {
    const m = MOVES[key];
    if (m.heavy && this.heavyT > 0) return false;
    if (m.at === 'players') return true;
    if (!m.dir || m.then) return d < m.r * 0.9;
    const zones = this.zonesOf(key);
    return threats.some((th) => !th.down && inZones(zones, th.pos.x, th.pos.z));
  }

  // Schaden, den dieser König anrichten kann (prüft Meldungen im Koop)
  canDeal(amount) {
    return amount === this.dmg || amount === Math.round(this.dmg * 1.3)
      || Object.values(MOVES).some((m) => amount === Math.round(this.dmg * m.dmg));
  }

  // Ansage und Ton, bei Gastgeber und Gästen
  announce(key, time) {
    const g = this.game, m = MOVES[key];
    this.castShow = { m, t: 0, time };
    if (this.dist(g.player) > 30) return;
    g.audio.bossCue(m.sound, time, !!m.heavy);
    if (m.name) g.overlay.float(`⚠️ ${m.name}`, this.pos.x, this.pos.y + this.rig.height + 1.2, this.pos.z, 'heavy');
  }

  showImpact(key, zones) {
    const g = this.game, m = MOVES[key], strong = m.dmg >= 1.5;
    this.startAttack();
    if (this.dist(g.player) > 30) return;
    g.shake(strong ? 0.7 : 0.25);
    g.audio.bossHit(m.sound, strong);
    const n = (strong ? 80 : 32) + zones.length * 8;
    for (let i = 0; i < n; i++) {
      const o = zones[i % zones.length], s = o.w ? (Math.random() - 0.5) * o.w : 0;
      const a = o.heading + (o.w ? 0 : (Math.random() * 2 - 1) * o.arc);
      const r = o.w ? Math.random() * o.r : o.inner + (o.r - o.inner) * Math.sqrt(Math.random());
      const x = o.x + Math.sin(a) * r + Math.cos(a) * s, z = o.z + Math.cos(a) * r - Math.sin(a) * s;
      g.fx.spawn(x, Math.max(WATER_Y, g.world.groundAt(x, z)) + 0.15, z, { color: i % 3 ? m.color : 0xffffff, spread: 1.5, vy: (strong ? 5 : 3) * (0.5 + Math.random()), size: strong ? 0.32 : 0.22 });
    }
  }

  updateVisual(dt, time) {
    const c = this.castShow;
    this.castK = c && this.state === 'cast' ? Math.min(1, c.t / c.time) : this.state === 'windCharge' || this.state === 'windSwipe' ? 0.6 : 0;
    super.updateVisual(dt, time);
    if (!c) return;
    if (this.state !== 'cast') { this.castShow = null; return; }
    c.t = Math.min(c.time, c.t + dt);
    // Kraft sammeln: aufblähen, in der Farbe des Angriffs glühen, bei Spezialangriffen Funken
    const k = c.t / c.time, strong = c.m.dmg >= 1.5;
    this.rig.inner.scale.setScalar(this.rig.scale * (1 + k * (strong ? 0.16 : 0.06)));
    tint.set(c.m.glow ?? c.m.color).multiplyScalar((strong ? 0.55 : 0.25) * k * (0.7 + 0.3 * Math.sin(time * (10 + k * 14))));
    this.material.emissive.add(tint);
    if (strong && this.dist(this.game.player) < 40 && Math.random() < dt * 40) {
      const a = Math.random() * Math.PI * 2, r = 3;
      this.game.fx.spawn(this.pos.x + Math.sin(a) * r, this.pos.y + 0.4 + Math.random() * 1.5, this.pos.z + Math.cos(a) * r,
        { color: c.m.color, vx: -Math.sin(a) * r * 1.8, vz: -Math.cos(a) * r * 1.8, vy: 0.8, gravity: 0, size: 0.18, life: 0.5 });
    }
  }

  chooseAttack(d, reach, threats) {
    const g = this.game, t = this.target;
    let opts = this.attacks.filter((a) => (MOVES[a] ? this.useful(a, d, threats) : a !== 'swipe' || d < reach + 1.5));
    // Ein bereiter Spezialangriff kommt öfter dran, sonst nicht zweimal dasselbe hintereinander
    const heavy = opts.filter((a) => MOVES[a]?.heavy);
    if (heavy.length && Math.random() < 0.5) opts = heavy;
    else if (opts.some((a) => a !== this.lastAttack)) opts = opts.filter((a) => a !== this.lastAttack);
    const kind = opts.length ? opts[Math.floor(Math.random() * opts.length)] : 'swipe';
    if (kind === 'swipe' && d > reach + 1.5) { this.nextAtk = 0.3; return; }
    this.lastAttack = kind;
    if (MOVES[kind]) {
      if (!MOVES[kind].dir || MOVES[kind].then) this.heading = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
      this.cast(kind);
    } else if (kind === 'charge') {
      this.state = 'windCharge';
      this.stateT = 0.95;
      this.heading = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
      this.warn('line', this.pos.x, this.pos.y, this.pos.z, this.heading, Math.min(14, this.def.run * 1.1), this.radius * 2.2, 0.95);
    } else if (kind === 'swipe') {
      this.state = 'windSwipe';
      this.stateT = 0.6;
      this.warn('ring', this.pos.x + Math.sin(this.heading) * reach * 0.6, this.pos.y, this.pos.z + Math.cos(this.heading) * reach * 0.6, reach, 0.6);
    } else if (kind === 'stomp') {
      this.state = 'windStomp';
      // Lang genug, dass der Spieler sein Rudel herausführen kann
      this.stateT = 1.1;
      this.atkT = 1.1;
      this.warn('ring', this.pos.x, this.pos.y, this.pos.z, 4.2, 1.1);
    } else if (kind === 'slam') {
      const [tx, tz] = this.leash(t.pos.x, t.pos.z);
      const T = 1.25; // Flugzeit = Vorwarnung
      this.vy = 14 * T;
      this.air = true;
      this.vel.set((tx - this.pos.x) / T, 0, (tz - this.pos.z) / T);
      this.heading = Math.atan2(tx - this.pos.x, tz - this.pos.z);
      this.slamR = 3.6;
      this.state = 'slam';
      this.warn('ring', tx, g.world.groundAt(tx, tz), tz, this.slamR, T);
    }
  }

  warn(shape, ...args) {
    const duration = args.pop();
    this.warning = { shape, args, remaining: duration };
    this.telegraph = this.game.telegraphs[shape](...args, duration);
  }

  clearWarning() {
    this.warning = null;
    for (const it of [this.telegraph || []].flat()) it.life = 0;
    this.telegraph = null;
  }

  shockwave(r, threats) {
    const { x, z } = this.pos;
    this.showShockwave(r);
    for (const th of threats) {
      if (th.down) continue;
      if (Math.hypot(th.pos.x - x, th.pos.z - z) < r + th.radius) th.takeHit(this.dmg, this);
    }
  }

  showShockwave(r) {
    const g = this.game, { x, z } = this.pos;
    if (this.dist(g.player) > 30) return;
    g.shake(0.35);
    g.fx.burst(x, this.pos.y + 0.2, z, 26, { colors: [0xd8c8a8, 0xffffff, 0xc8b898], spread: r * 2.5, up: 3, size: 0.28 });
    g.audio.play('thud');
  }
}
