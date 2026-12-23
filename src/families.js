// Pro Abenteuer ein eigener Spielstand. Die zuletzt gespielte Familie steht vorn.
import { storage } from './storage.js';
import { PLAYABLE } from './data.js';

const KEY = 'tehrian_families_v1';
const LEGACY_KEY = 'tehrian_save_v1';

export function familyId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
}

export function families() {
  try {
    const saved = storage.get(KEY);
    // Auch beim ersten „Neues Abenteuer“ den bisherigen Spielstand mitnehmen.
    const all = saved ? JSON.parse(saved) : [{ ...JSON.parse(storage.get(LEGACY_KEY)), id: 'legacy' }];
    return all.filter(s => s?.id && s.v === 1 && Object.hasOwn(PLAYABLE, s.species)
      && Array.isArray(s.kids) && Array.isArray(s.bosses) && Array.isArray(s.done));
  } catch {
    return [];
  }
}

export function saveFamily(s, { create = false } = {}) {
  const all = families();
  // Ein noch offener Tab darf eine gelöschte Familie nicht per Autosave zurückholen.
  if (!create && !all.some(f => f.id === s.id)) return;
  const others = all.filter(f => f.id !== s.id);
  storage.set(KEY, JSON.stringify([s, ...others]));
}

export function deleteFamily(id) {
  const all = families();
  const remaining = all.filter(f => f.id !== id);
  if (remaining.length === all.length) return false;
  // Auch eine leere Liste speichern, damit der alte Einzelspielstand nicht erneut importiert wird.
  storage.set(KEY, JSON.stringify(remaining));
  if (families().some(f => f.id === id)) return false;
  if (id === 'legacy') storage.remove(LEGACY_KEY);
  return true;
}
