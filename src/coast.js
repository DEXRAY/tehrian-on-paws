// Küste des Muschelstrands: Uferlinie, flaches Wasser, Tiefwasser und die beiden Landzungen aus Fels.
// Der Strand liegt im Süden hinter dem Nebelsumpf, zwischen Dschungel (Osten) und Silberzinnen (Westen).
// Alle Funktionen rechnen mit dem Winkel a (ohne Schlängeln der Gebietsgrenzen, siehe world.js) und dem Abstand r zur Weltmitte.
import { smoothstep } from './util.js';

const Q = Math.PI / 4;
export const EAST = -Q, WEST = -3 * Q; // Grenzen zum Dschungel und zu den Silberzinnen
export const SEA_FLOOR = -3.7; // Höhe des Meeresbodens
export const BAY_ARENA = [166, -1.62]; // hier rückt das Ufer etwas weiter hinaus

// Landzungen: Felsrücken entlang der Grenzen, die die Bucht seitlich abschließen
const SPUR_W = 5;
const spur = (a0, r0, r1, a, r) => Math.hypot((a - a0) * r, Math.max(0, r0 - r, r - r1)) - SPUR_W;
const spurEast = (a, r) => spur(EAST, 192, 216, a, r);
const spurWest = (a, r) => spur(WEST, 180, 216, a, r);
// Felsgrat zwischen Kirschblütengarten und Silberzinnen
const RIDGE = 8;
const ridge = (a, r) => Math.abs((a - 3 * Q) * r - RIDGE) - RIDGE;

// Neben den Landzungen fällt der Fels außen zum Meer hin ab. Weiter weg steigt er immer höher an, das verdeckt der Nebel.
const FLANK = 0.7;
const crest = (r0, along) => r0 + 5.5 + 9 * smoothstep(70, 115, along);

export const inBay = (a) => a > WEST && a < EAST;

// Abstand zur Felswand (negativ = im Fels). inner / outer = Rand der alten Gebiete und der fernen Gebiete
export function rockDist(a, r, inner, outer) {
  if (inBay(a)) return Math.max(inner - r, Math.min(spurEast(a, r), spurWest(a, r)));
  if (a >= EAST && a < 3 * Q) {
    const top = a < EAST + FLANK ? crest(outer, (a - EAST) * r) : 1e9;
    return Math.max(inner - r, Math.min(Math.max(outer - r, r - 2 * top + outer), (3 * Q - a) * r, spurEast(a, r)));
  }
  // Silberzinnen im Westen, spiegelbildlich zum Dschungel
  if (a > 0) return Math.max(inner - r, Math.min(outer - r, ridge(a, r)));
  const top = a > WEST - FLANK ? crest(outer, (WEST - a) * r) : 1e9;
  return Math.max(inner - r, Math.min(Math.max(outer - r, r - 2 * top + outer), spurWest(a, r)));
}

// Uferlinie: leicht geschwungen, im Westen rückt sie weiter ins Land
function shoreRadius(a) {
  return 179 + 3 * Math.sin(a * 7 + 0.5) + 1.5 * Math.sin(a * 17)
    + 5 * Math.exp(-(((a - BAY_ARENA[1]) * BAY_ARENA[0] / 22) ** 2))
    + 6 * smoothstep(-1.02, -0.82, a) - 13 * smoothstep(-1.98, -2.3, a);
}
// Abstand zum Ufer (positiv = an Land), nur in der Bucht sinnvoll
export const beachDist = (a, r) => shoreRadius(a) - r;

// Abstand zum tiefen Wasser (negativ = zu tief zum Laufen, unendlich = kein Meer in der Nähe)
export function deepDist(a, r, inner, outer) {
  if (inBay(a)) return r < inner ? Infinity : shoreRadius(a) + 20 + 2 * Math.sin(a * 11 + 2) - r;
  if (a >= EAST && a < EAST + FLANK) return seaside(crest(outer, (a - EAST) * r), r);
  if (a <= WEST && a > WEST - FLANK) return seaside(crest(outer, (WEST - a) * r), r);
  return Infinity;
}
const seaside = (top, r) => (r > top ? top - r : Infinity);

// Höhe von Strand, Flachwasser und Meeresboden. dunes und bank: 0 … 1 (Rauschen)
export function beachHeight(sd, dd, water, dunes, bank) {
  let h = sd > 0
    ? water + 0.1 + 0.12 * Math.min(sd, 8) + 3.4 * dunes * smoothstep(6, 16, sd)
    : Math.max(water + 0.1 + sd * 0.07, water - 0.65) + 0.95 * bank * smoothstep(-6, -10, sd) * smoothstep(3, 7, dd);
  return h + (SEA_FLOOR - h) * smoothstep(2.6, -7, dd);
}
