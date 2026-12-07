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
    this.exhausted = false;
    this.tired = 0; // 0..1, wie erschöpft die Figur aussieht
    this.sweatT = 0;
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
    if (this.air && this.sneakPounce) return 0; // im Sprung aus dem Schleichen unbemerkt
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
    // nach einem Schleichsprung ist Schleichen aus, bis die Taste losgelassen wurde
    if (this.sneakLock && !input.sneak) this.sneakLock = false;
    this.crouch = input.sneak && !this.air && !this.sneakLock;
    const wantSprint = input.sprint && moving && !this.crouch;
    if (wantSprint && this.energy > 0 && !this.exhausted) {
      this.sprinting = true;
      this.energy = Math.max(0, this.energy - dt * 22);
    } else {
      this.sprinting = false;
      // Erschöpft erholt sich das Tier langsamer
      this.energy = Math.min(100, this.energy + dt * (moving ? 14 : 24) * (this.exhausted ? 0.6 : 1));
    }
    if (this.energy <= 0 && !this.exhausted) {
      this.exhausted = true;
      this.game.overlay.float('Puh … keine Puste!', this.pos.x, this.pos.y + this.rig.height + 0.6, this.pos.z, 'warn');
    }
    if (this.exhausted && this.energy > 40) this.exhausted = false;

    let speed = this.crouch ? this.walkSpeed * 0.55 : this.sprinting ? this.runSpeed : this.walkSpeed * (this.exhausted ? 0.8 : 1);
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
      // Aus dem Schleichen heraus wird gesprungen wie im Lauf: ein weiter Sprungangriff
      const sneakJump = this.crouch;
      this.air = true;
      this.crouch = false;
      const fast = sneakJump || this.speedNow > this.walkSpeed * 0.9;
      this.vy = fast ? 8.5 : 9.5;
      if (fast) {
        this.pouncing = true;
        this.sneakPounce = sneakJump;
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
          // ohne Ziel: so weit wie ein Sprung aus vollem Lauf
          const v = Math.max(Math.hypot(this.vel.x, this.vel.z) * 1.18, sneakJump ? this.runSpeed : 0);
          this.vel.set(Math.sin(this.heading) * v, 0, Math.cos(this.heading) * v);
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

  updateVisual(dt, time) {
    // Erschöpfung sichtbar machen: hecheln, Kopf und Schwanz hängen, Schweißtropfen
    const want = this.down ? 0 : this.exhausted ? 1 : this.energy < 30 ? 0.35 : 0;
    this.tired += (want - this.tired) * Math.min(1, dt * 5);
    super.updateVisual(dt, time);
    const g = this.game;
    if (this.tired > 0.6) {
      this.sweatT -= dt;
      if (this.sweatT <= 0) {
        this.sweatT = 0.16;
        const h = this.rig.height, fx = Math.sin(this.heading), fz = Math.cos(this.heading);
        const side = Math.random() < 0.5 ? -1 : 1;
        const x = this.pos.x + fx * this.rig.length * 0.32 + fz * side * 0.22, z = this.pos.z + fz * this.rig.length * 0.32 - fx * side * 0.22;
        g.fx.spawn(x, this.pos.y + h * 0.82, z, { color: Math.random() < 0.5 ? 0x8fd8ff : 0xc8ecff, vx: fz * side * 1.4, vz: -fx * side * 1.4, vy: 2.2, gravity: 9, size: 0.08, life: 0.5 });
      }
    }
    if (!this.sweatMarker) this.sweatMarker = g.overlay.marker('💦', 'sweat');
    this.sweatMarker.target = this;
    this.sweatMarker.visible = this.tired > 0.6;
  }

  remove() {
    if (this.sweatMarker) this.game.overlay.removeMarker(this.sweatMarker);
    super.remove();
  }

  onLand() {
    if (this.pouncing) {
      this.pouncing = false;
      this.game.playerPounceLand();
    }
    if (this.sneakPounce) {
      this.sneakPounce = false;
      // Schleichen nach der Landung beenden (Handy: Knopf aus, Tastatur: C erst loslassen)
      const input = this.game.input;
      if (input.sneakOn) {
        input.sneakOn = false;
        const btn = document.getElementById('t-sneak');
        if (btn) btn.classList.remove('on');
      }
      this.sneakLock = true;
      this.crouch = false;
      // Beute in der Nähe erschrickt erst jetzt – mit einer ganz kurzen Verzögerung zum Nachfassen
      for (const c of this.game.wild) {
        if (!c.alive || c.def.behavior === 'grumpy') continue;
        if (this.dist(c) < c.def.detect) c.startle(0.35);
      }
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
