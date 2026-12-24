// Kleine Hindernisse, auf die man springen kann: Steine, Baumstämme, Baumstümpfe, Kisten …
// Die Oberfläche wird aus dem sichtbaren Modell berechnet, damit die Pfoten in jeder Grafikstufe
// wirklich auf dem Stein stehen und nicht darüber schweben.

export const FOOTING = 0.3; // so weit unter der Oberfläche darf ein Tier noch sein, um oben zu landen
const CELL = 0.1; // Rasterweite der Oberfläche (im Maß des Modells)
const SLOPE = 1.6; // steilste Neigung. Ein Tier steht auf vier Pfoten und kippt nicht in jede Kante
const GRID = 4;
const cellKey = (a, b) => a * 10000 + b;

// Höhenraster eines Modells. cap: Teile darüber (Mast, Dach) zählen nicht, reach: höchstens so weit von der Mitte
export function surfaceOf(geo, cap = Infinity, reach = null) {
  const P = geo.attributes.position, I = geo.index, n = I ? I.count : P.count;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const x0 = reach ? -reach[0] : bb.min.x, x1 = reach ? reach[0] : bb.max.x;
  const z0 = reach ? -reach[1] : bb.min.z, z1 = reach ? reach[1] : bb.max.z;
  const w = Math.ceil((x1 - x0) / CELL) + 1, d = Math.ceil((z1 - z0) / CELL) + 1;
  const h = new Float32Array(w * d);
  const v = [0, 1, 2].map(() => [0, 0, 0]);
  for (let t = 0; t < n; t += 3) {
    for (let k = 0; k < 3; k++) {
      const i = I ? I.getX(t + k) : t + k;
      v[k][0] = (P.getX(i) - x0) / CELL; v[k][1] = P.getY(i); v[k][2] = (P.getZ(i) - z0) / CELL;
    }
    const [a, b, c] = v;
    if (Math.max(a[1], b[1], c[1]) > cap) continue;
    const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(det) < 1e-9) continue; // steht senkrecht
    const i0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))), i1 = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0])));
    const j0 = Math.max(0, Math.ceil(Math.min(a[2], b[2], c[2]))), j1 = Math.min(d - 1, Math.floor(Math.max(a[2], b[2], c[2])));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const p = ((b[2] - c[2]) * (i - c[0]) + (c[0] - b[0]) * (j - c[2])) / det;
      const q = ((c[2] - a[2]) * (i - c[0]) + (a[0] - c[0]) * (j - c[2])) / det;
      if (p < -1e-6 || q < -1e-6 || p + q > 1 + 1e-6) continue;
      const y = p * a[1] + q * b[1] + (1 - p - q) * c[1];
      if (y > h[j * w + i]) h[j * w + i] = y;
    }
  }
  const mask = h.map((y) => (y > 0.1 ? 1 : 0));
  // Neigung begrenzen (einmal hin, einmal zurück) und glätten
  const near = [[-1, 0, 1], [0, -1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2]];
  for (const s of [1, -1]) for (let k = 0; k < w * d; k++) {
    const c = s > 0 ? k : w * d - 1 - k, i = c % w, j = (c - i) / w;
    for (const [di, dj, l] of near) {
      const a = i + di * s, b = j + dj * s;
      if (a >= 0 && b >= 0 && a < w && b < d) h[c] = Math.max(h[c], h[b * w + a] - l * CELL * SLOPE);
    }
  }
  const out = new Float32Array(w * d);
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
    let sum = 0, cnt = 0;
    for (let b = Math.max(0, j - 1); b <= Math.min(d - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(w - 1, i + 1); a++) { sum += h[b * w + a]; cnt++; }
    out[j * w + i] = sum / cnt;
  }
  return { x0, z0, w, d, h: out, mask, r: Math.hypot(Math.max(-x0, x1), Math.max(-z0, z1)) };
}

// Runde, ebene Fläche (Kiste, Fass, Säulenstumpf)
export const discOf = (r, h) => ({ r, top: h });

export class Props {
  constructor() {
    this.cells = new Map();
    this.found = { h: 0, prop: null };
  }

  add(surface, x, y, z, rot = 0, s = 1) {
    const p = { surface, x, y, z, s, c: Math.cos(rot), d: Math.sin(rot) }, R = surface.r * s;
    for (let a = Math.floor((x - R) / GRID); a <= Math.floor((x + R) / GRID); a++) for (let b = Math.floor((z - R) / GRID); b <= Math.floor((z + R) / GRID); b++) {
      const k = cellKey(a, b);
      (this.cells.get(k) || this.cells.set(k, []).get(k)).push(p);
    }
    return p;
  }

  // Höhe der Oberfläche an dieser Stelle, daneben -Infinity
  height(p, x, z) {
    const f = p.surface, dx = (x - p.x) / p.s, dz = (z - p.z) / p.s;
    if (f.top !== undefined) return dx * dx + dz * dz <= f.r * f.r ? p.y + f.top * p.s : -Infinity;
    const u = (dx * p.c - dz * p.d - f.x0) / CELL, v = (dx * p.d + dz * p.c - f.z0) / CELL;
    if (u < 0 || v < 0 || u > f.w - 1 || v > f.d - 1 || !f.mask[Math.round(v) * f.w + Math.round(u)]) return -Infinity;
    const i = Math.min(f.w - 2, Math.floor(u)), j = Math.min(f.d - 2, Math.floor(v)), a = u - i, b = v - j, k = j * f.w + i;
    return p.y + p.s * ((f.h[k] * (1 - a) + f.h[k + 1] * a) * (1 - b) + (f.h[k + f.w] * (1 - a) + f.h[k + f.w + 1] * a) * b);
  }

  // Höchste Stelle im Umkreis
  peak(p, x, z, r) {
    let top = -Infinity;
    for (let a = -r; a <= r; a += 0.15) for (let b = -r; b <= r; b += 0.15) if (a * a + b * b <= r * r) top = Math.max(top, this.height(p, x + a, z + b));
    return top;
  }

  // Worauf steht ein Tier in Höhe y? perch = worauf es gerade steht
  under(x, z, y, perch) {
    const list = this.cells.get(cellKey(Math.floor(x / GRID), Math.floor(z / GRID))), out = this.found;
    out.h = -Infinity;
    out.prop = null;
    if (list) for (const p of list) {
      const h = this.height(p, x, z);
      if (h > out.h && (p === perch || y >= h - FOOTING)) { out.h = h; out.prop = p; }
    }
    return out;
  }

  // Erstes Hindernis in Richtung (dx, dz) und der Platz darauf. Leichtes Danebenzielen ist erlaubt.
  ahead(x, z, dx, dz, range, skip) {
    const at = (t, o) => {
      const px = x + dx * t + dz * o, pz = z + dz * t - dx * o;
      let h = -Infinity;
      for (const p of this.cells.get(cellKey(Math.floor(px / GRID), Math.floor(pz / GRID))) || []) if (p !== skip) h = Math.max(h, this.height(p, px, pz));
      return h;
    };
    for (const o of [0, 0.25, -0.25, 0.5, -0.5]) {
      for (let t = 0; t <= range; t += 0.1) {
        if (at(t, o) === -Infinity) continue;
        let end = t;
        while (end < t + 1.6 && at(end + 0.1, o) > -Infinity) end += 0.1;
        const mid = (t + end) / 2;
        return { x: x + dx * mid + dz * o, z: z + dz * mid - dx * o, y: at(mid, o) };
      }
    }
    return null;
  }
}
