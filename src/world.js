// Die Welt: Voxel-Gelände, Biome, Deko, Höhlen, Arenen, Dornenhecken.
import * as THREE from '../vendor/three.module.js';
import { makeNoise, mulberry32, hash2, clamp, smoothstep, weightedPick, angleDiff } from './util.js';
import { BIOMES } from './data.js';
import {
  makeDecorGeometry, DECOR_INFO, makeCaveGeometry, makeNestGeometry, makeLuckyShroomGeometry,
  makeCloudGeometry,
} from './decor.js';
import { decorMaterial as sharedMaterial } from './models.js';
import { GFX } from './gfx.js';
import { terrainMaterial, baseMaterial, patchMaterial, timeUniform } from './materials.js';
import { OccluderGrid } from './seethrough.js';
import { realTerrainMaterial } from './realmat.js';
import { makeRealCave, caveLights, caveGlow, makeRealNest, makeRealDecor, makeRealBerries, realMaterials, makeRealLuckyShroom } from './realdecor.js';
import {
  GARDEN, JUNGLE, BEACH, MOUNTAIN, FAR_CAVES, FAR_ARENAS, PATHS, bridges, structures, lanterns, waterfalls, Decks,
  shoreDist, cliffHeight, farReserved, structureDist, buildStructure, buildRopes, bridgeGeometry, makeWaterfall, polar,
} from './farlands.js';
import { rockDist, deepDist, beachDist, beachHeight, inBay, EAST, WEST, SEA_FLOOR } from './coast.js';
import { massif, westRidge, snowAt, PEAK, PEAK_Y, STEP, TRAIL } from './mountain.js';
import { BRIDGE, PASS_X, VALLEY, GROTTOS, FIELD, CRATER, fieldIndex, onBridge, valleyEdge, valleyField, valleyHeight } from './valley.js';
import { buildValley, patchBasalt, plantValley } from './volcano.js';
import { Shore } from './shore.js';
import { Props, surfaceOf, discOf, FOOTING } from './props.js';

export const INNER_R = 150; // Rand der ersten fünf Gebiete
export const WORLD_R = 206; // Rand der fernen Gebiete
export const FOREST_R = 56;
export const WATER_Y = 0.35;
export const STONE_RING_RADIUS = 11.5;
const SEA_R = 430; // das Meer reicht weiter als der Nebel
export const EXT = WORLD_R + 16;
// Nur im Westen zusätzliche Felder anlegen. Die Gräser und das Wasser
// verwenden dasselbe rechteckige Raster wie das Gelände.
export const WEST_EXT = -FIELD.x;
export const N = WEST_EXT + EXT, ROWS = EXT * 2;
const Q = Math.PI / 4;
const NEST_LIGHT = new THREE.Color(0xffdcad);
const SECTOR_CENTER = { 1: 0, 4: Math.PI / 2, 3: Math.PI, 2: -Math.PI / 2 };

export function forestRadius(th) {
  return FOREST_R + 3.5 * Math.sin(th * 3 + 1) + 2.5 * Math.sin(th * 7 + 2);
}
function sectorWobble(r) {
  return 0.09 * Math.sin(r * 0.05 + 1.3) + 0.04 * Math.sin(r * 0.13);
}
// Innere Grenze der fernen Gebiete (Hecke)
export function ringRadius(th) {
  return INNER_R + 1.4 * Math.sin(th * 9 + 1);
}
// Im Westen liegen die Silberzinnen: Abstand zu den Grenzen dieses Viertels (positiv = darin)
const westArc = (a, r) => (Math.abs(a) - 3 * Q) * r;
function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

// Rand der begehbaren Welt: rock = Abstand zur Felswand, deep = Abstand zum tiefen Wasser (negativ = dahinter),
// shore = Abstand zum Ufer des Strands (positiv = an Land, nur dort gesetzt)
export function borders(x, z) {
  const r = Math.hypot(x, z);
  if (r < INNER_R - 40) return { rock: INNER_R - r, deep: Infinity, shore: Infinity };
  const a = normAngle(Math.atan2(-z, x) - sectorWobble(r));
  // Hinter dem Gipfel weicht die Randwand zurück und lässt Platz für den Pfad.
  const west = x < -180 ? smoothstep(-180, -200, x) * smoothstep(75, 28, Math.abs(z)) * (4 + Math.sin(z * 0.13) + 0.6 * Math.cos(z * 0.29)) : 0;
  if (x < PASS_X && Math.abs(z) < 80) return { rock: valleyEdge(x, z), deep: Infinity, shore: Infinity };
  const pass = x < -198 && Math.abs(z) < 7 ? valleyEdge(x, z) : -Infinity;
  return { rock: Math.max(pass, rockDist(a, r, INNER_R, WORLD_R + west)), deep: deepDist(a, r, INNER_R, WORLD_R), shore: inBay(a) ? beachDist(a, r) : Infinity };
}

// Weltposition eines Punkts der Küste (Winkel ohne Schlängeln der Gebietsgrenzen)
export function bayPoint(a, r) {
  const th = a + sectorWobble(r);
  return [Math.cos(th) * r, -Math.sin(th) * r];
}

// Abstand zum Rand der begehbaren Welt: Steilwand oder am Strand das tiefe Wasser
export function edgeDist(x, z) {
  const { rock, deep } = borders(x, z);
  return Math.min(rock, deep);
}

// Welches Biom liegt an Position x/z?
// (0 Wiese in der Mitte, 1 Wald, 2 Sumpf, 3 Wüste, 4 Schnee, außen: 5 Kirschblütengarten, 6 Dschungel, 7 Strand, 8 Silberzinnen, 9 Glutherz-Tal)
export function biomeAt(x, z) {
  if (x < PASS_X && Math.abs(z) < 80) return VALLEY;
  const r = Math.hypot(x, z);
  const th = Math.atan2(-z, x);
  if (r < forestRadius(th)) return 0;
  const a = normAngle(th - sectorWobble(r));
  if (r > ringRadius(th)) return westArc(a, r) >= 0 ? MOUNTAIN : a >= Q ? GARDEN : a >= EAST ? JUNGLE : BEACH;
  if (a >= -Q && a < Q) return 1;
  if (a >= -3 * Q && a < -Q) return 2;
  if (a >= Q && a < 3 * Q) return 4;
  return 3;
}

// Weiche Biom-Gewichte für fließende Übergänge
function biomeWeights(x, z, out) {
  if (x < PASS_X && Math.abs(z) < 80) {
    out.fill(0);
    out[VALLEY] = 1;
    return out;
  }
  out[VALLEY] = 0;
  const r = Math.hypot(x, z);
  const th = Math.atan2(-z, x);
  const fr = forestRadius(th);
  const wf = 1 - smoothstep(fr - 6, fr + 6, r);
  const a = normAngle(th - sectorWobble(r));
  let sum = 0;
  for (let k = 1; k <= 4; k++) {
    const d = Math.abs(angleDiff(a, SECTOR_CENTER[k]));
    const arc = (Q - d) * Math.max(r, 20);
    const w = smoothstep(-6, 6, arc);
    out[k] = w;
    sum += w;
  }
  out[0] = wf;
  let wr = 0;
  if (r > INNER_R - 12) {
    const rr = ringRadius(th);
    // Die Ostkante des Bergpfads bleibt oberhalb des Übergangs zur Glutschlucht.
    wr = smoothstep(rr - 8, rr + 6 - smoothstep(-140, -150, x), r);
  }
  for (let k = 1; k <= 4; k++) out[k] = sum > 0 ? (out[k] / sum) * (1 - wf) * (1 - wr) : 0;
  const g = wr > 0 ? smoothstep(-6, 6, (a - Q) * r) : 0, sea = wr > 0 ? smoothstep(-6, 6, (EAST - a) * r) : 0;
  const m = wr > 0 ? smoothstep(-6, 6, westArc(a, r)) : 0, rest = wr * (1 - m);
  out[GARDEN] = rest * g;
  out[JUNGLE] = rest * (1 - g) * (1 - sea);
  out[BEACH] = rest * sea;
  out[MOUNTAIN] = wr * m;
  return out;
}

const noWeights = () => BIOMES.map(() => 0);
// Realistischer Boden: Anteile der fünf Bodenarten (Wiese, Wald, Sumpf, Sand, Schnee) je Gebiet
const SURF = [[1, 0, 0, 0, 0], [0, 1, 0, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, 1, 0], [0, 0, 0, 0, 1], [0.75, 0.25, 0, 0, 0], [0.1, 0.5, 0.4, 0, 0], [0, 0, 0, 1, 0], [0.85, 0.15, 0, 0, 0], [0, 0, 0, 0, 0]];
const GRASS_DENS = [1.0, 0.8, 0.85, 0.14, 0, 0.9, 0.85, 0.05, 0.8, 0];

const tmpC = new THREE.Color();
const deepColor = new THREE.Color(0x1c4f78);
const seaRock = new THREE.Color(0x857868);
const snowC = new THREE.Color(0xf4f8fd), screeC = new THREE.Color(0x9aa08a), alpRock = new THREE.Color(0x868b95);

export class World {
  constructor(scene, seed, opts = {}) {
    this.scene = scene;
    this.seed = seed;
    this.low = !!opts.low; // weniger Kleinkram (Handy)
    this.noise = makeNoise(seed);
    this.noise2 = makeNoise(seed + 77);
    this.valley = valleyField(this.noise.noise);
    this.heights = new Float32Array(N * ROWS); // gestufte Höhe (Spielregeln, Klötzchen-Grafik)
    this.raw = new Float32Array(N * ROWS); // ungestufte Höhe (weiche Grafik)
    this.colors = new Uint32Array(N * ROWS);
    this.dens = new Uint8Array(N * ROWS); // Grasdichte 0..255
    this.dom = new Uint8Array(N * ROWS); // vorherrschendes Biom
    this.real = !!GFX.real;
    if (this.real) this.surf = new Float32Array(N * ROWS * 8); // Bodenarten je Feld (realistische Grafik)
    this.smooth = !!GFX.smooth;
    this.colliderGrid = new Map();
    this.props = new Props();
    this.group = new THREE.Group();
    scene.add(this.group);
    this.flatZones = [];
    this.berryBushes = [];
    this.waterfalls = waterfalls;
    this.farPath = new Uint8Array(N * ROWS); // Pfade der fernen Gebiete
    this.land = new Uint8Array(N * ROWS); // 1 = Gelände, 0 = außerhalb der Welt
    this.footing = new Uint8Array(N * ROWS); // Silberzinnen: 1 = zu Fuß erreichbar (nicht auf den Zacken)
    this.gates = [];
    this.caves = [];
    this.arenas = [];
    this.shrooms = [];
    this.clouds = [];
    this.occ = new OccluderGrid(); // was die Sicht auf die Spielfigur versperren kann

    const rnd = mulberry32(seed * 13 + 5);
    this._planLandmarks(rnd);
    this._planPaths();
    this._buildHeights();
    this._buildTerrainMeshes();
    patchBasalt(this.terrainMaterial, this.valley);
    this._buildWater();
    this._buildFarlands();
    this._placeDecor(mulberry32(seed * 7 + 1));
    this._buildCaves();
    this._buildArenas();
    buildValley(this);
    this._buildGates();
    this._buildShrooms(mulberry32(seed * 3 + 9));
    this._buildClouds(mulberry32(seed + 99));
    this.shore = new Shore(this);
    this._buildMinimap();
  }

  // -------------------------------------------------------------------------
  // Höhen
  // -------------------------------------------------------------------------
  _rawHeight(x, z, w) {
    const { fbm, noise } = this.noise;
    if (w[VALLEY]) return valleyHeight(x, z, valleyEdge(x, z), this.valley, noise);
    const r = Math.hypot(x, z);
    let h = 0;
    if (w[0] > 0.001) {
      // Sonnenwiese: sanfte Hügel und ein paar Teiche
      let hm = 1.3 + (fbm(x * 0.028, z * 0.028) - 0.5) * 3.2;
      const p = this.noise2.noise(x * 0.025 + 50, z * 0.025);
      if (p < 0.28) hm -= (0.28 - p) * 14 * smoothstep(14, 26, r);
      h += w[0] * hm;
    }
    if (w[1] > 0.001) {
      // Flüsterwald: hügeliger, mit Waldseen
      let hf = 1.6 + (fbm(x * 0.035, z * 0.035) - 0.5) * 4.4;
      const p = this.noise2.noise(x * 0.03 + 80, z * 0.03);
      if (p < 0.26) hf -= (0.26 - p) * 14;
      h += w[1] * hf;
    }
    if (w[2] > 0.001) h += w[2] * (0.42 + (fbm(x * 0.06, z * 0.06) - 0.5) * 2.6);
    if (w[3] > 0.001) {
      let hd = 1.5 + (fbm(x * 0.03, z * 0.03) - 0.5) * 3 + Math.abs(Math.sin(x * 0.07 + noise(x * 0.05, z * 0.05) * 3)) * 0.8;
      const m = this.noise2.fbm(x * 0.022 + 100, z * 0.022, 3);
      if (m > 0.62 && r > 70) hd += 3.5;
      h += w[3] * hd;
    }
    if (w[4] > 0.001) h += w[4] * (2.0 + (fbm(x * 0.022, z * 0.022) - 0.35) * 8 + Math.max(0, r - 70) * 0.045);
    // Startlichtung flach halten
    const c = 1 - smoothstep(6, 18, r);
    h = h * (1 - c) + 1.5 * c;
    const wf = w[GARDEN] + w[JUNGLE] + w[MOUNTAIN], { rock, deep, shore } = borders(x, z);
    if (wf > 0.001) {
      // Garten: sanft gewellt. Dschungel: buckliges Gelände. Silberzinnen: grüne Täler und der Berg.
      // Dazu angelegte Teiche und Bäche.
      let hf = 0;
      if (w[GARDEN] > 0.001) hf += w[GARDEN] * Math.max(0.95, 1.6 + (fbm(x * 0.03, z * 0.03) - 0.5) * 3);
      if (w[JUNGLE] > 0.001) hf += w[JUNGLE] * Math.max(0.95, 2.2 + (fbm(x * 0.045, z * 0.045) - 0.5) * 6);
      if (w[MOUNTAIN] > 0.001) {
        const valley = Math.max(0.95, 1.9 + (fbm(x * 0.035, z * 0.035) - 0.5) * 3.6 + 2.4 * smoothstep(182, 203, r));
        hf += w[MOUNTAIN] * massif(x, z, valley, noise(x * 0.21 + 40, z * 0.21));
      }
      const t = 1 - smoothstep(-0.8, 3, shoreDist(x, z));
      h += hf + (wf * (WATER_Y - 0.75) - hf) * t;
    }
    if (w[BEACH] > 0.001) {
      // Strand: vom Ufer hinauf zu flachen Dünen, hinaus über Sandbänke bis ins tiefe Wasser
      const dunes = clamp((fbm(x * 0.05 + 30, z * 0.05) - 0.36) * 2.4, 0, 1), bank = smoothstep(0.6, 0.72, this.noise2.noise(x * 0.07 + 20, z * 0.07));
      h += w[BEACH] * beachHeight(shore, deep, WATER_Y, dunes, bank);
    } else if (deep < 6) h += (SEA_FLOOR - h) * smoothstep(1, -6, deep); // Außenseite der Felsen neben dem Strand
    // Am westlichen Kartenrand geht die Steilwand in eine Kette von Felsrücken über.
    const west = x < -160 ? smoothstep(-160, -178, x) * smoothstep(96, 68, Math.abs(z)) : 0;
    const ground = h;
    if (rock < 3) {
      h += (3 - rock) * (1.3 + 1.1 * w[MOUNTAIN]);
      if (w[MOUNTAIN] > 0.3) h += (noise(x * 0.17, z * 0.17) - 0.4) * 9 * w[MOUNTAIN] * smoothstep(2, -5, rock);
      if (w[BEACH] > 0.3 || deep < 6) h += (noise(x * 0.23, z * 0.23) - 0.5) * 5 * smoothstep(2.5, -2, rock);
    }
    if (west > 0) {
      const ridge = westRidge(x, z, rock, noise(x * 0.18, z * 0.15));
      h += (Math.max(ground, ridge) - h) * west;
    }
    // Westliches Brückenlager auf Höhe des Plateaus, dahinter beginnt der Abstieg.
    if (x < -206 && Math.abs(z) < 9) h += (PEAK_Y - h) * smoothstep(-206, -209, x) * smoothstep(9, 4, Math.abs(z));
    return wf > 0.5 ? Math.max(h, cliffHeight(x, z)) : h;
  }

  _planLandmarks(rnd) {
    // Höhlen: 3 auf der Wiese in der Mitte, 1 pro anderem Biom
    const caveSpots = [
      [16, 2.2], [36, -0.5], [44, 2.9],
      [100, 0.42], [96, -1.95], [100, 2.75], [104, 1.25],
    ];
    caveSpots.forEach(([r, th], i) => {
      const jitter = (rnd() - 0.5) * 0.15;
      const t = th + jitter;
      const x = Math.cos(t) * r, z = -Math.sin(t) * r;
      // Öffnung zeigt grob zur Weltmitte
      const rot = Math.atan2(-x, -z) + (rnd() - 0.5) * 0.6;
      this.caves.push({ id: i, x, z, rot, fwdX: Math.sin(rot), fwdZ: Math.cos(rot), biome: biomeAt(x, z) });
    });
    // Ferne Gebiete: hinten anhängen, damit die Nummern in alten Spielständen gültig bleiben
    for (const [r, th] of FAR_CAVES) {
      const [x, z] = polar(r, th);
      const biome = biomeAt(x, z);
      const rot = Math.atan2(-x, -z) + (rnd() - 0.5) * 0.8 + (biome === BEACH ? Math.PI : 0); // am Strand mit Blick aufs Meer
      this.caves.push({ id: this.caves.length, x, z, rot, fwdX: Math.sin(rot), fwdZ: Math.cos(rot), biome });
    }
    for (const { x, z, rot } of GROTTOS) {
      this.caves.push({ id: this.caves.length, x, z, rot, fwdX: Math.sin(rot), fwdZ: Math.cos(rot), biome: VALLEY });
    }
    // Boss-Arenen
    const arenaSpots = [[40, 0.3], [108, -0.12], [106, -Math.PI / 2 + 0.25], [108, Math.PI - 0.2], [112, Math.PI / 2 + 0.1]];
    arenaSpots.forEach(([r, th], i) => {
      this.arenas.push({ biome: i, x: Math.cos(th) * r, z: -Math.sin(th) * r });
    });
    FAR_ARENAS.forEach(([r, th], i) => {
      const [x, z] = polar(r, th);
      this.arenas.push({ biome: GARDEN + i, x, z });
    });
  }

  _planPaths() {
    for (let z = FIELD.z; z < -FIELD.z; z++) for (let x = FIELD.x; x < PASS_X; x++) {
      if (this.valley[fieldIndex(x, z) + 1] > 45) this.farPath[(z + EXT) * N + x + WEST_EXT] = 1;
    }
    for (const { pts, wide } of PATHS) {
      const w = wide ? 1.9 : 1.45;
      for (const [x, z] of pts) {
        for (let j = Math.floor(z - 2); j <= z + 2; j++) for (let i = Math.floor(x - 2); i <= x + 2; i++) {
          if (Math.hypot(i + 0.5 - x, j + 0.5 - z) < w) this.farPath[(j + EXT) * N + i + WEST_EXT] = 1;
        }
      }
    }
  }

  _buildHeights() {
    const w = noWeights();
    // Höhe in Arenen und vor Höhlen glätten
    for (const a of this.arenas) {
      biomeWeights(a.x, a.z, w);
      a.h = Math.max(WATER_Y + 0.65, Math.round(this._rawHeight(a.x, a.z, w) * 2) / 2);
      this.flatZones.push({ x: a.x, z: a.z, r0: 9, r1: 14, h: a.h });
    }
    for (const c of this.caves) {
      biomeWeights(c.x, c.z, w);
      c.h = Math.max(WATER_Y + 0.65, Math.round(this._rawHeight(c.x, c.z, w) * 2) / 2);
      c.denX = c.x + c.fwdX * 1.77;
      c.denZ = c.z + c.fwdZ * 1.77;
      this.flatZones.push({ x: c.x + c.fwdX * 1.5, z: c.z + c.fwdZ * 1.5, r0: 5.5, r1: 9, h: c.h });
    }
    for (const s of structures) {
      biomeWeights(s.x, s.z, w);
      s.h = Math.max(WATER_Y + 0.65, Math.round(this._rawHeight(s.x, s.z, w) * 2) / 2);
      this.flatZones.push({ x: s.x, z: s.z, r0: s.clear - 0.5, r1: s.clear + 4, h: s.h });
    }
    for (let j = 0; j < ROWS; j++) {
      for (let i = 0; i < N; i++) {
        const x = i - WEST_EXT + 0.5, z = j - EXT + 0.5;
        if (x < -EXT && Math.abs(z) >= 80) continue;
        const { rock, deep, shore } = borders(x, z);
        if (deep < -13 && rock > 4) { this.raw[j * N + i] = this.heights[j * N + i] = SEA_FLOOR; continue; }
        if (rock < -14.5) {
          // Die letzte sichtbare Ecke mittelt auch die Höhe hinter der Gratlinie.
          const h = x < PASS_X ? 5 : x < -178 && Math.abs(z) < 70 ? westRidge(x, z, rock, this.noise.noise(x * 0.18, z * 0.15)) : 22;
          this.raw[j * N + i] = this.heights[j * N + i] = h;
          continue;
        }
        this.land[j * N + i] = 1;
        biomeWeights(x, z, w);
        let h = this._rawHeight(x, z, w);
        for (const f of this.flatZones) {
          const d = Math.hypot(x - f.x, z - f.z);
          if (d < f.r1) {
            const t = 1 - smoothstep(f.r0, f.r1, d);
            h = h * (1 - t) + f.h * t;
          }
        }
        const floor = deep < 2.6 ? SEA_FLOOR : WATER_Y - 0.65;
        this.raw[j * N + i] = Math.max(h, floor);
        h = Math.round(h * 2) / 2;
        h = Math.max(h, floor);
        this.heights[j * N + i] = h;
        const dom = w.indexOf(Math.max(...w)), snow = dom === MOUNTAIN ? snowAt(h, this.noise.noise(x * 0.12 + 9, z * 0.12)) : 0;
        this.colors[j * N + i] = this._tileColor(x, z, h, w, i - WEST_EXT + EXT, j, rock, snow);
        this.dom[j * N + i] = dom;
        if (this.real) {
          const o = (j * N + i) * 8, rw = this.raw[j * N + i];
          for (let k = 0; k < BIOMES.length; k++) if (w[k] > 0) for (let q = 0; q < 5; q++) this.surf[o + q] += w[k] * SURF[k][q];
          for (let q = 0; q < 5; q++) this.surf[o + q] += ((q === 4 ? 1 : 0) - this.surf[o + q]) * snow;
          this.surf[o + 5] = this.onPath(x, z) ? (dom === BEACH ? 0.45 : 1 - 0.35 * snow) : 0;
          // Am Strand bleibt der Sand auch unter Wasser hell, nur der Saum ist feucht
          this.surf[o + 6] = dom === BEACH ? 0.42 * smoothstep(-5, -1, shore) * smoothstep(4, 1, shore) : rw <= WATER_Y + 0.28 ? 1 : 0;
          this.surf[o + 7] = dom === VALLEY || (dom === 3 && h > 5) || (dom === BEACH && rock < 2.5) ? 1 : 0;
        }
        let dn = GRASS_DENS[dom] * (1 - snow);
        if (h <= WATER_Y + 0.15 || (dom === 3 && h > 5) || (dom >= GARDEN && Math.min(rock, deep) < 1.5) || (dom === BEACH && shore < 9)) dn = 0;
        else if (this.onPath(x, z)) dn *= 0.08;
        this.dens[j * N + i] = Math.round(dn * 255);
      }
    }
    if (this.smooth) this._buildCorners();
    this._findFooting();
  }

  // Vom Fuß des Bergpfads aus alles suchen, was man in den Silberzinnen gehend erreicht und wieder verlassen kann
  _findFooting() {
    const at = (x, z) => Math.floor(z + EXT) * N + Math.floor(x + WEST_EXT), todo = [at(...TRAIL[0])];
    this.footing[todo[0]] = 1;
    while (todo.length) {
      const k = todo.pop();
      for (const o of [k - 1, k + 1, k - N, k + N]) {
        if (this.footing[o] || !this.land[o] || Math.abs(this.heights[o] - this.heights[k]) > STEP) continue;
        const x = o % N - WEST_EXT + 0.5, z = Math.floor(o / N) - EXT + 0.5;
        if (biomeAt(x, z) !== MOUNTAIN || edgeDist(x, z) < 3) continue;
        this.footing[o] = 1;
        todo.push(o);
      }
    }
    // Auch im Tal dürfen Wildtiere und Pilze nur auf erreichbarem Basalt stehen.
    const start = at(PASS_X - 3, 0);
    this.footing[start] = 1;
    todo.push(start);
    while (todo.length) {
      const k = todo.pop();
      for (const o of [k - 1, k + 1, k - N, k + N]) {
        if (this.footing[o] || this.dom[o] !== VALLEY || Math.abs(this.heights[o] - this.heights[k]) > 1) continue;
        const x = o % N - WEST_EXT + 0.5, z = Math.floor(o / N) - EXT + 0.5;
        if (edgeDist(x, z) < 2.5 || this.isLava(x, z)) continue;
        this.footing[o] = 1;
        todo.push(o);
      }
    }
    // Kein Gras an Felswänden
    for (let k = N; k < N * ROWS - N; k++) {
      if (this.dom[k] === MOUNTAIN && [1, -1, N, -N].some((o) => Math.abs(this.heights[k + o] - this.heights[k]) > 1.3)) this.dens[k] = 0;
    }
  }

  isLava(x, z) {
    return x < PASS_X && Math.abs(z) < 80 && this.valley[fieldIndex(x, z)] >= 128;
  }

  // Gehend erreichbar? Am Berg und im Glutherz-Tal zählt das verbundene Gelände.
  canStand(x, z) {
    return biomeAt(x, z) < MOUNTAIN || this.footing[Math.floor(z + EXT) * N + Math.floor(x + WEST_EXT)] === 1;
  }

  // An den Felswänden muss für die Bergtiere innerhalb eines Sprungs
  // wieder ein begehbarer Absatz liegen. Die andere Seite des Passes zählt nicht.
  nearMountainPath(x, z) {
    const k = Math.floor(z + EXT) * N + Math.floor(x + WEST_EXT);
    if (this.footing[k]) return true;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const o = k + dz * N + dx;
      if (this.footing[o] && this.dom[o] === MOUNTAIN) return true;
    }
    return false;
  }

  // Eckhöhen und -farben für das weiche Gelände (Mittel der vier angrenzenden Felder)
  _buildCorners() {
    const M = N + 1;
    this.cornerH = new Float32Array(M * (ROWS + 1));
    const cnt = new Uint8Array(M * (ROWS + 1));
    for (let j = 0; j < ROWS; j++) {
      for (let i = 0; i < N; i++) {
        const h = this.raw[j * N + i];
        for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const k = (j + dj) * M + (i + di);
          this.cornerH[k] += h;
          cnt[k]++;
        }
      }
    }
    for (let k = 0; k < M * (ROWS + 1); k++) this.cornerH[k] /= cnt[k];
  }

  // Sichtbare Bodenhöhe (bei weicher Grafik zwischen den Ecken interpoliert), auch auf Brücken und Sockeln
  groundAt(x, z, y) {
    if (onBridge(x, z, y)) return BRIDGE.y;
    return this.decks ? Math.max(this._terrainAt(x, z), this.decks.heightAt(x, z)) : this._terrainAt(x, z);
  }

  _terrainAt(x, z) {
    if (!this.smooth) return this._stepAt(x, z);
    const u = x + WEST_EXT, v = z + EXT;
    const M = N + 1;
    if (u < 0 || v < 0 || u >= N || v >= ROWS) return 60;
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const H = this.cornerH;
    const a = H[j * M + i], b = H[j * M + i + 1], c = H[(j + 1) * M + i], d = H[(j + 1) * M + i + 1];
    return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv;
  }

  onPath(x, z) {
    return this._innerPath(x, z) || this.farPath[Math.floor(z + EXT) * N + Math.floor(x + WEST_EXT)] === 1;
  }

  _innerPath(x, z) {
    const r = Math.hypot(x, z);
    if (r < 7 || r > FOREST_R + 34) return false;
    const th = Math.atan2(-z, x);
    for (let k = 1; k <= 4; k++) {
      const c = SECTOR_CENTER[k] + 0.12 * Math.sin(r * 0.09 + k);
      const d = Math.abs(angleDiff(th, c)) * r;
      if (d < 1.3 + 0.5 * Math.sin(r * 0.3 + k)) return true;
    }
    return false;
  }

  _tileColor(x, z, h, w, i, j, rock, snow = 0) {
    const rh = hash2(i, j, this.seed);
    let r = 0, g = 0, b = 0;
    for (let k = 0; k < w.length; k++) {
      if (w[k] < 0.001) continue;
      const pal = BIOMES[k].ground;
      tmpC.setHex(pal[Math.floor(rh * pal.length) % pal.length]);
      r += tmpC.r * w[k]; g += tmpC.g * w[k]; b += tmpC.b * w[k];
    }
    tmpC.setRGB(r, g, b);
    const dom = w.indexOf(Math.max(...w));
    if (dom === VALLEY) {
      const k = fieldIndex(x, z);
      if (this.valley[k + 2] > 120) tmpC.setHex(0x43f9e6);
      else if (this.valley[k] >= 128) tmpC.setHex(0xff631a);
      else if (this.onPath(x, z)) tmpC.setHex(0xa47c6d);
    } else if (h < WATER_Y - 0.7) {
      tmpC.setHex(0xd8c890).lerp(deepColor, smoothstep(-0.3, -2.4, h));
    } else if (dom === BEACH && rock < 2) {
      tmpC.setHex(rh < 0.5 ? 0x9c8f80 : 0x8e8274);
    } else if (h <= WATER_Y + 0.2) {
      tmpC.setHex(dom === 2 ? 0x6a5a3a : dom === BEACH ? 0xe4cc94 : 0xd8c088);
      if (h < WATER_Y) tmpC.multiplyScalar(dom === BEACH ? 0.92 : 0.8);
    } else if (dom === 3 && h > 5) {
      tmpC.setHex(rh < 0.5 ? 0xd88a52 : 0xe09a5e);
    } else if (this.onPath(x, z)) {
      tmpC.setHex(dom === 4 ? (rh < 0.5 ? 0xd6dce8 : 0xcad2e0) : dom === 3 ? 0xe4b878 : dom === GARDEN ? (rh < 0.5 ? 0xc4baa4 : 0xb8ae98) : dom === JUNGLE ? (rh < 0.5 ? 0x8a6a48 : 0x7e6040) : dom === BEACH ? (rh < 0.5 ? 0xdcbc84 : 0xd4b47c) : dom === MOUNTAIN ? (rh < 0.5 ? 0xb9ad98 : 0xaba08c) : (rh < 0.5 ? 0xc8a070 : 0xbc9464));
    } else if (dom === 0 && rh > 0.93) {
      tmpC.multiplyScalar(0.9);
    }
    if (dom === MOUNTAIN && h > WATER_Y + 0.2) {
      // Almwiese, darüber karger Boden, ganz oben Schnee. Der Pfad bleibt als Spur im Schnee sichtbar
      const path = this.onPath(x, z);
      if (!path) tmpC.lerp(screeC, 0.7 * smoothstep(5, 12, h));
      tmpC.lerp(snowC, snow * (path ? 0.45 : 1));
    }
    const jitter = 0.96 + hash2(i + 7, j - 3, this.seed) * 0.08;
    tmpC.multiplyScalar(jitter);
    return tmpC.getHex();
  }

  heightAt(x, z, y) {
    if (onBridge(x, z, y)) return BRIDGE.y;
    return this.decks ? Math.max(this._stepAt(x, z), this.decks.heightAt(x, z)) : this._stepAt(x, z);
  }

  _stepAt(x, z) {
    const i = Math.floor(x + WEST_EXT), j = Math.floor(z + EXT);
    if (i < 0 || j < 0 || i >= N || j >= ROWS) return 60;
    return this.heights[j * N + i];
  }
  // Boden zum Stehen (Wasser zählt als Boden, aber man steht im Wasser)
  isWater(x, z) {
    return this.heightAt(x, z) < WATER_Y;
  }

  // Tief genug für Fische?
  isSwimmable(x, z) {
    return (this.raw[Math.floor(z + EXT) * N + Math.floor(x + WEST_EXT)] ?? 9) < WATER_Y - 0.33;
  }

  // -------------------------------------------------------------------------
  // Gelände-Meshes (Chunks)
  // -------------------------------------------------------------------------
  _buildTerrainMeshes() {
    if (this.smooth) { this._buildSmoothTerrain(); return; }
    const CH = 32;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.terrainMaterial = mat;
    const sideCols = BIOMES.map((bi) => new THREE.Color(bi.side));
    const w = noWeights();
    for (let cj = 0; cj < ROWS; cj += CH) {
      for (let ci = 0; ci < N; ci += CH) {
        const pos = [], col = [], nor = [], idx = [];
        let vc = 0;
        const quad = (p, n, c, s) => {
          for (let k = 0; k < 12; k++) pos.push(p[k]);
          for (let k = 0; k < 4; k++) { nor.push(n[0], n[1], n[2]); col.push(c.r * s, c.g * s, c.b * s); }
          idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
          vc += 4;
        };
        const top = new THREE.Color(), side = new THREE.Color();
        let any = false;
        for (let j = cj; j < Math.min(ROWS, cj + CH); j++) {
          for (let i = ci; i < Math.min(N, ci + CH); i++) {
            const x0 = i - WEST_EXT, z0 = j - EXT, x1 = x0 + 1, z1 = z0 + 1;
            if (!this.land[j * N + i]) continue;
            any = true;
            const h = this.heights[j * N + i];
            top.setHex(this.colors[j * N + i]);
            quad([x0, h, z1, x1, h, z1, x1, h, z0, x0, h, z0], [0, 1, 0], top, 1);
            biomeWeights(x0 + 0.5, z0 + 0.5, w);
            const dom = w.indexOf(Math.max(...w));
            side.copy(sideCols[dom]);
            if (dom === 3 && h > 5) side.setHex(0xc06a3e);
            if (dom === BEACH && h > 3.5 && edgeDist(x0, z0) < 3) side.copy(seaRock);
            if (dom === MOUNTAIN) side.multiplyScalar(0.72 + 0.55 * this.noise.noise((i - WEST_EXT + EXT) * 0.27, j * 0.27));
            const nb = [
              [i + 1, j, [1, 0, 0], 0.8], [i - 1, j, [-1, 0, 0], 0.8],
              [i, j + 1, [0, 0, 1], 0.9], [i, j - 1, [0, 0, -1], 0.68],
            ];
            for (const [ni, nj, n, s] of nb) {
              let hn = (ni < 0 || nj < 0 || ni >= N || nj >= ROWS) ? h - 3 : this.heights[nj * N + ni];
              if (hn >= h) continue;
              const band = Math.min(0.25, h - hn);
              const yb = h - band;
              const sidePts = (ya, yb2) => {
                if (n[0] === 1) return [x1, ya, z1, x1, ya, z0, x1, yb2, z0, x1, yb2, z1];
                if (n[0] === -1) return [x0, ya, z0, x0, ya, z1, x0, yb2, z1, x0, yb2, z0];
                if (n[2] === 1) return [x0, ya, z1, x1, ya, z1, x1, yb2, z1, x0, yb2, z1];
                return [x1, ya, z0, x0, ya, z0, x0, yb2, z0, x1, yb2, z0];
              };
              quad(sidePts(yb, h), n, top, s * 0.92);
              if (yb > hn) quad(sidePts(hn, yb), n, side, s);
            }
          }
        }
        if (!any) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat);
        m.receiveShadow = true;
        this.group.add(m);
      }
    }
  }

  _buildSmoothTerrain() {
    const CH = 32, M = N + 1;
    const mat = this.real ? realTerrainMaterial() : terrainMaterial();
    // Bodenarten an den Ecken (realistische Grafik)
    let cs = null;
    if (this.real) {
      cs = new Float32Array(M * (ROWS + 1) * 8);
      const cnt = new Uint8Array(M * (ROWS + 1));
      for (let j = 0; j < ROWS; j++) {
        for (let i = 0; i < N; i++) {
          const o = (j * N + i) * 8;
          for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            const k = (j + dj) * M + (i + di);
            for (let q = 0; q < 8; q++) cs[k * 8 + q] += this.surf[o + q];
            cnt[k]++;
          }
        }
      }
      for (let k = 0; k < M * (ROWS + 1); k++) for (let q = 0; q < 8; q++) cs[k * 8 + q] /= cnt[k];
    }
    this.terrainMaterial = mat;
    const H = this.cornerH;
    // Eckfarben: Mittel der angrenzenden Felder, steile Hänge werden felsig
    const cc = new Float32Array(M * (ROWS + 1) * 3);
    const cn = new Uint8Array(M * (ROWS + 1));
    const c = new THREE.Color();
    for (let j = 0; j < ROWS; j++) {
      for (let i = 0; i < N; i++) {
        c.setHex(this.colors[j * N + i]);
        for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const k = (j + dj) * M + (i + di);
          cc[k * 3] += c.r; cc[k * 3 + 1] += c.g; cc[k * 3 + 2] += c.b; cn[k]++;
        }
      }
    }
    const rock = BIOMES.map((bi) => new THREE.Color(bi.side));
    const nrm = new Float32Array(M * (ROWS + 1) * 3);
    for (let j = 0; j <= ROWS; j++) {
      for (let i = 0; i < M; i++) {
        const k = j * M + i;
        const hl = H[j * M + Math.max(0, i - 1)], hr = H[j * M + Math.min(M - 1, i + 1)];
        const hu = H[Math.max(0, j - 1) * M + i], hd = H[Math.min(ROWS, j + 1) * M + i];
        let nx = (hl - hr) / 2, ny = 1, nz = (hu - hd) / 2;
        const l = Math.hypot(nx, ny, nz);
        nx /= l; ny /= l; nz /= l;
        nrm[k * 3] = nx; nrm[k * 3 + 1] = ny; nrm[k * 3 + 2] = nz;
        let r = cc[k * 3] / cn[k], g = cc[k * 3 + 1] / cn[k], b = cc[k * 3 + 2] / cn[k];
        const slope = 1 - ny;
        const t = smoothstep(0.18, 0.45, slope);
        if (t > 0) {
          const dom = this.dom[Math.min(ROWS - 1, j) * N + Math.min(N - 1, i)];
          const rc = dom === 4 ? c.setHex(0x8d96a6) : dom === BEACH ? (H[k] > 2.8 ? seaRock : c.setRGB(r, g, b)) : dom === MOUNTAIN ? c.copy(alpRock).lerp(snowC, 0.85 * snowAt((H[k] - 14) * 0.6, this.noise.noise(H[k] * 0.35, k * 0.11))) : rock[dom];
          if (dom === MOUNTAIN) {
            // Im Fels wechseln sich helle Schichten und dunkle Rinnen ab.
            const grain = this.noise.noise((i - WEST_EXT + EXT) * 0.27, j * 0.27);
            rc.multiplyScalar(0.62 + 0.65 * grain + 0.12 * Math.sin(H[k] * 1.6 + i * 0.3 + j * 0.18));
          }
          r += (rc.r - r) * t; g += (rc.g - g) * t; b += (rc.b - b) * t;
        }
        cc[k * 3] = r; cc[k * 3 + 1] = g; cc[k * 3 + 2] = b;
      }
    }
    for (let cj = 0; cj < ROWS; cj += CH) {
      for (let ci = 0; ci < N; ci += CH) {
        const w = Math.min(CH, N - ci), d = Math.min(CH, ROWS - cj);
        let any = false;
        for (let b = 0; b < d && !any; b++) for (let a = 0; a < w && !any; a++) any = !!this.land[(cj + b) * N + ci + a];
        if (!any) continue;
        const pos = new Float32Array((w + 1) * (d + 1) * 3), col = new Float32Array(pos.length), nor = new Float32Array(pos.length);
        const aw1 = cs ? new Float32Array((w + 1) * (d + 1) * 4) : null, aw2 = cs ? new Float32Array((w + 1) * (d + 1) * 4) : null;
        let v = 0;
        for (let b = 0; b <= d; b++) {
          for (let a = 0; a <= w; a++, v++) {
            const k = (cj + b) * M + (ci + a);
            pos[v * 3] = ci + a - WEST_EXT; pos[v * 3 + 1] = H[k]; pos[v * 3 + 2] = cj + b - EXT;
            col[v * 3] = cc[k * 3]; col[v * 3 + 1] = cc[k * 3 + 1]; col[v * 3 + 2] = cc[k * 3 + 2];
            nor[v * 3] = nrm[k * 3]; nor[v * 3 + 1] = nrm[k * 3 + 1]; nor[v * 3 + 2] = nrm[k * 3 + 2];
            if (cs) for (let q = 0; q < 4; q++) { aw1[v * 4 + q] = cs[k * 8 + q]; aw2[v * 4 + q] = cs[k * 8 + 4 + q]; }
          }
        }
        const idx = [];
        for (let b = 0; b < d; b++) {
          for (let a = 0; a < w; a++) {
            if (!this.land[(cj + b) * N + ci + a]) continue;
            const i0 = b * (w + 1) + a, i1 = i0 + 1, i2 = i0 + w + 1, i3 = i2 + 1;
            idx.push(i0, i2, i1, i1, i2, i3);
          }
        }
        if (!idx.length) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        if (cs) { g.setAttribute('aW1', new THREE.BufferAttribute(aw1, 4)); g.setAttribute('aW2', new THREE.BufferAttribute(aw2, 4)); }
        g.setIndex(idx);
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat);
        m.receiveShadow = true;
        this.group.add(m);
      }
    }
  }

  _buildWater() {
    if (GFX.pbr) {
      // Glänzendes Wasser mit kleinen Wellen (nur im Shader)
      const g = new THREE.CircleGeometry(SEA_R, 96);
      g.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({ color: 0x3f9fd8, roughness: 0.07, metalness: 0.05, transparent: true, opacity: 0.8 });
      let hTex = null;
      if (this.smooth) {
        // Höhe des Bodens als Textur: daraus Wassertiefe, Farbe und Uferschaum (weiche Grafik: nur am Meer)
        const M = N + 1, hd = new Uint16Array(M * (ROWS + 1));
        for (let k = 0; k < M * (ROWS + 1); k++) hd[k] = THREE.DataUtils.toHalfFloat(this.cornerH[k]);
        hTex = new THREE.DataTexture(hd, M, ROWS + 1, THREE.RedFormat, THREE.HalfFloatType);
        hTex.magFilter = hTex.minFilter = THREE.LinearFilter;
        hTex.needsUpdate = true;
        if (this.real) mat.roughness = 0.04;
      }
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = timeUniform;
        if (hTex) {
          shader.uniforms.tHeight = { value: hTex };
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
uniform sampler2D tHeight;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y); }`)
            .replace('#include <color_fragment>', `#include <color_fragment>
float wDepth = ${WATER_Y.toFixed(3)} - texture2D(tHeight, (vWPos.xz + vec2(${WEST_EXT}.0, ${EXT}.0) + 0.5) / vec2(${N + 1}.0, ${ROWS + 1}.0)).r;
float foam = 0.0;
// Offenes Meer: hinter dem Weltrand und am Strand im Süden
float seaR = length(vWPos.xz);
float sea = max(smoothstep(206.0, 214.0, seaR), smoothstep(0.62, 0.7, vWPos.z / seaR) * smoothstep(149.0, 158.0, seaR));
float foamN = wNoise(vWPos.xz * 3.0 + uTime * 0.4) * 0.6 + wNoise(vWPos.xz * 7.0 - uTime * 0.3) * 0.4;
${this.real ? `float dK = smoothstep(0.0, 1.4, wDepth);
diffuseColor.rgb = mix(vec3(0.16, 0.30, 0.26), vec3(0.015, 0.06, 0.08), dK);
diffuseColor.a = mix(0.25, 0.94, smoothstep(0.0, 0.9, wDepth));
foam = (1.0 - smoothstep(0.02, 0.16 + 0.06 * sin(uTime * 1.3 + vWPos.x), wDepth)) * smoothstep(0.35, 0.7, foamN);` : ''}
if (sea > 0.0) {
  // Türkis im Flachen, tiefblau dahinter, und Wellen, die langsam auf den Strand laufen
  float sK = smoothstep(0.25, 2.6, wDepth);
  vec3 seaCol = mix(${this.real ? 'vec3(0.07, 0.36, 0.37), vec3(0.010, 0.080, 0.150)' : 'vec3(0.10, 0.74, 0.84), vec3(0.016, 0.160, 0.380)'}, sK);
  diffuseColor.rgb = mix(diffuseColor.rgb, seaCol, sea);
  diffuseColor.a = mix(diffuseColor.a, mix(${this.real ? '0.34' : '0.42'}, 0.94, smoothstep(0.0, 2.0, wDepth)), sea);
  float swell = wNoise(vWPos.xz * 0.11) * 1.4 + wNoise(vWPos.xz * 0.6) * 0.25;
  float roll = fract(wDepth * 2.6 + uTime * 0.13 + swell);
  float surf = smoothstep(0.80, 0.97, roll) * (1.0 - smoothstep(0.985, 1.0, roll)) * (1.0 - smoothstep(0.3, 0.62, wDepth));
  float lip = (1.0 - smoothstep(0.03, 0.10 + 0.05 * sin(uTime * 0.9 + swell * 5.0), wDepth));
  foam = mix(foam, clamp(surf * smoothstep(0.25, 0.55, foamN) + lip * smoothstep(0.2, 0.5, foamN), 0.0, 1.0), sea);
}
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.9, 0.92), foam * 0.8);
diffuseColor.a = max(diffuseColor.a, foam * 0.85);`)
            .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.6, foam);');
        }
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform float uTime;')
          .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
{
  vec2 wp = vWPos.xz;
  float dx = cos(wp.x * 1.7 + uTime * 1.6) * 0.5 + cos(wp.x * 3.1 - wp.y * 1.3 + uTime * 2.3) * 0.3 + cos((wp.x + wp.y) * 5.3 + uTime * 3.1) * 0.2;
  float dz = cos(wp.y * 1.9 - uTime * 1.4) * 0.5 + cos(wp.y * 2.7 + wp.x * 1.1 + uTime * 2.0) * 0.3 + cos((wp.y - wp.x) * 4.9 - uTime * 2.7) * 0.2;
  float calm = ${hTex ? 'sea * smoothstep(12.0, 80.0, length(vWPos - cameraPosition))' : '0.0'}; // weit draußen nur noch sanfte Dünung, sonst flimmert es
  float lx = cos(wp.x * 0.23 + wp.y * 0.11 + uTime * 0.7), lz = cos(wp.y * 0.31 - wp.x * 0.07 + uTime * 0.9);
  normal = normalize(normal + (viewMatrix * vec4(dx, 0.0, dz, 0.0)).xyz * 0.16 * (1.0 - 0.85 * calm) + (viewMatrix * vec4(lx, 0.0, lz, 0.0)).xyz * 0.035 * calm);
}`);
      };
      mat.customProgramCacheKey = () => 'water';
      this.waterMaterial = mat;
      const m = new THREE.Mesh(g, mat);
      m.position.y = WATER_Y - 0.08;
      m.receiveShadow = true;
      this.water = m;
      this.group.add(m);
      return;
    }
    const g = new THREE.CircleGeometry(SEA_R, 64);
    g.rotateX(-Math.PI / 2);
    this.waterMaterial = new THREE.MeshLambertMaterial({ color: 0x5ab8ee, transparent: true, opacity: 0.72 });
    const m = new THREE.Mesh(g, this.waterMaterial);
    m.position.y = WATER_Y - 0.08;
    m.receiveShadow = true;
    this.water = m;
    this.group.add(m);
  }

  // -------------------------------------------------------------------------
  // Kollision
  // -------------------------------------------------------------------------
  // prop: Hindernis mit begehbarer Oberfläche. top: ab dieser Höhe kommt man darüber hinweg
  _addCollider(x, z, r, prop = null, top = prop ? this.props.peak(prop, x, z, r) : Infinity) {
    const c = { x, z, r, prop, top };
    const cx0 = Math.floor((x - r) / 4), cx1 = Math.floor((x + r) / 4);
    const cz0 = Math.floor((z - r) / 4), cz1 = Math.floor((z + r) / 4);
    for (let a = cx0; a <= cx1; a++) {
      for (let b = cz0; b <= cz1; b++) {
        const k = a * 10000 + b;
        let arr = this.colliderGrid.get(k);
        if (!arr) { arr = []; this.colliderGrid.set(k, arr); }
        arr.push(c);
      }
    }
  }

  // Schiebt einen Kreis aus Hindernissen heraus. Gibt [x,z] zurück, dazu ein niedriges Hindernis, das im Weg war.
  // y: Höhe eines springenden oder oben stehenden Tieres, perch: worauf es steht
  resolveCollision(x, z, r, out, y = -Infinity, perch = null) {
    out[2] = null;
    const k = Math.floor(x / 4) * 10000 + Math.floor(z / 4);
    const arr = this.colliderGrid.get(k);
    if (arr) {
      for (const c of arr) {
        const dx = x - c.x, dz = z - c.z;
        const min = c.r + r;
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min && d2 > 1e-6) {
          if (c.prop) {
            if (c.prop === perch) continue;
            const h = this.props.height(c.prop, x, z);
            if (y >= (h > -Infinity ? h : c.top) - FOOTING) continue;
          } else if (y >= c.top) continue;
          if (c.top < Infinity) out[2] = c;
          const d = Math.sqrt(d2);
          x = c.x + (dx / d) * min;
          z = c.z + (dz / d) * min;
        }
      }
    }
    out[0] = x; out[1] = z;
    return out;
  }

  _reserved(x, z) {
    return this._innerReserved(x, z) || this._farReserved(x, z);
  }

  _farReserved(x, z) {
    const r = Math.hypot(x, z);
    if (r < 85) return false;
    return Math.abs(r - ringRadius(Math.atan2(-z, x))) < 2.4 || this.onPath(x, z) || farReserved(x, z);
  }

  _innerReserved(x, z) {
    const r = Math.hypot(x, z);
    if (r < 7.5) return true;
    for (const c of this.caves) if ((x - c.x) ** 2 + (z - c.z) ** 2 < 49) return true;
    for (const a of this.arenas) if ((x - a.x) ** 2 + (z - a.z) ** 2 < 15 * 15) return true;
    // Grenzen (Dornenhecken) frei halten
    const th = Math.atan2(-z, x);
    if (Math.abs(r - forestRadius(th)) < 2.4) return true;
    if (r > FOREST_R - 5) {
      const a = normAngle(th - sectorWobble(r));
      for (const b of [Q, 3 * Q, -Q, -3 * Q]) if (Math.abs(angleDiff(a, b)) * r < 2.4) return true;
    }
    return this._innerPath(x, z);
  }

  // -------------------------------------------------------------------------
  // Deko verteilen
  // -------------------------------------------------------------------------
  _placeDecor(rnd) {
    const TABLE = {
      // Sonnenwiese (Start): offene Wiese mit vereinzelten Bäumen und kleinen Baumgruppen
      0: { treeP: (n) => (n < 0.6 ? 0.007 : 0.015 + 0.3 * (n - 0.6)), trees: [['oak', 3], ['oak2', 2], ['birch', 2.2], ['pine', 0.4]], smallP: 0.6,
        smalls: [['tallgrass', 3], ['grass', 3], ['flowerPink', 2], ['flowerYellow', 2.5], ['flowerBlue', 1.2], ['flowerWhite', 1.6], ['flowerPurple', 0.8], ['mushroomRed', 0.8], ['mushroomBrown', 0.7], ['berrybush', 0.9], ['bush', 0.9], ['fern', 0.6], ['rock', 0.5], ['mossrock', 0.3], ['log', 0.2], ['stump', 0.3]] },
      // Flüsterwald: Bäume in Hainen, dazwischen Lichtungen
      1: { treeP: (n) => (n < 0.44 ? 0.038 : 0.062 + 0.55 * (n - 0.44)), trees: [['oak', 3], ['oak2', 1.4], ['pine', 2.4], ['birch', 1.2]], smallP: 0.5,
        smalls: [['bush', 1.1], ['berrybush', 0.6], ['fern', 3.2], ['grass', 4], ['mushroomRed', 1.5], ['mushroomBrown', 1.6], ['flowerWhite', 0.6], ['flowerBlue', 0.5], ['rock', 0.5], ['mossrock', 0.9], ['log', 0.5], ['stump', 0.5]] },
      2: { treeP: (n) => 0.03 + 0.08 * n, trees: [['deadtree', 2], ['pine', 0.6], ['oak', 0.5]], smallP: 0.5,
        smalls: [['reed', 2.5], ['glowshroom', 1.3], ['mushroomBrown', 1.5], ['mushroomRed', 0.6], ['fern', 2], ['grass', 3], ['mossrock', 0.6], ['log', 0.5], ['stump', 0.6]] },
      3: { treeP: (n) => 0.015 + 0.03 * n, trees: [['cactus', 3]], smallP: 0.22,
        smalls: [['smallcactus', 2], ['drybush', 3], ['rock', 1.2], ['boulder', 0.4], ['bones', 0.3], ['mesa', 0.12]] },
      4: { treeP: (n) => 0.02 + 0.08 * n, trees: [['snowpine', 4]], smallP: 0.25,
        smalls: [['snowbush', 2], ['icerock', 1], ['rock', 1], ['boulder', 0.4], ['snowman', 0.03]] },
      // Kirschblütengarten: lockere Kirschbäume, dazwischen dichte Bambushaine
      [GARDEN]: { treeP: (n) => (n > 0.61 ? 0.3 : 0.045 + 0.05 * n), trees: [['cherry', 3], ['pine', 0.25]], grove: (n) => (n > 0.61 ? 'bamboo' : null), smallP: 0.5,
        smalls: [['petals', 3], ['grass', 3], ['tallgrass', 1.4], ['azalea', 1.5], ['flowerPink', 1.4], ['flowerWhite', 1.4], ['flowerPurple', 0.7], ['fern', 1], ['berrybush', 0.5], ['mossrock', 0.7], ['rock', 0.25], ['mushroomBrown', 0.4]] },
      // Dschungel: Urwaldriesen über einem dichten Unterholz
      [JUNGLE]: { treeP: () => 0.115, trees: [['jungletree', 0.9], ['palm', 1.5], ['banana', 2.6]], smallP: 0.7,
        smalls: [['bigleaf', 3.6], ['fern', 3.6], ['grass', 2], ['bush', 1.1], ['orchid', 1.7], ['tallgrass', 0.9], ['berrybush', 0.45], ['mossrock', 0.8], ['log', 0.35], ['ruinblock', 0.16], ['glowshroom', 0.4], ['mushroomRed', 0.4]] },
    };
    const lists = {};
    const TREES = new Set(['oak', 'oak2', 'pine', 'snowpine', 'birch', 'deadtree', 'cactus', 'cherry', 'bamboo', 'jungletree', 'palm']);
    let berries = 0;
    const add = (type, x, z, y, rot, s) => {
      if (GFX.grass > 0 && type === 'grass') return; // Grasbüschel ersetzt das Grasmeer
      // Neue Pfade und Hecken dürfen in den alten Gebieten Platz schaffen
      if (biomeAt(x, z) < GARDEN && this._farReserved(x, z)) return;
      if (this.smooth && y !== WATER_Y - 0.05) y = this.groundAt(x, z);
      // Auf dem Handy etwa jede zweite kleine Pflanze weglassen (spart Grafikleistung)
      if (this.low && !TREES.has(type) && !((DECOR_INFO[type] || {}).r > 0) && hash2(Math.floor(x * 7), Math.floor(z * 7), 991) < 0.45) return;
      // Nur jeder vierte Beerenstrauch trägt Früchte, die übrigen sind einfache Büsche
      if (type === 'berrybush' && berries++ % 4) type = 'bush';
      (lists[type] || (lists[type] = [])).push([x, y, z, rot, s]);
    };
    const STEP = 2;
    // Eine Stelle bepflanzen. far = fernes Gebiet
    const plant = (x, z, rnd, far) => {
        const h = this.heightAt(x, z);
        const b = biomeAt(x, z);
        const rr = rnd();
        if (h < WATER_Y) {
          if (b <= 2 || far) {
            if (rr < 0.06) add('lily', x, z, WATER_Y - 0.05, rnd() * 6.28, 0.8 + rnd() * 0.5);
            else if (rr < 0.1 && h > WATER_Y - 0.6) add('reed', x, z, h, rnd() * 6.28, 0.9 + rnd() * 0.3);
          }
          return;
        }
        if (far ? this._reserved(x, z) : this._innerReserved(x, z)) return;
        const t = TABLE[b];
        const n = this.noise2.fbm(x * 0.05, z * 0.05, 3);
        const rot = Math.floor(rnd() * 4) * (Math.PI / 2);
        if (rr < t.treeP(n) && !(t.grove && t.grove(n) && structureDist(x, z) < 7)) {
          const type = (t.grove && t.grove(n)) || weightedPick(t.trees, rnd());
          add(type, x, z, h, far ? rnd() * 6.28 : rot, 0.85 + rnd() * 0.4);
        } else if (rr < t.treeP(n) + t.smallP) {
          const type = weightedPick(t.smalls, rnd());
          add(type, x, z, h, far || type.startsWith('flower') || type === 'grass' ? rnd() * 6.28 : rot, 0.8 + rnd() * 0.45);
        }
    };
    for (let gz = -INNER_R; gz < INNER_R; gz += STEP) {
      for (let gx = -INNER_R; gx < INNER_R; gx += STEP) {
        const x = gx + rnd() * STEP, z = gz + rnd() * STEP;
        if (Math.hypot(x, z) <= INNER_R - 2.5) plant(x, z, rnd, false);
      }
    }
    // Ferne Gebiete mit eigener Zufallsfolge, damit die alten Gebiete genau so bleiben, wie sie waren
    const rf = mulberry32(this.seed + 31);
    for (let gz = -WORLD_R; gz < INNER_R; gz += STEP) {
      for (let gx = -INNER_R; gx < WORLD_R; gx += STEP) {
        const x = gx + rf() * STEP, z = gz + rf() * STEP;
        const b = biomeAt(x, z);
        if ((b === GARDEN || b === JUNGLE) && edgeDist(x, z) > 2.5) plant(x, z, rf, true);
      }
    }
    this._plantBeach(add, mulberry32(this.seed + 57));
    this._plantMountain(add, mulberry32(this.seed + 83));
    plantValley(this, add, mulberry32(this.seed + 116));
    // Trittsteine auf den Gartenpfaden und alte Steinlaternen
    for (const { stones, pts } of PATHS) {
      if (!stones) continue;
      for (let i = 0; i < pts.length; i += 2) {
        const x = pts[i][0] + (rf() - 0.5) * 0.5, z = pts[i][1] + (rf() - 0.5) * 0.5;
        if (this.decks.heightAt(x, z) < 0 && this.heightAt(x, z) > WATER_Y) add('pathstone', x, z, this.groundAt(x, z), rf() * 6.28, 0.85 + rf() * 0.4);
      }
    }
    lanterns.forEach((l, i) => add(i % 4 === 3 ? 'fallenlantern' : 'lantern', l.x, l.z, this.groundAt(l.x, l.z), l.rot, 1));
    // Ein paar Blumen und Pilze rund um die Startlichtung
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2, r = 3 + rnd() * 4.5;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (this.onPath(x, z)) continue;
      add(weightedPick([['flowerPink', 2], ['flowerYellow', 2], ['flowerWhite', 1], ['grass', 3], ['mushroomRed', 0.7]], rnd()), x, z, this.groundAt(x, z), rnd() * 6.28, 0.9 + rnd() * 0.3);
    }

    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    // Große Deko in Kacheln aufteilen, damit Unsichtbares nicht gezeichnet wird
    const CELL = 48;
    const chunked = {};
    for (const type of Object.keys(lists)) {
      for (const it of lists[type]) {
        const k = type + '|' + Math.floor(it[0] / CELL) + '|' + Math.floor(it[2] / CELL);
        (chunked[k] || (chunked[k] = [])).push(it);
      }
    }
    const geoCache = {}, surfaces = {};
    // realistische Grafik: eigene Modelle und Materialien je Typ (sonst die weichen Voxel-Formen)
    const realCache = {};
    const realFor = (type) => {
      if (!this.real) return null;
      if (!(type in realCache)) realCache[type] = makeRealDecor(type, 11 + type.length);
      return realCache[type];
    };
    this.decorMeshes = {};
    this.chunks = [];
    for (const key of Object.keys(chunked)) {
      const type = key.split('|')[0];
      const list = chunked[key];
      const rd = realFor(type);
      const geo = rd ? rd.geo : (geoCache[type] || (geoCache[type] = makeDecorGeometry(type, 11 + type.length)));
      const im = new THREE.InstancedMesh(geo, rd ? rd.mat : sharedMaterial, list.length);
      if (rd && rd.depthMat) im.customDepthMaterial = rd.depthMat;
      const info = DECOR_INFO[type] || { r: 0 };
      list.forEach(([x, y, z, rot, s], i) => {
        q.setFromAxisAngle(up, rot);
        v.set(x, y, z);
        sc.set(s, s, s);
        m4.compose(v, q, sc);
        im.setMatrixAt(i, m4);
        this.occ.add(im, i, m4);
        if (info.r > 0) {
          const prop = info.climb ? this.props.add(surfaces[type] || (surfaces[type] = surfaceOf(geo)), x, y, z, rot, s) : null;
          const top = info.over ? y + info.over * s : undefined;
          if (info.long) {
            const dx = Math.cos(rot) * info.long * s, dz = -Math.sin(rot) * info.long * s;
            for (const k of [1, -1, 0]) this._addCollider(x + dx * k, z + dz * k, info.r * s, prop);
          } else {
            this._addCollider(x, z, info.r * s, prop, top);
          }
        }
        if (type === 'berrybush' || type === 'emberbush') this.berryBushes.push({ x, z, y, rot, s, ember: type === 'emberbush', has: true, regrow: 0 });
      });
      im.castShadow = !!info.shadow || (this.real && (type === 'fern' || type === 'tallgrass' || type.startsWith('flower') || type === 'reed' || type === 'beachgrass' || type === 'bigleaf' || type === 'orchid'));
      im.computeBoundingSphere();
      this.group.add(im);
      (this.decorMeshes[type] || (this.decorMeshes[type] = [])).push(im);
      // Kleine Pflanzen und Steine nur in der Nähe zeichnen, alles andere bis zum Nebel
      const [, cx, cz] = key.split('|').map(Number);
      const small = !TREES.has(type) && type !== 'mesa' && type !== 'boulder' && type !== 'banana';
      this.chunks.push({ mesh: im, small, x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL, half: CELL * 0.71 });
    }
    // Beeren als eigene Instanzen (damit sie verschwinden können)
    for (const ember of [false, true]) {
      const bushes = this.berryBushes.filter((bb) => bb.ember === ember);
      if (!bushes.length) continue;
      const bg = this.real && !ember ? makeRealBerries(5) : makeDecorGeometry('berries', 5);
      const mat = ember ? new THREE.MeshStandardMaterial({ color: 0xff4b1b, emissive: 0xff1605, emissiveIntensity: 1.65 })
        : this.real ? realMaterials().foliage : sharedMaterial;
      const im = new THREE.InstancedMesh(bg, mat, bushes.length);
      bushes.forEach((bb, i) => {
        q.setFromAxisAngle(up, bb.rot);
        m4.compose(v.set(bb.x, bb.y, bb.z), q, sc.set(bb.s, bb.s, bb.s));
        im.setMatrixAt(i, m4);
        bb.idx = i;
      });
      if (ember) this.emberMesh = im;
      else this.berryMesh = im;
      this.group.add(im);
    }
  }

  // Muschelstrand: Palmen und Strandhafer in den Dünen, Muscheln am Spülsaum, Korallen und Tang im flachen Wasser
  _plantBeach(add, rnd) {
    const STEP = 2;
    for (let gz = 96; gz < EXT; gz += STEP) for (let gx = -160; gx < 160; gx += STEP) {
      const x = gx + rnd() * STEP, z = gz + rnd() * STEP, rr = rnd(), kind = rnd(), rot = rnd() * 6.28, s = rnd();
      if (biomeAt(x, z) !== BEACH) continue;
      const { rock, deep, shore } = borders(x, z), h = this.heightAt(x, z);
      if (rock < 2.5 || deep < 1) continue;
      const put = (table, size = 0.8 + s * 0.45) => add(weightedPick(table, kind), x, z, h, rot, size);
      if (h < WATER_Y) {
        if (shore > 0 || Math.hypot(x - this.arenas[BEACH].x, z - this.arenas[BEACH].z) < 15) continue;
        if (rr < 0.085) put([['seaweed', 3], ['coral', shore < -7 ? 2.4 : 0.3], ['starfish', 0.8], ['rock', 0.4], ['boulder', deep < 7 ? 0.35 : 0.05]]);
        continue;
      }
      if (this._reserved(x, z)) continue;
      const n = this.noise2.fbm(x * 0.05, z * 0.05, 3);
      if (shore < 6) {
        if (rr < 0.13) put([['shell', 4], ['conch', 1.6], ['starfish', 1.6], ['driftwood', 0.8], ['seaweed', 0.7], ['rock', 0.5], ['sandcastle', 0.12]]);
      } else if (rr < (n > 0.5 ? 0.075 : 0.022) * smoothstep(7, 12, shore)) add('palm', x, z, h, rot, 0.85 + s * 0.4);
      else if (rr < 0.3) put([['beachgrass', 5.5 * smoothstep(7, 13, shore) + 0.3], ['shell', 0.7], ['driftwood', 0.3], ['rock', 0.35], ['boulder', 0.12], ['bush', shore > 15 ? 0.6 : 0], ['flowerPink', shore > 12 ? 0.7 : 0], ['flowerYellow', shore > 12 ? 0.4 : 0]]);
    }
  }

  // Silberzinnen: Tannen und Blumenwiesen in den Tälern, Edelweiß und Fels am Pfad, oben verschneite Tannen
  _plantMountain(add, rnd) {
    const STEP = 2;
    for (let gz = -EXT; gz < EXT; gz += STEP) for (let gx = -EXT; gx < -96; gx += STEP) {
      const x = gx + rnd() * STEP, z = gz + rnd() * STEP, rr = rnd(), kind = rnd(), rot = rnd() * 6.28, s = rnd();
      if (biomeAt(x, z) !== MOUNTAIN || edgeDist(x, z) < 2.5 || !this.canStand(x, z)) continue;
      const h = this.heightAt(x, z), put = (table, size = 0.8 + s * 0.45) => add(weightedPick(table, kind), x, z, h, rot, size);
      if (h < WATER_Y) { if (rr < 0.05) put([['reed', 1], ['rock', 0.5]]); continue; }
      if (this._reserved(x, z)) continue;
      // nicht an oder auf Felskanten
      if ([[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].some(([a, b]) => Math.abs(this.heightAt(x + a, z + b) - h) > 1.3)) continue;
      const flank = Math.hypot(x + PEAK.u, z - PEAK.z) < 41 && h > 3; // am Berg selbst bleibt der Weg frei von Bäumen
      const n = this.noise2.fbm(x * 0.05, z * 0.05, 3);
      if (flank) {
        if (h >= PEAK_Y - 0.5) {
          const rim = Math.hypot(-x - PEAK.u, z - PEAK.z) > PEAK.r - 4;
          if (rr < (rim ? 0.3 : 0.08)) put([['icerock', 1], ['rock', 1], ['snowbush', 1.4], ['snowpine', rim && -x > PEAK.u ? 1.6 : 0], ['cairn', 0.3]]);
        } else if (h < 11 && rr < 0.12 && n > 0.45 && !this.onPath(x - 1.5, z) && !this.onPath(x + 1.5, z)
          && !this.onPath(x, z - 1.5) && !this.onPath(x, z + 1.5)) add('pine', x, z, h, rot, 0.55 + s * 0.3);
        else if (rr < 0.34) put(h > 14 ? [['icerock', 1], ['rock', 1.2], ['snowbush', 1], ['edelweiss', 1.4]] : [['edelweiss', 2.4], ['gentian', 2.2], ['alpenrose', 0.8], ['rock', 1.1], ['mossrock', 0.6], ['grass', 2], ['drybush', 0.4]]);
      } else if (rr < (n > 0.5 ? 0.085 : 0.016)) add('pine', x, z, h, rot, 0.85 + s * 0.45);
      else if (rr < 0.55) put([['grass', 3], ['tallgrass', 1.6], ['gentian', 1.8], ['edelweiss', 1.1], ['flowerYellow', 1.2], ['flowerWhite', 1], ['alpenrose', 0.9], ['rock', 0.5], ['mossrock', 0.4], ['boulder', 0.16], ['log', 0.14], ['stump', 0.14], ['fern', n > 0.5 ? 1 : 0.2], ['berrybush', 0.3]]);
    }
    // Steinmännchen am Berghang und eine Fahne am Rand des Plateaus, die schon vom Tal aus zu sehen ist
    for (const [x, z] of this.cairns = [100, 300, 490, 680].map((i) => this._trailSide(i, -2.1))) add('cairn', x, z, this.groundAt(x, z), x, 1.15);
    const [fx, fz] = this.flag = [-(PEAK.u - PEAK.r + 2.4), PEAK.z + 3];
    add('summitflag', fx, fz, this.groundAt(fx, fz), 0.4, 1);
  }

  setBerries(bush, has) {
    bush.has = has;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bush.rot);
    const s = has ? bush.s : 0.0001;
    m4.compose(new THREE.Vector3(bush.x, bush.y, bush.z), q, new THREE.Vector3(s, s, s));
    const mesh = bush.ember ? this.emberMesh : this.berryMesh;
    mesh.setMatrixAt(bush.idx, m4);
    mesh.instanceMatrix.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // Höhlen, Arenen, Dornenhecken, Glückspilze, Wolken
  // -------------------------------------------------------------------------
  _buildCaves() {
    const rockCols = { 0: [0x9a9a9a, 0x7ac04a], 1: [0x8a8a96, 0x5aa040], 2: [0x6e7066, 0x4a7a3a], 3: [0xc8864e, 0xe0b070], 4: [0x9aa4b8, 0xf4f8ff], [GARDEN]: [0x8c8a84, 0x6fae4c], [JUNGLE]: [0x6c6e5e, 0x3f8a3a], [BEACH]: [0xb09c84, 0x9aae5a], [MOUNTAIN]: [0x8d929c, 0x7fae5a], [VALLEY]: [0x453e55, 0x317674] };
    this.nestGeo = this.smooth ? makeRealNest() : makeNestGeometry();
    this.nestMaterial = this.real ? realMaterials().foliage : baseMaterial({ side: THREE.DoubleSide });
    this.caveMaterial = this.real ? realMaterials().cave : baseMaterial();
    this.caveMaterial.emissive.setHex(0x263552);
    const lamps = caveLights(this.smooth);
    this.glowMaterial = caveGlow();
    this.lampMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    // Nur eine echte Lichtquelle im Umkreis der Kamera, auch auf kleinen Geräten.
    this.caveLight = new THREE.PointLight(0xffb35b, 0, 6);
    this.group.add(this.caveLight);
    for (const c of this.caves) {
      const [rc, mc] = rockCols[c.biome];
      const cave = this.smooth && makeRealCave(rc, mc, c.id + 3, this.real && c.biome !== 3 && c.biome !== 4 && c.biome !== VALLEY);
      const m = new THREE.Mesh(cave ? cave.rock : makeCaveGeometry(rc, mc, c.id + 3), this.caveMaterial);
      if (cave?.leaves) m.add(new THREE.Mesh(cave.leaves, realMaterials().foliage));
      // Platz für das Nest unter dem Felsbogen. Pilze behalten ihre runde Form.
      m.scale.set(1.38, 1.3, 1);
      const lights = new THREE.Mesh(lamps, this.lampMaterial);
      lights.scale.set(1 / m.scale.x, 1 / m.scale.y, 1);
      m.add(lights);
      for (const side of [-1, 1]) {
        const glow = new THREE.Sprite(this.glowMaterial);
        glow.position.set(side * 2.14, 0.64, 1.99);
        glow.scale.setScalar(1.62);
        lights.add(glow);
        const across = side * (this.smooth ? 2.57 : 2.16);
        this._addCollider(c.x + c.fwdX * 0.72 + c.fwdZ * across, c.z + c.fwdZ * 0.72 - c.fwdX * across, 1.03);
      }
      // Am Eingang darf kein Gras durch das Nest oder schlafende Junge wachsen.
      for (let x = Math.floor(c.denX) - 6; x <= c.denX + 6; x++) {
        for (let z = Math.floor(c.denZ) - 6; z <= c.denZ + 6; z++) {
          if (Math.hypot(x + 0.5 - c.denX, z + 0.5 - c.denZ) < 3.3 || Math.hypot(x + 0.5 - c.x, z + 0.5 - c.z) < 2) this.dens[(z + EXT) * N + x + WEST_EXT] = 0;
        }
      }
      m.position.set(c.x, c.h, c.z);
      m.rotation.y = c.rot;
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
      c.mesh = m;
      m.updateMatrixWorld();
      this.occ.add(m, -1, m.matrixWorld);
      // Die Rückwand sperrt den Fels, die Nische davor bleibt begehbar.
      for (const x of [-2.26, 0, 2.26]) {
        this._addCollider(c.x - c.fwdX * 1.19 + c.fwdZ * x, c.z - c.fwdZ * 1.19 - c.fwdX * x, 1.52);
      }
    }
  }

  lightCaves(day, cam, rest = 0) {
    this.caveMaterial.emissiveIntensity = (1 - day) * (this.real ? 0.36 : 0.12);
    this.glowMaterial.visible = day < 0.98;
    this.glowMaterial.opacity = 0.58 * (1 - day);
    this.lampMaterial.color.setScalar(1 + 1.8 * (1 - day));
    let nearest, distance = 28;
    for (const c of this.caves) {
      const d = Math.hypot(cam.x - c.denX, cam.z - c.denZ);
      if (d < distance) { nearest = c; distance = d; }
    }
    const light = this.caveLight;
    if (nearest) {
      const c = nearest;
      const offset = 2.5 + rest * 0.92;
      light.position.set(c.x + c.fwdX * offset, c.h + 1.7 + rest * 0.68, c.z + c.fwdZ * offset);
    }
    // Sanftes Licht von vorn, damit man im Nest auch nachts die Gesichter erkennt.
    light.color.setHex(0xffb35b).lerp(NEST_LIGHT, rest);
    const strength = 1.3 + (this.real ? 10 : 6) * (1 - day);
    light.intensity = strength * (1 + 0.92 * rest) * (1 - smoothstep(13, 28, distance));
  }

  makeNest(cave, radius) {
    const m = new THREE.Mesh(this.nestGeo, this.nestMaterial);
    m.receiveShadow = true;
    m.position.set(cave.denX, this.groundAt(cave.denX, cave.denZ), cave.denZ);
    m.rotation.y = cave.rot;
    m.scale.set(radius, 1, radius);
    this.group.add(m);
    return m;
  }

  showNest(cave, radius) {
    if (this.nestMesh) this.group.remove(this.nestMesh);
    this.nestMesh = cave ? this.makeNest(cave, radius) : null;
  }

  _buildArenas() {
    // Steinkreis, im Garten aus alten Laternen, im Dschungel aus überwucherten Pfeilern, am Strand mit Muscheln besetzt, auf dem Gipfel aus Felsnadeln
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const [type, arenas] of [['standingstone', this.arenas.slice(0, GARDEN)], ['lantern', [this.arenas[GARDEN]]], ['ruinpillar', [this.arenas[JUNGLE]]], ['shellstone', [this.arenas[BEACH]]], ['peakstone', [this.arenas[MOUNTAIN]]]]) {
      const rs = this.real ? makeRealDecor(type, 4) : null;
      const im = new THREE.InstancedMesh(rs ? rs.geo : makeDecorGeometry(type, 4), rs ? rs.mat : sharedMaterial, arenas.length * 8);
      let n = 0;
      for (const a of arenas) {
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2 + 0.2;
          const x = a.x + Math.cos(ang) * STONE_RING_RADIUS, z = a.z + Math.sin(ang) * STONE_RING_RADIUS;
          q.setFromAxisAngle(up, -ang + Math.PI / 2);
          m4.compose(new THREE.Vector3(x, this.groundAt(x, z) - 0.1, z), q, new THREE.Vector3(1.1, 1.1, 1.1));
          this.occ.add(im, n, m4);
          im.setMatrixAt(n++, m4);
          this._addCollider(x, z, 0.45);
        }
      }
      im.castShadow = true;
      this.group.add(im);
    }
  }

  // Brücken, verlassene Bauwerke und Wasserfälle der fernen Gebiete
  _buildFarlands() {
    const decks = new Decks();
    const mat = this.real ? realMaterials().rock : sharedMaterial;
    const place = (geo, x, y, z, rot) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = rot;
      m.castShadow = m.receiveShadow = true;
      m.updateMatrixWorld();
      this.group.add(m);
      this.occ.add(m, -1, m.matrixWorld);
      return m;
    };
    bridges.forEach((b, i) => {
      const end = (s) => this._terrainAt(b.x + b.dx * b.half * s, b.z + b.dz * b.half * s);
      const y0 = end(-1), y1 = end(1), lift = Math.max(b.rise, WATER_Y + 0.75 - (y0 + y1) / 2);
      const deck = (t) => (y0 * (1 - t) + y1 * (1 + t)) / 2 + lift * (1 - t * t) + 0.12;
      place(bridgeGeometry(b, deck, 60 + i), b.x, 0, b.z, Math.atan2(b.dx, b.dz));
      decks.add(b.x, b.z, b.dx, b.dz, b.half, b.w, deck);
      // Geländer: seitlich kommt man nicht hinunter
      for (let u = -b.half; u <= b.half; u += 0.5) for (const s of [-1, 1]) {
        this._addCollider(b.x + b.dx * u + b.dz * s * (b.w + 0.1), b.z + b.dz * u - b.dx * s * (b.w + 0.1), 0.16);
      }
    });
    for (const s of structures) {
      const { geo, solid, decks: floors, hull } = buildStructure(s.type);
      place(geo, s.x, s.h, s.z, s.rot);
      const c = Math.cos(s.rot), d = Math.sin(s.rot);
      const at = (x, z) => [s.x + x * c + z * d, s.z - x * d + z * c];
      // Trümmer, Kisten und das Boot sind niedrig genug zum Hinaufspringen
      const boat = hull && this.props.add(surfaceOf(geo, ...hull), s.x, s.h, s.z, s.rot);
      for (const [x, z, r, low] of solid) {
        const [px, pz] = at(x, z);
        this._addCollider(px, pz, r, low === true ? boat : low ? this.props.add(discOf(r + 0.05, low), px, s.h, pz) : null);
      }
      for (const [x, z, hw, hd, h] of floors) decks.add(...at(x, z), c, -d, hw, hd, () => s.h + h);
      // kein Gras durch die Fußböden
      for (let j = Math.floor(s.z - s.clear); j < s.z + s.clear; j++) for (let i = Math.floor(s.x - s.clear); i < s.x + s.clear; i++) {
        if (decks.heightAt(i + 0.5, j + 0.5) > 0) this.dens[(j + EXT) * N + i + WEST_EXT] = 0;
      }
    }
    this.decks = decks;
    const ropes = this._ropeRuns();
    if (ropes.length) place(buildRopes(ropes), 0, 0, 0, 0);
    for (const w of waterfalls) this.group.add(makeWaterfall(w, WATER_Y - 0.06));
  }

  // Senkrecht zur Laufrichtung, positive Abstände zeigen ins Tal.
  _trailSide(i, offset) {
    const [x, z] = TRAIL[i], [ax, az] = TRAIL[i - 1], [bx, bz] = TRAIL[i + 1];
    const scale = offset / Math.hypot(bx - ax, bz - az);
    return [x + (bz - az) * scale, z - (bx - ax) * scale];
  }

  _ropeRuns() {
    const runs = [];
    let run = [];
    const end = () => { if (run.length > 2) runs.push(run); run = []; };
    for (let i = 1; i < TRAIL.length - 1; i++) {
      const h = this._stepAt(...TRAIL[i]);
      if (this._stepAt(...this._trailSide(i, 4.5)) > h - 2) { end(); continue; }
      let offset = 2.2;
      while (offset > 1.4 && this._terrainAt(...this._trailSide(i, offset)) < h - 0.45) offset -= 0.2;
      const [x, z] = this._trailSide(i, offset);
      const last = run.at(-1);
      if (last && Math.hypot(last[0] - x, last[2] - z) < 1.9) continue;
      run.push([x, this._terrainAt(x, z), z]);
    }
    end();
    return runs;
  }

  _buildGates() {
    const rb = this.real ? makeRealDecor('bramble', 21) : null;
    const geo = rb ? rb.geo : makeDecorGeometry('bramble', 21);
    const groups = new Map();
    const addPiece = (key, guards, x, z) => {
      let g = groups.get(key);
      if (!g) { g = { guards, pts: [] }; groups.set(key, g); }
      g.pts.push([x, z]);
    };
    // Ring um die Wiese in der Mitte
    const stepA = 1.7 / FOREST_R;
    for (let th = -Math.PI; th < Math.PI; th += stepA) {
      const r = forestRadius(th) + 0.4;
      const x = Math.cos(th) * r, z = -Math.sin(th) * r;
      const ob = biomeAt(Math.cos(th) * (r + 3), -Math.sin(th) * (r + 3));
      if (ob === 0) continue;
      addPiece('arc' + ob, [ob], x, z);
    }
    // Strahlen zwischen den äußeren Biomen
    const pairs = [[Q, 1, 4], [3 * Q, 4, 3], [-3 * Q, 3, 2], [-Q, 2, 1]];
    for (const [a0, A, B] of pairs) {
      for (let r = forestRadius(a0) + 1; r < INNER_R; r += 1.7) {
        const th = a0 + sectorWobble(r);
        addPiece('rad' + A + B, [A, B], Math.cos(th) * r, -Math.sin(th) * r);
      }
    }
    // Bogen zu den fernen Gebieten (in Stücken, damit nur Sichtbares gezeichnet wird) und Hecke dazwischen
    let n = 0;
    for (let th = -Math.PI; th < Math.PI; th += 1.7 / INNER_R) {
      const r = ringRadius(th) + 0.3;
      const x = Math.cos(th) * r, z = -Math.sin(th) * r;
      const out = biomeAt(x, z), inn = biomeAt(Math.cos(th) * (r - 3), -Math.sin(th) * (r - 3));
      if (out >= GARDEN) addPiece('ring' + inn + out + Math.floor(n++ / 24), [inn, out], x, z);
    }
    for (let r = INNER_R + 2; r < WORLD_R; r += 1.7) {
      const th = Q + sectorWobble(r);
      addPiece('rad56', [GARDEN, JUNGLE], Math.cos(th) * r, -Math.sin(th) * r);
    }
    for (let r = INNER_R + 2; r < WORLD_R; r += 1.7) {
      const th = EAST + sectorWobble(r), x = Math.cos(th) * r, z = -Math.sin(th) * r;
      if (edgeDist(x, z) > 0.5) addPiece('rad67', [JUNGLE, BEACH], x, z);
    }
    for (let r = INNER_R + 2; r < WORLD_R; r += 1.7) {
      const th = WEST + sectorWobble(r), x = Math.cos(th) * r, z = -Math.sin(th) * r;
      if (edgeDist(x, z) > 0.5) addPiece('rad78', [BEACH, MOUNTAIN], x, z);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let z = -4.5; z <= 4.5; z += 1.5) addPiece('westpass', [VALLEY], PASS_X, z);
    const rnd = mulberry32(this.seed + 5);
    for (const [key, g] of groups) {
      const im = new THREE.InstancedMesh(geo, rb ? rb.mat : sharedMaterial, g.pts.length);
      if (rb && rb.depthMat) im.customDepthMaterial = rb.depthMat;
      g.pts.forEach(([x, z], i) => {
        q.setFromAxisAngle(up, Math.floor(rnd() * 4) * Math.PI / 2);
        const s = 0.85 + rnd() * 0.35;
        m4.compose(new THREE.Vector3(x, this.groundAt(x, z) - 0.2, z), q, new THREE.Vector3(s, s * (0.9 + rnd() * 0.3), s));
        im.setMatrixAt(i, m4);
        this.occ.add(im, i, m4, 0.8);
      });
      im.castShadow = true;
      im.computeBoundingSphere();
      this.group.add(im);
      this.gates.push({ key, guards: g.guards, mesh: im, pts: g.pts, fade: 1 });
    }
  }

  // Dornenhecken ein-/ausblenden
  updateGates(isOpen, dt, onDissolve) {
    for (const g of this.gates) {
      const locked = g.guards.some((b) => !isOpen(b));
      if (locked) {
        g.mesh.visible = true;
        g.fade = 1;
        g.mesh.scale.y = 1;
      } else if (g.mesh.visible) {
        if (g.fade === 1 && onDissolve) onDissolve(g);
        g.fade -= dt * 0.8;
        g.mesh.scale.y = Math.max(0.01, g.fade);
        if (g.fade <= 0) g.mesh.visible = false;
      }
    }
  }

  _buildShrooms(rnd) {
    const geo = this.real ? makeRealLuckyShroom() : makeLuckyShroomGeometry();
    this.shroomMaterial = patchMaterial(baseMaterial({ emissive: 0x6a5000, emissiveIntensity: 0.6 }), { gloss: GFX.smooth });
    let id = 0;
    for (let b = 0; b < BIOMES.length; b++) {
      let placed = 0, tries = 0;
      while (placed < 3 && tries < 2000) {
        tries++;
        const p = this.randomPointInBiome(b, rnd);
        if (!p) continue;
        if (Math.hypot(p.x, p.z) < 20) continue;
        if (this._reserved(p.x, p.z)) continue;
        if (this.shrooms.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 25)) continue;
        const m = new THREE.Mesh(geo, this.shroomMaterial);
        m.position.set(p.x, this.groundAt(p.x, p.z), p.z);
        m.castShadow = true;
        m.scale.setScalar(1.2);
        this.group.add(m);
        this.shrooms.push({ id: id++, biome: b, x: p.x, z: p.z, mesh: m, taken: false });
        placed++;
      }
    }
  }

  _buildClouds(rnd) {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.35, transparent: true, opacity: 0.92 });
    this.cloudMaterial = mat;
    for (let i = 0; i < 38; i++) {
      const m = new THREE.Mesh(makeCloudGeometry(i * 31 + 7), mat);
      m.position.set((rnd() - 0.5) * 440 + 25, 48 + rnd() * 14, (rnd() - 0.5) * 440 - 25);
      m.scale.setScalar(0.6 + rnd() * 0.6);
      this.group.add(m);
      this.clouds.push(m);
    }
  }

  update(dt, time, cam) {
    if (cam) {
      const k = this.viewK || 1;
      const RS = (this.low ? 42 : 58) * k, RB = (this.low ? 100 : 128) * k;
      for (const c of this.chunks) c.mesh.visible = Math.hypot(c.x - cam.x, c.z - cam.z) - c.half < (c.small ? RS : RB);
    }
    for (const c of this.clouds) {
      c.position.x += dt * 1.6;
      if (c.position.x > 250) c.position.x = -200;
    }
    this.shore.update(dt, time, cam);
    if (cam) this.updatePlume(time, cam);
    for (const s of this.shrooms) {
      if (s.taken) continue;
      s.mesh.rotation.y += dt * 1.2;
      s.mesh.position.y = this.groundAt(s.x, s.z) + 0.15 + Math.sin(time * 2 + s.id) * 0.12;
    }
  }

  randomPointInBiome(b, rnd, opts = {}) {
    for (let i = 0; i < 60; i++) {
      let x, z;
      if (b === 0) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (FOREST_R - 3);
        x = Math.cos(a) * r; z = Math.sin(a) * r;
      } else if (b === VALLEY) {
        x = -306 + rnd() * 81;
        z = (rnd() - 0.5) * 112;
        if (Math.hypot(x - CRATER.x, z - CRATER.z) < 17 || this.valley[fieldIndex(x, z) + 2]) continue;
      } else if (b >= GARDEN) {
        const a = b === GARDEN ? 2 * Q : b === JUNGLE ? 0 : b === BEACH ? -2 * Q : 4 * Q;
        const th = a + (rnd() - 0.5) * 2 * Q, r = INNER_R + 4 + rnd() * (WORLD_R - INNER_R - 9);
        x = Math.cos(th) * r; z = -Math.sin(th) * r;
      } else {
        const c = SECTOR_CENTER[b];
        const a = c + (rnd() - 0.5) * (Math.PI / 2) * 0.9;
        const r = FOREST_R + 8 + rnd() * (INNER_R - FOREST_R - 14);
        x = Math.cos(a) * r; z = -Math.sin(a) * r;
      }
      if (biomeAt(x, z) !== b) continue;
      // Auch an den Felswänden muss der Startpunkt innerhalb der begehbaren Fläche liegen.
      if (edgeDist(x, z) < (b === BEACH ? 4 : 2.5) || !this.canStand(x, z)) continue;
      const h = this.heightAt(x, z);
      if (opts.fish ? !this.isSwimmable(x, z) : !opts.water && h < WATER_Y) continue;
      if (opts.awayX !== undefined && Math.hypot(x - opts.awayX, z - opts.awayZ) < (opts.awayR || 30)) continue;
      const tmp = [0, 0];
      this.resolveCollision(x, z, 0.6, tmp);
      if (Math.hypot(tmp[0] - x, tmp[1] - z) > 0.01) continue;
      return { x, z };
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Minikarte (einmal vorrendern)
  // -------------------------------------------------------------------------
  _buildMinimap() {
    const S = N;
    const cv = document.createElement('canvas');
    cv.width = S; cv.height = ROWS;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(S, ROWS);
    for (let py = 0; py < ROWS; py++) {
      for (let px = 0; px < S; px++) {
        const x = px - WEST_EXT + 0.5, z = py - EXT + 0.5;
        const o = (py * S + px) * 4;
        const { rock: e, deep } = borders(x, z);
        if (deep < 2) {
          // Offenes Meer, nach außen immer dunkler bis zum Kartenrand
          const k = smoothstep(2, -26, deep);
          img.data.set(e < 3 && e > -4 ? [138, 122, 106, 255] : [46 - 20 * k, 124 - 66 * k, 176 - 86 * k, 255 * (1 - smoothstep(-14, -34, deep))], o);
          continue;
        }
        if (e < -2) { img.data[o + 3] = 0; continue; }
        const i = Math.floor(x + WEST_EXT), j = Math.floor(z + EXT);
        let hex = this.colors[j * N + i];
        const h = this.heights[j * N + i];
        if (h < WATER_Y) hex = 0x5ab8ee;
        if (e < 3) hex = 0x8a7a6a;
        // Am Berg zeigen Schatten an den Felswänden den Verlauf des Spiralpfads
        const k = j * N + i, H = this.heights;
        if (onBridge(x, z, PEAK_Y)) hex = 0xebbf8d;
        const drop = this.dom[k] >= MOUNTAIN ? h - Math.min(H[k + 1], H[k - 1], H[k + N], H[k - N]) : 0;
        const shade = 0.85 + Math.min(0.3, h * 0.03) - clamp(drop * 0.16, 0, 0.42);
        img.data[o] = Math.min(255, ((hex >> 16) & 255) * shade);
        img.data[o + 1] = Math.min(255, ((hex >> 8) & 255) * shade);
        img.data[o + 2] = Math.min(255, (hex & 255) * shade);
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    this.minimap = cv;
    this.mapWest = WEST_EXT;
    this.mapNorth = EXT;
  }
}
