// Leistungsregler: misst die Bildrate und hält das Spiel flüssig (besonders auf dem iPhone).
// Zuerst wird die Auflösung leicht abgesenkt; reicht das nicht, werden nacheinander teure
// Effekte abgeschaltet. Steigt die Bildrate wieder, geht die Auflösung langsam zurück nach oben.
export class PerfGovernor {
  constructor(onScale, steps, opts = {}) {
    this.onScale = onScale;
    this.steps = steps;
    this.stepIdx = 0;
    this.scale = 1;
    this.min = opts.min ?? 0.6;
    this.t = 0;
    this.n = 0;
    this.low = 0;
    this.high = 0;
    this.cool = 0;
    this.grace = 4; // Sekunden nach dem Start ignorieren (Shader werden übersetzt)
    this.fps = 60;
    this.target = 60; // angestrebte Bildrate
    this.onDegrade = opts.onDegrade || null;
  }

  // rawDt: echte Zeit seit dem letzten Bild (Sekunden)
  frame(rawDt) {
    if (document.hidden || rawDt > 0.25) { this.t = 0; this.n = 0; return; }
    this.t += rawDt;
    this.n++;
    if (this.t < 1) return;
    this.fps = this.n / this.t;
    this.t = 0;
    this.n = 0;
    if (this.grace > 0) { this.grace -= 1; return; }
    if (this.cool > 0) { this.cool--; return; }
    if (this.noUp > 0) this.noUp--;
    if (this.fps < this.target * 0.78) {
      this.high = 0;
      if (++this.low >= 2) { this.low = 0; this.cool = 2; this.degrade(); }
    } else if (this.fps > this.target * 0.95) {
      this.low = 0;
      if (++this.high >= 8 && this.scale < 1 && !(this.noUp > 0)) {
        this.high = 0;
        this.scale = Math.min(1, this.scale * 1.08);
        this.onScale(this.scale);
      }
    } else {
      this.low = 0;
      this.high = 0;
    }
  }

  // Grafik etappenweise vereinfachen
  degrade() {
    this.noUp = 15; // nach dem Absenken eine Weile nicht wieder hochregeln (kein Hin und Her)
    if (this.scale > this.min + 1e-3) {
      this.scale = Math.max(this.min, this.scale * 0.85);
      this.onScale(this.scale);
      return;
    }
    while (this.stepIdx < this.steps.length) {
      const step = this.steps[this.stepIdx++];
      if (step()) {
        if (this.onDegrade) this.onDegrade(this.stepIdx);
        return;
      }
    }
  }
}
