// Flucht aus dem Kampf und Rückkehr: Familienmitglieder verlassen das Bild und kommen auch
// von außerhalb wieder hereingelaufen. „Außerhalb“ bestimmt die Kamera des jeweiligen Spielers.
import { biomeAt, edgeDist } from './world.js';
import { VALLEY } from './valley.js';
import { MOUNTAIN } from './farlands.js';
import { STEP as MOUNTAIN_STEP } from './mountain.js';

const LEAP = 5; // so hohe Kanten überspringen Familienmitglieder
const STEP = 1.2;
const LOOK = 38; // so weit wird nach dem Bildrand gesucht
const FLIGHT_TIME = 8; // spätestens dann löst sich ein flüchtendes Tier auf
const hit = [0, 0];

// Ganzes Tier außerhalb des Bildes?
export function offscreen(game, m, x, z) {
  return !game.onScreen(x, game.world.groundAt(x, z) + m.rig.height * 0.5, z, m.rig.length * 0.6 + 0.4);
}

// Aufwand für einen Schritt. Infinity: kein Durchkommen
function stepCost(game, m, x0, z0, x1, z1) {
  const biome = biomeAt(x1, z1);
  if (edgeDist(x1, z1) < 3 || !game.isBiomeOpen(biome)) return Infinity;
  if (biome === VALLEY && !game.world.canStand(x1, z1)) return Infinity;
  const rise = game.world.heightAt(x1, z1, m.pos.y) - game.world.heightAt(x0, z0, m.pos.y);
  // Auf dem Spiralpfad versperren Felswände auch bergab den Fluchtweg.
  if (biome === MOUNTAIN && Math.abs(rise) > MOUNTAIN_STEP) return Infinity;
  if (rise > LEAP) return Infinity;
  game.world.resolveCollision(x1, z1, m.radius, hit);
  const bump = Math.hypot(hit[0] - x1, hit[1] - z1);
  return STEP + (rise > 1.01 ? 5 : 0) + Math.min(6, bump * 5);
}

function pathCost(game, m, x0, z0, x1, z1) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / STEP));
  let cost = 0;
  for (let i = 0; i < n && cost < Infinity; i++) {
    cost += stepCost(game, m, x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n,
      x0 + (x1 - x0) * (i + 1) / n, z0 + (z1 - z0) * (i + 1) / n);
  }
  return cost;
}

// Kurzer Weg aus dem Bild, möglichst weg vom Gegner
function escapeAngle(game, m, threat, last) {
  const away = threat ? Math.atan2(m.pos.x - threat.pos.x, m.pos.z - threat.pos.z) : null;
  let best = m.heading, bestCost = Infinity;
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2, dx = Math.sin(a) * STEP, dz = Math.cos(a) * STEP;
    let { x, z } = m.pos, cost = 0, d = 0;
    if (away != null) cost += (1 - Math.cos(a - away)) * 9;
    if (last != null) cost += (1 - Math.cos(a - last)) * 3;
    for (; d < LOOK; d += STEP) {
      const c = stepCost(game, m, x, z, x + dx, z + dz);
      if (c === Infinity) { cost += 100 - d; break; } // Sackgasse
      cost += c;
      x += dx; z += dz;
      if (offscreen(game, m, x, z)) break;
    }
    if (cost < bestCost) { bestCost = cost; best = a; }
  }
  return best;
}

export function startFlight(m, threat) {
  m.flight = { t: 0, gone: 0, turnT: 0, angle: null, threat };
  m.returning = false;
  m.windup = 0;
  m.crouch = false;
  m.fear = 0.5;
}

export function endFlight(m) {
  m.flight = null;
  m.fear = 0;
}

// Ein Schritt der Flucht. Gibt true zurück, sobald das Tier verschwunden ist.
export function fleeStep(game, m, dt) {
  const f = m.flight;
  f.t += dt;
  f.turnT -= dt;
  if (f.turnT <= 0 || (m.blocked && !m.air && f.turnT < 0.25)) {
    f.angle = escapeAngle(game, m, f.threat, f.angle);
    f.turnT = 0.5;
  }
  const dx = Math.sin(f.angle), dz = Math.cos(f.angle);
  m.leap(dx * 4, dz * 4);
  m.steer(dx, dz, Math.max(m.chaseSpeed, m.def.stats.run) * 1.15, dt, 13);
  m.physics(dt);
  // Außerhalb noch kurz weiterrennen, falls sich die Kamera hinterherdreht
  f.gone = offscreen(game, m, m.pos.x, m.pos.z) ? f.gone + dt : 0;
  if (f.gone < 0.5 && f.t < FLIGHT_TIME) return false;
  game.fx.poof(m.pos.x, m.pos.y + 0.5, m.pos.z, 0.6);
  endFlight(m);
  return true;
}

// Setzt das Tier knapp außerhalb des Bildes ab, von wo es zu `to` laufen kann.
// front: nur vor dieser Höhle suchen. Gibt false zurück, wenn es keinen Platz gibt.
export function placeOffscreen(game, m, to, front = null) {
  const turn = Math.random();
  const foes = game.bosses.filter((b) => b.engaged);
  let best = null, bestCost = Infinity;
  for (let i = 0; i < 24; i++) {
    const a = ((i + turn) / 24) * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a);
    if (front && sx * front.fwdX + sz * front.fwdZ < 0.35) continue;
    for (let d = 7; d < LOOK; d += STEP) {
      const x = to.x + sx * d, z = to.z + sz * d;
      if (!offscreen(game, m, x, z)) continue;
      let cost = pathCost(game, m, x, z, to.x, to.z) + Math.random() * 5;
      for (const b of foes) cost += Math.max(0, 14 - Math.hypot(b.pos.x - x, b.pos.z - z)) * 2;
      if (cost < bestCost) { bestCost = cost; best = { x, z }; }
      break;
    }
  }
  if (!best) return false;
  m.pos.set(best.x, game.world.groundAt(best.x, best.z, to.y), best.z);
  m.heading = Math.atan2(to.x - best.x, to.z - best.z);
  m.vel.set(0, 0, 0);
  m.knock.set(0, 0, 0);
  m.vy = m.speedNow = m.blockT = m.stuckT = 0;
  m.air = false;
  m.bestD = Infinity;
  return true;
}
