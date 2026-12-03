/**
 * audio.js
 * All sound effects are synthesized live with the Web Audio API.
 * No audio files are loaded.
 */

const MUTE_KEY = 'alorika_sim_muted';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfx = null;
    this.ambience = null;
    this.fanGain = null;
    this.humGain = null;
    this.noiseBuffer = null;
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
    this.volumes = { master: 0.9, sfx: 0.8, ambience: 0.5 };
    this.lastStep = 0;
  }

  /** Must be called from a user gesture (browser autoplay policy). */
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volumes.master;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = this.volumes.sfx;
    this.sfx.connect(this.master);

    this.noiseBuffer = this.makeNoiseBuffer(2);
    this.startAmbience();
  }

  get ready() {
    return !!this.ctx;
  }

  makeNoiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // light pinking so the noise is less harsh
      last = 0.97 * last + 0.03 * white;
      data[i] = white * 0.6 + last * 3;
    }
    return buf;
  }

  startAmbience() {
    const c = this.ctx;
    this.ambience = c.createGain();
    this.ambience.gain.value = this.volumes.ambience;
    this.ambience.connect(this.master);

    // HVAC / office room tone
    const room = c.createBufferSource();
    room.buffer = this.noiseBuffer;
    room.loop = true;
    const roomLp = c.createBiquadFilter();
    roomLp.type = 'lowpass';
    roomLp.frequency.value = 260;
    const roomGain = c.createGain();
    roomGain.gain.value = 0.05;
    room.connect(roomLp).connect(roomGain).connect(this.ambience);
    room.start();

    // server fans (louder in the equipment room)
    const fan = c.createBufferSource();
    fan.buffer = this.noiseBuffer;
    fan.loop = true;
    fan.playbackRate.value = 0.7;
    const fanBp = c.createBiquadFilter();
    fanBp.type = 'bandpass';
    fanBp.frequency.value = 900;
    fanBp.Q.value = 0.6;
    this.fanGain = c.createGain();
    this.fanGain.gain.value = 0.0;
    fan.connect(fanBp).connect(this.fanGain).connect(this.ambience);
    fan.start();

    // electrical hum
    const hum = c.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 60;
    this.humGain = c.createGain();
    this.humGain.gain.value = 0.006;
    hum.connect(this.humGain).connect(this.ambience);
    hum.start();
  }

  setZone(zoneKey) {
    if (!this.ctx || !this.fanGain) return;
    const now = this.ctx.currentTime;
    const inServer = zoneKey === 'equipment';
    this.fanGain.gain.cancelScheduledValues(now);
    this.fanGain.gain.setTargetAtTime(inServer ? 0.07 : 0.0, now, 0.6);
    this.humGain.gain.setTargetAtTime(inServer ? 0.016 : 0.006, now, 0.6);
  }

  setServerFans(on) {
    if (!this.ctx || !this.fanGain) return;
    const now = this.ctx.currentTime;
    this.fanGain.gain.setTargetAtTime(on ? 0.07 : 0.015, now, 0.4);
  }

  setMuted(muted) {
    this.muted = muted;
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    if (this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(muted ? 0 : this.volumes.master, now, 0.05);
    }
  }

  /** Updates per-channel gain levels (0..1 inputs) from the Settings panel. */
  setVolumes({ master = null, sfx = null, ambience = null } = {}) {
    const clamp01 = (v) => Math.max(0, Math.min(1, Number(v)));
    if (master != null) this.volumes.master = clamp01(master) * 0.95;
    if (sfx != null) this.volumes.sfx = clamp01(sfx);
    if (ambience != null) this.volumes.ambience = clamp01(ambience) * 0.75;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.master && !this.muted) {
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.volumes.master, now, 0.04);
    }
    if (this.sfx) {
      this.sfx.gain.cancelScheduledValues(now);
      this.sfx.gain.setTargetAtTime(this.volumes.sfx, now, 0.04);
    }
    if (this.ambience) {
      this.ambience.gain.cancelScheduledValues(now);
      this.ambience.gain.setTargetAtTime(this.volumes.ambience, now, 0.06);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /* ---------------- primitives ---------------- */

  tone({ type = 'sine', freq = 440, freqEnd = null, start = 0, dur = 0.2, gain = 0.3, attack = 0.005, release = null, filter = null, dest = null }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t0 = c.currentTime + start;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
    const g = c.createGain();
    const rel = release ?? dur * 0.8;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.setValueAtTime(gain, t0 + Math.max(attack, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (filter) {
      const f = c.createBiquadFilter();
      f.type = filter.type || 'lowpass';
      f.frequency.value = filter.freq || 1200;
      f.Q.value = filter.q || 0.7;
      node.connect(f);
      node = f;
    }
    node.connect(g).connect(dest || this.sfx);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ start = 0, dur = 0.1, gain = 0.3, type = 'bandpass', freq = 2000, freqEnd = null, q = 1, attack = 0.002 }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t0 = c.currentTime + start;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.05);
  }

  /* ---------------- game sounds ---------------- */

  ping() {
    this.tone({ type: 'sine', freq: 1318.5, dur: 0.16, gain: 0.22, release: 0.12 });
    this.tone({ type: 'sine', freq: 1760, start: 0.11, dur: 0.38, gain: 0.2, release: 0.3 });
    this.tone({ type: 'sine', freq: 1760, start: 0.3, dur: 0.3, gain: 0.05, release: 0.25 });
  }

  click() {
    this.noise({ dur: 0.045, gain: 0.5, freq: 3200, q: 2 });
    this.tone({ type: 'square', freq: 1800, freqEnd: 900, dur: 0.03, gain: 0.08, filter: { freq: 3000 } });
    this.tone({ type: 'sine', freq: 160, freqEnd: 70, dur: 0.08, gain: 0.25 });
  }

  unplug() {
    this.noise({ dur: 0.07, gain: 0.35, freq: 1400, freqEnd: 600, q: 1.5 });
    this.tone({ type: 'triangle', freq: 600, freqEnd: 220, dur: 0.09, gain: 0.12 });
  }

  beep() {
    this.tone({ type: 'square', freq: 988, dur: 0.09, gain: 0.08, filter: { freq: 2500 } });
    this.tone({ type: 'sine', freq: 1976, start: 0.09, dur: 0.12, gain: 0.1 });
  }

  buzz() {
    this.tone({ type: 'sawtooth', freq: 130, dur: 0.38, gain: 0.18, filter: { freq: 900 }, release: 0.1 });
    this.tone({ type: 'sawtooth', freq: 138, dur: 0.38, gain: 0.14, filter: { freq: 900 }, release: 0.1 });
    this.tone({ type: 'square', freq: 92, start: 0.02, dur: 0.3, gain: 0.06, filter: { freq: 500 } });
  }

  chime() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this.tone({ type: 'triangle', freq: f, start: i * 0.09, dur: 0.6, gain: 0.16, release: 0.5 });
      this.tone({ type: 'sine', freq: f * 2, start: i * 0.09, dur: 0.4, gain: 0.04, release: 0.35 });
    });
    this.noise({ start: 0.35, dur: 0.6, gain: 0.05, type: 'highpass', freq: 6000, q: 0.5 });
  }

  pickup() {
    this.tone({ type: 'sine', freq: 420, freqEnd: 980, dur: 0.18, gain: 0.18 });
    this.noise({ dur: 0.15, gain: 0.08, freq: 1800, freqEnd: 4000, q: 1 });
  }

  drop() {
    this.tone({ type: 'sine', freq: 180, freqEnd: 60, dur: 0.2, gain: 0.3 });
    this.noise({ dur: 0.12, gain: 0.2, type: 'lowpass', freq: 900 });
  }

  whoosh() {
    this.noise({ dur: 0.55, gain: 0.25, type: 'bandpass', freq: 400, freqEnd: 3200, q: 0.8, attack: 0.2 });
  }

  step(zone = 'hub') {
    const now = performance.now();
    if (now - this.lastStep < 120) return;
    this.lastStep = now;
    const jitter = 0.9 + Math.random() * 0.2;
    if (zone === 'equipment') {
      // hollow metallic raised-floor tile clack
      this.noise({ dur: 0.05, gain: 0.085, type: 'bandpass', freq: 1350 * jitter, q: 1.8 });
      this.tone({ type: 'triangle', freq: 195 * jitter, freqEnd: 105, dur: 0.055, gain: 0.05 });
    } else if (zone === 'hallway') {
      // crisp wood-vinyl plank heel tap
      this.noise({ dur: 0.05, gain: 0.075, type: 'bandpass', freq: 940 * jitter, q: 1.2 });
      this.tone({ type: 'sine', freq: 230 * jitter, freqEnd: 120, dur: 0.045, gain: 0.04 });
    } else {
      // soft corporate carpet thud
      this.noise({ dur: 0.07, gain: 0.065, type: 'lowpass', freq: 360 * jitter });
    }
  }

  powerDown() {
    this.tone({ type: 'sine', freq: 620, freqEnd: 60, dur: 0.7, gain: 0.15 });
    this.noise({ dur: 0.6, gain: 0.06, type: 'lowpass', freq: 1200, freqEnd: 120 });
  }

  bootUp() {
    this.tone({ type: 'sine', freq: 90, freqEnd: 520, dur: 0.8, gain: 0.12 });
    this.tone({ type: 'triangle', freq: 880, start: 0.75, dur: 0.15, gain: 0.08 });
    this.tone({ type: 'triangle', freq: 1320, start: 0.9, dur: 0.22, gain: 0.08 });
  }

  tick() {
    this.tone({ type: 'square', freq: 1500, dur: 0.035, gain: 0.05, filter: { freq: 3500 } });
  }

  phoneOpen() {
    this.noise({ dur: 0.12, gain: 0.06, freq: 2500, freqEnd: 5000, q: 0.8 });
    this.tone({ type: 'sine', freq: 660, freqEnd: 990, dur: 0.08, gain: 0.05 });
  }

  phoneClose() {
    this.noise({ dur: 0.1, gain: 0.05, freq: 3500, freqEnd: 1500, q: 0.8 });
  }

  tap() {
    this.tone({ type: 'sine', freq: 1200, dur: 0.03, gain: 0.05 });
  }

  typing() {
    this.noise({ dur: 0.02, gain: 0.03, freq: 4000, q: 3 });
  }

  postFail() {
    // 3 short BIOS DRAM error beeps
    [0, 0.22, 0.44].forEach((s) => {
      this.tone({ type: 'square', freq: 880, start: s, dur: 0.13, gain: 0.1, filter: { freq: 2200 } });
    });
  }

  postOk() {
    this.tone({ type: 'square', freq: 1046.5, dur: 0.12, gain: 0.09, filter: { freq: 2600 } });
    this.tone({ type: 'triangle', freq: 1318.5, start: 0.18, dur: 0.22, gain: 0.1 });
  }

  spark() {
    this.noise({ dur: 0.12, gain: 0.45, type: 'highpass', freq: 4200, q: 1.5 });
    this.tone({ type: 'sawtooth', freq: 240, freqEnd: 80, dur: 0.14, gain: 0.14, filter: { freq: 1400 } });
  }

  screw() {
    this.noise({ dur: 0.16, gain: 0.16, type: 'bandpass', freq: 2200, freqEnd: 3400, q: 2.5 });
    this.tone({ type: 'triangle', freq: 520, freqEnd: 780, dur: 0.14, gain: 0.06 });
  }

  ramClick() {
    this.noise({ dur: 0.035, gain: 0.35, freq: 3800, q: 2.5 });
    this.noise({ start: 0.065, dur: 0.04, gain: 0.42, freq: 4200, q: 2.5 });
    this.tone({ type: 'sine', freq: 260, freqEnd: 120, start: 0.06, dur: 0.07, gain: 0.18 });
  }

  keyClick() {
    this.noise({ dur: 0.022, gain: 0.14, type: 'highpass', freq: 3200, q: 1.8 });
    this.tone({ type: 'triangle', freq: 1400, freqEnd: 800, dur: 0.02, gain: 0.04 });
  }

  ring() {
    [0, 0.24].forEach((s) => {
      this.tone({ type: 'sine', freq: 1174.66, start: s, dur: 0.16, gain: 0.16, release: 0.1 });
      this.tone({ type: 'sine', freq: 1567.98, start: s + 0.08, dur: 0.16, gain: 0.16, release: 0.1 });
    });
  }

  coffeeBoost() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone({ type: 'sine', freq: f, start: i * 0.06, dur: 0.22, gain: 0.14, release: 0.16 });
    });
  }

  testerBeep(ok = true) {
    if (ok) this.tone({ type: 'sine', freq: 1680, dur: 0.055, gain: 0.09, release: 0.04 });
    else this.tone({ type: 'sawtooth', freq: 240, dur: 0.11, gain: 0.1, filter: { freq: 700 } });
  }

  comboChime(level = 2) {
    const scale = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
    const f = scale[Math.min(scale.length - 1, Math.max(0, level - 2))];
    this.tone({ type: 'triangle', freq: f, dur: 0.14, gain: 0.11, release: 0.1 });
    this.tone({ type: 'sine', freq: f * 1.5, start: 0.06, dur: 0.22, gain: 0.09, release: 0.18 });
  }

  printerJam() {
    // mechanical stepper whir + paper crunch + office error beep
    this.tone({ type: 'sawtooth', freq: 210, freqEnd: 155, dur: 0.22, gain: 0.08, filter: { freq: 750 } });
    this.noise({ start: 0.18, dur: 0.16, gain: 0.22, type: 'bandpass', freq: 1800, freqEnd: 850, q: 1.4 });
    this.tone({ type: 'square', freq: 520, start: 0.38, dur: 0.11, gain: 0.07, filter: { freq: 1800 } });
    this.tone({ type: 'square', freq: 392, start: 0.52, dur: 0.18, gain: 0.07, filter: { freq: 1600 } });
  }

  waterPour() {
    // refreshing water cooler pour + two bubbly jug glugs
    this.noise({ dur: 0.34, gain: 0.14, type: 'bandpass', freq: 1400, freqEnd: 2400, q: 2.2, attack: 0.04 });
    this.tone({ type: 'sine', freq: 260, freqEnd: 480, start: 0.08, dur: 0.1, gain: 0.11 });
    this.tone({ type: 'sine', freq: 320, freqEnd: 590, start: 0.22, dur: 0.11, gain: 0.1 });
  }

  brownout() {
    // electrical sag hum + UPS switching onto battery beeps
    this.tone({ type: 'sawtooth', freq: 120, freqEnd: 48, dur: 0.65, gain: 0.12, filter: { freq: 340 } });
    this.tone({ type: 'square', freq: 1480, start: 0.55, dur: 0.12, gain: 0.09, filter: { freq: 2800 } });
    this.tone({ type: 'square', freq: 1480, start: 1.15, dur: 0.12, gain: 0.09, filter: { freq: 2800 } });
  }

  coolWhoosh() {
    // crisp cold-air AC compressor spin-up rush
    this.noise({ dur: 0.45, gain: 0.16, type: 'bandpass', freq: 700, freqEnd: 1900, q: 1.1, attack: 0.08 });
    this.tone({ type: 'sine', freq: 180, freqEnd: 340, dur: 0.35, gain: 0.07 });
  }
}
