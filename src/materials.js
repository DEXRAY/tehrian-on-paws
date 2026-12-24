// Materialien je nach Grafikstufe, mit kleinen Shader-Ergänzungen:
// Durchsicht (was vor der Spielfigur steht, wird weich durchsichtig), Glanz (Augen, Nasen),
// Wind (Blätter, Gras), Fell, Bodendetails.
import * as THREE from '../vendor/three.module.js';
import { GFX } from './gfx.js';

export const focusUniform = { value: new THREE.Vector3(0, 0, 1) };
export const timeUniform = { value: 0 };
export const detailUniform = { value: GFX.detail || 0 };

export const NOISE_GLSL = `
float tpHash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float tpNoise3(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(tpHash13(i), tpHash13(i + vec3(1,0,0)), f.x), mix(tpHash13(i + vec3(0,1,0)), tpHash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(tpHash13(i + vec3(0,0,1)), tpHash13(i + vec3(1,0,1)), f.x), mix(tpHash13(i + vec3(0,1,1)), tpHash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float tpNoise2(vec2 p) { return tpNoise3(vec3(p, 0.37)); }
`;

// Echte Transparenz: rund um die Sichtlinie zur Spielfigur sinkt die Deckkraft weich ab.
// uSee (0..1) blendet den Effekt ein und aus. Wirkt nur, wenn das Material gerade transparent ist.
const SEE_THROUGH = `
{
  float seeA = 1.0;
  float vd = -vViewP.z;
  float fd = -uFocus.z;
  if (fd > 0.0 && vd < fd - 0.5) {
    vec2 onRay = uFocus.xy * (vd / fd);
    float rr = length(vViewP.xy - onRay);
    seeA = mix(0.2, 1.0, smoothstep(0.7, 2.4, rr));
  }
  seeA *= smoothstep(0.35, 1.3, vd);
  diffuseColor.a *= mix(1.0, seeA, uSee);
}
`;

const WIND = `
#ifdef USE_INSTANCING
  vec3 wip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#else
  vec3 wip = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
#endif
  float swy = sway * max(transformed.y, 0.0);
  transformed.x += sin(uTime * 1.6 + wip.x * 0.31 + wip.z * 0.17) * 0.045 * swy;
  transformed.z += cos(uTime * 1.25 + wip.z * 0.27 + wip.x * 0.11) * 0.035 * swy;
`;

// Silberglanz: Himmel, Horizont und Boden spiegeln sich als helle und dunkle Bänder im Fell, dazu wandert ein
// Lichtstreifen über das Tier. Verändert nur das schon berechnete Licht, damit es nachts nicht leuchtet.
// Dunkle Stellen wie Augen, Nase und Pfoten bleiben matt.
export const SHINE_GLSL = `
{
  vec3 shV = normalize(vViewPosition), shN = normalize(normal);
  vec3 shR = inverseTransformDirection(reflect(-shV, shN), viewMatrix);
  float shSky = smoothstep(-0.12, 0.1, shR.y), shUp = smoothstep(0.25, 0.95, shR.y);
  float shLine = exp(-pow((shR.y - 0.18) * 5.5, 2.0));
  float shRim = pow(1.0 - clamp(dot(shN, shV), 0.0, 1.0), 3.0);
  float shAt = dot(vViewPosition, vec3(1.5, 2.3, 0.4)); // auch auf ebenen Flächen wandern die Streifen
  float shBand = 0.5 + 0.5 * sin(shR.x * 5.0 + shR.z * 4.0 + shR.y * 7.0 + shAt * 2.2);
  float shK = 0.3 + 0.36 * shSky - 0.12 * shUp + 1.0 * shLine + 0.4 * shRim + 0.14 * shBand + 0.16 * shBand * shSky;
  float shSweep = pow(0.5 + 0.5 * sin(shR.x * 1.6 + shR.y * 2.6 + shR.z * 1.1 + shAt * 2.4 - uTime * 1.7), 26.0);
  float shW = smoothstep(0.03, 0.22, dot(diffuseColor.rgb, vec3(0.33)));
  outgoingLight *= mix(1.0, shK + shSweep * 1.1, shW);
  outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.95, 1.0, 1.09), shW);
}
`;

// Ergänzt einen Standard-Shader um die gewünschten Effekte
export function patchMaterial(mat, f) {
  const key = ['see', 'gloss', 'wind', 'fur', 'detail', 'shine'].filter((k) => f[k]).join('-') || 'plain';
  const isStd = !!mat.isMeshStandardMaterial;
  mat.customProgramCacheKey = () => key + (isStd ? '-std' : '-lam');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFocus = focusUniform;
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uDetail = detailUniform;
    if (f.see) shader.uniforms.uSee = mat.userData.uSee || (mat.userData.uSee = { value: 0 });
    let vHead = 'varying vec3 vViewP;\nuniform float uTime;\n';
    let fHead = 'varying vec3 vViewP;\nuniform vec3 uFocus;\nuniform float uTime;\nuniform float uDetail;\n';
    if (f.gloss) { vHead += 'attribute float gloss;\nvarying float vGloss;\n'; fHead += 'varying float vGloss;\n'; }
    if (f.wind) vHead += 'attribute float sway;\n';
    if (f.fur || f.detail) { vHead += 'varying vec3 vNoiseP;\n'; fHead += 'varying vec3 vNoiseP;\n' + NOISE_GLSL; }
    let vs = shader.vertexShader.replace('#include <common>', '#include <common>\n' + vHead);
    let bv = '#include <begin_vertex>\n';
    if (f.gloss) bv += 'vGloss = gloss;\n';
    if (f.wind) bv += WIND;
    if (f.fur) bv += 'vNoiseP = position;\n';
    vs = vs.replace('#include <begin_vertex>', bv);
    vs = vs.replace('#include <project_vertex>', '#include <project_vertex>\nvViewP = mvPosition.xyz;\n' + (f.detail ? 'vNoiseP = (modelMatrix * vec4(transformed, 1.0)).xyz;\n' : ''));
    let fs = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + fHead);
    if (f.see) fs = fs.replace('#include <common>', '#include <common>\nuniform float uSee;').replace('#include <color_fragment>', '#include <color_fragment>\n' + SEE_THROUGH);
    if (f.gloss && isStd) fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.14, vGloss);');
    if (f.fur) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.88 + 0.24 * tpNoise3(vNoiseP * 2.4);');
    if (f.detail) {
      fs = fs.replace('#include <color_fragment>', `#include <color_fragment>
{
  float dn = tpNoise2(vNoiseP.xz * 0.35) * 0.5 + tpNoise2(vNoiseP.xz * 1.7) * 0.3 + tpNoise2(vNoiseP.xz * 6.0) * 0.2;
  diffuseColor.rgb *= 1.0 + (dn - 0.5) * 0.45 * uDetail;
}`);
    }
    if (f.shine) fs = fs.replace('#include <opaque_fragment>', SHINE_GLSL + '#include <opaque_fragment>');
    shader.vertexShader = vs;
    shader.fragmentShader = fs;
  };
  return mat;
}

export function baseMaterial(extra = {}) {
  if (GFX.pbr) return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, ...extra });
  return new THREE.MeshLambertMaterial({ vertexColors: true, ...extra });
}

// Für Futter, Vorschau usw.
export const sharedMaterial = patchMaterial(baseMaterial(), { gloss: GFX.smooth });

// Jedes Tier bekommt sein eigenes Material (für das Aufleuchten bei Treffern und die Durchsicht)
// shine = silbern glänzendes Fell
export function creatureMaterial(seeThrough, shine = false) {
  const m = patchMaterial(baseMaterial(shine && GFX.pbr ? { roughness: 0.42 } : {}), { see: seeThrough, gloss: GFX.smooth, fur: GFX.fur, shine });
  m.userData.uSee = { value: 0 };
  return m;
}

// Bäume, Pflanzen, Felsen … (immer deckend; was die Sicht versperrt, ersetzt seethrough.js durch einen „Geist“)
const DECOR_FLAGS = { gloss: GFX.smooth, wind: GFX.wind && GFX.smooth };
export const decorMaterial = patchMaterial(baseMaterial(), DECOR_FLAGS);

// Zwei Materialien für einen durchsichtigen Doppelgänger:
// erst nur die Tiefe (damit nur die vorderste Fläche sichtbar ist), dann die Farbe mit Transparenz.
export function ghostMaterials() {
  const depth = patchMaterial(baseMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }), DECOR_FLAGS);
  depth.transparent = true;
  const color = patchMaterial(baseMaterial({ transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth }), { ...DECOR_FLAGS, see: true });
  color.userData.uSee = { value: 0 };
  return { depth, color };
}

export function terrainMaterial() {
  const m = baseMaterial({ roughness: 0.95 });
  return GFX.detail ? patchMaterial(m, { detail: true }) : m;
}
