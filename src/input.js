// Tastatur, Maus und Touch-Steuerung.

const ACTIONS = {
  bite: ['KeyF'],
  jump: ['Space'],
  interact: ['KeyE'],
  eat: ['KeyR'],
  sleep: ['KeyZ', 'KeyY'],
  quests: ['KeyQ', 'Tab'],
  map: ['KeyM'],
  pause: ['Escape', 'KeyP'],
};

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.dragX = 0;
    this.dragY = 0;
    this.wheel = 0;
    this.joy = { x: 0, y: 0 };
    this.touchHold = new Set();
    this.lastDrag = 0;
    this.enabled = true;

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) {
        for (const [a, codes] of Object.entries(ACTIONS)) if (codes.includes(e.code)) this.pressed.add(a);
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    // Maus: Ziehen dreht die Kamera, kurzer Klick schnappt zu
    let down = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, button: e.button };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!down || e.pointerType === 'touch') return;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      down.moved += Math.abs(dx) + Math.abs(dy);
      if (down.moved > 5) {
        this.dragX += dx;
        this.dragY += dy;
        this.lastDrag = performance.now();
      }
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!down || e.pointerType === 'touch') return;
      if (down.moved <= 5 && performance.now() - down.t < 350 && down.button === 0) this.pressed.add('bite');
      down = null;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      this.wheel += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });

    // Touch: rechte Bildschirmhälfte dreht die Kamera
    const touches = new Map();
    canvas.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) touches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        const p = touches.get(t.identifier);
        if (!p) continue;
        this.dragX += (t.clientX - p.x) * 1.2;
        this.dragY += (t.clientY - p.y) * 1.2;
        this.lastDrag = performance.now();
        p.x = t.clientX; p.y = t.clientY;
      }
    }, { passive: true });
    canvas.addEventListener('touchend', (e) => {
      for (const t of e.changedTouches) touches.delete(t.identifier);
    }, { passive: true });
  }

  // Touch-Joystick und Knöpfe (von der UI erzeugt)
  bindTouchControls(stick, knob, buttons) {
    let id = null, cx = 0, cy = 0;
    const R = 50;
    stick.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      id = t.identifier;
      const r = stick.getBoundingClientRect();
      cx = r.left + r.width / 2; cy = r.top + r.height / 2;
      e.preventDefault();
    }, { passive: false });
    stick.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== id) continue;
        let dx = t.clientX - cx, dy = t.clientY - cy;
        const d = Math.hypot(dx, dy);
        if (d > R) { dx = dx / d * R; dy = dy / d * R; }
        this.joy.x = dx / R;
        this.joy.y = -dy / R;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== id) continue;
        id = null;
        this.joy.x = 0; this.joy.y = 0;
        knob.style.transform = '';
      }
    };
    stick.addEventListener('touchend', end);
    stick.addEventListener('touchcancel', end);
    for (const [el, action, hold] of buttons) {
      el.addEventListener('touchstart', (e) => {
        if (hold) this.touchHold.add(action);
        else this.pressed.add(action);
        el.classList.add('active');
        e.preventDefault();
      }, { passive: false });
      el.addEventListener('touchend', (e) => {
        this.touchHold.delete(action);
        el.classList.remove('active');
        e.preventDefault();
      }, { passive: false });
    }
  }

  axes() {
    let x = 0, y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    x += this.joy.x;
    y += this.joy.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }

  get sprint() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchHold.has('sprint') || Math.hypot(this.joy.x, this.joy.y) > 0.95;
  }
  get sneak() {
    return this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.touchHold.has('sneak');
  }

  take(action) {
    if (this.pressed.has(action)) {
      this.pressed.delete(action);
      return true;
    }
    return false;
  }

  endFrame() {
    this.pressed.clear();
    this.dragX = 0;
    this.dragY = 0;
    this.wheel = 0;
  }
}
