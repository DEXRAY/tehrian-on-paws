// Partikel, schwebende Texte, Markierungen über Tieren, Boden-Warnzeichen.
import * as THREE from '../vendor/three.module.js';
import { STONE_RING_RADIUS, WATER_Y } from './world.js';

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
    const f = { el, x, y, z, cls, age: 0, sleep: cls === 'sleep', t: cls === 'heavy' ? -0.9 : 0 }; // Ansagen bleiben länger stehen
    this.floaters.push(f);
    return f;
  }

  // Gleichartige Texte zusammenfassen: Solange der letzte mit demselben Schlüssel höchstens `within` Sekunden alt ist,
  // zählt er weiter, statt dass ein neuer dazukommt. text(Summe, Anzahl) liefert die Beschriftung.
  tally(key, n, text, x, y, z, cls = '', within = 1) {
    let f = this.floaters.find((o) => o.key === key && o.cls === cls && o.age < within);
    if (f) {
      Object.assign(f, { x, y, z, w: 0, sum: f.sum + n, count: f.count + 1, t: Math.min(f.t, 0.1) });
      f.el.textContent = text(f.sum, f.count);
    } else {
      f = Object.assign(this.float(text(n, 1), x, y, z, cls), { key, sum: n, count: 1 });
    }
    return f;
  }

  clear(key) {
    for (const f of this.floaters) if (f.key === key) f.el.remove();
    this.floaters = this.floaters.filter((f) => f.key !== key);
  }

  // Platz für einen Text suchen: Neue stehen an ihrem Tier, ältere rücken darüber
  place(f, p, taken) {
    if (!f.w) { f.w = f.el.offsetWidth; f.h = f.el.offsetHeight; }
    const w = f.w / 2 + 3, h = f.h / 2;
    const x = Math.max(w, Math.min(window.innerWidth - w, p.x));
    let y = Math.max(h, p.y - (f.up || 0)); // wer einmal ausgewichen ist, bleibt oben
    for (let again = true; again;) {
      again = false;
      for (const o of taken) {
        if (Math.abs(o.x - x) < o.w + w && Math.abs(o.y - y) < o.h + h - 0.01) { y = o.y - o.h - h; again = true; }
      }
    }
    taken.push({ x, y, w, h });
    f.up = Math.max(0, p.y - y);
    return { x, y };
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
    const taken = [];
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      f.age += dt;
      const p = this.project(f.x, f.y + f.t * (f.sleep ? 0.48 : 1.2), f.z);
      if (!p || f.t > 1.3) { f.el.remove(); this.floaters.splice(i, 1); continue; }
      if (f.sleep) {
        f.el.style.transform = `translate(${p.x + 10 * Math.sin(f.t * 3)}px, ${p.y}px) translate(-50%, -50%) rotate(-14deg) scale(${0.72 + f.t * 0.34})`;
        f.el.style.opacity = String(Math.sin(f.t / 1.3 * Math.PI));
        continue;
      }
      const at = this.place(f, p, taken);
      f.el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%) scale(${1 + Math.max(0, 0.15 - Math.max(0, f.t))})`;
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

// Lichtwände an beiden Seiten einer Bahn
function laneWalls(w, length) {
  const n = Math.ceil(length * 2), pos = [], uv = [], idx = [];
  for (const x of [-w / 2, w / 2]) for (let i = 0; i <= n; i++) {
    const v = pos.length / 3, z = (i / n) * length;
    pos.push(x, 0, z, x, 1.1, z);
    uv.push(0, 0, 0, 1);
    if (i < n) idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Rote Warnzeichen am Boden (Boss-Angriffe)
export class Telegraphs {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.mat = new THREE.MeshBasicMaterial({ color: 0xff4a6a, transparent: true, opacity: 0.4, depthWrite: false });
    this.items = [];
  }
  ring(x, y, z, radius, life) {
    return this.zone(x, y, z, radius, 0, 0, Math.PI, life);
  }
  // Gefahrenzone (Kreis, Kegel, Halbkreis, Außenring): heller Rand, die Füllung zeigt die Zeit bis zum Einschlag.
  // Lange angekündigte Angriffe bekommen zusätzlich eine Lichtwand am Rand.
  zones(y, list, life) {
    return list.map(([x, z, r, inner, heading, arc, w]) => this.zone(x, y, z, r, inner, heading, arc, life, w));
  }
  zone(x, y, z, radius, inner, heading, arc, life, w = 0) {
    // Breite Bahnen (Flut) gehören wie die großen Flächen zu einem Spezialangriff
    const strong = (!w || w > 3) && radius > STONE_RING_RADIUS;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uR: { value: radius }, uIn: { value: inner }, uW: { value: w }, uArc: { value: arc }, uT: { value: 0 }, uTime: { value: 0 },
        uStrong: { value: strong ? 1 : 0 }, uWall: { value: 0 }, uColor: { value: new THREE.Color(strong ? 0xff2a1a : 0xff4a5a) } },
      vertexShader: 'varying vec3 vP; void main() { vP = vec3(position.x, uv.y, position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uR, uIn, uW, uArc, uT, uTime, uStrong, uWall; uniform vec3 uColor; varying vec3 vP;
void main() {
  float d = length(vP.xz), off = abs(atan(vP.x, vP.z)), a;
  vec3 c = uColor;
  if (uWall > 0.5) {
    float h = vP.y;
    a = (1.0 - h) * (1.0 - h) * (0.25 + 0.5 * uT) * (0.8 + 0.2 * sin(uTime * 16.0));
    c = mix(c, vec3(1.0, 0.75, 0.3), 0.5 * h);
  } else {
    float edge;
    if (uW > 0.0) {
      d = vP.z;
      edge = min(min(d, uR - d), uW * 0.5 - abs(vP.x));
      if (edge < 0.0) discard;
    } else {
    if (d > uR || d < uIn) discard;
    edge = min(uR - d, uIn > 0.0 ? d - uIn : 99.0);
    if (uArc < 3.14) { float s = uArc - off; if (s < 0.0) discard; edge = min(edge, d * sin(min(s, 1.57))); }
    }
    float fill = step(d, mix(uIn, uR, uT));
    a = 0.2 + 0.24 * fill + 0.08 * sin(uTime * 14.0);
    if (uStrong > 0.5) a += 0.14 * step(0.5, fract(d * 0.7 - uTime * 1.2));
    float rim = 1.0 - smoothstep(0.08, 0.2, edge);
    a = mix(a, 0.92, rim);
    c = mix(c, vec3(1.0, 0.9, 0.6), rim * 0.6);
  }
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    const steps = strong ? Math.ceil(radius * 4) : 1;
    const plane = w ? new THREE.PlaneGeometry(w, radius, strong ? 4 : 1, strong ? radius * 2 : 1).translate(0, -radius / 2, 0) : new THREE.PlaneGeometry(radius * 2, radius * 2, steps, steps);
    const m = new THREE.Mesh(plane.rotateX(-Math.PI / 2), mat);
    m.position.set(x, y + 0.1, z);
    m.rotation.y = heading;
    if (strong) {
      const wallMat = mat.clone();
      wallMat.uniforms.uWall.value = 1;
      const wall = new THREE.Mesh(w ? laneWalls(w, radius) : new THREE.CylinderGeometry(radius, radius, 1.7, 64, 1, true, -arc, arc * 2).translate(0, 0.85, 0), wallMat);
      m.add(wall);
      // Jenseits des Steinkreises ist der Boden uneben. Warnfläche und
      // Lichtwand sollen dort weder im Hang verschwinden noch in der Luft hängen.
      const c = Math.cos(heading), s = Math.sin(heading);
      for (const mesh of [m, wall]) {
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const dx = pos.getX(i), dz = pos.getZ(i);
          const ground = this.world.groundAt(x + dx * c + dz * s, z + dz * c - dx * s);
          pos.setY(i, pos.getY(i) + Math.max(WATER_Y, ground) - y);
        }
      }
    }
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
      it.m.traverse((o) => {
        const u = o.material.uniforms;
        if (u) { u.uT.value = 1 - Math.max(0, it.life) / it.max; u.uTime.value = time % 1000; }
      });
      if (it.life <= 0) { this.drop(it); this.items.splice(i, 1); }
    }
  }
  drop(it) {
    this.scene.remove(it.m);
    it.m.traverse((o) => { o.geometry.dispose(); if (o.material !== this.mat) o.material.dispose(); });
  }
  clear() {
    for (const it of this.items) this.drop(it);
    this.items = [];
  }
}
