// Realistische Darstellung (Grafikstufen 4 und 5): physikalischer Himmel mit Wolken,
// Umgebungslicht aus dem Himmel, passender Dunst und Nachbearbeitung (Umgebungsverdeckung,
// Lichtschein, Farbkorrektur, Vignette, feines Filmkorn).
import * as THREE from '../vendor/three.module.js';
import { Sky } from '../vendor/jsm/objects/Sky.js';
import { EffectComposer } from '../vendor/jsm/postprocessing/EffectComposer.js';
import { ShaderPass } from '../vendor/jsm/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from '../vendor/jsm/postprocessing/Pass.js';
import { GTAOPass } from '../vendor/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from '../vendor/jsm/postprocessing/UnrealBloomPass.js';
import { CopyShader } from '../vendor/jsm/shaders/CopyShader.js';
import { OutputPass } from '../vendor/jsm/postprocessing/OutputPass.js';
import { GFX } from './gfx.js';

// Nachthimmel: Sterne und Mond in den Himmels-Shader einfügen
function patchSkyShader(mat) {
  mat.uniforms.moonDir = { value: new THREE.Vector3(0, 1, 0) };
  mat.uniforms.heat = { value: 0 };
  mat.uniforms.night = { value: 0 };
  // Himmel knapp vor der Fernebene, damit er nicht am Rand abgeschnitten wird
  mat.vertexShader = mat.vertexShader.replace('gl_Position.z = gl_Position.w;', 'gl_Position.z = gl_Position.w * 0.999999;');
  mat.fragmentShader = mat.fragmentShader
    .replace('uniform float time;', `uniform float time;
uniform vec3 moonDir;
uniform float night;
uniform float heat;
float starHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
    .replace('gl_FragColor = vec4( texColor, 1.0 );', `
  if (night > 0.0) {
    // dunkelblauer Nachthimmel, Sterne und Mond
    vec3 nd = normalize(vWorldPosition - cameraPosition);
    float up = max(nd.y, 0.0);
    texColor += night * mix(vec3(0.010, 0.014, 0.030), vec3(0.002, 0.004, 0.012), up);
    vec3 cell = floor(nd * 220.0);
    float s = starHash(cell);
    float tw = 0.6 + 0.4 * sin(time * 0.002 + s * 80.0);
    texColor += night * step(0.9975, s) * smoothstep(0.02, 0.15, nd.y) * vec3(0.9, 0.95, 1.0) * 0.5 * tw;
    float md = dot(nd, normalize(moonDir));
    texColor += night * (smoothstep(0.99955, 0.99975, md) * vec3(0.9, 0.92, 1.0) * 1.6 + pow(max(md, 0.0), 60.0) * vec3(0.05, 0.06, 0.1));
  }
  if (heat > 0.0) {
    float h = smoothstep(-0.02, 0.6, normalize(vWorldPosition - cameraPosition).y);
    vec3 orange = mix(vec3(1.0, 0.25, 0.05), vec3(0.33, 0.04, 0.025), night);
    texColor = mix(texColor, mix(orange, vec3(0.094, 0.02, 0.063), h) + texColor * 0.05, heat);
  }
  gl_FragColor = vec4( texColor, 1.0 );`);
  mat.needsUpdate = true;
}

// Himmelsfarbe in einer Richtung, wie im Himmels-Shader berechnet (ohne Sonnenscheibe und Wolken).
// Damit wird die Dunstfarbe direkt bestimmt, ohne Bilder von der Grafikkarte zurückzulesen.
const TOTAL_R = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MIE_C = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
const SKY_P = { turbidity: 3.2, rayleigh: 1.6, mie: 0.004, g: 0.82 };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export function skyRadiance(d, s, night, out) {
  const sunE = 1000 * Math.max(0, 1 - Math.exp(-((1.6110731556870734 - Math.acos(clamp(s.y, -1, 1))) / 1.5)));
  const c = 0.2 * SKY_P.turbidity * 10e-18;
  const zen = Math.acos(Math.max(0, d.y));
  const inv = 1 / (Math.cos(zen) + 0.15 * Math.pow(93.885 - (zen * 180) / Math.PI, -1.253));
  const sR = 8.4e3 * inv, sM = 1.25e3 * inv;
  const cosT = d.x * s.x + d.y * s.y + d.z * s.z;
  const rPhase = 0.05968310365946075 * (1 + Math.pow(cosT * 0.5 + 0.5, 2));
  const g = SKY_P.g, g2 = g * g;
  const hg = 0.07957747154594767 * ((1 - g2) / Math.pow(1 - 2 * g * cosT + g2, 1.5));
  const k = clamp(Math.pow(1 - s.y, 5), 0, 1);
  const add = [0, 0.0003, 0.00075];
  const nightC = [0.010, 0.014, 0.030];
  for (let i = 0; i < 3; i++) {
    const bR = TOTAL_R[i] * SKY_P.rayleigh, bM = 0.434 * c * MIE_C[i] * SKY_P.mie;
    const fex = Math.exp(-(bR * sR + bM * sM));
    const bt = (bR * rPhase + bM * hg) / (bR + bM);
    let lin = Math.pow(sunE * bt * (1 - fex), 1.5);
    lin *= 1 + (Math.sqrt(Math.max(0, sunE * bt * fex)) - 1) * k;
    out[i] = (lin + 0.1 * fex) * 0.04 + add[i] + night * nightC[i];
  }
  return out;
}

function makeSky() {
  const sky = new Sky();
  const u = sky.material.uniforms;
  u.turbidity.value = 3.2;
  u.rayleigh.value = 1.6;
  u.mieCoefficient.value = 0.004;
  u.mieDirectionalG.value = 0.82;
  u.cloudCoverage.value = 0.38;
  u.cloudDensity.value = 0.45;
  u.cloudElevation.value = 0.55;
  u.cloudScale.value = 0.00022;
  u.cloudSpeed.value = 0.00004;
  patchSkyShader(sky.material);
  return sky;
}

export class RealSky {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.camera = camera;
    // sichtbarer Himmel: folgt der Kamera. Er wird zuletzt gezeichnet, damit die aufwendigen Wolken
    // nur dort berechnet werden, wo nichts davor steht.
    this.sky = makeSky();
    this.sky.scale.setScalar(120);
    this.sky.renderOrder = 1000;
    this.sky.frustumCulled = false;
    scene.add(this.sky);
    // eigener Himmel für das Umgebungslicht
    this.envScene = new THREE.Scene();
    this.envSky = makeSky();
    this.envSky.scale.setScalar(50);
    // Ohne Sonnenscheibe: das Sonnenlicht kommt von der Lichtquelle. Der winzige, extrem helle Fleck
    // ließ sonst die Helligkeit bei jeder Neuberechnung springen.
    this.envSky.material.uniforms.showSunDisc.value = 0;
    this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
    this.scene = scene;
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.lastEnvDir = new THREE.Vector3(0, -2, 0);
    this.envT = 0;
    // Dunstfarbe: Himmelsfarbe knapp über dem Horizont in Blickrichtung (direkt berechnet)
    this.fogColor = new THREE.Color(0x9fb8d0);
    this.night = 0;
    this.fogT = 0;
  }

  // sunDir/moonDir: Richtungen (normalisiert), night 0..1
  update(dt, time, sunDir, moonDir, night) {
    this.sunDir.copy(sunDir);
    this.night = night;
    for (const s of [this.sky, this.envSky]) {
      const u = s.material.uniforms;
      u.sunPosition.value.copy(sunDir);
      u.moonDir.value.copy(moonDir);
      u.night.value = night;
      u.time.value = time * 4; // Wolken ziehen gemächlich (unabhängig vom schnellen Tag-Nacht-Wechsel)
    }
    this.sky.position.copy(this.camera.position);
    // Umgebungslicht neu berechnen, wenn die Sonne weitergewandert ist
    this.envT -= dt;
    if (!this.envRT || (this.envT <= 0 && this.lastEnvDir.angleTo(sunDir) > 0.02)) {
      this.envT = GFX.lite ? 5 : 1.5;
      this.lastEnvDir.copy(sunDir);
      const old = this.envRT;
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { size: GFX.lite ? 64 : 128 });
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 0.4;
      if (old) old.dispose();
    }
    this.fogT -= dt;
    if (this.fogT <= 0) {
      this.fogT = 1;
      this._sampleFog();
    }
  }

  // Dunstfarbe: Mittel der Himmelsfarbe knapp über dem Horizont rundherum. Bewusst nicht in
  // Blickrichtung, sonst würde die Ferne beim Drehen der Kamera hell und dunkel springen.
  _sampleFog() {
    const el = 0.15, ce = Math.cos(el), se = Math.sin(el);
    const acc = [0, 0, 0], c = [0, 0, 0], d = new THREE.Vector3();
    const n = 8;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      d.set(Math.sin(a) * ce, se, Math.cos(a) * ce);
      skyRadiance(d, this.sunDir, this.night, c);
      acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
    }
    if (isFinite(acc[0] + acc[1] + acc[2])) this.fogColor.setRGB(acc[0] / n, acc[1] / n, acc[2] / n, THREE.LinearSRGBColorSpace);
  }
}

// Farbkorrektur, Vignette und feines Filmkorn (vor der Tonwertabbildung, im linearen Farbraum)
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uSat: { value: 1.1 }, uVig: { value: 0.5 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; uniform float uSat; uniform float uVig; varying vec2 vUv;
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  c.rgb = max(mix(vec3(l), c.rgb, uSat), 0.0);
  c.rgb *= vec3(1.025, 1.0, 0.965);
  vec2 d = vUv - 0.5;
  d.x *= uRes.x / uRes.y;
  c.rgb *= 1.0 - smoothstep(0.35, 1.25, length(d)) * uVig;
  float n = fract(sin(dot(floor(vUv * uRes) + fract(uTime) * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
  c.rgb *= 1.0 + (n - 0.5) * 0.03;
  gl_FragColor = c;
}`,
};

// Zeichnet die Szene mit Kantenglättung und legt die Umgebungsverdeckung darüber.
// Nur dieses eine Bild ist geglättet. Die weiteren Schritte sind Vollbilder ohne Kanten.
class ScenePass extends Pass {
  constructor(scene, camera, target, gtao) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.target = target;
    this.gtao = gtao;
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: target.texture }, opacity: { value: 1 } },
      vertexShader: CopyShader.vertexShader, fragmentShader: CopyShader.fragmentShader,
      blending: THREE.NoBlending, depthTest: false, depthWrite: false,
    }));
  }

  setSize(w, h) {
    this.target.setSize(w, h);
    // Weiche Schatten in Ecken brauchen nur die halbe Auflösung (ein Viertel der Bildpunkte)
    if (this.gtao) this.gtao.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
  }

  render(renderer, writeBuffer) {
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    if (this.gtao && this.gtao.enabled) {
      this.gtao.render(renderer, writeBuffer, this.target);
    } else {
      renderer.setRenderTarget(writeBuffer);
      this.copy.render(renderer);
    }
  }
}

export class RealPost {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthTexture: new THREE.DepthTexture(size.x, size.y),
    });
    if (GFX.ao) {
      this.gtao = new GTAOPass(scene, camera, size.x, size.y, { depthTexture: target.depthTexture });
      this.gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1.0 });
      this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 3, rings: 2, samples: 12 });
      this.gtao.blendIntensity = 0.85;
    }
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.composer.addPass(new ScenePass(scene, camera, target, this.gtao));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.09, 0.35, 4.5);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.time = 0;
  }

  setSize(w, h, ratio) {
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.grade.uniforms.uRes.value.set(w * ratio, h * ratio);
  }

  render(dt) {
    this.time += dt;
    this.grade.uniforms.uTime.value = this.time;
    this.composer.render(dt);
  }
}
