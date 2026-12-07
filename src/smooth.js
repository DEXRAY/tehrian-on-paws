// Macht aus Voxel-Bauplänen (Liste von Quadern) weiche, organische Formen.
// Jeder Quader wird zu einem abgerundeten Körper, alle werden sanft verschmolzen
// (Abstandsfeld / Signed Distance Field) und dann als Oberfläche extrahiert (Surface Nets).
import * as THREE from '../vendor/three.module.js';

const TAG = { none: 0, leaf: 1, gloss: 2, sway: 3, decal: 4, decalg: 5, eye: 2, nose: 2, short: 6, long: 7, xlong: 8, decalS: 9 };
// Felllänge je Etikett (realistische Tiere)
const FUR = { 6: 0.35, 7: 1.5, 8: 2.0 };

const PROFILES = {
  animal: { round: 2.8, blend: 1.1, amp: 0, freq: 0, soft: 0.22, maxCells: 7 },
  // realistische Tiere: ganz runde Körperteile, weiche Übergänge in Form und Farbe
  realanimal: { round: 99, blend: 0.85, amp: 0, freq: 0, soft: 0.3, maxCells: 7 },
  decor: { round: 1.8, blend: 1.0, amp: 0.75, freq: 0.55, soft: 0.3, maxCells: 5.5 },
  cloud: { round: 3.5, blend: 3.5, amp: 2.6, freq: 0.16, soft: 1, maxCells: 14 },
};

// --- 3D-Wertrauschen (für Blätter und Wolken) ---
function h3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = h3(xi, yi, zi), b = h3(xi + 1, yi, zi), c = h3(xi, yi + 1, zi), d = h3(xi + 1, yi + 1, zi);
  const e = h3(xi, yi, zi + 1), f = h3(xi + 1, yi, zi + 1), g = h3(xi, yi + 1, zi + 1), k = h3(xi + 1, yi + 1, zi + 1);
  const x1 = a + (b - a) * fx, x2 = c + (d - c) * fx, x3 = e + (f - e) * fx, x4 = g + (k - g) * fx;
  const y1 = x1 + (x2 - x1) * fy, y2 = x3 + (x4 - x3) * fy;
  return y1 + (y2 - y1) * fz;
}

const tmpC = new THREE.Color();

// boxes: [x0, y0, z0, x1, y1, z1, colorHex, tag]
export function smoothGeometry(boxes, profileName, baseStep, scale = 1, offset = null) {
  const P = PROFILES[profileName] || PROFILES.decor;
  // Ausdehnung bestimmen, kleine Objekte bekommen ein feineres Raster
  let mnx = Infinity, mny = Infinity, mnz = Infinity, mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
  for (const b of boxes) {
    mnx = Math.min(mnx, b[0]); mny = Math.min(mny, b[1]); mnz = Math.min(mnz, b[2]);
    mxx = Math.max(mxx, b[3]); mxy = Math.max(mxy, b[4]); mxz = Math.max(mxz, b[5]);
  }
  const ext = Math.max(mxx - mnx, mxy - mny, mxz - mnz);
  const step = Math.max(0.08, Math.min(baseStep, ext / P.maxCells));
  const minHalf = step * 0.62;

  // Quader einteilen: Formkörper, aufgemalte Details (sehr dünn) und Augen (eigene Kugeln)
  const prims = [], decals = [], eyes = [], sparkles = [], balls = [], realEyes = [];
  for (const b of boxes) {
    if (b[7] === 'eye') { eyes.push(b); continue; }
    if (b[7] === 'eyer') { realEyes.push(b); continue; }
    if (b[7] === 'ball') { balls.push(b); continue; }
    if (b[7] === 'decalg') { sparkles.push(b); continue; }
    const tag = TAG[b[7]] ?? 0;
    const dx = b[3] - b[0], dy = b[4] - b[1], dz = b[5] - b[2];
    const mn = Math.min(dx, dy, dz);
    tmpC.setHex(b[6]);
    const col = [tmpC.r, tmpC.g, tmpC.b];
    if (tag === 4 || tag === 5 || tag === 9 || mn <= 0.32) {
      const thin = dx === mn ? 0 : dy === mn ? 1 : 2;
      decals.push({ b, col, gloss: tag === 5 ? 1 : 0, thin, fur: tag === 9 ? 0.3 : -1 });
      continue;
    }
    let hx = Math.max(dx / 2, minHalf), hy = Math.max(dy / 2, minHalf), hz = Math.max(dz / 2, minHalf);
    const r = Math.min(Math.min(hx, hy, hz) * 0.9, P.round);
    prims.push({
      cx: (b[0] + b[3]) / 2, cy: (b[1] + b[4]) / 2, cz: (b[2] + b[5]) / 2,
      ix: hx - r, iy: hy - r, iz: hz - r, r, col,
      leaf: tag === 1 ? 1 : 0, gloss: tag === 2 ? 1 : 0, sway: tag === 1 || tag === 3 ? 1 : 0,
      fur: tag === 2 ? 0 : FUR[tag] ?? 1,
    });
  }
  const n = prims.length;
  if (!n && !balls.length) return new THREE.BufferGeometry();
  const PCX = new Float32Array(n), PCY = new Float32Array(n), PCZ = new Float32Array(n);
  const PIX = new Float32Array(n), PIY = new Float32Array(n), PIZ = new Float32Array(n), PR = new Float32Array(n), PL = new Uint8Array(n);
  prims.forEach((p, i) => { PCX[i] = p.cx; PCY[i] = p.cy; PCZ[i] = p.cz; PIX[i] = p.ix; PIY[i] = p.iy; PIZ[i] = p.iz; PR[i] = p.r; PL[i] = p.leaf; });
  const k = P.blend;
  const anyLeaf = prims.some((p) => p.leaf);
  const amp = anyLeaf ? P.amp : 0;

  const dists = new Float32Array(n);
  // Abstandsfeld an Punkt (x,y,z)
  function field(x, y, z) {
    let acc = 1e9, dLeaf = 1e9, dOther = 1e9;
    for (let i = 0; i < n; i++) {
      const qx = Math.abs(x - PCX[i]) - PIX[i], qy = Math.abs(y - PCY[i]) - PIY[i], qz = Math.abs(z - PCZ[i]) - PIZ[i];
      const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, oz = qz > 0 ? qz : 0;
      const m = qx > qy ? (qx > qz ? qx : qz) : (qy > qz ? qy : qz);
      const d = Math.sqrt(ox * ox + oy * oy + oz * oz) + (m < 0 ? m : 0) - PR[i];
      dists[i] = d;
      // weiches Minimum
      const hh = k - Math.abs(acc - d);
      acc = (acc < d ? acc : d) - (hh > 0 ? (hh * hh) / (4 * k) : 0);
      if (PL[i]) { if (d < dLeaf) dLeaf = d; } else if (d < dOther) dOther = d;
    }
    if (amp > 0 && dLeaf < 1e8) {
      let w = (dOther - dLeaf) / 1.6 + 0.5;
      w = w < 0 ? 0 : w > 1 ? 1 : w;
      if (w > 0) {
        const f = P.freq;
        const nz = noise3(x * f, y * f, z * f) * 0.65 + noise3(x * f * 2.3 + 7, y * f * 2.3, z * f * 2.3) * 0.35;
        acc += (nz - 0.5) * 2 * amp * w;
      }
    }
    return acc;
  }

  if (!n) return finish([], [], [], [], [], []);
  // Raster
  const pad = k + amp + step * 2;
  const ox0 = mnx - pad, oy0 = mny - pad, oz0 = mnz - pad;
  const NX = Math.ceil((mxx - mnx + 2 * pad) / step) + 1;
  const NY = Math.ceil((mxy - mny + 2 * pad) / step) + 1;
  const NZ = Math.ceil((mxz - mnz + 2 * pad) / step) + 1;
  const F = new Float32Array(NX * NY * NZ);
  for (let z = 0, idx = 0; z < NZ; z++) {
    for (let y = 0; y < NY; y++) {
      for (let x = 0; x < NX; x++, idx++) F[idx] = field(ox0 + x * step, oy0 + y * step, oz0 + z * step);
    }
  }
  const gi = (x, y, z) => x + NX * (y + NY * z);

  // Pro Zelle mit Vorzeichenwechsel ein Punkt (Mittel der Kantenschnitte)
  const CX = NX - 1, CY = NY - 1, CZ = NZ - 1;
  const cellV = new Int32Array(CX * CY * CZ).fill(-1);
  const pos = [];
  const corner = new Float32Array(8);
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const COFF = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  for (let z = 0; z < CZ; z++) {
    for (let y = 0; y < CY; y++) {
      for (let x = 0; x < CX; x++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const v = F[gi(x + COFF[c][0], y + COFF[c][1], z + COFF[c][2])];
          corner[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (const [a, b] of EDGES) {
          const va = corner[a], vb = corner[b];
          if ((va < 0) === (vb < 0)) continue;
          const t = va / (va - vb);
          sx += COFF[a][0] + (COFF[b][0] - COFF[a][0]) * t;
          sy += COFF[a][1] + (COFF[b][1] - COFF[a][1]) * t;
          sz += COFF[a][2] + (COFF[b][2] - COFF[a][2]) * t;
          cnt++;
        }
        cellV[x + CX * (y + CY * z)] = pos.length / 3;
        pos.push(ox0 + (x + sx / cnt) * step, oy0 + (y + sy / cnt) * step, oz0 + (z + sz / cnt) * step);
      }
    }
  }
  const vcount = pos.length / 3;

  // Normalen aus dem Feldgradienten
  const nor = new Float32Array(vcount * 3);
  const e = step * 0.35;
  for (let v = 0; v < vcount; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    let gx = field(x + e, y, z) - field(x - e, y, z);
    let gy = field(x, y + e, z) - field(x, y - e, z);
    let gz = field(x, y, z + e) - field(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    nor[v * 3] = gx / l; nor[v * 3 + 1] = gy / l; nor[v * 3 + 2] = gz / l;
  }

  // Flächen: jede Gitterkante mit Vorzeichenwechsel ergibt ein Viereck
  const idx = [];
  const cv = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= CX || y >= CY || z >= CZ ? -1 : cellV[x + CX * (y + CY * z)]);
  for (let z = 0; z < NZ; z++) {
    for (let y = 0; y < NY; y++) {
      for (let x = 0; x < NX; x++) {
        const v0 = F[gi(x, y, z)];
        for (let a = 0; a < 3; a++) {
          const x1 = x + (a === 0 ? 1 : 0), y1 = y + (a === 1 ? 1 : 0), z1 = z + (a === 2 ? 1 : 0);
          if (x1 >= NX || y1 >= NY || z1 >= NZ) continue;
          const v1 = F[gi(x1, y1, z1)];
          if ((v0 < 0) === (v1 < 0)) continue;
          // die vier Zellen um diese Kante
          let q;
          if (a === 0) q = [cv(x, y, z), cv(x, y - 1, z), cv(x, y - 1, z - 1), cv(x, y, z - 1)];
          else if (a === 1) q = [cv(x, y, z), cv(x, y, z - 1), cv(x - 1, y, z - 1), cv(x - 1, y, z)];
          else q = [cv(x, y, z), cv(x - 1, y, z), cv(x - 1, y - 1, z), cv(x, y - 1, z)];
          if (q[0] < 0 || q[1] < 0 || q[2] < 0 || q[3] < 0) continue;
          // Ausrichtung prüfen: Flächennormale soll mit dem Gradienten übereinstimmen
          const p0 = q[0] * 3, p1 = q[1] * 3, p2 = q[2] * 3, p3 = q[3] * 3;
          const ax = pos[p2] - pos[p0], ay = pos[p2 + 1] - pos[p0 + 1], az = pos[p2 + 2] - pos[p0 + 2];
          const bx = pos[p3] - pos[p1], by = pos[p3 + 1] - pos[p1 + 1], bz = pos[p3 + 2] - pos[p1 + 2];
          const fnx = ay * bz - az * by, fny = az * bx - ax * bz, fnz = ax * by - ay * bx;
          const gnx = nor[p0] + nor[p1] + nor[p2] + nor[p3], gny = nor[p0 + 1] + nor[p1 + 1] + nor[p2 + 1] + nor[p3 + 1], gnz = nor[p0 + 2] + nor[p1 + 2] + nor[p2 + 2] + nor[p3 + 2];
          if (fnx * gnx + fny * gny + fnz * gnz >= 0) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
        }
      }
    }
  }

  // Farben, Glanz und Wind-Stärke pro Punkt
  const col = new Float32Array(vcount * 3);
  const gloss = new Float32Array(vcount);
  const sway = new Float32Array(vcount);
  const furA = new Float32Array(vcount);
  const soft = P.soft;
  const eT = 0.3 + step * 1.1;
  for (let v = 0; v < vcount; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    field(x, y, z);
    let dmin = 1e9, imin = 0;
    for (let i = 0; i < n; i++) if (dists[i] < dmin) { dmin = dists[i]; imin = i; }
    let r = 0, g = 0, b = 0, ws = 0, gl = 0, sw = 0, fu = 0;
    if (prims[imin].gloss) {
      [r, g, b] = prims[imin].col; ws = 1; gl = 1;
    } else {
      for (let i = 0; i < n; i++) {
        const w = Math.exp(-(dists[i] - dmin) / soft);
        if (w < 0.01) continue;
        const c = prims[i].col;
        r += c[0] * w; g += c[1] * w; b += c[2] * w; ws += w;
        gl += prims[i].gloss * w; sw += prims[i].sway * w; fu += prims[i].fur * w;
      }
    }
    r /= ws; g /= ws; b /= ws; gl /= ws; sw /= ws; fu /= ws;
    for (const d of decals) {
      const bb = d.b;
      const ex = d.thin === 0 ? eT : 0.12, ey = d.thin === 1 ? eT : 0.12, ez = d.thin === 2 ? eT : 0.12;
      if (x >= bb[0] - ex && x <= bb[3] + ex && y >= bb[1] - ey && y <= bb[4] + ey && z >= bb[2] - ez && z <= bb[5] + ez) {
        [r, g, b] = d.col;
        gl = d.gloss;
        if (d.fur >= 0) fu = d.fur;
      }
    }
    // feine Farbvariation für einen natürlicheren Look
    const vn = 0.94 + noise3(x * 1.7, y * 1.7, z * 1.7) * 0.12;
    col[v * 3] = r * vn; col[v * 3 + 1] = g * vn; col[v * 3 + 2] = b * vn;
    gloss[v] = gl;
    sway[v] = sw;
    furA[v] = fu;
  }

  return finish(pos, nor, col, gloss, sway, idx, furA);

  // Abschluss: Augen, Kugeln, Skalierung, Geometrie
  function finish(pos, nor, col, gloss, sway, idx, furIn) {
    // Augen: glänzende Halbkugeln mit Iris, Pupille und kleinen Lichtpunkten
    const posA = pos, norA = Array.from(nor), colA = Array.from(col), glA = Array.from(gloss), swA = Array.from(sway), idxA = idx;
    const fuA = furIn ? Array.from(furIn) : new Array(pos.length / 3).fill(1);
    // Realistische Augen: auf die Kopfoberfläche gesetzt, nur flach gewölbt, mandelförmig und leicht schräg
    for (const b of realEyes) {
      const cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2;
      const rx = (b[3] - b[0]) / 2, ry = (b[4] - b[1]) / 2, rz = Math.min(rx, ry) * 0.75;
      let zs = b[5];
      if (n) {
        let z = b[5] + 2.5;
        while (z > b[5] - 6 && field(cx, cy, z) > 0) z -= 0.03;
        zs = z;
      }
      const e2 = 0.05;
      const gn = n ? new THREE.Vector3(field(cx + e2, cy, zs) - field(cx - e2, cy, zs), field(cx, cy + e2, zs) - field(cx, cy - e2, zs), field(cx, cy, zs + e2) - field(cx, cy, zs - e2)).normalize() : new THREE.Vector3(0, 0, 1);
      const F = gn.multiplyScalar(0.55).add(new THREE.Vector3(Math.sign(cx) * 0.12, 0, 0.45)).normalize();
      const U0 = new THREE.Vector3(0, 1, 0);
      let R = new THREE.Vector3().crossVectors(U0, F).normalize();
      let U = new THREE.Vector3().crossVectors(F, R).normalize();
      const sl = Math.sign(cx) * 0.24; // äußerer Augenwinkel etwas höher
      const R2 = R.clone().multiplyScalar(Math.cos(sl)).addScaledVector(U, Math.sin(sl));
      U = U.clone().multiplyScalar(Math.cos(sl)).addScaledVector(R, -Math.sin(sl));
      R = R2;
      const C = new THREE.Vector3(cx, cy, zs).addScaledVector(F, -rz * 0.62);
      addEllipsoid(C.x, C.y, C.z, rx, ry, rz, b[6], 1, 32, 18, irisColor(b[6], Math.sign(cx), true), { R, U, F });
      // ein kleiner Lichtpunkt
      const hu = 0.28, hv = 0.3;
      const hz = Math.sqrt(Math.max(0, 1 - hu * hu - hv * hv));
      const hp = C.clone().addScaledVector(R, hu * rx).addScaledVector(U, hv * ry).addScaledVector(F, hz * rz);
      const hr = Math.min(rx, ry) * 0.16;
      addEllipsoid(hp.x, hp.y, hp.z, hr, hr, hr * 0.5, 0xffffff, 1, 8, 6, null, { R, U, F });
    }
    if (eyes.length) {
      const ell = [];
      for (const b of eyes) {
        const rx = (b[3] - b[0]) / 2, ry = (b[4] - b[1]) / 2;
        const rz = Math.max(0.5, Math.min(rx, ry) * 0.55);
        const e = { cx: (b[0] + b[3]) / 2, cy: (b[1] + b[4]) / 2, cz: b[5] - rz * 0.95, rx, ry, rz };
        ell.push(e);
        addEllipsoid(e.cx, e.cy, e.cz, rx, ry, rz, b[6], 1, 32, 18, irisColor(b[6], Math.sign(e.cx)));
      }
      for (const b of sparkles) {
        const cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2;
        const r = Math.max(0.16, Math.min(b[3] - b[0], b[4] - b[1]) * 0.42);
        let cz = (b[2] + b[5]) / 2;
        for (const e of ell) {
          const u = (cx - e.cx) / e.rx, v = (cy - e.cy) / e.ry;
          if (u * u + v * v < 1) cz = e.cz + e.rz * Math.sqrt(1 - u * u - v * v) - r * 0.35;
        }
        addEllipsoid(cx, cy, cz, r, r, r * 0.6, b[6], 1, 8, 6);
      }
    }
    // Farbe eines Auges je nach Richtung: Pupille (leicht zur Nase gerückt), Iris mit hellerem
    // unterem Rand, dunkler Ring außen
    function irisColor(hex, side, real) {
      const iris = new THREE.Color(hex);
      const light = iris.clone().lerp(new THREE.Color(0xffe2b8), 0.45);
      const ring = real ? new THREE.Color(0x0c0806) : iris.clone().multiplyScalar(0.32);
      const pupil = new THREE.Color(0x120b0e);
      const out = new THREE.Color();
      const cxp = -side * 0.1, cyp = -0.03;
      return (nx, ny, nz) => {
        if (nz <= 0.05) return out.copy(ring);
        const u = nx - cxp, v = ny - cyp;
        const r = Math.hypot(u, v);
        if (r < 0.36) return out.copy(pupil);
        // Iris: unten heller, oben dunkler
        const t = Math.min(1, Math.max(0, (0.35 - v) / 0.9));
        out.copy(iris).lerp(light, t * 0.85);
        if (r < 0.46) out.lerp(pupil, (0.46 - r) / 0.1);
        if (r > (real ? 0.8 : 0.74)) out.lerp(ring, Math.min(1, (r - (real ? 0.8 : 0.74)) / (real ? 0.1 : 0.16)));
        return out;
      };
    }
    function addEllipsoid(cx, cy, cz, rx, ry, rz, hex, gl, ws, hs, colorFn, basis) {
      tmpC.setHex(hex);
      const base = posA.length / 3;
      for (let j = 0; j <= hs; j++) {
        const th = (j / hs) * Math.PI;
        for (let i = 0; i <= ws; i++) {
          const ph = (i / ws) * Math.PI * 2;
          const nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
          const gx = nx / rx, gy = ny / ry, gz = nz / rz, l = Math.hypot(gx, gy, gz) || 1;
          if (basis) {
            // gedrehtes Ellipsoid (Achsen R, U, F)
            const { R, U, F } = basis;
            posA.push(cx + R.x * nx * rx + U.x * ny * ry + F.x * nz * rz, cy + R.y * nx * rx + U.y * ny * ry + F.y * nz * rz, cz + R.z * nx * rx + U.z * ny * ry + F.z * nz * rz);
            const wx = R.x * gx + U.x * gy + F.x * gz, wy = R.y * gx + U.y * gy + F.y * gz, wz = R.z * gx + U.z * gy + F.z * gz;
            const wl = Math.hypot(wx, wy, wz) || 1;
            norA.push(wx / wl, wy / wl, wz / wl);
          } else {
            posA.push(cx + nx * rx, cy + ny * ry, cz + nz * rz);
            norA.push(gx / l, gy / l, gz / l);
          }
          const c = colorFn ? colorFn(nx, ny, nz) : tmpC;
          colA.push(c.r, c.g, c.b);
          glA.push(gl); swA.push(0); fuA.push(0);
        }
      }
      for (let j = 0; j < hs; j++) {
        for (let i = 0; i < ws; i++) {
          const a = base + j * (ws + 1) + i, b2 = a + ws + 1;
          idxA.push(a, a + 1, b2, a + 1, b2 + 1, b2);
        }
      }
    }
    for (const b of balls) {
      if (Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) < 0.5) continue; // winzige Glanzpunkte weglassen
      addEllipsoid((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2, (b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2, b[6], 1, 6, 4);
    }
    const total = posA.length / 3;

    if (scale !== 1 || offset) {
      const o = offset || [0, 0, 0];
      for (let i = 0; i < posA.length; i += 3) {
        posA[i] = (posA[i] + o[0]) * scale; posA[i + 1] = (posA[i + 1] + o[1]) * scale; posA[i + 2] = (posA[i + 2] + o[2]) * scale;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posA, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norA, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3));
    geo.setAttribute('gloss', new THREE.Float32BufferAttribute(glA, 1));
    geo.setAttribute('sway', new THREE.Float32BufferAttribute(swA, 1));
    geo.setAttribute('furLen', new THREE.Float32BufferAttribute(fuA, 1));
    geo.setIndex(total > 65535 ? new THREE.Uint32BufferAttribute(idxA, 1) : new THREE.Uint16BufferAttribute(idxA, 1));
    geo.computeBoundingSphere();
    return geo;
  }
}
