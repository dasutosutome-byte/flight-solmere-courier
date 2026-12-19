// Generated WebAudio: propeller engine hum, wind, ring chimes, landing thump.
// Everything is synthesised; no audio assets, starts on the first user gesture.

export class FlightAudio {
  constructor() { this.ctx = null; this.muted = false; }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows throttle/rpm.
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 2;
    this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator(); this.osc2.type = 'square';
    const g2 = ctx.createGain(); g2.gain.value = 0.4;
    this.osc1.connect(lp); this.osc2.connect(g2); g2.connect(lp);
    lp.connect(this.engGain); this.engGain.connect(this.master);
    this.osc1.start(); this.osc2.start();
    // Wind: filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 480; bp.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master);
    noise.start();
  }

  update(rpm, speedKt, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 42 + rpm * 68;
    this.osc1.frequency.setTargetAtTime(f, t, 0.08);
    this.osc2.frequency.setTargetAtTime(f * 2.02, t, 0.08);
    this.engGain.gain.setTargetAtTime(flying ? 0.05 + rpm * 0.1 : 0, t, 0.15);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.14, speedKt / 900) : 0, t, 0.2);
  }

  tone(freq, dur, type = 'sine', vol = 0.16, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  chime(perfect) { this.tone(880, 0.5); this.tone(1318, 0.65, 'sine', 0.14, 0.09); if (perfect) this.tone(1760, 0.8, 'sine', 0.12, 0.18); }
  warn() { this.tone(196, 0.22, 'square', 0.07); }
  thump(hard) { this.tone(hard ? 55 : 78, 0.4, 'sine', 0.3); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.7, 'triangle', 0.16, i * 0.13)); }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
