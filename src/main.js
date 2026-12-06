// Einstiegspunkt: Renderer, Hauptschleife.
import * as THREE from '../vendor/three.module.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { storage } from './storage.js';

const canvas = document.getElementById('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  document.getElementById('loading-text').textContent = 'Dein Browser unterstützt leider kein WebGL. 😿';
  throw e;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

function applyDisplay() {
  const mode = storage.get('top_pixel') || 'medium';
  const target = { strong: 300, medium: 460 }[mode];
  const ratio = mode === 'off' ? Math.min(window.devicePixelRatio || 1, 2) : Math.min(1, Math.max(0.2, target / window.innerHeight));
  renderer.setPixelRatio(ratio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  canvas.style.imageRendering = mode === 'off' ? 'auto' : 'pixelated';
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
  applyDisplay();
  window.addEventListener('resize', applyDisplay);
  window.addEventListener('orientationchange', () => setTimeout(applyDisplay, 250));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', applyDisplay);
  window.addEventListener('beforeunload', () => game.save());
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.save(); });
  window.__game = game;

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    requestAnimationFrame(frame);
    try {
      ui.handleInput();
      if (ui.isBlocking()) input.endFrame();
      else game.update(dt);
      renderer.render(game.scene, game.camera);
    } catch (e) {
      console.error(e);
      input.endFrame();
    }
  }
  requestAnimationFrame(frame);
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
