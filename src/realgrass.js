// Realistisches Gras (Grafikstufen 4 und 5): Büschel aus drei schmalen, gebogenen Halmen,
// natürliche Farben mit trockenen Halmen, Wind in Böen, Durchscheinen im Gegenlicht.
// Die Büschel liegen in einem Raster, das mit dem Spieler mitwandert (wie beim einfachen Gras).
// Es ist in Kacheln geteilt, damit nur das Gras im Blickfeld berechnet wird.
import * as THREE from '../vendor/three.module.js';
import { EXT, WEST_EXT, N, ROWS } from './world.js';
import { timeUniform } from './materials.js';

// Grundfarben je Gebiet (Wiese, Wald, Sumpf, Wüste, Schnee) und Dichte
const PAL = [0x5a7a2a, 0x46622a, 0x5a6230, 0x9c8a52, 0xa8b098];
const DENS = [1.0, 0.55, 0.85, 0.12, 0.0];
const CELLS = 8; // Kacheln pro Seite
const REACH = 1.2; // Halme ragen so weit über ihre Kachel und den Boden hinaus

const frustum = new THREE.Frustum(), viewProj = new THREE.Matrix4();

export class RealGrass {
  constructor(scene, world, count, radius) {
    this.world = world;
    this.radius = radius;
    this.uniforms = {
      uTime: timeUniform,
      uCenter: { value: new THREE.Vector3() },
      uPush: { value: new THREE.Vector3(0, -100, 0) },
      uR: { value: radius },
      uHeight: { value: null },
      uColor: { value: null },
    };
    this._makeTextures(world);

    // Ein Büschel = 3 Halme mit je 4 Abschnitten und Spitze
    const SEG = 4, BL = 3;
    const pos = [], bi = [], idx = [];
    for (let b = 0; b < BL; b++) {
      const base = pos.length / 3;
      for (let i = 0; i < SEG; i++) {
        const t = i / SEG;
        pos.push(-1, t, 0, 1, t, 0); bi.push(b, b);
      }
      pos.push(0, 1, 0); bi.push(b);
      for (let i = 0; i < SEG - 1; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const a = base + (SEG - 1) * 2; idx.push(a, a + 1, a + 2);
    }
    const position = new THREE.Float32BufferAttribute(pos, 3), blade = new THREE.Float32BufferAttribute(bi, 1);
    const index = new THREE.Uint16BufferAttribute(idx, 1);
    this.count = count;
    this.cells = [];
    const per = Math.ceil(count / (CELLS * CELLS)), size = radius * 2 / CELLS;
    for (let cz = 0; cz < CELLS; cz++) for (let cx = 0; cx < CELLS; cx++) {
      const x = (cx + 0.5) * size - radius, z = (cz + 0.5) * size - radius;
      const geo = new THREE.InstancedBufferGeometry();
      geo.setIndex(index);
      geo.setAttribute('position', position);
      geo.setAttribute('bi', blade);
      const offs = new Float32Array(per * 4);
      for (let i = 0; i < per; i++) {
        offs[i * 4] = x + (Math.random() - 0.5) * size;
        offs[i * 4 + 1] = z + (Math.random() - 0.5) * size;
        offs[i * 4 + 2] = Math.random();
        offs[i * 4 + 3] = Math.random() * Math.PI * 2;
      }
      geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(offs, 4));
      geo.instanceCount = per;
      this.cells.push({ x, z, geo, mesh: null });
    }
    this.half = size / 2;
    this.boxes = new Map(); // Höhenbereich je Kachel in der Welt

    const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, metalness: 0 });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
attribute vec4 aOff;
attribute float bi;
uniform float uTime;
uniform vec3 uCenter;
uniform vec3 uPush;
uniform float uR;
uniform sampler2D uHeight;
uniform sampler2D uColor;
varying vec3 vGrassCol;
varying float vT;
const vec2 EXT = vec2(${WEST_EXT}.0, ${EXT}.0);
const vec2 NT = vec2(${N}.0, ${ROWS}.0);
float gh11(float n) { return fract(sin(n * 127.1) * 43758.5453); }`)
        .replace('#include <beginnormal_vertex>', `
vec2 wp0 = uCenter.xz + mod(aOff.xy - uCenter.xz + uR, 2.0 * uR) - uR;
float r1 = gh11(aOff.z * 91.7 + bi * 13.1), r2 = gh11(aOff.z * 53.3 + bi * 7.7), r3 = gh11(aOff.z * 17.9 + bi * 3.3);
float ang = aOff.w + bi * 2.1 + r1 * 1.3;
vec2 wp = wp0 + vec2(cos(ang * 1.7), sin(ang * 1.7)) * (0.025 + 0.06 * r2) * min(bi, 1.0);
vec4 tc = texture2D(uColor, (wp + EXT) / NT);
float dist = length(wp - uCenter.xz);
float keep = step(aOff.z, tc.a) * smoothstep(uR, uR * 0.74, dist);
float pn = 0.5 + 0.5 * sin(wp.x * 0.31 + sin(wp.y * 0.23) * 2.0) * sin(wp.y * 0.27 + sin(wp.x * 0.19) * 2.0);
float H = (0.18 + 0.42 * r2 * r2 + 0.32 * pn) * keep;
float Wd = 0.016 + 0.014 * r3;
float t = position.y;
vT = t;
float ca = cos(ang), sa = sin(ang);
float lean = (0.12 + 0.5 * r1) * H;
float gust = sin(uTime * 0.9 + wp.x * 0.17 + wp.y * 0.11) * 0.5 + 0.5;
float wv = sin(uTime * 2.4 + wp.x * 0.9 + wp.y * 0.6 + r1 * 6.28);
vec2 windDir = vec2(0.94, 0.34);
float width = Wd * (1.0 - t * 0.88);
vec3 gp = vec3(position.x * width, t * H, t * t * lean);
gp = vec3(gp.x * ca + gp.z * sa, gp.y, -gp.x * sa + gp.z * ca);
float bend = t * t;
gp.xz += windDir * (0.05 + 0.2 * gust) * H * bend * (0.7 + 0.3 * wv);
vec2 away = wp - uPush.xz;
float pd = length(away);
if (pd < 0.9 && pd > 0.001) gp.xz += normalize(away) * (0.9 - pd) * 0.7 * bend * H;
gp.y -= bend * H * 0.12 * (0.05 + 0.2 * gust);
float gy = texture2D(uHeight, (wp + EXT + 0.5) / (NT + 1.0)).r;
vec3 base = tc.rgb * tc.rgb;
base = mix(base, vec3(0.42, 0.36, 0.16), step(0.82, r3) * 0.75);
base *= 0.7 + 0.5 * r1;
vGrassCol = base * mix(0.35, 1.1, t);
vec3 gn = vec3(position.x * 0.6, 0.35, 1.0);
vec3 objectNormal = normalize(vec3(gn.x * ca + gn.z * sa, gn.y, -gn.x * sa + gn.z * ca));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = gp + vec3(wp.x, gy - 0.03, wp.y);')
        .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);\ngl_Position = projectionMatrix * mvPosition;')
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.0);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGrassCol;\nvarying float vT;')
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vGrassCol, 1.0 );')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  // Gegenlicht scheint durch die Halme
  vec3 Ld = directionalLights[0].direction;
  float back = pow(clamp(dot(-normalize(vViewPosition), Ld), 0.0, 1.0), 3.0);
  reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * back * 0.55 * vT;
}
#endif`);
    };
    mat.customProgramCacheKey = () => 'realgrass';
    for (const cell of this.cells) {
      cell.mesh = new THREE.Mesh(cell.geo, mat);
      cell.mesh.frustumCulled = false; // siehe update()
      cell.mesh.receiveShadow = true;
      scene.add(cell.mesh);
    }
  }

  _makeTextures(world) {
    const M = N + 1;
    const hd = new Uint16Array(M * (ROWS + 1));
    for (let k = 0; k < M * (ROWS + 1); k++) hd[k] = THREE.DataUtils.toHalfFloat(world.cornerH[k]);
    const ht = new THREE.DataTexture(hd, M, ROWS + 1, THREE.RedFormat, THREE.HalfFloatType);
    ht.magFilter = ht.minFilter = THREE.LinearFilter;
    ht.needsUpdate = true;
    const pal = PAL.map((h) => new THREE.Color(h)); // linear
    const cd = new Uint8Array(N * ROWS * 4);
    for (let k = 0; k < N * ROWS; k++) {
      let r = 0, g = 0, b = 0, d = 0;
      for (let q = 0; q < 5; q++) {
        const w = world.surf[k * 8 + q];
        r += pal[q].r * w; g += pal[q].g * w; b += pal[q].b * w; d += DENS[q] * w;
      }
      // auf Pfaden, am Ufer und an Felsen kaum Gras
      d *= (1 - world.surf[k * 8 + 5] * 0.9) * (1 - world.surf[k * 8 + 6]) * (1 - world.surf[k * 8 + 7]);
      if (!world.dens[k]) d = 0;
      cd[k * 4] = Math.min(255, Math.sqrt(r) * 255); // im Shader als Farbe verwendet, leicht gestaucht gespeichert
      cd[k * 4 + 1] = Math.min(255, Math.sqrt(g) * 255);
      cd[k * 4 + 2] = Math.min(255, Math.sqrt(b) * 255);
      cd[k * 4 + 3] = Math.round(Math.min(1, d) * 255);
    }
    const ct = new THREE.DataTexture(cd, N, ROWS, THREE.RGBAFormat);
    ct.magFilter = ct.minFilter = THREE.LinearFilter;
    ct.needsUpdate = true;
    this.uniforms.uHeight.value = ht;
    this.uniforms.uColor.value = ct;
  }

  update(center, pushPos, camera) {
    this.uniforms.uCenter.value.copy(center);
    if (pushPos) this.uniforms.uPush.value.copy(pushPos);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const c of this.cells) c.mesh.visible = this._inView(c, center);
  }

  // Eine Kachel am Rand des Rasters liegt teils auf der einen, teils auf der anderen Seite.
  // Deshalb alle Stellen prüfen, an denen sie gerade stehen kann.
  _inView(cell, center) {
    const R = this.radius, h = this.half;
    const spots = (o, c) => {
      const p = c + THREE.MathUtils.euclideanModulo(o - c + R, 2 * R) - R;
      return p - c + h > R ? [p, p - 2 * R] : p - c - h < -R ? [p, p + 2 * R] : [p];
    };
    const zs = spots(cell.z, center.z);
    for (const x of spots(cell.x, center.x)) for (const z of zs) {
      const dx = Math.max(0, Math.abs(x - center.x) - h), dz = Math.max(0, Math.abs(z - center.z) - h);
      if (dx * dx + dz * dz < R * R && frustum.intersectsBox(this._box(x, z))) return true;
    }
    return false;
  }

  _box(x, z) {
    const key = Math.round(x * 4) + ',' + Math.round(z * 4);
    let box = this.boxes.get(key);
    if (!box) {
      const h = this.half;
      let lo = Infinity, hi = -Infinity;
      for (let i = -h - 1; i <= h + 1; i++) for (let j = -h - 1; j <= h + 1; j++) {
        const y = this.world.heightAt(x + i, z + j);
        lo = Math.min(lo, y); hi = Math.max(hi, y);
      }
      box = new THREE.Box3(new THREE.Vector3(x - h - REACH, lo - REACH, z - h - REACH), new THREE.Vector3(x + h + REACH, hi + REACH, z + h + REACH));
      this.boxes.set(key, box);
    }
    return box;
  }

  // Gras verringern (Leistungsregler). false = nichts mehr zu sparen
  thin(k) {
    const n = Math.floor(this.count * k);
    if (n < 2000) return false;
    this.count = n;
    for (const c of this.cells) c.geo.instanceCount = Math.ceil(n / this.cells.length);
    return true;
  }
}
