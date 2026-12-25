// Die fernen Gebiete: Kirschblütengarten hinter den Frostgipfeln, Lianendschungel hinter dem Flüsterwald,
// der Muschelstrand hinter dem Nebelsumpf (Uferlinie und Tiefwasser stehen in coast.js) und die Silberzinnen
// hinter der Glutschlucht (Berg und Spiralpfad stehen in mountain.js).
// Hier stehen Lageplan (Pfade, Bäche, Brücken, Bauwerke) und die Bauwerke selbst.
// Orte sind in Polarkoordinaten angegeben: Abstand zur Weltmitte und Winkel (0 = Osten, π/2 = Norden).
import * as THREE from '../vendor/three.module.js';
import { VoxBuilder, darken } from './voxel.js';
import { mulberry32 } from './util.js';
import { timeUniform } from './materials.js';
import { BAY_ARENA } from './coast.js';
import { MOUNTAIN_ARENA, TRAIL } from './mountain.js';

export const GARDEN = 5, JUNGLE = 6, BEACH = 7, MOUNTAIN = 8;

export const polar = (r, th) => [Math.cos(th) * r, -Math.sin(th) * r];

// Weiche Kurve durch alle Punkte, etwa alle 0,5 Einheiten ein Zwischenpunkt
function curve(list) {
  const P = list.map(([r, th]) => polar(r, th)), out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 0.5));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3)));
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

// ---------------------------------------------------------------------------
// Lageplan
// ---------------------------------------------------------------------------
export const FAR_CAVES = [[190, 1.62], [163, 1.02], [163, 0.36], [188, 0.2], [170, -0.66], [161, -1.13], [160, -2.06], [178, 2.56], [178, -2.5]];
export const FAR_ARENAS = [[182, 2.02], [182, -0.29], BAY_ARENA, MOUNTAIN_ARENA];

const WATERFALLS = [[197, 0.42], [197, -0.02], [197, -0.55], [197, -2.73]];

// Pfade. Im Garten liegen darauf geschwungene Reihen aus Trittsteinen.
const foot = [Math.hypot(...TRAIL[0]), Math.atan2(-TRAIL[0][1], TRAIL[0][0])];
export const PATHS = [
  // von den Frostgipfeln in den Garten und weiter zur Arena
  { stones: false, pts: curve([[88, 1.517], [100, 1.46], [115, 1.42], [132, 1.47], [150, 1.52]]) },
  { stones: true, pts: curve([[150, 1.52], [160, 1.48], [170, 1.52], [178, 1.68], [181, 1.88], [182, 1.95]]) },
  // nach Osten, am Tempel vorbei zum Dschungel
  { stones: true, pts: curve([[170, 1.52], [176, 1.40], [172, 1.25], [180, 1.14], [182, 1.02], [176, 0.91], [170, 0.80]]) },
  { stones: true, pts: curve([[176, 1.40], [184, 1.30]]) },
  // nach Westen zum verlassenen Teehaus
  { stones: true, pts: curve([[181, 2.10], [174, 2.12], [168, 2.15], [165, 2.19]]) },
  // Dschungel
  { stones: false, pts: curve([[170, 0.80], [178, 0.66], [172, 0.52], [183, 0.42], [179, 0.30], [172, 0.12], [178, -0.06], [181, -0.21]]) },
  { stones: false, pts: curve([[172, 0.52], [181, 0.56]]) },
  { stones: false, pts: curve([[182, -0.37], [174, -0.48], [170, -0.58]]) },
  { stones: false, pts: curve([[90, 0.038], [106, 0.08], [128, 0.11], [150, 0.08], [162, 0.06], [172, 0.12]]) },
  // vom Dschungel an den Strand, am Wrack vorbei zur Arena und weiter nach Westen
  { stones: false, pts: curve([[170, -0.58], [168, -0.70], [166, -0.82], [168, -0.97], [165, -1.12], [163, -1.28], [167, -1.42], [166, -1.54]]) },
  { stones: false, pts: curve([[166, -1.70], [164, -1.84], [167, -1.96], [165, -2.05]]) },
  // Silberzinnen: aus der Glutschlucht an den Fuß des Berges, um den Gipfel hinauf, ins Nordtal und zum Strand
  { stones: false, pts: curve([[90, 3.02], [104, 3.17], [128, 3.21], [150, 3.2], [151, 3.26], [155, 3.30], foot]) },
  { stones: false, wide: true, pts: TRAIL },
  { stones: false, pts: curve([[150, 3.2], [151, 3.1], [153, 2.92], [154, 2.77], [165, 2.65], [174, 2.59]]) },
  { stones: false, pts: curve([foot, [157, 3.4], [162, 3.55], [168, 3.7], [172, 3.79]]) },
  { stones: false, pts: curve([[168, 3.7], [165, 3.86], [161, 3.99], [165, 4.12], [165, 4.233]]) },
];

// Teiche [r, th, Radius] und Bäche (Kurve, halbe Breite)
const PONDS = [
  [159, 1.20, 6], [165, 1.86, 7], [189, 0.95, 5.5], [190, 2.28, 6], [160, 1.66, 3.5],
  ...WATERFALLS.map(([r, th]) => [r - 5.2, th, 5.4]),
  [176, 0.43, 4], [164, -0.10, 6], [178, -0.62, 4],
  [177, -2.76, 7], // Bergsee
];
const STREAMS = [
  curve([[159, 1.20], [167, 1.34], [164, 1.50], [170, 1.72], [165, 1.86]]),
  curve([[159, 1.20], [172, 1.12], [189, 0.95]]),
  curve([[165, 1.86], [168, 2.02], [175, 2.14], [190, 2.28]]),
  curve([[192, 0.42], [184, 0.40], [176, 0.43]]),
  curve([[192, -0.02], [182, 0.02], [172, -0.02], [164, -0.10]]),
  curve([[192, -0.55], [185, -0.60], [178, -0.62]]),
  curve([[192, -2.73], [184, -2.72], [177, -2.76]]),
];
const STREAM_W = 1.4;
const ponds = PONDS.map(([r, th, rad]) => [...polar(r, th), rad]);
// Raster der Bachpunkte, damit die Abfrage je Feld schnell bleibt
const grid = new Map();
for (const s of STREAMS) for (const [x, z] of s) {
  const k = Math.floor(x / 8) + ',' + Math.floor(z / 8);
  (grid.get(k) || grid.set(k, []).get(k)).push([x, z]);
}

// Abstand zum Ufer der angelegten Gewässer (negativ = im Wasser), höchstens 6
export function shoreDist(x, z) {
  let d = 6;
  for (const [px, pz, rad] of ponds) d = Math.min(d, Math.hypot(x - px, z - pz) - rad);
  const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
  for (let a = cx - 1; a <= cx + 1; a++) for (let b = cz - 1; b <= cz + 1; b++) {
    for (const [px, pz] of grid.get(a + ',' + b) || []) d = Math.min(d, Math.hypot(x - px, z - pz) - STREAM_W);
  }
  return d;
}

export const waterfalls = WATERFALLS.map(([r, th]) => {
  const [x, z] = polar(r, th);
  return { x, z, r, th, h: 9.5, inX: -Math.cos(th), inZ: Math.sin(th) }; // in = Richtung Weltmitte
});
// Felswand hinter dem Wasserfall: Höhe an dieser Stelle (0 = keine)
export function cliffHeight(x, z) {
  let h = 0;
  for (const w of waterfalls) {
    const dx = x - w.x, dz = z - w.z;
    if (dx * dx + dz * dz > 400) continue;
    const back = -(dx * w.inX + dz * w.inZ), side = Math.abs(dx * w.inZ - dz * w.inX);
    if (back < 0) continue;
    const t = Math.max(0, Math.min(1, (13 - side) / 6));
    h = Math.max(h, w.h * t * t * (3 - 2 * t));
  }
  return h;
}

// Brücken entstehen überall dort, wo ein Pfad ein Gewässer kreuzt.
export const bridges = [];
for (const path of PATHS) {
  const P = path.pts, D = P.map(([x, z]) => shoreDist(x, z));
  for (let i = 0; i < P.length; i++) {
    if (D[i] > 0.6) continue;
    let a = i, b = i;
    while (b < P.length - 1 && D[b] < 2.3) b++;
    while (a > 0 && D[a] < 2.3) a--;
    const [x0, z0] = P[a], [x1, z1] = P[b];
    const L = Math.hypot(x1 - x0, z1 - z0);
    bridges.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, dx: (x1 - x0) / L, dz: (z1 - z0) / L, half: L / 2, w: 1.35, red: path.stones, rise: path.stones ? 0.95 : 0.35 });
    i = b;
  }
}

// Bauwerke: nur wenige, alle seit langer Zeit verlassen.
// clear = Umkreis ohne Bäume, turn = Drehung (0 = Vorderseite zur Weltmitte)
const S = (type, r, th, clear, turn = 0) => {
  const [x, z] = polar(r, th);
  return { type, x, z, clear, rot: Math.atan2(-x, -z) + turn, biome: th > Math.PI / 4 ? GARDEN : th > -Math.PI / 4 ? JUNGLE : BEACH };
};
export const structures = [
  S('torii', 155, 1.485, 3),
  S('temple', 191, 1.29, 8.5),
  S('teahouse', 160, 2.17, 5.5, Math.PI),
  S('pyramid', 188, 0.575, 9.5),
  S('ruins', 163, -0.36, 7.5, Math.PI),
  S('wreck', 172.5, -1.24, 4.6, 0.9),
];
// Steinlaternen am Wegesrand im Garten, ein paar davon umgekippt
export const lanterns = [[157, 1.53], [174, 1.67], [176, 1.35], [186, 1.355], [186, 1.24], [176, 1.02], [172, 0.86], [169, 2.19], [158, 1.42]].map(([r, th], i) => {
  const [x, z] = polar(r, th);
  return { x, z, rot: i * 1.3 };
});

// Bambushaine sollen die Bauwerke nicht zuwuchern: Abstand zum nächsten Bauwerk über dessen Umkreis hinaus
export const structureDist = (x, z) => Math.min(...structures.map((s) => Math.hypot(x - s.x, z - s.z) - s.clear));

// Von Bäumen und Büschen freizuhaltende Stellen
export function farReserved(x, z) {
  for (const s of structures) if ((x - s.x) ** 2 + (z - s.z) ** 2 < s.clear * s.clear) return true;
  for (const b of bridges) if ((x - b.x) ** 2 + (z - b.z) ** 2 < (b.half + 0.8) ** 2) return true;
  for (const l of lanterns) if ((x - l.x) ** 2 + (z - l.z) ** 2 < 1.4) return true;
  for (const w of waterfalls) {
    const dx = x - w.x, dz = z - w.z;
    if (dx * dx + dz * dz < 144 && dx * w.inX + dz * w.inZ < 1) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Begehbare Flächen über dem Gelände (Brücken, Tempelsockel, Pyramidenstufen)
// ---------------------------------------------------------------------------
export class Decks {
  constructor() {
    this.cells = new Map();
  }
  // Rechteck mit Mitte x/z, Achse (dx, dz), halber Länge und Breite; y(t) = Höhe bei t ∈ [-1, 1]
  add(x, z, dx, dz, half, w, y) {
    const d = { x, z, dx, dz, half, w, y };
    const R = Math.hypot(half, w);
    for (let a = Math.floor(x - R); a <= x + R; a++) for (let b = Math.floor(z - R); b <= z + R; b++) {
      const k = a * 10000 + b;
      (this.cells.get(k) || this.cells.set(k, []).get(k)).push(d);
    }
  }
  heightAt(x, z) {
    const list = this.cells.get(Math.floor(x) * 10000 + Math.floor(z));
    let h = -Infinity;
    if (list) for (const d of list) {
      const ox = x - d.x, oz = z - d.z;
      const u = ox * d.dx + oz * d.dz, v = ox * d.dz - oz * d.dx;
      if (Math.abs(u) <= d.half && Math.abs(v) <= d.w) h = Math.max(h, d.y(u / d.half));
    }
    return h;
  }
}

// ---------------------------------------------------------------------------
// Bauwerke (Maße in Welteinheiten, Vorderseite zeigt nach +z)
// Rückgabe: Bauplan, Kollisionskreise [x, z, r, Höhe zum Hinaufspringen oder true = Rumpf] und begehbare Flächen [x, z, halbe Breite, halbe Tiefe, Höhe]
// ---------------------------------------------------------------------------
const MOSS = [0x5f8a3a, 0x6e9a44, 0x527a34];

function builder(seed) {
  const b = new VoxBuilder('voxel'), rnd = mulberry32(seed);
  const box = (x0, y0, z0, x1, y1, z1, c) => b.boxMin(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), c);
  // verwittert: leichte Farbunterschiede je Teil
  const worn = (c, k = 0.16) => darken(c, 1 - k / 2 + (rnd() - 0.5) * k * 2);
  const moss = (x, y, z, s = 0.5) => box(x - s * (0.5 + rnd() * 0.6), y - 0.02, z - s * (0.5 + rnd() * 0.6), x + s * (0.5 + rnd() * 0.6), y + 0.07 + rnd() * 0.05, z + s * (0.5 + rnd() * 0.6), MOSS[Math.floor(rnd() * 3)]);
  // herabhängende Ranke aus versetzten Stücken
  const vine = (x, y, z, len) => {
    for (let h = 0; h < len; h += 0.35) {
      const o = (rnd() - 0.5) * 0.14, w = 0.05 + rnd() * 0.07;
      box(x + o - w, y - h - 0.38, z - w, x + o + w, y - h, z + w, MOSS[Math.floor(rnd() * 3)]);
      if (rnd() < 0.5) box(x + o - 0.14, y - h - 0.2, z - 0.05, x + o + 0.14, y - h - 0.08, z + 0.09, 0x7aa84a);
    }
  };
  return { b, rnd, box, worn, moss, vine };
}

const BUILD = {
  torii() {
    const { b, rnd, box, worn, moss, vine } = builder(5);
    const red = 0xb0402e;
    for (const s of [-1, 1]) {
      box(s * 2 - 0.42, -0.6, -0.42, s * 2 + 0.42, 0.45, 0.42, worn(0x7c7a74));
      for (let y = 0.45; y < 4.2; y += 0.75) box(s * 2 - 0.24, y, -0.24, s * 2 + 0.24, Math.min(4.2, y + 0.75), 0.24, worn(red));
    }
    box(-2.7, 3.1, -0.14, 2.7, 3.42, 0.14, worn(red));
    box(-0.25, 3.42, -0.12, 0.25, 4.2, 0.12, worn(red));
    // Der obere Balken ist auf einer Seite abgebrochen
    for (let x = -3; x < 2.2; x += 0.65) {
      const up = Math.abs(x + 0.3) * 0.07;
      box(x, 4.2 + up, -0.3, x + 0.65, 4.55 + up, 0.3, worn(red));
      box(x, 4.55 + up, -0.42, x + 0.65, 4.78 + up, 0.42, worn(0x3e3a3c));
      if (rnd() < 0.6) moss(x + 0.3, 4.78 + up, 0, 0.4);
    }
    box(2.6, -0.1, 0.8, 4.1, 0.22, 1.2, worn(red));
    vine(-2.6, 4.2, 0.2, 1.6); vine(-1, 3.1, 0.15, 0.9); vine(1.5, 4.2, 0.25, 1.3);
    return { b, solid: [[-2, 0, 0.42], [2, 0, 0.42]], decks: [] };
  },

  temple() {
    const { b, rnd, box, worn, moss, vine } = builder(17);
    const stone = 0x86847c, wood = 0x6e4a3a, red = 0x9a4434, tile = 0x4c545c;
    // Steinsockel mit Stufe
    for (let x = -4.8; x < 4.8; x += 1.6) for (let z = -3.8; z < 3.8; z += 1.9) box(x, -1.2, z, x + 1.6, 0.7, z + 1.9, worn(stone));
    box(-1.5, -1.2, 3.8, 1.5, 0.35, 4.7, worn(stone));
    const solid = [], P = [[-4, 3], [-1.5, 3], [1.5, 3], [4, 3], [-4, -3], [0, -3], [4, -3], [-4, 0], [4, 0]];
    for (const [x, z] of P) {
      for (let y = 0.7; y < 3.7; y += 0.75) box(x - 0.2, y, z - 0.2, x + 0.2, y + 0.75, z + 0.2, worn(red, 0.24));
      solid.push([x, z, 0.32]);
    }
    // Rückwand und Reste der Seitenwände
    for (let x = -4; x < 4; x += 0.8) {
      if (x > 1.4 && x < 2.6) continue; // eingestürztes Stück
      const h = rnd() < 0.25 ? 1.6 + rnd() : 3.5;
      box(x, 0.7, -3.12, x + 0.76, 0.7 + h * 0.86, -2.96, worn(wood, 0.3));
      solid.push([x + 0.4, -3.05, 0.42]);
    }
    for (let z = -3; z < 0; z += 0.75) {
      box(-4.1, 0.7, z, -3.95, 1.4 + rnd() * 2, z + 0.7, worn(wood, 0.3));
      solid.push([-4, z + 0.35, 0.38]);
    }
    box(-4.3, 3.6, 2.85, 4.3, 3.95, 3.15, worn(red)); box(-4.3, 3.6, -3.15, 4.3, 3.95, -2.85, worn(red));
    box(-4.2, 3.6, -3, -3.9, 3.95, 3, worn(red)); box(3.9, 3.6, -3, 4.2, 3.95, 3, worn(red));
    // Geschwungenes Dach mit Loch
    const N = 9;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), w = 6.3 - 4.4 * Math.pow(t, 0.72), d = 5.1 - 4.8 * Math.pow(t, 0.72), y = 3.85 + 2.5 * Math.pow(t, 1.25);
      const w2 = 6.3 - 4.4 * Math.pow((i + 1) / (N - 1), 0.72) - 0.25, d2 = Math.max(0, 5.1 - 4.8 * Math.pow((i + 1) / (N - 1), 0.72) - 0.25);
      const n = Math.ceil(w * 2 / 0.9), sw = w * 2 / n;
      for (let k = 0; k < n; k++) {
        const x = -w + k * sw;
        for (const s of [-1, 1]) {
          if (s > 0 && i > 1 && i < 6 && x > 0.7 && x < 2.8) continue;
          if (rnd() < 0.03) continue;
          box(x, y, s * (i === N - 1 ? 0 : d2 * 0.9), x + sw * 0.94, y + 0.42, s * d, worn(tile, 0.3));
          if (rnd() < 0.16) moss(x + sw / 2, y + 0.42, s * (d - 0.35), 0.45);
        }
      }
      if (i < N - 1) for (const s of [-1, 1]) for (let z = -d2; z < d2; z += 0.9) box(s * w2 * 0.92, y, z, s * w, y + 0.42, Math.min(d2, z + 0.85), worn(tile, 0.3));
    }
    box(-2.4, 6.6, -0.35, 2.4, 6.95, 0.35, worn(tile));
    for (const s of [-1, 1]) {
      box(s * 2.4, 6.6, -0.3, s * 2.9, 7.35, 0.3, worn(tile));
      for (const q of [-1, 1]) box(s * 5.9, 4.1, q * 4.7, s * 6.7, 4.5, q * 5.5, worn(tile));
    }
    // Altar, heruntergefallene Balken, Moos und Ranken
    box(-0.9, 0.7, -2.4, 0.9, 1.4, -1.6, worn(stone)); box(-0.35, 1.4, -2.25, 0.35, 2.1, -1.75, worn(0x9a988e));
    solid.push([-0.45, -2, 0.55], [0.45, -2, 0.55]);
    box(1.6, 0.7, 0.4, 3.7, 0.95, 0.65, worn(red)); box(2.2, 0.7, -1.4, 2.5, 0.92, 0.9, worn(wood));
    for (let i = 0; i < 16; i++) moss((rnd() - 0.5) * 9, 0.7, (rnd() - 0.5) * 7, 0.55);
    for (const x of [-5.6, -4.6, -2.2, 0.9, 3.4, 5.2]) vine(x, 3.9, 4.75, 0.8 + rnd() * 1.6);
    return { b, solid, decks: [[0, 0, 4.8, 3.8, 0.7], [0, 4.25, 1.5, 0.45, 0.35]] };
  },

  teahouse() {
    const { b, rnd, box, worn, moss, vine } = builder(29);
    const wood = 0x7a5a42, straw = 0x8a7a50;
    for (let x = -2.4; x < 2.4; x += 0.6) box(x, -0.8, -2.2, x + 0.56, 0.45, 2.2, worn(wood, 0.3));
    const solid = [];
    for (const [x, z, h] of [[-2.1, -1.9, 2.6], [2.1, -1.9, 2.6], [-2.1, 1.9, 2.6], [2.1, 1.9, 1.1]]) {
      box(x - 0.13, 0.45, z - 0.13, x + 0.13, 0.45 + h, z + 0.13, worn(wood));
      solid.push([x, z, 0.24]);
    }
    for (let x = -2; x < 2; x += 0.5) { box(x, 0.45, -2, x + 0.46, 0.45 + (x < 0.4 ? 2.2 : 0.7 + rnd()), -1.88, worn(0xb8aa8c, 0.2)); solid.push([x + 0.25, -1.94, 0.28]); }
    // Strohdach: die vordere rechte Ecke ist eingestürzt
    for (let i = 0; i < 6; i++) {
      const w = 3.1 - i * 0.48, y = 2.95 + i * 0.4;
      for (let x = -w; x < w; x += 0.7) for (let z = -w; z < w; z += 0.7) {
        if (x > 0.2 - i * 0.1 && z > 0.1 - i * 0.1) continue;
        if (i < 5 && Math.abs(x + 0.35) < w - 1.2 && Math.abs(z + 0.35) < w - 1.2) continue;
        box(x, y, z, x + 0.72, y + 0.44, z + 0.72, worn(straw, 0.3));
        if (rnd() < 0.12) moss(x + 0.35, y + 0.44, z + 0.35, 0.4);
      }
    }
    box(0.6, 0.45, 0.7, 2.6, 0.7, 1.2, worn(straw)); box(1.4, 0.4, 1.3, 3.1, 0.62, 2.7, worn(straw)); box(0.2, 0.45, 1.6, 2.4, 0.6, 1.75, worn(wood));
    for (let i = 0; i < 6; i++) moss((rnd() - 0.5) * 4, 0.45, (rnd() - 0.5) * 3.6, 0.4);
    vine(-2.9, 3, 2.7, 1.5); vine(-1.2, 3, 2.8, 0.9); vine(-3, 3, -1, 1.7);
    return { b, solid, decks: [[0, 0, 2.4, 2.2, 0.45]] };
  },

  pyramid() {
    const { b, rnd, box, worn, moss, vine } = builder(41);
    const stone = 0x8e8a76, decks = [], solid = [];
    // Drei Stufen, über die man hinaufklettern kann
    [[6.4, 0.95], [4.7, 1.9], [3.1, 2.85]].forEach(([w, h], i) => {
      for (let x = -w; x < w - 0.01; x += w / 4) for (const [z0, z1] of [[-w, -w + 1.8], [w - 1.8, w]]) box(x, i ? h - 1.1 : -1.4, z0, x + w / 4 - 0.03, h, z1, worn(stone, 0.26));
      for (let z = -w + 1.8; z < w - 1.81; z += 1) for (const s of [-1, 1]) box(s * (w - 1.8), i ? h - 1.1 : -1.4, z, s * w, h, Math.min(w - 1.8, z + 0.97), worn(stone, 0.26));
      if (i === 2) box(-1.3, h - 1.1, -1.3, 1.3, h, 1.3, worn(stone));
      decks.push([0, 0, w, w, h]);
      for (let k = 0; k < 16; k++) {
        const a = Math.floor(rnd() * 4), u = (rnd() - 0.5) * 2 * (w - 0.5), e = w - 0.4 - rnd() * 0.7;
        moss(a < 2 ? u : a === 2 ? e : -e, h, a === 0 ? e : a === 1 ? -e : u, 0.7);
      }
      for (let k = 0; k < 9; k++) vine((rnd() - 0.5) * 2 * (w - 0.4), h + 0.05, w + 0.06, 0.9);
      for (let k = 0; k < 6; k++) { const z = (rnd() - 0.5) * 2 * (w - 0.4); vine(w + 0.05, h + 0.05, z, 0.8); vine(-w - 0.05, h + 0.05, -z, 0.8); }
    });
    // Tempelchen auf der Spitze: zwei Pfeiler, ein Sturz und ein verwittertes Gesicht
    for (const s of [-1, 1]) {
      for (let y = 2.85; y < 5.2; y += 0.8) box(s * 1.7 - 0.38, y, -1.4, s * 1.7 + 0.38, y + 0.78, -0.6, worn(stone, 0.26));
      solid.push([s * 1.7, -1, 0.5]);
    }
    box(-2.5, 5.2, -1.6, 2.2, 5.75, -0.4, worn(stone)); box(-1.6, 5.75, -1.4, 0.8, 6.2, -0.6, worn(stone));
    box(-0.75, 2.85, -1.7, 0.75, 4.5, -1.1, worn(0x9a967f));
    for (const s of [-1, 1]) box(s * 0.18, 3.75, -1.1, s * 0.5, 4.0, -1.03, 0x2c2a22);
    box(-0.14, 3.35, -1.1, 0.14, 3.75, -0.92, worn(stone)); box(-0.4, 3.05, -1.1, 0.4, 3.2, -1.03, 0x2c2a22);
    solid.push([0, -1.4, 0.75]);
    for (const x of [-2.2, -1.1, 0.6, 1.9]) vine(x, 5.3, -0.34, 1 + rnd() * 1.1);
    moss(-1.4, 5.75, -1, 0.7); moss(-0.4, 6.2, -1, 0.7); moss(1.4, 5.75, -1, 0.6);
    return { b, solid, decks };
  },

  ruins() {
    const { b, rnd, box, worn, moss, vine } = builder(53);
    const stone = 0x86826e, solid = [], decks = [[0, 0, 5, 3.4, 0.5]];
    for (let x = -5; x < 5; x += 1.25) for (let z = -3.4; z < 3.4; z += 1.7) box(x, -1.2, z, x + 1.21, 0.5, z + 1.66, worn(stone, 0.26));
    // Säulenreihen in verschiedenen Verfallsstufen
    for (const [x, z, h] of [[-4, 2.4, 3.6], [-1.4, 2.4, 1.4], [1.4, 2.4, 3.6], [4, 2.4, 0.7], [-4, -2.4, 3.6], [4, -2.4, 2.6]]) {
      box(x - 0.55, 0.5, z - 0.55, x + 0.55, 0.85, z + 0.55, worn(stone));
      for (let y = 0.85; y < h; y += 0.7) box(x - 0.36, y, z - 0.36, x + 0.36, Math.min(h, y + 0.68), z + 0.36, worn(stone, 0.26));
      moss(x, h, z, 0.45);
      if (h > 2) vine(x + 0.2, h, z + 0.4, h - 1);
      solid.push(h < 1.5 ? [x, z, 0.55, Math.max(0.85, h)] : [x, z, 0.55]);
    }
    // Torbogen in der Rückwand
    for (let x = -2.6; x < 2.6; x += 0.86) {
      if (Math.abs(x + 0.43) < 0.9) { box(x, 2.9, -2.8, x + 0.84, 3.5, -2.1, worn(stone, 0.26)); continue; }
      for (let y = 0.5; y < 3.4 - (x > 1 ? 1.2 : 0); y += 0.75) box(x, y, -2.8, x + 0.84, y + 0.73, -2.1, worn(stone, 0.26));
      solid.push([x + 0.43, -2.45, 0.5]);
    }
    for (const x of [-2, -0.6, 0.5, 1.2]) vine(x, 3.5, -2.02, 1 + rnd() * 1.2);
    // Umgestürzte Säule und Steinkopf
    for (let x = 1.4; x < 4.6; x += 0.8) box(x, 0.5, 0, x + 0.76, 1.15, 0.65, worn(stone, 0.26));
    for (const x of [1.9, 2.7, 3.5, 4.2]) solid.push([x, 0.33, 0.45, 1.15]);
    box(-3.6, 0.4, -0.7, -2.2, 2.0, 0.7, worn(0x98947e)); box(-3.75, 2.0, -0.85, -2.05, 2.35, 0.85, worn(stone));
    for (const s of [-1, 1]) box(-2.9 + s * 0.2, 1.35, 0.7, -2.9 + s * 0.5, 1.6, 0.76, 0x2c2a22);
    box(-3.05, 0.95, 0.7, -2.75, 1.35, 0.86, worn(stone)); box(-3.3, 0.65, 0.7, -2.5, 0.8, 0.76, 0x2c2a22);
    moss(-2.9, 2.35, 0, 0.8);
    solid.push([-2.9, 0, 0.95]);
    for (let i = 0; i < 18; i++) moss((rnd() - 0.5) * 9.4, 0.5, (rnd() - 0.5) * 6.2, 0.7);
    return { b, solid, decks };
  },

  // Gestrandetes Fischerboot: liegt schräg im Sand, die eine Bordwand ist halb verschüttet
  wreck() {
    const { b, rnd, box, worn, vine } = builder(71);
    const plank = 0x8a6644, paint = 0x3a7a8c, frame = 0x5a4030, solid = [];
    const wide = (z) => 1.55 * Math.sqrt(Math.max(0, 1 - (z / 4.1) ** 2)) * (z > 0 ? 1 - z * 0.05 : 1);
    for (let z = -3.4; z < 3.7; z += 0.42) {
      const w = wide(z + 0.2), sheer = 0.05 * z * z;
      // Kiel und Boden, darüber je Seite drei Planken. Links (x < 0) ragt die Bordwand hoch auf
      box(-w * 0.75, -0.5, z, w * 0.75, 0.02 + rnd() * 0.03, z + 0.4, worn(plank, 0.26));
      for (const [k, y0, out] of [[0, 0, 0.8], [1, 0.42, 0.94], [2, 0.84, 1.05]]) {
        const gone = k === 2 && z > -1.4 && z < 0.2; // Loch in der Bordwand
        if (!gone) box(-w * out - 0.1, y0 + sheer * 0.5, z, -w * out + 0.08, y0 + 0.4 + sheer * 0.6, z + 0.4, worn(k === 2 ? paint : plank, 0.26));
        if (k < 2 - (rnd() < 0.3 ? 1 : 0)) box(w * out - 0.08, y0 - 0.35 + sheer * 0.5, z, w * out + 0.1, y0 + 0.06 + sheer * 0.6, z + 0.4, worn(k ? paint : plank, 0.26));
      }
      if (Math.round((z + 3.4) / 0.42) % 3 === 0) {
        box(-w * 0.95, 0, z + 0.12, -w * 0.8, 1.35 + sheer * 0.5, z + 0.28, worn(frame));
        box(-w * 0.9, 0.02, z + 0.12, w * 0.8, 0.14, z + 0.28, worn(frame));
      }
    }
    // Bug und Heck, zwei Sitzbänke, der abgebrochene Mast lehnt über der Bordwand
    box(-0.16, -0.3, 3.55, 0.16, 1.9, 3.95, worn(frame)); box(-0.95, -0.3, -3.6, 0.8, 1.15, -3.38, worn(plank));
    box(-1.2, 0.62, -1.9, 1.0, 0.74, -1.45, worn(plank)); box(-1.25, 0.62, 1.2, 0.95, 0.74, 1.62, worn(plank));
    for (let i = 0; i < 11; i++) box(0.5 - i * 0.34, 0.1 + i * 0.27, 0.35 - i * 0.05, 0.86 - i * 0.34, 0.42 + i * 0.27, 0.6 - i * 0.05, worn(frame, 0.2));
    for (let i = 0; i < 4; i++) vine(-2.0 - i * 0.28, 1.95 + i * 0.2, 0.22, 0.9 + rnd() * 0.5); // Tang am Mast
    // Angespülte Kiste und ein Fass
    box(2.3, -0.2, -1.5, 3.2, 0.62, -0.6, worn(0x9a7448)); box(2.24, 0.1, -1.56, 3.26, 0.22, -0.54, worn(frame));
    for (const [y, w] of [[-0.2, 0.36], [0.05, 0.43], [0.45, 0.43], [0.7, 0.36]]) box(-2.9 - w, y, -2.4 - w, -2.9 + w, y + 0.28, -2.4 + w, worn(0x7c5434));
    box(-3.36, 0.3, -2.86, -2.44, 0.4, -1.94, 0x4a4a50);
    for (let z = -3; z <= 3.4; z += 0.8) for (const x of [-1, 1]) solid.push([x * wide(z) * 0.7, z, 0.55, true]);
    solid.push([0, 3.6, 0.45], [2.75, -1.05, 0.55, 0.62], [-2.9, -2.4, 0.5, 0.98]);
    return { b, solid, decks: [], hull: [1.5, [1.9, 3.7]] }; // begehbar bis 1,5 m Höhe, ohne den Mast
  },
};

export function buildStructure(type) {
  const { b, ...rest } = BUILD[type]();
  return { geo: b.geometry(1), ...rest };
}

// Brücke: Länge 2*half entlang z, h(t) = Höhe der Fahrbahn über y = 0 bei t ∈ [-1, 1]
export function bridgeGeometry(bridge, h, seed) {
  const { b, rnd, box, worn, moss, vine } = builder(seed);
  const { half, w, red } = bridge;
  const plank = red ? 0x7c5640 : 0x6e5238, rail = red ? 0xb43a2c : 0x5c4430;
  const n = Math.ceil(half * 2 / 0.34), s = half * 2 / n;
  for (let i = 0; i < n; i++) {
    const z = -half + i * s, y = h((z + s / 2) / half);
    if (i > 2 && i < n - 3 && rnd() < 0.05) continue; // fehlendes Brett
    box(-w, y - 0.14, z + 0.015, w - (rnd() < 0.08 ? 0.5 : 0), y, z + s - 0.015, worn(plank, 0.24));
    if (rnd() < 0.12) moss((rnd() - 0.5) * 2, y, z, 0.25);
    for (const q of [-1, 1]) box(q * (w - 0.16), y - 0.36, z, q * w, y - 0.12, z + s, worn(rail, 0.14));
    // Handlauf, an einer Stelle durchgebrochen
    for (const q of [-1, 1]) {
      if (q > 0 && i > n * 0.62 && i < n * 0.8) continue;
      box(q * (w - 0.02), y + 0.78, z, q * (w + 0.12), y + 0.92, z + s, worn(rail, 0.14));
      if (red) box(q * (w + 0.01), y + 0.4, z, q * (w + 0.08), y + 0.49, z + s, worn(rail, 0.14));
    }
  }
  const m = Math.max(3, Math.round(half * 2 / 1.5));
  for (let i = 0; i <= m; i++) {
    const z = -half + 0.1 + (i / m) * (half * 2 - 0.2), y = h(z / half);
    for (const q of [-1, 1]) {
      const end = i === 0 || i === m;
      box(q * (w - 0.04), y - 1.3, z - 0.09, q * (w + 0.15), y + (end ? 1.15 : 0.95), z + 0.09, worn(rail, 0.14));
      if (end && red) box(q * (w - 0.08), y + 1.15, z - 0.13, q * (w + 0.19), y + 1.28, z + 0.13, 0x3a3634);
      if (rnd() < 0.3) vine(q * (w + 0.16), y + 0.85, z + 0.2, 0.7);
    }
  }
  return b.geometry(1);
}

// ---------------------------------------------------------------------------
// Wasserfall: herabstürzendes Wasser und Gischt am Fuß (nur im Shader bewegt)
// ---------------------------------------------------------------------------
const NOISE = `
float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fHash(i), fHash(i + vec2(1, 0)), f.x), mix(fHash(i + vec2(0, 1)), fHash(i + vec2(1, 1)), f.x), f.y); }`;

function waterMaterial(key, code) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  m.defines = { USE_UV: '' };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = timeUniform;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${code}`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

let fallMats = null;
export function makeWaterfall(w, waterY) {
  if (!fallMats) {
    fallMats = {
      fall: waterMaterial('waterfall', `
float fy = vUv.y * 9.0 + uTime * 5.5;
float fn = fNoise(vec2(vUv.x * 11.0, fy * 0.55)) * 0.6 + fNoise(vec2(vUv.x * 27.0, fy * 0.9)) * 0.4;
float edge = smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
diffuseColor.rgb = mix(vec3(0.24, 0.55, 0.68), vec3(0.93, 0.98, 1.0), smoothstep(0.35, 0.72, fn + (1.0 - vUv.y) * 0.18));
diffuseColor.a = (0.72 + 0.28 * fn) * edge;`),
      foam: waterMaterial('waterfoam', `
vec2 fp = vUv - 0.5;
float fr = length(fp) * 2.0;
float ff = fNoise(vec2(atan(fp.y, fp.x) * 4.0, fr * 7.0 - uTime * 2.2)) * 0.5 + fNoise(fp * 30.0 + uTime) * 0.5;
diffuseColor.rgb = vec3(0.94, 0.98, 1.0);
diffuseColor.a = smoothstep(1.0, 0.15, fr) * smoothstep(0.28, 0.62, ff + (1.0 - fr) * 0.35);`),
    };
  }
  const g = new THREE.Group();
  const top = w.h + 0.12, W = 7;
  // Oben ein Stück Bach, dann der Bogen in die Tiefe (v = 1 oben, 0 unten)
  const geo = new THREE.PlaneGeometry(W, 1, 10, 24), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = 0.5 - pos.getY(i); // 0 oben, 1 unten
    const f = Math.max(0, (t - 0.18) / 0.82);
    const x = pos.getX(i);
    pos.setXYZ(i, x * (1 + f * 0.12), top + (waterY - 0.05 - top) * Math.pow(f, 1.35) + Math.cos(x * 2.1) * 0.05, t < 0.18 ? (t - 0.18) * 28 + 0.9 : 0.9 + Math.sqrt(f) * 1.5 + Math.sin(x * 1.7) * 0.12);
  }
  geo.computeVertexNormals();
  const fall = new THREE.Mesh(geo, fallMats.fall);
  const fg = new THREE.CircleGeometry(4.6, 28);
  fg.rotateX(-Math.PI / 2);
  const foam = new THREE.Mesh(fg, fallMats.foam);
  foam.position.set(0, waterY + 0.03, 2.6);
  foam.scale.set(1.15, 1, 0.8);
  fall.renderOrder = 2; foam.renderOrder = 1;
  g.add(fall, foam);
  g.position.set(w.x, 0, w.z);
  g.rotation.y = Math.atan2(w.inX, w.inZ);
  return g;
}


// Seilgeländer an den Felskanten des Bergpfads. runs: Reihen von Pfosten [x, y, z]
export function buildRopes(runs) {
  const pos = [], nor = [], col = [], c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const bar = (a, b, w, hex) => {
    const d = b.clone().sub(a), g = new THREE.BoxGeometry(w, d.length(), w).toNonIndexed();
    g.applyMatrix4(m.compose(a.clone().add(b).multiplyScalar(0.5), q.setFromUnitVectors(up, d.normalize()), new THREE.Vector3(1, 1, 1)));
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    c.setHex(hex);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  };
  const at = ([x, y, z], h) => new THREE.Vector3(x, y + h, z);
  for (const run of runs) run.forEach((p, i) => {
    bar(at(p, -0.5), at(p, 0.95), 0.15, i % 2 ? 0x7a5a3e : 0x86664a);
    if (!i) return;
    // Das Seil hängt zwischen den Pfosten leicht durch
    const o = run[i - 1], mid = at(o, 0.82).add(at(p, 0.82)).multiplyScalar(0.5);
    mid.y -= 0.2;
    bar(at(o, 0.82), mid, 0.06, 0xd8c49a);
    bar(mid, at(p, 0.82), 0.06, 0xd8c49a);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
