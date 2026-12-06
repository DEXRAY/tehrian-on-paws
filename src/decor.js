// Voxel-Deko: Bäume, Büsche, Pilze, Blumen, Felsen, Höhlen ...
import { VoxBuilder, darken } from './voxel.js';
import { mulberry32 } from './util.js';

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
};

// Erzeugt eine Geometrie pro Deko-Typ (deterministisch)
export function makeDecorGeometry(type, seed = 1) {
  const rnd = mulberry32(seed);
  return MAKERS[type](rnd);
}

// Deko-Eigenschaften: Kollisionsradius (Welt), Schatten
export const DECOR_INFO = {
  oak: { r: 0.55, shadow: true }, oak2: { r: 0.45, shadow: true }, pine: { r: 0.45, shadow: true },
  snowpine: { r: 0.45, shadow: true }, birch: { r: 0.4, shadow: true }, bush: { r: 0.6, shadow: true },
  berrybush: { r: 0.6, shadow: true }, berries: { r: 0 }, fern: { r: 0 }, grass: { r: 0 }, tallgrass: { r: 0 },
  flowerPink: { r: 0 }, flowerYellow: { r: 0 }, flowerBlue: { r: 0 }, flowerWhite: { r: 0 }, flowerPurple: { r: 0 },
  mushroomRed: { r: 0 }, mushroomBrown: { r: 0 }, glowshroom: { r: 0 }, rock: { r: 0.75, shadow: true },
  mossrock: { r: 0.75, shadow: true }, boulder: { r: 1.25, shadow: true }, log: { r: 0.6, shadow: true, long: 1.4 },
  stump: { r: 0.45, shadow: true }, reed: { r: 0 }, lily: { r: 0 }, deadtree: { r: 0.35, shadow: true },
  cactus: { r: 0.45, shadow: true }, smallcactus: { r: 0.35 }, mesa: { r: 1.6, shadow: true }, drybush: { r: 0 },
  bones: { r: 0 }, icerock: { r: 0.7, shadow: true }, snowbush: { r: 0.6, shadow: true }, snowman: { r: 0.6, shadow: true },
  bramble: { r: 0 }, standingstone: { r: 0.4, shadow: true },
};

// ---------------------------------------------------------------------------
// Einzelobjekte
// ---------------------------------------------------------------------------
export function makeCaveGeometry(rockCol = 0x8a8a96, mossCol = 0x5aa040, seed = 3) {
  const rnd = mulberry32(seed);
  const b = new VoxBuilder();
  // Hügel aus Felsblöcken, Öffnung zeigt nach +z
  bm(b, -9, -2, -8, 9, 6, 5, rockCol);
  bm(b, -7, 6, -6.5, 7, 10, 3.5, darken(rockCol, 1.06));
  bm(b, -4.5, 10, -4.5, 4.5, 12.5, 1.5, darken(rockCol, 1.1));
  bm(b, -8, 9.8, -6, 0, 10.6, 3, mossCol);
  bm(b, -4, 12.4, -4, 3, 13, 1, mossCol);
  for (let i = 0; i < 7; i++) {
    const x = (rnd() - 0.5) * 16, y = rnd() * 8;
    bm(b, x - 1.2, y, 4.9, x + 1.2, y + 1.6, 5.4, darken(rockCol, 0.9 + rnd() * 0.2));
  }
  // dunkle Öffnung
  bm(b, -3.6, -0.5, 5.0, 3.6, 5.5, 5.5, 0x1e1a24);
  bm(b, -2.6, 5.5, 5.0, 2.6, 6.6, 5.5, 0x1e1a24);
  // Türrahmen
  bm(b, -4.4, -1, 4.9, -3.6, 6.5, 6.0, darken(rockCol, 0.85));
  bm(b, 3.6, -1, 4.9, 4.4, 6.5, 6.0, darken(rockCol, 0.85));
  bm(b, -3.6, 6.6, 4.9, 3.6, 7.4, 6.0, darken(rockCol, 0.85));
  return b.geometry(U);
}

export function makeNestGeometry() {
  const b = new VoxBuilder();
  const straw = 0xe0b85a, twig = 0x9a6a3a;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = Math.cos(a) * 5, z = Math.sin(a) * 5;
    bm(b, x - 1.4, 0, z - 1.4, x + 1.4, 1.4 + (i % 2) * 0.4, z + 1.4, i % 3 ? straw : twig);
  }
  bm(b, -4, 0, -4, 4, 0.5, 4, 0xc89a48);
  bm(b, -2, 0.5, -1, 1, 0.9, 1, 0xf4e4c0);
  return b.geometry(U);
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

export function makeFoodGeometry() {
  // Futterbündel: Blattpäckchen mit Beere
  const b = new VoxBuilder();
  bm(b, -1.6, 0, -1.6, 1.6, 1.8, 1.6, 0x5aa83c);
  bm(b, -1.2, 1.8, -1.2, 1.2, 2.3, 1.2, 0x6cba4a);
  bm(b, -1.7, 0.7, -0.3, 1.7, 1.1, 0.3, 0xb8864a);
  bm(b, -0.3, 0.7, -1.7, 0.3, 1.1, 1.7, 0xb8864a);
  bm(b, -0.6, 2.3, -0.6, 0.6, 3.2, 0.6, 0xe8324a);
  bm(b, -0.2, 3.2, -0.2, 0.2, 3.8, 0.2, 0x4a8a2a);
  bm(b, 0.2, 3.5, -0.2, 1.2, 3.8, 0.3, 0x6cba4a);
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
