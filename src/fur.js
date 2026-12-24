// Fell aus Schichten (Grafikstufen 4 und 5): Jedes Körperteil wird mehrmals leicht nach außen
// versetzt gezeichnet. In jeder Schicht bleiben nur die „Haare“ stehen, die so lang sind –
// so entsteht ein flauschiger Rand mit einzelnen Haarspitzen. Augen und Nase bleiben frei.
import * as THREE from '../vendor/three.module.js';
import { NOISE_GLSL, SHINE_GLSL, timeUniform } from './materials.js';

// shine = silbern glänzend (kürzere, glattere Haare)
export function furMaterial(shells, len, density, shine = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: shine ? 0.5 : 0.92, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float gloss;\nattribute float furLen;\nvarying float vGl;\nvarying vec3 vFP;\nvarying float vSh;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vSh = float(gl_InstanceID + 1) / ${shells.toFixed(1)};
vGl = max(gloss, 1.0 - step(0.05, furLen));
vFP = position;
transformed += normalize(objectNormal) * vSh * ${len.toFixed(3)} * furLen;
transformed.y -= vSh * vSh * ${(len * 0.4).toFixed(3)} * furLen;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vGl;
varying vec3 vFP;
varying float vSh;
${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
if (vGl > 0.3) discard;
float hair = tpNoise3(vFP * ${density.toFixed(1)}) * 0.55 + tpHash13(floor(vFP * ${(density * 2.2).toFixed(1)})) * 0.45;
if (hair < vSh * 0.92 + 0.06) discard;
diffuseColor.rgb *= 0.62 + 0.5 * vSh;`);
    if (!shine) return;
    sh.uniforms.uTime = timeUniform;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <opaque_fragment>', SHINE_GLSL + '#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'fur' + shells + (shine ? 'shine' : '');
  return m;
}

// Schicht-Meshes für ein Körperteil (teilen sich die Geometrie mit dem Teil)
export function furShells(geo, mat, shells) {
  const im = new THREE.InstancedMesh(geo, mat, shells);
  const id = new THREE.Matrix4();
  for (let i = 0; i < shells; i++) im.setMatrixAt(i, id);
  im.castShadow = false;
  im.receiveShadow = true;
  im.visible = false;
  return im;
}
