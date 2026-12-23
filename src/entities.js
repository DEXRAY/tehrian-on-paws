// Tiere in der Welt: Bewegung, Kollision und Verhalten (KI).
import * as THREE from '../vendor/three.module.js';
import { createRig, animateRig } from './models.js';
import { creatureMaterial } from './materials.js';
import { GFX } from './gfx.js';
import { biomeAt, edgeDist, WATER_Y } from './world.js';
import { LOW_DETAIL } from './device.js';
import { turnTowards, angleDiff } from './util.js';

const tmp2 = [0, 0];

export class Creature {
  constructor(game, o) {
    this.game = game;
    this.kind = o.kind; // wild | boss | player | partner | kid | baby | stranger
    this.key = o.key;
    this.def = o.def;
    this.colors = o.colors;
    this.size = o.size ?? o.def.size;
    this.material = creatureMaterial(o.kind !== 'player' && o.kind !== 'preview');
    this.rig = createRig(o.def.model, o.def.params, o.colors, this.size, { crown: o.crown, material: this.material, tongue: o.kind === 'player' });
    this.root = this.rig.root;
    game.scene.add(this.root);
    this.pos = new THREE.Vector3(o.x, game.world.groundAt(o.x, o.z), o.z);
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
    this.happy = 0;
    this.crouch = false;
    this.stamina = o.def.tire ?? 4;
    this.inWater = false;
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
    if (edgeDist(x, z) < 2.5) return false;
    const w = this.game.world;
    const h = w.heightAt(x, z);
    const cur = this.air ? this.pos.y : w.heightAt(this.pos.x, this.pos.z);
    if (h - cur > (this.air ? 0.35 : 1.01)) return false;
    if (this.kind === 'wild' || this.kind === 'boss' || this.kind === 'stranger' || this.kind === 'baby') {
      if (biomeAt(x, z) !== this.home) return false;
      if (!this.def.swim && h < WATER_Y && !this.inWater && this.kind !== 'baby') return false;
    } else {
      const dx = x - this.pos.x, dz = z - this.pos.z;
      const d = Math.hypot(dx, dz);
      const px = d > 1e-4 ? x + (dx / d) * 0.6 : x, pz = d > 1e-4 ? z + (dz / d) * 0.6 : z;
      if (!this.game.isBiomeOpen(biomeAt(x, z)) || !this.game.isBiomeOpen(biomeAt(px, pz))) return false;
    }
    return true;
  }

  physics(dt) {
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
    w.resolveCollision(this.pos.x, this.pos.z, this.radius, tmp2);
    if ((tmp2[0] !== this.pos.x || tmp2[1] !== this.pos.z) && this.canEnter(tmp2[0], tmp2[1])) {
      this.pos.x = tmp2[0]; this.pos.z = tmp2[1];
    }
    const ground = w.groundAt(this.pos.x, this.pos.z);
    this.inWater = w.heightAt(this.pos.x, this.pos.z) < WATER_Y;
    if (this.air) {
      this.vy -= 28 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= ground) {
        this.pos.y = ground;
        this.air = false;
        this.vy = 0;
        if (this.onLand) this.onLand();
      }
    } else {
      this.pos.y += (ground - this.pos.y) * Math.min(1, dt * 14);
    }
    this.speedNow = Math.hypot(vx, vz);
  }

  takeHit(amount, from) {
    if (!this.alive || this.down || this.invuln > 0) return false;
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

  updateVisual(dt, time) {
    if (this.atkT > 0) {
      this.atkT -= dt;
      this.atk = Math.sin(Math.max(0, this.atkT) / 0.28 * Math.PI);
    } else this.atk = this.windup > 0 ? -0.6 : 0;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.heading;
    const ref = this.def.run || (this.def.stats && this.def.stats.run) || 8;
    animateRig(this.rig, dt, {
      move: Math.min(1, this.speedNow / ref),
      time, attack: this.atk, crouch: this.crouch, air: this.air,
      down: this.down, hop: this.def.hop, happy: this.happy > 0, tired: this.tired || 0, fear: this.fear || 0,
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
    const g = this.game;
    const beh = this.def.behavior;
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
    if (this.state === 'return') {
      const dx = this.homeX - this.pos.x, dz = this.homeZ - this.pos.z;
      this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.15 * dt);
      if (Math.hypot(dx, dz) < 2 || this.blocked) { this.state = 'idle'; this.stateT = 1; }
      else this.steer(dx, dz, this.def.walk * 1.5, dt, 6);
      return;
    }
    if (beh === 'grumpy') {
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
    // Beutetiere (prey / brave)
    const p = g.player;
    let fleeing = this.state === 'flee';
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
      if (!fleeing && threat === p && p.crouch && !p.air) {
        this.scare = 0.75;
        this.fear = 1;
        return;
      }
      if (!fleeing) { this.state = 'flee'; this.calm = 0; }
      this.calm = 0;
      this.fear = Math.max(0, (this.fear || 0) - dt * 2);
      this.flee(dt, time, threat);
    } else if (fleeing) {
      this.calm = (this.calm || 0) + dt;
      this.fear = Math.max(0, (this.fear || 0) - dt * 2);
      if (this.lastThreat) this.flee(dt, time, this.lastThreat, 0.6);
      if (this.calm > 1.8) { this.state = 'idle'; this.stateT = 1 + Math.random() * 2; }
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
    const d = Math.hypot(ax, az) || 1;
    ax /= d; az /= d;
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
  }

  onHurt(from) {
    if (this.kind !== 'wild' || !from) return;
    this.scare = 0;
    const beh = this.def.behavior;
    if (beh === 'grumpy' || beh === 'brave') {
      this.state = 'fight';
      this.target = from;
      this.fightT = 5;
    } else {
      this.state = 'flee';
      this.lastThreat = from;
      this.calm = 0;
    }
  }

  thinkPack(dt) {
    const g = this.game, p = g.player;
    if (this.dist(p) > 42 && !p.down) {
      g.teleportNearPlayer(this);
      return;
    }
    const T = g.packTarget;
    if (T && T.alive && !T.down && T.dist(p) < 30 && !p.down) {
      const area = T.kind === 'boss' && T.areaAttack();
      if (area && leadsAway(p, area)) {
        this.windup = 0;
        this.retreat(dt, area, p);
      } else if (isHurt(this)) {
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

  // Dem Spieler folgen, auch Kanten hinauf
  follow(dt, x, z, p) {
    const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    let speed = 0;
    if (d > 6) speed = p.runSpeed * 1.08;
    else if (d > 1.0) speed = Math.max(p.speedNow * 1.05, Math.min(p.walkSpeed, d * 2.2));
    if (speed > 0) {
      const leapt = this.leap(dx, dz);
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
      if (d < (this.bestD ?? Infinity) - 0.4 || d < 3) { this.bestD = d; this.stuckT = 0; }
      else if (held || this.blockT > 0) this.stuckT = (this.stuckT || 0) + dt;
      else this.bestD = Math.max(this.bestD, d - 2);
      if (this.stuckT > 1.2) { this.game.teleportNearPlayer(this); this.stuckT = 0; this.bestD = Infinity; }
    } else {
      this.steer(0, 0, 0, dt);
      this.heading = turnTowards(this.heading, p.heading, dt * 3);
    }
  }

  // Versperrt eine Kante den Weg in diese Richtung, darüberspringen. Gibt zurück, ob das Tier springt.
  leap(dx, dz) {
    if (this.air) return true;
    if (!this.blocked) return false;
    const d = Math.hypot(dx, dz);
    if (d < 0.5) return false;
    const w = this.game.world, here = w.heightAt(this.pos.x, this.pos.z);
    let top = here;
    for (const s of [0.5, 1]) top = Math.max(top, w.heightAt(this.pos.x + dx / d * s, this.pos.z + dz / d * s));
    if (top - here <= 1.01 || top - here > LEAP) return false;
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

// So viele Radien muss der Spieler von einem Rundumangriff weg sein, damit ihm das Rudel folgt
const SAFE = 1.5;
const LEAP = 5; // so hohe Kanten überspringen Familienmitglieder, um dem Spieler zu folgen
const LEASH = 13; // so weit entfernt sich ein König von der Mitte seiner Arena
// Der Spieler ist weit genug weg oder rennt gerade deutlich aus der Gefahrenzone heraus.
// Bleibt er am König stehen, greift das Rudel weiter an und wird mit getroffen.
function leadsAway(p, area) {
  const dx = p.pos.x - area.x, dz = p.pos.z - area.z, d = Math.hypot(dx, dz) || 0.01;
  return d >= area.r * SAFE || (dx * p.vel.x + dz * p.vel.z) / d > p.runSpeed * 0.5;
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
    this.attacks = o.def.attacks;
    this.recover = 0;
    this.tempo = o.def.tempo || 1; // > 1 = kürzere Pausen zwischen den Angriffen
    this.hitSet = new Set();
    this.witnesses = new Map(); // wer an diesem Kampf beteiligt war (siehe BossSync)
    this.radius = Math.max(0.6, this.rig.length * 0.22);
  }

  takeHit(amount, from) {
    const coop = this.game.coop;
    if (coop.active && !coop.isHost) return coop.bossSync.requestHit(this, from);
    return super.takeHit(amount, from);
  }

  inArena(p, range = 24) {
    return Math.hypot(p.pos.x - this.arena.x, p.pos.z - this.arena.z) < range;
  }

  think(dt, players, threats, waiting) {
    const g = this.game, a = this.arena;
    const p = this.nearestThreat(t => this.inArena(t) ? Infinity : 0, players);
    const homeD = Math.hypot(this.pos.x - a.x, this.pos.z - a.z);

    if (!this.engaged) {
      if (!waiting.some(t => this.inArena(t))) this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.1 * dt);
      if (homeD > 2) this.steer(a.x - this.pos.x, a.z - this.pos.z, this.def.walk * 1.5, dt, 5);
      else {
        this.steer(0, 0, 0, dt);
        if (p) this.face(p, dt, 2);
      }
      // Im Koop beginnt nur der Gastgeber einen Kampf. Danach geht er weiter, solange jemand in der Arena steht.
      if (players.some(t => t.kind !== 'remote' && !t.down && this.inArena(t, 14))) {
        this.engaged = true;
        this.witnesses.clear();
        this.state = 'chase';
        this.nextAtk = 1.2;
      }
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
    // Starke Könige erholen sich im Kampf: Wer zu wenig austeilt, kommt nicht dagegen an
    if (this.def.regen) this.hp = Math.min(this.maxHp, this.hp + this.def.regen * dt);
    // Ziel: Spieler oder nahes Rudelmitglied
    let t = p;
    const near = this.nearestThreat(() => 4, threats);
    if (near && near !== p && this.dist(p) > 6) t = near;
    this.target = t;
    const dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const reach = this.radius + t.radius + 1.0;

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
        if (this.nextAtk <= 0) this.chooseAttack(d, reach);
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

  // Angekündigter Rundumangriff (Stampfen oder Sprung): Mitte, Reichweite, Restzeit
  areaAttack() {
    const w = this.warning;
    if (!w || (this.state !== 'windStomp' && this.state !== 'slam')) return null;
    return { boss: this, x: w.args[0], z: w.args[2], r: w.args[3], t: w.remaining };
  }

  chooseAttack(d, reach) {
    const g = this.game, t = this.target;
    const opts = this.attacks.filter((a) => a !== 'swipe' || d < reach + 1.5);
    const kind = opts.length ? opts[Math.floor(Math.random() * opts.length)] : 'swipe';
    if (kind === 'swipe' && d > reach + 1.5) { this.nextAtk = 0.3; return; }
    if (kind === 'charge') {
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
    if (this.telegraph) this.telegraph.life = 0;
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
