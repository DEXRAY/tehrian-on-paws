// Die Spielfigur: Steuerung, Sprungangriff, Ausdauer.
import { Creature } from './entities.js';
import { PLAYABLE } from './data.js';

export class Player extends Creature {
  constructor(game, o) {
    const def = PLAYABLE[o.species];
    super(game, { ...o, kind: 'player', key: o.species, def, hp: 100 });
    this.species = o.species;
    this.stats = def.stats;
    this.energy = 100; // Sprint-Ausdauer
    this.biteCd = 0;
    this.pouncing = false;
    this.sprinting = false;
    this.invuln = 0;
    this.radius = 0.38 * def.size;
    this.applyLevel(1);
  }

  applyLevel(level) {
    const k = level - 1;
    this.maxHp = Math.round(this.stats.hp * (1 + 0.14 * k));
    this.dmg = Math.round(this.stats.dmg * (1 + 0.12 * k) * 10) / 10;
    this.walkSpeed = this.stats.walk;
    this.runSpeed = this.stats.run + Math.min(1.2, k * 0.1);
  }

  // Wie gut Beute den Spieler bemerkt
  detectMul() {
    if (this.crouch) return this.stats.stealth;
    if (this.sprinting) return 1.25;
    return 1;
  }

  control(dt, input, camYaw) {
    if (this.biteCd > 0) this.biteCd -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.down) {
      this.steer(0, 0, 0, dt);
      return;
    }
    const ax = input.axes();
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let mx = fx * ax.y + rx * ax.x, mz = fz * ax.y + rz * ax.x;
    const moving = Math.hypot(mx, mz) > 0.1;
    this.crouch = input.sneak && !this.air;
    const wantSprint = input.sprint && moving && !this.crouch;
    if (wantSprint && this.energy > 0) {
      this.sprinting = true;
      this.energy = Math.max(0, this.energy - dt * 22);
    } else {
      this.sprinting = false;
      this.energy = Math.min(100, this.energy + dt * (moving ? 14 : 24));
    }
    if (this.energy <= 0) this.exhausted = true;
    if (this.exhausted && this.energy > 25) this.exhausted = false;
    if (this.exhausted) this.sprinting = false;

    let speed = this.crouch ? this.walkSpeed * 0.55 : this.sprinting ? this.runSpeed : this.walkSpeed;
    speed *= Math.min(1, Math.hypot(ax.x, ax.y) * 1.2);
    if (this.air && this.pouncing && this.pounceTarget && this.pounceTarget.alive && this.vy < 2) {
      const t = this.pounceTarget;
      if (this.dist(t) < this.radius + t.radius + 0.5) {
        this.pouncing = false;
        this.game.playerPounceLand(t);
      }
    }
    if (this.air) {
      // in der Luft nur sanft lenken
      if (moving) {
        const want = Math.atan2(mx, mz);
        const d = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
        this.heading += Math.max(-dt * 3, Math.min(dt * 3, d));
      }
    } else {
      this.steer(mx, mz, moving ? speed : 0, dt, 14);
    }

    if (input.take('jump') && !this.air) {
      this.air = true;
      const fast = this.speedNow > this.walkSpeed * 0.9;
      this.vy = fast ? 8.5 : 9.5;
      if (fast) {
        this.pouncing = true;
        // Mäusesprung: zielt auf die nächste Beute vor dem Tier
        const T = (2 * this.vy) / 28;
        const tgt = this.game.findPounceTarget(this, 9);
        this.pounceTarget = tgt;
        if (tgt) {
          const tx = tgt.pos.x + tgt.vel.x * T * 0.7, tz = tgt.pos.z + tgt.vel.z * T * 0.7;
          const dx = tx - this.pos.x, dz = tz - this.pos.z;
          const d = Math.hypot(dx, dz) || 1;
          const v = Math.min(d / T, this.runSpeed * 1.5);
          this.heading = Math.atan2(dx, dz);
          this.vel.set((dx / d) * v, 0, (dz / d) * v);
        } else {
          this.vel.x *= 1.18;
          this.vel.z *= 1.18;
        }
      }
      this.game.audio.play('jump');
    }
    if (input.take('bite') && this.biteCd <= 0) {
      this.biteCd = 0.4;
      this.startAttack();
      this.game.playerBite();
    }
  }

  onLand() {
    if (this.pouncing) {
      this.pouncing = false;
      this.game.playerPounceLand();
    }
    this.game.fx.burst(this.pos.x, this.pos.y + 0.05, this.pos.z, 5, { color: 0xd8c8a8, spread: 2, up: 1, size: 0.12 });
  }

  takeHit(amount, from) {
    if (this.invuln > 0) return false;
    const r = super.takeHit(amount, from);
    if (r) this.invuln = 0.45;
    return r;
  }
}
