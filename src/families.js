// Pro Abenteuer ein eigener Spielstand. Die zuletzt gespielte Familie steht vorn.
import { storage } from './storage.js';
import { PLAYABLE } from './data.js';

const KEY = 'tehrian_families_v1';
const LEGACY_KEY = 'tehrian_save_v1';
export const MAX_NAME_LENGTH = 14;

export function familyId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
}

// Ältere Spielstände haben nur für die Hauptfigur ein Level und EP.
export function initProgress(member) {
  if (!Number.isInteger(member.level) || member.level < 1) member.level = 1;
  if (!Number.isFinite(member.xp) || member.xp < 0) member.xp = 0;
}

export function families() {
  try {
    const saved = storage.get(KEY);
    // Auch beim ersten „Neues Abenteuer“ den bisherigen Spielstand mitnehmen.
    const all = saved ? JSON.parse(saved) : [{ ...JSON.parse(storage.get(LEGACY_KEY)), id: 'legacy' }];
    const valid = all.filter(s => s?.id && s.v === 1 && Object.hasOwn(PLAYABLE, s.species)
      && Array.isArray(s.kids) && Array.isArray(s.bosses) && Array.isArray(s.done));
    for (const s of valid) familyMembers(s).forEach(initProgress);
    return valid;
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

// Die Geburtsreihenfolge bleibt auch beim Heranwachsen der Jungen erhalten.
export function familyMembers(s) {
  return [s, s.partner, ...s.kids].filter(Boolean);
}

export function setFamilyNames(s, names) {
  const members = familyMembers(s);
  if (members.length !== names.length) return false;
  members.forEach((member, i) => { member.name = names[i]; });
  return true;
}

export function saveFamilyNames(id, names) {
  if (names.some(name => !name.trim() || name.length > MAX_NAME_LENGTH)) return false;
  // Nur die Namen im neuesten Stand ändern. Die zuletzt gespielte Familie bleibt vorn.
  const all = families();
  const s = all.find(f => f.id === id);
  if (!s || !setFamilyNames(s, names)) return false;
  const value = JSON.stringify(all);
  storage.set(KEY, value);
  return storage.get(KEY) === value;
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
