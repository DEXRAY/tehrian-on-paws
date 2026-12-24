// Angriffe der Könige mit eigenen Gefahrenzonen. Reine Daten und Geometrie.
//  r / inner: Reichweite außen und innen (inner > 0: dicht am König ist es sicher)
//  dir: Richtung gegenüber der Blickrichtung (0 vorn, PI hinten, ±PI/2 seitlich)
//  arc: halber Öffnungswinkel, PI = rundum
//  w: Breite. Die Zone ist dann ein Rechteck der Länge r, side verschiebt es seitlich
//  parts: mehrere Zonen in einem Angriff, jede ergänzt die Angaben des Angriffs
//  at: 'players' = Kreise unter allen Spielern und extra zufällige, 'target' = über dem Ziel gekreuzt
//  time: Vorwarnung in Sekunden, dmg: Faktor auf den Schaden, rest: Pause danach
//  glow: Glühen des Königs beim Ausholen, falls anders als color
//  heavy: Spezialangriff mit Ansage, eigenem Ton und Lichtwand, höchstens alle HEAVY_PAUSE Sekunden
//  then: direkt folgender Angriff (gleiche Blickrichtung)
const { PI } = Math;
const H = PI / 2, Q = PI / 4;
export const HEAVY_PAUSE = 15;
export const MAX_ZONES = 12;
// Parallele Bahnen, vom König aus nach vorn und nach hinten durch die ganze Arena
const lanes = (sides) => sides.flatMap((side) => [{ side }, { side: -side, dir: PI }]);
const star = (n, turn = 0) => Array.from({ length: n }, (_, i) => ({ dir: turn + (i * 2 * PI) / n }));

export const MOVES = {
  // 1 Kronengeweih: gemächlicher Hirsch. In der Gabel zwischen den Stangen ist es sicher
  antlers: { r: 4.8, arc: H, time: 1.3, dmg: 1, color: 0xffc24a, sound: 'wood' },
  fork: { r: 6.5, arc: 0.42, parts: [{ dir: 0.85 }, { dir: -0.85 }], time: 1.3, dmg: 1.1, color: 0xffc24a, sound: 'wood' },
  hoof: { r: 4.4, dir: PI, arc: 0.7, time: 1.1, dmg: 1.2, color: 0xffc24a, sound: 'wood' },
  // 2 Borstenbart: wühlendes Wildschwein, drei Ackerfurchen
  tusks: { r: 6.5, arc: 0.5, time: 1, dmg: 1.1, color: 0xd99a5a, sound: 'earth' },
  furrows: { r: 11, w: 2, parts: [{ dir: -0.6 }, { dir: 0 }, { dir: 0.6 }], time: 1.3, dmg: 1.1, color: 0xb87a4a, sound: 'earth' },
  dig: { name: 'Wühlbeben', r: 13, arc: PI, time: 2.7, dmg: 1.6, heavy: true, rest: 1.8, color: 0xc87a3a, sound: 'earth' },
  // 3 Quaksus: lange Zunge, Schlammblasen, giftiger Nebel
  tongue: { r: 11, w: 1.8, time: 0.95, dmg: 1.1, color: 0xff7ab0, sound: 'croak' },
  bubbles: { r: 2.3, at: 'players', extra: 5, time: 1.4, dmg: 0.9, color: 0xa8b84a, sound: 'croak' },
  mist: { name: 'Sumpfnebel – ganz nah heran!', r: 14, inner: 3.6, arc: PI, time: 2.8, dmg: 1.6, heavy: true, rest: 1.8, color: 0x9ad04a, sound: 'croak' },
  // 4 Glutschuppe: Feuer vorn, Schwanz hinten, Lavaspalten als Kreuz, dann um 45° gedreht
  breath: { r: 8, arc: 0.5, time: 1.1, dmg: 1.1, color: 0xff7a2a, sound: 'fire' },
  tail: { r: 5.2, dir: PI, arc: H, time: 1, dmg: 1, color: 0xffb04a, sound: 'whoosh' },
  lava: { r: 11, w: 2.2, parts: star(4), time: 1.4, dmg: 1, then: 'lavaTurn', color: 0xff5a1a, sound: 'fire' },
  lavaTurn: { r: 11, w: 2.2, parts: star(4, Q), time: 1.1, dmg: 1, color: 0xff5a1a, sound: 'fire' },
  inferno: { name: 'Glutsturm', r: 14, arc: 1.05, time: 2.5, dmg: 1.7, heavy: true, rest: 1.8, color: 0xff4a1a, sound: 'fire' },
  // 5 Frostpranke: links, dann rechts, Eiszapfen in zwei Wellen und berstendes Eis
  pawLeft: { r: 5.6, dir: H, arc: H, time: 1.2, dmg: 1, then: 'pawRight', color: 0x7ad0ff, sound: 'whoosh' },
  pawRight: { r: 5.6, dir: -H, arc: H, time: 0.95, dmg: 1, color: 0x7ad0ff, sound: 'whoosh' },
  icicles: { r: 2.5, at: 'players', extra: 6, time: 1.3, dmg: 1, then: 'iciclesAgain', color: 0xa8e4ff, sound: 'ice' },
  iciclesAgain: { r: 2.5, at: 'players', extra: 6, time: 1.1, dmg: 1, color: 0xa8e4ff, sound: 'ice' },
  icequake: { name: 'Eisbeben', r: 14, arc: PI, time: 3.1, dmg: 1.7, heavy: true, rest: 1.8, color: 0x4ab8ff, sound: 'ice' },
  // 6 Moospanzer: langsam und riesig. Erst innen, dann außen. Als Windmühle vier Kegel, dann die Lücken
  bloom: { r: 4.6, arc: PI, time: 1.4, dmg: 1, then: 'petals', color: 0xff9ac8, sound: 'gong' },
  petals: { r: 9.5, inner: 4.6, arc: PI, time: 1.4, dmg: 1, color: 0xff9ac8, sound: 'gong' },
  mill: { r: 9, arc: 0.4, parts: star(4), time: 1.6, dmg: 1, then: 'millTurn', color: 0xffb0d0, sound: 'gong' },
  millTurn: { r: 9, arc: 0.4, parts: star(4, Q), time: 1.4, dmg: 1, color: 0xffb0d0, sound: 'gong' },
  shell: { name: 'Panzerbeben', r: 15, arc: PI, time: 3.7, dmg: 2, heavy: true, rest: 2.4, color: 0x7ad06a, sound: 'gong' },
  // 7 Schattenpranke: Doppelkegel vorn und hinten, dann die Seiten. Krallenspuren, die sich beim Ziel kreuzen
  claw: { r: 6, arc: 0.7, parts: [{ dir: 0 }, { dir: PI }], time: 1, dmg: 0.9, then: 'clawSides', color: 0xc07aff, sound: 'whoosh' },
  clawSides: { r: 6, arc: 0.7, parts: [{ dir: H }, { dir: -H }], time: 0.85, dmg: 0.9, color: 0xc07aff, sound: 'whoosh' },
  scratches: { r: 13, w: 1.4, parts: [{ side: -2.8 }, { side: 0 }, { side: 2.8 }], time: 1, dmg: 1, then: 'cross', color: 0xc07aff, sound: 'whoosh' },
  cross: { r: 12, w: 1.8, at: 'target', parts: [{ dir: Q }, { dir: -Q }], time: 1, dmg: 1, color: 0xc07aff, sound: 'shadow' },
  shadow: { name: 'Schattenkreis', r: 14, arc: H, time: 2.4, dmg: 1.6, heavy: true, then: 'shadowBack', color: 0x8a3aff, sound: 'shadow' },
  shadowBack: { r: 14, dir: PI, arc: H, time: 1.7, dmg: 1.6, rest: 1.8, color: 0x8a3aff, sound: 'shadow' },
  // 8 Rotschere: beide Scheren links und rechts, dann schnappen sie vorn zusammen. Wasserfontänen, ein Seitenhieb
  // quer vor ihr und eine Flut in Bahnen: erst jede zweite, dann die Lücken dazwischen
  pincers: { r: 7, arc: 0.62, parts: [{ dir: 0.95 }, { dir: -0.95 }], time: 1, dmg: 0.95, then: 'snap', color: 0xff5a3a, sound: 'whoosh' },
  snap: { r: 8.5, arc: 0.36, time: 0.75, dmg: 1.2, color: 0xff5a3a, sound: 'snap' },
  geysers: { r: 2.4, at: 'players', extra: 6, time: 1.25, dmg: 1, then: 'geysersAgain', color: 0x5ad8ff, glow: 0xff3418, sound: 'water' },
  geysersAgain: { r: 2.4, at: 'players', extra: 6, time: 1.05, dmg: 1, color: 0x5ad8ff, glow: 0xff3418, sound: 'water' },
  sweep: { r: 6.5, w: 3.6, parts: [{ dir: H }, { dir: -H }], time: 0.95, dmg: 1.05, color: 0xff8a4a, sound: 'whoosh' },
  tide: { name: 'Springflut', r: 16, w: 3.2, parts: lanes([0, -6.4, 6.4]), time: 2.6, dmg: 1.6, heavy: true, then: 'tideBack', color: 0x2aa8ff, glow: 0xff3418, sound: 'water' },
  tideBack: { r: 16, w: 3.2, parts: lanes([-3.2, 3.2, -9.6, 9.6]), time: 1.9, dmg: 1.6, rest: 1.8, color: 0x2aa8ff, glow: 0xff3418, sound: 'water' },
  // 9 Donnerhorn: Hornstoß nach vorn, gleich danach schlägt er nach hinten aus. Steinschlag in zwei Wellen, Risse im
  // Fels als Stern, dann um eine halbe Zacke gedreht. Beim Donnerhall erst ganz nah heran, dann schnell weg
  butt: { r: 8.5, arc: 0.52, time: 0.95, dmg: 1.15, then: 'kick', color: 0xb8ccff, sound: 'whoosh' },
  kick: { r: 6.5, dir: PI, arc: 0.75, time: 0.8, dmg: 1.05, color: 0xb8ccff, sound: 'earth' },
  rockfall: { r: 2.6, at: 'players', extra: 6, time: 1.2, dmg: 1, then: 'rockfallAgain', color: 0xa8a29a, glow: 0x8fb0ff, sound: 'rock' },
  rockfallAgain: { r: 2.6, at: 'players', extra: 6, time: 1, dmg: 1, color: 0xa8a29a, glow: 0x8fb0ff, sound: 'rock' },
  rifts: { r: 13, w: 2.2, parts: star(5), time: 1.2, dmg: 1.05, then: 'riftsTurn', color: 0x8fb0ff, sound: 'rock' },
  riftsTurn: { r: 13, w: 2.2, parts: star(5, PI / 5), time: 1, dmg: 1.05, color: 0x8fb0ff, sound: 'rock' },
  thunder: { name: 'Donnerhall – ganz nah heran!', r: 16, inner: 4.4, arc: PI, time: 2.7, dmg: 1.6, heavy: true, then: 'thunderClose', color: 0x9ab4ff, sound: 'thunder' },
  thunderClose: { r: 6.2, arc: PI, time: 1.7, dmg: 1.6, rest: 1.8, color: 0x9ab4ff, sound: 'thunder' },
};

const zone = (x, z, m, heading) => ({ x, z, r: m.r, inner: m.inner || 0, heading, arc: m.arc ?? PI, w: m.w || 0 });

// Zonen eines Angriffs. from = König (pos, heading), target = Ziel, players = alle Spieler, inside = hält Punkte in der Arena
export function buildZones(key, from, target, players, inside, random = Math.random) {
  const m = MOVES[key], { x, z } = from.pos;
  if (m.at === 'players') {
    const spots = players.slice(0, 4).map((p) => inside(p.pos.x, p.pos.z));
    for (let i = 0; i < m.extra; i++) {
      const a = random() * 2 * PI, d = 2.5 + random() * 8;
      spots.push(inside(x + Math.sin(a) * d, z + Math.cos(a) * d));
    }
    return spots.map(([sx, sz]) => zone(sx, sz, m, 0));
  }
  return (m.parts || [{}]).map((part) => {
    const p = { ...m, ...part }, h = from.heading + (p.dir || 0), side = p.side || 0;
    let ox = x + Math.cos(h) * side, oz = z - Math.sin(h) * side;
    if (m.at === 'target') { ox = target.pos.x - Math.sin(h) * p.r / 2; oz = target.pos.z - Math.cos(h) * p.r / 2; }
    return zone(ox, oz, p, h);
  });
}

// Für die Übertragung im Koop
const FIELDS = ['x', 'z', 'r', 'inner', 'heading', 'arc', 'w'];
export const packZones = (zones) => zones.map((o) => FIELDS.map((f) => o[f]));
export const unpackZones = (list) => list.map((v) => Object.fromEntries(FIELDS.map((f, i) => [f, v[i]])));
export const validZones = (list, finite) => Array.isArray(list) && list.length > 0 && list.length <= MAX_ZONES
  && list.every((v) => Array.isArray(v) && v.length === FIELDS.length && v.every(finite) && v[2] > 0 && v[2] <= 20);

// Liegt der Punkt in der Gefahrenzone? pad vergrößert sie (z. B. um den Körper des Tieres).
export function inZone(o, x, z, pad = 0) {
  const dx = x - o.x, dz = z - o.z;
  if (o.w) {
    const s = Math.sin(o.heading), c = Math.cos(o.heading), along = dx * s + dz * c;
    return along > -pad && along < o.r + pad && Math.abs(dx * c - dz * s) < o.w / 2 + pad;
  }
  const d = Math.hypot(dx, dz);
  if (d > o.r + pad || d < o.inner - pad) return false;
  if (o.arc >= PI || d < 0.01) return true;
  const a = Math.atan2(dx, dz) - o.heading;
  const off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) - o.arc;
  return off <= 0 || (off < H && d * Math.sin(off) < pad);
}
export const inZones = (zones, x, z, pad) => zones.some((o) => inZone(o, x, z, pad));
