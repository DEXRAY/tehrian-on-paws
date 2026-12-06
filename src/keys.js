// Tasten- bzw. Knopfnamen für Hinweistexte. Auf Touch-Geräten erscheinen nur die Knöpfe, nie Tasten.
import { IS_TOUCH } from './device.js';

export const K = IS_TOUCH
  ? { use: '✋', bite: '🦷', jump: '⤴️', sneak: '🐾', quests: '📜', map: '🗺️', click: 'Antippen', hold: '✋ halten' }
  : { use: 'E', bite: 'F/Klick', jump: 'Leertaste', sneak: 'C', quests: 'Q', map: 'M', click: 'Klicken', hold: 'E halten' };

// Ersetzt Platzhalter wie [use] oder [jump] durch die passende Taste bzw. den Knopf
export function keys(text) {
  return String(text).replace(/\[(\w+)\]/g, (m, k) => K[k] ?? m);
}
