// Das Meer am Muschelstrand: Meeresboden, Brandung und kreisende Möwen.
import * as THREE from '../vendor/three.module.js';
import { GFX } from './gfx.js';
import { WATER_Y, borders, bayPoint } from './world.js';
import { EAST, WEST, SEA_FLOOR, beachDist } from './coast.js';

const WAVES = 3; // Schaumstreifen, die nacheinander auf den Strand laufen
const WAVE_TIME = 7; // Sekunden vom Auftauchen bis zum Auslaufen

export class Shore {
  constructor(world) {
    this.group = new THREE.Group();
    world.group.add(this.group);
    this._buildSeabed();
    this.waves = [];
    // Ab der weichen Grafik zeichnet das Wasser den Schaum selbst (siehe World._buildWater)
    if (!GFX.pbr) this._buildWaves();
    this._buildGulls();
  }

  // Dunkler Meeresboden jenseits des Geländes, damit das Wasser bis zum Horizont tief aussieht
  _buildSeabed() {
    const from = WEST - 0.8, to = EAST + 0.8;
    const g = new THREE.RingGeometry(150, 430, 48, 1, from, to - from).rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x1a4a72 }));
    m.position.y = SEA_FLOOR - 0.05;
    this.group.add(m);
  }

  _buildWaves() {
    const n = 160, pos = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const a = WEST + 0.05 + (i / n) * (EAST - WEST - 0.1), R = beachDist(a, 0);
      const w = 0.22 + 0.2 * Math.abs(Math.sin(i * 0.9)) + 0.12 * Math.sin(i * 2.3);
      for (const r of [R + 2.6 - w, R + 2.6 + w]) { const [x, z] = bayPoint(a, r); pos.push(x, 0, z); }
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    for (let k = 0; k < WAVES; k++) {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      m.position.y = WATER_Y - 0.06 + k * 0.004;
      m.renderOrder = 2;
      this.group.add(m);
      this.waves.push(m);
    }
  }

  _buildGulls() {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const tri = (list) => {
      const g = new THREE.BufferGeometry(), c = new THREE.Color(), col = [];
      for (const [, hex] of list) for (let i = 0; i < 3; i++) col.push(...c.setHex(hex).toArray());
      g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([p]) => p), 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    };
    const W = 0xf8fbff, G = 0xaab6c4, B = 0x30363e, O = 0xffb42a;
    const body = tri([[[0, 0.1, 0.5, -0.13, 0, 0, 0.13, 0, 0], W], [[0, 0, -0.6, 0.13, 0, 0, -0.13, 0, 0], W], [[0, -0.12, 0, 0, 0.1, 0.5, 0, 0, -0.6], W], [[0, 0.1, 0.66, -0.05, 0.08, 0.48, 0.05, 0.08, 0.48], O]]);
    const wing = tri([[[0, 0, 0.18, 0, 0, -0.2, 0.62, 0.1, -0.06], G], [[0, 0, 0.18, 0.62, 0.1, 0.16, 0.62, 0.1, -0.06], W], [[0.62, 0.1, 0.16, 0.62, 0.1, -0.06, 1.05, 0.03, -0.16], G], [[1.05, 0.03, -0.16, 0.86, 0.06, 0.02, 1.25, 0, -0.26], B]]);
    this.gulls = [[-1.15, 178, 13, 12], [-1.5, 186, 17, 15], [-1.62, 172, 10, 17], [-1.95, 180, 15, 13], [-2.15, 172, 12, 16]].map(([a, r, radius, height], i) => {
      const [x, z] = bayPoint(a, r), g = new THREE.Group();
      g.add(new THREE.Mesh(body, mat));
      const wings = [1, -1].map((s) => {
        const w = new THREE.Mesh(wing, mat);
        w.scale.x = s;
        g.add(w);
        return w;
      });
      this.group.add(g);
      return { g, wings, x, z, radius, height, turn: i % 2 ? 1 : -1, t: i * 2.7 };
    });
  }

  // Wie nah ist die Brandung? 0 … 1, schwillt mit den Wellen an und ab
  surf(x, z, time) {
    const { shore } = borders(x, z);
    return Math.max(0, 1 - Math.abs(shore + 3) / 38) * (0.75 + 0.25 * Math.sin(time * 0.9));
  }

  update(dt, time, cam) {
    // Weit weg vom Strand gibt es nichts zu bewegen
    this.group.visible = !cam || cam.z > 20;
    if (!this.group.visible) return;
    this.waves.forEach((m, k) => {
      const t = (time / WAVE_TIME + k / WAVES) % 1;
      m.scale.setScalar(1 + (6.5 * (1 - t) - 0.4) / 180);
      m.scale.y = 1;
      m.material.opacity = 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.8;
    });
    for (const o of this.gulls) {
      const a = o.t + time * o.turn * 5 / o.radius;
      o.g.position.set(o.x + Math.cos(a) * o.radius, o.height + Math.sin(time * 0.4 + o.t) * 1.5, o.z + Math.sin(a) * o.radius);
      o.g.rotation.set(0, -a + (o.turn > 0 ? 0 : Math.PI), 0);
      o.g.rotateZ(-o.turn * 0.35);
      // meist gleiten, ab und zu ein paar Flügelschläge
      const flap = Math.sin(time * 0.7 + o.t * 3) > 0.35 ? Math.sin(time * 9 + o.t) * 0.45 : 0.12;
      o.wings[0].rotation.z = flap;
      o.wings[1].rotation.z = -flap;
    }
  }
}
