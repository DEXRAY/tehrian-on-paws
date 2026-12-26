// Glutherz-Tal. Der Pass überquert den Spiralpfad, ohne ihn zu unterbrechen.
// Die beiden Höhen liegen 15 m auseinander. Auch beim Springen bleibt klar,
// ob ein Tier von der Brücke oder vom unteren Weg kommt.
import { clamp, smoothstep } from './util.js';
import { PEAK_Y } from './mountain.js';

export const VALLEY = 9;
export const PASS_X = -210;
export const BRIDGE = { east: -193, west: PASS_X - 1, halfWidth: 3, y: PEAK_Y + 0.06 };
export const onBridge = (x, z, y) => x <= BRIDGE.east && x >= BRIDGE.west && Math.abs(z) <= BRIDGE.halfWidth && y >= PEAK_Y - 1;
export const CRATER = { x: -282, z: -6, y: 28 };
export const GROTTOS = [
  { x: -265, z: -44, rot: 0.35 },
  { x: -275, z: 41, rot: Math.PI - 0.48 },
];
export const VENTS = [[-234, -3.5], [-245, 5], [-258, -8], [-246, -25], [-268, 22], [-289, 20], [-283, -32]];

// Der helle Weg gabelt sich vor dem ersten Lavastrom. Wo er die Lava kreuzt,
// ist sie zu einem festen, etwas erhöhten Damm erstarrt.
export const VALLEY_PATHS = [
  [[-190, 0], [-221, 0], [-236, 1], [-246, 0], [-258, -3]],
  [[-246, 0], [-248, -10], [-255, -19], [-254, -28], [-262, -38], [-264, -41]],
  [[-246, 0], [-248, 9], [-256, 16], [-262, 27], [-271, 34], [-273, 38]],
  [[-262, -38], [-274, -36], [-287, -29], [-299, -15], [-301, 1], [-293, 15], [-284, 25], [-271, 34]],
];

// Abstand zum Felsrand. Nur der schmale Sattel berührt das alte Gebiet.
export function valleyEdge(x, z) {
  const rim = 47 - Math.hypot(x + 262, z * 0.78) + 1.4 * Math.sin(z * 0.21 + x * 0.08) + 0.8 * Math.cos(x * 0.41);
  return Math.max(rim, Math.min(7 - Math.abs(z), -x - 199, x + 238));
}

function distanceToLine(x, z, points) {
  let d = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = points[i - 1], dx = points[i][0] - a, dz = points[i][1] - b;
    const t = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz), 0, 1);
    d = Math.min(d, (x - a - t * dx) ** 2 + (z - b - t * dz) ** 2);
  }
  return Math.sqrt(d);
}

const FLOWS = [
  [1.1, [[-218, -5], [-226, -6], [-231, -11], [-234, -18], [-240, -22], [-244, -29]]],
  [1.35, [[-218, 5], [-223, 7], [-230, 6], [-236, 10], [-239, 19], [-246, 25]]],
  [2.4, [[-282, -6], [-274, -6], [-269, -3], [-263, -5], [-257, -2], [-255, 7], [-248, 16], [-246, 25], [-240, 32]]],
  [1.8, [[-282, -6], [-278, -14], [-274, -20], [-266, -18], [-260, -23], [-251, -22], [-244, -29], [-240, -37]]],
  [1.65, [[-282, -6], [-284, 2], [-281, 7], [-283, 13], [-278, 19], [-282, 27], [-290, 32]]],
  [1.25, [[-282, -6], [-288, -9], [-293, -15], [-301, -18]]],
  [1.1, [[-282, -6], [-285, -13], [-283, -18], [-287, -26], [-281, -35]]],
  [1.1, [[-282, -6], [-275, 1], [-271, 8], [-266, 10], [-261, 19], [-253, 23], [-246, 25]]],
];

// Feldmitten für Gelände, Karte, Kollision und den animierten Boden-Shader.
// Rot = Entfernung zur Lava, Grün = Weg, Blau = Quellwasser, Alpha = Tal.
export const FIELD = { x: -328, z: -80, size: 160 };
export function fieldIndex(x, z) {
  return 4 * ((Math.floor(z) - FIELD.z) * FIELD.size + Math.floor(x) - FIELD.x);
}
export function valleyField(noise) {
  const data = new Uint8Array(FIELD.size * FIELD.size * 4);
  for (let x = FIELD.x + 0.5; x < PASS_X; x++) for (let z = FIELD.z + 0.5; z < -FIELD.z; z++) {
    const k = fieldIndex(x, z), rough = noise(x * 0.37, z * 0.37) - 0.5;
    const path = Math.min(...VALLEY_PATHS.map((pts) => distanceToLine(x, z, pts)));
    let lava = Math.hypot(x - CRATER.x, z - CRATER.z) - 5.7;
    for (const [width, pts] of FLOWS) lava = Math.min(lava, distanceToLine(x, z, pts) - width);
    for (const [a, b] of [[-240, 32], [-240, -37], [-290, 32], [-256, 5]]) lava = Math.min(lava, Math.hypot(x - a, z - b) - 4.2);
    lava = Math.max(lava + rough * 1.6, 2.7 - path);
    let spring = 0;
    for (const c of GROTTOS) {
      const dx = x - c.x, dz = z - c.z;
      const u = dx * Math.cos(c.rot) - dz * Math.sin(c.rot), v = dx * Math.sin(c.rot) + dz * Math.cos(c.rot);
      spring = Math.max(spring, smoothstep(2.4, 1.45, Math.hypot(u + 3.3, (v - 4.6) * 0.78) + rough * 0.65));
    }
    data[k] = clamp(128 - 30 * lava, 0, 255);
    data[k + 1] = 255 * smoothstep(2.5, 1.25, path + rough * 0.6);
    data[k + 2] = 255 * spring;
    data[k + 3] = 255;
  }
  return data;
}

export function valleyHeight(x, z, edge, field, noise) {
  const dx = x - CRATER.x, dz = z - CRATER.z, r = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
  const k = fieldIndex(x, z), lava = field[k] / 255, path = field[k + 1] / 255;
  const jag = noise(x * 0.28, z * 0.28) - 0.5;
  const ribs = 1.4 * Math.cos(7 * a + r * 0.22) + 1.1 * Math.sin(13 * a) + 2 * jag;
  const rim = CRATER.y + ribs * 0.9 - 0.9 * Math.cos(a);
  const cone = Math.min(rim - Math.max(0, 6 - r) * 1.4, rim - Math.max(0, r - 6) * 1.67 + ribs);
  // Sanfter Abstieg mit Blick über die Lavaströme. Glatte Wege durch rauen Basalt.
  const ramp = clamp((x + 254) * 0.5, 0, PEAK_Y - 5) * smoothstep(42, 6, Math.abs(z));
  const rough = (noise(x * 0.09, z * 0.09) - 0.5) * 3.2 + jag * 0.9;
  const floor = 5 + ramp + (1 - 0.88 * path) * rough * smoothstep(-215, -226, x);
  const wall = smoothstep(5, -10, edge) * (17 + 5 * jag + 3 * Math.sin(z * 0.37 + x * 0.16))
    * smoothstep(-16, -10, edge) * (1 - 0.83 * smoothstep(8, 19, ramp));
  return Math.max(floor + wall, cone - path * 5, CRATER.y - 2 - Math.max(0, r - 5) * 2.2 - path * 5)
    - 0.65 * smoothstep(0.28, 0.65, lava);
}
