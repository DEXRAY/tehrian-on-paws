// Kleine synthetische Soundeffekte (keine Dateien nötig).
import { storage } from './storage.js';
export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = storage.get('top_muted') === '1';
    this.last = {};
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (e) {
      this.ctx = null;
    }
  }

  setMuted(m) {
    this.muted = m;
    storage.set('top_muted', m ? '1' : '0');
  }

  tone(freq, dur, type = 'square', vol = 0.3, slide = 0, delay = 0) {
    const c = this.ctx;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  noise(dur, vol = 0.2, freq = 800) {
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start();
  }

  // Dauerrauschen von Wasserfällen, Brandung und Höhenwind, k = Nähe 0..1
  waterfall(k) {
    if (this.muted) k = 0;
    if (!this.ctx || (!k && !this.fall)) return;
    const c = this.ctx;
    if (!this.fall) {
      const len = c.sampleRate * 3, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      let low = 0;
      for (let i = 0; i < len; i++) { low = low * 0.96 + (Math.random() * 2 - 1) * 0.04; d[i] = low * 5 + (Math.random() * 2 - 1) * 0.12; }
      // Anfang und Ende überblenden, damit die Schleife nicht knackt
      const n = 4000;
      for (let i = 0; i < n; i++) d[i] = d[i] * (i / n) + d[len - n + i] * (1 - i / n);
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopEnd = (len - n) / c.sampleRate;
      this.fall = c.createGain();
      this.fall.gain.value = 0;
      src.connect(this.fall);
      this.fall.connect(this.master);
      src.start();
    }
    this.fall.gain.setTargetAtTime(k * k * 0.5, c.currentTime, 0.3);
  }

  // Ansage eines Angriffs: anschwellender Ton, passend zum König. heavy = Spezialangriff mit Alarm
  bossCue(kind, time, heavy) {
    if (this.muted || !this.ctx) return;
    const v = heavy ? 0.22 : 0.1;
    switch (kind) {
      case 'wood': this.tone(150, 0.25, 'triangle', v * 1.6, 60); this.tone(190, 0.25, 'triangle', v * 1.6, 60, 0.2); break;
      case 'earth': this.tone(55, time, 'sawtooth', v, 45); break;
      case 'croak': for (let i = 0; i < (heavy ? 6 : 2); i++) this.tone(120 + i * 12, 0.14, 'sawtooth', v, -50, i * 0.2); break;
      case 'fire': this.tone(90, time, 'sawtooth', v * 0.8, 260); break;
      case 'ice': for (let i = 0; i < 7; i++) this.tone(1400 + i * 170, 0.22, 'sine', v * 0.5, 0, i * time / 8); this.tone(70, time, 'triangle', v, 40); break;
      case 'gong': this.tone(110, 1.6, 'sine', v * 1.6); this.tone(277, 1.2, 'sine', v * 0.7); this.tone(415, 0.9, 'sine', v * 0.4); break;
      case 'water': this.tone(180, time, 'sine', v * 1.4, 160); for (let i = 0; i < (heavy ? 9 : 4); i++) this.tone(380 + (i % 3) * 130, 0.12, 'sine', v * 0.7, 260, i * time / 10); break;
      case 'snap': this.tone(900, 0.05, 'square', v, -400); this.tone(700, 0.05, 'square', v, -300, 0.16); break;
      case 'rock': this.tone(62, time, 'sawtooth', v, 30); for (let i = 0; i < 5; i++) this.tone(240 - i * 22, 0.05, 'square', v * 0.7, -90, i * time / 6); break;
      case 'thunder': this.tone(48, time, 'sawtooth', v * 1.3, 40); this.tone(97, time, 'triangle', v, 60); break;
      case 'shadow': this.tone(70, time, 'sawtooth', v, 70); this.tone(74, time, 'sawtooth', v, 70); break;
      default: this.tone(260, 0.3, 'triangle', v, 240); break;
    }
    // Alarm wird bis zum Einschlag schneller
    if (heavy) for (let t = 0, gap = 0.5; t < time - 0.1; t += gap, gap = Math.max(0.12, gap * 0.8)) this.tone(587, 0.09, 'square', 0.09, 0, t);
  }

  // Einschlag
  bossHit(kind, strong) {
    if (this.muted || !this.ctx) return;
    const v = strong ? 0.5 : 0.28;
    this.noise(strong ? 0.8 : 0.3, v, { fire: 1400, ice: 3200, whoosh: 1800, shadow: 700, water: 1100, snap: 2600, rock: 520, thunder: 260 }[kind] || 350);
    this.tone(strong ? 70 : 100, strong ? 0.7 : 0.25, 'sine', v, -40);
    if (kind === 'ice') [2100, 1700, 1300].forEach((f, i) => this.tone(f, 0.15, 'triangle', 0.1, -300, i * 0.05));
    if (kind === 'water') this.noise(strong ? 1.6 : 0.6, v * 0.7, 2400);
    if (kind === 'snap') this.tone(1200, 0.06, 'square', 0.12, -700);
    if (kind === 'rock') for (let i = 0; i < 4; i++) this.tone(170 - i * 25, 0.07, 'square', 0.1, -70, 0.05 + i * 0.07);
    if (kind === 'thunder') { this.noise(2.2, v, 180); this.noise(0.12, v, 4200); }
    if (kind === 'gong') this.tone(196, 1.2, 'sine', v * 0.5);
  }

  play(name) {
    if (this.muted || !this.ctx) return;
    const now = performance.now();
    if (this.last[name] && now - this.last[name] < 40) return;
    this.last[name] = now;
    switch (name) {
      case 'bite': this.tone(420, 0.08, 'square', 0.15, -200); break;
      case 'hit': this.tone(300, 0.1, 'triangle', 0.25, -120); break;
      case 'hurt': this.tone(220, 0.18, 'sawtooth', 0.12, -100); break;
      case 'jump': this.tone(300, 0.15, 'sine', 0.2, 300); break;
      case 'poof': this.noise(0.25, 0.25, 2200); this.tone(880, 0.12, 'sine', 0.15, 600, 0.05); break;
      case 'pickup': this.tone(660, 0.07, 'square', 0.12); this.tone(990, 0.1, 'square', 0.12, 0, 0.07); break;
      case 'munch': this.tone(180, 0.06, 'square', 0.15); this.tone(160, 0.06, 'square', 0.15, 0, 0.1); this.tone(200, 0.06, 'square', 0.12, 0, 0.2); break;
      case 'level': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, 'square', 0.13, 0, i * 0.1)); break;
      case 'quest': [784, 988, 1175].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.18, 0, i * 0.09)); break;
      case 'shroom': [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, 0.12, 'sine', 0.15, 0, i * 0.06)); break;
      case 'volcano':
        this.noise(1.3, 0.24, 125);
        this.tone(65, 0.75, 'sine', 0.16, -29);
        this.tone(53, 0.95, 'sine', 0.095, -22, 0.33);
        break;
      case 'steam': this.noise(1.2, 0.085, 3400); break;
      case 'thud': this.noise(0.35, 0.4, 300); this.tone(90, 0.3, 'sine', 0.3, -40); break;
      case 'boss': [196, 233, 196, 147].forEach((f, i) => this.tone(f, 0.25, 'sawtooth', 0.1, 0, i * 0.18)); break;
      case 'victory': [523, 659, 784, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.2, 'square', 0.12, 0, i * 0.12)); break;
      case 'baby': [880, 1100, 1320].forEach((f, i) => this.tone(f, 0.1, 'sine', 0.15, 80, i * 0.08)); break;
      case 'click': this.tone(700, 0.04, 'square', 0.08); break;
      case 'heart': this.tone(988, 0.1, 'sine', 0.15); this.tone(1319, 0.14, 'sine', 0.15, 0, 0.1); break;
      default: break;
    }
  }
}
