// On-screen controller (multi-touch) + keyboard + optional tilt steering.
export class Input {
  constructor(onHornEvent, onWheelie) {
    this.steer = 0; this.throttle = 0; this.brake = 0; this.boost = false;
    this.keys = new Set();
    this.btn = { gas: false, brake: false, boost: false };
    this.joy = 0;
    this.tilt = false; this.tiltSteer = 0;
    this.onHornEvent = onHornEvent; // (isDown: boolean) => void
    this.onWheelie = onWheelie;
    this.autoGas = false;
    this._setupKeys();
    this._setupJoystick();
    this._setupButtons();
    this._setupTilt();
  }

  _setupKeys() {
    const isTyping = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
    addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      if (!e.repeat && (e.code === 'KeyE' || e.code === 'KeyQ')) this.onWheelie && this.onWheelie();
      if (!e.repeat && e.code === 'KeyH') this.onHornEvent && this.onHornEvent(true);
      this.keys.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      if (e.code === 'KeyH') this.onHornEvent && this.onHornEvent(false);
      this.keys.delete(e.code);
    });
    addEventListener('blur', () => {
      this.keys.clear();
      this.onHornEvent && this.onHornEvent(false);
    });
  }

  _setupJoystick() {
    const pad = document.getElementById('joy'), knob = document.getElementById('joyKnob');
    let id = null, cx = 0, cy = 0;
    const R = () => pad.clientWidth / 2 - 32;
    const move = (e) => {
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const L = Math.hypot(dx, dy), r = R();
      if (L > r) { dx = dx / L * r; dy = dy / L * r; }
      const sx = dx / r;
      this.joy = Math.abs(sx) < 0.08 ? 0 : sx;   // small dead zone, circular pad
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    pad.addEventListener('pointerdown', (e) => {
      id = e.pointerId; pad.setPointerCapture(id);
      const r = pad.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; move(e);
    });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; this.joy = 0; knob.style.transform = 'translate(0,0)'; };
    pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  }

  _setupButtons() {
    document.querySelectorAll('[data-btn]').forEach((el) => {
      const name = el.dataset.btn;
      const on = (e) => {
        e.preventDefault(); el.setPointerCapture?.(e.pointerId); el.classList.add('down');
        if (name === 'horn') this.onHornEvent && this.onHornEvent(true);
        else if (name === 'wheelie') this.onWheelie && this.onWheelie();
        else this.btn[name] = true;
        if (navigator.vibrate && name !== 'gas') navigator.vibrate(name === 'wheelie' ? 20 : 8);
      };
      const off = (e) => {
        e.preventDefault(); el.classList.remove('down');
        if (name === 'horn') this.onHornEvent && this.onHornEvent(false);
        else if (name !== 'wheelie') this.btn[name] = false;
      };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  _setupTilt() {
    addEventListener('deviceorientation', (e) => {
      if (e.beta == null) return;
      const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      let s = 0;
      if (ang === 90) s = e.beta / 22; else if (ang === 270 || ang === -90) s = -e.beta / 22; else s = e.gamma / 22;
      this.tiltSteer = Math.max(-1, Math.min(1, s));
    });
  }

  async enableTilt(on) {
    this.tilt = on;
    if (on && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
      try { await DeviceOrientationEvent.requestPermission(); } catch { /* ignore */ }
    }
  }

  poll() {
    const k = this.keys;
    let steer = 0;
    if (k.has('ArrowLeft') || k.has('KeyA')) steer -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) steer += 1;
    if (Math.abs(this.joy) > 0.05) steer = this.joy;
    if (this.tilt && Math.abs(this.tiltSteer) > 0.06 && !Math.abs(this.joy)) steer = this.tiltSteer;
    // smooth digital steering a little
    this.steer += (steer - this.steer) * (Math.abs(this.joy) > 0.05 ? 0.18 : 0.12);
    if (Math.abs(this.steer) < 0.01) this.steer = 0;
    const gasKey = k.has('ArrowUp') || k.has('KeyW');
    this.throttle = (gasKey || this.btn.gas || this.autoGas) ? 1 : 0;
    this.brake = (k.has('ArrowDown') || k.has('KeyS') || k.has('Space') || this.btn.brake) ? 1 : 0;
    if (this.brake) this.throttle = 0;
    this.boost = k.has('ShiftLeft') || k.has('ShiftRight') || this.btn.boost;
    return this;
  }
}
