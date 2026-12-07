// Baut aus vielen kleinen Quadern eine einzige Geometrie mit Vertex-Farben.
import * as THREE from '../vendor/three.module.js';
import { GFX } from './gfx.js';
import { smoothGeometry } from './smooth.js';

// Feste Seitenschattierung für den typischen Voxel-Look
const SHADE = { px: 0.84, nx: 0.84, py: 1.0, ny: 0.6, pz: 0.93, nz: 0.76 };
const tmpColor = new THREE.Color();

export class VoxBuilder {
  // profile: 'animal' | 'decor' | 'cloud' | 'voxel' (immer eckig)
  constructor(profile = 'decor') {
    this.profile = profile;
    this.tag = null; // aktuelles Etikett für neue Quader (leaf, gloss, sway, decal, eye, nose)
    this.boxes = [];
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.idx = [];
    this.vc = 0;
  }

  _quad(p0, p1, p2, p3, n, r, g, b) {
    this.pos.push(...p0, ...p1, ...p2, ...p3);
    for (let i = 0; i < 4; i++) {
      this.nor.push(n[0], n[1], n[2]);
      this.col.push(r, g, b);
    }
    const v = this.vc;
    this.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    this.vc += 4;
  }

  // Quader über Minimal- und Maximalecke
  boxMin(x0, y0, z0, x1, y1, z1, color, skip = null, tag = null) {
    this.boxes.push([x0, y0, z0, x1, y1, z1, color, tag || this.tag]);
    tmpColor.set(color);
    const { r, g, b } = tmpColor;
    const s = (k) => SHADE[k];
    if (!skip || !skip.py) this._quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], r * s('py'), g * s('py'), b * s('py'));
    if (!skip || !skip.ny) this._quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], r * s('ny'), g * s('ny'), b * s('ny'));
    if (!skip || !skip.pz) this._quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], r * s('pz'), g * s('pz'), b * s('pz'));
    if (!skip || !skip.nz) this._quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], r * s('nz'), g * s('nz'), b * s('nz'));
    if (!skip || !skip.px) this._quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], r * s('px'), g * s('px'), b * s('px'));
    if (!skip || !skip.nx) this._quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], r * s('nx'), g * s('nx'), b * s('nx'));
    return this;
  }

  // Quader: Mitte in x/z, Unterkante in y
  box(cx, y0, cz, w, h, d, color) {
    return this.boxMin(cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, color);
  }

  // Spiegelt um x=0 (für symmetrische Teile)
  boxSym(cx, y0, cz, w, h, d, color) {
    this.box(cx, y0, cz, w, h, d, color);
    this.box(-cx, y0, cz, w, h, d, color);
    return this;
  }

  geometry(scale = 1, offset = null) {
    // Weiche Grafikstufen: organische Form statt Klötzchen
    if (GFX.smooth && this.profile !== 'voxel' && this.boxes.length) {
      let step = this.profile === 'animal' || this.profile === 'realanimal' ? GFX.animalStep : this.profile === 'cloud' ? 1.5 : GFX.decorStep;
      if (this.fine) step = Math.min(step, 0.4);
      if (this.coarse) step *= 1.6;
      return smoothGeometry(this.boxes, this.profile, step, scale, offset);
    }
    const g = new THREE.BufferGeometry();
    let pos = this.pos;
    if (scale !== 1 || offset) {
      pos = pos.slice();
      const ox = offset ? offset[0] : 0, oy = offset ? offset[1] : 0, oz = offset ? offset[2] : 0;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] = (pos[i] + ox) * scale;
        pos[i + 1] = (pos[i + 1] + oy) * scale;
        pos[i + 2] = (pos[i + 2] + oz) * scale;
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

export function darken(hex, f) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return c.getHex();
}
export function mix(hexA, hexB, t) {
  const a = new THREE.Color(hexA), b = new THREE.Color(hexB);
  return a.lerp(b, t).getHex();
}
