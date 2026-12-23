// Netzwerk für das gemeinsame Spiel: dünne Hülle um Trystero (Peer-to-Peer über WebRTC).
// Trystero wird erst geladen, wenn jemand zusammen spielen will.

const APP_ID = 'dexray.github.io/tehrian-on-paws';
// Ohne leicht verwechselbare Zeichen (0/O, 1/I/L)
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function makeRoomCode() {
  let s = '';
  const r = new Uint32Array(4);
  crypto.getRandomValues(r);
  for (let i = 0; i < 4; i++) s += CODE_CHARS[r[i] % CODE_CHARS.length];
  return s;
}

export function normalizeCode(text) {
  return String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export function isValidCode(code) {
  return code.length === 4 && [...code].every((c) => CODE_CHARS.includes(c));
}

export class Net {
  constructor() {
    this.room = null;
    this.code = null;
    this.actions = {};
    this.handlers = {};
    this.onPeerJoin = null;
    this.onPeerLeave = null;
  }

  get connected() { return !!this.room; }

  async join(code) {
    if (this.room) await this.leave();
    this.code = code;
    const { joinRoom } = await import('../vendor/trystero.js');
    if (this.code !== code) return; // Raum während des Ladens bereits verlassen
    this.room = joinRoom({ appId: APP_ID, password: 'paws-' + code }, 'raum-' + code, {
      onJoinError: (e) => console.warn('Raum-Fehler', e),
    });
    const room = this.room;
    room.onPeerJoin = (id) => { if (this.room === room && this.onPeerJoin) this.onPeerJoin(id); };
    room.onPeerLeave = (id) => { if (this.room === room && this.onPeerLeave) this.onPeerLeave(id); };
    for (const name of Object.keys(this.handlers)) this._bind(name);
  }

  // Empfänger für eine Nachrichtenart festlegen: fn(data, peerId)
  on(name, fn) {
    this.handlers[name] = fn;
    if (this.room) this._bind(name);
  }

  _bind(name) {
    if (!this.actions[name]) this.actions[name] = this.room.makeAction(name);
    const room = this.room;
    this.actions[name].onMessage = (data, ctx) => {
      if (this.room !== room) return;
      const fn = this.handlers[name];
      if (fn) fn(data, ctx.peerId);
    };
  }

  // An alle oder an bestimmte Mitspieler (peerId oder Liste) senden
  send(name, data, target) {
    if (!this.room) return;
    if (!this.actions[name]) this._bind(name);
    this.actions[name].send(data, target ? { target } : undefined).catch(() => { /* Mitspieler weg */ });
  }

  async leave() {
    const room = this.room;
    this.room = null;
    this.actions = {};
    this.code = null;
    if (room) { try { await room.leave(); } catch (e) { /* egal */ } }
  }
}
