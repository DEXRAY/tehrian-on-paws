// Realistische Spieltiere (Grafikstufen 4 und 5): Fuchs, Luchs und Wolf nach echtem Vorbild.
// Jedes Tier wird aus vielen runden Körperteilen zusammengesetzt, die weich verschmelzen:
// schlanker Körper mit tiefer Brust, keilförmiger Kopf, große Ohren, dünne Beine, buschiger Schwanz.
// Augen sitzen flach in der Kopfoberfläche. Felllänge je Stelle: kurz an Schnauze und Beinen,
// lang an Wangen, Kehle und Schwanz.
import { VoxBuilder } from './voxel.js';

// runder Körperteil um eine Mitte mit halben Ausdehnungen
function blob(b, cx, cy, cz, hx, hy, hz, col, tag = null) {
  b.boxMin(cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz, col, null, tag);
}

// Spezies-Maße (in Voxel-Einheiten, 1 = 10 cm bei Größe 1)
const SPEC = {
  fox: {
    legH: 5.2, headPos: [0, 4.1, 5.2], tailPos: [0, 1.9, -4.4], tailRest: -0.55,
    body: { chest: [0, 0.9, 2.7, 1.75, 2.1, 2.2], waist: [0, 1.25, -0.2, 1.5, 1.55, 2.6], rump: [0, 1.45, -3.1, 1.75, 1.75, 1.7] },
    neck: [[0, 2.7, 4.0, 1.25, 1.55, 1.35], [0, 3.55, 4.8, 1.1, 1.2, 1.1]],
    cranium: [0, 0.5, 0.9, 1.45, 1.25, 1.45],
    muzzle: [[0, 0.0, 2.6, 0.82, 0.72, 0.75], [0, -0.14, 3.4, 0.58, 0.54, 0.7], [0, -0.26, 4.2, 0.4, 0.4, 0.55]],
    jaw: [0, -0.62, 3.2, 0.52, 0.3, 1.25], nose: [0, -0.16, 4.75, 0.28, 0.23, 0.2],
    cheeks: [[1.05, -0.62, 1.05, 0.62, 0.6, 0.9], [1.2, -1.0, 0.45, 0.45, 0.45, 0.6]],
    eye: [0.74, 0.52, 2.2, 0.5, 0.3], iris: 0xc8832a,
    ear: { x: 0.9, y: 1.2, z: 0.45, h: 3.0, w: 0.95, out: 0.7, back: 0.35, darkFrom: 0.2 },
    legsF: { x: 1.05, z: 2.9 }, legsB: { x: 1.15, z: -3.0 }, legW: 1, stockings: true,
    tail: [[0, 0, -0.6, 0.55, 0.55, 0.8, 'main'], [0, -0.1, -2.0, 1.05, 1.0, 1.1, 'main', 'long'], [0, -0.2, -3.6, 1.25, 1.2, 1.2, 'main', 'xlong'], [0, -0.25, -5.0, 1.15, 1.1, 1.0, 'main', 'xlong'], [0, -0.3, -6.2, 0.85, 0.8, 0.75, 'tip', 'xlong']],
    tongue: [0, -0.6, 3.8],
  },
  lynx: {
    legH: 5.6, headPos: [0, 3.9, 4.6], tailPos: [0, 2.2, -3.9], tailRest: 0.25,
    body: { chest: [0, 0.9, 2.3, 1.95, 2.0, 2.0], waist: [0, 1.3, -0.3, 1.85, 1.7, 2.2], rump: [0, 1.6, -2.6, 1.95, 1.85, 1.6] },
    neck: [[0, 2.6, 3.6, 1.4, 1.5, 1.25], [0, 3.4, 4.2, 1.25, 1.2, 1.0]],
    cranium: [0, 0.45, 0.9, 1.6, 1.4, 1.5],
    muzzle: [[0, -0.12, 2.15, 0.95, 0.72, 0.62]],
    jaw: [0, -0.62, 1.95, 0.75, 0.34, 0.75], nose: [0, -0.02, 2.75, 0.27, 0.2, 0.15],
    cheeks: [[1.3, -0.75, 0.75, 0.6, 0.85, 0.8], [1.15, -1.45, 0.55, 0.5, 0.55, 0.6]],
    eye: [0.74, 0.5, 2.0, 0.44, 0.36], iris: 0xb9a640,
    ear: { x: 1.05, y: 1.35, z: 0.25, h: 2.0, w: 0.75, out: 0.45, back: 0.2, darkFrom: 0.4, tuft: true },
    legsF: { x: 1.2, z: 2.5 }, legsB: { x: 1.25, z: -2.6 }, legW: 1.2, spots: true,
    tail: [[0, 0, -0.55, 0.62, 0.62, 0.7, 'main', 'long'], [0, -0.1, -1.55, 0.66, 0.66, 0.7, 'tip', 'long']],
    tongue: [0, -0.55, 2.4],
  },
  wolf: {
    legH: 5.8, headPos: [0, 4.4, 5.8], tailPos: [0, 1.9, -4.8], tailRest: -0.95,
    body: { chest: [0, 1.0, 3.0, 2.0, 2.4, 2.5], waist: [0, 1.35, -0.3, 1.75, 1.8, 2.9], rump: [0, 1.5, -3.4, 1.9, 1.85, 1.8] },
    neck: [[0, 2.9, 4.5, 1.6, 1.85, 1.55], [0, 3.8, 5.2, 1.35, 1.4, 1.2]],
    cranium: [0, 0.5, 1.0, 1.65, 1.35, 1.55],
    muzzle: [[0, 0.0, 2.7, 1.0, 0.82, 0.8], [0, -0.12, 3.55, 0.8, 0.66, 0.75], [0, -0.22, 4.3, 0.6, 0.52, 0.55]],
    jaw: [0, -0.68, 3.2, 0.7, 0.36, 1.15], nose: [0, -0.08, 4.85, 0.36, 0.28, 0.22],
    cheeks: [[1.2, -0.55, 0.95, 0.66, 0.65, 0.9], [1.25, -1.0, 0.45, 0.5, 0.5, 0.65]],
    eye: [0.82, 0.55, 2.25, 0.48, 0.29], iris: 0xc8902e,
    ear: { x: 1.1, y: 1.35, z: 0.35, h: 2.2, w: 0.85, out: 0.4, back: 0.3, darkFrom: 0.55 },
    legsF: { x: 1.2, z: 3.2 }, legsB: { x: 1.3, z: -3.3 }, legW: 1.15, saddle: true, mane: true,
    tail: [[0, 0, -0.6, 0.6, 0.6, 0.8, 'main'], [0, -0.1, -2.0, 0.95, 0.95, 1.1, 'main', 'long'], [0, -0.2, -3.5, 1.05, 1.05, 1.1, 'main', 'xlong'], [0, -0.25, -4.9, 0.85, 0.85, 0.9, 'dark', 'xlong']],
    tongue: [0, -0.65, 3.8],
  },
};

function earBlobs(b, s, E, c) {
  // zwei Schichten: hinten (Fellfarbe, oben dunkel), vorn (helle Innenseite)
  const N = 6;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const w = E.w * (1 - t * 0.92) + 0.08;
    const x = s * (E.x + t * E.out), y = E.y + t * E.h, z = E.z - t * E.back;
    const hh = (E.h / N) * 0.75;
    blob(b, x, y, z - 0.08, w, hh, 0.24, t >= E.darkFrom ? c.dark : c.main, 'short');
    if (t < 0.8) blob(b, x, y - 0.05, z + 0.1, w * 0.58, hh * 0.85, 0.14, c.inner, 'short');
  }
  if (E.tuft) {
    const x = s * (E.x + E.out), y = E.y + E.h;
    blob(b, x, y + 0.6, E.z - E.back, 0.16, 0.65, 0.16, c.tip || c.dark, 'short');
  }
}

function legGeo(L, front, c, S) {
  const b = new VoxBuilder('realanimal');
  const k = S.legW;
  const low = S.stockings ? c.dark : S.spots ? c.main : c.belly;
  // Teile anteilig über die Beinlänge verteilt, überlappend (keine Lücken)
  const seg = (y0, y1, z, hx, hz, col) => blob(b, 0, (y0 + y1) / 2, z, hx, (y0 - y1) / 2, hz, col, 'short');
  if (front) {
    seg(0.9, -0.42 * L, 0.1, 0.62 * k, 0.72 * k, c.main);
    seg(-0.3 * L, -0.8 * L, 0.1, 0.38 * k, 0.42 * k, S.stockings ? c.dark : c.main);
    seg(-0.72 * L, -0.97 * L, 0.15, 0.34 * k, 0.38 * k, low);
  } else {
    seg(1.1, -0.4 * L, -0.35, 0.88 * k, 1.08 * k, c.main);
    seg(-0.3 * L, -0.66 * L, -0.75, 0.44 * k, 0.45 * k, c.main);
    seg(-0.6 * L, -0.97 * L, -0.45, 0.34 * k, 0.36 * k, S.stockings ? c.dark : low);
  }
  // Pfote
  blob(b, 0, -L + 0.28, front ? 0.38 : 0.05, 0.42 * k * (S.spots ? 1.2 : 1), 0.28, 0.6 * k * (S.spots ? 1.15 : 1), S.stockings ? c.dark : low, 'short');
  if (S.spots) {
    for (const s of [-1, 1]) for (const [yy, zz] of [[-1.0, 0.2], [-2.2, -0.2], [-3.1, 0.1]]) b.boxMin(s * 0.45 * k - 0.05, yy, zz - 0.18, s * 0.45 * k + 0.05, yy + 0.35, zz + 0.18, c.spot || c.dark, null, 'decal');
  }
  return b.geometry();
}

export function buildRealPredator(p, c, opt) {
  const S = SPEC[p.kind] || SPEC.fox;
  // Körper
  const bb = new VoxBuilder('realanimal');
  const { chest, waist, rump } = S.body;
  blob(bb, ...chest, c.main);
  blob(bb, ...waist, c.main);
  blob(bb, ...rump, c.main);
  for (const n of S.neck) blob(bb, ...n, c.main);
  // helle Brust, Kehle und Unterseite
  blob(bb, 0, chest[1] - 0.9, chest[2] + 1.0, chest[3] * 0.55, chest[4] * 0.62, chest[5] * 0.5, c.belly, 'long');
  blob(bb, 0, S.neck[0][1] - 0.5, S.neck[0][2] + 0.75, S.neck[0][3] * 0.6, S.neck[0][4] * 0.75, S.neck[0][5] * 0.5, c.belly, 'long');
  blob(bb, 0, waist[1] - 1.25, waist[2] + 0.4, waist[3] * 0.55, 0.45, waist[5] * 0.75, c.belly, 'short');
  // Schulterblätter
  for (const s of [-1, 1]) blob(bb, s * chest[3] * 0.55, chest[1] + 0.7, chest[2] + 0.4, 0.85, 1.35, 1.15, c.main);
  if (S.mane) blob(bb, 0, S.neck[0][1] + 0.4, S.neck[0][2] - 0.4, S.neck[0][3] * 1.12, S.neck[0][4] * 1.05, S.neck[0][5] * 1.1, c.main, 'long');
  if (S.saddle) {
    // dunklerer Sattel auf dem Rücken
    const top = waist[1] + waist[4];
    bb.boxMin(-waist[3] * 0.75, top - 0.05, rump[2] - 0.6, waist[3] * 0.75, top + 0.05, chest[2] - 0.3, c.dark, null, 'decal');
  }
  if (S.spots) {
    const sp = [[0.4, 2.6], [1.5, 1.2], [0.2, 0.2], [1.6, -0.9], [0.6, -1.8], [1.9, -2.6], [-0.4, -3.0], [2.2, 2.0], [1.0, 3.2]];
    for (const s of [-1, 1]) for (const [yy, zz] of sp) bb.boxMin(s * 1.9 - 0.12, yy, zz - 0.28, s * 1.9 + 0.12, yy + 0.45, zz + 0.28, c.spot || c.dark, null, 'decal');
  }

  // Kopf
  const hb = new VoxBuilder('realanimal');
  blob(hb, ...S.cranium, c.main, 'short');
  blob(hb, 0, S.cranium[1] - 0.2, S.cranium[2] + 1.1, S.cranium[3] * 0.8, S.cranium[4] * 0.76, 1.0, c.main, 'short');
  S.muzzle.forEach((m) => blob(hb, ...m, c.main, 'short'));
  blob(hb, ...S.jaw, c.belly, 'short');
  for (const s of [-1, 1]) for (const ch of S.cheeks) blob(hb, s * ch[0], ch[1], ch[2], ch[3], ch[4], ch[5], c.belly, 'long');
  hb.tag = 'nose';
  blob(hb, ...S.nose, c.nose);
  hb.tag = null;
  // Augen: flach in die Oberfläche gesetzt, mandelförmig
  const [ex, ey, ez, erx, ery] = S.eye;
  for (const s of [-1, 1]) {
    if (opt.asleep) hb.boxMin(s * ex - erx, ey - 0.12, ez - 0.1, s * ex + erx, ey + 0.12, ez + 0.1, 0x221916, null, 'decalS');
    else hb.boxMin(s * ex - erx, ey - ery, ez - 0.1, s * ex + erx, ey + ery, ez + 0.1, S.iris, null, 'eyer');
  }
  for (const s of [-1, 1]) earBlobs(hb, s, S.ear, c);

  if (opt.asleep) return { head: hb.geometry() };

  // Schwanz
  const tb = new VoxBuilder('realanimal');
  for (const t of S.tail) {
    const col = t[6] === 'tip' ? (c.tip || c.belly) : t[6] === 'dark' ? c.dark : c.main;
    blob(tb, t[0], t[1], t[2], t[3], t[4], t[5], col, t[7] || null);
  }

  // Zunge zum Hecheln
  let tongue = null;
  if (opt.tongue) {
    const tg = new VoxBuilder('realanimal');
    blob(tg, 0, -0.7, 0, 0.32, 0.75, 0.32, 0xd8586e);
    tongue = tg.geometry();
  }

  const L = S.legH;
  const fg = legGeo(L, true, c, S), bg2 = legGeo(L, false, c, S);
  const legs = [
    { geo: fg, pos: [-S.legsF.x, L, S.legsF.z] }, { geo: fg, pos: [S.legsF.x, L, S.legsF.z] },
    { geo: bg2, pos: [-S.legsB.x, L, S.legsB.z] }, { geo: bg2, pos: [S.legsB.x, L, S.legsB.z] },
  ];
  const earTop = S.ear.y + S.ear.h + (S.ear.tuft ? 1.2 : 0);
  return {
    legH: L,
    tongue, tonguePos: S.tongue,
    body: bb.geometry(),
    head: hb.geometry(), headPos: S.headPos,
    tail: tb.geometry(), tailPos: S.tailPos, tailRest: S.tailRest,
    legs, wings: [],
    height: L + S.headPos[1] + earTop,
    length: Math.abs(S.body.rump[2] - S.body.rump[5]) + S.headPos[2] + S.muzzle[S.muzzle.length - 1][2] + 1,
  };
}
