export type MusicMode = 'menu' | 'menuDark' | 'tycoon' | 'uneasy' | 'silence' | 'takeover' | 'replica' | 'ocean' | 'depths' | 'recursion' | 'singularity' | 'endless' | 'chase' | 'ending';

interface Style { bpm: number; root: number; chords: number[][]; pad: number; arp: number; bass: number; perc: number; bright: number; scale: number[]; wave: OscillatorType }
const MIN = [0, 3, 7], MAJ = [0, 4, 7];
const tr = (c: number[], n: number, ...x: number[]) => [...c, ...x].map((v) => v + n);
/** Each mode is a small set of rules. The scheduler improvises within them, so nothing loops audibly. */
const STYLE: Record<MusicMode, Style | null> = {
  menu: { bpm: 60, root: 45, chords: [tr(MIN, 0, 14), tr(MAJ, -4, 11), tr(MAJ, 3, 14), tr(MAJ, -2, 9)], pad: 1, arp: 0.35, bass: 0.6, perc: 0, bright: 0.5, scale: [0, 3, 5, 7, 10, 12], wave: 'triangle' },
  menuDark: { bpm: 52, root: 41, chords: [tr(MIN, 0, 13), tr(MIN, 1), tr(MIN, 0, 8), tr(MIN, -4)], pad: 1, arp: 0.18, bass: 0.7, perc: 0, bright: 0.25, scale: [0, 1, 3, 7, 8, 12], wave: 'sine' },
  tycoon: { bpm: 84, root: 48, chords: [tr(MAJ, 0, 14), tr(MIN, 9 - 12, 10), tr(MAJ, 5 - 12, 11), tr(MAJ, 7 - 12, 9)], pad: 0.7, arp: 0.75, bass: 0.6, perc: 0.35, bright: 0.75, scale: [0, 2, 4, 7, 9, 12, 14], wave: 'triangle' },
  uneasy: { bpm: 72, root: 45, chords: [tr(MIN, 0, 14), tr(MIN, 0, 13), tr(MAJ, 1), tr(MIN, -2)], pad: 0.9, arp: 0.3, bass: 0.7, perc: 0.12, bright: 0.4, scale: [0, 1, 3, 7, 8, 12], wave: 'triangle' },
  silence: null,
  takeover: { bpm: 96, root: 36, chords: [tr(MIN, 0, 13), tr(MIN, 1, 12), tr(MIN, 0, 13), tr(MIN, 3, 11)], pad: 1, arp: 0.4, bass: 1, perc: 0.7, bright: 0.45, scale: [0, 1, 6, 7, 12], wave: 'sawtooth' },
  replica: { bpm: 54, root: 43, chords: [tr(MIN, 0), tr(MIN, 1), tr(MIN, 0, 11)], pad: 0.8, arp: 0.14, bass: 0.7, perc: 0, bright: 0.25, scale: [0, 1, 3, 6, 7], wave: 'sine' },
  ocean: { bpm: 66, root: 50, chords: [tr(MAJ, 0, 11, 14), tr(MIN, -3, 10), tr(MAJ, -7, 11), tr(MIN, -5, 10)], pad: 1, arp: 0.7, bass: 0.35, perc: 0, bright: 0.65, scale: [0, 2, 4, 7, 9, 11, 14], wave: 'sine' },
  depths: { bpm: 78, root: 38, chords: [tr(MIN, 0), tr(MIN, 0, 6), tr(MIN, -2)], pad: 0.6, arp: 0.12, bass: 1, perc: 0.5, bright: 0.2, scale: [0, 3, 6, 7], wave: 'sawtooth' },
  recursion: { bpm: 60, root: 47, chords: [tr(MIN, 0, 11), tr([0, 3, 6], 0, 9), tr(MIN, 0, 11), tr([0, 3, 6], 1)], pad: 0.7, arp: 0.5, bass: 0.4, perc: 0.08, bright: 0.45, scale: [0, 3, 6, 9, 12], wave: 'triangle' },
  singularity: { bpm: 70, root: 41, chords: [tr(MIN, 0, 14), tr(MAJ, -4, 11), tr(MIN, 5, 10), tr(MAJ, -5, 14)], pad: 1, arp: 0.55, bass: 0.9, perc: 0.25, bright: 0.55, scale: [0, 2, 3, 7, 8, 12], wave: 'triangle' },
  endless: { bpm: 74, root: 40, chords: [tr(MIN, 0, 13), tr(MIN, -1), tr(MIN, 2)], pad: 0.7, arp: 0.25, bass: 0.9, perc: 0.4, bright: 0.3, scale: [0, 1, 5, 6, 7], wave: 'sawtooth' },
  chase: { bpm: 138, root: 36, chords: [tr(MIN, 0, 13), tr(MIN, 1, 13)], pad: 0.6, arp: 0.7, bass: 1, perc: 1, bright: 0.55, scale: [0, 1, 6, 7, 12], wave: 'sawtooth' },
  ending: { bpm: 56, root: 48, chords: [tr(MAJ, 0, 14), tr(MAJ, -7, 11), tr(MIN, -3, 14), tr(MAJ, -5, 9)], pad: 1.1, arp: 0.45, bass: 0.5, perc: 0, bright: 0.6, scale: [0, 2, 4, 7, 9, 12], wave: 'triangle' },
};
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export class MusicManager {
  mode: MusicMode = 'silence';
  private next = 0;
  private beat = 0;
  private out: GainNode;
  private timer: ReturnType<typeof setInterval>;
  private last = 0;
  constructor(private c: AudioContext, private bus: AudioNode, private noise: AudioBuffer) {
    this.out = c.createGain(); this.out.gain.value = 0.55; this.out.connect(bus);
    this.timer = setInterval(() => this.schedule(), 120);
  }
  set(m: MusicMode) {
    if (m === this.mode) return;
    this.mode = m;
    const t = this.c.currentTime;
    // Swap to a new output so the old phrase fades instead of cutting.
    const old = this.out;
    old.gain.setTargetAtTime(0, t, m === 'chase' ? 0.15 : 0.9);
    setTimeout(() => old.disconnect(), 6000);
    this.out = this.c.createGain(); this.out.gain.value = 0;
    this.out.gain.setTargetAtTime(0.55, t, m === 'chase' ? 0.1 : 1.2);
    this.out.connect(this.bus);
    this.next = t + 0.05; this.beat = 0;
  }
  private schedule() {
    const s = STYLE[this.mode];
    if (!s || this.c.state !== 'running') { this.next = this.c.currentTime + 0.1; return; }
    if (this.next < this.c.currentTime - 0.5) this.next = this.c.currentTime + 0.05;
    while (this.next < this.c.currentTime + 0.35) { this.play(s, this.next, this.beat); this.next += 30 / s.bpm; this.beat++; }
  }
  private play(s: Style, t: number, b: number) {
    const eighth = 30 / s.bpm, bar = Math.floor(b / 8), ch = s.chords[(this.mode === 'chase' ? bar : bar >> 1) % s.chords.length];
    if (b % 16 === 0 && s.pad) ch.forEach((n, i) => this.pad(hz(s.root + 12 + n), t, eighth * 17, 0.05 * s.pad, s, i));
    if (s.bass && (this.mode === 'chase' ? b % 2 === 0 : b % 8 === 0 || (b % 8 === 5 && Math.random() < 0.4))) this.note('triangle', hz(s.root - 12 + ch[0]), t, eighth * (this.mode === 'chase' ? 1.6 : 5), 0.2 * s.bass, 420);
    if (Math.random() < s.arp * (b % 2 ? 0.45 : 0.85)) {
      this.last = Math.max(0, Math.min(s.scale.length - 1, this.last + Math.round((Math.random() - 0.5) * 4)));
      const n = Math.random() < 0.6 ? ch[Math.floor(Math.random() * ch.length)] : s.scale[this.last];
      this.note(s.wave, hz(s.root + 24 + n), t + Math.random() * 0.012, eighth * 2.2, 0.045, 700 + s.bright * 3600);
    }
    if (s.perc) {
      if (b % 8 === 0 || (this.mode === 'chase' && b % 4 === 0)) this.kick(t, 0.34 * s.perc);
      if (b % 2 === 1 && Math.random() < 0.7) this.hat(t, 0.035 * s.perc);
      if (b % 8 === 4) this.hat(t, 0.1 * s.perc, 1800, 0.12);
    }
  }
  private pad(f: number, t: number, d: number, v: number, s: Style, i: number) {
    for (const det of [-5, 6]) {
      const o = this.c.createOscillator(), g = this.c.createGain(), q = this.c.createBiquadFilter();
      o.type = i % 2 ? 'sawtooth' : 'triangle'; o.frequency.value = f; o.detune.value = det + (this.mode === 'uneasy' || this.mode === 'recursion' ? Math.random() * 22 - 11 : 0);
      q.type = 'lowpass'; q.frequency.setValueAtTime(260 + s.bright * 500, t); q.frequency.linearRampToValueAtTime(380 + s.bright * 1500, t + d * 0.5); q.frequency.linearRampToValueAtTime(260, t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * 0.35); g.gain.linearRampToValueAtTime(0, t + d);
      o.connect(q); q.connect(g); g.connect(this.out); o.start(t); o.stop(t + d + 0.1);
    }
  }
  private note(type: OscillatorType, f: number, t: number, d: number, v: number, cut: number) {
    const o = this.c.createOscillator(), g = this.c.createGain(), q = this.c.createBiquadFilter();
    o.type = type; o.frequency.value = f; q.type = 'lowpass'; q.frequency.setValueAtTime(cut, t); q.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.3), t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(q); q.connect(g); g.connect(this.out); o.start(t); o.stop(t + d + 0.05);
  }
  private kick(t: number, v: number) { const o = this.c.createOscillator(), g = this.c.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.16); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.35); }
  private hat(t: number, v: number, f = 7000, d = 0.05) { const s = this.c.createBufferSource(), q = this.c.createBiquadFilter(), g = this.c.createGain(); s.buffer = this.noise; q.type = 'highpass'; q.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(q); q.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + d + 0.02); }
  dispose() { clearInterval(this.timer); }
}
