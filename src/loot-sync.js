// Gemeinsame Beute: Jedes Futterbündel liegt für alle im Raum da, egal wer das Tier erlegt hat.
// Wer es erzeugt, meldet es allen. Wer es bekommt, entscheidet der Gastgeber: Der Erste gewinnt.
const finite = (n) => Number.isFinite(n) && Math.abs(n) < 1000;
const r2 = (n) => Math.round(n * 100) / 100;
const MAX = 400; // Bündel in der Welt
const RETRY = 1.5; // Sekunden bis zur nächsten Nachfrage
const LATE = 5; // so alte Bündel müsste der Gastgeber kennen. Kennt er sie nicht, sind sie weg

export class LootSync {
  constructor(coop) {
    this.coop = coop;
    this.game = coop.game;
    this.prefix = Math.random().toString(36).slice(2, 10);
    this.count = 0;
    const net = coop.net;
    net.on('fd', (d, id) => this.receive(d, id));
    net.on('ft', (d, id) => this.receiveTake(d, id));
    net.on('fx', (d, id) => this.receiveGone(d, id));
  }

  newId() {
    return this.prefix + '-' + (++this.count);
  }

  pack(f) {
    return [f.id, r2(f.x), r2(f.z), r2(f.vx), r2(f.vz), r2(f.t), r2(f.y)];
  }

  announce(list, target) {
    if (this.coop.active && list.length) this.coop.net.send('fd', list.map((f) => this.pack(f)), target);
  }

  // Neuer Mitspieler: Der Gastgeber zeigt alles, Gäste melden ihre eigenen Bündel.
  greet(id) {
    this.announce(this.game.foods.filter((f) => this.coop.isHost || f.id.startsWith(this.prefix + '-')), id);
  }

  receive(d, id) {
    const g = this.game;
    if (!this.coop.active || !g.player || !this.coop.peers.has(id) || !Array.isArray(d)) return;
    for (const item of d.slice(0, MAX)) {
      if (!Array.isArray(item)) continue;
      const [key, x, z, vx, vz, t, y] = item;
      if (typeof key !== 'string' || key.length > 24 || ![x, z, vx, vz, t].every(finite) || t < 0) continue;
      if (g.foods.length >= MAX || g.foods.some((f) => f.id === key)) continue;
      g.addFood({ id: key, x, z, vx, vz, t, y: finite(y) ? y : undefined });
    }
  }

  // Der eigene Fuchs steht auf einem Bündel und hat noch Platz.
  take(f) {
    const c = this.coop;
    if (c.active && !c.isHost && c.hostId) {
      if (f.askedAt != null && c.clock - f.askedAt < RETRY) return;
      // Nicht mehr anfragen, als in die Pfoten passt.
      const asked = this.game.foods.filter((o) => o !== f && o.askedAt != null && c.clock - o.askedAt < RETRY).length;
      if (this.game.s.food + asked >= this.game.foodCap()) return;
      f.askedAt = c.clock;
      c.net.send('ft', { id: f.id, t: r2(f.t), avatar: c.avatar }, c.hostId);
      return;
    }
    this.game.collectFood(f);
    this.gone(f);
  }

  gone(f, except) {
    const c = this.coop;
    if (!c.active || !c.isHost) return;
    for (const id of c.peers.keys()) if (id !== except) c.net.send('fx', { id: f.id }, id);
  }

  receiveTake(d, id) {
    const c = this.coop, peer = c.peers.get(id);
    if (!c.active || !c.isHost || !peer || d?.avatar !== peer.info.avatar || typeof d.id !== 'string') return;
    const f = this.game.foods.find((o) => o.id === d.id);
    if (!f) {
      if (d.t > LATE) c.net.send('fx', { id: d.id }, id);
      return;
    }
    this.game.dropFood(f);
    c.net.send('fx', { id: f.id, got: true }, id);
    this.gone(f, id);
  }

  receiveGone(d, id) {
    if (!this.coop.fromHost(id)) return;
    const f = this.game.foods.find((o) => o.id === d?.id);
    if (!f) return;
    if (d.got) this.game.collectFood(f);
    else this.game.dropFood(f);
  }
}
