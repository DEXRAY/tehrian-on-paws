// Einstiegspunkt: Renderer, Hauptschleife.
import * as THREE from '../vendor/three.module.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { storage } from './storage.js';
import { GFX } from './gfx.js';
import { RealPost } from './realism.js';

const canvas = document.getElementById('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: GFX.aa, powerPreference: 'high-performance' });
} catch (e) {
  document.getElementById('loading-text').textContent = 'Dein Browser unterstützt leider kein WebGL. 😿';
  throw e;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = GFX.shadow === 'basic' ? THREE.BasicShadowMap : THREE.PCFShadowMap;
if (GFX.real) {
  // filmische Tonwerte wie bei einer Kamera
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.5;
} else if (GFX.tone) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
}
let post = null;

function applyDisplay() {
  // Pixel-Stufen rendern mit wenigen Bildzeilen und vergrößern ohne Glätten
  const pixel = GFX.pixelLines > 0;
  const ratio = pixel ? Math.min(1, Math.max(0.2, GFX.pixelLines / window.innerHeight)) : Math.min(window.devicePixelRatio || 1, GFX.dprMax || 1);
  renderer.setPixelRatio(ratio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (post) post.setSize(window.innerWidth, window.innerHeight, ratio);
  canvas.style.imageRendering = pixel ? 'pixelated' : 'auto';
  const shadows = storage.get('top_shadows') !== 'off';
  if (renderer.shadowMap.enabled !== shadows) {
    renderer.shadowMap.enabled = shadows;
    if (game) game.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }
  if (game) {
    game.camera.aspect = window.innerWidth / window.innerHeight;
    game.camera.updateProjectionMatrix();
  }
}

let game = null;
const audio = new Audio();
const input = new Input(canvas);
// Ton freischalten: iOS erlaubt Audio erst nach einer Berührung
for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) window.addEventListener(ev, () => audio.unlock(), { passive: true });
// iOS: Zoomen per Doppeltipp oder Zwei-Finger-Geste im Spiel verhindern
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

function start() {
  game = new Game(renderer, audio, input);
  const ui = new UI(game, input, audio, applyDisplay);
  game.ui = ui;
  if (GFX.real) post = new RealPost(renderer, game.scene, game.camera);
  applyDisplay();
  window.addEventListener('resize', applyDisplay);
  window.addEventListener('orientationchange', () => setTimeout(applyDisplay, 250));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', applyDisplay);
  window.addEventListener('beforeunload', () => game.save());
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.save(); });
  window.__game = game;
  window.__post = post;

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    requestAnimationFrame(frame);
    try {
      ui.handleInput();
      if (ui.isBlocking()) input.endFrame();
      else game.update(dt);
      if (post) post.render(dt);
      else renderer.render(game.scene, game.camera);
    } catch (e) {
      console.error(e);
      input.endFrame();
    }
  }
  requestAnimationFrame(frame);
  // Nach einem Grafikwechsel direkt weiterspielen
  if (storage.get('top_resume') === '1') {
    storage.remove('top_resume');
    if (game.hasSave()) {
      ui.showScreen(null);
      if (!game.continueGame()) ui.showScreen('title');
    }
  }
  document.getElementById('loading').classList.add('hidden');
}

// Kurz warten, damit der Ladebildschirm sichtbar wird
setTimeout(() => {
  try {
    start();
  } catch (e) {
    console.error(e);
    document.getElementById('loading-text').textContent = 'Fehler beim Laden: ' + e.message;
  }
}, 30);
