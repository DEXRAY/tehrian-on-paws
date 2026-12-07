// Realistische Darstellung (Grafikstufen 4 und 5): physikalischer Himmel mit Wolken,
// Umgebungslicht aus dem Himmel, passender Dunst und Nachbearbeitung (Umgebungsverdeckung,
// Lichtschein, Farbkorrektur, Vignette, feines Filmkorn).
import * as THREE from '../vendor/three.module.js';
import { Sky } from '../vendor/jsm/objects/Sky.js';
import { EffectComposer } from '../vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from '../vendor/jsm/postprocessing/ShaderPass.js';
import { Pass } from '../vendor/jsm/postprocessing/Pass.js';
import { GTAOPass } from '../vendor/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from '../vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/jsm/postprocessing/OutputPass.js';
import { GFX } from './gfx.js';

// Nachthimmel: Sterne und Mond in den Himmels-Shader einfügen
function patchSkyShader(mat) {
  mat.uniforms.moonDir = { value: new THREE.Vector3(0, 1, 0) };
  mat.uniforms.night = { value: 0 };
  // Himmel knapp vor der Fernebene, damit er nicht am Rand abgeschnitten wird
  mat.vertexShader = mat.vertexShader.replace('gl_Position.z = gl_Position.w;', 'gl_Position.z = gl_Position.w * 0.99995;');
  mat.fragmentShader = mat.fragmentShader
    .replace('uniform float time;', `uniform float time;
uniform vec3 moonDir;
uniform float night;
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
  gl_FragColor = vec4( texColor, 1.0 );`);
  mat.needsUpdate = true;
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
    // sichtbarer Himmel: folgt der Kamera, wird zuerst und ohne Tiefe gezeichnet
    this.sky = makeSky();
    this.sky.scale.setScalar(120);
    this.sky.renderOrder = -1000;
    this.sky.frustumCulled = false;
    this.sky.material.depthTest = false;
    scene.add(this.sky);
    // eigener Himmel für das Umgebungslicht
    this.envScene = new THREE.Scene();
    this.envSky = makeSky();
    this.envSky.scale.setScalar(50);
    this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
    this.scene = scene;
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.lastEnvDir = new THREE.Vector3(0, -2, 0);
    this.envT = 0;
    // Dunstfarbe: kleiner Blick zum Horizont, einmal pro Sekunde ausgelesen
    this.fogRT = new THREE.WebGLRenderTarget(32, 8, { type: THREE.FloatType });
    this.fogCam = new THREE.PerspectiveCamera(100, 4, 0.1, 100);
    this.fogBuf = new Float32Array(32 * 8 * 4);
    this.fogColor = new THREE.Color(0x9fb8d0);
    this.fogT = 0;
  }

  // sunDir/moonDir: Richtungen (normalisiert), night 0..1
  update(dt, time, sunDir, moonDir, night) {
    this.sunDir.copy(sunDir);
    for (const s of [this.sky, this.envSky]) {
      const u = s.material.uniforms;
      u.sunPosition.value.copy(sunDir);
      u.moonDir.value.copy(moonDir);
      u.night.value = night;
      u.time.value = time * 60;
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
      this.fogT = GFX.lite ? 2.5 : 0.8;
      this._sampleFog();
    }
  }

  _sampleFog() {
    const r = this.renderer;
    const cam = this.fogCam;
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    dir.y = 0;
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1);
    dir.normalize();
    cam.position.set(0, 0, 0);
    cam.lookAt(dir.x, 0.16, dir.z);
    cam.updateMatrixWorld();
    const prev = r.getRenderTarget();
    const prevTone = r.toneMapping;
    r.setRenderTarget(this.fogRT);
    r.render(this.envScene, cam);
    r.readRenderTargetPixels(this.fogRT, 0, 0, 32, 8, this.fogBuf);
    r.setRenderTarget(prev);
    r.toneMapping = prevTone;
    // Bildmitte = knapp über dem Horizont (Zeile 0 ist unten)
    let cr = 0, cg = 0, cb = 0, n = 0;
    for (let y = 3; y <= 4; y++) {
      for (let x = 0; x < 32; x++) {
        const i = (y * 32 + x) * 4;
        cr += this.fogBuf[i]; cg += this.fogBuf[i + 1]; cb += this.fogBuf[i + 2]; n++;
      }
    }
    if (n && isFinite(cr)) this.fogColor.setRGB(cr / n, cg / n, cb / n, THREE.LinearSRGBColorSpace);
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

// Übernimmt nach dem Szenenbild dessen Tiefe für die Umgebungsverdeckung
class DepthHandoff extends Pass {
  constructor(gtao) {
    super();
    this.gtao = gtao;
    this.needsSwap = false;
  }
  render(renderer, writeBuffer, readBuffer) {
    const d = readBuffer.depthTexture;
    this.gtao.gtaoMaterial.uniforms.tDepth.value = d;
    this.gtao.pdMaterial.uniforms.tDepth.value = d;
    this.gtao.depthTexture = d;
  }
}

export class RealPost {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthTexture: new THREE.DepthTexture(size.x, size.y),
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    if (GFX.ao) {
      this.gtao = new GTAOPass(scene, camera, size.x, size.y, { depthTexture: rt.depthTexture });
      this.gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1.0 });
      this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.gtao.blendIntensity = 0.85;
      this.composer.addPass(new DepthHandoff(this.gtao));
      this.composer.addPass(this.gtao);
    }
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
