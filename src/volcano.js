// Glutherz-Tal: glühender Basalt, Gipfelbrücke und Kristallgrotten.
import * as THREE from '../vendor/three.module.js';
import { BRIDGE, CRATER, FIELD, PASS_X, VALLEY, VENTS, fieldIndex, valleyEdge } from './valley.js';
import { timeUniform } from './materials.js';
import { VoxBuilder } from './voxel.js';
import { smoothstep } from './util.js';

// Das Glühen liegt direkt auf dem Gelände. So folgt die Lava auch senkrechten
// Kanten im Pixelmodus und bleibt unabhängig von der Tageszeit sichtbar.
export function patchBasalt(mat, field) {
  const tex = new THREE.DataTexture(field, FIELD.size, FIELD.size);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const compile = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => key + '-basalt';
  mat.onBeforeCompile = (shader, renderer) => {
    compile.call(mat, shader, renderer);
    shader.uniforms.uValley = { value: tex };
    shader.uniforms.uFlow = timeUniform;
    shader.vertexShader = 'varying vec3 vRock;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = position;');
    shader.fragmentShader = `
varying vec3 vRock;
uniform sampler2D uValley;
uniform float uFlow;
float basaltHash(vec2 p) {
  vec3 p3 = fract(p.xyx * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float basaltNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(basaltHash(i), basaltHash(i+vec2(1,0)), f.x),
             mix(basaltHash(i+vec2(0,1)), basaltHash(i+vec2(1,1)), f.x), f.y);
}
` + shader.fragmentShader.replace('#include <opaque_fragment>', `
if (vRock.x < ${PASS_X + 1}.0 && abs(vRock.z) < 79.0) {
  vec2 pos = vRock.xz;
  vec4 field = texture2D(uValley, (pos - vec2(${FIELD.x}.0, ${FIELD.z}.0)) / ${FIELD.size}.0);
  vec2 uv = pos + vRock.y * vec2(0.35, 0.24);
  float grain = basaltNoise(uv*3.4);
  float rock = basaltNoise(uv*0.68 + grain*0.35);
  float basalt = basaltNoise(uv * 1.56 + rock * 0.4);
  float fold = sin(uv.x*9.0 + 8.0*rock + basalt*2.0 + uv.y*1.6);
  float path = smoothstep(0.23, 0.77, field.g + 0.38*(rock-0.5));
  vec3 dark = mix(vec3(0.80, 0.73, 0.86), vec3(0.7, 0.58, 0.57), path);
  ${mat.vertexColors ? '' : 'dark *= mix(0.10, 0.26, path);'} // Heller Fels in der realistischen Grafik
  vec3 col = outgoingLight * dark * (0.38 + 0.59*rock + 0.32*grain + 0.17*basalt + 0.055*fold);
  col += vec3(0.017, 0.011, 0.018) + path * vec3(0.068, 0.043, 0.035);
  // Dünne Glutrisse, teils unter einer Kruste aus erstarrten Wellen.
  float seam = abs(rock + 0.22*grain - 0.58);
  float crack = (1.0 - smoothstep(0.006, 0.042, seam)) * smoothstep(0.48, 0.69, basaltNoise(uv*0.19));
  float heat = field.r + (grain-0.5)*0.065;
  col += vec3(1.0,0.085,0.008) * (heat*heat*1.9 + crack*(0.42+heat*2.5)*(1.0-path));
  if (heat > 0.38) {
    vec2 delta = pos - vec2(${CRATER.x}.0, ${CRATER.z}.0);
    float t = uFlow * 0.46;
    float wave = length(delta) * 1.8 - t*2.1 + 1.6*rock - vRock.y*0.8;
    // Radiale Koordinaten verhindern, dass die Strömung nach langer Spielzeit verzerrt.
    vec2 flow = vec2(length(delta) - t, uv.y + sin(uv.x*0.53)) * 0.86;
    float ripple = basaltNoise(flow*3.1+t*0.4);
    float n = basaltNoise(flow+sin(wave)*0.24) + 0.36*ripple + 0.14*sin(wave);
    float crust = smoothstep(0.62, 0.72, basaltNoise(flow*1.35+ripple*0.17)*0.63+basalt*0.37);
    vec3 glow = mix(vec3(0.72,0.012,0.001), vec3(1.25,0.21,0.002), smoothstep(0.17,0.76,n));
    glow = mix(glow, vec3(1.76,0.89,0.035), smoothstep(0.72,1.02,n));
    glow = mix(glow, vec3(0.10,0.015,0.014), crust);
    col = mix(col, glow, smoothstep(0.405,0.53,heat));
  }
  if (field.b > 0.0) {
    float wave = sin(uv.x*5.0 + uFlow + sin(uv.y*4.0)) + cos(uv.y*9.0-uFlow*1.3+grain);
    vec3 water = mix(vec3(0.04,1.25,1.25), vec3(0.003,0.41,0.54), field.b);
    water += vec3(0.36,0.9,0.8)*smoothstep(1.3,1.91,wave);
    col = mix(col, water, smoothstep(0.03,0.55,field.b));
  }
  outgoingLight = mix(outgoingLight, col, field.a);
}
#include <opaque_fragment>`);
  };
}

export function plantValley(w, add, rnd) {
  for (let j = -60; j < 60; j += 2) for (let i = -310; i < -215; i += 2) {
    const x = i + rnd() * 2, z = j + rnd() * 2;
    const edge = valleyEdge(x, z), k = fieldIndex(x, z);
    if (w.valley[k] > 84 || w.valley[k + 1] || w.valley[k + 2] || w._reserved(x, z)) continue;
    if (VENTS.some(([a, b]) => Math.hypot(x - a, z - b) < 1.4)) continue;
    const h = w.groundAt(x, z);
    if (Math.abs(z) < 6 && x > -229) continue;
    if (edge < 3) {
      // Unregelmäßige Säulen um das Tal.
      if (edge > 0 && rnd() < 0.27 && Math.abs(z) > 9) add('basalt', x, z, h - 1.2, rnd(), 1.5 + rnd() * 2.2);
    } else if (w.canStand(x, z) && Math.hypot(x - CRATER.x, z - CRATER.z) > 18) {
      if (Math.abs(w.groundAt(x - 0.6, z) - w.groundAt(x + 0.6, z)) > 1.05) continue;
      const r = rnd();
      const type = r < 0.043 ? 'charcoal' : r < 0.136 ? 'basalt' : r < 0.34 ? 'firefern' : null;
      if (type) add(type, x, z, h, rnd() * 6.28, 0.6 + rnd() * 0.7);
    }
  }
  // Gut sichtbare Büsche neben den Wegen, auch bei reduzierter Pflanzendichte.
  for (const [x, z] of [[-225, 3.8], [-240, -3.4], [-244, 10], [-261, 11], [-249, -17],
    [-259, -28], [-273, -40], [-262, 34], [-284, 20], [-295, 6], [-294, -21], [-234, -24]]) {
    if (w.canStand(x, z) && !w.onPath(x, z)) add('emberbush', x, z, w.groundAt(x, z), rnd() * 6.28, 1.1);
  }
}

// Der Steinbogen lässt die volle Breite des Spiralpfads frei.
function passBridge(w) {
  const b = new VoxBuilder('voxel'), light = new VoxBuilder('voxel');
  const { east, west, halfWidth, y } = BRIDGE;
  for (let x = west; x < east; x++) {
    const rise = Math.min(east - x - 1, x - west);
    const depth = 0.65 + Math.max(0, 6 - rise) ** 2 * 0.15;
    b.box(x + 0.5, y - depth, 0, 1, depth, halfWidth * 2, x % 2 ? 0x665260 : 0x75616a);
    for (const s of [-1, 1]) {
      const z = s * halfWidth;
      b.box(x + 0.5, y, z, 1, 0.3, 0.55, 0x423742);
      light.box(x + 0.5, y + 0.3, z, 1, 0.06, 0.32, 0xff772c);
      if (x % 3 === 0) {
        b.box(x + 0.5, y + 0.3, z, 0.68, 0.88, 0.68, 0x554650);
        b.box(x + 0.5, y + 1.18, z, 0.82, 0.18, 0.82, 0x302a3b);
        light.box(x + 0.5, y + 1.36, z, 0.44, 0.38, 0.44, 0xffaf39);
      }
    }
  }
  const m = new THREE.Mesh(b.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.castShadow = m.receiveShadow = true;
  w.group.add(m, new THREE.Mesh(light.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
}

function crystals(w) {
  const geo = new THREE.CylinderGeometry(0.16, 0.32, 1, 5, 1);
  const pts = geo.attributes.position;
  // Die obere Kappe zu einer facettierten Spitze ausziehen.
  for (let i = 0; i < pts.count; i++) {
    if (pts.getY(i) > 0 && Math.hypot(pts.getX(i), pts.getZ(i)) < 0.01) pts.setY(i, 0.83);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.19, flatShading: true, emissive: 0x08777e, emissiveIntensity: 0.7 });
  const gems = [];
  for (const c of w.caves) {
    if (c.biome !== VALLEY) continue;
    for (const [u, v, size] of [[-3.8, 1.2, 1.7], [3.4, 1.7, 1.55], [-5.1, 4.7, 1.05], [-3.6, 7.1, 0.7], [2.4, 3.3, 0.62]]) {
      const x = c.x + u * c.fwdZ + v * c.fwdX, z = c.z - u * c.fwdX + v * c.fwdZ;
      for (let i = -1; i <= 1; i++) {
        const h = size * (i === 0 ? 1.35 : i < 0 ? 0.75 : 0.54);
        const o = new THREE.Object3D();
        o.position.set(x + i * c.fwdZ * 0.48, w.groundAt(x, z) + h * 0.34, z - i * c.fwdX * 0.48);
        o.rotation.set(0.1, c.rot, -i * 0.49, 'YXZ');
        o.scale.set(size, h, size);
        o.updateMatrix();
        gems.push([o.matrix, i === 0 ? 0x45fff0 : i < 0 ? 0x789eff : 0xc3fffb]);
      }
    }
  }
  const im = new THREE.InstancedMesh(geo, mat, gems.length);
  gems.forEach(([m, color], i) => { im.setMatrixAt(i, m); im.setColorAt(i, new THREE.Color(color)); });
  w.group.add(im);
  w.crystalMaterial = mat;
}

// Weicher Lichtschein im Rauch über dem Krater, auch ohne Nachbearbeitung.
function plume(w) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d'), grad = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.45, 'rgba(255,255,255,.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 96, 96);
  const map = new THREE.CanvasTexture(canvas);
  const puffs = new THREE.Group();
  for (let i = 0; i < 15; i++) {
    const mat = new THREE.SpriteMaterial({ map, color: i ? 0x513642 : 0xff590a, transparent: true, depthWrite: false,
      blending: i ? THREE.NormalBlending : THREE.AdditiveBlending });
    const m = new THREE.Sprite(mat);
    puffs.add(m);
  }
  w.group.add(puffs);
  return (time, cam) => {
    puffs.visible = cam.x < -148;
    if (!puffs.visible) return;
    w.crystalMaterial.emissiveIntensity = 0.8 + 0.28 * Math.sin(time * 1.75);
    puffs.children.forEach((m, i) => {
      const t = i ? (time * 0.085 + i / 14) % 1 : 0;
      m.position.set(CRATER.x + 14 * t * t + 3 * Math.sin(i * 19 + t * 7), CRATER.y + 1 + t * 26, CRATER.z + 4 * Math.cos(i * 11 + t * 5));
      m.scale.setScalar(i ? 9 + t * 13 : 26 + Math.sin(time * 2) * 2);
      m.material.opacity = i ? 0.55 * Math.sin(Math.PI * t) : 0.78;
    });
  };
}

export function buildValley(w) {
  passBridge(w);
  crystals(w);
  w.updatePlume = plume(w);
}

export function volcanicEffects(game, dt, inValley) {
  const { world: w, time, fx, player, audio } = game;
  const p = player.pos;
  if (Math.random() < dt * (w.low ? 9 : 22)) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 5;
    fx.spawn(CRATER.x + Math.cos(a) * r, CRATER.y, CRATER.z + Math.sin(a) * r,
      { color: Math.random() < 0.5 ? 0xff6515 : 0xffca49, spread: 10, vy: 12 + Math.random() * 9, gravity: 5, size: 0.34, life: 2 });
  }
  if (!inValley) return;
  const rest = w.caves.some((c) => c.biome === VALLEY && Math.hypot(c.x - p.x, c.z - p.z) < 9);
  if (rest) {
    if (Math.random() < dt * 5) fx.spawn(p.x + Math.random() * 8 - 4, p.y + Math.random() * 2, p.z + Math.random() * 8 - 4,
      { color: 0x7afff9, spread: 0.3, vy: 0.6, gravity: -0.15, size: 0.06, life: 2.6 });
    return;
  }
  if (time % 3.8 < dt) audio.play('volcano');
  if (Math.random() < dt * (w.low ? 14 : 27)) {
    const ember = Math.random() < 0.14;
    fx.spawn(p.x + Math.random() * 20 - 10, p.y + 2 + Math.random() * 5, p.z + Math.random() * 20 - 10,
      { color: ember ? 0xff9a32 : 0xc7b8ac, vx: 1.5, vy: -0.7, vz: 0.4, gravity: 1.6, size: ember ? 0.06 : 0.085, life: 5 });
  }
  for (const [x, z] of VENTS) {
    const d = Math.hypot(x - p.x, z - p.z);
    const phase = (time + Math.abs(x * 0.4 + z)) % 5;
    if (d > 30 || phase > 1.4) continue;
    if (phase < dt && d < 8) audio.play('steam');
    if (Math.random() < dt * 14) fx.spawn(x, w.groundAt(x, z), z,
      { color: 0xd7caca, spread: 0.85, vy: 2.5 + Math.random(), gravity: -0.75, size: 0.08 + 0.17 * smoothstep(0, 1, phase), life: 1.4 });
  }
}
