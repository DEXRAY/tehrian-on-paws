// Materialien der realistischen Grafik (Stufen 4 und 5).
import * as THREE from '../vendor/three.module.js';
import { NOISE_GLSL } from './materials.js';
import { groundTextures, GROUND_ROUGH } from './realtex.js';

// Gelände: acht Bodenarten werden je nach Gebiet, Pfad, Ufer und Hangneigung gemischt.
// Jede Bodenart wird in zwei Größen überlagert, damit man kein Kachelmuster sieht.
export function realTerrainMaterial() {
  const tex = groundTextures();
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tGAlb = { value: tex.alb };
    shader.uniforms.tGNrm = { value: tex.nrm };
    shader.uniforms.uRough = { value: GROUND_ROUGH };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aW1;
attribute vec4 aW2;
varying vec4 vW1;
varying vec4 vW2;
varying vec3 vWPos;
varying vec3 vWNrm;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vW1 = aW1; vW2 = aW2;
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNrm = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2DArray tGAlb;
uniform sampler2DArray tGNrm;
uniform float uRough[8];
varying vec4 vW1;
varying vec4 vW2;
varying vec3 vWPos;
varying vec3 vWNrm;
${NOISE_GLSL}`)
      .replace('#include <map_fragment>', `
float cliff = clamp(max(vW2.w, smoothstep(0.86, 0.66, normalize(vWNrm).y)), 0.0, 1.0);
float mn = tpNoise2(vWPos.xz * 0.13);
float pathW = smoothstep(0.22, 0.62, vW2.y + (mn - 0.5) * 0.4) * (1.0 - cliff);
float shoreW = smoothstep(0.15, 0.65, vW2.z + (mn - 0.5) * 0.35) * (1.0 - cliff) * (1.0 - pathW);
float rest = (1.0 - cliff) * (1.0 - pathW) * (1.0 - shoreW);
float W[8];
W[0] = vW1.x * rest; W[1] = vW1.y * rest; W[2] = vW1.z * rest; W[3] = vW1.w * rest;
W[4] = vW2.x * rest; W[5] = pathW; W[6] = shoreW; W[7] = cliff;
vec2 uvA = vWPos.xz * 0.32;
vec2 uvB = vec2(vWPos.x * 0.6 - vWPos.z * 0.8, vWPos.x * 0.8 + vWPos.z * 0.6) * 0.085 + 0.31;
float bmix = 0.25 + 0.5 * tpNoise2(vWPos.xz * 0.05);
float bayR = length(vWPos.xz), bay = smoothstep(149.0, 160.0, bayR) * smoothstep(0.62, 0.7, vWPos.z / max(bayR, 1.0));
vec3 galb = vec3(0.0);
vec3 gtn = vec3(0.0);
float grough = 0.0;
float gsum = 0.0;
for (int i = 0; i < 8; i++) {
  float wi = W[i];
  if (wi > 0.003) {
    float L = float(i);
    vec3 a = mix(texture(tGAlb, vec3(uvA, L)).rgb, texture(tGAlb, vec3(uvB, L)).rgb, bmix);
    vec3 n = mix(texture(tGNrm, vec3(uvA, L)).xyz, texture(tGNrm, vec3(uvB, L)).xyz, bmix) * 2.0 - 1.0;
    if (i == 3) { n.xy *= 1.0 - 0.62 * bay; a *= 1.0 + 0.1 * bay; } // am Strand glatter als in der Wüste
    if (i == 7) a *= mix(vec3(1.0), vec3(1.3, 0.86, 0.62), vW1.w) * mix(1.0, 1.1, vW2.x);
    galb += a * wi; gtn += n * wi; grough += uRough[i] * wi; gsum += wi;
  }
}
galb /= max(gsum, 1e-4); gtn /= max(gsum, 1e-4); grough /= max(gsum, 1e-4);
galb *= 0.86 + 0.28 * tpNoise2(vWPos.xz * 0.018 + 3.1);
diffuseColor.rgb = galb;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = grough;')
      .replace('#include <normal_fragment_maps>', `
{
  vec3 Nw = normalize(vWNrm);
  vec3 Tw = normalize(vec3(1.0, 0.0, 0.0) - Nw * Nw.x);
  vec3 Bw = normalize(cross(Tw, Nw));
  vec3 nW = normalize(Nw + (Tw * gtn.x + Bw * gtn.y) * 0.85);
  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
}`);
  };
  mat.customProgramCacheKey = () => 'real-terrain';
  return mat;
}
