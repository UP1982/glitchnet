import type { Settings } from '../core/Settings';
import { MusicManager, type MusicMode } from './MusicManager';

type Bus = 'music' | 'sfx' | 'dialogue' | 'ambient';
export type Pos = { x: number; y: number; z: number };
export type Sfx =
  | 'click' | 'hover' | 'open' | 'close' | 'error' | 'place' | 'sell' | 'rotate' | 'upgrade' | 'coin' | 'research' | 'train' | 'trainDone' | 'level' | 'achievement'
  | 'jump' | 'land' | 'flash' | 'pickup' | 'door' | 'lock' | 'power' | 'powerdown' | 'repair' | 'scan' | 'patch' | 'magnet' | 'buffer' | 'phase' | 'debug' | 'firewall' | 'viewer'
  | 'hurt' | 'death' | 'alert' | 'sting' | 'screech' | 'thud' | 'glitch' | 'reverse' | 'checkpoint' | 'solve' | 'servo' | 'zap' | 'breath' | 'whisper' | 'decoy' | 'chime';

/** Every sound is synthesised. There are no audio files to load or license. */
export class AudioManager {
  ctx: AudioContext | null = null;
  private bus!: Record<Bus, GainNode>;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private echo!: GainNode;
  music: MusicManager | null = null;
  private loops: { src: AudioBufferSourceNode; gain: GainNode; pan: PannerNode; kind: string }[] = [];
  private loopBufs: Record<string, AudioBuffer> = {};
  private drone: { g: GainNode; o: OscillatorNode[]; f: BiquadFilterNode } | null = null;
  private listener = { x: 0, y: 0, z: 0 };
  private pending: MusicMode | null = null;
  private lastVoice = 0;
  constructor(private settings: () => Settings) {}

  /** Must be called from a user gesture. Safe to call repeatedly. */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(c.destination);
    this.master = c.createGain(); this.master.connect(comp);
    const mk = () => { const g = c.createGain(); g.connect(this.master); return g; };
    this.bus = { music: mk(), sfx: mk(), dialogue: mk(), ambient: mk() };
    // A short feedback delay stands in for a large room.
    this.echo = c.createGain(); this.echo.gain.value = 0.12;
    const d = c.createDelay(1), fb = c.createGain(), lp = c.createBiquadFilter();
    d.delayTime.value = 0.21; fb.gain.value = 0.42; lp.frequency.value = 1700;
    this.echo.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(this.bus.sfx);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.music = new MusicManager(c, this.bus.music, this.noise);
    if (this.pending) this.music.set(this.pending);
    this.applyVolumes();
    this.makeLoops();
  }
  applyVolumes() {
    if (!this.ctx) return;
    const v = this.settings().volume, t = this.ctx.currentTime;
    const loud = this.settings().noLoud ? 0.75 : 1;
    this.master.gain.setTargetAtTime(v.master * loud, t, 0.05);
    for (const b of ['music', 'sfx', 'dialogue', 'ambient'] as Bus[]) this.bus[b].gain.setTargetAtTime(v[b] * (b === 'music' ? 0.75 : 1), t, 0.05);
  }
  setMusic(m: MusicMode) { this.pending = m; this.music?.set(m); }
  mute(on: boolean) { if (this.ctx) this.master.gain.setTargetAtTime(on ? 0 : this.settings().volume.master, this.ctx.currentTime, 0.1); }
  setEcho(n: number) { if (this.ctx) this.echo.gain.setTargetAtTime(n, this.ctx.currentTime, 0.4); }

  setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number) {
    this.listener = { x, y, z };
    const l = this.ctx?.listener;
    if (!l) return;
    if (l.positionX) { const t = this.ctx!.currentTime; l.positionX.setTargetAtTime(x, t, 0.03); l.positionY.setTargetAtTime(y, t, 0.03); l.positionZ.setTargetAtTime(z, t, 0.03); l.forwardX.setTargetAtTime(fx, t, 0.03); l.forwardY.setTargetAtTime(fy, t, 0.03); l.forwardZ.setTargetAtTime(fz, t, 0.03); }
    else { l.setPosition(x, y, z); l.setOrientation(fx, fy, fz, 0, 1, 0); }
  }
  private out(bus: Bus, p?: Pos): AudioNode {
    if (!p || !this.ctx) return this.bus[bus];
    const n = this.ctx.createPanner();
    n.panningModel = 'HRTF'; n.distanceModel = 'inverse'; n.refDistance = 2.2; n.rolloffFactor = 1.3;
    n.positionX.value = p.x; n.positionY.value = p.y; n.positionZ.value = p.z;
    n.connect(this.bus[bus]);
    n.connect(this.echo);
    return n;
  }
  /** One oscillator note with pitch and volume envelopes. */
  private tone(o: AudioNode, type: OscillatorType, f0: number, f1: number, dur: number, vol: number, at = 0, attack = 0.005) {
    const c = this.ctx!, t = c.currentTime + at;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = type; osc.frequency.setValueAtTime(f0, t); osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(o); osc.start(t); osc.stop(t + dur + 0.05);
  }
  private hiss(o: AudioNode, type: BiquadFilterType, f0: number, f1: number, dur: number, vol: number, at = 0, q = 1, attack = 0.004) {
    const c = this.ctx!, t = c.currentTime + at;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(o); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  play(name: Sfx, p?: Pos, k = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (p && Math.hypot(p.x - this.listener.x, p.z - this.listener.z) > 45) return;
    const o = this.out('sfx', p), v = k * (p ? 1.6 : 1), T = this.tone.bind(this), H = this.hiss.bind(this);
    const soft = this.settings().noLoud ? 0.35 : 1;
    switch (name) {
      case 'click': T(o, 'triangle', 900, 620, 0.05, 0.12 * v); break;
      case 'hover': T(o, 'sine', 1400, 1500, 0.03, 0.025 * v); break;
      case 'open': T(o, 'sine', 420, 860, 0.14, 0.1 * v); H(o, 'bandpass', 900, 3200, 0.16, 0.04 * v); break;
      case 'close': T(o, 'sine', 760, 380, 0.12, 0.09 * v); break;
      case 'error': T(o, 'square', 190, 150, 0.12, 0.06 * v); T(o, 'square', 150, 120, 0.14, 0.06 * v, 0.1); break;
      case 'place': T(o, 'sine', 110, 48, 0.24, 0.5 * v); H(o, 'lowpass', 1800, 260, 0.2, 0.22 * v); T(o, 'triangle', 660, 990, 0.16, 0.08 * v, 0.12); break;
      case 'sell': T(o, 'triangle', 700, 300, 0.2, 0.12 * v); H(o, 'highpass', 3000, 900, 0.2, 0.05 * v); break;
      case 'rotate': H(o, 'bandpass', 1200, 1700, 0.07, 0.1 * v, 0, 3); break;
      case 'upgrade': [440, 554, 659, 880].forEach((f, i) => T(o, 'triangle', f, f, 0.22, 0.09 * v, i * 0.06)); break;
      case 'coin': T(o, 'triangle', 990, 990, 0.09, 0.09 * v); T(o, 'triangle', 1480, 1480, 0.22, 0.09 * v, 0.07); break;
      case 'research': [523, 659, 784, 1046].forEach((f, i) => T(o, 'sine', f, f, 0.4, 0.09 * v, i * 0.09)); break;
      case 'train': T(o, 'sawtooth', 70, 210, 0.7, 0.07 * v); T(o, 'sine', 300, 620, 0.7, 0.07 * v); break;
      case 'trainDone': [392, 523, 659, 784, 1046].forEach((f, i) => T(o, 'triangle', f, f, 0.6, 0.08 * v, i * 0.08)); break;
      case 'level': [523, 784, 1046, 1318].forEach((f, i) => T(o, 'triangle', f, f, 0.7, 0.09 * v, i * 0.11)); break;
      case 'achievement': [659, 830, 987, 1318].forEach((f, i) => T(o, 'sine', f, f * 1.003, 0.9, 0.09 * v, i * 0.07)); break;
      case 'jump': H(o, 'bandpass', 500, 900, 0.12, 0.05 * v); break;
      case 'land': T(o, 'sine', 95, 45, 0.16, 0.3 * v); H(o, 'lowpass', 900, 200, 0.12, 0.12 * v); break;
      case 'flash': T(o, 'square', 1900, 900, 0.02, 0.07 * v); T(o, 'square', 1100, 700, 0.02, 0.05 * v, 0.03); break;
      case 'pickup': T(o, 'triangle', 620, 1240, 0.14, 0.12 * v); T(o, 'sine', 1240, 1860, 0.2, 0.07 * v, 0.08); break;
      case 'door': H(o, 'bandpass', 260, 700, 0.6, 0.25 * v, 0, 1.4, 0.05); T(o, 'sine', 70, 110, 0.55, 0.22 * v, 0, 0.05); T(o, 'sine', 90, 40, 0.18, 0.3 * v, 0.52); break;
      case 'lock': T(o, 'square', 240, 90, 0.07, 0.12 * v); T(o, 'sine', 70, 40, 0.2, 0.3 * v, 0.06); break;
      case 'power': T(o, 'sawtooth', 38, 120, 1.4, 0.12 * v, 0, 0.1); T(o, 'sine', 60, 240, 1.4, 0.18 * v, 0, 0.1); H(o, 'bandpass', 300, 2400, 1.2, 0.05 * v); break;
      case 'powerdown': T(o, 'sawtooth', 170, 24, 1.7, 0.16 * v); T(o, 'sine', 240, 30, 1.6, 0.2 * v); break;
      case 'repair': for (let i = 0; i < 5; i++) { H(o, 'highpass', 4000, 7000, 0.05, 0.1 * v, i * 0.09); T(o, 'square', 1500 + i * 130, 900, 0.04, 0.03 * v, i * 0.09); } break;
      case 'scan': T(o, 'sine', 500, 2100, 0.55, 0.1 * v); T(o, 'sine', 505, 2130, 0.55, 0.08 * v, 0.06); break;
      case 'patch': for (let i = 0; i < 4; i++) T(o, 'triangle', 440 * 1.25 ** i, 440 * 1.25 ** i, 0.12, 0.1 * v, i * 0.07); break;
      case 'magnet': T(o, 'sawtooth', 90, 340, 0.6, 0.07 * v, 0, 0.1); T(o, 'sine', 180, 690, 0.6, 0.1 * v); break;
      case 'buffer': T(o, 'sine', 880, 110, 1, 0.16 * v); T(o, 'sine', 1320, 165, 1, 0.08 * v); break;
      case 'phase': H(o, 'bandpass', 3000, 300, 0.7, 0.14 * v, 0, 5); T(o, 'sine', 1200, 200, 0.6, 0.08 * v); break;
      case 'debug': for (let i = 0; i < 6; i++) T(o, 'square', 300 + ((i * 7919) % 900), 400, 0.05, 0.04 * v, i * 0.05); break;
      case 'firewall': T(o, 'sawtooth', 55, 165, 0.5, 0.18 * v); H(o, 'lowpass', 400, 4000, 0.5, 0.15 * v); break;
      case 'viewer': [330, 415, 494].forEach((f) => T(o, 'sine', f, f * 0.98, 1.6, 0.06 * v, 0, 0.5)); break;
      case 'hurt': T(o, 'sawtooth', 260, 60, 0.28, 0.18 * v * soft); H(o, 'bandpass', 1500, 300, 0.25, 0.2 * v * soft); break;
      case 'death': T(o, 'sawtooth', 320, 18, 1.6, 0.22 * v * soft); H(o, 'lowpass', 5000, 60, 1.4, 0.2 * v * soft); break;
      case 'alert': T(o, 'square', 620, 610, 0.13, 0.08 * v * soft); T(o, 'square', 820, 810, 0.2, 0.08 * v * soft, 0.15); break;
      case 'sting': [82, 87, 123, 185].forEach((f) => T(o, 'sawtooth', f, f * 0.96, 2.2, 0.075 * v * soft, 0, 0.02 / soft)); H(o, 'highpass', 5000, 1500, 0.9, 0.06 * v * soft); break;
      case 'screech': T(o, 'sawtooth', 1400, 300, 0.55, 0.13 * v * soft, 0, 0.03); T(o, 'square', 1870, 240, 0.5, 0.07 * v * soft, 0, 0.03); break;
      case 'thud': T(o, 'sine', 62, 28, 0.7, 0.55 * v * soft); H(o, 'lowpass', 300, 60, 0.6, 0.3 * v * soft); break;
      case 'glitch': for (let i = 0; i < 7; i++) (i % 2 ? T(o, 'square', 90 + Math.random() * 1700, 80 + Math.random() * 900, 0.035, 0.07 * v * soft, i * 0.035) : H(o, 'bandpass', 800 + Math.random() * 4000, 600, 0.03, 0.12 * v * soft, i * 0.035, 4)); break;
      case 'reverse': T(o, 'triangle', 500, 700, 1, 0.09 * v, 0, 0.9); H(o, 'bandpass', 600, 2600, 1, 0.1 * v, 0, 2, 0.9); break;
      case 'checkpoint': [392, 587, 784].forEach((f, i) => T(o, 'sine', f, f, 1.1, 0.08 * v, i * 0.13, 0.03)); break;
      case 'solve': [523, 659, 784, 1046, 1318].forEach((f, i) => T(o, 'triangle', f, f, 0.5, 0.08 * v, i * 0.07)); break;
      case 'servo': T(o, 'sawtooth', 210, 330, 0.2, 0.03 * v); T(o, 'sawtooth', 330, 200, 0.22, 0.03 * v, 0.2); break;
      case 'zap': H(o, 'highpass', 6000, 2000, 0.12, 0.2 * v * soft); T(o, 'sawtooth', 1100, 90, 0.1, 0.12 * v * soft); break;
      case 'breath': H(o, 'bandpass', 420, 760, 0.8, 0.05 * v, 0, 1.6, 0.35); H(o, 'bandpass', 700, 330, 1, 0.045 * v, 0.95, 1.6, 0.3); break;
      case 'whisper': for (let i = 0; i < 6; i++) H(o, 'bandpass', 1300 + Math.random() * 2600, 1300 + Math.random() * 2600, 0.14, 0.05 * v, i * 0.15, 7, 0.04); break;
      case 'decoy': T(o, 'square', 1200, 1200, 0.08, 0.1 * v); T(o, 'square', 900, 900, 0.08, 0.1 * v, 0.12); break;
      case 'chime': T(o, 'sine', 1046, 1046, 0.7, 0.06 * v); T(o, 'sine', 1568, 1568, 0.6, 0.04 * v, 0.05); break;
    }
  }
  step(surface: string, loud: number, p?: Pos) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const o = this.out('sfx', p), v = 0.05 + loud * 0.16, j = 0.9 + Math.random() * 0.2;
    if (surface === 'soft') this.hiss(o, 'lowpass', 420 * j, 140, 0.1, v * 0.9);
    else if (surface === 'glass') { this.tone(o, 'sine', 1300 * j, 900, 0.05, v * 0.35); this.hiss(o, 'highpass', 3000, 1800, 0.05, v * 0.4); }
    else if (surface === 'digital') { this.tone(o, 'triangle', 340 * j, 240, 0.08, v * 0.6); this.tone(o, 'sine', 1020 * j, 980, 0.12, v * 0.18); }
    else if (surface === 'grate') { this.tone(o, 'square', 240 * j, 170, 0.05, v * 0.18); this.hiss(o, 'bandpass', 2300 * j, 1200, 0.09, v * 0.7, 0, 3); }
    else { this.tone(o, 'sine', 130 * j, 70, 0.08, v * 0.9); this.hiss(o, 'bandpass', 1500 * j, 700, 0.06, v * 0.6, 0, 1.5); }
  }
  /** NEXUS speaks in shaped tones that follow the rhythm of the words. Subtitles carry the meaning. */
  voice(text: string, tone: number) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, now = c.currentTime;
    if (now < this.lastVoice) return;
    const o = this.bus.dialogue, base = 150 - tone * 45;
    let t = 0;
    for (const w of text.split(' ').slice(0, 26)) {
      const n = Math.max(1, Math.min(4, Math.round(w.length / 2.6)));
      for (let i = 0; i < n; i++) {
        const h = (w.charCodeAt(i % w.length) * 31 + i * 17) % 12, f = base * 2 ** (h / 24);
        this.tone(o, 'sawtooth', f, f * 0.94, 0.095, 0.05, t, 0.015);
        this.tone(o, 'sine', f * 2.01, f * 1.9, 0.095, 0.07, t, 0.015);
        if (tone > 0.6) this.tone(o, 'square', f * 0.5, f * 0.47, 0.1, 0.03, t, 0.02);
        t += 0.068;
      }
      t += /[.,?!]$/.test(w) ? 0.2 : 0.035;
    }
    this.lastVoice = now + t * 0.8;
  }

  // Looping machine and hazard sounds
  private makeLoops() {
    const c = this.ctx!, sr = c.sampleRate, n = sr * 2;
    const make = (f: (t: number, i: number) => number) => { const b = c.createBuffer(1, n, sr), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = f(i / sr, i); return b; };
    const s = (f: number, t: number) => Math.sin(t * f * 6.28318);
    let lp = 0, lp2 = 0;
    this.loopBufs = {
      fan: make((t) => { lp += (Math.random() * 2 - 1 - lp) * 0.08; return lp * 0.9 + s(92, t) * 0.05 + s(184, t) * 0.03; }),
      hum: make((t) => s(55, t) * 0.3 + s(110, t) * 0.18 + s(220.5, t) * 0.06 * (0.6 + 0.4 * s(0.5, t))),
      pump: make((t) => { lp2 += (Math.random() * 2 - 1 - lp2) * 0.03; const p = Math.max(0, s(1.5, t)); return lp2 * (0.6 + p) + s(48, t) * 0.22 * p; }),
      click: make((t) => ((t * 7) % 1 < 0.012 && Math.floor(t * 7) % 3 ? (Math.random() - 0.5) * 0.5 : 0) + s(300, t) * 0.008),
      servo: make((t) => s(180 + 60 * s(0.5, t), t) * 0.05 * (0.5 + 0.5 * s(1, t))),
      chime: make((t) => s(660, t) * 0.03 * Math.exp(-((t * 0.5) % 1) * 5) + s(990, t) * 0.02 * Math.exp(-((t * 0.5 + 0.4) % 1) * 5)),
      reactor: make((t) => s(38, t) * 0.3 + s(76, t) * 0.18 + s(114, t) * 0.08 * (0.5 + 0.5 * s(2, t))),
      arc: make(() => (Math.random() < 0.04 ? (Math.random() - 0.5) * 1.2 : (Math.random() - 0.5) * 0.06)),
      enemy: make((t) => s(66 + 6 * s(3, t), t) * 0.2 + (Math.random() - 0.5) * 0.12 * Math.max(0, s(4, t))),
    };
  }
  /** Assigns a small number of positional loops to the nearest emitters. Call a few times a second. */
  setEmitters(list: { x: number; y: number; z: number; kind: string; vol: number }[]) {
    if (!this.ctx || !this.loopBufs.fan) return;
    const l = this.listener, c = this.ctx;
    const near = list.map((e) => ({ e, d: Math.hypot(e.x - l.x, e.z - l.z) })).filter((x) => x.d < 22).sort((a, b) => a.d - b.d).slice(0, 7).map((x) => x.e);
    while (this.loops.length < 7) {
      const src = c.createBufferSource(), gain = c.createGain(), pan = c.createPanner();
      gain.gain.value = 0; pan.refDistance = 1.6; pan.rolloffFactor = 1.6; pan.panningModel = 'equalpower';
      src.connect(gain); gain.connect(pan); pan.connect(this.bus.ambient);
      this.loops.push({ src, gain, pan, kind: '' });
    }
    this.loops.forEach((s, i) => {
      const e = near[i];
      if (!e) { s.gain.gain.setTargetAtTime(0, c.currentTime, 0.2); return; }
      if (s.kind !== e.kind) {
        if (s.kind) s.src.stop();
        s.src = c.createBufferSource(); s.src.buffer = this.loopBufs[e.kind] ?? this.loopBufs.hum; s.src.loop = true; s.src.connect(s.gain); s.src.start(0, Math.random() * 1.5); s.kind = e.kind;
      }
      s.pan.positionX.value = e.x; s.pan.positionY.value = e.y; s.pan.positionZ.value = e.z;
      s.gain.gain.setTargetAtTime(e.vol * 0.8, c.currentTime, 0.25);
    });
  }
  /** Low room tone. Deepens with corruption. */
  setDrone(level: number, freq = 48, dark = 0.3) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    if (!this.drone) {
      const g = c.createGain(), f = c.createBiquadFilter();
      g.gain.value = 0; f.type = 'lowpass'; f.connect(g); g.connect(this.bus.ambient);
      const o = [1, 1.006, 1.498].map((k) => { const x = c.createOscillator(); x.type = 'sawtooth'; x.frequency.value = 48 * k; const og = c.createGain(); og.gain.value = 0.2; x.connect(og); og.connect(f); x.start(); return x; });
      this.drone = { g, o, f };
    }
    this.drone.g.gain.setTargetAtTime(level, t, 1.2);
    this.drone.f.frequency.setTargetAtTime(90 + (1 - dark) * 320, t, 1);
    this.drone.o.forEach((x, i) => x.frequency.setTargetAtTime(freq * [1, 1.006, 1.498 - dark * 0.08][i], t, 1.5));
  }
}
