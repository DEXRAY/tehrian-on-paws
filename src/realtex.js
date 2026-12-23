// Prozedurale Texturen für die realistische Grafik: Böden, Rinde, Blätter, Blüten.
// Alles wird beim Laden im Code gemalt (keine Bilddateien) und ist nahtlos kachelbar.
import * as THREE from '../vendor/three.module.js';

// --- kachelbares Wertrauschen ---
function hash(x, y, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function pnoise(x, y, p, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % p) + p) % p, y0 = ((yi % p) + p) % p, x1 = (x0 + 1) % p, y1 = (y0 + 1) % p;
  const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
// fbm über die Kachel (u,v in 0..1), Grundfrequenz f, Oktaven o
function fbm(u, v, f, o, s) {
  let sum = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < o; i++) {
    sum += pnoise(u * f, v * f, f, s + i * 17) * amp;
    tot += amp; amp *= 0.5; f *= 2;
  }
  return sum / tot;
}
function ridged(u, v, f, o, s) {
  let sum = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < o; i++) {
    const n = 1 - Math.abs(pnoise(u * f, v * f, f, s + i * 31) * 2 - 1);
    sum += n * n * amp;
    tot += amp; amp *= 0.5; f *= 2;
  }
  return sum / tot;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex3 = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

// Eine Schicht: Farbe (RGBA) und Höhe (für die Normalen), Größe S×S
class Layer {
  constructor(S) {
    this.S = S;
    this.col = new Uint8ClampedArray(S * S * 4);
    this.h = new Float32Array(S * S);
  }
  // Farbe und Höhe für jedes Pixel aus einer Funktion
  fill(fn) {
    const S = this.S, out = [0, 0, 0, 0];
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        fn(x / S, y / S, out);
        this.col[i * 4] = out[0]; this.col[i * 4 + 1] = out[1]; this.col[i * 4 + 2] = out[2]; this.col[i * 4 + 3] = 255;
        this.h[i] = out[3];
      }
    }
  }
  // Kleine Formen (Kiesel, Blätter) nahtlos aufmalen: fn(dx, dy) -> [r,g,b,height,alpha] oder null
  stamp(cx, cy, rx, ry, rot, fn) {
    const S = this.S, R = Math.ceil(Math.max(rx, ry) + 1);
    const c = Math.cos(rot), s = Math.sin(rot);
    for (let oy = -R; oy <= R; oy++) {
      for (let ox = -R; ox <= R; ox++) {
        const lx = (ox * c + oy * s) / rx, ly = (-ox * s + oy * c) / ry;
        const d = lx * lx + ly * ly;
        if (d > 1) continue;
        const r = fn(lx, ly, d);
        if (!r) continue;
        const x = ((Math.round(cx) + ox) % S + S) % S, y = ((Math.round(cy) + oy) % S + S) % S;
        const i = y * S + x, a = r[4] ?? 1;
        this.col[i * 4] += (r[0] - this.col[i * 4]) * a;
        this.col[i * 4 + 1] += (r[1] - this.col[i * 4 + 1]) * a;
        this.col[i * 4 + 2] += (r[2] - this.col[i * 4 + 2]) * a;
        this.h[i] = Math.max(this.h[i], r[3]);
      }
    }
  }
  // Normalen aus der Höhe (Sobel), Stärke k
  normals(k) {
    const S = this.S, out = new Uint8Array(S * S * 4), H = this.h;
    const at = (x, y) => H[((y + S) % S) * S + ((x + S) % S)];
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
        const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
        let nx = -dx * k, ny = -dy * k, nz = 1;
        const l = Math.hypot(nx, ny, nz);
        nx /= l; ny /= l; nz /= l;
        const i = (y * S + x) * 4;
        out[i] = (nx * 0.5 + 0.5) * 255; out[i + 1] = (ny * 0.5 + 0.5) * 255; out[i + 2] = (nz * 0.5 + 0.5) * 255; out[i + 3] = 255;
      }
    }
    return out;
  }
}

function pebbles(L, n, seed, cols, size) {
  const r = rng(seed), S = L.S;
  for (let i = 0; i < n; i++) {
    const c = hex3(cols[Math.floor(r() * cols.length)]);
    const k = 0.75 + r() * 0.5;
    const rx = size * (0.5 + r()), ry = rx * (0.55 + r() * 0.4);
    L.stamp(r() * S, r() * S, rx, ry, r() * 6.28, (lx, ly, d) => {
      const sh = 1 - d;
      const lit = 0.75 + 0.45 * clamp01(-lx * 0.5 - ly * 0.6 + 0.5);
      return [c[0] * k * lit, c[1] * k * lit, c[2] * k * lit, 0.35 + sh * 0.65, clamp01((1 - d) * 4)];
    });
  }
}

function leaves(L, n, seed, cols, size) {
  const r = rng(seed), S = L.S;
  for (let i = 0; i < n; i++) {
    const c = hex3(cols[Math.floor(r() * cols.length)]);
    const k = 0.7 + r() * 0.5;
    const rx = size * (0.7 + r() * 0.6), ry = rx * 0.45;
    L.stamp(r() * S, r() * S, rx, ry, r() * 6.28, (lx, ly, d) => {
      const vein = Math.abs(ly) < 0.08 ? 0.82 : 1;
      return [c[0] * k * vein, c[1] * k * vein, c[2] * k * vein, 0.5 + (1 - d) * 0.3 + r() * 0.02, 0.95];
    });
  }
}

// --- Bodenschichten ---
// 0 Wiese, 1 Waldboden, 2 Sumpf, 3 Wüstensand, 4 Schnee, 5 Pfad, 6 Ufer, 7 Fels
export const GROUND_ROUGH = [0.92, 0.95, 0.55, 0.88, 0.62, 0.93, 0.6, 0.78];
const S = 512;

function groundLayers() {
  const out = [];
  // 0 Wiese: Grasnarbe mit etwas Erde
  {
    const L = new Layer(S);
    const g1 = hex3(0x4d6b26), g2 = hex3(0x6e8a34), soil = hex3(0x5c4a32), dry = hex3(0x8f8a4a);
    L.fill((u, v, o) => {
      const n = fbm(u, v, 6, 5, 1), m = fbm(u, v, 24, 3, 2), f = pnoise(u * 160, v * 160, 160, 3);
      let c = mixc(g1, g2, clamp01(n * 1.4 - 0.2));
      c = mixc(c, dry, clamp01(m - 0.55) * 1.2);
      c = mixc(c, soil, clamp01((0.42 - n) * 3));
      const k = 0.8 + f * 0.35;
      o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k; o[3] = n * 0.5 + f * 0.25;
    });
    pebbles(L, 60, 11, [0x8a8478, 0x6e6a60], 2.2);
    out.push(L);
  }
  // 1 Waldboden: Erde, Laub, Moos
  {
    const L = new Layer(S);
    const soil = hex3(0x3e2f21), moss = hex3(0x435c24), dark = hex3(0x2a2017);
    L.fill((u, v, o) => {
      const n = fbm(u, v, 5, 5, 21), m = fbm(u, v, 9, 4, 22), f = pnoise(u * 128, v * 128, 128, 23);
      let c = mixc(dark, soil, n);
      c = mixc(c, moss, clamp01((m - 0.55) * 4));
      const k = 0.85 + f * 0.3;
      o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k; o[3] = n * 0.3;
    });
    leaves(L, 1400, 24, [0x6b4a22, 0x8a5a2a, 0x5a3e1e, 0x7a6230, 0x9a6a2a, 0x4e3a1c], 4.5);
    pebbles(L, 25, 25, [0x6a6660], 2);
    out.push(L);
  }
  // 2 Sumpf: nasser Schlamm mit Moos
  {
    const L = new Layer(S);
    const mud = hex3(0x3a3222), wet = hex3(0x2a2519), moss = hex3(0x52602a);
    L.fill((u, v, o) => {
      const n = fbm(u, v, 5, 5, 31), m = fbm(u, v, 8, 4, 32);
      let c = mixc(wet, mud, n);
      c = mixc(c, moss, clamp01((m - 0.5) * 3));
      o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = m * 0.4 + n * 0.2;
    });
    out.push(L);
  }
  // 3 Wüstensand mit Rippeln
  {
    const L = new Layer(S);
    const s1 = hex3(0xd2ad74), s2 = hex3(0xe6c792), sh = hex3(0xb58e58);
    L.fill((u, v, o) => {
      const w = fbm(u, v, 3, 3, 41);
      const rip = Math.sin((u * 2 + v * 0.6 + w * 0.8) * Math.PI * 2 * 9) * 0.5 + 0.5;
      const g = pnoise(u * 256, v * 256, 256, 42);
      let c = mixc(s1, s2, fbm(u, v, 4, 4, 43));
      c = mixc(c, sh, (1 - rip) * 0.25);
      const k = 0.92 + g * 0.16;
      o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k; o[3] = rip * 0.35 + g * 0.08;
    });
    pebbles(L, 30, 44, [0xa67c4e, 0x8e6a44], 1.6);
    out.push(L);
  }
  // 4 Schnee
  {
    const L = new Layer(S);
    const w = hex3(0xf1f4f9), b = hex3(0xc9d5e6);
    L.fill((u, v, o) => {
      const n = fbm(u, v, 4, 5, 51), g = pnoise(u * 300, v * 300, 300, 52);
      const c = mixc(b, w, clamp01(n * 1.3 - 0.1));
      const sp = g > 0.985 ? 1.08 : 1;
      o[0] = c[0] * sp; o[1] = c[1] * sp; o[2] = c[2] * sp; o[3] = n * 0.6;
    });
    out.push(L);
  }
  // 5 Pfad: festgetretene Erde mit Kieseln
  {
    const L = new Layer(S);
    const d1 = hex3(0x6e5236), d2 = hex3(0x8c6c48), dk = hex3(0x4e3a26);
    L.fill((u, v, o) => {
      const n = fbm(u, v, 6, 5, 61), f = pnoise(u * 200, v * 200, 200, 62);
      let c = mixc(d1, d2, n);
      c = mixc(c, dk, clamp01((0.35 - fbm(u, v, 14, 3, 63)) * 3));
      const k = 0.86 + f * 0.28;
      o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k; o[3] = n * 0.35 + f * 0.1;
    });
    pebbles(L, 260, 64, [0x8a857c, 0x9c9488, 0x6e665c, 0xa8957a], 2.4);
    out.push(L);
  }
  // 6 Ufer: nasser Sand und Kies
  {
    const L = new Layer(S);
    const s1 = hex3(0x7a6646), s2 = hex3(0x968058);
    L.fill((u, v, o) => {
      const n = fbm(u, v, 6, 5, 71), f = pnoise(u * 220, v * 220, 220, 72);
      const c = mixc(s1, s2, n);
      const k = 0.88 + f * 0.24;
      o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k; o[3] = n * 0.3;
    });
    pebbles(L, 180, 73, [0x7c776e, 0x5e5a52, 0x8e8676], 2.6);
    out.push(L);
  }
  // 7 Fels: Risse und Flechten
  {
    const L = new Layer(S);
    const r1 = hex3(0x6c6a64), r2 = hex3(0x8e8b84), lich = hex3(0x9a9a62), crack = hex3(0x3c3a36);
    L.fill((u, v, o) => {
      const n = fbm(u, v, 4, 6, 81), rd = ridged(u, v, 3, 5, 82), m = fbm(u, v, 12, 3, 83);
      let c = mixc(r1, r2, n);
      c = mixc(c, crack, clamp01((rd - 0.72) * 4));
      c = mixc(c, lich, clamp01((m - 0.66) * 3) * 0.7);
      o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = n * 0.6 - clamp01((rd - 0.7) * 3) * 0.4;
    });
    out.push(L);
  }
  return out;
}

function arrayTexture(datas, S, srgb, renderer) {
  const n = datas.length;
  const all = new Uint8Array(S * S * 4 * n);
  datas.forEach((d, i) => all.set(d, i * S * S * 4));
  const t = new THREE.DataArrayTexture(all, S, S, n);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

let groundCache = null;
export function groundTextures(renderer) {
  if (groundCache) return groundCache;
  const layers = groundLayers();
  const strength = [2.2, 3, 2, 2.6, 1.6, 3, 3, 4.5];
  const alb = arrayTexture(layers.map((l) => new Uint8Array(l.col.buffer)), S, true, renderer);
  const nrm = arrayTexture(layers.map((l, i) => l.normals(strength[i])), S, false, renderer);
  groundCache = { alb, nrm, count: layers.length };
  return groundCache;
}

// ---------------------------------------------------------------------------
// Atlas für Pflanzen: 4×4 Felder à 512 px (Zeile 3: 8 Blüten à 256 px)
// ---------------------------------------------------------------------------
export const ATLAS_SIZE = 2048;
const CELL = 512;
// Bereiche als [u, v, breite, höhe] in 0..1 (v von unten, wie bei Texturen)
const cell = (cx, cy, w = 1, h = 1) => [(cx * CELL + 4) / ATLAS_SIZE, 1 - ((cy + h) * CELL - 4) / ATLAS_SIZE, (w * CELL - 8) / ATLAS_SIZE, (h * CELL - 8) / ATLAS_SIZE];
const half = (cx, cy, k) => [(cx * CELL + k * 256 + 4) / ATLAS_SIZE, 1 - ((cy + 1) * CELL - 4) / ATLAS_SIZE, 248 / ATLAS_SIZE, (CELL - 8) / ATLAS_SIZE];
// Quadrat in der Mitte einer halben Zelle, damit runde Bilder rund bleiben
const halfSquare = (cx, cy, k) => [(cx * CELL + k * 256 + 4) / ATLAS_SIZE, 1 - (cy * CELL + 380) / ATLAS_SIZE, 248 / ATLAS_SIZE, 248 / ATLAS_SIZE];
const flowerCell = (k) => [(k * 256 + 3) / ATLAS_SIZE, 1 - (2048 - 3) / ATLAS_SIZE, 250 / ATLAS_SIZE, 250 / ATLAS_SIZE];
const spare = (k) => [(k * 256 + 3) / ATLAS_SIZE, 1 - (1792 - 3) / ATLAS_SIZE, 250 / ATLAS_SIZE, 250 / ATLAS_SIZE];
export const REG = {
  barkOak: cell(0, 0), barkBirch: cell(1, 0), barkPine: cell(2, 0), cactus: cell(3, 0),
  leafOak: cell(0, 1), leafBirch: cell(1, 1), needles: cell(2, 1), leafBush: cell(3, 1),
  fern: cell(0, 2), bramble: cell(1, 2), grassCard: half(2, 2, 0), reedCard: half(2, 2, 1), rings: halfSquare(3, 2, 0), lily: halfSquare(3, 2, 1),
  daisy: flowerCell(0), buttercup: flowerCell(1), poppy: flowerCell(2), cornflower: flowerCell(3),
  violet: flowerCell(4), clover: flowerCell(5), twigs: flowerCell(6), berry: flowerCell(7),
  // freie Zeile über den Blüten: Kirschblüten, Bambuslaub, großes Blatt, Orchidee, Blütenteppich, Bambusrohr
  sakura: spare(1), bambooLeaf: spare(2), broad: spare(3), orchid: spare(4), petals: spare(5), bamboo: spare(6), palmLeaf: spare(7),
  white: [32 / ATLAS_SIZE, 1 - 1600 / ATLAS_SIZE, 32 / ATLAS_SIZE, 32 / ATLAS_SIZE],
};

function hsl(h, s, l, a = 1) { return `hsla(${h},${s}%,${l}%,${a})`; }

function paintBark(ctx, x0, y0, kind) {
  const img = ctx.createImageData(CELL, CELL), d = img.data;
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const u = x / CELL, v = y / CELL, i = (y * CELL + x) * 4;
      let r, g, b;
      if (kind === 'oak') {
        // tiefe senkrechte Furchen
        const w = (fbm(u, v, 4, 3, 101) - 0.5) * 0.12;
        const f = 1 - Math.abs(pnoise((u + w) * 14, v * 3, 14, 102) * 2 - 1);
        const f2 = 1 - Math.abs(pnoise((u + w) * 28, v * 5, 28, 105) * 2 - 1);
        const n = fbm(u, v, 16, 4, 103);
        const k = 0.28 + Math.pow(f, 0.6) * 0.55 + f2 * 0.2 + n * 0.2;
        r = 98 * k; g = 88 * k; b = 76 * k;
        if (fbm(u, v, 5, 3, 104) > 0.64) { r *= 0.8; g *= 0.95; b *= 0.72; }
      } else if (kind === 'birch') {
        const n = fbm(u, v, 8, 4, 111);
        const len = pnoise(u * 6, v * 48, 48, 112) > 0.78 ? 1 : 0;
        const patch = fbm(u, v * 0.5, 4, 4, 113) > 0.64 ? 1 : 0;
        let k = 0.86 + n * 0.16;
        r = 232 * k; g = 228 * k; b = 216 * k;
        if (len) { r = 40; g = 36; b = 34; }
        if (patch) { r *= 0.3; g *= 0.3; b *= 0.3; }
      } else if (kind === 'pine') {
        // unregelmäßige Rindenplatten mit dunklen Rissen
        const w1 = (fbm(u, v, 6, 3, 123) - 0.5) * 0.25, w2 = (fbm(u, v, 6, 3, 124) - 0.5) * 0.12;
        const cr1 = 1 - Math.abs(pnoise((u + w1) * 7, (v + w2) * 2, 7, 121) * 2 - 1);
        const cr2 = 1 - Math.abs(pnoise((u + w2) * 3, (v + w1) * 11, 3, 125) * 2 - 1);
        const crack = Math.max(Math.pow(cr1, 10), Math.pow(cr2, 12) * 0.8);
        const n = fbm(u, v, 12, 4, 122);
        const k = (0.78 + n * 0.35) * (1 - crack * 0.7);
        r = 128 * k; g = 80 * k; b = 58 * k;
        if (n > 0.62) { r = r * 0.8 + 30; g = g * 0.8 + 26; b = b * 0.8 + 24; }
      } else {
        // Kaktushaut: Rippen und Dornenpunkte
        const rib = Math.cos(u * Math.PI * 2 * 6) * 0.5 + 0.5;
        const n = fbm(u, v, 8, 4, 131);
        const k = 0.62 + rib * 0.38 + n * 0.12;
        r = 70 * k; g = 118 * k; b = 62 * k;
        const su = (u * 6 + 0.5) % 1, sv = (v * 14) % 1;
        if (Math.abs(su - 0.5) < 0.04 && Math.abs(sv - 0.5) < 0.05) { r = 235; g = 225; b = 190; }
      }
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, x0, y0);
}

// Ein Blatt: Ellipse mit Spitze, Mittelrippe, leichter Glanz
function leaf(ctx, x, y, len, wid, rot, col, opts = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  if (opts.lobed) {
    const n = 4;
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 0.6);
      ctx.quadraticCurveTo(len * (t - 0.12), -wid * (0.9 + (i % 2) * 0.35), len * t, -wid * 0.35);
    }
    ctx.quadraticCurveTo(len * 0.95, -wid * 0.3, len, 0);
    for (let i = n; i >= 1; i--) {
      const t = i / (n + 0.6);
      ctx.quadraticCurveTo(len * (t + 0.05), wid * 0.35, len * (t - 0.12), wid * (0.9 + (i % 2) * 0.35));
      ctx.lineTo(len * (t - 0.2), wid * 0.3);
    }
    ctx.closePath();
  } else {
    ctx.quadraticCurveTo(len * 0.35, -wid, len, 0);
    ctx.quadraticCurveTo(len * 0.35, wid, 0, 0);
  }
  const gr = ctx.createLinearGradient(0, -wid, 0, wid);
  gr.addColorStop(0, col[0]); gr.addColorStop(0.5, col[1]); gr.addColorStop(1, col[2]);
  ctx.fillStyle = gr;
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,40,10,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(len * 0.92, 0);
  ctx.strokeStyle = 'rgba(210,230,150,0.35)';
  ctx.lineWidth = Math.max(1, wid * 0.08);
  ctx.stroke();
  ctx.restore();
}

function leafColors(r, h, s, l) {
  const hh = h + (r() - 0.5) * 14, ss = s + (r() - 0.5) * 12, ll = l + (r() - 0.5) * 12;
  return [hsl(hh, ss, ll + 8), hsl(hh, ss, ll), hsl(hh, ss + 4, ll - 9)];
}

function paintLeafCluster(ctx, x0, y0, kind, seed) {
  const r = rng(seed);
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y0, CELL, CELL); ctx.clip();
  const cx = x0 + CELL / 2, cy = y0 + CELL / 2;
  if (kind === 'needles') {
    // Kiefernzweig: Mittelzweig mit vielen Nadeln
    for (let k = 0; k < 9; k++) {
      const a0 = -Math.PI / 2 + (k - 4) * 0.3 + (r() - 0.5) * 0.15;
      const L = 330 + r() * 120;
      const bx = cx + (r() - 0.5) * 60, by = y0 + CELL - 12;
      for (let i = 0; i < 110; i++) {
        const t = i / 110;
        const px = bx + Math.cos(a0) * L * t, py = by + Math.sin(a0) * L * t;
        for (const sgn of [-1, 1]) {
          const ang = a0 + sgn * (0.8 + r() * 0.4);
          const nl = 48 * (1 - t * 0.45) + r() * 12;
          ctx.strokeStyle = hsl(110 + r() * 25, 35 + r() * 15, 18 + r() * 14);
          ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(ang) * nl, py + Math.sin(ang) * nl); ctx.stroke();
        }
      }
      ctx.strokeStyle = '#5a3c22'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a0) * L, by + Math.sin(a0) * L); ctx.stroke();
    }
  } else {
    const P = {
      oak: { n: 70, len: [70, 100], wid: [28, 38], h: 95, s: 42, l: 30, lobed: true },
      birch: { n: 110, len: [44, 58], wid: [22, 28], h: 85, s: 50, l: 40 },
      bush: { n: 170, len: [34, 48], wid: [14, 20], h: 105, s: 40, l: 25 },
      bramble: { n: 40, len: [56, 80], wid: [24, 32], h: 125, s: 30, l: 20 },
    }[kind];
    // Zweige
    ctx.strokeStyle = '#4a3624';
    for (let k = 0; k < 6; k++) {
      ctx.lineWidth = 5 - k * 0.5;
      ctx.beginPath(); ctx.moveTo(cx, y0 + CELL - 10);
      ctx.quadraticCurveTo(cx + (r() - 0.5) * 200, cy + 60, cx + (r() - 0.5) * 380, y0 + 40 + r() * 200);
      ctx.stroke();
    }
    for (let i = 0; i < P.n; i++) {
      const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * CELL * 0.36;
      const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad * 0.9;
      const len = P.len[0] + r() * (P.len[1] - P.len[0]), wid = P.wid[0] + r() * (P.wid[1] - P.wid[0]);
      leaf(ctx, x, y, len, wid, a + (r() - 0.5) * 1.2, leafColors(r, P.h, P.s, P.l), { lobed: P.lobed });
    }
    if (kind === 'bramble') {
      for (let i = 0; i < 26; i++) {
        const x = cx + (r() - 0.5) * 360, y = cy + (r() - 0.5) * 360;
        ctx.fillStyle = r() < 0.5 ? '#2a1030' : '#5a1838';
        for (let j = 0; j < 6; j++) { ctx.beginPath(); ctx.arc(x + (r() - 0.5) * 12, y + (r() - 0.5) * 12, 6, 0, 6.3); ctx.fill(); }
      }
    }
  }
  ctx.restore();
}

function paintFern(ctx, x0, y0) {
  const r = rng(301);
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, CELL, CELL); ctx.clip();
  const bx = x0 + 20, by = y0 + CELL / 2;
  // Wedel von links nach rechts
  ctx.strokeStyle = '#3e5a1e'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(x0 + CELL - 10, by); ctx.stroke();
  for (let i = 0; i < 34; i++) {
    const t = i / 34, x = bx + t * (CELL - 40);
    const L = (1 - t * 0.85) * 210 * (0.9 + r() * 0.2);
    for (const sgn of [-1, 1]) {
      const n = Math.max(3, Math.round(L / 14));
      for (let k = 0; k < n; k++) {
        const tt = k / n;
        const px = x + tt * L * 0.35, py = by + sgn * tt * L;
        leaf(ctx, px, py, 20 * (1 - tt * 0.6), 9 * (1 - tt * 0.5), sgn * (Math.PI / 2 - 0.5) + 0.25, leafColors(r, 100, 45, 30));
      }
    }
  }
  ctx.restore();
}

function paintBlades(ctx, x0, y0, reed) {
  const r = rng(reed ? 411 : 401);
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, 256, CELL); ctx.clip();
  for (let i = 0; i < (reed ? 10 : 22); i++) {
    const bx = x0 + 40 + r() * 176, by = y0 + CELL;
    const h = 300 + r() * 180, lean = (r() - 0.5) * 120;
    ctx.strokeStyle = reed ? hsl(80, 30, 32 + r() * 10) : hsl(70 + r() * 25, 35 + r() * 15, 30 + r() * 18);
    ctx.lineWidth = reed ? 7 : 3.5;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + lean * 0.2, by - h * 0.6, bx + lean, by - h); ctx.stroke();
    if (!reed && r() < 0.6) {
      // Ähre
      ctx.fillStyle = hsl(45 + r() * 15, 40, 55 + r() * 15);
      for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.ellipse(bx + lean + (r() - 0.5) * 6, by - h + k * 7, 4, 7, 0.2, 0, 6.3); ctx.fill(); }
    }
    if (reed && r() < 0.55) {
      ctx.fillStyle = '#5a3a22';
      ctx.beginPath(); ctx.ellipse(bx + lean * 0.95, by - h + 40, 11, 42, lean * 0.002, 0, 6.3); ctx.fill();
    }
  }
  ctx.restore();
}

function paintRings(ctx, x0, y0) {
  const cx = x0 + 128, cy = y0 + 256;
  // Rinde bis in die Ecken, sonst wird der Rand aus der Ferne durchsichtig
  ctx.fillStyle = '#5a4030';
  ctx.fillRect(x0, y0 + 128, 256, 256);
  for (let rr = 120; rr > 0; rr -= 1) {
    const k = 0.75 + 0.25 * Math.sin(rr * 0.9 + Math.sin(rr * 0.2) * 2);
    ctx.fillStyle = rr > 112 ? '#5a4030' : `rgb(${190 * k},${150 * k},${100 * k})`;
    ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 6.3); ctx.fill();
  }
}

function paintLily(ctx, x0, y0) {
  const cx = x0 + 128, cy = y0 + 256;
  const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 118);
  g.addColorStop(0, '#5e8a34'); g.addColorStop(1, '#3a6224');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, 118, 0.25, Math.PI * 2 - 0.05); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,110,0.4)'; ctx.lineWidth = 2;
  for (let a = 0.4; a < 6.2; a += 0.35) { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * 110, cy + Math.sin(a) * 110); ctx.stroke(); }
}

function paintFlower(ctx, k) {
  const x0 = k * 256, y0 = 2048 - 256, cx = x0 + 128, cy = y0 + 128;
  const r = rng(500 + k);
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, 256, 256); ctx.clip();
  const petals = (n, len, wid, cols, center) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.15;
      leaf(ctx, cx, cy, len * (0.9 + r() * 0.2), wid, a, cols);
    }
    const g = ctx.createRadialGradient(cx - 6, cy - 6, 2, cx, cy, center[1]);
    g.addColorStop(0, center[0]); g.addColorStop(1, center[2]);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, center[1], 0, 6.3); ctx.fill();
  };
  if (k === 0) petals(18, 112, 18, ['#ffffff', '#f4f2ee', '#d8d4cc'], ['#ffe46a', 30, '#d8a020']);
  else if (k === 1) petals(5, 100, 52, ['#fff27a', '#ffd21e', '#e0a810'], ['#e8c020', 22, '#a07a10']);
  else if (k === 2) petals(4, 110, 70, ['#ff6a4a', '#e8281e', '#a8140e'], ['#2a2224', 22, '#101010']);
  else if (k === 3) petals(10, 108, 24, ['#7aa6ff', '#3a6ae8', '#2448b0'], ['#2a2a6a', 20, '#141438']);
  else if (k === 4) petals(5, 100, 46, ['#d8a6f0', '#a868d8', '#7840a8'], ['#f4f0d0', 16, '#c8b080']);
  else if (k === 5) {
    for (let i = 0; i < 70; i++) {
      const a = r() * 6.28, rad = Math.sqrt(r()) * 70;
      leaf(ctx, cx + Math.cos(a) * rad * 0.4, cy + Math.sin(a) * rad * 0.4, 50, 10, a, ['#ffd0e8', '#f080b8', '#c04888']);
    }
  } else if (k === 6) {
    ctx.strokeStyle = '#6a5038';
    for (let i = 0; i < 30; i++) { ctx.lineWidth = 2 + r() * 3; ctx.beginPath(); const a = r() * 6.28; ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * (60 + r() * 60), cy + Math.sin(a) * (60 + r() * 60)); ctx.stroke(); }
  } else {
    const g = ctx.createRadialGradient(cx - 30, cy - 30, 10, cx, cy, 120);
    g.addColorStop(0, '#ff8a9a'); g.addColorStop(0.4, '#d01830'); g.addColorStop(1, '#600818');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 120, 0, 6.3); ctx.fill();
  }
  ctx.restore();
}

// Pflanzen der fernen Gebiete (Felder zu je 256 px)
function paintFar(ctx) {
  const y0 = 1536;
  const field = (k, fn) => {
    ctx.save(); ctx.beginPath(); ctx.rect(k * 256, y0, 256, 256); ctx.clip();
    fn(k * 256, rng(700 + k)); ctx.restore();
  };
  const blossom = (r, x, y, R) => {
    const l = 84 + r() * 8;
    for (let i = 0; i < 5; i++) leaf(ctx, x, y, R, R * 0.42, (i / 5) * 6.28 + r() * 0.2, [hsl(340, 90, l + 6), hsl(342, 82, l), hsl(338, 66, l - 9)]);
    ctx.fillStyle = '#d8486e'; ctx.beginPath(); ctx.arc(x, y, R * 0.14, 0, 6.3); ctx.fill();
  };
  field(1, (x0, r) => {
    ctx.strokeStyle = '#4a3230';
    for (let k = 0; k < 5; k++) { ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0 + 128, y0 + 250); ctx.quadraticCurveTo(x0 + 60 + r() * 136, y0 + 150, x0 + 30 + r() * 196, y0 + 25 + r() * 90); ctx.stroke(); }
    for (let i = 0; i < 46; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * 98; blossom(r, x0 + 128 + Math.cos(a) * q, y0 + 128 + Math.sin(a) * q, 19 + r() * 9); }
  });
  field(2, (x0, r) => {
    for (let k = 0; k < 7; k++) {
      const x = x0 + 128 + (r() - 0.5) * 90, y = y0 + 40 + r() * 120;
      ctx.strokeStyle = '#7a8a3a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 + 128, y0 + 128); ctx.lineTo(x, y); ctx.stroke();
      for (let i = 0; i < 6; i++) leaf(ctx, x, y, 62 + r() * 34, 8 + r() * 4, Math.PI / 2 + (r() - 0.5) * 2.6, leafColors(r, 88, 46, 36));
    }
  });
  field(3, (x0, r) => {
    // ein großes Blatt von links (Stiel) nach rechts (Spitze), am Rand eingerissen
    const g = ctx.createLinearGradient(0, y0 + 40, 0, y0 + 216);
    g.addColorStop(0, '#3e8a34'); g.addColorStop(0.5, '#6ab04a'); g.addColorStop(1, '#347a30');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0, y0 + 128);
    ctx.bezierCurveTo(x0 + 50, y0 + 6, x0 + 190, y0 + 14, x0 + 254, y0 + 128); ctx.bezierCurveTo(x0 + 190, y0 + 242, x0 + 50, y0 + 250, x0, y0 + 128); ctx.fill();
    ctx.strokeStyle = 'rgba(20,60,20,0.45)'; ctx.lineWidth = 2;
    for (let t = 0.08; t < 0.95; t += 0.055) for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x0 + t * 256, y0 + 128); ctx.lineTo(x0 + t * 256 + 34, y0 + 128 + s * 110); ctx.stroke(); }
    ctx.globalCompositeOperation = 'destination-out'; ctx.lineWidth = 5; ctx.strokeStyle = '#000';
    for (let i = 0; i < 7; i++) { const s = r() < 0.5 ? -1 : 1, x = x0 + 40 + r() * 170; ctx.beginPath(); ctx.moveTo(x, y0 + 128 + s * (28 + r() * 30)); ctx.lineTo(x + 34, y0 + 128 + s * 124); ctx.stroke(); }
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#c8e08a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x0, y0 + 128); ctx.lineTo(x0 + 246, y0 + 128); ctx.stroke();
  });
  field(4, (x0, r) => {
    for (let i = 0; i < 5; i++) leaf(ctx, x0 + 128, y0 + 128, 118, 40, (i / 5) * 6.28 + 0.3, ['#ff9ac0', '#f0407a', '#a81850']);
    for (let i = 0; i < 3; i++) leaf(ctx, x0 + 128, y0 + 128, 56, 20, (i / 3) * 6.28 + r(), ['#fff0b0', '#ffc83a', '#e08a20']);
  });
  field(5, (x0, r) => {
    for (let i = 0; i < 95; i++) { const a = r() * 6.28, q = Math.pow(r(), 0.6) * 116; leaf(ctx, x0 + 128 + Math.cos(a) * q, y0 + 128 + Math.sin(a) * q, 13 + r() * 6, 5, r() * 6.28, ['#fff0f6', '#ffc6dc', '#e89ab8']); }
  });
  field(6, (x0, r) => {
    for (let x = 0; x < 256; x++) { const k = 0.82 + 0.18 * Math.sin(x * 0.12) + (r() - 0.5) * 0.08; ctx.fillStyle = `rgb(${138 * k},${168 * k},${74 * k})`; ctx.fillRect(x0 + x, y0, 1, 256); }
    ctx.fillStyle = '#d6dca0'; ctx.fillRect(x0, y0 + 6, 256, 9); ctx.fillStyle = '#4e6a2c'; ctx.fillRect(x0, y0 + 15, 256, 6);
  });
  field(7, (x0, r) => {
    // Palmwedel von links nach rechts
    for (let i = 0; i < 44; i++) { const t = i / 44, L = (0.35 + Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.8)) * 86; for (const s of [-1, 1]) leaf(ctx, x0 + 4 + t * 226, y0 + 128, L * (0.9 + r() * 0.2), 6, s * (1.15 - t * 0.6), leafColors(r, 95, 46, 32)); }
    ctx.strokeStyle = '#a8b060'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x0, y0 + 128); ctx.lineTo(x0 + 236, y0 + 128); ctx.stroke();
  });
}

let atlasCache = null;
export function decorAtlas() {
  if (atlasCache) return atlasCache;
  const cv = document.createElement('canvas');
  cv.width = cv.height = ATLAS_SIZE;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  paintBark(ctx, 0, 0, 'oak');
  paintBark(ctx, CELL, 0, 'birch');
  paintBark(ctx, CELL * 2, 0, 'pine');
  paintBark(ctx, CELL * 3, 0, 'cactus');
  paintLeafCluster(ctx, 0, CELL, 'oak', 201);
  paintLeafCluster(ctx, CELL, CELL, 'birch', 202);
  paintLeafCluster(ctx, CELL * 2, CELL, 'needles', 203);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(16, 1552, 64, 64); // weißes Feld für einfarbige Teile (freie Zeile über den Blüten)
  paintLeafCluster(ctx, CELL * 3, CELL, 'bush', 204);
  paintFern(ctx, 0, CELL * 2);
  paintLeafCluster(ctx, CELL, CELL * 2, 'bramble', 205);
  paintBlades(ctx, CELL * 2, CELL * 2, false);
  paintBlades(ctx, CELL * 2 + 256, CELL * 2, true);
  paintRings(ctx, CELL * 3, CELL * 2);
  paintLily(ctx, CELL * 3 + 256, CELL * 2);
  for (let k = 0; k < 8; k++) paintFlower(ctx, k);
  paintFar(ctx);
  // Normalen aus der Helligkeit
  const src = ctx.getImageData(0, 0, ATLAS_SIZE, ATLAS_SIZE).data;
  const Sz = ATLAS_SIZE, nd = new Uint8Array(Sz * Sz * 4);
  const lum = (x, y) => {
    x = Math.max(0, Math.min(Sz - 1, x)); y = Math.max(0, Math.min(Sz - 1, y));
    const i = (y * Sz + x) * 4;
    return (src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11) / 255 * (src[i + 3] / 255);
  };
  for (let y = 0; y < Sz; y++) {
    for (let x = 0; x < Sz; x++) {
      const dx = lum(x + 1, y) - lum(x - 1, y), dy = lum(x, y + 1) - lum(x, y - 1);
      let nx = -dx * 2.5, ny = dy * 2.5, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      const i = ((Sz - 1 - y) * Sz + x) * 4; // Zeile 0 = unten
      nd[i] = (nx / l * 0.5 + 0.5) * 255; nd[i + 1] = (ny / l * 0.5 + 0.5) * 255; nd[i + 2] = (nz / l * 0.5 + 0.5) * 255; nd[i + 3] = 255;
    }
  }
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.premultiplyAlpha = false;
  const nmap = new THREE.DataTexture(nd, Sz, Sz, THREE.RGBAFormat);
  nmap.generateMipmaps = true;
  nmap.minFilter = THREE.LinearMipmapLinearFilter;
  nmap.magFilter = THREE.LinearFilter;
  nmap.anisotropy = 8;
  nmap.needsUpdate = true;
  atlasCache = { map, nmap, canvas: cv };
  return atlasCache;
}
