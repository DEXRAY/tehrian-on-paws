// Dasselbe Nest und dieselben Schlafplätze für Solo und Koop.
import { GFX } from './gfx.js';
import { angleDiff, smoothstep } from './util.js';

export function nestRadius(family) {
  const size = family[0].size;
  const weight = family.reduce((sum, m) => sum + m.size, 0) / size;
  return size * ((GFX.real ? 1.22 : 1.47) + (weight - 1) * (GFX.real ? 0.145 : 0.18));
}

export const SLEEP_DURATION = 6.8;
const SLEEP_SIGNS = [
  { at: 1.95, index: 0 },
  { at: 3.27, index: -1 }, // das jüngste Tier
  { at: 4.65, index: 1 },
];

export function sleepCloseUp(elapsed) {
  return smoothstep(0, 1.25, elapsed) * (1 - smoothstep(SLEEP_DURATION - 1.1, SLEEP_DURATION, elapsed));
}

// Die Eltern ruhen Schulter an Schulter unter dem Überhang. Junge liegen
// quer vor ihren Pfoten und bei großen Familien auch an ihren Flanken.
export function sleepingPlaces(family, cave) {
  const size = family[0].size;
  const half = (GFX.real ? 0.21 : 0.4) * size;
  const length = (GFX.real ? 1 : 1.22) * size;
  const kids = family.slice(2);
  const flanks = Math.min(2, Math.max(0, kids.length - 2));
  const places = [];
  function place(m, across, forward, yaw, side, turn) {
    const x = cave.denX + across * cave.fwdZ + forward * cave.fwdX;
    const z = cave.denZ - across * cave.fwdX + forward * cave.fwdZ;
    places.push({ m, x, z, heading: cave.rot + yaw, side, turn, delay: (places.length * 0.09) % 0.31 });
  }
  const back = kids.length ? -0.59 : -0.28;
  place(family[0], family.length > 1 ? -half : 0, back, 0.05, 1, 0.1);
  if (family[1]) place(family[1], half, back + (kids.length ? 0.14 : 0.34), -0.05, -1, -0.16);
  for (let i = 0; i < flanks; i++) {
    const side = i ? 1 : -1;
    place(kids[i], side * half * 2.98, back + 0.46 + i * 0.1, -side * 0.23, -side, -side * 0.16);
  }
  let front = back + length + half * 0.45;
  for (let i = flanks; i < kids.length; i += 2) {
    const first = kids[i], second = kids[i + 1];
    const width = Math.max(first.size, second?.size || 0) * half / size;
    front += width;
    for (const [j, m] of [first, second].entries()) {
      if (!m) continue;
      const side = j ? 1 : -1;
      const reach = (GFX.real ? 0.94 : 1.16) * m.size;
      place(m, side * reach * (second ? 1 : 0.38), front + side * width * 0.22,
        -side * (j ? 1.32 : 1.51), side, -side * 0.08);
    }
    front += width * 1.17;
  }
  return places;
}

// Aufsteigende Schlafzeichen an der aktuellen Kopfposition, abwechselnd
// über den Eltern und einem der kleinen Tiere.
export function updateSleep(bed, dt, visible = true) {
  const { places, elapsed } = bed;
  bed.elapsed += dt;
  for (const place of places) {
    if (visible) settle(place, dt, bed.elapsed);
    else place.m.root.visible = false;
  }
  if (!visible) return;
  const sign = SLEEP_SIGNS.find(({ at }) => elapsed < at && bed.elapsed >= at);
  if (!sign) return;
  const m = (places.at(sign.index) ?? places[0]).m;
  if (m.game.camera.position.distanceTo(m.pos) > 16) return;
  const head = m.rig.head.getWorldPosition(m.pos.clone());
  m.game.overlay.float('zzZ', head.x, head.y + 0.22 + m.size * 0.32, head.z, 'sleep');
}

function settle({ m, x, z, heading, side, turn, delay }, dt, elapsed) {
  const t = elapsed - delay;
  const waking = smoothstep(SLEEP_DURATION - 0.94, SLEEP_DURATION - 0.1, elapsed);
  const dx = x - m.pos.x, dz = z - m.pos.z;
  const d = Math.hypot(dx, dz);
  // Sanft anlaufen und am eigenen Platz abbremsen. Die übrige Strecke
  // berücksichtigt auch Positionskorrekturen der Mitspieler.
  const progress = smoothstep(0, 0.95, t);
  const previous = smoothstep(0, 0.95, t - dt);
  const k = progress === 1 ? 1 : (progress - previous) / (1 - previous);
  const lie = smoothstep(0.82, 1.45, t) * (1 - waking);
  m.pos.x += dx * k;
  m.pos.z += dz * k;
  m.pos.y = m.game.world.groundAt(m.pos.x, m.pos.z) + 0.11 * smoothstep(0.36, 0.95, t) * (1 - waking);
  m.heading += angleDiff(m.heading, d > 0.45 ? Math.atan2(dx, dz) : heading) * Math.min(1, dt * 12 + lie);
  m.speedNow = d * k / Math.max(dt, 0.001);
  m.vel.set(0, 0, 0);
  m.knock.set(0, 0, 0);
  m.air = m.crouch = false;
  m.vy = 0;
  m.sleepPose = lie;
  m.sleepSide = side;
  m.sleepTurn = turn;
  m.root.visible = true;
  m.showHurt(false);
  if (m.marker) m.marker.visible = false;
  m.updateVisual(dt, m.game.time);
}
