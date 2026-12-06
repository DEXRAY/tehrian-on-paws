// Partikel, schwebende Texte, Markierungen über Tieren, Boden-Warnzeichen.
import * as THREE from '../vendor/three.module.js';

const MAX = 600;

export class Particles {
  constructor(scene) {
    const g = new THREE.BoxGeometry(1, 1, 1);
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(g, this.mat, MAX);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.p = [];
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.c = new THREE.Color();
  }

  spawn(x, y, z, opts = {}) {
    if (this.p.length >= MAX) this.p.shift();
    this.p.push({
      x, y, z,
      vx: opts.vx ?? (Math.random() - 0.5) * (opts.spread ?? 3),
      vy: opts.vy ?? Math.random() * (opts.up ?? 3),
      vz: opts.vz ?? (Math.random() - 0.5) * (opts.spread ?? 3),
      g: opts.gravity ?? 6,
      life: opts.life ?? 0.8,
      max: opts.life ?? 0.8,
      size: opts.size ?? 0.15,
      color: opts.color ?? 0xffffff,
      spin: Math.random() * 6,
    });
  }

  burst(x, y, z, n, opts = {}) {
    const cols = opts.colors || [opts.color ?? 0xffffff];
    for (let i = 0; i < n; i++) this.spawn(x, y, z, { ...opts, color: cols[i % cols.length] });
  }

  // Sternchenwolke, wenn ein Tier gefangen wird
  poof(x, y, z, scale = 1) {
    this.burst(x, y, z, Math.round(16 * scale), { colors: [0xffffff, 0xfff3a0, 0xffd6f0, 0xd6f0ff], spread: 5 * scale, up: 4, gravity: 2, life: 0.9, size: 0.22 * scale });
  }

  update(dt) {
    let n = 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const p = this.p[i];
      p.life -= dt;
      if (p.life <= 0) { this.p.splice(i, 1); continue; }
      p.vy -= p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vx *= 1 - dt * 1.5; p.vz *= 1 - dt * 1.5;
      p.spin += dt * 4;
    }
    for (const p of this.p) {
      const s = p.size * Math.min(1, (p.life / p.max) * 2);
      this.q.setFromEuler(new THREE.Euler(p.spin, p.spin * 0.7, 0));
      this.m4.compose(new THREE.Vector3(p.x, p.y, p.z), this.q, new THREE.Vector3(s, s, s));
      this.mesh.setMatrixAt(n, this.m4);
      this.c.setHex(p.color);
      this.mesh.setColorAt(n, this.c);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

// HTML-Overlay für Texte und Markierungen
export class Overlay {
  constructor(container, camera) {
    this.el = container;
    this.camera = camera;
    this.floaters = [];
    this.markers = new Set();
    this.v = new THREE.Vector3();
  }

  project(x, y, z) {
    this.v.set(x, y, z).project(this.camera);
    if (this.v.z > 1) return null;
    return { x: (this.v.x * 0.5 + 0.5) * window.innerWidth, y: (-this.v.y * 0.5 + 0.5) * window.innerHeight };
  }

  float(text, x, y, z, cls = '') {
    const el = document.createElement('div');
    el.className = 'floater ' + cls;
    el.textContent = text;
    this.el.appendChild(el);
    this.floaters.push({ el, x, y, z, t: 0 });
  }

  marker(text, cls = '') {
    const el = document.createElement('div');
    el.className = 'marker ' + cls;
    el.textContent = text;
    this.el.appendChild(el);
    const m = { el, target: null, offset: 0, visible: true };
    this.markers.add(m);
    return m;
  }

  removeMarker(m) {
    if (!m) return;
    m.el.remove();
    this.markers.delete(m);
  }

  update(dt) {
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      const p = this.project(f.x, f.y + f.t * 1.2, f.z);
      if (!p || f.t > 1.3) { f.el.remove(); this.floaters.splice(i, 1); continue; }
      f.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) scale(${1 + Math.max(0, 0.3 - f.t)})`;
      f.el.style.opacity = String(Math.min(1, (1.3 - f.t) * 2));
    }
    for (const m of this.markers) {
      if (!m.target || !m.visible) { m.el.style.display = 'none'; continue; }
      const t = m.target;
      const p = this.project(t.pos.x, t.pos.y + t.rig.height + 0.5 + m.offset, t.pos.z);
      const d = this.camera.position.distanceTo(t.pos);
      if (!p || d > 45 || !t.root.visible) { m.el.style.display = 'none'; continue; }
      m.el.style.display = 'block';
      m.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    }
  }
}

// Rote Warnzeichen am Boden (Boss-Angriffe)
export class Telegraphs {
  constructor(scene) {
    this.scene = scene;
    this.mat = new THREE.MeshBasicMaterial({ color: 0xff4a6a, transparent: true, opacity: 0.4, depthWrite: false });
    this.items = [];
  }
  ring(x, y, z, radius, life) {
    const g = new THREE.RingGeometry(radius * 0.15, radius, 32);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, this.mat);
    m.position.set(x, y + 0.08, z);
    this.scene.add(m);
    const it = { m, life, max: life };
    this.items.push(it);
    return it;
  }
  line(x, y, z, heading, length, width, life) {
    const g = new THREE.PlaneGeometry(width, length);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, length / 2);
    const m = new THREE.Mesh(g, this.mat);
    m.position.set(x, y + 0.1, z);
    m.rotation.y = heading;
    this.scene.add(m);
    const it = { m, life, max: life };
    this.items.push(it);
    return it;
  }
  update(dt, time) {
    this.mat.opacity = 0.3 + Math.sin(time * 14) * 0.12;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      if (it.life <= 0) {
        this.scene.remove(it.m);
        it.m.geometry.dispose();
        this.items.splice(i, 1);
      }
    }
  }
  clear() {
    for (const it of this.items) { this.scene.remove(it.m); it.m.geometry.dispose(); }
    this.items = [];
  }
}
