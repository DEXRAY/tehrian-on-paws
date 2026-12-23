// Grafikstufen: von „Pixel“ (1) bis „Realistisch“ (5). Standard ist die Mitte (3).
import { storage } from './storage.js';
import { LOW_DETAIL } from './device.js';

export const GFX_LEVELS = [
  null,
  {
    name: 'Pixel', desc: 'Grobe Pixel und Klötzchen, wie ein alter Spielautomat. Am schnellsten.',
    smooth: false, pixelLines: 270, aa: false, pbr: false, tone: false,
    shadow: 'basic', shadowSize: 1024, shadowRadius: 0, grass: 0, wind: false, sky: false, fur: false, detail: 0,
  },
  {
    name: 'Retro', desc: 'Klötzchen-Tiere mit leichtem Pixel-Look.',
    smooth: false, pixelLines: 480, aa: false, pbr: false, tone: false,
    shadow: 'pcf', shadowSize: 2048, shadowRadius: 1, grass: 0, wind: false, sky: false, fur: false, detail: 0,
  },
  {
    name: 'Weich', desc: 'Runde Tiere, sanfte Hügel, Gras und weiche Schatten. Empfohlen.',
    smooth: true, animalStep: 0.72, decorStep: 1.05, pixelLines: 0, dprMax: 1.25, aa: true, pbr: true, tone: true,
    shadow: 'pcf', shadowSize: 2048, shadowRadius: 2.5, grass: 9000, grassR: 20, wind: false, sky: true, fur: false, detail: 0.6,
  },
  {
    name: 'Detailliert', desc: 'Fast wie echt: echtes Himmelslicht mit Wolken, Rinde, Blätter, Fell und dichtes Gras. Für Computer und neue Tablets.',
    smooth: true, real: true, animalStep: 0.5, decorStep: 0.8, pixelLines: 0, dprMax: 1.5, aa: true, pbr: true, tone: true,
    shadow: 'pcf', shadowSize: 2048, shadowRadius: 3, grass: 45000, grassR: 28, wind: true, sky: true, fur: true, detail: 1,
    furShells: 6, ao: false,
  },
  {
    name: 'Realistisch', desc: 'Hyperrealistisch: Umgebungsverdeckung, dichtes Fell und das dichteste Gras. Braucht einen starken Computer.',
    smooth: true, real: true, animalStep: 0.42, decorStep: 0.62, pixelLines: 0, dprMax: 1.5, aa: true, pbr: true, tone: true,
    shadow: 'pcf', shadowSize: 3072, shadowRadius: 2.6, grass: 75000, grassR: 34, wind: true, sky: true, fur: true, detail: 1.2,
    furShells: 9, ao: true,
  },
];

export const DEFAULT_GFX = 3;

function readLevel() {
  const v = parseInt(storage.get('top_gfx') || '', 10);
  return v >= 1 && v <= 5 ? v : DEFAULT_GFX;
}

export const GFX_LEVEL = readLevel();

// Aktive Einstellungen (auf dem Handy etwas sparsamer)
export const GFX = (() => {
  const g = { level: GFX_LEVEL, ...GFX_LEVELS[GFX_LEVEL] };
  if (LOW_DETAIL) {
    g.grass = Math.round(g.grass * 0.45);
    g.grassR = Math.round((g.grassR || 0) * 0.8);
    if (g.animalStep) g.animalStep *= 1.25;
    if (g.decorStep) g.decorStep *= 1.45;
    g.shadowSize = Math.min(g.shadowSize, 2048);
    if (g.dprMax) g.dprMax = Math.min(g.dprMax, 1.5);
    g.ao = false;
    if (g.furShells) g.furShells = Math.min(g.furShells, 4);
    if (g.real) {
      // Handy: realistisch, aber schlank (keine Nachbearbeitung, weniger Gras, schlankere Bäume)
      g.lite = true;
      g.grass = Math.min(Math.round(GFX_LEVELS[GFX_LEVEL].grass * 0.3), 16000);
      g.grassR = 20;
      g.furShells = 3;
      g.shadowSize = 1024;
      g.shadowRadius = 2;
      g.dprMax = 1.25;
    }
  }
  return g;
})();

// Nachbearbeitung (Umgebungsverdeckung, Lichtschein, Farbkorrektur) nur am Computer
export const POST = !!GFX.real && !GFX.lite;

// Höchstens so viele Bilder pro Sekunde zeichnen (0 = ohne Grenze). Ohne Grenze rechnet die Grafikkarte
// auf schnellen Monitoren (120 oder 144 Hz) mehr als doppelt so viel.
export const FPS_LIMITS = [60, 30, 0];
export function fpsLimit() {
  const v = parseInt(storage.get('top_fps_limit') || '', 10);
  return FPS_LIMITS.includes(v) ? v : FPS_LIMITS[0];
}
export function nextFpsLimit() {
  storage.set('top_fps_limit', String(FPS_LIMITS[(FPS_LIMITS.indexOf(fpsLimit()) + 1) % FPS_LIMITS.length]));
}

export function setGfxLevel(level) {
  storage.set('top_gfx', String(level));
}
