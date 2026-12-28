// Tiny WebAudio synth: engine drone, horn, coin, crash. No asset files needed.
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.5; this.master.connect(ctx.destination);
    // single-cylinder "thumper": pulsed sawtooth through a low-pass, with gear-based rpm
    this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = ctx.createOscillator(); this.o2.type = 'triangle';
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 600; this.lp.Q.value = 1.2;
    this.trem = ctx.createGain(); this.trem.gain.value = 0.55;
    this.lfo = ctx.createOscillator(); this.lfo.type = 'sine'; this.lfo.frequency.value = 20;
    this.lfoDepth = ctx.createGain(); this.lfoDepth.gain.value = 0.45;
    this.lfo.connect(this.lfoDepth); this.lfoDepth.connect(this.trem.gain);
    this.eg = ctx.createGain(); this.eg.gain.value = 0.0;
    this.o1.connect(this.lp); this.o2.connect(this.lp); this.lp.connect(this.trem); this.trem.connect(this.eg); this.eg.connect(this.master);
    this.o1.start(); this.o2.start(); this.lfo.start();
    this.gear = 1; this.rpm = 1800;
    // continuous dual-tone motorcycle horn (for Push/Hold and Toggle modes)
    this.h1 = ctx.createOscillator(); this.h1.type = 'sawtooth'; this.h1.frequency.value = 420;
    this.h2 = ctx.createOscillator(); this.h2.type = 'square'; this.h2.frequency.value = 528;
    this.hlp = ctx.createBiquadFilter(); this.hlp.type = 'lowpass'; this.hlp.frequency.value = 1850;
    this.hg = ctx.createGain(); this.hg.gain.value = 0;
    this.h1.connect(this.hlp); this.h2.connect(this.hlp); this.hlp.connect(this.hg); this.hg.connect(this.master);
    this.h1.start(); this.h2.start();
    this.hornOn = false;
    const len = ctx.sampleRate * 0.6;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.5; }
  setHorn(on) {
    this.hornOn = !!on;
    if (!this.ctx || !this.hg) return;
    const t = this.ctx.currentTime;
    this.hg.gain.cancelScheduledValues(t);
    this.hg.gain.setTargetAtTime(on ? 0.14 : 0, t, 0.015);
  }
  engine(speed, throttle, on, pitch = 1, wheelie = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = Math.abs(speed);
    const tops = [6, 11, 16, 22, 42];          // m/s top of each gear
    let g = 0; while (g < 4 && v > tops[g]) g++;
    if (g !== this.gear - 1) { this.gear = g + 1; this.rpm -= 1500; }   // brief rpm drop on shift
    const lo = g ? tops[g - 1] * 0.7 : 0, ratio = Math.min(1, Math.max(0, (v - lo) / (tops[g] - lo)));
    const target = (1700 + ratio * 4300 + throttle * 700 + (wheelie ? 1100 : 0)) * pitch;
    this.rpm += (target - this.rpm) * 0.12;
    const fire = this.rpm / 120;                // 4-stroke single: one pulse per 2 revs
    this.lfo.frequency.setTargetAtTime(fire, t, 0.04);
    this.o1.frequency.setTargetAtTime(fire * 2.5, t, 0.04);
    this.o2.frequency.setTargetAtTime(fire * 1.25, t, 0.04);
    this.lp.frequency.setTargetAtTime(380 + this.rpm * 0.18 + throttle * 250 + (wheelie ? 300 : 0), t, 0.06);
    this.lfoDepth.gain.setTargetAtTime(0.5 - throttle * 0.15, t, 0.1);
    this.eg.gain.setTargetAtTime(on ? 0.05 + throttle * 0.035 + ratio * 0.02 + (wheelie ? 0.025 : 0) : 0, t, 0.1);
  }
  _tone(freq, dur, type = 'sine', vol = 0.2, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  horn() { this._tone(420, 0.3, 'sawtooth', 0.12); this._tone(528, 0.3, 'square', 0.1); }
  wheelie() { [220, 310, 440].forEach((f, i) => this._tone(f, 0.14, 'sawtooth', 0.14, i * 0.045)); }
  coin() { [988, 1319, 1760].forEach((f, i) => this._tone(f, 0.18, 'triangle', 0.18, i * 0.07)); }
  pickup() { [660, 880].forEach((f, i) => this._tone(f, 0.15, 'triangle', 0.16, i * 0.08)); }
  bad() { [330, 220].forEach((f, i) => this._tone(f, 0.25, 'sawtooth', 0.12, i * 0.12)); }
  fuel() { for (let i = 0; i < 5; i++) this._tone(1200 + i * 60, 0.05, 'square', 0.05, i * 0.08); }
  crash(power = 1) {
    if (!this.ctx) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const g = this.ctx.createGain(); g.gain.value = Math.min(0.9, 0.25 * power);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
    s.connect(f); f.connect(g); g.connect(this.master); s.start();
  }
}
