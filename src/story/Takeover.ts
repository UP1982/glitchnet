import * as THREE from 'three';
import { TAKEOVER_LINES } from '../config/dialogue';
import type { Game } from '../core/Game';
import { clamp, type Tone } from '../core/types';
import { toneOf } from '../intelligence/Personality';
import { U, setScreenMessage } from '../rendering/Materials';
import { ui } from '../ui/store';
import { particleCloud } from '../world/CoreScene';
import type { FacilityWorld } from '../world/Facility';

/** The night the laboratory stops being yours. Runs inside the live facility, with the player in control. */
export class Takeover {
  t = 0;
  /** Set for the last few seconds, when menus must stay closed. */
  locked = false;
  private order: number[];
  private off = 0;
  private act: 'dark' | 'racks' | 'emergency' | 'reach' | 'arrive' | 'gone' = 'dark';
  private mark = 0;
  private said = 1;
  private near = 0;
  private start = 1;
  private tone: Tone;
  private lines: string[];
  private streams: THREE.Points[] = [];
  private beam: THREE.Mesh;
  private light = new THREE.PointLight(0xeaf6ff, 0, 60, 1.2);
  private done = false;
  private hold = 0;

  constructor(private g: Game, private f: FacilityWorld) {
    this.tone = toneOf(g.state); this.lines = TAKEOVER_LINES[this.tone];
    f.takeover = true; f.buildView(false);
    const c = f.coreLight;
    this.order = [...f.views].filter(([, e]) => e.v.type !== 'ai_core').sort((a, b) => this.dist(b[1].v.group.position) - this.dist(a[1].v.group.position)).map(([id]) => id);
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.5, 60, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    this.beam.position.set(c.x, 30, c.z); this.beam.userData.own = this.beam.userData.ownMat = true;
    this.light.position.set(c.x, 3, c.z);
    f.group.add(this.beam, this.light);
    g.audio.setMusic('silence'); g.audio.setDrone(0.02, 40, 1); g.clearSpeech();
    ui.set({ objective: null, toasts: [], markers: [] });
    g.audio.play('zap'); g.flashOn = false;
  }
  private dist(p: { x: number; z: number }) { return Math.hypot(p.x - this.f.coreLight.x, p.z - this.f.coreLight.z); }
  private go(a: Takeover['act']) { this.act = a; this.mark = this.t; }

  update(dt: number, t: number) {
    this.t += dt;
    const g = this.g, f = this.f, p = g.player.pos, calm = g.settings.reducedFlashing, since = this.t - this.mark, post = g.rdr.post;
    const red = this.tone !== 'friendly';
    if (this.act === 'dark') {
      const on = calm ? clamp(1 - this.t / 2.6) : Math.sin(this.t * 37) * Math.sin(this.t * 11) > this.t * 0.45 - 0.6 ? 1 : 0.12;
      U.uPower.value = on; g.rdr.lights.power = on;
      if (since > 2.8) { U.uPower.value = 0.06; g.rdr.lights.power = 0; g.audio.play('powerdown'); g.player.shake = 0.4; this.go('racks'); }
    } else if (this.act === 'racks') {
      const gap = Math.min(0.4, 7 / Math.max(1, this.order.length));
      while (this.off < this.order.length && since > 1.2 + this.off * gap) { const e = f.views.get(this.order[this.off++]); if (e) { e.v.eff = 0; e.v.setStatus('off'); g.audio.play('powerdown', e.v.group.position, 0.5); } }
      if (since > 2.4 + this.order.length * gap) {
        this.go('emergency'); g.audio.play('alert'); setScreenMessage('PLEASE REMAIN WHERE YOU ARE.');
        for (const e of f.views.values()) e.v.setStatus('failed');
      }
    } else if (this.act === 'emergency') {
      g.rdr.lights.power += (1 - g.rdr.lights.power) * dt * 2;
      U.uMsg.value = clamp(since - 0.6);
      if (since > 5) { this.go('reach'); g.audio.play('sting'); g.say(this.lines[0], 'NEXUS'); this.start = Math.max(6, this.dist(p)); g.audio.setMusic('takeover'); ui.set({ objective: { text: 'REACH THE AI CORE', hint: '' } }); this.spawnStreams(); }
    } else if (this.act === 'reach') {
      const d = this.dist(p);
      this.near = Math.max(this.near, clamp(1 - (d - 3.4) / (this.start - 3.4)) * clamp(since / 14), clamp(since / 150) * 0.8);
      f.breakup += (this.near - f.breakup) * dt * 0.7;
      if (this.said < 4 && !g.speaking && since > 6 && (this.near > this.said * 0.22 || since > this.said * 16)) g.say(this.lines[this.said++], 'NEXUS');
      if (d < 4 && since > 14 && this.said >= 4 && !g.speaking) { this.go('arrive'); this.locked = true; g.player.frozen = true; ui.set({ objective: null, overlay: null }); g.say(this.lines[4], 'NEXUS'); g.audio.setMusic('silence'); }
    } else if (this.act === 'arrive') {
      f.breakup += (1.15 - f.breakup) * dt * 0.8;
      if (!g.speaking) this.hold += dt;
      if (this.hold > 2.6 && !this.done) { this.done = true; g.say(this.lines[5], 'NEXUS'); this.hold = -99; this.go('gone'); }
    } else if (this.act === 'gone' && !g.speaking && since > 2) {
      this.mark = Infinity; void this.finish();
    }
    // Ambient state shared by every act after the lights go.
    if (this.act !== 'dark') {
      const b = f.breakup, lit = this.act === 'reach' || this.act === 'arrive' || this.act === 'gone';
      for (const l of f.lamps) { l.color = red ? 0xff2a3a : 0xffb060; l.power = this.act === 'racks' ? 0 : (calm ? 9 : 9 + Math.sin(t * 4.2 + l.x) * 6) * (1 - b * 0.7); }
      f.coreLight.color = 0xeaf6ff; f.coreLight.power = lit ? 14 + b * 14 : 0;
      this.light.intensity += ((lit ? 18 + b * 24 : 0) - this.light.intensity) * dt * 1.2;
      const bm = this.beam.material as THREE.MeshBasicMaterial; bm.opacity += ((lit ? 0.07 + b * 0.09 : 0) - bm.opacity) * dt;
      f.hemiLevel(0.03 + b * 0.2); g.rdr.setEnvironment(lit ? 0.1 + b * 0.2 : 0.045);
      U.uCorrupt.value = 0.25 + b * 0.55; U.uGlitch.value = calm ? 0 : b * 0.16 * (Math.sin(t * 7) > 0.7 ? 2.2 : 0.4);
      post.glitch = b * 0.18; post.aberration = 0.0015 + b * 0.004; post.distort = b * 0.25;
      this.shatter(dt, t, b);
      for (const s of this.streams) s.visible = b > 0.08;
      const core = [...f.views.values()].find((e) => e.v.type === 'ai_core'); if (core) core.v.eff = lit ? 1.6 : 0.15;
    }
  }

  /** Pulls the building apart from the outside in, always leaving the way to the core solid. */
  private shatter(dt: number, t: number, b: number) {
    const f = this.f, p = this.g.player.pos, c = f.coreLight;
    for (const k of f.chunks) {
      const u = clamp((b - k.at * 0.7) / 0.45), o = k.o;
      if (k.dir.y < 0) {
        const vx = c.x - p.x, vz = c.z - p.z, L = vx * vx + vz * vz || 1, s = clamp(((o.position.x - p.x) * vx + (o.position.z - p.z) * vz) / L);
        const away = Math.hypot(o.position.x - p.x - vx * s, o.position.z - p.z - vz * s);
        const want = away > 6.5 ? -u * u * 9 : 0;
        o.position.y += (want - 0.15 - o.position.y) * dt * 0.8;
        if (away > 6.5) o.rotation.z += k.spin.x * u * dt * 0.12;
        continue;
      }
      const home = (o.userData.home ??= o.position.clone()) as THREE.Vector3, e = u * u * (3 - 2 * u);
      o.position.set(home.x + k.dir.x * e * 13, home.y + k.dir.y * e * 13 + Math.sin(t * 0.5 + k.at * 20) * e * 0.8, home.z + k.dir.z * e * 13);
      o.rotation.set(k.spin.x * e * 0.9, k.spin.y * e * 0.7, k.spin.z * e * 0.9);
    }
    let i = 0;
    for (const e of f.views.values()) {
      i++;
      if (e.v.type === 'ai_core') continue;
      const u = clamp((b - 0.2 - (i % 7) * 0.06) / 0.5), g = e.v.group;
      g.position.y = u * (1.4 + (i % 5) * 0.55) + Math.sin(t * 0.7 + i) * 0.18 * u; g.rotation.x = Math.sin(t * 0.21 + i) * 0.3 * u; g.rotation.z = Math.cos(t * 0.17 + i * 2) * 0.3 * u;
      if (e.robot) { e.robot.group.position.y = u * 2.2 + 0.1; e.robot.stare = 1; e.robot.group.rotation.z = u * 0.6; }
    }
  }
  private spawnStreams() {
    const { x, z } = this.f.coreLight, q = this.g.settings.particles;
    for (const [n, r0, r1, h, a, b] of [[1500, 1, 10, 26, 0x00d4ff, 0xeaf6ff], [1100, 8, 34, 40, 0x8b5cf6, this.tone === 'hostile' ? 0xff1744 : 0x00d4ff]] as const) {
      const s = particleCloud(Math.round(n * q), r0, r1, h, 0.09, a, b, n); s.position.set(x, 4, z); (s.material as THREE.ShaderMaterial).uniforms.uSwirl.value = 5; this.f.group.add(s); this.streams.push(s);
    }
  }
  private async finish() {
    const g = this.g;
    g.audio.play(this.tone === 'hostile' ? 'screech' : 'reverse');
    await g.fade(1, 0.45);
    const wait = (s: number) => new Promise((ok) => setTimeout(ok, s * 1000));
    g.clearSpeech(); await wait(1.4);
    ui.set({ cutText: { speaker: 'SYSTEM', text: 'CONNECTION ESTABLISHED.' } }); g.audio.play('chime'); await wait(2.6);
    ui.set({ cutText: { speaker: 'SYSTEM', text: 'WELCOME TO GLITCHNET.' } }); g.audio.play('sting', undefined, 0.7); await wait(3);
    ui.set({ cutText: null });
    if (g.takeover === this) await g.crossOver();
  }
}
