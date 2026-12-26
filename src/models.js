// Niedliche Voxel-Tiere: Baupläne, Rig (bewegliche Teile) und Animation.
import * as THREE from '../vendor/three.module.js';
import { VoxBuilder, darken } from './voxel.js';
import { GFX } from './gfx.js';

// Weiche Grafik: Die Quader werden ohnehin abgerundet. Die flachen „Stufen-Platten“, die im
// Klötzchen-Look eine Kante abschrägen, würden dort wie ein Stirnband oder Deckel abstehen.
const SM = !!GFX.smooth;
// Realistische Grafik: natürliche Proportionen, kleinere Augen, Fell aus Schichten
const REAL = !!GFX.real;
import { furMaterial, furShells } from './fur.js';
import { buildRealPredator } from './realanimals.js';

function realisticParams(p) {
  const small = p.bodyL <= 7; // Maus, Hamster & Co. haben auch in echt große Köpfe
  const k = small ? 0.88 : 0.74;
  // Katzen kurze, Wölfe mittlere, Füchse lange schmale Schnauze
  const sk = p.ears === 'tuft' ? 1.1 : p.snoutL >= 3.5 ? 1.28 : small ? 1.2 : 1.6;
  return {
    ...p,
    headW: p.headW * k, headH: p.headH * k, headL: p.headL * (small ? 0.92 : 0.86),
    snoutL: p.snoutL * sk + (small ? 0 : 0.3), snoutW: p.snoutW * 0.82, snoutH: p.snoutH * 0.85,
    bodyL: p.bodyL * (small ? 1.05 : 1.12), legH: p.legH * (small ? 1.05 : 1.18), legW: p.legW * (small ? 0.85 : 0.72),
    earH: (p.earH || 0) * (small ? 0.95 : 0.9),
    eyeSize: small ? 1.5 : 1.25,
  };
}

const EYE = 0x1a1420, WHITE = 0xffffff, BLUSH = 0xff9eb5, GOLD = 0xffcf3a, GEM = 0xe8405a;
// Irisfarben für die weiche Grafik (dort bekommen die Augen Iris, Pupille und Glanz)
const IRIS = 0x7a4a2a, IRIS_AMBER = 0xa8801e;
export const VOX = 0.1;

import { sharedMaterial } from './materials.js';
export { sharedMaterial, focusUniform, decorMaterial } from './materials.js';

// Hilfsfunktion: Quader aus zwei beliebigen Ecken
function bm(b, xa, ya, za, xb, yb, zb, col) {
  b.boxMin(Math.min(xa, xb), Math.min(ya, yb), Math.min(za, zb), Math.max(xa, xb), Math.max(ya, yb), Math.max(za, zb), col);
}

function addEyes(b, ex, ey, ez, es, opts = {}) {
  for (const s of [-1, 1]) {
    const cx = s * ex;
    const prevTag = b.tag;
    if (opts.patch) { b.tag = 'decal'; bm(b, cx - es / 2 - 0.45, ey - 0.45, ez - 0.15, cx + es / 2 + 0.45, ey + es + 0.35, ez + 0.12, opts.patch); }
    b.tag = 'eye';
    bm(b, cx - es / 2, ey, ez - 0.2, cx + es / 2, ey + es, ez + 0.25, opts.closed ? darken(opts.closed, 0.8) : SM ? (opts.iris || IRIS) : EYE);
    b.tag = 'decalg';
    if (!opts.closed && REAL) {
      const hx = cx + es * 0.18, hy = ey + es * 0.68;
      bm(b, hx - 0.2, hy - 0.2, ez + 0.2, hx + 0.2, hy + 0.2, ez + 0.34, WHITE);
    } else if (!opts.closed && SM) {
      // Glanzpunkte bei beiden Augen auf derselben Seite, damit der Blick geradeaus wirkt
      const hx = cx + es * 0.17, hy = ey + es * 0.7;
      bm(b, hx - 0.38, hy - 0.38, ez + 0.2, hx + 0.38, hy + 0.38, ez + 0.36, WHITE);
      const lx = cx - es * 0.2, ly = ey + es * 0.28;
      bm(b, lx - 0.17, ly - 0.17, ez + 0.2, lx + 0.17, ly + 0.17, ez + 0.32, WHITE);
    } else if (!opts.closed) {
      const hx = cx + s * (es / 2 - 0.55);
      bm(b, hx - 0.42, ey + es - 0.95, ez + 0.2, hx + 0.42, ey + es - 0.15, ez + 0.36, WHITE);
      bm(b, cx - s * (es / 2 - 0.4) - 0.2, ey + 0.3, ez + 0.2, cx - s * (es / 2 - 0.4) + 0.2, ey + 0.7, ez + 0.32, WHITE);
    }
    b.tag = 'decal';
    if (!opts.noBlush && !REAL) {
      const bx = s * (ex + 0.4);
      bm(b, bx - 0.85, ey - 1.05, ez - 0.2, bx + 0.85, ey - 0.4, ez + 0.18, BLUSH);
    }
    b.tag = prevTag;
  }
}

function addCrown(b, cx, y, cz, half) {
  const prevTag = b.tag;
  b.tag = 'gloss';
  bm(b, cx - half, y - 0.1, cz - half, cx + half, y + 1.1, cz + half, GOLD);
  const pts = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1]];
  for (const [px, pz] of pts) {
    const x = cx + px * (half - 0.45), z = cz + pz * (half - 0.45);
    bm(b, x - 0.45, y + 1.1, z - 0.45, x + 0.45, y + 2.2, z + 0.45, GOLD);
  }
  bm(b, cx - 0.5, y + 0.2, cz + half, cx + 0.5, y + 0.9, cz + half + 0.2, GEM);
  bm(b, cx - half - 0.15, y + 0.3, cz - 0.4, cx - half, y + 0.8, cz + 0.4, 0x4aa8ff);
  bm(b, cx + half, y + 0.3, cz - 0.4, cx + half + 0.15, y + 0.8, cz + 0.4, 0x4aa8ff);
  b.tag = prevTag;
}

// ---------------------------------------------------------------------------
// Vierbeiner (Fuchs, Luchs, Wolf, Maus, Hase, Reh, Bär ...)
// ---------------------------------------------------------------------------
function buildQuad(p, c, opt) {
  if (REAL) p = realisticParams(p);
  const W = p.bodyW, H = p.bodyH, L = p.bodyL, lh = p.legH, lw = p.legW;
  const hw = p.headW, hh = p.headH, hl = p.headL;
  const sl = p.snoutL, sw = p.snoutW, sh = p.snoutH;
  const main = c.main, belly = c.belly, dark = c.dark;

  // Beine (Drehpunkt oben)
  const lb = new VoxBuilder('animal');
  if (p.pattern === 'socks' || p.pattern === 'band') {
    bm(lb, -lw / 2, -lh, -lw / 2, lw / 2, -lh * 0.45, lw / 2, dark);
    bm(lb, -lw / 2, -lh * 0.45, -lw / 2, lw / 2, 0.8, lw / 2, main);
  } else {
    bm(lb, -lw / 2, -lh, -lw / 2, lw / 2, 0.8, lw / 2, main);
  }
  bm(lb, -lw / 2 + 0.1, -lh, lw / 2 - 0.1, lw / 2 - 0.1, -lh + Math.min(0.8, lh * 0.3), lw / 2 + 0.4, p.pattern === 'socks' ? dark : darken(main, 0.88));
  const legGeo = lb.geometry();

  // Körper (Drehpunkt auf Hüfthöhe)
  const bb = new VoxBuilder('animal');
  if (REAL) {
    // Brustkorb vorn breiter und tiefer, Hüften schmaler, Hals zum Kopf hin
    bm(bb, -W * 0.42, -0.3, -L / 2, W * 0.42, H - 0.6, L * 0.1, main);
    bm(bb, -W / 2, -0.8, -L * 0.15, W / 2, H - 0.4, L / 2, main);
    bm(bb, -W * 0.36, H * 0.3, L / 2 - 2.2, W * 0.36, H + 0.5, L / 2 + 0.4, main);
  } else bm(bb, -W / 2, -0.6, -L / 2, W / 2, SM ? H - 0.45 : H - 0.9, L / 2, main);
  if (!SM) bm(bb, -W / 2 + 0.6, H - 0.9, -L / 2 + 0.6, W / 2 - 0.6, H - 0.4, L / 2 - 0.6, main);
  // Bauch und Brust: in der weichen Grafik nur aufgemalt (sonst stehen sie wie ein Kragen ab)
  if (SM) bb.tag = 'decal';
  bm(bb, -W / 2 + 1, -0.85, -L / 2 + 1.4, W / 2 - 1, 0.6, L / 2 - 1.2, belly);
  bm(bb, -W / 2 + 1.1, 0.2, L / 2 - 0.3, W / 2 - 1.1, H - 2.2, L / 2 + 0.25, belly);
  bb.tag = null;
  if (p.pattern === 'spots' || p.pattern === 'fawn') {
    const spot = c.spot || dark;
    const sp = [[1.0, -2.6], [2.4, 0.2], [0.9, 2.4], [2.9, -1.4], [1.6, -0.8], [3.0, 2.0]];
    for (const s of [-1, 1]) {
      for (const [yy, zz] of sp) {
        if (zz > L / 2 - 1 || zz < -L / 2 + 1) continue;
        bm(bb, s * (W / 2 - 0.05), yy, zz - 0.55, s * (W / 2 + 0.15), yy + 0.9, zz + 0.55, spot);
      }
    }
    for (const [xx, zz] of [[-1.2, -2], [1.1, 0.6], [-0.4, 2.6], [1.4, -3]]) {
      bm(bb, xx - 0.5, H - 0.42, zz - 0.5, xx + 0.5, H - 0.3, zz + 0.5, spot);
    }
  }
  if (p.coat) {
    // Zottiges Winterfell: Behang an den Flanken und eine Mähne an der Brust
    const n = 7, w = (L - 1.6) / n;
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const z = -L / 2 + 0.8 + i * w, drop = 1.3 + (i % 2) * 0.8;
      bm(bb, s * (W / 2 - 0.7), -drop, z, s * (W / 2 + 0.3), H * 0.45, z + w - (SM ? 0 : 0.15), i % 2 ? main : darken(main, 0.93));
    }
    bm(bb, -W * 0.34, -2.4, L / 2 - 0.9, W * 0.34, H * 0.7, L / 2 + 0.9, belly);
    bm(bb, -W * 0.18, -3.5, L / 2 - 0.6, W * 0.18, -2.2, L / 2 + 0.6, belly);
    bm(bb, -1.3, H - 0.9, -L / 2 + 1.5, 1.3, H + 0.5, L / 2 - 0.4, darken(main, 0.93));
  }
  if (p.pattern === 'mane') {
    bm(bb, -1.2, H - 1, -L / 2 + 1, 1.2, H + 0.6, L / 2 - 0.5, dark);
    for (let z = -L / 2 + 2; z < L / 2 - 1; z += 2.2) bm(bb, -0.6, H + 0.6, z - 0.5, 0.6, H + 1.4, z + 0.5, dark);
  }
  if (p.pattern === 'band') {
    for (const s of [-1, 1]) bm(bb, s * (W / 2 - 0.05), H * 0.35, -L / 2 + 1.5, s * (W / 2 + 0.15), H * 0.35 + 1.2, L / 2 - 1.8, c.spot || belly);
  }
  if (p.pattern === 'cross' || c.spot && p.pattern === 'socks') {
    bm(bb, -0.8, H - 0.42, -L / 2 + 0.8, 0.8, H - 0.3, L / 2 - 0.8, c.spot || dark);
  }

  // Kopf (Drehpunkt am Hals)
  const hb = new VoxBuilder('animal');
  const hy0 = -hh * 0.32, hy1 = hy0 + hh, hz0 = -hl * 0.3, hz1 = hz0 + hl;
  let headMain = main;
  if (p.headPattern === 'badger') headMain = c.inner;
  bm(hb, -hw / 2, hy0, hz0, hw / 2, SM ? hy1 - 0.1 : hy1 - 0.8, hz1, headMain);
  if (!SM) bm(hb, -hw / 2 + 0.7, hy1 - 0.8, hz0 + 0.5, hw / 2 - 0.7, hy1, hz1 - 0.5, headMain);
  if (p.headPattern === 'badger') {
    for (const s of [-1, 1]) bm(hb, s * 1.0, hy0 + 1.2, hz0 - 0.05, s * (hw / 2 + 0.06), hy1 + 0.06, hz1 + 0.06, dark);
  }
  if (p.headPattern === 'cap') bm(hb, -hw / 2 - 0.06, hy1 - 2.2, hz0 - 0.06, hw / 2 + 0.06, hy1 + 0.06, hz1 - 1.8, dark);

  // Schnauze
  const snoutCol = p.snout === 'pig' ? main : (p.headPattern === 'badger' ? c.inner : belly);
  const sy0 = hy0 + 0.1;
  let noseY0 = sy0 + sh - 1.1, noseY1 = sy0 + sh + 0.15, noseW = 0.95;
  if (REAL && p.snout !== 'pig') {
    // kegelförmige Schnauze: oben Fellfarbe, darunter heller Unterkiefer
    const top = p.headPattern === 'badger' ? c.inner : headMain;
    const S3 = 3;
    for (let i = 0; i < S3; i++) {
      const t0 = i / S3, t1 = (i + 1) / S3, k = 1 - t0 * 0.45, dy = -t0 * sh * 0.25;
      bm(hb, -sw / 2 * k, sy0 + dy + sh * 0.3, hz1 - 0.6 + sl * t0, sw / 2 * k, sy0 + dy + sh * k, hz1 + sl * t1 + 0.15, top);
    }
    bm(hb, -sw / 2 * 0.78, sy0 - 0.25, hz1 - 1.0, sw / 2 * 0.78, sy0 + sh * 0.42, hz1 + sl * 0.82, snoutCol);
    const tipTop = sy0 - sh * 0.1667 + sh * 0.7;
    noseY0 = tipTop - 0.85; noseY1 = tipTop + 0.15; noseW = 0.72;
  } else bm(hb, -sw / 2, sy0, hz1 - 0.4, sw / 2, sy0 + sh, hz1 + sl, snoutCol);
  if (p.snout === 'pig') {
    hb.tag = 'nose';
    bm(hb, -sw / 2 + 0.3, sy0 + 0.3, hz1 + sl - 0.1, sw / 2 - 0.3, sy0 + sh - 0.3, hz1 + sl + 0.6, c.nose);
    hb.tag = null;
    for (const s of [-1, 1]) bm(hb, s * 0.5, sy0 + 0.9, hz1 + sl + 0.55, s * 1.2, sy0 + 1.8, hz1 + sl + 0.7, darken(c.nose, 0.5));
  } else {
    hb.tag = 'nose';
    bm(hb, -noseW, noseY0, hz1 + sl - 0.2, noseW, noseY1, hz1 + sl + 0.45, c.nose);
    hb.tag = null;
  }
  if (p.tusks) {
    for (const s of [-1, 1]) bm(hb, s * (sw / 2 - 0.2), sy0 + 0.6, hz1 + sl - 1.4, s * (sw / 2 + 0.6), sy0 + sh + 1.0, hz1 + sl - 0.6, WHITE);
  }

  // Augen
  const es = p.eyeSize || 2.3;
  let ey = sy0 + sh + 0.35;
  if (ey + es > hy1 - 0.6) ey = hy1 - 0.6 - es;
  const ex = Math.max(es / 2 + 0.6, hw * 0.27 + 0.2);
  const irisReal = p.ears === 'pointy' || p.ears === 'tuft' ? 0xc58a2a : 0x3a2214; // Raubtiere: bernsteinfarben
  if (opt.asleep) {
    for (const side of [-1, 1]) {
      const x = side * ex * (SM ? 0.86 : 1);
      hb.boxMin(x - es / 2, ey + 0.5, hz1 - 0.2, x + es / 2, ey + 0.95, hz1 + 0.12, EYE, null, 'decal');
    }
  } else addEyes(hb, SM ? ex * 0.86 : ex, ey, hz1, es, { patch: p.headPattern === 'eyepatch' ? dark : null, iris: REAL ? irisReal : undefined });

  // Wangen
  if (p.cheeks) {
    for (const s of [-1, 1]) bm(hb, s * (hw / 2 + 0.25), hy0 - 0.1, hz1 - 3.2, s * (hw / 2 - 1.4), hy0 + 2.3, hz1 + 0.05, belly);
  }
  if (p.ruff) {
    const rk = REAL ? 0.45 : 1;
    for (const s of [-1, 1]) {
      bm(hb, s * (hw / 2 - 0.4), hy0 - 0.8, hz0 + 0.4, s * (hw / 2 + 0.9 * rk), hy0 + 2.6, hz1 - 1.8, belly);
      if (!REAL) bm(hb, s * (hw / 2 + 0.3), hy0 - 1.7, hz0 + 1.0, s * (hw / 2 + 1.3), hy0 - 0.4, hz0 + 2.6, belly);
    }
  }

  // Ohren
  const eh = p.earH || 0;
  const exr = hw / 2 - 1.7;
  const ez = hz0 + hl * 0.38;
  for (const s of [-1, 1]) {
    const x = s * exr;
    switch (p.ears) {
      case 'pointy':
      case 'tuft': {
        if (SM) {
          // kegelförmiges Ohr aus mehreren Schichten, die weich verschmelzen
          const y0 = hy1 - 1.7, y1 = hy1 + eh;
          const NL = 5;
          for (let i = 0; i < NL; i++) {
            const t0 = i / NL, t1 = (i + 1) / NL;
            const w = 1.35 * (1 - t0 * 0.78);
            const tipCol = p.ears === 'tuft' ? main : dark;
            bm(hb, x - w, y0 + (y1 - y0) * t0, ez - 0.6, x + w, y0 + (y1 - y0) * t1 + 0.35, ez + 0.6, i === NL - 1 ? tipCol : main);
          }
        } else {
          bm(hb, x - 1.5, hy1 - 0.6, ez - 0.55, x + 1.5, hy1 + eh * 0.42, ez + 0.55, main);
          bm(hb, x - 1.0, hy1 + eh * 0.42, ez - 0.55, x + 1.0, hy1 + eh * 0.76, ez + 0.55, main);
          bm(hb, x - 0.5, hy1 + eh * 0.76, ez - 0.55, x + 0.5, hy1 + eh, ez + 0.55, p.ears === 'tuft' ? main : dark);
        }
        bm(hb, x - 0.9, hy1 - 0.2, ez + 0.5, x + 0.9, hy1 + eh * 0.58, ez + 0.7, c.inner);
        if (p.ears === 'tuft') bm(hb, x - 0.3, hy1 + eh, ez - 0.3, x + 0.3, hy1 + eh + 1.8, ez + 0.3, c.tip || dark);
        break;
      }
      case 'long': {
        bm(hb, x - 1.0, SM ? hy1 - 1.5 : hy1 - 0.5, ez - 0.6, x + 1.0, hy1 + eh * 0.6, ez + 0.6, main);
        bm(hb, x - 1.0 + s * 0.6, hy1 + eh * 0.6, ez - 0.6, x + 1.0 + s * 0.6, hy1 + eh, ez + 0.6, main);
        bm(hb, x - 0.45, hy1 + 0.2, ez + 0.55, x + 0.45, hy1 + eh * 0.6, ez + 0.75, c.inner);
        bm(hb, x - 0.45 + s * 0.6, hy1 + eh * 0.6, ez + 0.55, x + 0.45 + s * 0.6, hy1 + eh - 0.5, ez + 0.75, c.inner);
        break;
      }
      case 'round': {
        const r = Math.max(1.3, eh * 0.55);
        bm(hb, x - r, SM ? hy1 - 1.4 : hy1 - 0.6, ez - 0.5, x + r, hy1 + eh, ez + 0.5, main);
        bm(hb, x - r + 0.55, hy1 - 0.1, ez + 0.45, x + r - 0.55, hy1 + eh - 0.55, ez + 0.65, c.inner);
        break;
      }
      case 'small':
        bm(hb, x - 0.8, SM ? hy1 - 1.2 : hy1 - 0.4, ez - 0.45, x + 0.8, hy1 + eh, ez + 0.45, main);
        break;
      case 'side': {
        bm(hb, s * (hw / 2 - 0.3), hy1 - 1.8, ez - 0.5, s * (hw / 2 + eh), hy1 - 0.3, ez + 0.5, main);
        bm(hb, s * (hw / 2 + 0.3), hy1 - 1.5, ez + 0.45, s * (hw / 2 + eh - 0.4), hy1 - 0.6, ez + 0.65, c.inner);
        break;
      }
      default: break;
    }
  }

  // Geweih
  if (p.antlers) {
    const k = p.antlers === 'big' ? 1.6 : 1;
    const a = c.antler || 0xe8dcc0;
    const z = ez - 0.6;
    for (const s of [-1, 1]) {
      bm(hb, s * 1.3, hy1 - 0.2, z - 0.4, s * 2.1, hy1 + 3 * k, z + 0.4, a);
      bm(hb, s * 2.1, hy1 + 2 * k, z - 0.4, s * (2.1 + 2.4 * k), hy1 + 2 * k + 0.8, z + 0.4, a);
      bm(hb, s * (1.3 + 2.4 * k), hy1 + 2 * k + 0.8, z - 0.4, s * (2.1 + 2.4 * k), hy1 + 3.6 * k + 0.8, z + 0.4, a);
      bm(hb, s * 1.3, hy1 + 3 * k, z - 0.4, s * 2.1, hy1 + 4.2 * k, z + 0.4, a);
      bm(hb, s * 1.3, hy1 + 1.2 * k, z + 0.4, s * 2.1, hy1 + 1.2 * k + 0.8, z + 1.9, a);
      if (k > 1) bm(hb, s * (1.3 + 1.2 * k), hy1 + 2.8 * k, z + 0.4, s * (2.1 + 1.2 * k), hy1 + 2.8 * k + 0.8, z + 1.8, a);
    }
  }
  // Hörner: gebogene Reihe von Ringen, die zur Spitze hin schmaler werden
  if (p.horns) {
    const a = c.antler || 0x4a4038, ram = p.horns === 'ram', n = ram ? 13 : 6;
    let y = hy1 - 0.7, z = ez + (ram ? 0.9 : 1.2), r = ram ? 1.35 : 0.5, x = ram ? 1.6 : 1.2;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), dir = ram ? 0.35 + t * 2.5 : t < 0.6 ? 0 : (t - 0.5) * 4.4, step = ram ? 1.25 : 0.95;
      const col = i > n - 3 && c.tine ? c.tine : i % 2 ? a : darken(a, 1.35);
      const k = r * (i % 2 ? 0.9 : 1);
      for (const s of [-1, 1]) bm(hb, s * (x - k * 0.8), y - k, z - k, s * (x + k * 0.8), y + k, z + k, col);
      y += Math.cos(dir) * step;
      z -= Math.sin(dir) * step;
      x += ram ? 0.2 + t * 0.16 : 0.03;
      r -= ram ? 0.07 : 0.045;
    }
  }
  if (p.beard) {
    bm(hb, -0.9, sy0 - 2.2, hz1 - 0.4, 0.9, sy0 + 0.3, hz1 + sl * 0.55, belly);
    bm(hb, -0.5, sy0 - 3.8, hz1 - 0.1, 0.5, sy0 - 2.0, hz1 + sl * 0.35, belly);
  }
  if (opt.crown) addCrown(hb, 0, hy1, hz0 + hl * (p.horns ? 0.78 : 0.45), p.antlers || p.horns ? 1.2 : 2.3);

  if (opt.asleep) return { head: hb.geometry() };

  // Schwanz (Drehpunkt hinten am Körper)
  const tb = new VoxBuilder('animal');
  const tl = p.tailL || 0;
  let tailRest = 0;
  switch (p.tail) {
    case 'bushy': {
      const tw = Math.min(4, W * 0.6);
      bm(tb, -tw / 2 + 0.4, -tw / 2 + 0.4, -2.2, tw / 2 - 0.4, tw / 2 - 0.4, 0.5, main);
      bm(tb, -tw / 2 - 0.3, -tw / 2 - 0.2, -tl + 2, tw / 2 + 0.3, tw / 2 + 0.2, -2.2, main);
      bm(tb, -tw / 2, -tw / 2, -tl, tw / 2, tw / 2, -tl + 2, c.tip || main);
      tailRest = -0.35;
      break;
    }
    case 'short':
      bm(tb, -1.1, -1.1, -tl + 0.8, 1.1, 1.1, 0.5, main);
      bm(tb, -1.15, -1.15, -tl, 1.15, 1.15, -tl + 0.8, c.tip || dark);
      tailRest = 0.5;
      break;
    case 'thin':
      bm(tb, -0.5, -0.5, -tl, 0.5, 0.5, 0.5, c.tip || main);
      bm(tb, -0.5, 0.2, -tl - 2, 0.5, 1.2, -tl + 0.2, c.tip || main);
      tailRest = -0.25;
      break;
    case 'tuft':
      bm(tb, -0.45, -0.45, -tl, 0.45, 0.45, 0.5, main);
      bm(tb, -0.8, -0.3, -tl - 2, 0.8, 1.3, -tl + 0.2, dark);
      bm(tb, -0.9, -0.2, -tl - 3.2, 0.9, 1.4, -tl - 1.8, c.tip || WHITE);
      tailRest = 0.1;
      break;
    case 'puff':
      bm(tb, -1.4, -1.4, -1.8, 1.4, 1.4, 0.6, c.tip || WHITE);
      tailRest = 0.4;
      break;
    case 'squirrel':
      bm(tb, -2, -1.5, -3, 2, 1.8, 0.5, main);
      bm(tb, -2.3, 1.8, -4.4, 2.3, 9.5, -1.0, main);
      bm(tb, -2.1, 7.4, -1.0, 2.1, 10, 1.6, main);
      bm(tb, -1.5, 9.5, -3.8, 1.5, 10.2, -1.4, c.tip || main);
      tailRest = 0;
      break;
    case 'curl':
      bm(tb, -0.4, -0.4, -1.2, 0.4, 0.4, 0.4, main);
      bm(tb, -0.4, 0.4, -1.8, 0.4, 1.2, -1.0, main);
      bm(tb, -0.4, 1.2, -1.2, 0.4, 1.8, -0.4, main);
      break;
    default: break;
  }

  const legPos = [];
  const lx = W / 2 - lw / 2 - 0.1, lzF = L / 2 - lw / 2 - 0.6, lzB = -L / 2 + lw / 2 + 0.6;
  legPos.push([-lx, lh, lzF], [lx, lh, lzF], [-lx, lh, lzB], [lx, lh, lzB]);

  // Zunge zum Hecheln (nur für die Spielfigur, sonst unsichtbar)
  let tongue = null, tonguePos = null;
  if (opt.tongue) {
    const tg = new VoxBuilder('animal');
    bm(tg, -0.8, -2.2, -0.65, 0.8, 0.3, 0.65, 0xff6f91);
    tongue = tg.geometry();
    tonguePos = [0, sy0 + 0.25, hz1 + sl - 1.0];
  }

  return {
    legH: lh,
    tongue, tonguePos,
    body: bb.geometry(),
    head: hb.geometry(), headPos: [0, H * 0.62, L / 2 - 0.6],
    tail: p.tail && p.tail !== 'none' ? tb.geometry() : null, tailPos: [0, H * 0.62, -L / 2 + 0.4], tailRest,
    legs: legPos.map((pos) => ({ geo: legGeo, pos })),
    wings: [],
    height: lh + H * 0.62 + hy1 + Math.max(eh, p.antlers || p.horns === 'ram' ? 6 : 0, opt.crown ? 2.4 : 0) + 1,
    length: L + hl + sl,
  };
}

// ---------------------------------------------------------------------------
// Vögel (Rebhuhn, Ente, Gans, Schneehuhn)
// ---------------------------------------------------------------------------
function buildBird(p, c, opt) {
  const W = p.bodyW, H = p.bodyH, L = p.bodyL, lh = p.legH;
  const hw = p.headW, hh = p.headH, hl = p.headL;
  const lb = new VoxBuilder('animal');
  bm(lb, -0.4, -lh, -0.4, 0.4, 0.6, 0.4, c.leg);
  bm(lb, -0.8, -lh, -0.5, 0.8, -lh + 0.4, 1.3, c.leg);
  const legGeo = lb.geometry();

  const bb = new VoxBuilder('animal');
  bm(bb, -W / 2, -0.4, -L / 2, W / 2, SM ? H - 0.45 : H - 1, L / 2, c.main);
  if (!SM) bm(bb, -W / 2 + 0.6, H - 1, -L / 2 + 0.6, W / 2 - 0.6, H - 0.4, L / 2 - 0.6, c.main);
  bm(bb, -W / 2 + 0.6, -0.6, -L / 2 + 1.2, W / 2 - 0.6, H * 0.55, L / 2 + 0.15, c.belly);

  const hb = new VoxBuilder('animal');
  let ny = 0;
  if (p.neck) {
    bm(hb, -1.1, -0.5, -0.6, 1.1, p.neck + 0.5, 1.2, c.head);
    ny = p.neck;
  }
  bm(hb, -hw / 2, ny, -hl / 2 + 0.6, hw / 2, SM ? ny + hh - 0.1 : ny + hh - 0.6, hl / 2 + 0.6, c.head);
  if (!SM) bm(hb, -hw / 2 + 0.5, ny + hh - 0.6, -hl / 2 + 1.0, hw / 2 - 0.5, ny + hh, hl / 2 + 0.2, c.head);
  const fz = hl / 2 + 0.6;
  if (p.beak === 'duck') bm(hb, -1.3, ny + 0.6, fz - 0.2, 1.3, ny + 1.5, fz + 2.4, c.beak);
  else if (p.beak === 'pouch') {
    // Pelikan: langer Schnabel mit Kehlsack
    bm(hb, -0.85, ny + 1.1, fz - 0.2, 0.85, ny + 1.8, fz + 5.2, c.beak);
    bm(hb, -0.5, ny + 0.75, fz + 4.9, 0.5, ny + 1.6, fz + 5.7, darken(c.beak, 0.85));
    bm(hb, -0.75, ny - 0.7, fz - 0.4, 0.75, ny + 1.1, fz + 3.9, c.pouch);
  } else if (p.beak === 'hook') {
    // Greifvogel: kräftiger Schnabel mit Haken
    bm(hb, -0.95, ny + 0.9, fz - 0.2, 0.95, ny + 2.3, fz + 1.5, 0xf2b830);
    bm(hb, -0.7, ny + 0.6, fz + 1.3, 0.7, ny + 2.0, fz + 2.5, c.beak);
    bm(hb, -0.45, ny - 0.4, fz + 1.8, 0.45, ny + 0.9, fz + 2.6, c.beak);
  } else if (p.beak === 'long') bm(hb, -0.8, ny + 0.7, fz - 0.2, 0.8, ny + 1.9, fz + 2.4, c.beak);
  else bm(hb, -0.75, ny + 1.0, fz - 0.2, 0.75, ny + 2.1, fz + 1.3, c.beak);
  addEyes(hb, hw * 0.28 + 0.1, ny + 2.0, fz, 1.6, {});
  if (p.comb) for (const s of [-1, 1]) bm(hb, s * 0.6, ny + 3.6, fz - 0.6, s * 2.0, ny + 4.0, fz + 0.2, 0xff4a4a);
  if (opt.crown) addCrown(hb, 0, ny + hh, 0.6, 1.4);

  const tb = new VoxBuilder('animal');
  bm(tb, -W / 2 + 1, -0.5, -3, W / 2 - 1, 0.6, 0.3, c.dark);

  const wings = [];
  for (const s of [-1, 1]) {
    const wb = new VoxBuilder('animal');
    bm(wb, 0, -H * 0.62, -L * 0.42, s * 0.8, 0.3, L * 0.3, c.wing);
    wings.push({ geo: wb.geometry(), pos: [s * W / 2, H * 0.78, 0.3], side: s });
  }
  return {
    legH: lh,
    body: bb.geometry(),
    head: hb.geometry(), headPos: [0, H - 0.8, L / 2 - 1.4],
    tail: tb.geometry(), tailPos: [0, H * 0.6, -L / 2 + 0.3], tailRest: 0.5,
    legs: [
      { geo: legGeo, pos: [-1.4, lh, 0.3] },
      { geo: legGeo, pos: [1.4, lh, 0.3] },
    ],
    wings,
    height: lh + H + (p.neck || 0) + hh + 1,
    length: L + 3,
  };
}

// ---------------------------------------------------------------------------
// Frosch / Kröte
// ---------------------------------------------------------------------------
function buildFrog(p, c, opt) {
  const lh = 1.2;
  const bb = new VoxBuilder('animal');
  bm(bb, -3.5, 0, -3.5, 3.5, SM ? 3.75 : 3.2, 3, c.main);
  if (!SM) bm(bb, -3, 3.2, -3, 3, 3.8, 2.5, c.main);
  bm(bb, -2.8, -0.2, -2.6, 2.8, 1.6, 3.15, c.belly);
  const spots = [[-1.6, -1.6], [1.2, -0.4], [-0.2, 1.4], [1.9, -2.4]];
  for (const [x, z] of spots) bm(bb, x - 0.55, 3.75, z - 0.55, x + 0.55, 3.95, z + 0.55, p.toad ? c.wart : c.dark);
  if (p.toad) for (const [x, z] of [[-2.2, 0.4], [2.4, 1.2], [0.6, -2.2]]) bm(bb, x - 0.45, 3.2, z - 0.45, x + 0.45, 4.2, z + 0.45, c.wart);

  const hb = new VoxBuilder('animal');
  bm(hb, -3.8, 0, -0.5, 3.8, 2.6, 3.5, c.main);
  bm(hb, -3.0, 0.5, 3.45, 3.0, 0.8, 3.6, c.dark);
  bm(hb, -3.2, 0, 1.0, 3.2, 0.5, 3.55, c.belly);
  for (const s of [-1, 1]) {
    bm(hb, s * 1.0, 2.2, 0.4, s * 3.7, 4.6, 3.0, c.main);
  }
  addEyes(hb, 2.35, 2.7, 3.0, 1.9, { noBlush: true, iris: IRIS_AMBER });
  for (const s of [-1, 1]) bm(hb, s * 2.0, 1.0, 3.45, s * 3.5, 1.6, 3.65, BLUSH);
  if (opt.crown) addCrown(hb, 0, 2.6, 1.0, 1.0);

  const lfb = new VoxBuilder('animal');
  bm(lfb, -0.7, -lh, -0.7, 0.7, 0.6, 0.7, c.main);
  bm(lfb, -1, -lh, -0.2, 1, -lh + 0.4, 1.2, c.main);
  const lbb = new VoxBuilder('animal');
  bm(lbb, -1.2, -lh, -2.4, 1.2, 1.6, 1.2, c.main);
  bm(lbb, -1.4, -lh, 0.6, 1.4, -lh + 0.4, 2.4, c.main);
  const fg = lfb.geometry(), bg = lbb.geometry();
  return {
    legH: lh,
    body: bb.geometry(),
    head: hb.geometry(), headPos: [0, 1.6, 2.6],
    tail: null, tailPos: [0, 0, 0], tailRest: 0,
    legs: [
      { geo: fg, pos: [-2.6, lh, 2.0] }, { geo: fg, pos: [2.6, lh, 2.0] },
      { geo: bg, pos: [-3.5, lh, -1.6] }, { geo: bg, pos: [3.5, lh, -1.6] },
    ],
    wings: [],
    height: lh + 1.6 + 4.6 + (opt.crown ? 2.5 : 0),
    length: 9,
  };
}

// ---------------------------------------------------------------------------
// Eidechse / Waran
// ---------------------------------------------------------------------------
function buildLizard(p, c, opt) {
  const lh = 1.6;
  const k = p.monitor ? 1.15 : 1;
  const bb = new VoxBuilder('animal');
  bm(bb, -2.2, -0.4, -4.5 * k, 2.2, 2.4, 4.5 * k, c.main);
  bm(bb, -1.8, -0.6, -4 * k, 1.8, 0.6, 4 * k, c.belly);
  for (const [x, z] of [[-1, -2.5], [1, -0.5], [-0.8, 1.6], [0.9, 3.2], [0, -3.8]]) bm(bb, x - 0.5, 2.38, z * k - 0.5, x + 0.5, 2.5, z * k + 0.5, c.spot);
  if (p.salamander) for (const s of [-1, 1]) {
    for (const z of [-3.1, 0, 2.8]) bm(bb, s * 1.4, 0.8, z - 0.7, s * 2.32, 2.52, z + 0.65, c.spot);
  }
  if (p.monitor) for (let z = -4; z < 4.5; z += 1.6) bm(bb, -0.4, 2.4, z - 0.4, 0.4, 3.2, z + 0.4, c.dark);

  const hb = new VoxBuilder('animal');
  bm(hb, -1.9, -0.6, -0.4, 1.9, 1.9, 3.6, c.main);
  bm(hb, -1.4, -0.6, 3.6, 1.4, 1.1, 5.0, c.main);
  bm(hb, -1.5, -0.7, 0.5, 1.5, -0.3, 4.9, c.belly);
  for (const s of [-1, 1]) bm(hb, s * 0.4, 1.2, 1.4, s * 2.3, 3.0, 3.4, c.main);
  addEyes(hb, 1.35, 1.45, 3.4, 1.4, { noBlush: true, iris: IRIS_AMBER });
  for (const s of [-1, 1]) bm(hb, s * 1.0, 0.2, 4.95, s * 1.45, 0.7, 5.05, BLUSH);
  bm(hb, -0.5, 0.5, 5.0, 0.5, 0.8, 5.1, darken(c.main, 0.5));
  if (opt.crown) addCrown(hb, 0, 1.9, 1.0, 1.2);

  const tb = new VoxBuilder('animal');
  bm(tb, -1.6, -0.6, -3, 1.6, 1.6, 0.3, c.main);
  bm(tb, -1.1, -0.5, -6, 1.1, 1.0, -2.8, c.main);
  bm(tb, -0.6, -0.4, -8.6, 0.6, 0.6, -5.8, c.dark);
  if (p.salamander) {
    for (const s of [-1, 1]) bm(hb, s * 0.6, 2.8, 1.45, s * 2.1, 3.08, 2.6, c.spot);
    bm(tb, -1.65, -0.3, -2.6, 1.65, 1.7, -1.45, c.spot);
    bm(tb, -1.16, -0.35, -5.3, 1.16, 1.05, -4.4, c.spot);
  }
  if (p.monitor) bm(tb, -0.3, 1.0, -5.5, 0.3, 1.8, -1, c.dark);

  const lb = new VoxBuilder('animal');
  bm(lb, -0.7, -lh, -0.7, 0.7, 0.4, 0.7, c.main);
  bm(lb, -0.9, -lh, -0.3, 0.9, -lh + 0.4, 1.3, c.dark);
  const lg = lb.geometry();
  return {
    legH: lh,
    body: bb.geometry(),
    head: hb.geometry(), headPos: [0, 0.8, 4.3 * k],
    tail: tb.geometry(), tailPos: [0, 0.6, -4.4 * k], tailRest: -0.1,
    legs: [
      { geo: lg, pos: [-2.7, lh, 2.8 * k] }, { geo: lg, pos: [2.7, lh, 2.8 * k] },
      { geo: lg, pos: [-2.7, lh, -2.8 * k] }, { geo: lg, pos: [2.7, lh, -2.8 * k] },
    ],
    wings: [],
    sprawl: true,
    height: lh + 3.5 + (opt.crown ? 2.5 : 0),
    length: 18,
  };
}

// ---------------------------------------------------------------------------
// Schildkröte
// ---------------------------------------------------------------------------
function buildTurtle(p, c, opt) {
  const lh = 1.2;
  const bb = new VoxBuilder('animal');
  bm(bb, -4.8, -0.6, -5.3, 4.8, 0.4, 5.3, c.belly);
  bm(bb, -4.5, 0.4, -5, 4.5, 2, 5, c.main);
  bm(bb, -3.8, 2, -4.2, 3.8, 3.4, 4.2, c.main);
  bm(bb, -2.4, 3.4, -2.8, 2.4, 4.2, 2.8, darken(c.main, 1.15));
  for (const [x, z] of [[-2.4, -2.6], [2.4, -2.6], [-2.4, 2.4], [2.4, 2.4], [0, 0]]) bm(bb, x - 0.9, 3.38, z - 0.9, x + 0.9, 3.5, z + 0.9, c.dark);
  if (p.garden) {
    // Auf dem uralten Panzer wächst ein kleiner Garten: Moos, Farn und ein Kirschbäumchen
    bm(bb, -3.4, 3.3, -3.6, -0.4, 4.1, 0.6, c.moss);
    bm(bb, -1.6, 4.0, -2.2, 2.0, 4.7, 1.8, c.moss);
    bm(bb, 1.2, 3.2, 0.8, 3.6, 3.9, 3.6, darken(c.moss, 0.85));
    bm(bb, 0.2, 4.4, -1.2, 1.1, 7.6, -0.3, 0x5a3e34);
    bm(bb, -1.4, 6.8, -2.8, 2.8, 9.0, 1.2, c.bloom);
    bm(bb, -0.6, 8.8, -2.0, 1.9, 10.0, 0.5, darken(c.bloom, 1.12));
    bm(bb, -3.4, 7.2, -1.4, -1.2, 8.4, 0.6, darken(c.bloom, 0.9));
    for (const [x, z] of [[-2.8, -2.6], [2.6, 2.6], [-1, 1.4]]) bm(bb, x - 0.35, 4, z - 0.35, x + 0.35, 5.2, z + 0.35, 0xfff0a0);
  }
  const hb = new VoxBuilder('animal');
  bm(hb, -1.6, -0.6, -0.6, 1.6, 2.0, 3.0, c.skin);
  addEyes(hb, 0.95, 0.7, 3.0, 1.2, { noBlush: true, iris: IRIS_AMBER });
  bm(hb, -0.6, -0.4, 2.9, 0.6, 0.3, 3.4, darken(c.skin, 0.6));
  if (opt.crown) addCrown(hb, 0, 2.0, 1.0, 1.0);
  const lb = new VoxBuilder('animal');
  bm(lb, -1, -lh, -1, 1, 0.6, 1, c.skin);
  const lg = lb.geometry();
  const tb = new VoxBuilder('animal');
  bm(tb, -0.5, -0.4, -1.4, 0.5, 0.4, 0.2, c.skin);
  return {
    legH: lh,
    body: bb.geometry(),
    head: hb.geometry(), headPos: [0, 0.6, 5],
    tail: tb.geometry(), tailPos: [0, 0.4, -5], tailRest: 0,
    legs: [
      { geo: lg, pos: [-3.4, lh, 3.4] }, { geo: lg, pos: [3.4, lh, 3.4] },
      { geo: lg, pos: [-3.4, lh, -3.4] }, { geo: lg, pos: [3.4, lh, -3.4] },
    ],
    wings: [],
    height: lh + (p.garden ? 10 : 4.6),
    length: 13,
  };
}

// ---------------------------------------------------------------------------
// Krabbe (auch Einsiedlerkrebs mit Schneckenhaus und die Riesenkrabbe)
// Beine sitzen paarweise links und rechts, die Scheren sind eigene Gelenke mit beweglichem Finger
// ---------------------------------------------------------------------------
function buildCrab(p, c, opt) {
  const lh = p.giant ? 2.6 : 2.0;
  const bb = new VoxBuilder('animal');
  bm(bb, -4.4, 0, -3, 4.4, 2.5, 2.9, c.main);
  bm(bb, -5.3, 0.7, -1.9, 5.3, 1.9, 1.7, c.main);
  bm(bb, -3.6, 2.2, -2.4, 3.6, SM ? 3.7 : 3.4, 2.1, c.main);
  bm(bb, -3.9, -0.5, -2.5, 3.9, 0.7, 2.8, c.belly);
  bm(bb, -3.3, 0.35, 2.5, 3.3, 1.2, 3.15, c.belly);
  if (p.shell) {
    // Schneckenhaus, das sich nach hinten oben eindreht
    for (const [x, y, z, r, k] of [[0, 3.2, -1.6, 3.5, 0], [0.4, 5.2, -3.2, 2.7, 1], [0.8, 6.9, -4.2, 1.9, 0], [1.1, 8.2, -4.7, 1.2, 1]]) bm(bb, x - r, y - r * 0.8, z - r * 0.9, x + r, y + r * 0.8, z + r * 0.9, k ? c.swirl : c.shell);
  } else {
    const y = SM ? 3.62 : 3.38;
    for (const [x, z, r] of [[-2.1, -0.9, 0.55], [2.1, -0.9, 0.55], [-0.9, -1.6, 0.4], [0.9, -1.6, 0.4], [-1.5, 0.7, 0.45], [1.5, 0.7, 0.45]]) bm(bb, x - r, y, z - r, x + r, y + 0.2, z + r, c.spot || c.dark);
  }
  if (p.giant) {
    // Stacheln am Panzerrand, Seepocken und ein Seestern auf dem Rücken
    for (const s of [-1, 1]) for (const [x, y, z] of [[5.3, 1.2, 0.9], [5.5, 1.3, -0.3], [5.2, 1.4, -1.5], [4.0, 2.5, 1.9], [4.1, 2.6, -2.2]]) {
      bm(bb, s * (x - 0.9), y - 0.45, z - 0.5, s * (x + 0.3), y + 0.55, z + 0.5, c.dark);
      bm(bb, s * (x + 0.1), y - 0.2, z - 0.25, s * (x + 0.85), y + 0.4, z + 0.25, c.tip);
    }
    for (const [x, z, r] of [[-2.9, -1.9, 0.5], [-3.3, -0.9, 0.35], [3.0, -1.6, 0.45], [2.4, 1.4, 0.3]]) { bb.tag = 'ball'; bm(bb, x - r, 3.1, z - r, x + r, 3.1 + r * 2, z + r, 0xf0ead8); bb.tag = null; }
  }
  if (opt.crown) addCrown(bb, 0, SM ? 3.5 : 3.3, -0.3, 1.5);

  // Stielaugen
  const hb = new VoxBuilder('animal');
  bm(hb, -2.2, -0.7, -0.8, 2.2, 0.7, 0.55, c.main);
  for (const s of [-1, 1]) {
    bm(hb, s * 1.15, 0.2, -0.45, s * 1.85, 2.3, 0.25, darken(c.main, 1.1));
    bm(hb, s * 0.75, 1.9, -0.95, s * 2.3, 3.5, 0.6, darken(c.main, 1.1));
  }
  addEyes(hb, 1.52, 2.0, 0.62, 1.35, { noBlush: true, iris: IRIS_AMBER });
  const mouth = hb.tag;
  hb.tag = 'decal';
  bm(hb, -0.8, -0.35, 0.5, 0.8, -0.1, 0.72, c.dark);
  if (!REAL) for (const s of [-1, 1]) bm(hb, s * 1.2, -0.3, 0.45, s * 2.0, 0.25, 0.7, BLUSH);
  hb.tag = mouth;

  // Laufbeine: Oberschenkel hinauf, Unterschenkel hinunter zur Spitze
  const legs = [];
  for (const [z, turn, k] of [[1.3, -0.35, 0.95], [-0.3, 0.05, 1.05], [-1.9, 0.5, 0.95]]) for (const s of [-1, 1]) {
    const lb = new VoxBuilder('animal');
    bm(lb, 0, -0.35, -0.45, s * 2.0 * k, 0.75, 0.45, c.main);
    bm(lb, s * 1.5 * k, 0, -0.42, s * 3.1 * k, 1.15, 0.42, c.main);
    bm(lb, s * 2.7 * k, -lh * 0.55, -0.36, s * 3.6 * k, 0.8, 0.36, c.dark);
    bm(lb, s * 3.15 * k, -lh, -0.26, s * 3.75 * k, -lh * 0.4, 0.26, c.tip);
    legs.push({ geo: lb.geometry(), pos: [s * 4.0, lh, z], turn: s * turn, side: s });
  }

  // Scheren: Arm und feste Hälfte, dazu der bewegliche Finger
  const g = p.giant ? 1.45 : 1;
  const claws = [-1, 1].map((s) => {
    const ab = new VoxBuilder('animal');
    bm(ab, -0.55 * g, -0.6, -0.3, 0.55 * g, 0.6, 2.4, c.main);
    bm(ab, -1.35 * g, -1.1 * g, 1.9, 1.35 * g, 1.1 * g, 1.9 + 2.7 * g, c.claw);
    bm(ab, s * 0.25 * g, -0.85 * g, 1.7 + 2.5 * g, s * 1.3 * g, 0.75 * g, 1.7 + 4.1 * g, c.claw);
    bm(ab, s * 0.15 * g, -0.6 * g, 1.7 + 3.9 * g, s * 0.95 * g, 0.45 * g, 1.7 + 5.0 * g, c.tip);
    if (p.giant) for (const [y, z] of [[1.5, 2.9], [1.5, 4.3]]) bm(ab, -0.4, y - 0.2, z - 0.4, 0.4, y + 0.65, z + 0.4, c.dark);
    const fb = new VoxBuilder('animal');
    bm(fb, -0.45 * g, -0.7 * g, -0.4 * g, 0.45 * g, 0.65 * g, 1.6 * g, c.claw);
    bm(fb, -0.32 * g, -0.45 * g, 1.4 * g, 0.38 * g, 0.4 * g, 2.6 * g, c.tip);
    return { side: s, geo: ab.geometry(), pos: [s * 3.9, 1.4, 2.3], finger: fb.geometry(), fingerPos: [-s * 0.8 * g, 0, 1.7 + 2.4 * g] };
  });
  return {
    legH: lh,
    body: bb.geometry(),
    head: hb.geometry(), headPos: [0, 2.4, 2.4],
    tail: null, tailPos: [0, 0, 0], tailRest: 0,
    legs, claws, wings: [], lunge: 0.25,
    height: lh + (p.shell ? 8.5 : 6) + (opt.crown ? 1 : 0),
    length: 13,
  };
}

// ---------------------------------------------------------------------------
// Fisch: schwimmt knapp unter der Oberfläche, nur die Rückenflosse schaut heraus
// ---------------------------------------------------------------------------
function buildFish(p, c, opt) {
  const bb = new VoxBuilder('animal');
  bm(bb, -1.5, 0.3, -3.4, 1.5, 4.2, 2.6, c.main);
  bm(bb, -1.0, 0.8, -5.0, 1.0, 3.4, -3.0, c.main);
  bm(bb, -1.3, -0.1, -2.8, 1.3, 1.5, 2.8, c.belly);
  bm(bb, -0.35, 3.8, -2.6, 0.35, 5.6, 0.9, c.fin);
  bm(bb, -0.3, 5.0, -2.6, 0.3, 6.5, -0.7, c.fin);
  for (const s of [-1, 1]) bm(bb, s * 1.3, 0.9, 0.2, s * 2.9, 1.4, 1.7, c.fin);
  for (const z of [-2, -0.4]) for (const s of [-1, 1]) bm(bb, s * 1.45, 1.6, z - 0.35, s * 1.65, 3.6, z + 0.35, c.dark);
  const hb = new VoxBuilder('animal');
  bm(hb, -1.4, -1.6, -0.6, 1.4, 1.7, 1.9, c.main);
  bm(hb, -1.0, -1.3, 1.6, 1.0, 0.7, 2.9, c.main);
  bm(hb, -0.8, -1.7, 0.2, 0.8, -0.7, 2.7, c.belly);
  // Augen seitlich am Kopf
  const tag = hb.tag;
  for (const s of [-1, 1]) {
    hb.tag = 'eye';
    bm(hb, s * 1.2, 0.1, 0.5, s * 1.62, 1.3, 1.7, SM ? IRIS_AMBER : EYE);
    hb.tag = 'decalg';
    if (!opt.asleep) bm(hb, s * 1.6, 0.75, 1.1, s * 1.72, 1.1, 1.45, WHITE);
  }
  hb.tag = tag;
  const tb = new VoxBuilder('animal');
  bm(tb, -0.4, -0.8, -1.4, 0.4, 0.9, 0.4, c.main);
  bm(tb, -0.3, 0.3, -3.2, 0.3, 2.5, -1.0, c.fin);
  bm(tb, -0.3, -2.0, -3.0, 0.3, -0.1, -1.0, c.fin);
  return {
    legH: 0,
    body: bb.geometry(),
    head: hb.geometry(), headPos: [0, 2.1, 2.3],
    tail: tb.geometry(), tailPos: [0, 2.1, -4.7], tailRest: 0,
    legs: [], wings: [], lunge: 0.3,
    height: 5.4,
    length: 11,
  };
}

const BUILDERS = { quad: (p, c, opt) => (REAL && p.kind ? buildRealPredator(p, c, opt) : buildQuad(p, c, opt)), bird: buildBird, frog: buildFrog, lizard: buildLizard, turtle: buildTurtle, crab: buildCrab, fish: buildFish };
const partsCache = new Map();

function getParts(model, params, colors, opt) {
  const key = model + JSON.stringify(params) + JSON.stringify(colors) + (opt.asleep ? 'S' : '') + (opt.crown ? 'C' : '') + (opt.tongue ? 'T' : '');
  let parts = partsCache.get(key);
  if (!parts) {
    parts = BUILDERS[model](params, colors, opt);
    partsCache.set(key, parts);
  }
  return parts;
}

// ---------------------------------------------------------------------------
// Rig erzeugen
// ---------------------------------------------------------------------------
let sharedFur = null, sharedShineFur = null;
export function createRig(model, params, colors, size, opt = {}) {
  const parts = getParts(model, params, colors, opt);
  const material = opt.material || sharedMaterial;
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  const scale = VOX * size;
  inner.scale.setScalar(scale);
  // Fell (nur Säugetiere, nur realistische Grafik)
  const furOn = REAL && GFX.furShells > 0 && model === 'quad' && opt.fur !== false;
  const furMat = !furOn ? null : colors.shine ? sharedShineFur || (sharedShineFur = furMaterial(GFX.furShells, 0.2, 8, true))
    : sharedFur || (sharedFur = furMaterial(GFX.furShells, 0.32, 8));
  const fur = [];
  const mk = (geo) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = true;
    if (furOn) {
      const f = furShells(geo, furMat, GFX.furShells);
      m.add(f);
      fur.push(f);
    }
    return m;
  };
  const body = new THREE.Group();
  body.position.set(0, parts.legH, 0);
  inner.add(body);
  body.add(mk(parts.body));
  const head = new THREE.Group();
  head.position.set(...parts.headPos);
  const face = mk(parts.head);
  head.add(face);
  function closeEyes(closed) {
    const geo = closed ? getParts(model, params, colors, { asleep: true }).head : parts.head;
    face.geometry = geo;
    if (furOn) face.children[0].geometry = geo;
  }
  body.add(head);
  let tongue = null;
  if (parts.tongue) {
    tongue = new THREE.Mesh(parts.tongue, material);
    tongue.position.set(...parts.tonguePos);
    tongue.visible = false;
    head.add(tongue);
  }
  let tail = null;
  if (parts.tail) {
    tail = new THREE.Group();
    tail.position.set(...parts.tailPos);
    tail.rotation.x = parts.tailRest;
    tail.add(mk(parts.tail));
    body.add(tail);
  }
  const legs = parts.legs.map((l) => {
    const g = new THREE.Group();
    g.position.set(...l.pos);
    g.add(mk(l.geo));
    if (l.turn != null) g.userData = { turn: l.turn, side: l.side };
    inner.add(g);
    return g;
  });
  // Scheren (nur Krabben)
  const claws = (parts.claws || []).map((k) => {
    const g = new THREE.Group(), finger = new THREE.Group();
    g.position.set(...k.pos);
    finger.position.set(...k.fingerPos);
    finger.add(mk(k.finger));
    g.add(mk(k.geo), finger);
    g.userData = { side: k.side, finger, open: 0 };
    body.add(g);
    return g;
  });
  const wings = parts.wings.map((w) => {
    const g = new THREE.Group();
    g.position.set(...w.pos);
    g.add(mk(w.geo));
    g.userData.side = w.side;
    body.add(g);
    return g;
  });
  return {
    root, inner, body, head, tail, legs, wings, claws, model, tongue, fur, furMat, closeEyes,
    scale,
    legH: parts.legH,
    lunge: parts.lunge ?? 1,
    headBase: head.position.clone(),
    bodyBaseY: parts.legH,
    tailRest: parts.tailRest,
    height: parts.height * scale,
    length: parts.length * scale,
    phase: Math.random() * 10,
    seed: Math.random() * 100,
    lie: 0,
  };
}

// ---------------------------------------------------------------------------
// Animation
// a = { move: 0..1, time, attack: 0..1, crouch, air, flying, verticalSpeed, down, hop, sleep, happy, tired: 0..1 }
// ---------------------------------------------------------------------------
export function animateRig(rig, dt, a) {
  const move = a.move || 0;
  const t = a.time;
  rig.phase += dt * (3 + 13 * move) * (rig.model === 'bird' ? 1.4 : 1);
  const ph = rig.phase;
  const sw = Math.sin(ph);
  const amp = Math.min(1, move * 2.2) * (rig.model === 'quad' ? 0.85 : 0.7);

  // Hinlegen (Schlafen / erschöpft)
  const lieTarget = a.down ? 1 : 0;
  rig.lie += (lieTarget - rig.lie) * Math.min(1, dt * 5);

  let bodyY = rig.bodyBaseY;
  let hopY = 0;
  if (rig.model === 'crab') {
    // Seitwärts trippeln: die Beine heben sich nacheinander und greifen nach außen
    rig.legs.forEach((l, i) => {
      const { side, turn } = l.userData, w = ph * 1.5 + i * 2.1;
      l.rotation.z = a.air ? side * 0.75 : side * Math.max(0, Math.sin(w)) * 0.55 * amp;
      l.rotation.y = turn + Math.cos(w) * 0.3 * amp;
    });
    bodyY += Math.abs(Math.sin(ph * 1.5)) * 0.25 * amp;
  } else if (a.hop && move > 0.05) {
    hopY = Math.abs(Math.sin(ph * 0.5)) * 2.2 * Math.min(1, move * 2);
    const legA = Math.sin(ph * 0.5) * 0.9;
    rig.legs.forEach((l, i) => { l.rotation.x = i < 2 ? -legA * 0.6 : legA; });
  } else if (rig.legs.length === 4) {
    const s2 = rig.model === 'lizard' ? 1.4 : 1;
    rig.legs[0].rotation.x = sw * amp * s2;
    rig.legs[3].rotation.x = sw * amp * s2;
    rig.legs[1].rotation.x = -sw * amp * s2;
    rig.legs[2].rotation.x = -sw * amp * s2;
    bodyY += Math.abs(Math.cos(ph)) * 0.35 * Math.min(1, move * 2);
  } else if (rig.legs.length === 2) {
    rig.legs[0].rotation.x = sw * amp * 1.1;
    rig.legs[1].rotation.x = -sw * amp * 1.1;
    bodyY += Math.abs(Math.cos(ph)) * 0.3 * Math.min(1, move * 2);
  }
  if (a.air && rig.model !== 'crab') {
    rig.legs.forEach((l, i) => { l.rotation.x = i < 2 ? -0.9 : 0.9; });
  }
  if (a.crouch) bodyY -= rig.legH * 0.35;
  const tired = a.tired || 0;
  const fear = a.fear || 0;
  bodyY -= rig.legH * (0.12 * tired + 0.12 * fear);
  rig.inner.position.y = hopY * rig.scale;
  rig.inner.position.x = fear > 0.7 ? Math.sin(t * 57 + rig.seed) * 0.018 * fear : 0;
  rig.body.position.y = bodyY;
  // Atmen (erschöpft: schnelles Hecheln)
  const pant = Math.sin(t * 15 + rig.seed);
  const breath = 1 + Math.sin(t * 2.6 + rig.seed) * 0.025 * (1 - tired) + pant * 0.055 * tired;
  rig.body.scale.set(1 + pant * 0.025 * tired, breath, 1);
  // Körper neigen beim Rennen
  rig.body.rotation.x = a.flying ? -0.32 * Math.tanh(a.verticalSpeed / 9) : -move * 0.08 + (a.air ? -0.2 : 0);

  // Kopf
  const look = move < 0.05 && !a.attack ? Math.sin(t * 0.6 + rig.seed) * 0.45 * (Math.sin(t * 0.23 + rig.seed) > 0.2 ? 1 : 0) : 0;
  rig.head.rotation.y += (look - rig.head.rotation.y) * Math.min(1, dt * 3);
  const atk = a.attack || 0;
  rig.head.rotation.x = -atk * 0.35 + Math.sin(ph * 2) * 0.04 * move + (a.happy ? Math.sin(t * 10) * 0.12 : 0) + tired * (0.26 + pant * 0.05) - fear * 0.3;
  rig.head.position.z = rig.headBase.z + atk * 2.0 * rig.lunge;
  rig.head.position.y = rig.headBase.y - atk * 0.6 * rig.lunge + (a.crouch ? -0.8 : 0) - tired * 0.9;
  if (rig.tongue) {
    rig.tongue.visible = tired > 0.15 && !a.attack;
    if (rig.tongue.visible) rig.tongue.scale.set(1, (0.45 + 0.55 * tired) * (1 + pant * 0.18), 1);
  }

  // Schwanz
  if (rig.tail) {
    const wagSpeed = a.happy ? 16 : move > 0.05 ? 9 : 2.5;
    const wagAmp = a.happy ? 0.6 : move > 0.05 ? 0.25 : 0.18;
    rig.tail.rotation.y = Math.sin(t * wagSpeed + rig.seed) * wagAmp;
    rig.tail.rotation.x = rig.tailRest + (a.happy ? 0.4 : 0) + move * 0.15 - tired * 0.55;
  }

  // Flügel
  for (const w of rig.wings) {
    const s = w.userData.side;
    if (a.flying) w.rotation.z = s * (1.32 + Math.sin(t * 19 + rig.seed) * 0.62);
    else if (move > 0.5 || a.air) w.rotation.z = s * (Math.sin(t * 22) * 0.9 + 0.6);
    else w.rotation.z = s * Math.sin(t * 2 + rig.seed) * 0.03;
  }

  // Scheren: in Ruhe leicht angehoben, beim Ausholen hoch und weit offen, beim Zuschnappen nach vorn und zu
  for (const k of rig.claws) {
    const u = k.userData, s = u.side, wind = Math.max(a.cast || 0, atk < 0 ? -atk * 1.4 : 0), snap = Math.max(0, atk);
    const idle = Math.sin(t * 1.7 + rig.seed + s * 0.9);
    k.rotation.x = -0.28 - idle * 0.05 - wind * 0.75 + snap * 0.3 - (a.air ? 0.6 : 0) + tired * 0.3;
    k.rotation.y = s * (0.26 + wind * 0.45 - snap * 0.8 + idle * 0.05);
    const open = snap > 0.1 ? 0 : 0.34 + 0.12 * Math.max(0, Math.sin(t * 2.3 + rig.seed + s)) + wind * 0.6 + fear * 0.3;
    u.open += (open - u.open) * Math.min(1, dt * (snap > 0.1 ? 40 : 10));
    u.finger.rotation.y = -s * u.open;
    k.position.z = 2.3 + snap * 1.6;
  }
  if (rig.model === 'fish') {
    rig.body.rotation.y = Math.sin(ph) * (0.1 + 0.16 * move);
    rig.body.rotation.x = 0;
    rig.tail.rotation.y = Math.sin(ph - 1.1) * (0.35 + 0.4 * move);
    rig.head.rotation.y = -rig.body.rotation.y * 0.8;
  }

  // Schlafen: Pfoten anziehen, den Kopf ablegen, Schwanz seitlich anlegen.
  // Anders als bei Erschöpfung bleibt der Bauch dabei auf dem Nest.
  const sleep = a.sleep || 0;
  if (sleep || rig.sleep) {
    if ((sleep > 0.55) !== (rig.sleep > 0.55)) rig.closeEyes(sleep > 0.55);
    rig.sleep = sleep;
    const floor = REAL ? 1.45 : 0.95;
    rig.body.position.y += (floor - bodyY) * sleep;
    rig.body.rotation.x += (REAL ? 0.22 : 0.04) * sleep;
    const inhale = Math.sin(t * (2.35 + 0.17 * Math.cos(rig.seed)) + rig.seed);
    rig.body.scale.y += (1 + inhale * 0.085 - breath) * sleep;
    rig.body.scale.x += inhale * 0.032 * sleep;
    rig.body.position.y += (1 + inhale) * 0.12 * sleep;
    rig.legs.forEach((leg, i) => {
      leg.position.y = rig.legH + (floor - rig.legH) * sleep;
      leg.rotation.x += ((i < 2 ? -1.42 : -1.28) - leg.rotation.x) * sleep;
    });
    rig.head.position.y += ((REAL ? 2.1 : 2.35) - rig.head.position.y) * sleep;
    rig.head.rotation.x += ((REAL ? -0.02 : 0.075) - rig.head.rotation.x) * sleep;
    rig.head.rotation.y += (a.turn - rig.head.rotation.y) * sleep;
    if (rig.tail) {
      rig.tail.rotation.y += (a.side * 1.37 - rig.tail.rotation.y) * sleep;
      rig.tail.rotation.x *= 1 - sleep;
      rig.tail.rotation.z = a.side * (REAL ? 0.55 : 0.37) * sleep;
    }
  }
  // Erschöpft auf die Seite fallen
  rig.inner.rotation.z = rig.lie * 1.35;
  rig.inner.position.y += rig.lie * rig.height * 0.05;
}
