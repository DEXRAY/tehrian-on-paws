// Realistische Pflanzen, Felsen und Dinge (Grafikstufen 4 und 5).
// Bäume wachsen aus Ästen mit Rinde und tragen Blatt-Karten; Felsen sind verformte Kugeln mit
// Steinstruktur. Alles wird beim Laden im Code erzeugt.
import * as THREE from '../vendor/three.module.js';
import { decorAtlas, REG, groundTextures } from './realtex.js';
import { timeUniform, focusUniform } from './materials.js';
import { GFX } from './gfx.js';
import { makeDecorGeometry } from './decor.js';

// Handy: schlankere Modelle (weniger Blätter und Ringe)
const LITE = !!GFX.lite;

const V3 = THREE.Vector3;

function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function h3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h3(xi, yi, zi), h3(xi + 1, yi, zi), fx), l(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), fx), fy),
    l(l(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), fx), l(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), fx), fy), fz);
}
const fbm3 = (x, y, z, o = 4) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { s += noise3(x, y, z) * a; t += a; a *= 0.5; x *= 2.03; y *= 2.03; z *= 2.03; } return s / t; };
const col = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

// ---------------------------------------------------------------------------
// Geometrie-Baukasten
// ---------------------------------------------------------------------------
class GB {
  constructor() { this.p = []; this.n = []; this.uv = []; this.rc = []; this.c = []; this.fx = []; this.i = []; }
  v(p, n, u, v, rect, c, fx) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, v);
    this.rc.push(rect[0], rect[1], rect[2], rect[3]); this.c.push(c[0], c[1], c[2]);
    this.fx.push(fx[0], fx[1], fx[2], fx[3]);
    return this.p.length / 3 - 1;
  }
  // Röhre entlang eines Pfades (Äste, Stämme, Stängel)
  tube(pts, rads, seg, rect, c, fxFn, uRep = 1, capEnd = false) {
    const N = pts.length;
    let normal = new V3(), prevT = null;
    const rings = [];
    let acc = 0;
    const circ = 2 * Math.PI * Math.max(rads[0], 0.02);
    for (let i = 0; i < N; i++) {
      const T = new V3().subVectors(pts[Math.min(N - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      if (!prevT) {
        normal.set(0, 0, 1);
        if (Math.abs(T.z) > 0.9) normal.set(1, 0, 0);
        normal.sub(T.clone().multiplyScalar(normal.dot(T))).normalize();
      } else {
        const ax = new V3().crossVectors(prevT, T);
        const s = ax.length();
        if (s > 1e-5) normal.applyAxisAngle(ax.normalize(), Math.asin(Math.min(1, s)));
        normal.sub(T.clone().multiplyScalar(normal.dot(T))).normalize();
      }
      prevT = T;
      const B = new V3().crossVectors(T, normal);
      if (i > 0) acc += pts[i].distanceTo(pts[i - 1]);
      const ring = [];
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const o = normal.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
        const p = pts[i].clone().addScaledVector(o, rads[i]);
        ring.push(this.v(p, o, (j / seg) * uRep, (acc / circ) * uRep, rect, c, fxFn(p, i / (N - 1))));
      }
      rings.push(ring);
    }
    for (let i = 0; i < N - 1; i++) {
      for (let j = 0; j < seg; j++) {
        const a = rings[i][j], b = rings[i][j + 1], cc = rings[i + 1][j], d = rings[i + 1][j + 1];
        this.i.push(a, cc, b, b, cc, d);
      }
    }
    if (capEnd) {
      const end = pts[N - 1], T = new V3().subVectors(pts[N - 1], pts[N - 2]).normalize();
      const ci = this.v(end.clone().addScaledVector(T, rads[N - 1] * 0.5), T, 0.5, 0.5, rect, c, fxFn(end, 1));
      const last = rings[N - 1];
      for (let j = 0; j < seg; j++) this.i.push(last[j], ci, last[j + 1]);
    }
    return rings;
  }
  // Schnittfläche genau auf dem Rand einer Röhre (ring aus tube), ohne Lücke zur Rinde
  cutFace(ring, n, rect) {
    const at = (k) => new V3().fromArray(this.p, k * 3);
    const seg = ring.length - 1, mid = new V3();
    for (let j = 0; j < seg; j++) mid.addScaledVector(at(ring[j]), 1 / seg);
    const ci = this.v(mid, n, 0.5, 0.5, rect, WHITE, still());
    const rim = ring.map((k, j) => {
      const t = (j / seg) * Math.PI * 2;
      return this.v(at(k), n, 0.5 + Math.cos(t) * 0.47, 0.5 + Math.sin(t) * 0.47, rect, WHITE, still());
    });
    for (let j = 0; j < seg; j++) this.i.push(ci, rim[j], rim[j + 1]);
  }
  // Rechteckige Karte (Blätter, Blüten): Mitte c, Achsen ax/ay (Länge = halbe Größe), Normale n
  card(c, ax, ay, rect, cl, fx, n) {
    const nn = n || new V3().crossVectors(ax, ay).normalize();
    const a = this.v(c.clone().sub(ax).sub(ay), nn, 0, 0, rect, cl, fx);
    const b = this.v(c.clone().add(ax).sub(ay), nn, 1, 0, rect, cl, fx);
    const d = this.v(c.clone().add(ax).add(ay), nn, 1, 1, rect, cl, fx);
    const e = this.v(c.clone().sub(ax).add(ay), nn, 0, 1, rect, cl, fx);
    this.i.push(a, b, d, a, d, e);
  }
  // Verformte Kugel (Felsen, Schneebälle, Beeren); fn(p, n) -> {d: Verschiebung, c: Farbe}
  blob(center, sx, sy, sz, detail, rect, fn, fx) {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const pos = g.attributes.position;
    const map = new Map(), idx = [];
    const tmp = new V3();
    for (let k = 0; k < pos.count; k++) {
      tmp.fromBufferAttribute(pos, k);
      const key = `${tmp.x.toFixed(4)},${tmp.y.toFixed(4)},${tmp.z.toFixed(4)}`;
      if (!map.has(key)) map.set(key, { p: tmp.clone(), id: -1 });
      idx.push(key);
    }
    const verts = [...map.values()];
    for (const vv of verts) {
      const n = vv.p.clone().normalize();
      const r = fn(n);
      vv.q = new V3(n.x * sx * (1 + r.d), n.y * sy * (1 + r.d), n.z * sz * (1 + r.d)).add(center);
      vv.c = r.c;
    }
    // Normalen aus den Dreiecken
    const nrm = new Map(verts.map((vv) => [vv, new V3()]));
    for (let k = 0; k < idx.length; k += 3) {
      const A = map.get(idx[k]), B = map.get(idx[k + 1]), C = map.get(idx[k + 2]);
      const fnrm = new V3().subVectors(B.q, A.q).cross(new V3().subVectors(C.q, A.q));
      nrm.get(A).add(fnrm); nrm.get(B).add(fnrm); nrm.get(C).add(fnrm);
    }
    for (const vv of verts) vv.id = this.v(vv.q, nrm.get(vv).normalize(), 0.5, 0.5, rect, vv.c, fx);
    for (let k = 0; k < idx.length; k += 3) this.i.push(map.get(idx[k]).id, map.get(idx[k + 1]).id, map.get(idx[k + 2]).id);
    g.dispose();
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aRect', new THREE.Float32BufferAttribute(this.rc, 4));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.fx, 4));
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const WHITE = [1, 1, 1];
const still = () => [0, 0, 0, 0];

// Zufällige Richtung, um den Winkel tilt von dir geneigt
function tiltDir(dir, tilt, az) {
  const up = Math.abs(dir.y) < 0.95 ? new V3(0, 1, 0) : new V3(1, 0, 0);
  const a = new V3().crossVectors(dir, up).normalize();
  const b = new V3().crossVectors(dir, a).normalize();
  return dir.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(a, Math.sin(tilt) * Math.cos(az)).addScaledVector(b, Math.sin(tilt) * Math.sin(az)).normalize();
}

// Blatt-Karten rund um einen Punkt; Normalen zeigen vom Kronenmittelpunkt weg (weiche Beleuchtung)
function leafCards(g, r, p, n, size, rect, crown, cl, sway, snow = 0, droop = 0) {
  for (let k = 0; k < n; k++) {
    const c = p.clone().add(new V3((r() - 0.5) * size * 0.8, (r() - 0.5) * size * 0.6, (r() - 0.5) * size * 0.8));
    const ax = new V3(r() - 0.5, (r() - 0.5) * 0.6, r() - 0.5).normalize();
    let ay = new V3(r() - 0.5, r() - 0.5 - droop, r() - 0.5);
    ay.sub(ax.clone().multiplyScalar(ay.dot(ax))).normalize();
    const s = size * (0.75 + r() * 0.5) * 0.5;
    const nn = new V3().subVectors(c, crown).normalize().add(new V3().crossVectors(ax, ay).multiplyScalar(0.25)).normalize();
    const shade = 0.82 + r() * 0.3;
    g.card(c, ax.multiplyScalar(s), ay.multiplyScalar(s), rect, [cl[0] * shade, cl[1] * shade, cl[2] * shade], [sway, 1, snow, 0], nn);
  }
}

// ---------------------------------------------------------------------------
// Bäume
// ---------------------------------------------------------------------------
const TREES = {
  oak: { H: 3.4, r0: 0.34, bark: REG.barkOak, barkC: [1, 1, 1], leaf: REG.leafOak, leafC: col(0xd8e4c8), levels: 3, kids: [6, 4, 3], lenK: [0.55, 0.55, 0.6], len0: 4.2, tilt: [0.95, 0.75, 0.7], up: 0.12, leafN: 4, leafS: 1.25, startAt: [0.55, 0.3, 0.3] },
  oak2: { H: 2.6, r0: 0.28, bark: REG.barkOak, barkC: [1, 1, 1], leaf: REG.leafOak, leafC: col(0xe0ecc8), levels: 3, kids: [5, 4, 3], lenK: [0.6, 0.55, 0.6], len0: 3.4, tilt: [1.05, 0.8, 0.7], up: 0.1, leafN: 4, leafS: 1.15, startAt: [0.45, 0.3, 0.3] },
  birch: { H: 4.4, r0: 0.19, bark: REG.barkBirch, barkC: [1, 1, 1], leaf: REG.leafBirch, leafC: col(0xe8f0d0), levels: 3, kids: [7, 3, 3], lenK: [0.42, 0.55, 0.55], len0: 4.4, tilt: [0.6, 0.6, 0.6], up: 0.2, leafN: 3, leafS: 1.0, startAt: [0.45, 0.3, 0.3], droop: 0.6 },
  deadtree: { H: 2.6, r0: 0.24, bark: REG.barkOak, barkC: col(0xb8b4ac), leaf: null, levels: 3, kids: [4, 3, 2], lenK: [0.6, 0.55, 0.5], len0: 2.6, tilt: [0.9, 0.8, 0.7], up: 0.05, startAt: [0.5, 0.3, 0.3] },
  cherry: { r0: 0.3, bark: REG.barkOak, barkC: col(0xb09a98), leaf: REG.sakura, leafC: [1, 0.8, 0.88], levels: 3, kids: [6, 4, 3], lenK: [0.72, 0.6, 0.6], len0: 3.3, tilt: [1.05, 0.75, 0.7], up: 0.07, leafN: 4, leafS: 1.05, startAt: [0.42, 0.3, 0.3], droop: 0.15 },
  jungletree: { r0: 0.85, bark: REG.barkOak, barkC: col(0xd0c8b4), leaf: REG.leafBush, leafC: col(0xc8e4b0), levels: 3, kids: [8, 4, 3], lenK: [0.42, 0.55, 0.6], len0: 11.5, tilt: [1.2, 0.8, 0.7], up: 0.1, leafN: 3, leafS: 2.7, startAt: [0.6, 0.3, 0.3] },
};

function growBranch(g, r, P, start, dir, len, rad, lvl, tips, ground) {
  const n = Math.max(3, Math.round(len / 0.55) + 1);
  const pts = [start.clone()], rads = [rad];
  const d = dir.clone();
  let p = start.clone();
  for (let i = 1; i <= n; i++) {
    d.add(new V3((r() - 0.5) * 0.35, P.up * (lvl > 0 ? 1 : 0.3), (r() - 0.5) * 0.35)).normalize();
    if (lvl === 0) d.lerp(new V3(0, 1, 0), 0.5).normalize();
    p = p.clone().addScaledVector(d, len / n);
    pts.push(p);
    rads.push(rad * (1 - 0.7 * (i / n)));
  }
  const seg = LITE ? (lvl === 0 ? 7 : lvl === 1 ? 5 : 3) : lvl === 0 ? 9 : lvl === 1 ? 6 : 4;
  g.tube(pts, rads, seg, P.bark, P.barkC, (q) => [Math.max(0, q.y - 1.5) * 0.05 * (lvl + 1), 0, 0, 0], lvl === 0 ? 2 : 1, lvl === P.levels);
  if (lvl < P.levels) {
    const kids = P.kids[lvl];
    for (let k = 0; k < kids; k++) {
      const t = P.startAt[lvl] + (1 - P.startAt[lvl]) * ((k + 0.3 + r() * 0.5) / kids);
      const fi = t * n, i0 = Math.min(n - 1, Math.floor(fi)), f = fi - i0;
      const at = pts[i0].clone().lerp(pts[i0 + 1], f);
      const segDir = new V3().subVectors(pts[i0 + 1], pts[i0]).normalize();
      const cd = tiltDir(segDir, P.tilt[lvl] * (0.8 + r() * 0.4), k * 2.399 + r() * 0.6);
      const cr = rads[i0] * (1 - f) + rads[i0 + 1] * f;
      growBranch(g, r, P, at, cd, len * P.lenK[lvl] * (0.8 + r() * 0.4) * (lvl === 0 ? 1.2 - t * 0.5 : 1), cr * 0.62, lvl + 1, tips, ground);
    }
  } else if (tips) {
    for (let i = Math.floor(n / 2); i <= n; i++) tips.push(pts[i]);
  }
}

function makeTree(kind, seed, snow = 0) {
  const P = TREES[kind], r = rng(seed), g = new GB();
  const tips = P.leaf ? [] : null;
  // Wurzelanläufe
  for (let k = 0; k < 4; k++) {
    const a = k * 1.57 + r() * 0.6;
    const pts = [new V3(Math.cos(a) * P.r0 * 0.4, 0.5, Math.sin(a) * P.r0 * 0.4), new V3(Math.cos(a) * P.r0 * 1.4, 0.05, Math.sin(a) * P.r0 * 1.4), new V3(Math.cos(a) * P.r0 * 2.2, -0.25, Math.sin(a) * P.r0 * 2.2)];
    g.tube(pts, [P.r0 * 0.5, P.r0 * 0.3, P.r0 * 0.1], 5, P.bark, P.barkC, still, 1);
  }
  growBranch(g, r, P, new V3(0, -0.3, 0), new V3(0, 1, 0), P.len0, P.r0, 0, tips);
  if (tips) {
    const crown = new V3();
    for (const t of tips) crown.add(t);
    crown.divideScalar(tips.length);
    for (const t of tips) {
      if (r() < (LITE ? 0.55 : 0.35)) continue;
      leafCards(g, r, t, P.leafN, P.leafS * (LITE ? 1.2 : 1), P.leaf, crown, P.leafC, Math.min(0.35, Math.max(0, t.y - 1.5) * 0.06), snow, P.droop || 0);
    }
    if (kind === 'jungletree') jungleExtras(g, r, tips, P);
  }
  return g.geometry();
}

// Brettwurzeln und Lianen der Urwaldriesen
function jungleExtras(g, r, tips, P) {
  for (let k = 0; k < 5; k++) {
    const a = k * 1.257 + r() * 0.5, d = new V3(Math.cos(a), 0, Math.sin(a));
    g.tube([d.clone().multiplyScalar(0.35).setY(3.4), d.clone().multiplyScalar(0.95).setY(1.5), d.clone().multiplyScalar(1.8).setY(0.35), d.clone().multiplyScalar(2.7).setY(-0.3)], [0.25, 0.32, 0.26, 0.08], 6, P.bark, P.barkC, still, 1);
  }
  const n = LITE ? 6 : 11;
  for (let k = 0; k < n; k++) {
    const t = tips[Math.floor((k + r() * 0.8) / n * tips.length)];
    const len = Math.min(t.y - 1.4, 3.5 + r() * 5), sag = (r() - 0.5) * 0.8;
    const at = (q) => new V3(t.x + Math.sin(q * 3) * sag, t.y - len * q, t.z + Math.cos(q * 2.4) * sag * 0.6);
    g.tube([0, 0.25, 0.5, 0.75, 1].map(at), [0.05, 0.045, 0.04, 0.035, 0.015], 4, REG.barkOak, col(0x7a9a4a), (q) => [Math.min(0.3, (t.y - q.y) * 0.05), 0, 0, 0], 1);
    for (let q = 0.1; q < 1; q += LITE ? 0.22 : 0.12) {
      const a = r() * 6.28, s = 0.22 + r() * 0.14;
      g.card(at(q), new V3(Math.cos(a) * s, -s * 0.5, Math.sin(a) * s), new V3(-Math.sin(a) * s * 0.7, s * 0.4, Math.cos(a) * s * 0.7), REG.leafBush, [0.85, 1, 0.75], [q * len * 0.05, 1, 0, 0]);
    }
  }
}

// Gebogenes Blattband vom Stiel zur Spitze (Palmwedel, Bananenblatt, Dschungelblatt)
function frond(g, base, dir, L, w, lift, drop, rect, cl, segs, sway) {
  const side = new V3(-dir.z, 0, dir.x), ids = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = base.clone().addScaledVector(dir, t * L * (1 - 0.18 * t * drop)).add(new V3(0, lift * L * t - drop * L * t * t, 0));
    const nn = new V3(0, 1, 0).addScaledVector(dir, -(lift - 2 * drop * t)).normalize(), fx = [sway * t, 0.7, 0, 0];
    ids.push([g.v(c.clone().addScaledVector(side, -w), nn, t, 0, rect, cl, fx), g.v(c.clone().addScaledVector(side, w), nn, t, 1, rect, cl, fx)]);
  }
  for (let i = 0; i < segs; i++) g.i.push(ids[i][0], ids[i + 1][0], ids[i + 1][1], ids[i][0], ids[i + 1][1], ids[i][1]);
}

function makeBamboo(seed) {
  const r = rng(seed), g = new GB();
  const n = LITE ? 5 : 8, crown = new V3(0, 5, 0);
  for (let k = 0; k < n; k++) {
    const a = k * 2.399, q = 0.16 + 0.24 * Math.sqrt(k), bx = Math.cos(a) * q, bz = Math.sin(a) * q;
    const H = 6 + r() * 2.6, la = r() * 6.28, lean = 0.3 + r() * 1.1, rad = 0.055 + r() * 0.035;
    const at = (t) => new V3(bx + Math.cos(la) * lean * t * t, H * t - 0.15, bz + Math.sin(la) * lean * t * t);
    const ts = [0, 0.2, 0.4, 0.6, 0.8, 1], shade = 0.85 + r() * 0.3;
    g.tube(ts.map(at), ts.map((t) => rad * (1 - 0.75 * t)), LITE ? 5 : 7, REG.bamboo, [shade, shade, shade * 0.9], (p) => [Math.max(0, p.y - 1) * 0.03, 0, 0, 0], 1);
    const twigs = LITE ? 5 : 9;
    for (let i = 0; i < twigs; i++) {
      const p = at(0.42 + 0.58 * (i + r() * 0.6) / twigs);
      leafCards(g, r, p.add(new V3((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5)), 2, 1.1, REG.bambooLeaf, crown, [0.95, 1, 0.8], p.y * 0.035, 0, 0.5);
    }
  }
  return g.geometry();
}

function makePalm(seed) {
  const r = rng(seed), g = new GB();
  const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => new V3(1.2 * t * t, 5.6 * t - 0.2, 0.2 * t));
  g.tube(pts, [0.24, 0.17, 0.15, 0.14, 0.13], 8, REG.barkPine, col(0xe8dcc0), (p) => [Math.max(0, p.y - 1) * 0.015, 0, 0, 0], 2);
  const top = pts[4], n = LITE ? 9 : 13;
  for (let k = 0; k < n; k++) {
    const a = k * 2.399 + r() * 0.2, up = k / n, s = 0.85 + r() * 0.3;
    frond(g, top, new V3(Math.cos(a), 0, Math.sin(a)), 2.6 + r() * 0.5, 0.5, 0.25 + up * 0.75, 0.75 - up * 0.15, REG.palmLeaf, [s, s, s * 0.9], LITE ? 4 : 6, 0.25);
  }
  for (let k = 0; k < 4; k++) g.blob(top.clone().add(new V3(Math.cos(k * 1.7) * 0.2, -0.2, Math.sin(k * 1.7) * 0.2)), 0.13, 0.16, 0.13, 1, REG.white, () => ({ d: 0, c: col(0x6a4a2a) }), [0.05, 0, 0, 0]);
  return g.geometry();
}

function makeBanana(seed) {
  const r = rng(seed), g = new GB();
  g.tube([new V3(0, -0.1, 0), new V3(0.03, 0.9, 0), new V3(0, 1.8, 0.03)], [0.16, 0.13, 0.08], 8, REG.bamboo, [1, 1, 0.8], still, 1);
  const n = LITE ? 6 : 9;
  for (let k = 0; k < n; k++) {
    const a = k * 2.399, s = 0.8 + r() * 0.35;
    frond(g, new V3(0, 1.5 + k * 0.05, 0), new V3(Math.cos(a), 0, Math.sin(a)), 1.7 + r() * 0.6, 0.36, 0.7 + k / n * 0.6, 0.85, REG.broad, [s, s, s * 0.9], 5, 0.12);
  }
  for (let k = 0; k < 10; k++) { const a = k * 1.1, y = 1.55 - Math.floor(k / 5) * 0.14; g.tube([new V3(Math.cos(a) * 0.1 + 0.15, y, Math.sin(a) * 0.1), new V3(Math.cos(a) * 0.18 + 0.15, y + 0.06, Math.sin(a) * 0.18), new V3(Math.cos(a) * 0.17 + 0.15, y + 0.16, Math.sin(a) * 0.17)], [0.02, 0.03, 0.01], 4, REG.white, col(0xc8b830), still, 1); }
  return g.geometry();
}

function makeBigleaf(seed) {
  const r = rng(seed), g = new GB(), n = LITE ? 7 : 11;
  for (let k = 0; k < n; k++) {
    const a = k * 2.399 + r() * 0.3, h = 0.25 + r() * 0.6, d = new V3(Math.cos(a), 0, Math.sin(a)), s = 0.7 + r() * 0.4;
    const base = d.clone().multiplyScalar(0.12 + r() * 0.15).setY(h);
    g.tube([new V3(0, 0, 0), d.clone().multiplyScalar(0.06).setY(h * 0.6), base], [0.018, 0.014, 0.01], 3, REG.white, col(0x4a6a28), still, 1);
    frond(g, base, d, 0.6 + r() * 0.35, 0.22 + r() * 0.08, 0.5, 0.75, REG.broad, [s * 0.75, s, s * 0.8], 4, 0.06);
  }
  return g.geometry();
}

function makePetals(seed) {
  const r = rng(seed), g = new GB();
  for (let k = 0; k < 3; k++) {
    const a = r() * 6.28, s = 0.75 + r() * 0.35;
    g.card(new V3((r() - 0.5) * 1.1, 0.035 + k * 0.012, (r() - 0.5) * 1.1), new V3(Math.cos(a) * s, 0, Math.sin(a) * s), new V3(Math.sin(a) * s, 0, -Math.cos(a) * s), REG.petals, WHITE, still(), new V3(0, 1, 0));
  }
  return g.geometry();
}

function makeAzalea(seed) {
  const r = rng(seed), g = new GB(), crown = new V3(0, 0.45, 0);
  for (let k = 0; k < (LITE ? 26 : 46); k++) {
    const a = r() * 6.28, el = r() * 1.4, p = new V3(Math.cos(a) * Math.cos(el) * 0.7, 0.2 + Math.sin(el) * 0.65, Math.sin(a) * Math.cos(el) * 0.7);
    leafCards(g, r, p, 1, 0.62, REG.leafBush, crown, [0.85, 1, 0.8], 0.02);
    if (k % 2) leafCards(g, r, p.clone().sub(crown).multiplyScalar(1.12).add(crown), 1, 0.3, REG.orchid, crown, k % 4 === 1 ? [1, 0.85, 1] : [1, 1, 1], 0.02);
  }
  return g.geometry();
}

// Nadelbaum: gerader Stamm, Astquirle, Nadelzweige
function makePine(seed, snow = 0) {
  const r = rng(seed), g = new GB();
  const H = 9.5;
  g.tube([new V3(0, -0.3, 0), new V3(0, 3, 0.03), new V3(0.02, 6.5, 0), new V3(0, H, 0)], [0.3, 0.22, 0.12, 0.03], 8, REG.barkPine, [1, 1, 1], (q) => [Math.max(0, q.y - 2) * 0.012, 0, 0, 0], 2, true);
  const crown = new V3(0, 5, 0);
  for (let y = 1.6; y < H - 0.3; y += 0.55 + r() * 0.15) {
    const t = (y - 1.6) / (H - 1.9);
    const L = 2.6 * (1 - t) + 0.35;
    const n = 5 + Math.floor(r() * 2);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + y * 1.3 + r() * 0.4;
      const dir = new V3(Math.cos(a), -0.12 - r() * 0.15, Math.sin(a)).normalize();
      const s = new V3(0, y, 0);
      const e = s.clone().addScaledVector(dir, L);
      e.y -= L * 0.18;
      const m = s.clone().lerp(e, 0.5); m.y += L * 0.06;
      g.tube([s, m, e], [0.05 * (1 - t) + 0.015, 0.03, 0.01], 3, REG.barkPine, [1, 1, 1], (q) => [Math.max(0, q.y - 2) * 0.015 + 0.02, 0, 0, 0], 1);
      // Nadelkarten liegen flach entlang des Astes
      const cards = Math.max(2, Math.round(L / (LITE ? 0.55 : 0.38)));
      for (let c = 0; c < cards; c++) {
        const tt = (c + 0.5) / cards;
        const at = s.clone().lerp(e, tt);
        at.y += Math.sin(tt * Math.PI) * L * 0.06;
        const along = dir.clone().multiplyScalar(0.5 * (1.2 - tt * 0.4));
        const side = new V3(-dir.z, 0, dir.x).multiplyScalar(0.55 * (1.15 - tt * 0.4));
        side.y = (r() - 0.5) * 0.3;
        const nn = new V3().subVectors(at, crown).normalize().add(new V3(0, 0.6, 0)).normalize();
        const sh = 0.8 + r() * 0.35;
        g.card(at, side, along, REG.needles, [0.86 * sh, 0.95 * sh, 0.86 * sh], [Math.max(0, at.y - 2) * 0.02 + 0.03, 1, snow, 0], nn);
      }
    }
  }
  // Spitze
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1;
    g.card(new V3(0, H - 0.3, 0), new V3(Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35), new V3(0, 0.55, 0), REG.needles, [0.9, 1, 0.9], [0.1, 1, snow, 0], new V3(Math.cos(a), 0.5, Math.sin(a)).normalize());
  }
  return g.geometry();
}

// Busch: kurze Triebe mit dichten Blättern
function makeBush(seed, rect, cl, size, snow = 0, canes = false) {
  const r = rng(seed), g = new GB();
  const crown = new V3(0, size * 0.55, 0);
  const tips = [];
  const n = canes ? 9 : 7;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + r() * 0.5;
    const out = size * (0.5 + r() * 0.5);
    const s = new V3(Math.cos(a) * 0.1, -0.1, Math.sin(a) * 0.1);
    const m = new V3(Math.cos(a) * out * 0.5, size * (canes ? 0.95 : 0.6), Math.sin(a) * out * 0.5);
    const e = new V3(Math.cos(a) * out, size * (canes ? 0.45 : 0.85) * (0.8 + r() * 0.3), Math.sin(a) * out);
    g.tube([s, m, e], [0.04, 0.025, 0.01], 3, REG.barkOak, canes ? col(0x7a4a5a) : [0.9, 0.85, 0.8], (q) => [q.y * 0.04, 0, 0, 0], 1);
    tips.push(m, e, s.clone().lerp(m, 0.6));
  }
  for (const t of tips) leafCards(g, r, t, LITE ? 2 : canes ? 3 : 4, size * (LITE ? 0.9 : 0.75), rect, crown, cl, t.y * 0.05 + 0.01, snow);
  return g.geometry();
}

// ---------------------------------------------------------------------------
// Kleine Pflanzen
// ---------------------------------------------------------------------------
const FLOWER_HEADS = {
  flowerPink: [REG.poppy, REG.clover], flowerYellow: [REG.buttercup], flowerBlue: [REG.cornflower],
  flowerWhite: [REG.daisy], flowerPurple: [REG.violet], orchid: [REG.orchid],
};
function makeFlowers(type, seed) {
  const r = rng(seed), g = new GB();
  const heads = FLOWER_HEADS[type];
  const n = 4 + Math.floor(r() * 3);
  for (let k = 0; k < n; k++) {
    const bx = (r() - 0.5) * 0.4, bz = (r() - 0.5) * 0.4, h = 0.32 + r() * 0.28;
    const top = new V3(bx + (r() - 0.5) * 0.1, h, bz + (r() - 0.5) * 0.1);
    g.tube([new V3(bx, 0, bz), new V3(bx, h * 0.5, bz), top], [0.008, 0.007, 0.006], 3, REG.white, col(0x4a6a28), (q) => [q.y * 0.25, 0, 0, 0], 1);
    const hs = (0.06 + r() * 0.035) * (type === 'orchid' ? 1.8 : 1);
    const tilt = new V3((r() - 0.5) * 0.8, 1, (r() - 0.5) * 0.8).normalize();
    const ax = new V3(1, 0, 0).sub(tilt.clone().multiplyScalar(tilt.x)).normalize();
    const ay = new V3().crossVectors(tilt, ax).normalize();
    g.card(top.clone().addScaledVector(tilt, 0.005), ax.multiplyScalar(hs), ay.multiplyScalar(hs), heads[k % heads.length], WHITE, [h * 0.25, 0.5, 0, 0], tilt);
    // zwei Blätter am Stängel
    const la = r() * 6.28;
    g.card(new V3(bx + Math.cos(la) * 0.06, 0.08, bz + Math.sin(la) * 0.06), new V3(Math.cos(la) * 0.07, 0.03, Math.sin(la) * 0.07), new V3(-Math.sin(la) * 0.03, 0.02, Math.cos(la) * 0.03), REG.leafBush, [0.85, 0.95, 0.8], [0.02, 0.5, 0, 0]);
  }
  return g.geometry();
}

// Gekreuzte Karten (Gräser, Schilf)
function makeCrossCards(rect, w, h, n, cl, seed, sway = 0.4) {
  const r = rng(seed), g = new GB();
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI + r() * 0.3;
    const ax = new V3(Math.cos(a) * w * 0.5, 0, Math.sin(a) * w * 0.5);
    const c = new V3((r() - 0.5) * 0.15, h * 0.5, (r() - 0.5) * 0.15);
    const nn = new V3(-Math.sin(a), 0.4, Math.cos(a)).normalize();
    // untere und obere Hälfte getrennt, damit sich nur oben etwas im Wind bewegt
    const lo = g.v(c.clone().sub(ax).setY(0), nn, 0, 0, rect, cl, [0, 0.3, 0, 0]);
    const ro = g.v(c.clone().add(ax).setY(0), nn, 1, 0, rect, cl, [0, 0.3, 0, 0]);
    const rt = g.v(c.clone().add(ax).setY(h), nn, 1, 1, rect, cl, [sway * h, 1, 0, 0]);
    const lt = g.v(c.clone().sub(ax).setY(h), nn, 0, 1, rect, cl, [sway * h, 1, 0, 0]);
    g.i.push(lo, ro, rt, lo, rt, lt);
  }
  return g.geometry();
}

function makeFern(seed) {
  const r = rng(seed), g = new GB();
  const n = 8;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + r() * 0.4;
    const L = 0.85 + r() * 0.3;
    const dir = new V3(Math.cos(a), 0, Math.sin(a));
    const side = new V3(-dir.z, 0, dir.x);
    const S = 5;
    const ids = [];
    for (let i = 0; i <= S; i++) {
      const t = i / S;
      const along = t * L;
      const y = Math.sin(t * Math.PI * 0.75) * L * 0.55 - t * t * 0.15;
      const c = dir.clone().multiplyScalar(along).setY(Math.max(0.02, y));
      const w = 0.24 * (1 - t * 0.75);
      const nn = new V3(0, 1, 0).addScaledVector(dir, -0.3).normalize();
      const fx = [t * 0.15, 0.6, 0, 0];
      ids.push([g.v(c.clone().addScaledVector(side, -w), nn, t, 0, REG.fern, [0.9, 1, 0.9], fx), g.v(c.clone().addScaledVector(side, w), nn, t, 1, REG.fern, [0.9, 1, 0.9], fx)]);
    }
    for (let i = 0; i < S; i++) g.i.push(ids[i][0], ids[i + 1][0], ids[i + 1][1], ids[i][0], ids[i + 1][1], ids[i][1]);
  }
  return g.geometry();
}

function makeMushroom(kind, seed) {
  const r = rng(seed), g = new GB();
  const caps = { mushroomRed: [0xc8201a, 0xfff6e8, 0.3, 0.42], mushroomBrown: [0x7a4a26, 0xe8dcc0, 0.26, 0.3], glowshroom: [0x58b8e8, 0xd8f0ff, 0.22, 0.34], lucky: [0xf2c43a, 0xfff2c0, 0.32, 0.46] }[kind];
  const n = kind === 'mushroomRed' || kind === 'lucky' ? 1 : 3;
  const glow = kind === 'glowshroom' ? 0.8 : 0;
  for (let k = 0; k < n; k++) {
    const s = k === 0 ? 1 : 0.55 + r() * 0.3;
    const bx = k === 0 ? 0 : (r() - 0.5) * 0.5, bz = k === 0 ? 0 : (r() - 0.5) * 0.5;
    const h = caps[3] * s * 1.6, cr = caps[2] * s;
    g.tube([new V3(bx, -0.02, bz), new V3(bx, h * 0.5, bz), new V3(bx, h, bz)], [cr * 0.32, cr * 0.26, cr * 0.24], 8, REG.white, col(caps[1]), still, 1);
    // Hut als flache Halbkugel, Unterseite mit Lamellen-Farbe
    const capC = new V3(bx, h - cr * 0.1, bz);
    g.blob(capC, cr, cr * 0.62, cr, 2, REG.white, (nv) => {
      const under = nv.y < -0.1;
      const d = under ? -0.55 : (fbm3(nv.x * 3 + k, nv.y * 3, nv.z * 3) - 0.5) * 0.08;
      return { d, c: under ? col(0xe8dcc8) : col(caps[0]) };
    }, [0, 0, 0, glow]);
    if (kind === 'mushroomRed') {
      for (let i = 0; i < 9; i++) {
        const a = r() * 6.28, el = 0.35 + r() * 0.9;
        const nv = new V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
        const p = capC.clone().add(new V3(nv.x * cr, nv.y * cr * 0.62, nv.z * cr));
        g.blob(p, cr * 0.1, cr * 0.045, cr * 0.1, 1, REG.white, () => ({ d: 0, c: col(0xfffaf0) }), [0, 0, 0, 0]);
      }
    }
  }
  return g.geometry();
}

// ---------------------------------------------------------------------------
// Felsen (eigenes Material mit Steinstruktur)
// ---------------------------------------------------------------------------
function makeRock(kind, seed) {
  const r = rng(seed), g = new GB();
  const P = {
    rock: [0.95, 0.62, 0.8, 0.28, 0x8a8780, 0], mossrock: [0.85, 0.6, 0.75, 0.25, 0x7e7c74, 1], boulder: [1.4, 1.25, 1.15, 0.22, 0x86837a, 0.3],
    icerock: [1.0, 1.0, 0.65, 0.16, 0xc8dcf0, 0], standingstone: [0.42, 1.25, 0.28, 0.12, 0x7e7c78, 0.6], mesa: [1.6, 1.8, 1.35, 0.14, 0xb86a42, 0],
  }[kind];
  const [sx, sy, sz, amp, hex, moss] = P;
  const base = new THREE.Color(hex), mc = new THREE.Color(0x4e6a26);
  const o = r() * 100;
  const center = new V3(0, kind === 'standingstone' ? sy * 0.85 : kind === 'mesa' ? sy * 0.95 : sy * 0.55, 0);
  g.blob(center, sx, sy, sz, 4, REG.white, (n) => {
    let d = (fbm3(n.x * 1.6 + o, n.y * 1.6, n.z * 1.6) - 0.5) * 2 * amp + (fbm3(n.x * 5 + o, n.y * 5, n.z * 5) - 0.5) * amp * 0.35;
    if (kind === 'mesa') d += Math.round(n.y * 4) * 0.02 + Math.max(0, n.y - 0.6) * -0.4;
    if (n.y < -0.3) d -= (n.y + 0.3) * 0.5; // flache Unterseite
    const c = base.clone().multiplyScalar(0.82 + noise3(n.x * 6 + o, n.y * 6, n.z * 6) * 0.3);
    if (kind === 'mesa') c.lerp(new THREE.Color(0xe2a66c), (Math.sin(n.y * 14) * 0.5 + 0.5) * 0.4);
    if (moss) c.lerp(mc, Math.min(1, Math.max(0, (n.y - 0.25) * 2.2 + (noise3(n.x * 4 + o, n.y * 4, n.z * 4) - 0.5) * 1.2)) * moss);
    return { d, c: [c.r, c.g, c.b] };
  }, [0, 0, kind === 'icerock' ? 0.15 : 0, 0]);
  return g.geometry();
}

function makeLog(seed, stump) {
  const r = rng(seed), g = new GB();
  if (stump) {
    const trunk = g.tube([new V3(0, -0.2, 0), new V3(0, 0.3, 0.01), new V3(0, 0.62, 0)], [0.46, 0.43, 0.42], 12, REG.barkOak, [1, 1, 1], still, 2);
    for (let k = 0; k < 5; k++) {
      const a = k * 1.26 + r() * 0.5;
      g.tube([new V3(Math.cos(a) * 0.3, 0.25, Math.sin(a) * 0.3), new V3(Math.cos(a) * 0.62, -0.02, Math.sin(a) * 0.62), new V3(Math.cos(a) * 0.9, -0.2, Math.sin(a) * 0.9)], [0.16, 0.09, 0.03], 5, REG.barkOak, [1, 1, 1], still, 1);
    }
    g.cutFace(trunk[2], new V3(0, 1, 0), REG.rings);
  } else {
    const L = 1.55;
    const trunk = g.tube([new V3(-L, 0.34, 0), new V3(0, 0.37, 0.02), new V3(L, 0.33, 0)], [0.36, 0.37, 0.34], 12, REG.barkOak, col(0xd8d0c4), still, 2);
    g.cutFace(trunk[2], new V3(1, 0, 0), REG.rings);
    g.cutFace(trunk[0], new V3(-1, 0, 0), REG.rings);
  }
  return g.geometry();
}
function discCap(g, c, n, rad, rect) {
  const up = Math.abs(n.y) > 0.9 ? new V3(1, 0, 0) : new V3(0, 1, 0);
  const a = new V3().crossVectors(n, up).normalize(), b = new V3().crossVectors(n, a).normalize();
  const ci = g.v(c, n, 0.5, 0.5, rect, WHITE, still());
  const ids = [];
  for (let j = 0; j <= 16; j++) {
    const t = (j / 16) * Math.PI * 2;
    ids.push(g.v(c.clone().addScaledVector(a, Math.cos(t) * rad).addScaledVector(b, Math.sin(t) * rad), n, 0.5 + Math.cos(t) * 0.47, 0.5 + Math.sin(t) * 0.47, rect, WHITE, still()));
  }
  for (let j = 0; j < 16; j++) g.i.push(ci, ids[j], ids[j + 1]);
}

function makeLily(seed) {
  const r = rng(seed), g = new GB();
  for (let k = 0; k < 2; k++) {
    const c = new V3(k ? 0.28 : -0.1, 0.02, k ? 0.2 : -0.05), rad = k ? 0.22 : 0.36;
    const rot = r() * 6.28;
    discCap(g, c, new V3(0, 1, 0), rad, REG.lily);
    const last = g.p.length / 3 - 17;
    for (let j = 0; j <= 16; j++) {
      const ix = (last + j) * 2;
      g.uv[ix] -= 0.5; g.uv[ix + 1] -= 0.5;
      const u = g.uv[ix], v = g.uv[ix + 1];
      g.uv[ix] = 0.5 + u * Math.cos(rot) - v * Math.sin(rot); g.uv[ix + 1] = 0.5 + u * Math.sin(rot) + v * Math.cos(rot);
    }
  }
  if (r() < 0.6) {
    const p = new V3(-0.1, 0.06, -0.05);
    for (let k = 0; k < 2; k++) g.card(p, new V3(0.09, 0, 0).applyAxisAngle(new V3(0, 1, 0), k * 1.57), new V3(0, 0.07, 0), REG.daisy, col(0xffd8e8), [0, 0, 0, 0]);
  }
  return g.geometry();
}

function makeCactus(seed, small) {
  const r = rng(seed), g = new GB();
  if (small) {
    g.blob(new V3(0, 0.32, 0), 0.32, 0.4, 0.32, 3, REG.cactus, (n) => ({ d: Math.cos(Math.atan2(n.z, n.x) * 12) * 0.04, c: [1, 1, 1] }), [0, 0, 0, 0]);
    // Kugel-UVs aus der Richtung
    const pos = g.p, uv = g.uv;
    for (let k = 0; k < pos.length / 3; k++) { uv[k * 2] = Math.atan2(pos[k * 3 + 2], pos[k * 3]) / (Math.PI * 2) + 0.5; uv[k * 2 + 1] = pos[k * 3 + 1] * 1.2; }
    g.card(new V3(0, 0.74, 0), new V3(0.09, 0, 0), new V3(0, 0, 0.09), REG.clover, WHITE, [0, 0, 0, 0], new V3(0, 1, 0));
    return g.geometry();
  }
  const H = 3.4;
  g.tube([new V3(0, -0.2, 0), new V3(0, 1.5, 0), new V3(0.03, 2.8, 0), new V3(0, H, 0)], [0.3, 0.3, 0.29, 0.25], 12, REG.cactus, [1, 1, 1], still, 1, true);
  for (const [sx, hy, hh] of [[1, 1.3, 1.2], [-1, 1.8, 0.9]]) {
    if (r() < 0.15) continue;
    g.tube([new V3(0, hy, 0), new V3(sx * 0.55, hy + 0.05, 0), new V3(sx * 0.75, hy + 0.35, 0), new V3(sx * 0.76, hy + 0.35 + hh, 0)], [0.2, 0.19, 0.19, 0.16], 10, REG.cactus, [1, 1, 1], still, 1, true);
  }
  return g.geometry();
}

function makeTwigs(seed, pale) {
  const r = rng(seed), g = new GB();
  const cl = pale ? col(0xd8d2c4) : col(0x8a6a48);
  const n = pale ? 4 : 26;
  for (let k = 0; k < n; k++) {
    if (pale) {
      const a = r() * 3.14, L = 0.5 + r() * 0.6;
      const c = new V3((r() - 0.5) * 0.8, 0.06, (r() - 0.5) * 0.4);
      const d = new V3(Math.cos(a), 0.05, Math.sin(a));
      g.tube([c.clone().addScaledVector(d, -L / 2), c, c.clone().addScaledVector(d, L / 2)], [0.05, 0.06, 0.045], 6, REG.barkOak, cl, still, 1, true);
    } else {
      const a = r() * 6.28, el = 0.2 + r() * 1.1;
      const d = new V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
      const L = 0.35 + r() * 0.4;
      const s = new V3(0, 0.05, 0), m = s.clone().addScaledVector(d, L * 0.5).add(new V3((r() - 0.5) * 0.1, 0, (r() - 0.5) * 0.1));
      g.tube([s, m, s.clone().addScaledVector(d, L)], [0.018, 0.012, 0.005], 3, REG.barkOak, cl, (q) => [q.y * 0.1, 0, 0, 0], 1);
    }
  }
  if (!pale) for (let k = 0; k < 5; k++) { const a = k * 1.25; g.card(new V3(Math.cos(a) * 0.2, 0.3, Math.sin(a) * 0.2), new V3(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3), new V3(0, 0.28, 0), REG.twigs, [1, 1, 1], [0.03, 0.5, 0, 0]); }
  return g.geometry();
}

function makeSnowman(seed) {
  const g = new GB();
  const snowF = (n) => ({ d: (noise3(n.x * 5, n.y * 5, n.z * 5) - 0.5) * 0.06, c: [0.96, 0.97, 1] });
  g.blob(new V3(0, 0.4, 0), 0.5, 0.45, 0.5, 3, REG.white, snowF, [0, 0, 0.2, 0]);
  g.blob(new V3(0, 1.0, 0), 0.36, 0.33, 0.36, 3, REG.white, snowF, [0, 0, 0.2, 0]);
  g.blob(new V3(0, 1.45, 0), 0.25, 0.24, 0.25, 3, REG.white, snowF, [0, 0, 0.2, 0]);
  g.tube([new V3(0, 1.45, 0.22), new V3(0, 1.45, 0.42)], [0.04, 0.005], 6, REG.white, col(0xe86a1e), still, 1);
  for (const s of [-1, 1]) {
    g.blob(new V3(s * 0.09, 1.52, 0.21), 0.03, 0.03, 0.02, 1, REG.white, () => ({ d: 0, c: [0.05, 0.05, 0.06] }), still());
    g.tube([new V3(s * 0.3, 1.05, 0), new V3(s * 0.6, 1.25, 0.05), new V3(s * 0.8, 1.42, 0)], [0.025, 0.018, 0.008], 4, REG.barkOak, [1, 1, 1], still, 1);
  }
  return g.geometry();
}

// Beeren für Beerensträucher (gleiche Lage wie im Busch)
export function makeRealBerries(seed = 5) {
  const r = rng(seed), g = new GB();
  for (let k = 0; k < 34; k++) {
    const a = r() * 6.28, el = r() * 1.2 - 0.2;
    const p = new V3(Math.cos(a) * Math.cos(el) * 0.72, 0.55 + Math.sin(el) * 0.5, Math.sin(a) * Math.cos(el) * 0.72);
    for (let j = 0; j < 3; j++) g.blob(p.clone().add(new V3((r() - 0.5) * 0.08, (r() - 0.5) * 0.08, (r() - 0.5) * 0.08)), 0.045, 0.045, 0.045, 1, REG.white, () => ({ d: 0, c: col(0xb8141e) }), [0.03, 0, 0, 0]);
  }
  return g.geometry();
}

// ---------------------------------------------------------------------------
// Materialien
// ---------------------------------------------------------------------------
// opts.ghost: durchsichtiger Doppelgänger, opts.depth: nur Tiefe, opts.shadow: Schattenmaterial
function patchFoliage(m, opts) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = timeUniform;
    sh.uniforms.uFocus = focusUniform;
    if (opts.ghost) sh.uniforms.uSee = m.userData.uSee;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aRect;
attribute vec4 aFx;
varying vec4 vRect;
varying vec4 vFx;
varying vec3 vViewP2;
uniform float uTime;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vRect = aRect; vFx = aFx;
{
#ifdef USE_INSTANCING
  vec3 wip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#else
  vec3 wip = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
#endif
  float ph = wip.x * 0.31 + wip.z * 0.23;
  float gust = 0.6 + 0.4 * sin(uTime * 0.7 + ph * 0.5);
  transformed.x += sin(uTime * 1.3 + ph + position.y * 0.3) * aFx.x * gust;
  transformed.z += cos(uTime * 1.1 + ph * 1.3 + position.y * 0.25) * aFx.x * 0.8 * gust;
  float fl = aFx.y * aFx.x;
  transformed += vec3(sin(uTime * 5.3 + position.x * 7.0 + ph), sin(uTime * 4.1 + position.z * 6.0), cos(uTime * 4.7 + position.y * 5.0)) * fl * 0.08;
}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvViewP2 = mvPosition.xyz;');
    let fs = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vRect;
varying vec4 vFx;
varying vec3 vViewP2;
uniform vec3 uFocus;
${opts.ghost ? 'uniform float uSee;' : ''}`)
      .replace('#include <map_fragment>', `
vec2 auv = vRect.xy + fract(vMapUv) * vRect.zw;
vec2 agx = dFdx(vMapUv) * vRect.zw, agy = dFdy(vMapUv) * vRect.zw;
#ifdef USE_MAP
  vec4 sampledDiffuseColor = textureGrad(map, auv, agx, agy);
  diffuseColor *= sampledDiffuseColor;
#endif`);
    if (!opts.shadow) {
      fs = fs
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 nW = inverseTransformDirection(normalize(vNormal), viewMatrix);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 1.0), clamp(vFx.z * smoothstep(-0.2, 0.5, nW.y) * 1.6, 0.0, 1.0));
}`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#ifdef USE_NORMALMAP_TANGENTSPACE\ntbn[2] = normal;\n#endif\n#endif')
        .replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = textureGrad( normalMap, auv, agx, agy ).xyz * 2.0 - 1.0;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vFx.w * 1.5;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  // Blätter lassen Gegenlicht durch
  float back = pow(clamp(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0, 1.0), 4.0);
  reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * back * 0.45 * vFx.y;
}
#endif`);
    }
    if (opts.ghost) {
      fs = fs.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
{
  float seeA = 1.0;
  float vd = -vViewP2.z;
  float fd = -uFocus.z;
  if (fd > 0.0 && vd < fd - 0.5) {
    vec2 onRay = uFocus.xy * (vd / fd);
    seeA = mix(0.2, 1.0, smoothstep(0.7, 2.4, length(vViewP2.xy - onRay)));
  }
  seeA *= smoothstep(0.35, 1.3, vd);
  diffuseColor.a = mix(1.0, seeA, uSee);
}`);
    }
    sh.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => 'realfol' + (opts.ghost ? 'g' : '') + (opts.depth ? 'd' : '') + (opts.shadow ? 's' : '');
}

function foliageMaterial(opts = {}) {
  const { map, nmap } = decorAtlas();
  let m;
  if (opts.shadow) {
    m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.45 });
  } else {
    m = new THREE.MeshStandardMaterial({ map, normalMap: nmap, vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.78, metalness: 0 });
    m.normalScale.set(0.8, 0.8);
    if (!opts.ghost && !opts.depth) m.alphaToCoverage = true;
    if (opts.depth) { m.colorWrite = false; m.transparent = true; m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 2; }
    if (opts.ghost) { m.transparent = true; m.depthWrite = false; m.depthFunc = THREE.LessEqualDepth; m.userData.uSee = { value: 0 }; }
  }
  patchFoliage(m, opts);
  return m;
}

// Felsen: Steinstruktur dreifach projiziert (ohne Verzerrung), mit Farbe aus den Ecken (Moos, Tönung)
function patchRock(m, opts) {
  const tex = groundTextures();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tGAlb = { value: tex.alb };
    sh.uniforms.tGNrm = { value: tex.nrm };
    sh.uniforms.uFocus = focusUniform;
    if (opts.ghost) sh.uniforms.uSee = m.userData.uSee;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFx;\nvarying vec3 vOP;\nvarying vec3 vON;\nvarying vec4 vFx;\nvarying vec3 vViewP2;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal; vFx = aFx;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvViewP2 = mvPosition.xyz;');
    let fs = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2DArray tGAlb;
uniform sampler2DArray tGNrm;
uniform vec3 uFocus;
varying vec3 vOP;
varying vec3 vON;
varying vec4 vFx;
varying vec3 vViewP2;
${opts.ghost ? 'uniform float uSee;' : ''}`)
      .replace('#include <map_fragment>', `
vec3 tw = pow(abs(normalize(vON)), vec3(4.0));
tw /= (tw.x + tw.y + tw.z);
vec3 tp = vOP * 0.55;
vec3 rk = texture(tGAlb, vec3(tp.zy, 7.0)).rgb * tw.x + texture(tGAlb, vec3(tp.xz, 7.0)).rgb * tw.y + texture(tGAlb, vec3(tp.xy, 7.0)).rgb * tw.z;
vec3 rn = (texture(tGNrm, vec3(tp.zy, 7.0)).xyz * tw.x + texture(tGNrm, vec3(tp.xz, 7.0)).xyz * tw.y + texture(tGNrm, vec3(tp.xy, 7.0)).xyz * tw.z) * 2.0 - 1.0;
diffuseColor.rgb *= rk * 3.2;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.82, 0.25, vFx.z * 4.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(rn.x, 0.0, rn.y, 0.0)).xyz * 0.35);');
    if (opts.ghost) {
      fs = fs.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
{
  float seeA = 1.0;
  float vd = -vViewP2.z;
  float fd = -uFocus.z;
  if (fd > 0.0 && vd < fd - 0.5) {
    vec2 onRay = uFocus.xy * (vd / fd);
    seeA = mix(0.2, 1.0, smoothstep(0.7, 2.4, length(vViewP2.xy - onRay)));
  }
  seeA *= smoothstep(0.35, 1.3, vd);
  diffuseColor.a = mix(1.0, seeA, uSee);
}`);
    }
    sh.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => 'realrock' + (opts.ghost ? 'g' : '') + (opts.depth ? 'd' : '');
}

function rockMaterial(opts = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  if (opts.depth) { m.colorWrite = false; m.transparent = true; m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 2; }
  if (opts.ghost) { m.transparent = true; m.depthWrite = false; m.depthFunc = THREE.LessEqualDepth; m.userData.uSee = { value: 0 }; }
  patchRock(m, opts);
  return m;
}

let mats = null;
export function realMaterials() {
  if (mats) return mats;
  const foliage = foliageMaterial();
  foliage.userData.ghost = () => ({ depth: foliageMaterial({ depth: true }), color: foliageMaterial({ ghost: true }) });
  const rock = rockMaterial();
  rock.userData.ghost = () => ({ depth: rockMaterial({ depth: true }), color: rockMaterial({ ghost: true }) });
  const cave = rockMaterial();
  cave.userData.ghost = rock.userData.ghost;
  mats = { foliage, rock, cave, foliageShadow: foliageMaterial({ shadow: true }) };
  return mats;
}

const ROCKS = new Set(['rock', 'mossrock', 'boulder', 'icerock', 'standingstone', 'mesa']);

// Liefert {geo, mat, depthMat} für einen Deko-Typ oder null (dann bleibt die bisherige Form)
export function makeRealDecor(type, seed = 1) {
  const M = realMaterials();
  let geo = null;
  switch (type) {
    case 'oak': case 'oak2': case 'birch': case 'deadtree': case 'cherry': case 'jungletree': geo = makeTree(type, seed); break;
    case 'bamboo': geo = makeBamboo(seed); break;
    case 'palm': geo = makePalm(seed); break;
    case 'banana': geo = makeBanana(seed); break;
    case 'bigleaf': geo = makeBigleaf(seed); break;
    case 'petals': geo = makePetals(seed); break;
    case 'edelweiss': geo = makeFlowers('flowerWhite', seed); break;
    case 'gentian': geo = makeFlowers('flowerBlue', seed); break;
    case 'azalea': case 'alpenrose': geo = makeAzalea(seed); break;
    case 'orchid': geo = makeFlowers(type, seed); break;
    // behauene Steine: Grundform wie in der Pixel-Grafik, aber mit Steinstruktur
    case 'pathstone': case 'lantern': case 'fallenlantern': case 'ruinblock': case 'ruinpillar': case 'shellstone': case 'cairn': case 'summitflag': case 'peakstone':
      return { geo: makeDecorGeometry(type, seed), mat: M.rock };
    case 'pine': geo = makePine(seed); break;
    case 'snowpine': geo = makePine(seed, 0.85); break;
    case 'bush': case 'berrybush': geo = makeBush(seed, REG.leafBush, [0.9, 1, 0.9], 1.1); break;
    case 'snowbush': geo = makeBush(seed, REG.leafBush, [0.8, 0.9, 0.85], 1.0, 0.8); break;
    case 'bramble': geo = makeBush(seed, REG.bramble, [1, 1, 1], 2.0, 0, true); break;
    case 'flowerPink': case 'flowerYellow': case 'flowerBlue': case 'flowerWhite': case 'flowerPurple': geo = makeFlowers(type, seed); break;
    case 'tallgrass': geo = makeCrossCards(REG.grassCard, 0.6, 1.1, 3, [1, 1, 1], seed); break;
    case 'grass': geo = makeCrossCards(REG.grassCard, 0.45, 0.55, 3, [1, 1, 1], seed); break;
    case 'beachgrass': geo = makeCrossCards(REG.grassCard, 0.62, 1.05, 4, [1.05, 1, 0.66], seed); break;
    case 'seaweed': geo = makeCrossCards(REG.grassCard, 0.5, 0.7, 3, [0.6, 0.75, 0.4], seed); break;
    case 'reed': geo = makeCrossCards(REG.reedCard, 0.7, 2.1, 3, [1, 1, 1], seed, 0.12); break;
    case 'fern': geo = makeFern(seed); break;
    case 'mushroomRed': case 'mushroomBrown': case 'glowshroom': geo = makeMushroom(type, seed); break;
    case 'log': geo = makeLog(seed, false); break;
    case 'stump': geo = makeLog(seed, true); break;
    case 'lily': geo = makeLily(seed); break;
    case 'cactus': geo = makeCactus(seed, false); break;
    case 'smallcactus': geo = makeCactus(seed, true); break;
    case 'drybush': geo = makeTwigs(seed, false); break;
    case 'bones': geo = makeTwigs(seed, true); break;
    case 'snowman': geo = makeSnowman(seed); break;
    case 'berries': geo = makeRealBerries(seed); break;
    default:
      if (ROCKS.has(type)) return { geo: makeRock(type, seed), mat: M.rock };
      return null;
  }
  return { geo, mat: M.foliage, depthMat: M.foliageShadow };
}

export function makeRealLuckyShroom() {
  return makeMushroom('lucky', 7);
}

// Höhle in lokalen Koordinaten, Eingang nach +Z. Hinter dem Überhang
// bleibt ein echter Hohlraum, mit dunklem Fels im Inneren.
export function makeRealCave(rock, cover, seed, leafy) {
  const r = rng(seed), g = new GB(), plants = new GB();
  const stone = new THREE.Color(rock), moss = new THREE.Color(cover);
  function slab(x, y, z, w, h, d, shade = 1) {
    const off = r() * 80;
    const base = stone.clone().multiplyScalar(shade * (0.8 + r() * 0.3));
    g.blob(new V3(x, y, z), w, h, d, w < 0.5 ? 1 : LITE || !GFX.real ? 3 : 5, REG.white, n => {
      const grit = fbm3(off + n.x * 4, n.y * 6, n.z * 4);
      const ledge = noise3(off + n.x, n.y * 2.8, n.z);
      // Abgeflachte Bruchkanten statt runder Findlinge
      const shape = Math.pow(n.x ** 4 + n.y ** 4 + n.z ** 4, -0.21);
      const c = base.clone().multiplyScalar(0.55 + grit * 0.65 + n.y * 0.23);
      if (shade > 0.45) c.lerp(moss, THREE.MathUtils.smoothstep(n.y + grit * 0.85, 0.91, 1.38) * 0.84);
      return { d: shape - 1 + (ledge - 0.5) * 0.3 + (grit - 0.5) * 0.16, c: c.toArray() };
    }, still());
  }
  slab(0, 0.84, -1.36, 2.45, 1.61, 1.2, 0.45);
  slab(0, 0.72, -0.52, 1.84, 1.38, 0.61, 0.036);
  for (const s of [-1, 1]) {
    slab(s * 2.12, 0.48, -0.36, 0.92, 1.39, 1.46);
    slab(s * 1.82, 0.42, 0.78, 0.75, 0.83, 0.94);
    slab(s * 1.63, 1.34, 0.49, 0.71, 0.77, 1.03);
    slab(s * 1.38, 1.87, 0.35, 0.76, 0.54, 1.22);
    for (let j = 0; j < 8; j++) {
      const w = 0.1 + r() * 0.32;
      slab(s * (1.84 + r() * 1.1), 0.03, 1.2 + r() * 0.7, w, w * 0.73, w * 0.84);
    }
  }
  slab(0.09, 2.26, 0.03, 1.78, 0.59, 1.73);
  slab(-0.54, 2.6, -0.82, 1.76, 0.82, 1.32);
  slab(1.33, 2.23, -0.76, 1.05, 0.66, 1.1);
  if (leafy) {
    for (const s of [-1, 1]) {
      const p = new V3(s * 2.31, 0.36, 1.54);
      leafCards(plants, r, p, 12, 0.87, REG.leafBush, p, WHITE, 0.035);
      for (let i = 0; i < 4; i++) {
        const x = s * (0.48 + i * 0.29), len = 0.3 + r() * 0.62;
        const vine = [0, 0.32, 0.62, 1].map(t => new V3(x + Math.sin(i + t * 5) * 0.055, 2.6 - t * len, 1.25 + 0.55 * Math.sin(t * 1.9)));
        plants.tube(vine, [0.026, 0.02, 0.014, 0.007], 4, REG.white, col(0x59612a), still);
        for (const v of vine) leafCards(plants, r, v, 3, 0.32, REG.leafBush, v, WHITE, 0.01, 0, 0.7);
      }
    }
  }
  const geo = g.geometry();
  if (!GFX.real) geo.setAttribute('gloss', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1));
  return { rock: geo, leaves: leafy ? plants.geometry() : null };
}

// Kleine Leuchtpilze flankieren ausschließlich die Eingangsseite.
export function caveLights(smooth) {
  const g = new GB();
  for (const side of [-1, 1]) {
    for (const [x, z, h] of [[2.14, 1.85, 0.68], [2.47, 1.97, 0.42], [1.95, 2.03, 0.29]]) {
      const p = new V3(side * x, 0, z);
      g.tube([p, p.clone().add(new V3(side * 0.05, h * 0.5, 0)), p.clone().setY(h)],
        [h * 0.13, h * 0.082, h * 0.12], smooth ? 7 : 4, REG.white, col(0xffdfa0), still);
      g.blob(p.clone().setY(h), h * 0.39, h * 0.28, h * 0.39, smooth ? 2 : 0, REG.white, n => ({
        d: n.y < 0 ? n.y * 0.64 : 0, c: col(n.y > 0.35 ? 0xff9229 : 0xffde73),
      }), still());
    }
  }
  return g.geometry();
}

// Weicher Lichtschein dicht an den Pilzkappen, auch ohne Nachbearbeitung.
export function caveGlow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const halo = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  halo.addColorStop(0, '#fff');
  halo.addColorStop(0.35, 'rgba(255,255,255,0.42)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), color: 0xffaa44,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
}

// Gepolsterter Boden mit gewundenen Zweigen und losen Halmen am Rand.
// Einheitsradius, die Höhe bleibt bei allen Familien gleich.
export function makeRealNest() {
  const g = new GB(), r = rng(198);
  const at = (a, rad, y) => new V3(Math.cos(a) * rad, y, Math.sin(a) * rad);
  g.blob(new V3(0, 0.015, 0), 0.98, 0.092, 0.98, 8, REG.white, n => ({
    d: r() * 0.025, c: col(n.y > 0.52 ? 0xbe894c : 0x85542e),
  }), still());
  const firstTwig = g.i.length;
  for (let i = 0; i < (GFX.real ? 14 : 8); i++) {
    const branch = [];
    for (let j = 0; j <= 48; j++) {
      const a = j * Math.PI / 24;
      branch.push(at(a, 0.89 + Math.sin(i * 5 + a * 4) * 0.066, 0.055 + i * 0.009 + 0.04 * Math.cos(i * 3 + a * 5)));
    }
    g.tube(branch, branch.map(() => 0.024 + r() * 0.013), 5, REG.barkOak, col(i % 3 ? 0xffca87 : 0xa6643e), still, 1);
  }
  const straw = [0xffcf72, 0xe9a856, 0xc07e38, 0x985e31, 0xffde94];
  for (let i = 0; i < (GFX.real ? 520 : 270); i++) {
    const a = r() * Math.PI * 2, rad = i % 3 ? 0.79 + r() * 0.18 : Math.sqrt(r()) * 0.82;
    const y = i % 3 ? 0.12 + r() * 0.084 : 0.105 - rad * rad * 0.05;
    const span = 0.08 + r() * 0.24;
    g.tube([at(a - span, rad - 0.07, y - 0.01), at(a, rad, y + 0.017), at(a + span, rad + r() * 0.09, y)],
      [0.005, 0.013, 0.002], 3, REG.white, col(straw[i % straw.length]), still);
  }
  // Die Röhren haben nach innen gewickelte Dreiecke. Für Licht auf
  // den Oberseiten der Halme die Außenseite nach außen drehen.
  for (let i = firstTwig; i < g.i.length; i += 3) [g.i[i], g.i[i + 1]] = [g.i[i + 1], g.i[i]];
  return g.geometry();
}
