// Durchsicht: Was zwischen Kamera und Spielfigur steht, wird weich durchsichtig.
// Bäume, Felsen, Höhlen und Hecken bekommen dafür kurz einen durchsichtigen Doppelgänger
// („Geist“), Tiere werden direkt transparent geschaltet.
import * as THREE from '../vendor/three.module.js';
import { ghostMaterials } from './materials.js';
import { GFX } from './gfx.js';

const CELL = 4;
const MAX_GHOSTS = 10;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const cellKey = (cx, cz) => (cx + 500) * 1000 + (cz + 500);

// Abstand der Sichtlinie zu einem stehenden Zylinder (x, z, r, y0..y1). true = verdeckt.
export function blocksView(ax, ay, az, bx, by, bz, x, z, r, y0, y1) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const L2 = dx * dx + dz * dz;
  let t = L2 > 1e-6 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0;
  if (t > 1) return false; // liegt hinter der Spielfigur
  if (t < 0) t = 0;
  const px = ax + dx * t, pz = az + dz * t;
  if ((x - px) ** 2 + (z - pz) ** 2 > (r + 0.35) ** 2) return false;
  const y = ay + dy * t;
  return y > y0 - 0.3 && y < y1 + 0.3;
}

// Verzeichnis aller Dinge, die die Sicht versperren können
export class OccluderGrid {
  constructor() {
    this.cells = new Map();
    this.items = [];
    this.box = new THREE.Box3();
    this.v = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.s = new THREE.Vector3();
  }

  // mesh: InstancedMesh (index = Instanz) oder Mesh (index = -1); matrix = Lage des Objekts
  add(mesh, index, matrix, minH = 1.1) {
    const geo = mesh.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    matrix.decompose(this.v, this.q, this.s);
    const sh = Math.max(this.s.x, this.s.z), sy = this.s.y;
    const h = (bb.max.y - bb.min.y) * sy;
    if (h < minH) return;
    const r = Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x), Math.abs(bb.min.z), Math.abs(bb.max.z)) * sh;
    const it = {
      id: this.items.length, mesh, index, m4: matrix.clone(),
      x: this.v.x, z: this.v.z, r, y0: this.v.y + bb.min.y * sy, y1: this.v.y + bb.max.y * sy, ghost: null, stamp: 0,
    };
    this.items.push(it);
    const c0x = Math.floor((it.x - r) / CELL), c1x = Math.floor((it.x + r) / CELL);
    const c0z = Math.floor((it.z - r) / CELL), c1z = Math.floor((it.z + r) / CELL);
    for (let a = c0x; a <= c1x; a++) {
      for (let b = c0z; b <= c1z; b++) {
        const k = cellKey(a, b);
        let arr = this.cells.get(k);
        if (!arr) { arr = []; this.cells.set(k, arr); }
        arr.push(it);
      }
    }
  }
}

export class SeeThrough {
  constructor(scene, grid) {
    this.scene = scene;
    this.grid = grid;
    this.stamp = 0;
    this.found = [];
    this.free = [];
    this.active = [];
    for (let i = 0; i < MAX_GHOSTS; i++) {
      const { depth, color } = ghostMaterials();
      const d = new THREE.Mesh(new THREE.BufferGeometry(), depth);
      const c = new THREE.Mesh(d.geometry, color);
      for (const m of [d, c]) {
        m.matrixAutoUpdate = false;
        m.frustumCulled = false;
        m.visible = false;
        scene.add(m);
      }
      c.receiveShadow = true;
      this.free.push({ d, c, u: color.userData.uSee, item: null, fade: 0, want: false, base: { depth, color }, cache: new Map() });
    }
  }

  // ax..az = Kamera, bx..bz = Spielfigur (Brusthöhe)
  update(dt, ax, ay, az, bx, by, bz) {
    const stamp = ++this.stamp;
    const found = this.found;
    found.length = 0;
    const g = this.grid;
    const c0x = Math.floor((Math.min(ax, bx) - 4) / CELL), c1x = Math.floor((Math.max(ax, bx) + 4) / CELL);
    const c0z = Math.floor((Math.min(az, bz) - 4) / CELL), c1z = Math.floor((Math.max(az, bz) + 4) / CELL);
    for (let a = c0x; a <= c1x; a++) {
      for (let b = c0z; b <= c1z; b++) {
        const arr = g.cells.get(cellKey(a, b));
        if (!arr) continue;
        for (const it of arr) {
          if (it.stamp === stamp) continue;
          it.stamp = stamp;
          if (!it.mesh.visible && !it.ghost) continue;
          if (blocksView(ax, ay, az, bx, by, bz, it.x, it.z, it.r, it.y0, it.y1)) found.push(it);
        }
      }
    }
    // die nächsten zuerst
    if (found.length > MAX_GHOSTS) {
      found.sort((p, q) => ((p.x - ax) ** 2 + (p.z - az) ** 2) - ((q.x - ax) ** 2 + (q.z - az) ** 2));
      found.length = MAX_GHOSTS;
    }
    for (const s of this.active) s.want = false;
    for (const it of found) {
      if (it.ghost) { it.ghost.want = true; continue; }
      if (!this.free.length) break;
      if (!it.mesh.visible) continue;
      this._attach(this.free.pop(), it);
    }
    // ein- und ausblenden, Reihenfolge von hinten nach vorn
    for (let i = this.active.length - 1; i >= 0; i--) {
      const s = this.active[i];
      const it = s.item;
      if (!it.mesh.visible && it.index >= 0) s.want = false;
      s.fade += ((s.want ? 1 : 0) - s.fade) * Math.min(1, dt * 9);
      if (!s.want && s.fade < 0.02) { this._detach(s); this.active.splice(i, 1); this.free.push(s); continue; }
      s.u.value = s.fade;
      s.dist = (it.x - ax) ** 2 + (it.z - az) ** 2;
      if (it.index >= 0) {
        s.c.matrix.multiplyMatrices(it.mesh.matrixWorld, it.m4);
        s.d.matrix.copy(s.c.matrix);
        s.c.matrixWorld.copy(s.c.matrix);
        s.d.matrixWorld.copy(s.c.matrix);
      }
    }
    this.active.sort((p, q) => q.dist - p.dist);
    this.active.forEach((s, i) => { s.d.renderOrder = 100 + i * 2; s.c.renderOrder = 101 + i * 2; });
  }

  _attach(s, it) {
    s.item = it;
    it.ghost = s;
    s.fade = 0;
    s.want = true;
    s.d.geometry = it.mesh.geometry;
    s.c.geometry = it.mesh.geometry;
    // passende Geister-Materialien zum Material des Objekts (realistische Pflanzen, Felsen …)
    const src = it.mesh.material;
    let pair = s.base;
    if (src && src.userData && src.userData.ghost) {
      pair = s.cache.get(src);
      if (!pair) { pair = src.userData.ghost(); s.cache.set(src, pair); }
    }
    s.d.material = pair.depth;
    s.c.material = pair.color;
    s.u = pair.color.userData.uSee;
    s.c.customDepthMaterial = it.mesh.customDepthMaterial;
    if (it.index >= 0) {
      s.c.matrix.multiplyMatrices(it.mesh.matrixWorld, it.m4);
      it.mesh.setMatrixAt(it.index, HIDDEN);
      it.mesh.instanceMatrix.needsUpdate = true;
    } else {
      it.mesh.updateMatrixWorld();
      s.c.matrix.copy(it.mesh.matrixWorld);
      it.mesh.visible = false;
    }
    s.d.matrix.copy(s.c.matrix);
    s.c.matrixWorld.copy(s.c.matrix);
    s.d.matrixWorld.copy(s.c.matrix);
    s.c.castShadow = it.mesh.castShadow;
    // Mit Umgebungsverdeckung (Stufe 5) darf der durchsichtige Baum keine Tiefe schreiben,
    // sonst wird alles dahinter abgedunkelt
    s.d.visible = !GFX.ao;
    s.c.visible = true;
    this.active.push(s);
  }

  _detach(s) {
    const it = s.item;
    if (it.index >= 0) {
      it.mesh.setMatrixAt(it.index, it.m4);
      it.mesh.instanceMatrix.needsUpdate = true;
    } else {
      it.mesh.visible = true;
    }
    it.ghost = null;
    s.item = null;
    s.d.visible = false;
    s.c.visible = false;
  }

  // Alles wieder deckend machen (z. B. im Menü)
  clear() {
    for (const s of this.active) { this._detach(s); this.free.push(s); }
    this.active.length = 0;
  }
}
