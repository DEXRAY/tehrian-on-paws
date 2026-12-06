// Abgesicherter Zugriff auf localStorage (manche Umgebungen erlauben ihn nicht).
const memory = new Map();

export const storage = {
  get(key) {
    try {
      const v = window.localStorage.getItem(key);
      return v === null && memory.has(key) ? memory.get(key) : v;
    } catch (e) {
      return memory.has(key) ? memory.get(key) : null;
    }
  },
  set(key, value) {
    memory.set(key, String(value));
    try { window.localStorage.setItem(key, String(value)); } catch (e) { /* nur im Speicher */ }
  },
  remove(key) {
    memory.delete(key);
    try { window.localStorage.removeItem(key); } catch (e) { /* ignorieren */ }
  },
};
