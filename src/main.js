// Einstiegspunkt: Renderer, Hauptschleife.
import * as THREE from '../vendor/three.module.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { storage } from './storage.js';
import { GFX, POST, fpsLimit } from './gfx.js';
import { RealPost } from './realism.js';
import { PerfGovernor } from './perf.js';

const canvas = document.getElementById('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: GFX.aa && !POST /* dort glättet die Nachbearbeitung */, powerPreference: 'high-performance' });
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
let perfScale = 1; // vom Leistungsregler gesetzt
let perfNoShadows = false; // Schatten vom Leistungsregler abgeschaltet

function applyDisplay() {
  // Pixel-Stufen rendern mit wenigen Bildzeilen und vergrößern ohne Glätten
  const pixel = GFX.pixelLines > 0;
  const ratio = pixel ? Math.min(1, Math.max(0.2, GFX.pixelLines / window.innerHeight)) : Math.min(window.devicePixelRatio || 1, GFX.dprMax || 1) * perfScale;
  renderer.setPixelRatio(ratio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (post) post.setSize(window.innerWidth, window.innerHeight, ratio);
  canvas.style.imageRendering = pixel ? 'pixelated' : 'auto';
  const shadows = storage.get('top_shadows') !== 'off' && !perfNoShadows;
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
  if (POST) post = new RealPost(renderer, game.scene, game.camera);
  // Leistungsregler: erst Auflösung, dann nacheinander teure Effekte
  const grassScale = (k) => !!game.grass && game.grass.thin(k);
  const perf = new PerfGovernor((s) => { if (GFX.pixelLines > 0) return; perfScale = s; applyDisplay(); }, [
    () => { if (post && post.gtao && post.gtao.enabled) { post.gtao.enabled = false; return true; } return false; },
    () => { if (post && post.bloom.enabled) { post.bloom.enabled = false; return true; } return false; },
    () => grassScale(0.6),
    () => { if (game.furOff) return false; game.furOff = true; return true; },
    () => {
      const sh = game.sun.shadow;
      if (sh.mapSize.x <= 512) return false;
      sh.mapSize.set(sh.mapSize.x / 2, sh.mapSize.y / 2);
      if (sh.map) { sh.map.dispose(); sh.map = null; }
      return true;
    },
    () => { if ((game.world.viewK || 1) < 0.9) return false; game.world.viewK = 0.75; game.camera.far *= 0.85; game.camera.updateProjectionMatrix(); game.scene.fog.near *= 0.8; game.scene.fog.far *= 0.85; return true; },
    () => grassScale(0.5),
    () => { if (post) { post.grade.enabled = false; } if (!renderer.shadowMap.enabled) return false; perfNoShadows = true; renderer.shadowMap.enabled = false; game.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); return true; },
  ], { onDegrade: (i) => { if (i === 1 || !perfToast) { perfToast = true; if (game.mode === 'play') ui.toast('Die Grafik wird für flüssiges Spielen etwas vereinfacht.', 'tip'); } } });
  let perfToast = false;
  window.__perf = perf;
  // Bildratenanzeige (im Pausenmenü einschaltbar)
  const fpsEl = document.getElementById('fps');
  let fpsT = 0, fpsN = 0, fpsAcc = 0;
  applyDisplay();
  window.addEventListener('resize', applyDisplay);
  window.addEventListener('orientationchange', () => setTimeout(applyDisplay, 250));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', applyDisplay);
  window.addEventListener('beforeunload', () => game.save());
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.save(); });
  window.__game = game;
  window.__post = post;

  let last = performance.now();
  let next = 0; // frühester Zeitpunkt für das nächste Bild
  let shadowAt = 0;
  let menu = false;
  if (GFX.real) renderer.shadowMap.autoUpdate = false;
  function frame(now) {
    requestAnimationFrame(frame);
    // Etwas mehr als die Grenze erlauben, damit 60-Hz-Monitore kein Bild auslassen.
    // In Menüs steht das Bild oder bewegt sich kaum, dort reichen weniger Bilder.
    const wasMenu = menu;
    const limit = fpsLimit();
    const cap = !menu ? limit : ui.isBlocking() && !game.coop.active ? 15 : 30;
    if (cap) {
      if (now < next - 1) return;
      next = Math.max(next + 1000 / (cap + 2), now);
    }
    const rawDt = (now - last) / 1000;
    const dt = Math.min(0.05, rawDt);
    last = now;
    perf.target = limit || 60;
    if (!wasMenu) perf.frame(rawDt);
    // Schatten mit halber Bildrate, höchstens 33 ms alt
    if (now - shadowAt > 24) { shadowAt = now; renderer.shadowMap.needsUpdate = true; }
    if (storage.get('top_fps') === 'on') {
      fpsAcc += rawDt; fpsN++;
      if (fpsAcc >= 0.5) {
        fpsEl.textContent = `${Math.round(fpsN / fpsAcc)} FPS · ${Math.round(perf.scale * 100)} %`;
        fpsAcc = 0; fpsN = 0;
      }
      fpsEl.classList.remove('hidden');
    } else if (!fpsEl.classList.contains('hidden')) fpsEl.classList.add('hidden');
    try {
      ui.handleInput();
      menu = game.mode === 'title' || game.mode === 'create' || ui.isBlocking();
      if (ui.isBlocking()) {
        // Im gemeinsamen Spiel laufen Mitspieler und Verbindung auch im Menü weiter
        if (game.coop.active) {
          game.updateBosses(dt, true);
          game.coop.update(dt);
          game.overlay.update(dt);
          game.telegraphs.update(dt, game.time);
        }
        input.endFrame();
      } else game.update(dt);
      if (post) post.render(dt);
      else renderer.render(game.scene, game.camera);
    } catch (e) {
      console.error(e);
      input.endFrame();
    }
  }
  requestAnimationFrame(frame);
  // Nach einem Update direkt weiter (neues Abenteuer bzw. Spielstand)
  const after = storage.get('top_after_update');
  if (after) {
    storage.remove('top_after_update');
    if (after === 'new') ui.openCreate();
    else if (after === 'coop') ui.openCoop();
    else if (game.hasSave()) ui.openFamilies('title');
    setTimeout(() => ui.toast('✨ Das Spiel wurde auf die neueste Version aktualisiert.', 'big'), 600);
  }
  // Nach einem Grafikwechsel direkt weiterspielen
  if (storage.get('top_resume') === '1') {
    storage.remove('top_resume');
    if (game.hasSave()) {
      ui.showScreen(null);
      if (!game.continueGame()) ui.showScreen('title');
    }
  }
  // Einladungslink (?raum=CODE): direkt zum gemeinsamen Spiel
  const raum = new URLSearchParams(window.location.search).get('raum');
  if (raum) {
    window.history.replaceState(null, '', window.location.pathname);
    if (game.mode === 'title') ui.openCoop(raum);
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
