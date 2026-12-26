// Wehendes Grasmeer rund um den Spieler (nur in den weichen Grafikstufen).
// Die Halme liegen in einem Raster, das mit dem Spieler „mitwandert“. Höhe und Farbe
// kommen aus Texturen des Geländes, damit alles auf der Grafikkarte passiert.
import * as THREE from '../vendor/three.module.js';
import { EXT, WEST_EXT, N, ROWS } from './world.js';
import { timeUniform } from './materials.js';

export class GrassField {
  constructor(scene, world, count, radius) {
    this.center = new THREE.Vector3();
    this.uniforms = {
      uTime: timeUniform,
      uCenter: { value: new THREE.Vector3() },
      uPush: { value: new THREE.Vector3(0, -100, 0) },
      uR: { value: radius },
      uHeight: { value: null },
      uColor: { value: null },
    };
    this._makeTextures(world);

    // Ein Halm: schmaler, nach oben spitz zulaufender Streifen (3 Abschnitte)
    const blade = new THREE.BufferGeometry();
    const segs = 3, W = 0.07;
    const p = [], hgt = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const w = W * (1 - t * 0.85);
      if (i < segs) { p.push(-w, t, 0, w, t, 0); hgt.push(t, t); } else { p.push(0, 1, 0); hgt.push(1); }
    }
    const idx = [];
    for (let i = 0; i < segs - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const a = (segs - 1) * 2; idx.push(a, a + 1, a + 2);
    blade.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    blade.setAttribute('hgt', new THREE.Float32BufferAttribute(hgt, 1));
    blade.setIndex(idx);

    const geo = new THREE.InstancedBufferGeometry();
    geo.index = blade.index;
    geo.attributes.position = blade.attributes.position;
    geo.attributes.hgt = blade.attributes.hgt;
    const offs = new Float32Array(count * 4);
    const R = radius;
    for (let i = 0; i < count; i++) {
      offs[i * 4] = (Math.random() * 2 - 1) * R;
      offs[i * 4 + 1] = (Math.random() * 2 - 1) * R;
      offs[i * 4 + 2] = Math.random(); // Zufall für Größe/Dichte
      offs[i * 4 + 3] = Math.random() * Math.PI * 2; // Drehung
    }
    geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(offs, 4));
    geo.instanceCount = count;
    this.count = count;

    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
attribute vec4 aOff;
attribute float hgt;
uniform float uTime;
uniform vec3 uCenter;
uniform vec3 uPush;
uniform float uR;
uniform sampler2D uHeight;
uniform sampler2D uColor;
varying vec3 vGrassCol;
const vec2 EXT = vec2(${WEST_EXT}.0, ${EXT}.0);
const vec2 NT = vec2(${N}.0, ${ROWS}.0);`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', `
  // Halm wandert mit dem Spieler mit (Raster wiederholt sich alle 2R)
  vec2 wp = uCenter.xz + mod(aOff.xy - uCenter.xz + uR, 2.0 * uR) - uR;
  vec4 tc = texture2D(uColor, (wp + EXT) / NT);
  float dist = length(wp - uCenter.xz);
  float keep = step(aOff.z, tc.a) * smoothstep(uR, uR * 0.72, dist);
  float hgtS = (0.32 + aOff.z * 0.42) * keep;
  float gh = texture2D(uHeight, (wp + EXT + 0.5) / (NT + 1.0)).r;
  float c = cos(aOff.w), s = sin(aOff.w);
  vec3 transformed = vec3(position.x * c, position.y * hgtS, position.x * s);
  // Wind und Wegdrücken durch Pfoten
  float bend = hgt * hgt;
  float wind = sin(uTime * 1.9 + wp.x * 0.45 + wp.y * 0.3) * 0.5 + sin(uTime * 3.1 + wp.x * 1.3) * 0.2;
  transformed.x += wind * 0.16 * bend * hgtS * 2.0;
  vec2 away = wp - uPush.xz;
  float pd = length(away);
  if (pd < 0.9 && pd > 0.001) transformed.xz += normalize(away) * (0.9 - pd) * 0.55 * bend;
  transformed += vec3(wp.x, gh - 0.02, wp.y);
  vGrassCol = tc.rgb * mix(0.62, 1.18, hgt) + vec3(0.03, 0.035, 0.0) * hgt;`)
        .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);\ngl_Position = projectionMatrix * mvPosition;')
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.0);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGrassCol;')
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vGrassCol, 1.0 );');
    };
    mat.customProgramCacheKey = () => 'grassfield';
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
  }

  _makeTextures(world) {
    // Höhen (Ecken) als Halbfließkomma-Textur, weich interpoliert
    const M = N + 1;
    const hd = new Uint16Array(M * (ROWS + 1));
    for (let k = 0; k < M * (ROWS + 1); k++) hd[k] = THREE.DataUtils.toHalfFloat(world.cornerH[k]);
    const ht = new THREE.DataTexture(hd, M, ROWS + 1, THREE.RedFormat, THREE.HalfFloatType);
    ht.magFilter = ht.minFilter = THREE.LinearFilter;
    ht.needsUpdate = true;
    // Farbe + Dichte pro Feld
    const cd = new Uint8Array(N * ROWS * 4);
    const c = new THREE.Color();
    for (let k = 0; k < N * ROWS; k++) {
      c.setHex(world.colors[k]);
      // gespeichert in sRGB, im Shader wie eine Farbe verwendet
      cd[k * 4] = Math.round(Math.min(1, c.r) * 255);
      cd[k * 4 + 1] = Math.round(Math.min(1, c.g) * 255);
      cd[k * 4 + 2] = Math.round(Math.min(1, c.b) * 255);
      cd[k * 4 + 3] = world.dens[k];
    }
    const ct = new THREE.DataTexture(cd, N, ROWS, THREE.RGBAFormat);
    ct.magFilter = ct.minFilter = THREE.LinearFilter;
    ct.needsUpdate = true;
    this.uniforms.uHeight.value = ht;
    this.uniforms.uColor.value = ct;
  }

  update(center, pushPos) {
    this.uniforms.uCenter.value.copy(center);
    if (pushPos) this.uniforms.uPush.value.copy(pushPos);
  }

  // Halme verringern (Leistungsregler). false = nichts mehr zu sparen
  thin(k) {
    const n = Math.floor(this.count * k);
    if (n < 2000) return false;
    this.count = this.mesh.geometry.instanceCount = n;
    return true;
  }
}
