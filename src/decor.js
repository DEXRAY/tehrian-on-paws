// Voxel-Deko: Bäume, Büsche, Pilze, Blumen, Felsen, Höhlen ...
import { VoxBuilder, darken } from './voxel.js';
import { mulberry32 } from './util.js';
import { GFX } from './gfx.js';

const U = 0.25; // 1 Deko-Einheit = 0,25 Welteinheiten

function bm(b, xa, ya, za, xb, yb, zb, col) {
  b.boxMin(Math.min(xa, xb), Math.min(ya, yb), Math.min(za, zb), Math.max(xa, xb), Math.max(ya, yb), Math.max(za, zb), col);
}

// Blätterklumpen mit leichten Farbtupfern
function leafBlob(b, cx, y0, cz, w, h, d, col, rnd) {
  const prevTag = b.tag;
  b.tag = 'leaf';
  bm(b, cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, col);
  bm(b, cx - w / 2 + 1, y0 + h, cz - d / 2 + 1, cx + w / 2 - 1, y0 + h + 1, cz + d / 2 - 1, col);
  bm(b, cx - w / 2 + 1, y0 - 0.8, cz - d / 2 + 1, cx + w / 2 - 1, y0, cz + d / 2 - 1, darken(col, 0.85));
  const light = darken(col, 1.18), dk = darken(col, 0.82);
  for (let i = 0; i < 6; i++) {
    const side = Math.floor(rnd() * 4);
    const yy = y0 + 1 + rnd() * (h - 2.5);
    const t = (rnd() - 0.5) * (w - 3);
    const c = rnd() < 0.5 ? light : dk;
    if (side === 0) bm(b, cx + w / 2 - 0.1, yy, cz + t - 1, cx + w / 2 + 0.25, yy + 1.5, cz + t + 1, c);
    if (side === 1) bm(b, cx - w / 2 + 0.1, yy, cz + t - 1, cx - w / 2 - 0.25, yy + 1.5, cz + t + 1, c);
    if (side === 2) bm(b, cx + t - 1, yy, cz + d / 2 - 0.1, cx + t + 1, yy + 1.5, cz + d / 2 + 0.25, c);
    if (side === 3) bm(b, cx + t - 1, yy, cz - d / 2 + 0.1, cx + t + 1, yy + 1.5, cz - d / 2 - 0.25, c);
  }
  b.tag = prevTag;
}

const MAKERS = {
  oak(rnd) {
    const b = new VoxBuilder();
    const trunk = 0x8a5a3a;
    bm(b, -1.5, -1, -1.5, 1.5, 12, 1.5, trunk);
    bm(b, -2.2, -1, -0.8, 2.2, 1.2, 0.8, darken(trunk, 0.9));
    bm(b, -0.8, -1, -2.2, 0.8, 1.2, 2.2, darken(trunk, 0.9));
    bm(b, 1.5, 7, -0.6, 4, 8.2, 0.6, trunk);
    leafBlob(b, 0, 9, 0, 14, 7, 14, 0x4c9e3a, rnd);
    leafBlob(b, 3, 15, 1, 8, 4, 8, 0x58ab42, rnd);
    leafBlob(b, -3, 15.5, -2, 7, 3, 7, 0x52a43e, rnd);
    return b.geometry(U);
  },
  oak2(rnd) {
    const b = new VoxBuilder();
    const trunk = 0x7e5234;
    bm(b, -1.2, -1, -1.2, 1.2, 10, 1.2, trunk);
    leafBlob(b, 0, 7, 0, 11, 6, 11, 0x5aa83c, rnd);
    leafBlob(b, 0, 13, 0, 7, 3, 7, 0x6cb84a, rnd);
    bm(b, -3, 9, 5.4, -2, 10, 5.7, 0xff5a5a);
    bm(b, 2, 10, 5.4, 3, 11, 5.7, 0xff5a5a);
    bm(b, 5.4, 8.5, 1, 5.7, 9.5, 2, 0xff5a5a);
    return b.geometry(U);
  },
  pine(rnd, snowy = false) {
    const b = new VoxBuilder();
    const g = snowy ? 0x2f6e52 : 0x2e7a46, snow = 0xf4f8ff;
    bm(b, -1, -1, -1, 1, 5, 1, 0x6e4a30);
    const tiers = [[12, 5, 3.5], [9.5, 8.5, 3.5], [7, 12, 3.5], [4, 15.5, 3], [1.6, 18.5, 2]];
    for (const [w, y, h] of tiers) {
      b.tag = 'leaf';
      bm(b, -w / 2, y, -w / 2, w / 2, y + h, w / 2, g);
      b.tag = 'sway';
      if (snowy) bm(b, -w / 2 + 0.5, y + h, -w / 2 + 0.5, w / 2 - 0.5, y + h + 0.6, w / 2 - 0.5, snow);
      else bm(b, -w / 2 - 0.1, y, -w / 2 - 0.1, w / 2 + 0.1, y + 0.6, w / 2 + 0.1, darken(g, 0.8));
      b.tag = null;
    }
    if (rnd() < 0.5 && !snowy) bm(b, 6, 6, -0.5, 6.3, 7, 0.5, 0xffb84a);
    return b.geometry(U);
  },
  snowpine(rnd) { return MAKERS.pine(rnd, true); },
  birch(rnd) {
    const b = new VoxBuilder();
    bm(b, -1, -1, -1, 1, 13, 1, 0xf2efe6);
    for (const y of [2, 5, 8.5, 11]) bm(b, -1.1, y, -0.5, 1.1, y + 0.6, 0.6, 0x2a2a2a);
    leafBlob(b, 0, 10, 0, 9, 6, 9, 0x9ccc4a, rnd);
    leafBlob(b, 1, 15, 0, 5, 3, 5, 0xacd65a, rnd);
    return b.geometry(U);
  },
  bush(rnd) {
    const b = new VoxBuilder();
    leafBlob(b, 0, 0, 0, 6, 3.5, 6, 0x4a9a3c, rnd);
    return b.geometry(U);
  },
  berrybush(rnd) {
    const b = new VoxBuilder();
    leafBlob(b, 0, 0, 0, 6, 3.5, 6, 0x3e8c3a, rnd);
    return b.geometry(U);
  },
  berries() {
    const b = new VoxBuilder();
    b.tag = 'ball'; // glänzende Kugeln
    const pts = [[2.9, 1.5, 0.5], [-2.9, 2.2, -1], [0.5, 2.6, 2.9], [-1.5, 1.2, -2.9], [1.2, 4.2, 0.5], [-1, 4.2, -1], [2.9, 2.6, -1.6], [-1.8, 3, 2.9]];
    for (const [x, y, z] of pts) {
      bm(b, x - 0.55, y, z - 0.55, x + 0.55, y + 1.1, z + 0.55, 0xe8324a);
      bm(b, x - 0.2, y + 0.7, z - 0.2, x + 0.1, y + 1.0, z + 0.1, 0xffb0b8);
    }
    return b.geometry(U);
  },
  fern() {
    const b = new VoxBuilder();
    b.tag = 'sway';
    const g = 0x3f9a46;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      bm(b, 0, 0, 0, dx * 3 + (dz ? 0.5 : 0), 1.6, dz * 3 + (dx ? 0.5 : 0), g);
      bm(b, dx * 2.5, 1, dz * 2.5, dx * 4.2 + (dz ? 0.5 : 0), 1.6, dz * 4.2 + (dx ? 0.5 : 0), darken(g, 1.1));
    }
    bm(b, -0.6, 0, -0.6, 0.6, 2.8, 0.6, g);
    return b.geometry(U);
  },
  grass() {
    const b = new VoxBuilder();
    b.tag = 'sway';
    b.fine = true; // dünne Halme brauchen ein feines Raster
    const g = 0x5cb04a;
    bm(b, -0.3, 0, -0.3, 0.3, 2.2, 0.3, g);
    bm(b, 0.8, 0, 0.3, 1.3, 1.5, 0.8, darken(g, 1.1));
    bm(b, -1.2, 0, 0.2, -0.7, 1.7, 0.7, darken(g, 0.9));
    bm(b, 0.1, 0, -1.2, 0.6, 1.3, -0.7, g);
    return b.geometry(U);
  },
  tallgrass() {
    const b = new VoxBuilder();
    b.tag = 'sway';
    b.fine = true; // dünne Halme brauchen ein feines Raster
    const g = 0x9ccf54;
    for (const [x, z, h] of [[0, 0, 4], [1, 0.6, 3], [-1, 0.4, 3.4], [0.4, -1, 2.6], [-0.6, -0.8, 3.2]]) bm(b, x - 0.25, 0, z - 0.25, x + 0.25, h, z + 0.25, darken(g, 0.9 + (h - 2.6) * 0.1));
    bm(b, -0.4, 4, -0.4, 0.4, 5, 0.4, 0xd8c070);
    return b.geometry(U);
  },
  flower(rnd, color = 0xff7eb6) {
    const b = new VoxBuilder();
    b.tag = 'sway';
    b.fine = true; // dünne Halme brauchen ein feines Raster
    bm(b, -0.2, 0, -0.2, 0.2, 2.4, 0.2, 0x4a9a3c);
    bm(b, 0.2, 0.8, -0.2, 1.0, 1.1, 0.4, 0x4a9a3c);
    bm(b, -0.45, 2.4, -0.45, 0.45, 3.1, 0.45, 0xffe14a);
    bm(b, -1.25, 2.5, -0.45, -0.45, 3.0, 0.45, color);
    bm(b, 0.45, 2.5, -0.45, 1.25, 3.0, 0.45, color);
    bm(b, -0.45, 2.5, -1.25, 0.45, 3.0, -0.45, color);
    bm(b, -0.45, 2.5, 0.45, 0.45, 3.0, 1.25, color);
    return b.geometry(U);
  },
  flowerPink(rnd) { return MAKERS.flower(rnd, 0xff7eb6); },
  flowerYellow(rnd) { return MAKERS.flower(rnd, 0xffd23a); },
  flowerBlue(rnd) { return MAKERS.flower(rnd, 0x6aa8ff); },
  flowerWhite(rnd) { return MAKERS.flower(rnd, 0xffffff); },
  flowerPurple(rnd) { return MAKERS.flower(rnd, 0xb07aff); },
  mushroomRed() {
    const b = new VoxBuilder();
    bm(b, -0.6, 0, -0.6, 0.6, 2.2, 0.6, 0xfff4e6);
    bm(b, -2, 2.0, -2, 2, 3.2, 2, 0xe83a3a);
    bm(b, -1.4, 3.2, -1.4, 1.4, 3.8, 1.4, 0xe83a3a);
    for (const [x, y, z, w] of [[-1.2, 3.75, 0.3, 0.6], [0.8, 3.75, -0.6, 0.6], [2.0, 2.4, 0.2, 0.15], [-0.4, 2.4, 2.0, 0.15], [-2.0, 2.6, -0.6, 0.15], [0.5, 2.5, -2.0, 0.15]]) {
      const isTop = y > 3.5;
      if (isTop) bm(b, x - w, y, z - w, x + w, y + 0.12, z + w, 0xffffff);
      else if (Math.abs(x) >= 2) bm(b, x, y, z - 0.4, x + Math.sign(x) * w, y + 0.6, z + 0.4, 0xffffff);
      else bm(b, x - 0.4, y, z, x + 0.4, y + 0.6, z + Math.sign(z) * w, 0xffffff);
    }
    return b.geometry(U);
  },
  mushroomBrown() {
    const b = new VoxBuilder();
    for (const [x, z, s] of [[0, 0, 1], [1.6, 0.8, 0.7], [-1.2, 1.2, 0.6]]) {
      bm(b, x - 0.4 * s, 0, z - 0.4 * s, x + 0.4 * s, 1.8 * s, z + 0.4 * s, 0xf2e6d0);
      bm(b, x - 1.3 * s, 1.6 * s, z - 1.3 * s, x + 1.3 * s, 2.5 * s, z + 1.3 * s, 0xb0703a);
      bm(b, x - 0.8 * s, 2.5 * s, z - 0.8 * s, x + 0.8 * s, 2.9 * s, z + 0.8 * s, 0xc4844a);
    }
    return b.geometry(U);
  },
  glowshroom() {
    const b = new VoxBuilder();
    for (const [x, z, s, c] of [[0, 0, 1, 0x7ae8ff], [1.4, 1, 0.7, 0xc88aff], [-1.2, 0.8, 0.6, 0x7ae8ff]]) {
      bm(b, x - 0.35 * s, 0, z - 0.35 * s, x + 0.35 * s, 2.2 * s, z + 0.35 * s, 0xe6f0ff);
      bm(b, x - 1.2 * s, 2.0 * s, z - 1.2 * s, x + 1.2 * s, 2.8 * s, z + 1.2 * s, c);
      bm(b, x - 0.6 * s, 2.8 * s, z - 0.6 * s, x + 0.6 * s, 3.2 * s, z + 0.6 * s, darken(c, 1.2));
    }
    return b.geometry(U);
  },
  rock(rnd) {
    const b = new VoxBuilder();
    const g = 0x9a9aa4;
    bm(b, -3, -1, -2.5, 3, 2.5, 2.5, g);
    bm(b, -2, 2.5, -1.8, 2.2, 3.8, 1.6, darken(g, 1.08));
    bm(b, 1.5, -1, 1.5, 4, 1.5, 3.5, darken(g, 0.9));
    return b.geometry(U);
  },
  mossrock(rnd) {
    const b = new VoxBuilder();
    const g = 0x8e9098;
    bm(b, -3, -1, -2.5, 3, 2.5, 2.5, g);
    bm(b, -2.4, 2.5, -2, 2.4, 3.2, 2, 0x5aa040);
    bm(b, -3.1, 1.6, -1, -2.9, 2.5, 1.6, 0x5aa040);
    return b.geometry(U);
  },
  boulder(rnd) {
    const b = new VoxBuilder();
    const g = 0xa4a4ae;
    bm(b, -5, -1, -4, 5, 5, 4, g);
    bm(b, -3.6, 5, -3, 4, 7.4, 3, darken(g, 1.06));
    bm(b, -2, 7.4, -1.6, 2.4, 8.4, 1.6, darken(g, 1.1));
    return b.geometry(U);
  },
  log() {
    const b = new VoxBuilder();
    bm(b, -6, 0, -1.5, 6, 3, 1.5, 0x7a5236);
    bm(b, -6.2, 0.4, -1.1, -6, 2.6, 1.1, 0xd8b07a);
    bm(b, 6, 0.4, -1.1, 6.2, 2.6, 1.1, 0xd8b07a);
    bm(b, -2, 3, -1, 1, 3.4, 1, 0x5aa040);
    bm(b, 2, 3, -0.5, 2.8, 4.2, 0.3, 0xe83a3a);
    return b.geometry(U);
  },
  stump() {
    const b = new VoxBuilder();
    bm(b, -1.8, -1, -1.8, 1.8, 2.4, 1.8, 0x7a5236);
    bm(b, -1.4, 2.4, -1.4, 1.4, 2.6, 1.4, 0xd8b07a);
    bm(b, -2.4, -1, -0.6, 2.4, 0.8, 0.6, 0x6a4628);
    return b.geometry(U);
  },
  reed() {
    const b = new VoxBuilder();
    b.tag = 'sway';
    b.fine = true; // dünne Halme brauchen ein feines Raster
    for (const [x, z, h] of [[0, 0, 8], [1.2, 0.6, 6.5], [-1, 0.8, 7], [0.4, -1.1, 5.5]]) {
      bm(b, x - 0.25, -1, z - 0.25, x + 0.25, h, z + 0.25, 0x6a9a3a);
      if (h > 6) bm(b, x - 0.45, h - 2.2, z - 0.45, x + 0.45, h - 0.4, z + 0.45, 0x7a4a2a);
    }
    return b.geometry(U);
  },
  lily(rnd) {
    const b = new VoxBuilder();
    bm(b, -2, 0, -2, 2, 0.3, 0.3, 0x4caa4a);
    bm(b, -2, 0, 0.3, 0.2, 0.3, 2, 0x4caa4a);
    bm(b, 0.2, 0, 1.0, 2, 0.3, 2, 0x4caa4a);
    if (rnd() < 0.5) {
      bm(b, -0.5, 0.3, -0.5, 0.5, 1, 0.5, 0xffb0d0);
      bm(b, -0.25, 1, -0.25, 0.25, 1.2, 0.25, 0xffe14a);
    }
    return b.geometry(U);
  },
  deadtree() {
    const b = new VoxBuilder();
    const c = 0x6a5a4a;
    bm(b, -1.2, -1, -1.2, 1.2, 11, 1.2, c);
    bm(b, 1.2, 6, -0.5, 4, 7, 0.5, c);
    bm(b, 3, 7, -0.5, 4, 9.5, 0.5, c);
    bm(b, -4, 8, -0.5, -1.2, 9, 0.5, c);
    bm(b, -4, 9, -0.5, -3, 11, 0.5, c);
    bm(b, -0.5, 9, 1.2, 0.5, 10, 3.5, c);
    bm(b, -2, -1, -0.6, 2, 0.6, 0.6, darken(c, 0.9));
    bm(b, -1.25, 3, 0.4, 1.25, 4, 1.25, 0x6a9a4a);
    return b.geometry(U);
  },
  cactus(rnd) {
    const b = new VoxBuilder();
    const g = 0x4aa060;
    bm(b, -1.4, -1, -1.4, 1.4, 11, 1.4, g);
    bm(b, -1, 11, -1, 1, 11.8, 1, g);
    bm(b, 1.4, 4, -0.9, 4, 5.6, 0.9, g);
    bm(b, 2.4, 5.6, -0.9, 4, 9, 0.9, g);
    bm(b, -4, 6, -0.9, -1.4, 7.4, 0.9, g);
    bm(b, -4, 7.4, -0.9, -2.4, 10, 0.9, g);
    for (const y of [2, 6, 9]) bm(b, -1.5, y, -0.15, 1.5, y + 0.3, 0.15, darken(g, 1.25));
    bm(b, -0.8, 11.8, -0.8, 0.8, 12.6, 0.8, 0xff6ab0);
    bm(b, -0.3, 12.6, -0.3, 0.3, 12.9, 0.3, 0xffe14a);
    return b.geometry(U);
  },
  smallcactus() {
    const b = new VoxBuilder();
    bm(b, -1.4, -0.5, -1.4, 1.4, 2.6, 1.4, 0x5ab068);
    bm(b, -1, 2.6, -1, 1, 3.2, 1, 0x5ab068);
    bm(b, -0.5, 3.2, -0.5, 0.5, 3.8, 0.5, 0xffd23a);
    return b.geometry(U);
  },
  mesa() {
    const b = new VoxBuilder();
    const layers = [0xd88a52, 0xe8a066, 0xc8743e, 0xe4a46a];
    let y = -1;
    let w = 12;
    for (let i = 0; i < 4; i++) {
      const h = 3 + (i % 2);
      bm(b, -w / 2, y, -w / 2 + 1, w / 2, y + h, w / 2 - 1, layers[i]);
      y += h; w -= 1.5;
    }
    return b.geometry(U);
  },
  drybush() {
    const b = new VoxBuilder();
    const c = 0xb89a5a;
    for (const [dx, dz] of [[1, 0.5], [-1, 0.3], [0.2, 1], [-0.4, -1], [0.8, -0.8]]) bm(b, dx * 0.4, 0, dz * 0.4, dx * 2.4, 2.2 + dx * 0.3, dz * 2.4 + 0.4, c);
    bm(b, -0.4, 0, -0.4, 0.4, 2.8, 0.4, darken(c, 0.8));
    return b.geometry(U);
  },
  bones() {
    const b = new VoxBuilder();
    bm(b, -3, 0, -0.4, 3, 0.8, 0.4, 0xf4ecd8);
    for (const s of [-1, 1]) bm(b, s * 3, 0, -1, s * 3.8, 1, 1, 0xf4ecd8);
    return b.geometry(U);
  },
  icerock() {
    const b = new VoxBuilder();
    bm(b, -2.5, -1, -2, 2.5, 3, 2, 0xa8d8f8);
    bm(b, -1, 3, -1, 1.5, 7, 1, 0xc8ecff);
    bm(b, 1.6, -1, 0.4, 3.6, 4.5, 2.2, 0x9ad0f4);
    bm(b, -3.6, -1, -1.6, -2.0, 5.2, 0, 0xbce4ff);
    return b.geometry(U);
  },
  snowbush(rnd) {
    const b = new VoxBuilder();
    leafBlob(b, 0, 0, 0, 6, 3, 6, 0x3e7a5a, rnd);
    bm(b, -2.6, 3.5, -2.6, 2.6, 4.4, 2.6, 0xf6faff);
    return b.geometry(U);
  },
  snowman() {
    const b = new VoxBuilder();
    bm(b, -2.5, -0.5, -2.5, 2.5, 4, 2.5, 0xf8fbff);
    bm(b, -1.8, 4, -1.8, 1.8, 7, 1.8, 0xf8fbff);
    bm(b, -0.3, 5.3, 1.8, 0.3, 5.9, 3, 0xff8a2a);
    for (const s of [-1, 1]) bm(b, s * 0.7 - 0.3, 6, 1.75, s * 0.7 + 0.3, 6.6, 1.9, 0x222222);
    bm(b, -2, 3.8, -2, 2, 4.6, 2, 0xe83a5a);
    return b.geometry(U);
  },
  bramble(rnd) {
    const b = new VoxBuilder();
    b.coarse = true; // viele Hecken-Stücke: gröberes Raster spart Leistung
    const g = 0x3a5a3e, thorn = 0xf2d6e8;
    leafBlob(b, 0, -0.5, 0, 7, 6, 6, g, rnd);
    leafBlob(b, 1, 5, 0, 5, 3, 4, darken(g, 0.9), rnd);
    for (let i = 0; i < 10; i++) {
      const a = rnd() * Math.PI * 2, y = rnd() * 7;
      const x = Math.cos(a) * 3.6, z = Math.sin(a) * 3.2;
      bm(b, x - 0.25, y, z - 0.25, x + 0.25 + Math.cos(a) * 0.8, y + 0.5, z + 0.25 + Math.sin(a) * 0.8, thorn);
    }
    for (let i = 0; i < 4; i++) {
      const x = (rnd() - 0.5) * 6, z = (rnd() - 0.5) * 5;
      bm(b, x - 0.5, 6.4, z - 0.5, x + 0.5, 7.2, z + 0.5, 0xc06aff);
    }
    return b.geometry(U);
  },
  standingstone() {
    const b = new VoxBuilder();
    bm(b, -1.5, -1, -1, 1.5, 7, 1, 0x9a9aa8);
    bm(b, -1.1, 7, -0.8, 1.1, 8, 0.8, 0xaaaab8);
    bm(b, -1.6, 4, -1.05, 1.6, 4.6, 1.05, 0x6ab0ff);
    return b.geometry(U);
  },

  // --- Kirschblütengarten ---
  cherry(rnd) {
    const b = new VoxBuilder();
    const trunk = 0x5a3e38, pink = 0xffb3d1;
    bm(b, -1.4, -1, -1.3, 1.4, 6, 1.3, trunk);
    bm(b, -2, -1, -0.7, 2, 0.9, 0.7, darken(trunk, 0.9));
    bm(b, -0.4, 5.5, -1, 2, 10.5, 1, trunk);
    bm(b, 1.6, 8, -0.7, 5.5, 9.4, 0.7, trunk);
    bm(b, -4.4, 7, -0.7, -0.4, 8.3, 0.7, trunk);
    bm(b, -0.6, 8.6, 0.6, 0.6, 9.8, 4.4, trunk);
    leafBlob(b, 5, 9, 0, 9, 5, 9, pink, rnd);
    leafBlob(b, -5, 8, -1, 9, 4.5, 8, darken(pink, 0.94), rnd);
    leafBlob(b, 0, 11, 1, 11, 5, 11, 0xffc4dc, rnd);
    leafBlob(b, 0, 9.4, 5, 8, 4, 6, pink, rnd);
    leafBlob(b, 1, 15.5, 0, 6, 2.4, 6, 0xffdcea, rnd);
    return b.geometry(U);
  },
  bamboo(rnd) {
    const b = new VoxBuilder();
    b.fine = !GFX.lite && GFX.level > 3;
    const stalks = [[0, 0, 30], [2.8, 1.2, 26], [-2.4, 1.8, 28], [1.2, -2.8, 24], [-2, -2.2, 31]];
    for (const [x, z, h] of stalks) {
      const c = [0x8fbf4a, 0x7fb044, 0xa2c65a][Math.floor(rnd() * 3)], lean = (rnd() - 0.5) * 2.4;
      for (let y = -1, k = 0; y < h; y += 4, k++) {
        const o = lean * (y / h) * (y / h);
        bm(b, x + o - 0.42, y, z - 0.42, x + o + 0.42, Math.min(h, y + 4), z + 0.42, darken(c, k % 2 ? 0.94 : 1.04));
        if (y > 0) bm(b, x + o - 0.56, y - 0.22, z - 0.56, x + o + 0.56, y + 0.22, z + 0.56, 0xd8e0a0);
      }
      b.tag = 'leaf';
      for (let k = 0; k < 4; k++) {
        const y = h * (0.52 + k * 0.14), a = rnd() * 6.28, r = 1.6, g = darken(0x6cae3e, 0.9 + rnd() * 0.3);
        const cx = x + lean * (y / h) * (y / h) + Math.cos(a) * r, cz = z + Math.sin(a) * r;
        bm(b, cx - 1.9, y, cz - 1.5, cx + 1.9, y + 1.5, cz + 1.5, g);
        bm(b, cx - 1.1, y - 0.9, cz - 0.9, cx + 1.1, y + 2.1, cz + 0.9, darken(g, 1.12));
      }
      b.tag = null;
    }
    return b.geometry(U);
  },
  petals(rnd) {
    const b = new VoxBuilder('voxel');
    for (let i = 0; i < 22; i++) {
      const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 5.5, x = Math.cos(a) * r, z = Math.sin(a) * r;
      bm(b, x - 0.28, 0.1, z - 0.2, x + 0.28, 0.2 + rnd() * 0.1, z + 0.2, [0xffc4dc, 0xffb0d0, 0xffe2ee][i % 3]);
    }
    return b.geometry(U);
  },
  azalea(rnd) {
    const b = new VoxBuilder();
    leafBlob(b, 0, 0, 0, 6, 3.2, 6, 0x4a8a44, rnd);
    b.tag = 'ball';
    for (let i = 0; i < 16; i++) {
      const a = rnd() * 6.28, y = 1 + rnd() * 3.2, r = y > 3.4 ? 1.9 : 3.1;
      bm(b, Math.cos(a) * r - 0.6, y, Math.sin(a) * r - 0.6, Math.cos(a) * r + 0.6, y + 1, Math.sin(a) * r + 0.6, i % 3 ? 0xff6aa8 : 0xffa6cc);
    }
    return b.geometry(U);
  },
  pathstone(rnd) {
    const b = new VoxBuilder('voxel');
    const c = 0xa29e94;
    bm(b, -2, -0.8, -1.3, 2, 0.3, 1.3, c);
    bm(b, -1.4, -0.8, -1.8, 1.4, 0.28, 1.8, darken(c, 0.96));
    bm(b, -1.5, 0.28, -0.6, 0.2, 0.36, 1, rnd() < 0.5 ? 0x7c9a58 : darken(c, 1.06));
    return b.geometry(U);
  },
  lantern(rnd, fallen = false) {
    const b = new VoxBuilder('voxel');
    const c = 0x8e8b82, d = darken(c, 0.86), m = 0x6e9a44;
    bm(b, -1.5, -1, -1.5, 1.5, 0.8, 1.5, d);
    bm(b, -0.7, 0.8, -0.7, 0.7, 3.6, 0.7, c);
    if (!fallen) {
      bm(b, -1.4, 3.6, -1.4, 1.4, 4.2, 1.4, d);
      for (const x of [-1, 1]) for (const z of [-1, 1]) bm(b, x * 0.55, 4.2, z * 0.55, x * 1.05, 5.7, z * 1.05, c);
      bm(b, -0.55, 4.2, -0.55, 0.55, 5.7, 0.55, 0x3a362e);
      bm(b, -2, 5.7, -2, 2, 6.3, 2, d);
      bm(b, -1.3, 6.3, -1.3, 1.3, 6.9, 1.3, c);
      bm(b, -0.4, 6.9, -0.4, 0.4, 7.6, 0.4, d);
      bm(b, -1.7, 6.28, -0.6, 0.3, 6.5, 1.7, m);
    } else {
      bm(b, 1.8, -0.4, 0.4, 5, 0.9, 3.6, d);
      bm(b, 2.4, 0.9, 0.8, 4.4, 2, 3, c);
      bm(b, 2.2, 2, 0.9, 3.8, 2.2, 2.6, m);
    }
    bm(b, -1.4, 0.78, -1.2, 0.4, 1, 1.4, m);
    return b.geometry(U);
  },
  fallenlantern(rnd) { return MAKERS.lantern(rnd, true); },

  // --- Lianendschungel ---
  jungletree(rnd) {
    const b = new VoxBuilder();
    b.coarse = true;
    const trunk = 0x6a4e38, g = 0x2f8a3a;
    bm(b, -2.6, -1, -2.6, 2.6, 34, 2.6, trunk);
    // Brettwurzeln
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let k = 0; k < 4; k++) {
        const o = 2 + k * 1.4, h = 9 - k * 2.3;
        bm(b, dx * o - (dz ? 0.8 : 0), -1, dz * o - (dx ? 0.8 : 0), dx * (o + 1.5) + (dz ? 0.8 : 0), h, dz * (o + 1.5) + (dx ? 0.8 : 0), darken(trunk, 0.94));
      }
    }
    bm(b, 2, 26, -1.2, 12, 28.6, 1.2, trunk); bm(b, -12, 24, -1.2, -2, 26.6, 1.2, trunk);
    bm(b, -1.2, 27, 2, 1.2, 29.6, 12, trunk); bm(b, -1.2, 25, -12, 1.2, 27.6, -2, trunk);
    leafBlob(b, 12, 26, 1, 15, 6, 15, g, rnd); leafBlob(b, -12, 24, -2, 15, 6, 14, darken(g, 1.1), rnd);
    leafBlob(b, 1, 28, 12, 15, 6, 14, darken(g, 0.92), rnd); leafBlob(b, -1, 25, -12, 14, 6, 14, g, rnd);
    leafBlob(b, 0, 32, 0, 24, 8, 24, darken(g, 1.08), rnd); leafBlob(b, 1, 40, 0, 13, 4, 13, darken(g, 1.25), rnd);
    // Lianen
    b.tag = 'sway';
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * 6.28 + rnd() * 0.4, r = 7 + rnd() * 8, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y0 = 6 + rnd() * 9, w = GFX.smooth ? 0.55 : 0.32, c = [0x5a8a34, 0x4a7a30, 0x7a6a3a][i % 3];
      bm(b, x - w, y0, z - w, x + w, 27, z + w, c);
      bm(b, x - 0.9, y0 + 2, z - 0.4, x + 0.9, y0 + 3.2, z + 0.7, darken(c, 1.25));
      bm(b, x - 0.5, y0 + 7, z - 0.9, x + 0.9, y0 + 8.2, z + 0.4, darken(c, 1.25));
    }
    b.tag = null;
    bm(b, 2.4, 4, -1.8, 3.1, 14, 0.4, 0x5a8a3a); bm(b, -3.1, 9, 0, -2.4, 20, 1.9, 0x5a8a3a);
    return b.geometry(U);
  },
  palm(rnd) {
    const b = new VoxBuilder();
    const trunk = 0x9a7a54, g = 0x4aa83e;
    let x = 0;
    for (let y = -1, k = 0; y < 21; y += 2, k++) {
      x = Math.pow(Math.max(0, y) / 21, 1.6) * 4;
      bm(b, x - 0.95, y, -0.95, x + 0.95, y + 2.05, 0.95, darken(trunk, k % 2 ? 0.92 : 1.05));
    }
    b.tag = 'leaf';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.28 + rnd() * 0.3, c = darken(g, 0.9 + rnd() * 0.3), dx = Math.cos(a), dz = Math.sin(a);
      for (let k = 0; k < 4; k++) {
        const r = 1.4 + k * 2, y = 21 + [0.6, 1.1, 0.3, -1.6][k], w = [0.9, 1.3, 1.2, 0.8][k];
        bm(b, x + dx * r - w, y, dz * r - w, x + dx * r + w, y + 0.8, dz * r + w, darken(c, 1 - k * 0.05));
      }
    }
    b.tag = 'ball';
    for (const [dx, dz] of [[1, 0.3], [-0.8, 0.8], [-0.2, -1]]) bm(b, x + dx * 1.4 - 0.7, 19.2, dz * 1.4 - 0.7, x + dx * 1.4 + 0.7, 20.6, dz * 1.4 + 0.7, 0x7a5232);
    return b.geometry(U);
  },
  banana(rnd) {
    const b = new VoxBuilder();
    bm(b, -0.8, -1, -0.8, 0.8, 7, 0.8, 0x8a9a4a);
    b.tag = 'leaf';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.28 + rnd() * 0.4, c = darken(0x5cbc44, 0.85 + rnd() * 0.35), dx = Math.cos(a), dz = Math.sin(a);
      for (let k = 0; k < 4; k++) {
        const r = 0.9 + k * 1.5, y = 7 + [0.4, 2, 2.4, 1.2][k], w = [0.6, 1.1, 1.2, 0.8][k];
        bm(b, dx * r - w, y, dz * r - w, dx * r + w, y + 0.7, dz * r + w, darken(c, 1 - k * 0.04));
      }
    }
    b.tag = null;
    bm(b, 0.7, 5, -0.6, 1.7, 7, 0.6, 0xf0d040);
    return b.geometry(U);
  },
  bigleaf(rnd) {
    const b = new VoxBuilder();
    b.tag = 'leaf';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.28 + rnd() * 0.5, dx = Math.cos(a), dz = Math.sin(a), h = 1.6 + rnd() * 1.8, c = darken(0x2f9a48, 0.85 + rnd() * 0.4);
      bm(b, dx * 0.9 - 0.35, 0, dz * 0.9 - 0.35, dx * 0.9 + 0.35, h, dz * 0.9 + 0.35, 0x4a7a34);
      bm(b, dx * 2.2 - 1.3, h, dz * 2.2 - 1.3, dx * 2.2 + 1.3, h + 0.6, dz * 2.2 + 1.3, c);
      bm(b, dx * 3.4 - 0.7, h - 0.5, dz * 3.4 - 0.7, dx * 3.4 + 0.7, h + 0.1, dz * 3.4 + 0.7, darken(c, 1.1));
    }
    return b.geometry(U);
  },
  orchid(rnd) {
    const c = [0xff4a7a, 0xffa030, 0xd05aff][Math.floor(rnd() * 3)];
    const b = new VoxBuilder();
    b.fine = true;
    b.tag = 'sway';
    for (const [x, z, h] of [[0, 0, 4], [1.3, 0.6, 2.8], [-1.1, 0.9, 3.2]]) {
      bm(b, x - 0.25, 0, z - 0.25, x + 0.25, h, z + 0.25, 0x3f8a3a);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) bm(b, x + dx * 0.7 - 0.5, h, z + dz * 0.7 - 0.5, x + dx * 0.7 + 0.5, h + 0.5, z + dz * 0.7 + 0.5, c);
      bm(b, x - 0.35, h + 0.1, z - 0.35, x + 0.35, h + 0.8, z + 0.35, 0xffe86a);
    }
    bm(b, -1.8, 0, -0.5, 1.8, 0.5, 0.5, 0x4a9a44); bm(b, -0.5, 0, -1.8, 0.5, 0.5, 1.8, 0x4a9a44);
    return b.geometry(U);
  },
  ruinblock(rnd) {
    const b = new VoxBuilder('voxel');
    const c = 0x8a8672;
    bm(b, -2.4, -1, -1.6, 1.2, 2.2, 1.6, c);
    bm(b, 1.5, -1, -1, 3.6, 1.1, 1.4, darken(c, 0.88));
    bm(b, -2.1, 2.2, -1.4, 0.3, 2.45, 1.2, 0x5f8a3a);
    bm(b, -1.6, 0.7, 1.6, 0.5, 1.4, 1.75, darken(c, 0.7));
    bm(b, 1.7, 1.1, -0.7, 3, 1.3, 1, 0x6e9a44);
    return b.geometry(U);
  },
  ruinpillar(rnd) {
    const b = new VoxBuilder('voxel');
    const c = 0x8a8672;
    bm(b, -1.7, -1, -1.7, 1.7, 0.7, 1.7, darken(c, 0.88));
    for (let y = 0.7, k = 0; y < 7.5; y += 1.7, k++) bm(b, -1.1, y, -1.1, 1.1, y + 1.65, 1.1, darken(c, 0.9 + rnd() * 0.2));
    bm(b, -1.5, 7.5, -1.5, 1.5, 8.3, 1.5, c);
    bm(b, -1.3, 8.3, -1.4, 0.9, 8.6, 1, 0x5f8a3a);
    bm(b, 1.05, 2, -0.3, 1.3, 7.6, 0.3, 0x5a8a34); bm(b, -0.7, 4, 1.05, -0.2, 7.6, 1.3, 0x5a8a34);
    return b.geometry(U);
  },

  // --- Muschelstrand ---
  // Kleinteile werden größer gebaut und verkleinert, damit die weiche Grafik die Formen nicht verschmilzt
  beachgrass(rnd) {
    const b = new VoxBuilder();
    b.tag = 'sway';
    b.fine = true;
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, lean = 1.4 + rnd() * 1.6, h = 5.5 + rnd() * 3.5, dx = Math.cos(a), dz = Math.sin(a), c = darken(0xb4bc62, 0.85 + rnd() * 0.3);
      for (let k = 0; k < 7; k++) {
        const t = k / 7, d = 0.5 + lean * t * t * 1.5, w = 0.42 - t * 0.16;
        bm(b, dx * d - w, h * t - 0.3, dz * d - w, dx * d + w, h * (t + 0.2), dz * d + w, darken(c, 0.85 + t * 0.35));
      }
    }
    return b.geometry(U * 0.48);
  },
  shell(rnd) {
    const b = new VoxBuilder();
    b.fine = true;
    const c = [0xffd9c4, 0xf6b9a8, 0xfff1df][Math.floor(rnd() * 3)];
    // Fächer aus Rippen
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.42;
      for (const [d, w, h] of [[0.4, 0.45, 0.9], [1.5, 0.6, 1.2], [2.5, 0.7, 0.8]]) bm(b, Math.sin(a) * d * 1.25 - w, 0, Math.cos(a) * d - 1.4 - w, Math.sin(a) * d * 1.25 + w, h, Math.cos(a) * d - 1.4 + w, i % 2 ? darken(c, 0.78) : c);
    }
    bm(b, -1.1, 0, -2, 1.1, 0.7, -1.2, darken(c, 0.72));
    return b.geometry(U * 0.42);
  },
  conch() {
    const b = new VoxBuilder();
    b.fine = true;
    const c = 0xf2c8a0;
    [[1.7, 0], [1.4, 1.7], [1.05, 3.1], [0.7, 4.2], [0.4, 5]].forEach(([w, z], i) => bm(b, -w, 0, z - 1.3, w, w * 1.7, z + 0.1, i % 2 ? darken(c, 0.74) : c));
    bm(b, 0.3, 0.1, -2.1, 1.9, 1.7, 0.2, 0xff9e8e);
    return b.geometry(U * 0.44);
  },
  starfish(rnd) {
    const b = new VoxBuilder();
    b.fine = true;
    const c = [0xff7a3a, 0xf0503c, 0xffa84a][Math.floor(rnd() * 3)];
    bm(b, -0.9, 0, -0.9, 0.9, 1.1, 0.9, c);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.283, dx = Math.cos(a), dz = Math.sin(a);
      for (const [d, w, h] of [[1.4, 0.62, 0.95], [2.5, 0.5, 0.8], [3.5, 0.36, 0.65], [4.2, 0.24, 0.55]]) bm(b, dx * d - w, 0, dz * d - w, dx * d + w, h, dz * d + w, d > 3 ? darken(c, 1.15) : c);
    }
    return b.geometry(U * 0.42);
  },
  driftwood() {
    const b = new VoxBuilder();
    const c = 0xb4a48e;
    for (let i = 0; i < 8; i++) bm(b, -4 + i, 0.05 + Math.sin(i * 0.9) * 0.15, -0.5 + Math.sin(i * 0.7) * 0.5, -2.9 + i, 1.1 - i * 0.05, 0.5 + Math.sin(i * 0.7) * 0.5, darken(c, 0.92 + (i % 3) * 0.06));
    bm(b, 1, 0.8, 0, 1.6, 2.4, 0.5, c); bm(b, 1.5, 2.1, 0.2, 2.6, 2.6, 0.7, darken(c, 1.06));
    bm(b, -2.4, 0.7, -0.6, -1.9, 1.7, -0.1, darken(c, 0.9));
    return b.geometry(U);
  },
  coral(rnd) {
    const b = new VoxBuilder();
    b.fine = true;
    const c = [0xff7a8a, 0xffa04a, 0xc87ae0][Math.floor(rnd() * 3)];
    bm(b, -1.8, -1.2, -1.8, 1.8, 0.8, 1.8, darken(c, 0.75));
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + rnd() * 0.3, dx = Math.cos(a), dz = Math.sin(a), h = 2.6 + rnd() * 2.6;
      bm(b, dx * 1.7 - 0.5, 0, dz * 1.7 - 0.5, dx * 1.7 + 0.5, h * 0.6, dz * 1.7 + 0.5, c);
      bm(b, dx * 2.7 - 0.45, h * 0.5, dz * 2.7 - 0.45, dx * 2.7 + 0.45, h, dz * 2.7 + 0.45, darken(c, 1.08));
      bm(b, dx * 3.4 - 0.35, h * 0.9, dz * 3.4 - 0.35, dx * 3.4 + 0.35, h + 1, dz * 3.4 + 0.35, darken(c, 1.25));
    }
    bm(b, -0.5, 0, -0.5, 0.5, 5.4, 0.5, darken(c, 1.05)); bm(b, 0.3, 3.4, -0.4, 1.5, 4.1, 0.4, darken(c, 1.15));
    return b.geometry(U * 0.55);
  },
  seaweed(rnd) {
    const b = new VoxBuilder();
    b.tag = 'sway';
    b.fine = true;
    for (let i = 0; i < 6; i++) {
      const x = Math.cos(i * 1.9) * (1 + i * 0.3), z = Math.sin(i * 1.9) * (1 + i * 0.3), n = 3 + Math.floor(rnd() * 3), c = darken(0x5a8a34, 0.8 + rnd() * 0.4);
      for (let k = 0; k < n; k++) { const s = Math.sin(k * 1.4 + i) * 0.5; bm(b, x + s - 0.45, k * 1.3 - 0.4, z - 0.3, x + s + 0.45, k * 1.3 + 1.1, z + 0.3, c); }
    }
    return b.geometry(U * 0.48);
  },
  sandcastle() {
    const b = new VoxBuilder('voxel');
    const c = 0xe6c88c;
    bm(b, -3, -0.5, -3, 3, 1, 3, darken(c, 0.94));
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      bm(b, x * 2.2 - 0.9, 0, z * 2.2 - 0.9, x * 2.2 + 0.9, 3, z * 2.2 + 0.9, c);
      for (const q of [-1, 1]) for (const p of [-1, 1]) bm(b, x * 2.2 + q * 0.6 - 0.3, 3, z * 2.2 + p * 0.6 - 0.3, x * 2.2 + q * 0.6 + 0.3, 3.5, z * 2.2 + p * 0.6 + 0.3, darken(c, 1.05));
    }
    bm(b, -1.2, 1, -1.2, 1.2, 4.4, 1.2, darken(c, 1.04));
    bm(b, -0.8, 4.4, -0.8, 0.8, 5.2, 0.8, c);
    bm(b, -0.6, 0, 3, 0.6, 1.3, 3.12, darken(c, 0.55));
    bm(b, -0.1, 5.2, -0.1, 0.1, 7.4, 0.1, 0x8a6a4a); bm(b, 0.1, 6.4, -0.05, 1.5, 7.3, 0.05, 0xa82a44);
    for (const x of [-0.7, 0.7]) bm(b, x - 0.25, 1.4, 2.95, x + 0.25, 1.8, 3.2, 0xfff1df);
    return b.geometry(U);
  },
  // Steinkreis am Strand: Basaltsäulen mit Seepocken, Muscheln und einem Seestern
  shellstone(rnd) {
    const b = new VoxBuilder();
    const c = 0x6f7480;
    bm(b, -1.6, -1, -1.2, 0.2, 6.2, 1.2, c);
    bm(b, 0.1, -1, -1.1, 1.6, 7.6, 1.1, darken(c, 1.1));
    bm(b, -1.9, -1, -0.6, 1.9, 1.4, 1.5, darken(c, 0.9));
    b.tag = 'ball';
    for (let i = 0; i < 12; i++) { const x = -1.4 + rnd() * 2.8, y = 0.4 + rnd() * 3.4, s = i % 2 ? 1.2 : -1.2, r = 0.2 + rnd() * 0.16; bm(b, x - r, y - r, s - r, x + r, y + r, s + r, 0xf0ead8); }
    for (const z of [-1.2, 1.2]) {
      for (let i = 0; i < 5; i++) for (const [d, r] of [[0.42, 0.3], [0.82, 0.21], [1.12, 0.14]]) { const a = (i / 5) * 6.283 + 0.3, x = 0.7 + Math.cos(a) * d, y = 5.3 + Math.sin(a) * d; bm(b, x - r, y - r, z - r, x + r, y + r, z + r, 0xff7a3a); }
      bm(b, 0.3, 4.9, z - 0.4, 1.1, 5.7, z + 0.4, 0xff8e4a);
    }
    b.tag = null;
    bm(b, -1.7, 6.1, -0.9, 0.1, 6.5, 0.9, 0x6a9a5a);
    return b.geometry(U);
  },

  // --- Glutherz-Tal ---
  emberbush(rnd) {
    const b = new VoxBuilder();
    leafBlob(b, 0, 0, 0, 6, 3.5, 6, 0x692c40, rnd);
    return b.geometry(U);
  },
  firefern() {
    const b = new VoxBuilder();
    b.fine = true;
    b.tag = 'sway';
    // Bogenförmige Wedel mit kupferroten Spitzen
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, dx = Math.cos(a), dz = Math.sin(a);
      for (let j = 0; j < 5; j++) {
        const y = j * (1.28 - 0.19 * j) * (1 + 0.36 * (i % 2));
        const w = 1.15 - j * 0.13;
        b.box(dx * j, y, dz * j, w, 1.05, w, [0x75314a, 0xab3730, 0xe45a2f, 0xff932d, 0xffcb61][j]);
      }
    }
    return b.geometry(U);
  },
  charcoal() {
    const b = new VoxBuilder();
    b.box(0, -2, 0, 2.5, 10, 2.6, 0x241e29);
    b.box(-0.2, 7.9, 0, 1.9, 5, 2.3, 0x352834);
    b.box(-0.6, 12.7, 0, 1, 3, 1.7, 0x251e28);
    b.box(-0.6, 15.6, 0, 1.05, 0.35, 1.75, 0xb9a296);
    for (const s of [-1, 1]) {
      b.box(s * 2, 7 + s * 2, 0, 3, 1.1, 1.4, 0x2d2330);
      b.box(s * 3, 7 + s * 2, 0, 1.2, 3.2, 1.3, 0x352834);
      b.box(s * 3, 10.1 + s * 2, 0, 1.25, 0.4, 1.4, 0xbfa99e);
      b.box(s * 1.1, 0, 0, 2.6, 1.1, 3.5, 0x211e29);
    }
    return b.geometry(U);
  },
  basalt(rnd) {
    const b = new VoxBuilder('voxel');
    for (const [x, z, h] of [[0, 0, 6], [1.8, 0.7, 3.5], [-1, 1.7, 2], [-1.4, -1.5, 3.2]]) {
      const height = h * (0.75 + rnd() * 0.6);
      b.box(x, -2.5, z, 2.2, height + 2.5, 2.2, 0x302a3b);
      b.box(x, height - 0.25, z, 2.23, 0.35, 2.23, 0x685965);
    }
    return b.geometry(U);
  },
  // --- Silberzinnen ---
  edelweiss(rnd) {
    const b = new VoxBuilder();
    b.fine = true;
    b.tag = 'sway';
    for (const [x, z, h] of [[0, 0, 3.4], [2.4, 1.4, 2.6], [-2, 1.8, 2.9], [0.6, -2.4, 2.4]]) {
      bm(b, x - 0.25, 0, z - 0.25, x + 0.25, h, z + 0.25, 0x9ab08a);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) bm(b, x + dx * 0.85 - 0.5, h, z + dz * 0.85 - 0.5, x + dx * 0.85 + 0.5, h + 0.4, z + dz * 0.85 + 0.5, 0xf6f8ee);
      bm(b, x - 0.45, h + 0.1, z - 0.45, x + 0.45, h + 0.75, z + 0.45, 0xffe27a);
    }
    bm(b, -1.6, 0, -0.5, 1.6, 0.5, 0.5, 0x8aa87a);
    return b.geometry(U * 0.8);
  },
  gentian(rnd) { return MAKERS.flower(rnd, 0x3a56e8); },
  alpenrose(rnd) {
    const b = new VoxBuilder();
    leafBlob(b, 0, 0, 0, 5.4, 2.4, 5.4, 0x3f7a42, rnd);
    b.tag = 'ball';
    for (let i = 0; i < 14; i++) {
      const a = rnd() * 6.28, y = 0.8 + rnd() * 2.4, r = y > 2.4 ? 1.7 : 2.8;
      bm(b, Math.cos(a) * r - 0.55, y, Math.sin(a) * r - 0.55, Math.cos(a) * r + 0.55, y + 0.9, Math.sin(a) * r + 0.55, i % 3 ? 0xe8386a : 0xff7a96);
    }
    return b.geometry(U);
  },
  // Steinmännchen: aufgeschichtete flache Steine als Wegzeichen
  cairn(rnd) {
    const b = new VoxBuilder();
    let y = -0.6;
    for (const [w, h] of [[2.6, 1.5], [2.1, 1.1], [1.7, 1.2], [1.25, 0.8], [0.85, 1.0], [0.5, 0.7]]) {
      const ox = (rnd() - 0.5) * 0.5, oz = (rnd() - 0.5) * 0.5, c = darken(0x9aa0aa, 0.82 + rnd() * 0.3);
      bm(b, ox - w, y, oz - w * 0.8, ox + w, y + h, oz + w * 0.8, c);
      bm(b, ox - w * 0.8, y + 0.05, oz - w, ox + w * 0.8, y + h - 0.05, oz + w, darken(c, 0.94));
      y += h;
    }
    return b.geometry(U);
  },
  // Gipfelzeichen: Fahne auf einem Steinhaufen
  summitflag(rnd) {
    const b = new VoxBuilder('voxel');
    for (const [w, y, h] of [[3.4, -0.8, 1.6], [2.6, 0.8, 1.2], [1.7, 2, 1.1]]) {
      const c = darken(0x9aa0aa, 0.85 + rnd() * 0.25);
      bm(b, -w, y, -w * 0.8, w, y + h, w * 0.8, c);
      bm(b, -w * 0.8, y + 0.05, -w, w * 0.8, y + h - 0.05, w, darken(c, 0.92));
    }
    bm(b, -0.35, 2, -0.35, 0.35, 19, 0.35, 0x7a5a3e);
    bm(b, -0.55, 18.8, -0.55, 0.55, 19.8, 0.55, 0xd8dee8);
    for (let i = 0; i < 6; i++) bm(b, 0.35 + i * 1.3, 14 + i * 0.32, Math.sin(i * 1.1) * 0.5 - 0.12, 1.65 + i * 1.3, 18.4 - i * 0.32, Math.sin(i * 1.1) * 0.5 + 0.12, i % 2 ? 0xc22c3c : 0xd8384a);
    return b.geometry(U);
  },
  // Felsnadel mit Silberadern und Schneehaube
  peakstone(rnd) {
    const b = new VoxBuilder('voxel');
    const c = 0x7d838f;
    bm(b, -1.9, -1.4, -1.4, 1.9, 2.2, 1.4, darken(c, 0.86));
    bm(b, -1.5, 2.2, -1.1, 1.3, 6.2, 1.1, c);
    bm(b, -1.1, 6.2, -0.8, 0.8, 9.6, 0.8, darken(c, 1.1));
    bm(b, -0.8, 9.6, -0.55, 0.3, 11.6, 0.55, darken(c, 1.18));
    for (let i = 0; i < 7; i++) { const y = 0.4 + i * 1.15, x = -1 + rnd() * 1.4, w = y < 2.2 ? 1.45 : y < 6.2 ? 1.15 : 0.85; bm(b, x, y, -w - 0.03, x + 0.5, y + 1.0, w + 0.03, 0xdfe8f6); }
    bm(b, -0.95, 11.5, -0.7, 0.45, 12.1, 0.7, 0xf6faff);
    bm(b, 0.7, 6.1, -1.15, 1.4, 6.6, 1.15, 0xf6faff); bm(b, -2, 2.1, -1.5, -1.4, 2.6, 1.5, 0xf6faff);
    return b.geometry(U);
  },
};

// Erzeugt eine Geometrie pro Deko-Typ (deterministisch)
export function makeDecorGeometry(type, seed = 1) {
  const rnd = mulberry32(seed);
  return MAKERS[type](rnd);
}

// Deko-Eigenschaften: Kollisionsradius (Welt), Schatten
// r: Hindernis mit diesem Radius, climb: man kann darauf springen, over: ab dieser Sprunghöhe kommt man darüber hinweg
export const DECOR_INFO = {
  oak: { r: 0.55, shadow: true }, oak2: { r: 0.45, shadow: true }, pine: { r: 0.45, shadow: true },
  snowpine: { r: 0.45, shadow: true }, birch: { r: 0.4, shadow: true }, bush: { r: 0.6, over: 0.65, shadow: true },
  berrybush: { r: 0.6, over: 0.65, shadow: true }, berries: { r: 0 }, fern: { r: 0 }, grass: { r: 0 }, tallgrass: { r: 0 },
  flowerPink: { r: 0 }, flowerYellow: { r: 0 }, flowerBlue: { r: 0 }, flowerWhite: { r: 0 }, flowerPurple: { r: 0 },
  mushroomRed: { r: 0 }, mushroomBrown: { r: 0 }, glowshroom: { r: 0 }, rock: { r: 0.75, climb: true, shadow: true },
  mossrock: { r: 0.75, climb: true, shadow: true }, boulder: { r: 1.25, climb: true, shadow: true }, log: { r: 0.6, climb: true, shadow: true, long: 1.4 },
  stump: { r: 0.45, climb: true, shadow: true }, reed: { r: 0 }, lily: { r: 0 }, deadtree: { r: 0.35, shadow: true },
  cactus: { r: 0.45, shadow: true }, smallcactus: { r: 0.35, over: 0.65 }, mesa: { r: 1.6, shadow: true }, drybush: { r: 0 },
  bones: { r: 0 }, icerock: { r: 0.7, climb: true, shadow: true }, snowbush: { r: 0.6, over: 0.65, shadow: true }, snowman: { r: 0.6, shadow: true },
  bramble: { r: 0 }, standingstone: { r: 0.4, shadow: true },
  cherry: { r: 0.45, shadow: true }, bamboo: { r: 0.65, shadow: true }, petals: { r: 0 }, azalea: { r: 0.55, over: 0.65, shadow: true },
  pathstone: { r: 0 }, lantern: { r: 0.4, shadow: true }, fallenlantern: { r: 0.4, over: 0.65, shadow: true },
  jungletree: { r: 1.1, shadow: true }, palm: { r: 0.32, shadow: true }, banana: { r: 0.28, shadow: true },
  bigleaf: { r: 0 }, orchid: { r: 0 }, ruinblock: { r: 0.8, climb: true, shadow: true },
  beachgrass: { r: 0 }, shell: { r: 0 }, conch: { r: 0 }, starfish: { r: 0 }, seaweed: { r: 0 }, coral: { r: 0.35, over: 0.55, shadow: true },
  driftwood: { r: 0.35, climb: true, shadow: true, long: 0.7 }, sandcastle: { r: 0.8, shadow: true }, shellstone: { r: 0.4, shadow: true },
  edelweiss: { r: 0 }, gentian: { r: 0 }, alpenrose: { r: 0.5, over: 0.65, shadow: true }, cairn: { r: 0.6, shadow: true },
  emberbush: { r: 0.6, over: 0.65, shadow: true }, firefern: { r: 0 },
  charcoal: { r: 0.33, shadow: true }, basalt: { r: 0.6, climb: true, shadow: true },
  summitflag: { r: 0.8, shadow: true }, peakstone: { r: 0.4, shadow: true },
};

// ---------------------------------------------------------------------------
// Einzelobjekte
// ---------------------------------------------------------------------------
export function makeCaveGeometry(rockCol = 0x8a8a96, mossCol = 0x5aa040, seed = 3) {
  const rnd = mulberry32(seed);
  const b = new VoxBuilder();
  // Echte Nische auch im Pixelmodus, damit die Tiere unter dem Dach liegen.
  bm(b, -9, -2, -8, 9, 7, 0, rockCol);
  bm(b, -4.5, -1, 0, 4.5, 6.5, 0.25, 0x221a24);
  for (const side of [-1, 1]) {
    bm(b, side * 4.45, -1, 0, side * 9, 7, 6, rockCol);
    bm(b, side * 3.7, 5, 0, side * 6.4, 6.5, 6.5, darken(rockCol, 0.85));
    for (let j = 0; j < 4; j++) {
      const x = 5.65 + rnd() * 2.35, y = j * 1.45;
      bm(b, side * (x - 1), y, 5.95, side * (x + 1), y + 1.3, 6.3, darken(rockCol, 0.8 + rnd() * 0.3));
    }
  }
  bm(b, -7, 6.4, -6.5, 7, 10, 6.6, darken(rockCol, 1.06));
  bm(b, -4.5, 10, -4.5, 4.5, 12.5, 1.5, darken(rockCol, 1.1));
  bm(b, -7, 9.8, -6, 0, 10.6, 5.8, mossCol);
  bm(b, -4, 12.4, -4, 3, 13, 1, mossCol);
  return b.geometry(U);
}

export function makeNestGeometry() {
  const b = new VoxBuilder();
  const straw = 0xe0b85a, twig = 0x9a6a3a;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = Math.cos(a) * 5, z = Math.sin(a) * 5;
    bm(b, x - 1.4, 0, z - 1.4, x + 1.4, 0.78 + (i % 2) * 0.16, z + 1.4, i % 3 ? straw : twig);
  }
  bm(b, -4.55, 0, -4.55, 4.55, 0.45, 4.55, 0xc89a48);
  return b.geometry(U).scale(0.625, 1, 0.625);
}

export function makeLuckyShroomGeometry() {
  const b = new VoxBuilder();
  bm(b, -0.7, 0, -0.7, 0.7, 2.4, 0.7, 0xfff6d8);
  bm(b, -2.2, 2.2, -2.2, 2.2, 3.6, 2.2, 0xffc828);
  bm(b, -1.5, 3.6, -1.5, 1.5, 4.3, 1.5, 0xffd84a);
  for (const [x, z] of [[-1, 0.4], [0.8, -0.8], [0.4, 1.2]]) bm(b, x - 0.35, 4.28, z - 0.35, x + 0.35, 4.4, z + 0.35, 0xffffff);
  for (const s of [-1, 1]) {
    bm(b, s * 0.35 - 0.2, 1.2, 0.7, s * 0.35 + 0.2, 1.7, 0.8, 0x1a1420);
    bm(b, s * 0.7 - 0.25, 0.9, 0.7, s * 0.7 + 0.25, 1.1, 0.8, 0xff9eb5);
  }
  return b.geometry(U);
}

export function makeCloudGeometry(seed) {
  const rnd = mulberry32(seed);
  const b = new VoxBuilder('cloud');
  b.tag = 'leaf';
  const n = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const x = (rnd() - 0.5) * 30, z = (rnd() - 0.5) * 14, w = 10 + rnd() * 14, d = 8 + rnd() * 8;
    bm(b, x - w / 2, 0, z - d / 2, x + w / 2, 3 + rnd() * 3, z + d / 2, 0xffffff);
  }
  return b.geometry(1);
}

export function makeSignGeometry() {
  const b = new VoxBuilder();
  bm(b, -0.4, -1, -0.4, 0.4, 6, 0.4, 0x8a5a3a);
  bm(b, -3, 3.5, -0.3, 3, 6.5, 0.3, 0xc8925a);
  bm(b, -2.2, 4.6, 0.3, 2.2, 5.4, 0.45, 0x6a3a2a);
  return b.geometry(U);
}
