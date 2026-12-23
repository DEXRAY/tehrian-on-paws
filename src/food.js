// Fallengelassene Beute: Schinken am Knochen, Keule oder Steak, schwebend über einem goldenen Lichtkreis.
import * as THREE from '../vendor/three.module.js';
import { GFX } from './gfx.js';
import { sharedMaterial } from './materials.js';

const BONE = 0xfff3dc, FAT = 0xffdcb8, MEAT = 0xc8442f, ROAST = 0xb4552a, CRUST = 0x8a3a1c, SHINE = 0xd9773c;

// Drehkörper um die y-Achse. rows: [Radius, Höhe, Farbe, Glanz]
function turned(rows, matrix) {
  const seg = GFX.smooth ? 18 : 7;
  const pos = [], col = [], gloss = [], idx = [];
  const c = new THREE.Color();
  for (const [r, y, color, shine = 0] of rows) {
    c.set(color);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      col.push(c.r, c.g, c.b);
      gloss.push(shine);
    }
  }
  const w = seg + 1;
  for (let j = 0; j < rows.length - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const v = j * w + i;
      idx.push(v, v + w, v + 1, v + 1, v + w, v + w + 1);
    }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('gloss', new THREE.Float32BufferAttribute(gloss, 1));
  g.setIndex(idx);
  if (!GFX.smooth) g = g.toNonIndexed(); // kantig, passend zur Klötzchengrafik
  if (matrix) g.applyMatrix4(matrix);
  g.computeVertexNormals();
  if (GFX.smooth) {
    // Naht des Drehkörpers glätten
    const n = g.attributes.normal;
    for (let j = 0; j < rows.length; j++) {
      const p = j * w, q = p + seg;
      const v = new THREE.Vector3(n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)).normalize();
      n.setXYZ(p, v.x, v.y, v.z);
      n.setXYZ(q, v.x, v.y, v.z);
    }
  }
  return g;
}

function merge(parts) {
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['gloss', 1]]) {
    out.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap((g) => [...g.attributes[name].array]), size));
  }
  const idx = [];
  let base = 0;
  for (const g of parts) {
    const n = g.attributes.position.count;
    if (g.index) for (const i of g.index.array) idx.push(base + i);
    else for (let i = 0; i < n; i++) idx.push(base + i);
    base += n;
  }
  out.setIndex(idx);
  return out;
}

const at = (x, y, z, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(sx, sy, sz));

// Kugel als Drehkörper
function ball(r, color, matrix, shine = 0) {
  const rows = [];
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI; rows.push([Math.sin(a) * r, -Math.cos(a) * r, color, shine]); }
  return turned(rows, matrix);
}

// Knochenende: zwei Knubbel nebeneinander
const knob = (y) => [ball(0.095, BONE, at(-0.065, y, 0)), ball(0.095, BONE, at(0.065, y, 0))];
const shaft = (y0, y1) => turned([[0.055, y0, BONE], [0.055, y1, BONE]]);

function ham() {
  return merge([
    shaft(-0.52, 0.52), ...knob(0.55), ...knob(-0.55),
    turned([[0.05, -0.36, FAT], [0.16, -0.36, FAT], [0.2, -0.33, CRUST, 0.5], [0.29, -0.2, ROAST, 0.8], [0.33, -0.03, SHINE, 0.8],
      [0.32, 0.12, ROAST, 0.8], [0.24, 0.29, CRUST, 0.5], [0.18, 0.35, FAT], [0.05, 0.36, MEAT]]),
  ]);
}

function drumstick() {
  return merge([
    shaft(-0.6, 0), ...knob(-0.62),
    turned([[0.055, -0.32, FAT], [0.09, -0.32, FAT], [0.12, -0.26, CRUST, 0.5], [0.2, -0.08, ROAST, 0.8], [0.3, 0.12, SHINE, 0.8],
      [0.34, 0.28, SHINE, 0.8], [0.3, 0.42, ROAST, 0.8], [0.17, 0.52, CRUST, 0.6], [0, 0.55, CRUST, 0.6]]),
  ]);
}

function steak() {
  // Flache, ovale Scheibe mit Fettrand und Knochen in der Mitte, beide Seiten gleich
  const side = [[0.33, 0.085, FAT, 0.3], [0.32, 0.1, MEAT, 0.6], [0.2, 0.11, 0xd95a44, 0.6], [0.1, 0.11, MEAT, 0.6], [0.09, 0.125, BONE], [0.045, 0.125, BONE], [0.04, 0.1, 0xd9a07a], [0, 0.1, 0xd9a07a]];
  const rows = [...side.map(([r, y, c, g]) => [r, -y, c, g]).reverse(), [0.4, -0.07, FAT, 0.3], [0.43, 0, FAT, 0.3], [0.4, 0.07, FAT, 0.3], ...side];
  const parts = [turned(rows, at(0, 0, 0, Math.PI / 2, 0, 1.15, 1, 0.92))];
  return merge(parts);
}

const TILT = [0.7, -0.6, 0.25];
let kinds = null, glowGeo = null, glowMat = null;

function prepare() {
  kinds = [ham(), drumstick(), steak()];
  kinds.forEach((g, i) => { g.applyMatrix4(at(0, 0, 0, 0, TILT[i])); g.computeBoundingSphere(); });
  // Lichtkreis am Boden: weicher Schein mit hellem Ring
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [t, a] of [[0, 0.55], [0.5, 0.28], [0.68, 0.22], [0.75, 0.85], [0.82, 0.22], [1, 0]]) g.addColorStop(t, `rgba(255,214,102,${a})`);
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  glowGeo = new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2);
  glowMat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

// Die Sorte hängt an der Kennung, damit alle Mitspieler dasselbe Stück sehen
export function createFood(id) {
  if (!kinds) prepare();
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const root = new THREE.Group();
  const meat = new THREE.Mesh(kinds[h % kinds.length], sharedMaterial);
  meat.castShadow = true;
  meat.rotation.y = h % 7;
  root.add(meat, new THREE.Mesh(glowGeo, glowMat));
  root.userData.phase = h % 63 / 10;
  return root;
}

export function animateFood(f, time, dt) {
  const [meat, glow] = f.mesh.children, phase = f.mesh.userData.phase;
  f.mesh.position.set(f.x, f.y, f.z);
  meat.position.y = 0.72 + Math.sin(time * 2.6 + phase) * 0.08;
  meat.rotation.y += dt * 1.4;
  meat.scale.setScalar(Math.min(1, 0.3 + f.t * 3)); // ploppt beim Fallenlassen auf
  glow.visible = f.vy === 0; // erst nach der Landung
  glow.position.y = 0.07;
  glow.scale.setScalar(1 + Math.sin(time * 3.2 + phase) * 0.07);
}
