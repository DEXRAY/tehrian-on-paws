// Die Silberzinnen: ein Berg im Westen hinter der Glutschlucht. Ein Pfad windet sich in fünf Kehren
// die Bergflanke hinauf bis zum Gipfelplateau mit der Arena.
// Gerechnet wird in u = -x (Richtung Weltrand) und z. Die Flanke besteht aus Stufen: Jede Kehre ist eine Terrasse,
// zwischen zwei Terrassen steht eine Felswand. An den Wendepunkten sind beide gleich hoch, dort biegt der Pfad um.
import { clamp, smoothstep } from './util.js';

const LEGS = [160, 167.5, 175, 182.5, 190]; // Abstand der Kehren (u)
const HALF = 24; // halbe Länge einer Kehre (z)
const TURN = 3.6; // Platz hinter dem Wendepunkt
const FRONT = 2.7; // so weit reicht eine Terrasse vor die Pfadmitte
const BASE = 2, GAIN = 4.6; // Höhe am Fuß und Anstieg je Kehre
const STEEP = 4.5; // Neigung der Felswände
export const STEP = 0.9; // höhere Stufen sind hier Felswände, über die man nur springen kann
export const PEAK_Y = BASE + GAIN * LEGS.length;
export const PEAK = { u: 176.5, z: -50, r: 19.5 }; // Gipfelplateau
export const MOUNTAIN_ARENA = [Math.hypot(PEAK.u, PEAK.z), Math.PI - Math.atan2(-PEAK.z, PEAK.u)];

const bend = (z) => 1.1 * Math.sin(z * 0.16 + 0.6); // die Kehren sind leicht geschwungen

// Höhe der Kehre i an der Stelle z: abwechselnd nach Norden und nach Süden ansteigend
function legHeight(i, z) {
  const t = clamp((i % 2 ? z + HALF : HALF - z) / (2 * HALF), 0, 1);
  return BASE + GAIN * (i + t);
}

const segment = (u, z, [ua, za], [ub, zb]) => {
  const du = ub - ua, dz = zb - za, t = clamp(((u - ua) * du + (z - za) * dz) / (du * du + dz * dz), 0, 1);
  return Math.hypot(u - ua - du * t, z - za - dz * t);
};
const SADDLE = [[190, -22], [181, -40]]; // von der letzten Kehre hinüber zum Plateau

// Höhe des Berges über dem Talboden (kleiner als valley = hier ist kein Berg). rough: 0 … 1 (Rauschen)
export function massif(x, z, valley, rough) {
  const u0 = -x;
  if (u0 < 135 || z < -95 || z > 60) return valley;
  const jag = (rough - 0.5) * 1.5, u = u0 - bend(z) + jag;
  const first = LEGS[0] - FRONT;
  let h = legHeight(0, z);
  for (let i = 1; i < LEGS.length; i++) {
    const rise = legHeight(i, z) - legHeight(i - 1, z), wide = Math.max(0.8, rise / STEEP), edge = LEGS[i] - FRONT;
    h += rise * clamp((u - edge + wide) / wide, 0, 1);
  }
  // Hinter der letzten Kehre steigt der Fels weiter an
  h += clamp((u - LEGS.at(-1) - 3.4) * 2.6, 0, 5 + 9 * rough);
  // Seitlich bricht der Berg steil ab, ganz hinten läuft er als Grat in den Randfelsen aus.
  // Im Norden reicht dieser Grat hinter dem Gipfelplateau vorbei.
  const end = HALF + TURN + (z < 0 ? 38 * smoothstep(188, 196, u) : 0);
  h -= STEEP * (Math.max(0, first - u) + Math.max(0, Math.abs(z) - end + jag) * (1 - 0.72 * smoothstep(195, 205, u)));
  // Übergang und Plateau
  const saddle = segment(u0, z, ...SADDLE) - 4.6 + jag * 0.5, flat = Math.hypot(u0 - PEAK.u, z - PEAK.z) - PEAK.r + jag;
  h = Math.max(h, PEAK_Y - STEEP * Math.max(0, saddle));
  h = flat <= 0 ? PEAK_Y : Math.max(h, PEAK_Y - STEEP * flat);
  return Math.max(valley, h);
}

// Mitte des Serpentinenpfads vom Fuß bis zur Arena als Punkte [x, z], etwa alle 0,5 Einheiten
export const TRAIL = (() => {
  const line = [];
  LEGS.forEach((u, i) => {
    const s = i % 2 ? -1 : 1;
    for (let k = 0; k <= 88; k++) {
      const z = s * (HALF - 2 - k * (2 * HALF - 4) / 88);
      line.push([-(u + bend(z)), z]);
    }
    if (i === LEGS.length - 1) return;
    // Bogen um den Wendepunkt
    const z0 = -s * (HALF - 2), a = u + bend(z0), b = LEGS[i + 1] + bend(z0), mid = (a + b) / 2, r = (b - a) / 2;
    for (let k = 1; k < 24; k++) {
      const t = k / 24 * Math.PI;
      line.push([-(mid - Math.cos(t) * r), z0 - s * Math.sin(t) * 3.4]);
    }
  });
  const [x0, z0] = line.at(-1);
  // von der letzten Kehre im Bogen zur Arena
  const P = [[x0, z0], [-187, -29], [-181.5, -37], [-177.5, -41.5]];
  for (let i = 0; i < 3; i++) for (let k = 1; k <= 18; k++) line.push([0, 1].map((q) => P[i][q] + (P[i + 1][q] - P[i][q]) * k / 18));
  return line;
})();

// Schnee ab halber Höhe, 0 … 1
export const snowAt = (h, rough) => smoothstep(12.5, 17, h + (rough - 0.5) * 7);
