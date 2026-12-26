// Alle Spieldaten: Tierarten, Fellfarben, Biome, Bosse, Aufgaben.

// ---------------------------------------------------------------------------
// Spielbare Tiere
// ---------------------------------------------------------------------------
export const PLAYABLE = {
  fox: {
    name: 'Fuchs',
    desc: 'Flink und schlau. Sein Sprungangriff ist besonders stark.',
    model: 'quad',
    params: { kind: 'fox', bodyW: 6, bodyH: 5, bodyL: 9, legH: 4, legW: 2, headW: 8, headH: 7, headL: 7, snoutL: 2.8, snoutW: 3.4, snoutH: 2.6, ears: 'pointy', earH: 4.5, tail: 'bushy', tailL: 7, pattern: 'socks', cheeks: true },
    size: 1,
    stats: { hp: 60, dmg: 10, walk: 6.5, run: 10.5, pounce: 2.6, stealth: 0.55, packBonus: 1 },
    perk: 'Sprungangriff x2,6',
  },
  lynx: {
    name: 'Luchs',
    desc: 'Leise Pfoten. Beute bemerkt ihn erst spät, und er schnappt kräftig zu.',
    model: 'quad',
    params: { kind: 'lynx', bodyW: 6.5, bodyH: 5.5, bodyL: 9, legH: 4.6, legW: 2.2, headW: 8.5, headH: 7, headL: 6.5, snoutL: 2, snoutW: 4.4, snoutH: 2.8, ears: 'tuft', earH: 4, tail: 'short', tailL: 3, pattern: 'spots', ruff: true },
    size: 1.05,
    stats: { hp: 72, dmg: 14, walk: 6.5, run: 10.8, pounce: 2.0, stealth: 0.32, packBonus: 1 },
    perk: 'Fast unsichtbar beim Schleichen',
  },
  wolf: {
    name: 'Wolf',
    desc: 'Stark und ausdauernd. Sein Rudel jagt gemeinsam besonders gut.',
    model: 'quad',
    params: { kind: 'wolf', bodyW: 7, bodyH: 6, bodyL: 11, legH: 5, legW: 2.4, headW: 8.5, headH: 7, headL: 7.5, snoutL: 4, snoutW: 4, snoutH: 3, ears: 'pointy', earH: 4, tail: 'bushy', tailL: 7, pattern: 'socks', cheeks: true },
    size: 1.12,
    stats: { hp: 100, dmg: 13, walk: 6.8, run: 10.5, pounce: 1.8, stealth: 0.6, packBonus: 1.35 },
    perk: 'Rudel teilt +35 % mehr aus',
  },
};

// Fellfarben. unlock = Aufgaben-ID, die die Farbe freischaltet (null = sofort verfügbar), shine = glänzt wie Metall
export const PALETTES = {
  fox: [
    { id: 'red', name: 'Rotfuchs', unlock: null, c: { main: 0xf07a2a, belly: 0xfff4e4, dark: 0x3d2a26, nose: 0x2a1c1c, inner: 0xffe6d2, tip: 0xffffff } },
    { id: 'sand', name: 'Sandfuchs', unlock: null, c: { main: 0xe8b66e, belly: 0xfff7e8, dark: 0x6a4a34, nose: 0x2a1c1c, inner: 0xfff0e0, tip: 0xfff7e8 } },
    { id: 'silver', name: 'Silberfuchs', unlock: 'mice', c: { main: 0x6f7380, belly: 0xe9e9f0, dark: 0x25252e, nose: 0x18181e, inner: 0xd8d8e4, tip: 0xffffff } },
    { id: 'cross', name: 'Kreuzfuchs', unlock: 'pounce', c: { main: 0xc0612c, belly: 0xf4e2cc, dark: 0x2a1d1a, nose: 0x1b1414, inner: 0xf4e2cc, tip: 0xffffff, spot: 0x4a2e22 } },
    { id: 'arctic', name: 'Polarfuchs', unlock: 'family', c: { main: 0xf6f8fc, belly: 0xffffff, dark: 0x9fb2cc, nose: 0x3a3a4a, inner: 0xc7d2e4, tip: 0xdfe8f5 } },
    { id: 'star', name: 'Sternenfuchs', unlock: 'shrooms', c: { main: 0x8c6cf0, belly: 0xf4ecff, dark: 0x3a2a7c, nose: 0x241a50, inner: 0xffd36e, tip: 0xffe58a } },
    { id: 'moon', name: 'Mondfuchs', unlock: 'fullpack', c: { main: 0x9fd6ff, belly: 0xf2fbff, dark: 0x2f5a8a, nose: 0x1d3150, inner: 0xd8f0ff, tip: 0xffffff } },
    { id: 'gold', name: 'Goldfuchs', unlock: 'boss4', c: { main: 0xf6c63e, belly: 0xfff6d4, dark: 0xa0661e, nose: 0x5a3a10, inner: 0xffefb0, tip: 0xffffff } },
    { id: 'sakura', name: 'Rosafuchs', unlock: 'boss5', c: { main: 0xff8fbe, belly: 0xfff4f8, dark: 0x7a3a52, nose: 0x4a2030, inner: 0xffe0ec, tip: 0xffffff } },
    { id: 'jungle', name: 'Grünfuchs', unlock: 'boss6', c: { main: 0x4fbf4a, belly: 0xeafff0, dark: 0x14503c, nose: 0x0e2c22, inner: 0xc8ffd8, tip: 0xffe07a } },
    { id: 'wine', name: 'Weinrotfuchs', unlock: 'boss7', c: { main: 0x8c1c36, belly: 0xffe9e2, dark: 0x3a0c18, nose: 0x24080f, inner: 0xf0b8bc, tip: 0xffe2cc } },
    { id: 'chrome', name: 'Glanzsilberfuchs', unlock: 'boss8', c: { main: 0xb9c1ce, belly: 0xf2f6fc, dark: 0x4c5464, nose: 0x1c1f27, inner: 0xe2e8f2, tip: 0xffffff, shine: 1 } },
  ],
  lynx: [
    { id: 'north', name: 'Nordluchs', unlock: null, c: { main: 0xcfa477, belly: 0xfbf1e2, dark: 0x3a2c24, nose: 0xd98a8a, inner: 0xf2dcc4, tip: 0x241c18, spot: 0x8a6040 } },
    { id: 'bob', name: 'Rotluchs', unlock: null, c: { main: 0xbc7c4c, belly: 0xf6e8d6, dark: 0x3a2418, nose: 0xc77272, inner: 0xe8c8a8, tip: 0x241812, spot: 0x6e4228 } },
    { id: 'snow', name: 'Schneeluchs', unlock: 'nest3', c: { main: 0xe8e8ee, belly: 0xffffff, dark: 0x6a6a7a, nose: 0xd09aa6, inner: 0xf4f4f8, tip: 0x3a3a46, spot: 0xa0a0b4 } },
    { id: 'star', name: 'Sternenluchs', unlock: 'shrooms', c: { main: 0x7d6ae6, belly: 0xefe8ff, dark: 0x2c2266, nose: 0xffb0d0, inner: 0xe6dcff, tip: 0xffe07a, spot: 0xffe07a } },
    { id: 'moon', name: 'Mondluchs', unlock: 'fullpack', c: { main: 0x8fd0f6, belly: 0xf0faff, dark: 0x264f7a, nose: 0xf4a0c0, inner: 0xe0f4ff, tip: 0x1d3a5a, spot: 0x4d8fc4 } },
    { id: 'gold', name: 'Goldluchs', unlock: 'boss4', c: { main: 0xf2c24a, belly: 0xfff4d2, dark: 0x7a4c12, nose: 0xe08a6a, inner: 0xfff0c0, tip: 0x5a3a10, spot: 0xb87a1c } },
    { id: 'sakura', name: 'Rosaluchs', unlock: 'boss5', c: { main: 0xff96c2, belly: 0xfff6fa, dark: 0x7a3a52, nose: 0xe07898, inner: 0xffe4ee, tip: 0x6a2c44, spot: 0xd06a92 } },
    { id: 'jungle', name: 'Grünluchs', unlock: 'boss6', c: { main: 0x5cc456, belly: 0xecfff2, dark: 0x14503c, nose: 0xf0a0b0, inner: 0xd0ffe0, tip: 0x0e3a2a, spot: 0x1f7a54 } },
    { id: 'wine', name: 'Weinrotluchs', unlock: 'boss7', c: { main: 0x962440, belly: 0xffece6, dark: 0x3a0c18, nose: 0xf0a0a8, inner: 0xf4c4c6, tip: 0x2c0812, spot: 0x5a1024 } },
    { id: 'chrome', name: 'Glanzsilberluchs', unlock: 'boss8', c: { main: 0xc2c9d5, belly: 0xf6f9fd, dark: 0x4a5160, nose: 0xe0a4ae, inner: 0xe8edf5, tip: 0x2e333f, spot: 0x7a8394, shine: 1 } },
  ],
  wolf: [
    { id: 'grey', name: 'Grauwolf', unlock: null, c: { main: 0x8d929c, belly: 0xeceef2, dark: 0x3c3f48, nose: 0x1c1c22, inner: 0xd8dae0, tip: 0x3c3f48 } },
    { id: 'timber', name: 'Timberwolf', unlock: null, c: { main: 0xa0805e, belly: 0xf1e6d6, dark: 0x4a3626, nose: 0x1f1712, inner: 0xe8dccc, tip: 0x3a2a1c } },
    { id: 'black', name: 'Schwarzwolf', unlock: 'boss3', c: { main: 0x3a3a46, belly: 0x5e5e6c, dark: 0x1e1e26, nose: 0x101014, inner: 0x5a5a6a, tip: 0x1e1e26 } },
    { id: 'polar', name: 'Polarwolf', unlock: 'nest3', c: { main: 0xf2f4f8, belly: 0xffffff, dark: 0xb4bccb, nose: 0x2c2c36, inner: 0xd4dae6, tip: 0xe0e6f0 } },
    { id: 'star', name: 'Sternenwolf', unlock: 'shrooms', c: { main: 0x7a68d8, belly: 0xece6ff, dark: 0x2a2060, nose: 0x1d1640, inner: 0xffd970, tip: 0xffd970 } },
    { id: 'moon', name: 'Mondwolf', unlock: 'fullpack', c: { main: 0x92cff2, belly: 0xf0f9ff, dark: 0x2a537e, nose: 0x15283e, inner: 0xd8efff, tip: 0xffffff } },
    { id: 'gold', name: 'Goldwolf', unlock: 'boss4', c: { main: 0xefc048, belly: 0xfff3d0, dark: 0x8a5a16, nose: 0x4a300c, inner: 0xffeab0, tip: 0xfff3d0 } },
    { id: 'sakura', name: 'Rosawolf', unlock: 'boss5', c: { main: 0xfb88b8, belly: 0xfff2f7, dark: 0x74384e, nose: 0x40202c, inner: 0xffdce8, tip: 0xffffff } },
    { id: 'jungle', name: 'Grünwolf', unlock: 'boss6', c: { main: 0x46ae42, belly: 0xe4fbec, dark: 0x124434, nose: 0x0c241c, inner: 0xc0f4d2, tip: 0xffe07a } },
    { id: 'wine', name: 'Weinrotwolf', unlock: 'boss7', c: { main: 0x7e1a30, belly: 0xf8e2da, dark: 0x340a16, nose: 0x20070e, inner: 0xe8acb0, tip: 0xf6d6c0 } },
    { id: 'chrome', name: 'Glanzsilberwolf', unlock: 'boss8', c: { main: 0xaeb7c6, belly: 0xeef2f9, dark: 0x434b5b, nose: 0x171a21, inner: 0xdbe2ed, tip: 0xffffff, shine: 1 } },
  ],
};

// Freischaltbedingungen der Tierarten (Aufgaben-IDs)
export const SPECIES_UNLOCK = {
  fox: null,
  lynx: { quest: 'boss1', text: 'Besiege den König des Flüsterwaldes' },
  wolf: { quest: 'wolfcall', text: 'Besiege den Sumpfkönig und ziehe 3 Junge groß' },
};

// ---------------------------------------------------------------------------
// Wilde Tiere
// behavior: prey (flieht), brave (wehrt sich, wenn angegriffen), grumpy (greift an), boss
// ---------------------------------------------------------------------------
export const WILD = {
  // --- Sonnenwiese (Startgebiet) und Flüsterwald ---
  mouse: {
    name: 'Maus', model: 'quad', size: 0.42,
    params: { bodyW: 5, bodyH: 4, bodyL: 6, legH: 2, legW: 1.6, headW: 7, headH: 6, headL: 6, snoutL: 2.5, snoutW: 3, snoutH: 2.4, ears: 'round', earH: 4, tail: 'thin', tailL: 9 },
    c: { main: 0xa8988c, belly: 0xf2e8e0, dark: 0x6e6058, nose: 0xff8fa8, inner: 0xffb6c6, tip: 0xffb6c6 },
    hp: 8, walk: 2.2, run: 7.2, xp: 5, food: 1, detect: 7, behavior: 'prey', zigzag: true,
  },
  rabbit: {
    name: 'Kaninchen', model: 'quad', size: 0.62,
    params: { bodyW: 6, bodyH: 5, bodyL: 7, legH: 2.4, legW: 2, headW: 7, headH: 6.5, headL: 6, snoutL: 1.5, snoutW: 3.6, snoutH: 2.6, ears: 'long', earH: 6, tail: 'puff', tailL: 2 },
    c: { main: 0xb08a68, belly: 0xf6ece0, dark: 0x6e5440, nose: 0xff8fa8, inner: 0xffc2cc, tip: 0xffffff },
    hp: 14, walk: 2.5, run: 8.6, xp: 9, food: 1, detect: 9, behavior: 'prey', jumpHeight: 1.6, hop: true,
  },
  squirrel: {
    name: 'Eichhörnchen', model: 'quad', size: 0.5,
    params: { bodyW: 5, bodyH: 5, bodyL: 6, legH: 2.2, legW: 1.6, headW: 7, headH: 6, headL: 6, snoutL: 1.6, snoutW: 3.2, snoutH: 2.4, ears: 'tuft', earH: 3, tail: 'squirrel', tailL: 8 },
    c: { main: 0xd2622a, belly: 0xfff0dc, dark: 0x8a3a18, nose: 0x2a1a14, inner: 0xe88a4a, tip: 0xb84e1e },
    hp: 10, walk: 2.4, run: 8.0, xp: 7, food: 1, detect: 8, behavior: 'prey', hop: true,
  },
  badger: {
    name: 'Dachs', model: 'quad', size: 0.85,
    params: { bodyW: 8, bodyH: 5, bodyL: 10, legH: 2.6, legW: 2.4, headW: 7, headH: 6, headL: 7, snoutL: 3, snoutW: 3.4, snoutH: 2.6, ears: 'small', earH: 2, tail: 'short', tailL: 2, headPattern: 'badger' },
    c: { main: 0x9a9aa2, belly: 0x55555e, dark: 0x2a2a30, nose: 0x18181c, inner: 0xf4f4f4, tip: 0x6a6a72 },
    hp: 62, walk: 2.0, run: 6.4, xp: 28, food: 2, detect: 7, behavior: 'grumpy', dmg: 8, aggro: 6,
  },
  hamster: {
    name: 'Feldhamster', model: 'quad', size: 0.5,
    params: { bodyW: 7, bodyH: 5.5, bodyL: 7, legH: 1.8, legW: 1.8, headW: 7.5, headH: 6.5, headL: 6, snoutL: 1.4, snoutW: 3.8, snoutH: 2.4, ears: 'round', earH: 2.6, tail: 'none', tailL: 0, cheeks: true },
    c: { main: 0xd4904a, belly: 0xffffff, dark: 0x2e2622, nose: 0xff9ab0, inner: 0xffc8cc, tip: 0xffffff },
    hp: 18, walk: 2.0, run: 7.4, xp: 11, food: 1, detect: 8, behavior: 'prey', zigzag: true,
  },
  partridge: {
    name: 'Rebhuhn', model: 'bird', size: 0.6,
    params: { bodyW: 6, bodyH: 5, bodyL: 7, legH: 2, headW: 4.5, headH: 4.5, headL: 4.5, beak: 'short' },
    c: { main: 0x9c8e7a, belly: 0xc8c2b8, dark: 0x7a5236, head: 0xe08a4a, beak: 0x8a8070, leg: 0x9a8a70, wing: 0x8a6a4a },
    hp: 16, walk: 2.0, run: 8.8, xp: 11, food: 1, detect: 9, behavior: 'prey',
  },
  deer: {
    name: 'Reh', model: 'quad', size: 0.95,
    params: { bodyW: 6, bodyH: 6, bodyL: 10, legH: 7, legW: 1.8, headW: 6.5, headH: 6.5, headL: 6.5, snoutL: 2.6, snoutW: 3.4, snoutH: 2.6, ears: 'side', earH: 3.5, tail: 'puff', tailL: 2, pattern: 'fawn' },
    c: { main: 0xc0844e, belly: 0xf8eee0, dark: 0x6e4a2c, nose: 0x241a14, inner: 0xf0c8a8, tip: 0xffffff, spot: 0xf6e6d0 },
    hp: 34, walk: 2.4, run: 10.4, xp: 20, food: 2, detect: 13, behavior: 'prey', tire: 3.2,
  },
  goose: {
    name: 'Wiesengans', model: 'bird', size: 0.85,
    params: { bodyW: 6, bodyH: 5.5, bodyL: 8, legH: 2.4, headW: 4, headH: 4, headL: 4.5, beak: 'long', neck: 4 },
    c: { main: 0xf8f8f8, belly: 0xffffff, dark: 0xd0d0d8, head: 0xffffff, beak: 0xffa030, leg: 0xff9a30, wing: 0xe4e4ec },
    hp: 44, walk: 2.0, run: 6.6, xp: 18, food: 2, detect: 7, behavior: 'grumpy', dmg: 5, aggro: 5.5,
  },
  // --- Nebelsumpf ---
  frog: {
    name: 'Frosch', model: 'frog', size: 0.48,
    params: {},
    c: { main: 0x6cc24a, belly: 0xe8f4b8, dark: 0x3e7a2a, eye: 0x1a1420 },
    hp: 20, walk: 1.6, run: 7.0, xp: 13, food: 1, detect: 7, behavior: 'prey', jumpHeight: 1.35, hop: true, swim: true,
  },
  duck: {
    name: 'Ente', model: 'bird', size: 0.62,
    params: { bodyW: 6.5, bodyH: 5, bodyL: 8, legH: 1.6, headW: 4.5, headH: 4.5, headL: 4.5, beak: 'duck' },
    c: { main: 0xb8a890, belly: 0xe0d6c6, dark: 0x6a5a48, head: 0x2e8a54, beak: 0xffc83a, leg: 0xff9a30, wing: 0x8a7a68 },
    hp: 22, walk: 1.8, run: 7.6, xp: 14, food: 1, detect: 9, behavior: 'prey', swim: true,
  },
  muskrat: {
    name: 'Bisamratte', model: 'quad', size: 0.62,
    params: { bodyW: 6, bodyH: 4.5, bodyL: 8, legH: 1.8, legW: 1.8, headW: 6.5, headH: 5.5, headL: 6, snoutL: 2, snoutW: 3.4, snoutH: 2.4, ears: 'small', earH: 2, tail: 'thin', tailL: 8 },
    c: { main: 0x6e5238, belly: 0xb89a7a, dark: 0x3e2c1e, nose: 0x1e1612, inner: 0x8a6a4a, tip: 0x3e2c1e },
    hp: 26, walk: 2.0, run: 7.4, xp: 15, food: 1, detect: 8, behavior: 'prey', swim: true,
  },
  turtle: {
    name: 'Schnappschildkröte', model: 'turtle', size: 0.75,
    params: {},
    c: { main: 0x6e7a3a, belly: 0xd8c890, dark: 0x4a5226, skin: 0x8a9a5a, eye: 0x1a1420 },
    hp: 90, walk: 1.2, run: 3.4, xp: 34, food: 2, detect: 5, behavior: 'grumpy', dmg: 12, aggro: 4.5, swim: true,
  },
  // --- Glutschlucht ---
  jerboa: {
    name: 'Wüstenspringmaus', model: 'quad', size: 0.42,
    params: { bodyW: 5, bodyH: 4.5, bodyL: 5.5, legH: 2.4, legW: 1.4, headW: 7, headH: 6, headL: 6, snoutL: 1.6, snoutW: 3, snoutH: 2.2, ears: 'long', earH: 5, tail: 'tuft', tailL: 10 },
    c: { main: 0xe6c28a, belly: 0xfff8ea, dark: 0x9a7a4a, nose: 0xff9ab0, inner: 0xffc8cc, tip: 0xffffff },
    hp: 22, walk: 2.2, run: 9.2, xp: 16, food: 1, detect: 9, behavior: 'prey', hop: true, zigzag: true,
  },
  lizard: {
    name: 'Eidechse', model: 'lizard', size: 0.55,
    params: {},
    c: { main: 0x5cb8a0, belly: 0xf0e6b0, dark: 0x2e7a6a, spot: 0xfff07a, eye: 0x1a1420 },
    hp: 26, walk: 2.0, run: 8.8, xp: 17, food: 1, detect: 8, behavior: 'prey', zigzag: true,
  },
  meerkat: {
    name: 'Erdmännchen', model: 'quad', size: 0.58,
    params: { bodyW: 5, bodyH: 5, bodyL: 7, legH: 2.6, legW: 1.6, headW: 6, headH: 5.5, headL: 6, snoutL: 2.4, snoutW: 2.8, snoutH: 2.2, ears: 'small', earH: 1.6, tail: 'thin', tailL: 7, headPattern: 'eyepatch' },
    c: { main: 0xd8b07a, belly: 0xf4e2c0, dark: 0x5a3e24, nose: 0x2a1c14, inner: 0x5a3e24, tip: 0x3a2a1a },
    hp: 30, walk: 2.2, run: 8.4, xp: 18, food: 1, detect: 11, behavior: 'prey',
  },
  coyote: {
    name: 'Kojote', model: 'quad', size: 0.9,
    params: { bodyW: 6, bodyH: 5.5, bodyL: 10, legH: 4.6, legW: 2, headW: 7.5, headH: 6.5, headL: 7, snoutL: 3.6, snoutW: 3.6, snoutH: 2.8, ears: 'pointy', earH: 4.6, tail: 'bushy', tailL: 6, pattern: 'socks', cheeks: true },
    c: { main: 0xc8a070, belly: 0xf6ead6, dark: 0x6a5038, nose: 0x1e1612, inner: 0x7a5a3a, tip: 0x3a2a1c },
    hp: 110, walk: 2.6, run: 8.8, xp: 42, food: 2, detect: 9, behavior: 'grumpy', dmg: 14, aggro: 7,
  },
  // --- Frostgipfel ---
  snowhare: {
    name: 'Schneehase', model: 'quad', size: 0.66,
    params: { bodyW: 6, bodyH: 5, bodyL: 7, legH: 2.6, legW: 2, headW: 7, headH: 6.5, headL: 6, snoutL: 1.5, snoutW: 3.6, snoutH: 2.6, ears: 'long', earH: 6, tail: 'puff', tailL: 2 },
    c: { main: 0xf6f8fc, belly: 0xffffff, dark: 0xb8c4d6, nose: 0xff9ab0, inner: 0xffc8d4, tip: 0xffffff },
    hp: 34, walk: 2.5, run: 9.6, xp: 20, food: 1, detect: 10, behavior: 'prey', jumpHeight: 1.6, hop: true,
  },
  lemming: {
    name: 'Lemming', model: 'quad', size: 0.46,
    params: { bodyW: 6.5, bodyH: 5, bodyL: 6.5, legH: 1.6, legW: 1.6, headW: 7, headH: 6, headL: 5.5, snoutL: 1.3, snoutW: 3.6, snoutH: 2.2, ears: 'none', earH: 0, tail: 'none', tailL: 0, headPattern: 'cap' },
    c: { main: 0xe0a05a, belly: 0xfff4e4, dark: 0x3a2c24, nose: 0xff9ab0, inner: 0x3a2c24, tip: 0xffffff },
    hp: 28, walk: 2.0, run: 7.6, xp: 18, food: 1, detect: 8, behavior: 'prey', zigzag: true,
  },
  ptarmigan: {
    name: 'Schneehuhn', model: 'bird', size: 0.62,
    params: { bodyW: 6, bodyH: 5, bodyL: 7, legH: 2, headW: 4.5, headH: 4.5, headL: 4.5, beak: 'short', comb: true },
    c: { main: 0xf6f8fc, belly: 0xffffff, dark: 0x2a2a34, head: 0xf6f8fc, beak: 0x2a2a34, leg: 0xf0f0f4, wing: 0xe6eaf2 },
    hp: 30, walk: 2.0, run: 9.0, xp: 20, food: 1, detect: 10, behavior: 'prey',
  },
  reindeer: {
    name: 'Rentier', model: 'quad', size: 1.0,
    params: { bodyW: 6.5, bodyH: 6.5, bodyL: 11, legH: 6.5, legW: 2, headW: 6.5, headH: 6.5, headL: 7, snoutL: 2.8, snoutW: 3.6, snoutH: 2.8, ears: 'side', earH: 3, tail: 'puff', tailL: 2, antlers: 'small', ruff: true },
    c: { main: 0x9a7a62, belly: 0xf0ece6, dark: 0x5a4434, nose: 0xe04040, inner: 0xd8c0a8, tip: 0xffffff, antler: 0xe8dcc0 },
    hp: 70, walk: 2.4, run: 10.0, xp: 30, food: 2, detect: 12, behavior: 'brave', dmg: 12, tire: 3.6,
  },
  wolverine: {
    name: 'Vielfraß', model: 'quad', size: 0.9,
    params: { bodyW: 7.5, bodyH: 5.5, bodyL: 10, legH: 3, legW: 2.4, headW: 7.5, headH: 6.5, headL: 6.5, snoutL: 2.6, snoutW: 3.8, snoutH: 2.6, ears: 'round', earH: 2.4, tail: 'bushy', tailL: 4, pattern: 'band' },
    c: { main: 0x4a3426, belly: 0x3a281c, dark: 0x2a1c14, nose: 0x14100c, inner: 0x6a5040, tip: 0x2a1c14, spot: 0xc89a5a },
    hp: 150, walk: 2.2, run: 7.8, xp: 55, food: 2, detect: 8, behavior: 'grumpy', dmg: 18, aggro: 6.5,
  },
  // --- Kirschblütengarten ---
  templerabbit: {
    name: 'Tempelkaninchen', model: 'quad', size: 0.62,
    params: { bodyW: 6, bodyH: 5, bodyL: 7, legH: 2.2, legW: 2, headW: 7, headH: 6.5, headL: 6, snoutL: 1.4, snoutW: 3.6, snoutH: 2.6, ears: 'long', earH: 5.5, tail: 'puff', tailL: 2 },
    c: { main: 0x8f7a6c, belly: 0xfff6ee, dark: 0x5a4a40, nose: 0xff8fa8, inner: 0xffc2cc, tip: 0xffffff },
    hp: 42, walk: 2.5, run: 9.6, xp: 24, food: 1, detect: 10, behavior: 'prey', jumpHeight: 1.6, hop: true,
  },
  ricemouse: {
    name: 'Reismaus', model: 'quad', size: 0.42,
    params: { bodyW: 5, bodyH: 4, bodyL: 6, legH: 2, legW: 1.6, headW: 7, headH: 6, headL: 6, snoutL: 2.3, snoutW: 3, snoutH: 2.4, ears: 'round', earH: 3.6, tail: 'thin', tailL: 9 },
    c: { main: 0xd09a62, belly: 0xfffaf0, dark: 0x8a603a, nose: 0xff8fa8, inner: 0xffb6c6, tip: 0xffb6c6 },
    hp: 34, walk: 2.2, run: 8.4, xp: 21, food: 1, detect: 9, behavior: 'prey', zigzag: true,
  },
  mandarin: {
    name: 'Mandarinente', model: 'bird', size: 0.6,
    params: { bodyW: 6.5, bodyH: 5, bodyL: 8, legH: 1.6, headW: 4.5, headH: 4.5, headL: 4.5, beak: 'duck' },
    c: { main: 0x4a5a8a, belly: 0xfff4e6, dark: 0x2e3448, head: 0xe8863a, beak: 0xe04a3a, leg: 0xffa030, wing: 0xf0963c },
    hp: 40, walk: 1.8, run: 8.4, xp: 24, food: 1, detect: 10, behavior: 'prey', swim: true,
  },
  pondfrog: {
    name: 'Teichfrosch', model: 'frog', size: 0.46,
    params: {},
    c: { main: 0x4fae5c, belly: 0xf4f8c8, dark: 0x2a6a3a, eye: 0x1a1420 },
    hp: 38, walk: 1.6, run: 7.8, xp: 22, food: 1, detect: 8, behavior: 'prey', jumpHeight: 1.35, hop: true, swim: true,
  },
  crane: {
    name: 'Kranich', model: 'bird', size: 1.0,
    params: { bodyW: 5.5, bodyH: 5, bodyL: 8, legH: 6.5, headW: 3.4, headH: 3.4, headL: 3.6, beak: 'long', neck: 6 },
    c: { main: 0xf8f8f8, belly: 0xffffff, dark: 0x22222c, head: 0xf4f4f6, beak: 0x8a8060, leg: 0x3a3a44, wing: 0xe8e8f0 },
    hp: 170, walk: 1.9, run: 8.0, xp: 62, food: 2, detect: 7, behavior: 'grumpy', dmg: 20, aggro: 5.5, swim: true,
  },
  // --- Lianendschungel ---
  agouti: {
    name: 'Aguti', model: 'quad', size: 0.68,
    params: { bodyW: 5.5, bodyH: 5, bodyL: 7.5, legH: 3, legW: 1.6, headW: 6, headH: 5.5, headL: 6.5, snoutL: 2.4, snoutW: 3, snoutH: 2.4, ears: 'round', earH: 1.8, tail: 'none', tailL: 0 },
    c: { main: 0xa85c2c, belly: 0xf0c890, dark: 0x5a3018, nose: 0x2a1a14, inner: 0xe8a080, tip: 0x5a3018 },
    hp: 52, walk: 2.4, run: 10.2, xp: 30, food: 1, detect: 10, behavior: 'prey', zigzag: true,
  },
  macaw: {
    name: 'Ara', model: 'bird', size: 0.66,
    params: { bodyW: 5.5, bodyH: 5.5, bodyL: 7.5, legH: 1.8, headW: 4.8, headH: 4.8, headL: 4.6, beak: 'short' },
    c: { main: 0xe8322a, belly: 0xf04a34, dark: 0x2a62d8, head: 0xe8322a, beak: 0xf4ecd8, leg: 0x4a4a52, wing: 0x2f7ae8 },
    hp: 46, walk: 2.0, run: 9.8, xp: 30, food: 1, detect: 11, behavior: 'prey',
  },
  toucan: {
    name: 'Tukan', model: 'bird', size: 0.64,
    params: { bodyW: 5.5, bodyH: 5, bodyL: 7, legH: 1.8, headW: 4.6, headH: 4.6, headL: 4.6, beak: 'long' },
    c: { main: 0x23232c, belly: 0xffe88a, dark: 0x16161c, head: 0x23232c, beak: 0xff9a2a, leg: 0x4a8ad8, wing: 0x2c2c38 },
    hp: 44, walk: 2.0, run: 9.2, xp: 28, food: 1, detect: 10, behavior: 'prey', hop: true,
  },
  iguana: {
    name: 'Leguan', model: 'lizard', size: 0.72,
    params: { monitor: true },
    c: { main: 0x5cc43e, belly: 0xe8f4a0, dark: 0x2c7a2a, spot: 0x9cf05a, eye: 0x1a1420 },
    hp: 58, walk: 1.9, run: 9.4, xp: 32, food: 1, detect: 9, behavior: 'prey', zigzag: true, swim: true,
  },
  caiman: {
    name: 'Kaiman', model: 'lizard', size: 1.15,
    params: { monitor: true },
    c: { main: 0x5a6a3e, belly: 0xd8d09a, dark: 0x343f24, spot: 0x7a8a4e, eye: 0x1a1420 },
    hp: 230, walk: 1.6, run: 7.6, xp: 82, food: 3, detect: 7, behavior: 'grumpy', dmg: 26, aggro: 6, swim: true,
  },
  // --- Muschelstrand ---
  shorecrab: {
    name: 'Strandkrabbe', model: 'crab', size: 0.5,
    params: {},
    c: { main: 0xe8743a, belly: 0xffdcae, dark: 0xb04a22, claw: 0xf08a48, tip: 0x5a2a1c, eye: 0x1a1420 },
    hp: 62, walk: 1.9, run: 8.6, xp: 36, food: 1, detect: 9, behavior: 'prey', tire: 3, zigzag: true, swim: true,
  },
  hermitcrab: {
    name: 'Einsiedlerkrebs', model: 'crab', size: 0.52,
    params: { shell: true },
    c: { main: 0xd8624a, belly: 0xffd8b8, dark: 0x9a3a2a, claw: 0xe87a5a, tip: 0x5a2a1c, eye: 0x1a1420, shell: 0xf0d6b4, swirl: 0xb88a68 },
    hp: 84, walk: 1.2, run: 6.2, xp: 34, food: 1, detect: 7, behavior: 'prey', swim: true,
  },
  seabream: {
    name: 'Meerbrasse', model: 'fish', size: 0.72,
    params: {},
    c: { main: 0x5aa8d8, belly: 0xeaf6fa, dark: 0x2a5a8a, fin: 0xffb84a, eye: 0x1a1420 },
    // Im Wasser ist auch der Spieler langsamer (0,65-fach), deshalb das gemächliche Tempo der Fische
    hp: 56, walk: 1.5, run: 7.2, xp: 36, food: 1, detect: 8, behavior: 'prey', tire: 2.2, swim: true, aquatic: true,
  },
  redmullet: {
    name: 'Rotbarbe', model: 'fish', size: 0.62,
    params: {},
    c: { main: 0xf0705a, belly: 0xffe6d6, dark: 0xb03a3a, fin: 0xffd05a, eye: 0x1a1420 },
    hp: 50, walk: 1.6, run: 7.4, xp: 38, food: 1, detect: 9, behavior: 'prey', tire: 2.2, zigzag: true, swim: true, aquatic: true,
  },
  seagull: {
    name: 'Seemöwe', model: 'bird', size: 0.68,
    params: { bodyW: 5.5, bodyH: 5, bodyL: 8.5, legH: 2.2, headW: 4.4, headH: 4.4, headL: 4.6, beak: 'long' },
    c: { main: 0xf8fafc, belly: 0xffffff, dark: 0x3a4048, head: 0xffffff, beak: 0xffb42a, leg: 0xffa040, wing: 0xa8b4c2 },
    hp: 54, walk: 2.1, run: 10.2, xp: 35, food: 1, detect: 11, behavior: 'prey', swim: true,
  },
  pelican: {
    name: 'Pelikan', model: 'bird', size: 1.15,
    params: { bodyW: 7, bodyH: 6.5, bodyL: 9, legH: 2.2, headW: 4.4, headH: 4.4, headL: 4.8, beak: 'pouch', neck: 4.5 },
    c: { main: 0xf6eee6, belly: 0xffffff, dark: 0x4a4650, head: 0xfdf4e2, beak: 0xffa648, pouch: 0xffc890, leg: 0xe88a4a, wing: 0x8a8690 },
    hp: 270, walk: 1.7, run: 7.8, xp: 96, food: 3, detect: 7, behavior: 'grumpy', dmg: 30, aggro: 6, swim: true,
  },
  // --- Silberzinnen ---
  marmot: {
    name: 'Murmeltier', model: 'quad', size: 0.62,
    params: { bodyW: 6.5, bodyH: 5.5, bodyL: 7.5, legH: 1.8, legW: 1.7, headW: 6.2, headH: 5.4, headL: 5.2, snoutL: 0.9, snoutW: 3.4, snoutH: 2.6, ears: 'round', earH: 1.4, tail: 'short', tailL: 3, cheeks: true },
    c: { main: 0xa8804e, belly: 0xf0d8a8, dark: 0x4a3426, nose: 0x241a16, inner: 0xd8b088, tip: 0x3a2a20 },
    hp: 70, walk: 1.9, run: 8.8, xp: 42, food: 1, detect: 10, behavior: 'prey', tire: 3,
  },
  chamois: {
    name: 'Gämse', model: 'quad', size: 0.95,
    params: { bodyW: 5.5, bodyH: 5.5, bodyL: 9, legH: 6, legW: 1.6, headW: 5.6, headH: 5.4, headL: 6, snoutL: 2.6, snoutW: 3, snoutH: 2.4, ears: 'side', earH: 2.4, tail: 'puff', tailL: 2, horns: 'hook', headPattern: 'badger', pattern: 'socks' },
    c: { main: 0x9a6a42, belly: 0xf4e4c8, dark: 0x3a2820, nose: 0x1e1612, inner: 0xf6ead4, tip: 0x3a2820, antler: 0x2e2622 },
    hp: 130, walk: 2.4, run: 11, xp: 62, food: 2, detect: 11, behavior: 'prey', jumpHeight: 2.4, climber: true, hop: true,
  },
  chough: {
    name: 'Alpendohle', model: 'bird', size: 0.6,
    params: { bodyW: 5, bodyH: 4.8, bodyL: 7.5, legH: 2, headW: 4.2, headH: 4.2, headL: 4.4, beak: 'long' },
    c: { main: 0x262a36, belly: 0x2e3342, dark: 0x181b24, head: 0x262a36, beak: 0xffd23a, leg: 0xe8503a, wing: 0x323a50 },
    hp: 60, walk: 2.1, run: 10.4, xp: 40, food: 1, detect: 11, behavior: 'prey', hop: true,
  },
  rockpartridge: {
    name: 'Steinhuhn', model: 'bird', size: 0.66,
    params: { bodyW: 6.5, bodyH: 5.8, bodyL: 7.5, legH: 1.8, headW: 4.4, headH: 4.2, headL: 4.2, beak: 'short' },
    c: { main: 0x9aa4b4, belly: 0xe8d8be, dark: 0x6a4a3a, head: 0xe8e6e2, beak: 0xe23a2e, leg: 0xe2483a, wing: 0x7c8698 },
    hp: 66, walk: 1.9, run: 9.4, xp: 40, food: 1, detect: 9, behavior: 'prey', zigzag: true,
  },
  eagle: {
    name: 'Steinadler', model: 'bird', size: 1.2,
    params: { bodyW: 6.5, bodyH: 6.5, bodyL: 9, legH: 2.6, headW: 5, headH: 4.6, headL: 5, beak: 'hook' },
    c: { main: 0x5a3c26, belly: 0x7a5434, dark: 0x36241a, head: 0xb8843e, beak: 0x3c4048, leg: 0xf2b830, wing: 0x46301f },
    hp: 320, walk: 1.8, run: 8.4, xp: 112, food: 3, detect: 8, behavior: 'grumpy', dmg: 34, aggro: 6,
  },
  // --- Glutherz-Tal ---
  salamander: {
    name: 'Feuersalamander', model: 'lizard', size: 0.83,
    params: { salamander: true },
    c: { main: 0x292335, belly: 0xf47934, dark: 0x171323, spot: 0xffc333, eye: 0x18111b },
    hp: 82, walk: 1.15, run: 7.8, xp: 52, food: 1, detect: 6, behavior: 'prey', zigzag: true, tire: 3,
  },
};

// ---------------------------------------------------------------------------
// Bosse (tragen eine kleine Krone)
// ---------------------------------------------------------------------------
// Jeder König ist deutlich stärker als der vorige. tempo = Angriffstempo, regen = Erholung im Kampf (Leben pro Sekunde),
// families = so viele Familien sollten gemeinsam antreten. Ab dem fünften ist ein gemeinsamer Angriff empfehlenswert.
export const BOSSES = [
  {
    key: 'stag', title: 'Kronengeweih', subtitle: 'König der Sonnenwiese', model: 'quad', size: 1.75,
    params: { bodyW: 7, bodyH: 7, bodyL: 12, legH: 7.5, legW: 2, headW: 7, headH: 7, headL: 7, snoutL: 3, snoutW: 3.6, snoutH: 2.8, ears: 'side', earH: 3.5, tail: 'puff', tailL: 2, antlers: 'big', ruff: true },
    c: { main: 0xa86a3e, belly: 0xf4e8d6, dark: 0x5a3820, nose: 0x241a14, inner: 0xe8c0a0, tip: 0xffffff, antler: 0xf2e4c4 },
    hp: 400, dmg: 9, tempo: 0.8, walk: 2.6, run: 11, xp: 160, food: 4, level: 3, attacks: ['charge', 'swipe', 'fork', 'charge', 'antlers', 'hoof'],
  },
  {
    key: 'boar', title: 'Borstenbart', subtitle: 'König des Flüsterwaldes', model: 'quad', size: 1.9,
    params: { bodyW: 9, bodyH: 7, bodyL: 12, legH: 3.4, legW: 2.6, headW: 8, headH: 7, headL: 7, snoutL: 3, snoutW: 4.6, snoutH: 3.4, snout: 'pig', ears: 'small', earH: 3, tail: 'curl', tailL: 2, tusks: true, pattern: 'mane' },
    c: { main: 0x7a5a44, belly: 0x9a7a62, dark: 0x4a3426, nose: 0xe8a0a0, inner: 0xc88a7a, tip: 0x4a3426 },
    hp: 1000, dmg: 17, walk: 2.4, run: 11.5, xp: 280, food: 5, level: 5, attacks: ['charge', 'tusks', 'stomp', 'charge', 'furrows', 'dig'],
  },
  {
    key: 'toad', title: 'Quaksus', subtitle: 'König des Nebelsumpfes', model: 'frog', size: 2.3,
    params: { toad: true },
    c: { main: 0x8a9a4a, belly: 0xe8e0a8, dark: 0x5a6a2a, eye: 0x1a1420, wart: 0x6a7a34 },
    hp: 2000, dmg: 25, tempo: 1.2, walk: 2.0, run: 9, xp: 420, food: 6, level: 7, attacks: ['slam', 'tongue', 'bubbles', 'slam', 'swipe', 'mist'], swim: true,
  },
  {
    key: 'monitor', title: 'Glutschuppe', subtitle: 'Königin der Glutschlucht', model: 'lizard', size: 2.2,
    params: { monitor: true },
    c: { main: 0xd2683a, belly: 0xffd890, dark: 0x8a3a1e, spot: 0xffe066, eye: 0x1a1420 },
    hp: 3150, dmg: 32, tempo: 1.3, regen: 5, walk: 2.6, run: 12.5, xp: 600, food: 6, level: 9, attacks: ['charge', 'breath', 'tail', 'lava', 'swipe', 'inferno'],
  },
  {
    key: 'polarbear', title: 'Frostpranke', subtitle: 'König der Frostgipfel', model: 'quad', size: 2.1,
    params: { bodyW: 10, bodyH: 8, bodyL: 13, legH: 4.5, legW: 3.2, headW: 8.5, headH: 7.5, headL: 7.5, snoutL: 3, snoutW: 4.4, snoutH: 3.2, ears: 'round', earH: 2.4, tail: 'short', tailL: 2 },
    c: { main: 0xf6f8fc, belly: 0xffffff, dark: 0xc8d2e0, nose: 0x1a1a22, inner: 0xd8dfe8, tip: 0xe6ecf4 },
    hp: 5450, dmg: 36, tempo: 1.4, regen: 20, families: 3, walk: 2.2, run: 10, xp: 900, food: 8, level: 11, attacks: ['slam', 'pawLeft', 'charge', 'icicles', 'icequake'],
  },
  {
    key: 'turtle', title: 'Moospanzer', subtitle: 'Uralter Hüter des Kirschblütengartens', model: 'turtle', size: 2.5,
    params: { garden: true },
    c: { main: 0x6a7a52, belly: 0xd8c890, dark: 0x46553a, skin: 0x8a9a6a, eye: 0x1a1420, moss: 0x7ab04a, bloom: 0xffb0d0 },
    hp: 6500, dmg: 44, tempo: 1.45, regen: 23, families: 3, walk: 1.9, run: 11, xp: 1300, food: 9, level: 13, attacks: ['bloom', 'slam', 'mill', 'charge', 'stomp', 'shell'], swim: true,
  },
  {
    key: 'jaguar', title: 'Schattenpranke', subtitle: 'Königin des Lianendschungels', model: 'quad', size: 2.05,
    params: { bodyW: 8, bodyH: 7, bodyL: 14, legH: 5, legW: 2.8, headW: 8.5, headH: 7.5, headL: 7, snoutL: 2.6, snoutW: 4.6, snoutH: 3.2, ears: 'round', earH: 2.4, tail: 'thin', tailL: 11, pattern: 'spots', cheeks: true },
    c: { main: 0xe8a83a, belly: 0xfff0d2, dark: 0x3a2412, nose: 0x3a1c1c, inner: 0xffdca8, tip: 0x2c1a0e, spot: 0x3a2412 },
    hp: 7550, dmg: 45, tempo: 1.5, regen: 28, families: 3, walk: 2.8, run: 13.5, xp: 1800, food: 10, level: 15, attacks: ['claw', 'charge', 'slam', 'scratches', 'shadow'],
  },
  {
    key: 'crab', title: 'Rotschere', subtitle: 'Königin des Muschelstrands', model: 'crab', size: 2.9,
    params: { giant: true },
    c: { main: 0xe0281e, belly: 0xffc89a, dark: 0x96140f, claw: 0xf03a26, tip: 0x3a0e0c, eye: 0x1a1420, spot: 0xff7a4a },
    hp: 8700, dmg: 47, tempo: 1.55, regen: 31, families: 3, walk: 2.7, run: 13, xp: 2400, food: 11, level: 17, attacks: ['pincers', 'charge', 'geysers', 'slam', 'sweep', 'tide'], swim: true,
  },
  {
    key: 'goat', title: 'Donnerhorn', subtitle: 'König der Silberzinnen', model: 'quad', size: 2.15,
    params: { bodyW: 9, bodyH: 8, bodyL: 12, legH: 5.6, legW: 2.4, headW: 7, headH: 6.6, headL: 6.6, snoutL: 3.2, snoutW: 4, snoutH: 3, ears: 'side', earH: 3.2, tail: 'puff', tailL: 2, horns: 'ram', beard: true, coat: true, pattern: 'socks' },
    c: { main: 0xbfc4d0, belly: 0xeceff5, dark: 0x4a4f5c, nose: 0x24262e, inner: 0xe8c8c0, tip: 0xffffff, antler: 0x4a4350, tine: 0xcfd9ea },
    hp: 9950, dmg: 49, tempo: 1.6, regen: 34, families: 3, walk: 2.9, run: 14, xp: 3100, food: 12, level: 19, attacks: ['butt', 'charge', 'rockfall', 'slam', 'rifts', 'thunder'],
  },
];

// ---------------------------------------------------------------------------
// Biome (Reihenfolge = Fortschritt)
// ---------------------------------------------------------------------------
export const BIOMES = [
  {
    id: 'meadow', name: 'Sonnenwiese', icon: '🌼',
    ground: [0x9cd65a, 0xa6dc62, 0x92cf54, 0xaee26c, 0x98d45c], side: 0x8a6238,
    fog: 0xe8f4c8, spawns: [['mouse', 4], ['rabbit', 4], ['hamster', 3.5], ['partridge', 3], ['goose', 1.3]], pop: 34,
  },
  {
    id: 'forest', name: 'Flüsterwald', icon: '🌲',
    ground: [0x5fae4a, 0x58a544, 0x66b650, 0x52a040, 0x6aba54], side: 0x7a5236,
    fog: 0xbfe3c8, spawns: [['squirrel', 4.5], ['mouse', 2], ['rabbit', 2.5], ['deer', 2.5], ['badger', 1.4]], pop: 30,
  },
  {
    id: 'swamp', name: 'Nebelsumpf', icon: '🍄',
    ground: [0x5f8a48, 0x587e42, 0x668e4c, 0x6a7a40, 0x52763e], side: 0x5a4630,
    fog: 0xb8c8b8, spawns: [['frog', 5], ['duck', 4], ['muskrat', 3], ['turtle', 1.3]], pop: 28,
  },
  {
    id: 'desert', name: 'Glutschlucht', icon: '🌵',
    ground: [0xf0d08e, 0xeccb86, 0xf4d698, 0xe8c47e, 0xf2d392], side: 0xc98e56,
    fog: 0xf6e2be, spawns: [['jerboa', 5], ['lizard', 4], ['meerkat', 3], ['coyote', 1.3]], pop: 28,
  },
  {
    id: 'snow', name: 'Frostgipfel', icon: '❄️',
    ground: [0xf4f8fc, 0xeef3fa, 0xf8fbff, 0xe6eef8, 0xf0f5fb], side: 0x9aa8bc,
    fog: 0xe0ecf8, spawns: [['snowhare', 5], ['lemming', 4], ['ptarmigan', 3], ['reindeer', 2], ['wolverine', 1.2]], pop: 28,
  },
  {
    id: 'garden', name: 'Kirschblütengarten', icon: '🌸',
    ground: [0x86c45a, 0x7cba54, 0x90cc62, 0x78b250, 0x8ac45e], side: 0x7a6a56,
    fog: 0xf8dce6, spawns: [['templerabbit', 4], ['ricemouse', 4], ['mandarin', 3], ['pondfrog', 3.5], ['crane', 1.2]], pop: 28,
  },
  {
    id: 'jungle', name: 'Lianendschungel', icon: '🌴',
    ground: [0x3f8a3a, 0x387e34, 0x469440, 0x4a7a34, 0x34762f], side: 0x5e4a34,
    fog: 0x9fd0a8, spawns: [['agouti', 4], ['macaw', 3.5], ['toucan', 3], ['iguana', 3.5], ['caiman', 1.3]], pop: 30,
  },
  {
    id: 'beach', name: 'Muschelstrand', icon: '🏖️',
    ground: [0xf4deaa, 0xf0d8a0, 0xf8e4b4, 0xecd298, 0xf6e0ae], side: 0xd2ac74,
    fog: 0xcfeef6, spawns: [['shorecrab', 4.5], ['seabream', 3.5], ['redmullet', 2.5], ['seagull', 4], ['hermitcrab', 2], ['pelican', 1.2]], pop: 34,
  },
  {
    id: 'mountain', name: 'Silberzinnen', icon: '⛰️',
    ground: [0x86bc62, 0x7eb45c, 0x90c46a, 0x7aae58, 0x8ac066], side: 0x8a8f99,
    fog: 0xdbe8f4, spawns: [['marmot', 4.5], ['chamois', 3], ['chough', 3.5], ['rockpartridge', 3.5], ['eagle', 1.3]], pop: 32,
  },
  {
    id: 'valley', name: 'Glutherz-Tal', icon: '🌋',
    ground: [0x493e4a, 0x55444b, 0x453944, 0x393440, 0x4b424e], side: 0x352c39,
    fog: 0xf48951, spawns: [['salamander', 1]], pop: 19,
  },
];

// ---------------------------------------------------------------------------
// Aufgaben
// type: catch (bestimmte Art), catchAny, den, partner, raise, boss, shroom, berries, pounce, pack, wolfcall
// ---------------------------------------------------------------------------
export const QUESTS = [
  { id: 'mice', title: 'Kleiner Jäger', desc: 'Fange 5 Mäuse auf der Sonnenwiese.', type: 'catch', target: 'mouse', n: 5, xp: 30, reward: 'Fellfarbe: Silberfuchs' },
  { id: 'den', title: 'Ein Zuhause', desc: 'Finde eine Höhle und beziehe sie ([use]).', type: 'den', n: 1, xp: 30 },
  { id: 'berries', title: 'Naschkatze', desc: 'Nasche an 5 Beerensträuchern ([use]).', type: 'berries', n: 5, xp: 20 },
  { id: 'rabbits', title: 'Hasenjagd', desc: 'Fange 6 Kaninchen.', type: 'catch', target: 'rabbit', n: 6, xp: 45 },
  { id: 'partner', title: 'Seelenverwandt', desc: 'Ab Level 2 streift ein einsames Tier über die Sonnenwiese. Schenke ihm 2 Futter.', type: 'partner', n: 1, xp: 45 },
  { id: 'pounce', title: 'Sprungmeister', desc: 'Fange 8 Tiere mit einem Sprungangriff ([jump] im Lauf oder beim Schleichen).', type: 'pounce', n: 8, xp: 50, reward: 'Fellfarbe: Kreuzfuchs' },
  { id: 'family', title: 'Familienglück', desc: 'Ziehe ein Junges groß (3x füttern mit [use] in der Höhle).', type: 'raise', n: 1, xp: 60, reward: 'Fellfarbe: Polarfuchs' },
  { id: 'boss0', title: 'Wiesenkrone', desc: 'Besiege Kronengeweih, den König der Sonnenwiese.', type: 'boss', target: 0, n: 1, xp: 0, reward: 'Weg in den Flüsterwald' },
  { id: 'shrooms', title: 'Glückspilze', desc: 'Sammle 5 leuchtende Glückspilze.', type: 'shroom', n: 5, xp: 70, reward: 'Sternenfell für alle Tiere' },
  { id: 'boss1', title: 'Herz des Waldes', desc: 'Besiege Borstenbart im Flüsterwald.', type: 'boss', target: 1, n: 1, xp: 0, reward: 'Neues Tier: Luchs!' },
  { id: 'nest3', title: 'Volles Nest', desc: 'Ziehe 3 Junge groß.', type: 'raise', n: 3, xp: 120, reward: 'Schneeluchs & Polarwolf' },
  { id: 'boss2', title: 'Sumpfstille', desc: 'Besiege Quaksus im Nebelsumpf.', type: 'boss', target: 2, n: 1, xp: 0, reward: 'Weg zur Glutschlucht' },
  { id: 'wolfcall', title: 'Ruf der Wölfe', desc: 'Besiege Quaksus und ziehe 3 Junge groß.', type: 'wolfcall', n: 1, xp: 150, reward: 'Neues Tier: Wolf!' },
  { id: 'boss3', title: 'Glut und Sand', desc: 'Besiege Glutschuppe in der Glutschlucht.', type: 'boss', target: 3, n: 1, xp: 0, reward: 'Schwarzwolf, Weg zu den Frostgipfeln' },
  { id: 'fullpack', title: 'Volles Rudel', desc: 'Habe ein Rudel aus 8 Tieren (du, Partner und 6 Junge).', type: 'pack', n: 8, xp: 200, reward: 'Mondfell für alle Tiere' },
  { id: 'boss4', title: 'Hüter der Lande', desc: 'Besiege Frostpranke auf den Frostgipfeln.', type: 'boss', target: 4, n: 1, xp: 0, reward: 'Goldfell für alle Tiere, Weg in den Kirschblütengarten' },
  { id: 'boss5', title: 'Alter Hüter', desc: 'Besiege Moospanzer im Kirschblütengarten.', type: 'boss', target: 5, n: 1, xp: 0, reward: 'Fellfarbe Rosa für alle Tiere, Weg in den Lianendschungel' },
  { id: 'boss6', title: 'Herz des Dschungels', desc: 'Besiege Schattenpranke im Lianendschungel.', type: 'boss', target: 6, n: 1, xp: 0, reward: 'Fellfarbe Grün für alle Tiere, Weg zum Muschelstrand' },
  { id: 'boss7', title: 'Krone der Gezeiten', desc: 'Besiege Rotschere am Muschelstrand.', type: 'boss', target: 7, n: 1, xp: 0, reward: 'Fellfarbe Weinrot für alle Tiere, Weg zu den Silberzinnen' },
  { id: 'boss8', title: 'Dach der Welt', desc: 'Besiege Donnerhorn auf dem Gipfel der Silberzinnen.', type: 'boss', target: 8, n: 1, xp: 0, reward: 'Fellfarbe Glanzsilber für alle Tiere, Westbrücke ins Glutherz-Tal' },
];

export const KID_NAMES = ['Flocke', 'Tapsi', 'Krümel', 'Pünktchen', 'Wuschel', 'Funke', 'Moos', 'Beere', 'Nebel', 'Kiesel', 'Sternchen', 'Zimt', 'Hummel', 'Knopf', 'Wolke', 'Eichel', 'Pfötchen', 'Socke'];
export const PARTNER_NAMES = ['Luna', 'Rubin', 'Ronja', 'Bodo', 'Mira', 'Fenja', 'Silas', 'Nala', 'Jasper', 'Kira', 'Milo', 'Ylvi'];

// Gleiche Schadensberechnung für lokale Angriffe und die Anfragen der Gäste.
// Ist Gebiet b offen, wenn diese Könige besiegt sind? Es öffnet sich mit dem Sieg über den vorherigen König.
// Im Koop kann man Könige außer der Reihe besiegen. Damit nichts unerreichbar bleibt, sind dann auch das
// Gebiet des besiegten Königs und der Weg dorthin offen (Frostgipfel → Kirschblütengarten → Dschungel → Strand → Silberzinnen).
export function areaOpen(beaten, b) {
  if (b === 0 || beaten[b - 1] || beaten[b]) return true;
  return b >= 4 && b + 1 < BOSSES.length && areaOpen(beaten, b + 1);
}

// Futter in den Pfoten: reicht auch als Vorrat zum Heilen des Rudels im Kampf
export function foodCapacity(level) {
  return Math.round(2.5 * (3 + Math.floor(level / 2)));
}
export const FOOD_HEAL = 0.25; // Ein Futter heilt ein Viertel des Lebens beim Spielertier …
export const PACK_HEAL = 3; // … und wirkt beim Rudel dreimal so stark
// Heilung verteilen: zuerst das Spielertier, der Rest geht an das am schlimmsten verletzte Familienmitglied
// (und was dann noch übrig ist, an das nächste). Gibt die geheilten Tiere mit ihren Lebenspunkten zurück.
export function shareHeal(player, pack, share = FOOD_HEAL) {
  const healed = [];
  const lack = (c) => 1 - c.hp / c.maxHp;
  const give = (c, power) => {
    const part = Math.min(share * power, lack(c));
    c.hp = Math.min(c.maxHp, c.hp + part * c.maxHp);
    share -= part / power;
    healed.push({ c, amount: part * c.maxHp });
  };
  if (lack(player) > 0.001) give(player, 1);
  const hurt = pack.filter((m) => !m.down && !m.resting && lack(m) > 0.001).sort((a, b) => lack(b) - lack(a));
  for (const m of hurt) if (share > 0.001) give(m, PACK_HEAL);
  return healed;
}

// Zum Durchtesten der Gebiete: Unter diesem Namen macht das ganze Rudel zehnfachen Schaden
const TEST_NAME = 'CHEATER', TEST_DAMAGE = 10;

// Dieselbe Wachstumskurve für jedes Tier, jeweils mit seinem eigenen Level.
export function healthForLevel(stats, level) {
  return Math.round(stats.hp * (1 + 0.14 * (level - 1)));
}
export function playerDamage(stats, level, name) {
  return Math.round(stats.dmg * (1 + 0.12 * (level - 1)) * 10) / 10 * (name === TEST_NAME ? TEST_DAMAGE : 1);
}
export function packDamage(dmg, bonus, partner) {
  return Math.round(dmg * (partner ? 0.7 : 0.42) * bonus * 10) / 10;
}
export function biteDamage(dmg, pouncing) {
  return Math.max(1, Math.round(dmg * (0.9 + Math.random() * 0.2) * (pouncing ? 1.4 : 1)));
}

export function xpForLevel(level) {
  return Math.round(55 + 32 * Math.pow(level, 1.45));
}
export function gainXp(member, amount) {
  const before = member.level;
  member.xp += amount;
  while (member.xp >= xpForLevel(member.level)) {
    member.xp -= xpForLevel(member.level);
    member.level++;
  }
  return member.level > before;
}

export function kidSlotsForLevel(level) {
  return Math.max(0, Math.min(6, level - 2));
}
export const PARTNER_LEVEL = 2;
