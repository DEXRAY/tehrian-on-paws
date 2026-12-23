// Kleine Hilfsfunktionen für Text, Zufall, Rauschen und Mathe.

export function escapeText(text) {
  return String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministischer Hash für Gitterpunkte -> [0,1)
export function hash2(x, z, seed = 0) {
  let h = (x * 374761393 + z * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// Value-Noise mit weicher Interpolation
export function makeNoise(seed) {
  const s = seed | 0;
  const fade = (t) => t * t * (3 - 2 * t);
  function noise(x, z) {
    const x0 = Math.floor(x), z0 = Math.floor(z);
    const fx = fade(x - x0), fz = fade(z - z0);
    const a = hash2(x0, z0, s), b = hash2(x0 + 1, z0, s);
    const c = hash2(x0, z0 + 1, s), d = hash2(x0 + 1, z0 + 1, s);
    return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz; // 0..1
  }
  function fbm(x, z, oct = 4) {
    let sum = 0, amp = 0.5, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += noise(x * f + i * 17.3, z * f - i * 9.1) * amp;
      norm += amp; amp *= 0.5; f *= 2.03;
    }
    return sum / norm; // 0..1
  }
  return { noise, fbm };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function turnTowards(cur, target, maxStep) {
  const d = angleDiff(cur, target);
  if (Math.abs(d) <= maxStep) return target;
  return cur + Math.sign(d) * maxStep;
}
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
export const pick = (arr, r = Math.random()) => arr[Math.floor(r * arr.length) % arr.length];

export function weightedPick(entries, r = Math.random()) {
  let total = 0;
  for (const e of entries) total += e[1];
  let x = r * total;
  for (const e of entries) {
    x -= e[1];
    if (x <= 0) return e[0];
  }
  return entries[entries.length - 1][0];
}
