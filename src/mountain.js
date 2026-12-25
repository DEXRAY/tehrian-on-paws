// Silberzinnen. Pfad und Gelände verwenden denselben Winkel um das Gipfelplateau.
// x zeigt nach Osten, z nach Süden. Der Aufstieg beginnt im Südosten.
import { smoothstep } from './util.js';

export const STEP = 0.9; // höhere Stufen sind hier Felswände, über die man nur springen kann
export const PEAK_Y = 25;
export const PEAK = { u: 178.5, z: 0, r: 17.5 };
export const MOUNTAIN_ARENA = [Math.hypot(PEAK.u, PEAK.z), Math.atan2(-PEAK.z, -PEAK.u)];

const BASE = 3.5, START = 0.94, SWEEP = 7.5;
const TAU = 2 * Math.PI, END = 1.13; // ab t = 1 führt der Pfad über das Plateau

// In Nord-Süd-Richtung ist mehr Platz. Dort folgt der Weg den langen Felsrücken.
// Am Ende zieht er in einem Bogen auf das Plateau.
function radius(a, t) {
  const spur = 5 + 14 * Math.sin(a) ** 2 + 1.2 * Math.sin(3 * a + 0.8);
  return 21 + (1 - t) * spur - 0.6 * smoothstep(0.75, 1, Math.cos(a)) - 12 * smoothstep(0.96, END, t);
}

// Pfadmitte in Abständen von höchstens einer halben Kachel.
export const TRAIL = (() => {
  const line = [];
  for (let i = 0; i <= 900; i++) {
    const t = END * i / 900, a = START + SWEEP * t, r = radius(a, t);
    line.push([r * Math.cos(a) - PEAK.u, r * Math.sin(a) + PEAK.z]);
  }
  return line;
})();

// Ein Strahl vom Gipfel schneidet jede Windung einmal. Bis zur Außenkante
// trägt der Fels den Weg, dahinter fällt er zum tieferen Weg oder ins Tal ab.
export function massif(x, z, valley, rough) {
  const dx = x + PEAK.u, dz = z - PEAK.z, r = Math.hypot(dx, dz);
  if (r > 65) return valley;
  const a = Math.atan2(dz, dx), jag = rough - 0.5;
  const rim = PEAK.r + 0.65 * Math.sin(4 * a) + 0.45 * Math.cos(7 * a) + jag;
  let h = PEAK_Y - 5 * Math.max(0, r - rim);
  for (let i = 0; i <= 2; i++) {
    const t = (a + i * TAU - START) / SWEEP;
    if (t < -0.15 || t > END) continue;
    const level = Math.min(PEAK_Y, BASE + (PEAK_Y - BASE) * t);
    const offset = r - radius(a, t);
    // Felsrippen zwischen Weg und Gipfel brechen die breiten Terrassen auf.
    const rib = smoothstep(0.18, 0.3, t) * smoothstep(0.74, 0.62, t)
      * smoothstep(-3, -8, offset) * (0.65 + 0.18 * Math.sin(9 * a) + 0.32 * jag);
    const slope = 3.2 + 0.8 * Math.cos(5 * a) + jag;
    const ledge = 3 + jag + smoothstep(0.7, 0.9, t) * (0.7 + 0.9 * Math.sin(14 * a) + 2.5 * jag);
    const cliff = level + (PEAK_Y - level) * rib - slope * Math.max(0, offset - ledge);
    // Der Einstieg geht an der Weggabelung sanft in beide Talwege über.
    const entry = smoothstep(-0.15, 0, t) * smoothstep(8, 2, offset);
    const ramp = valley + (level - valley) * entry;
    h = Math.max(h, ramp + (cliff - ramp) * smoothstep(0.02, 0.1, t));
  }
  // Felszinnen an der Nordseite und ein Schutthang zum unteren Weg.
  const needle = 28 - 2.8 * Math.hypot(dx + 7, dz + 21);
  const shoulder = 24 - 1.9 * Math.hypot(dx - 5, dz + 20);
  const scree = 14 - Math.hypot(dx * 0.8, (dz - 25) * 1.7);
  const spur = 18 - 2.8 * Math.hypot(dx - 5, dz - 28);
  const crag = 16 - 2.6 * Math.hypot(dx + 9, dz - 27);
  const foot = 12 - Math.hypot((dx - 6) * 1.35, (dz + 38) * 0.75);
  h = Math.max(h, Math.max(needle, shoulder, scree, spur, crag, foot) + 6 * jag);
  // Ausläufer mit unregelmäßigen Graten laufen weich in die Almwiesen aus.
  const toes = 42 + 9 * Math.sin(3 * a + 0.7) + 6 * Math.cos(5 * a) + 3 * jag;
  const foothills = (2.6 + 2 * jag) * smoothstep(toes, 24, r) * smoothstep(14, 33, Math.abs(dz));
  // An der Ostseite bleibt eine schmale Talsohle vor der Glutschlucht frei.
  const floor = valley + foothills;
  const wall = smoothstep(-152, -154.1, x + 0.7 * jag) + smoothstep(16, 25, Math.abs(dz));
  return floor + Math.max(0, h - floor) * Math.min(1, wall);
}

// Nebengipfel am Kartenrand. Ihre Ausläufer reichen bis an den See und ins Nordtal.
// Die Grate verlaufen schräg zum Rand, zwischen ihnen bleiben niedrigere Sättel.
export function westRidge(x, z, rock, rough) {
  const jag = rough - 0.5;
  const crest = 24 + 6 * Math.sin(z * 0.16) + 4 * Math.cos(z * 0.31) + 10 * jag;
  const ridge = crest * smoothstep(6 + 3 * jag, -10, rock);
  const saddle = 17 - Math.hypot((x + 211) * 2.05, z * 1.4);
  const north = 24 - Math.hypot((x + 195) * 1.1, (z + 49 - 0.45 * (x + 195)) * 1.65);
  const south = 21 - Math.hypot((x + 193) * 1.2, (z - 51 + 0.45 * (x + 193)) * 1.3);
  return Math.max(ridge, Math.max(north, south, saddle) + 6 * jag);
}

// Schnee ab halber Höhe, 0 … 1
export const snowAt = (h, rough) => smoothstep(12.5, 17, h + (rough - 0.5) * 7);
