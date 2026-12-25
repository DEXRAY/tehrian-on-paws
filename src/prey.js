// Besondere Bewegungen der Beutetiere. Normale Sprünge nutzen dieselbe Physik wie das Rudel.
import { biomeAt, edgeDist } from './world.js';
import { STEP } from './mountain.js';

const hit = [0, 0, null];

// Vor dem Hindernis abspringen, auch wenn das Tier gerade nur spaziert.
export function jumpAhead(m) {
  const w = m.game.world, { x, y, z } = m.pos;
  const speed = Math.hypot(m.vel.x, m.vel.z);
  if (speed < 0.6) return;
  const dx = m.vel.x / speed, dz = m.vel.z / speed;
  const lead = Math.max(0.75, speed * 0.16);
  w.resolveCollision(x + dx * lead, z + dz * lead, m.radius, hit, y, m.perch);
  const obstacle = hit[2] || m.bump;
  let rise = 0;
  if (obstacle && obstacle.top > y && obstacle.top - y <= m.def.jumpHeight
      && (obstacle.x - x) * dx + (obstacle.z - z) * dz > 0) {
    rise = obstacle.top - y;
  }
  // Gämsen setzen auch auf schmalen Felsstufen auf und springen von dort weiter.
  if (m.def.climber) {
    const px = x + dx * 0.8, pz = z + dz * 0.8;
    const step = w.heightAt(px, pz) - w.heightAt(x, z);
    if (Math.abs(step) > STEP && step <= 5 && edgeDist(px, pz) >= 2.5 && biomeAt(px, pz) === m.home) {
      rise = Math.max(rise, 0.25, w.groundAt(px, pz) - y, step);
    }
  }
  if (!rise) return;
  if (m.def.climber) m.jumpFrom = y;
  m.air = true;
  m.vy = Math.sqrt(2 * 28 * (rise + 0.65));
  // Genug Anlauf für einen Stamm, kurze Sätze an der Felswand.
  const pace = rise > m.def.jumpHeight ? 4 : Math.max(6, speed);
  m.vel.set(dx * pace, 0, dz * pace);
}

// Die Flugbahn vor dem Start prüfen. Der Bogen überspannt niedrige Hindernisse,
// der Landeplatz muss frei und für diese Vogelart begehbar sein.
function clearArc(m, dx, dz, length, endY, lift) {
  const w = m.game.world;
  const steps = Math.ceil(length / 0.5);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, x = m.pos.x + dx * length * t, z = m.pos.z + dz * length * t;
    if (biomeAt(x, z) !== m.home || edgeDist(x, z) < 2.5) return false;
    const y = arcHeight(m.pos.y, endY, lift, t);
    if (w.groundAt(x, z) > y + 0.05) return false;
    w.resolveCollision(x, z, m.radius, hit, i === steps ? undefined : y);
    if (Math.hypot(hit[0] - x, hit[1] - z) > 0.01) return false;
  }
  return true;
}

const arcHeight = (start, end, lift, t) => start + (end - start) * t + 4 * lift * t * (1 - t);

export function takeOff(m, threat) {
  const w = m.game.world, { x, y, z } = m.pos;
  // In engen Tälern kann auch schräg hinter dem Vogel ein sicherer Landeplatz liegen.
  const side = Math.random() < 0.5 ? 1 : -1;
  for (const length of [18 + Math.random() * 5, 14, 10]) {
    for (const offset of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.55, -1.55, 1.95, -1.95, 2.35, -2.35]) {
      const angle = m.heading + side * offset, dx = Math.sin(angle), dz = Math.cos(angle);
      const tx = x + dx * length, tz = z + dz * length;
      if (Math.hypot(tx - threat.pos.x, tz - threat.pos.z) < 10) continue;
      if (!w.canStand(tx, tz) || (!m.def.swim && w.isWater(tx, tz))) continue;
      const endY = w.groundAt(tx, tz), lift = length * 0.28;
      if (Math.abs(endY - y) > lift || !clearArc(m, dx, dz, length, endY, lift)) continue;
      m.glide = { x, y, z, tx, tz, endY, lift, t: 0, duration: length / (m.def.run * 1.45) };
      m.heading = angle;
      m.vel.set(dx * m.def.run * 1.45, 0, dz * m.def.run * 1.45);
      m.knock.set(0, 0, 0);
      m.air = true;
      m.blocked = m.inWater = false;
      return;
    }
  }
}

export function fly(m, dt) {
  const f = m.glide;
  f.t = Math.min(1, f.t + dt / f.duration);
  const height = arcHeight(f.y, f.endY, f.lift, f.t);
  m.vy = (f.endY - f.y + 4 * f.lift * (1 - 2 * f.t)) / f.duration;
  m.pos.set(f.x + (f.tx - f.x) * f.t, height, f.z + (f.tz - f.z) * f.t);
  m.speedNow = m.vel.length();
  if (f.t === 1) {
    m.air = false;
    m.glide = null;
    m.vy = m.speedNow = m.blockT = 0;
    m.vel.set(0, 0, 0);
    m.inWater = m.game.world.isWater(f.tx, f.tz);
    m.groundedT = 3;
    m.state = 'idle';
    m.stateT = 1.5;
    m.lastThreat = null;
  }
}
