// Prüft beim Spielstart, ob eine neue Version veröffentlicht wurde, und lädt sie.
// Die geänderten Dateien werden ohne Browser-Cache neu geholt, danach lädt die Seite neu.
import { BUILD, FILES } from './version.js';
import { storage } from './storage.js';

export async function checkForUpdate(timeoutMs = 2500) {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    const res = await fetch('version.json?t=' + Date.now(), { cache: 'no-store', signal: ctl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const info = await res.json();
    if (!info || !info.version || info.version === BUILD) return null;
    // Schutz vor Endlosschleifen: dieselbe Version nicht zweimal hintereinander laden
    if (storage.get('top_updated_to') === info.version) return null;
    return info;
  } catch (e) {
    return null; // offline oder nicht erreichbar: einfach weiterspielen
  }
}

export async function applyUpdate(info, onProgress) {
  const files = Object.keys(info.files || {}).filter((f) => FILES[f] !== info.files[f]);
  for (const f of ['index.html', 'src/version.js']) if (!files.includes(f)) files.push(f);
  storage.set('top_updated_to', info.version);
  let done = 0;
  await Promise.all(files.map(async (f) => {
    try { await fetch(f, { cache: 'reload' }); } catch (e) { /* weiter */ }
    done++;
    if (onProgress) onProgress(done / files.length);
  }));
  window.location.reload();
}
