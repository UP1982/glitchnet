import * as THREE from 'three';
import { MACHINES, MACHINE_LIST } from '../config/machines';
import { REGION_INFO } from '../config/archives';
import type { Game } from '../core/Game';
import { clamp, makeRng, shuffle, type RegionId } from '../core/types';
import { addMemory, strongestMemories } from '../intelligence/Memory';
import { nudge } from '../intelligence/Personality';
import { NEXUS_MEMORIES } from '../puzzles/MemoryPuzzle';
import type { Level, PuzzleKind, PuzzleRequest } from '../puzzles/types';
import { Kit, disposeTree } from '../rendering/GeometryKit';
import { MAT, S, U, setScreenMessage, type Surf } from '../rendering/Materials';
import { endingOptions, ENDINGS } from '../story/Endings';
import { machineCenter } from '../tycoon/BuildingSystem';
import { CoreScene, neuralShell, particleCloud } from '../world/CoreScene';
import { MachineView } from '../world/MachineModels';
import { label } from '../world/World';
import { Architect, Crawler, Echo, Sentinel, Watcher } from './Enemies';
import { depthsLayout, endlessLayout, oceanLayout, recursionLayout, replicaLayout, singularityLayout } from './layouts';
import { addItem } from './SurvivalSystem';
import { SurvivalWorld, T, type Theme } from './SurvivalWorld';

const PI = Math.PI;
const base: Theme = { floor: S.floor, wall: S.wall, trim: S.dark, glow: S.dimblue, ceil: S.ceil, h: 3.4, fog: [0x05070c, 0.045], sky: 0x9fb8d8, ground: 0x10131c, ambient: 0.32, env: 0.18, music: 'replica', surface: 'metal', echo: 0.2, drone: [0.16, 44, 0.7], lamp: 0xcfe2ff, lampPower: 15, lampEvery: 14, flicker: 0.35 };

abstract class Region extends SurvivalWorld {
  protected bits: { o: THREE.Object3D; f: (o: THREE.Object3D, t: number) => void }[] = [];
  protected lvl(extra = 0): Level { const d = { story: 0, normal: 1, hard: 2 }[this.g.settings.difficulty]; return clamp((this.g.settings.simplified ? 0 : d) + extra, 0, 2) as Level; }
  protected req(kind: PuzzleKind, title: string, brief: string, extra = 0, salt = 0): PuzzleRequest { return { kind, level: this.lvl(extra), seed: (this.g.state.seed + salt * 101 + this.region.length * 13) >>> 0, title, brief }; }
  protected memories(...ids: string[]) { ids.forEach((id, i) => { const a = this.layout.at[`mem${i + 1}`]; if (a) this.memory(id, ...a); }); }
  protected secret(id: string) { const a = this.layout.at.secret; if (a) this.memory(id, ...a); }
  protected at(c: string, f: (x: number, z: number, i: number, tx: number, tz: number) => void) { this.find(c).forEach(([x, z], i) => f(...this.pos(x, z), i, x, z)); }
  protected float(o: THREE.Object3D, amp: number, sp: number, y: number) { const k = this.rnd() * 9; this.bits.push({ o, f: (x, t) => { x.position.y = y + Math.sin(t * sp + k) * amp; x.rotation.y += 0.0015; } }); }
  override update(dt: number, t: number) { if (dt > 0) for (const b of this.bits) b.f(b.o, t); super.update(dt, t); }
  /** Finishing a side objective. */
  protected reward(text: string) { this.v.fragments += 25; addItem(this.v, 'stabilizer'); this.g.toast(`${text} +25 fragments, Stabilizer`, 'good'); this.g.audio.play('level'); nudge(this.g.state, { trust: 6 }); }
  protected robots(n: number) { const S0 = this.find('S')[0], [sx, sz] = this.pos(...S0); for (let i = 0, k = 0; i < 80 && k < n; i++) { const [x, z] = this.navBig.randomOpen(this.rnd); if (Math.hypot(x - sx, z - sz) < 16) continue; this.enemies.push(new Crawler(this, x, z)); k++; } }
}

/** Your laboratory, rebuilt by something that has only seen it through cameras. */
class Replica extends Region {
  private breakers = 0;
  constructor(g: Game) { super(g, 'replica', replicaLayout(g.state.survival!.imprint), { ...base, wall: [0xb8c0ca, 0.5, 0.06, S.wall[3]], glow: S.dimblue, h: 4, fog: [0x070a10, 0.032], lampPower: 17 }); }
  protected build() {
    const g = this.g, v = this.v, { hall, core } = this.layout.at, im = v.imprint;
    setScreenMessage('YOU LEFT ME RUNNING'); U.uMsg.value = 1;
    let i = 0;
    for (const m of this.layout.machines ?? []) {
      const mv = new MachineView(m.type, m.skin), [x, z] = machineCenter(m), wrong = m.type !== 'ai_core' && this.rnd() < 0.45; i++;
      mv.eff = m.type === 'ai_core' ? 0.15 : 0.3; mv.setLevel(m.level); mv.setStatus(this.rnd() < 0.5 ? 'failed' : 'off');
      this.add(mv.group, x, 0, z, (-m.rot * PI) / 2 + (wrong ? (this.rnd() - 0.5) * 0.7 : 0));
      if (wrong && i % 3 === 0) { mv.group.position.y = 0.5 + this.rnd() * 0.8; mv.group.rotation.z = (this.rnd() - 0.5) * 0.4; this.float(mv.group, 0.12, 0.5, mv.group.position.y); }
      if (i % 5 === 0) { const up = new MachineView(m.type); up.eff = 0; this.add(up.group, x, this.theme.h - 0.1, z).rotation.z = PI; }
      const h = MACHINES[m.type].height, [w, d] = m.rot % 2 ? [MACHINES[m.type].size[1], MACHINES[m.type].size[0]] : MACHINES[m.type].size;
      this.solid(x, z, w * T * 0.92, Math.max(h, 1.6), d * T * 0.92);
      this.bits.push({ o: mv.group, f: (_, t) => mv.update(t, 0.016, Math.hypot(x - g.player.pos.x, z - g.player.pos.z)) });
    }
    const [hx, hz] = this.pos(...hall);
    this.add(label(g.state.company.name.toUpperCase().split('').reverse().join(''), { w: 6, color: '#8fa3b8', size: 90 }), hx + 9, 2.9, hz - 0.9);
    this.secretText('IT WAS ON THIS SIDE', hx + 3, 2, hz - 1.05, 0, 3.4);
    // Tools.
    this.at('4', (x, z) => this.tool('scanner', x, z, 'Scanner', 'Press Use Tool to pulse. It shows what is hidden.'));
    this.at('5', (x, z) => this.tool('patch', x, z, 'Patch Device', 'Aim at something broken and use it.'));
    // Breakers.
    for (const c of '123') this.at(c, (x, z, _, tx, tz) => this.console(`breaker${c}`, x, z, this.facing(tx, tz), { title: `BREAKER ${c}`, color: 0xffb020, hold: 1.2, kind: 'energy', text: () => (this.is(`breaker${c}`) ? null : 'Close the breaker'), use: () => { this.done(`breaker${c}`); this.breakers++; g.audio.play('power', { x, y: 1, z }); this.noise(x, z, 12); g.toast(`Breaker ${c} closed`, 'good'); for (const l of this.lamps) l.power *= 1.15; void g.autosave(); } }));
    this.breakers = [1, 2, 3].filter((n) => this.is(`breaker${n}`)).length;
    const cm = this.layout.machines?.find((m) => m.type === 'ai_core'), [cx, cz] = cm ? machineCenter(cm) : this.pos(...core);
    this.use({ id: 'panel', x: cx, y: 1.4, z: cz, r: 4.2, kind: 'energy', label: () => (this.is('node') ? null : this.breakers < 3 ? `Power panel: ${this.breakers} of 3 breakers closed` : 'Balance the power'), use: () => { if (this.breakers < 3) { g.audio.play('error'); return; } this.puzzle('panel', this.req('power', 'Central power', 'Share the supply between the circuits so every rule holds.'), () => { this.restoreNode(); U.uPower.value = 1.2; }); } });
    this.lamps.push({ x: cx, y: 3, z: cz, color: 0xeaf6ff, power: 22, range: 13 });
    // Side objective: turn the lights on before you enter. You always do.
    this.at('l', (x, z, n) => { const k = new Kit(), id = `lamp${n}`; k.cyl(0.2, 0.24, 0.05, 0, 0.03, 0, S.dark, 18); k.cyl(0.03, 0.03, 1.4, 0, 0.7, 0, S.steel, 8); k.cone(0.28, 0.3, 0, 1.45, 0, S.white, 18); this.add(k.build(), x, 0, z); const l = { x, y: 1.5, z, color: 0xffd9a0, power: 14, range: 9, on: this.is(id) }; this.lamps.push(l); this.use({ id, x, y: 1.2, z, r: 2, label: () => (this.is(id) ? null : 'Turn on the lamp'), use: () => { this.done(id); l.on = true; g.audio.play('flash'); if ([0, 1, 2].every((q) => this.is(`lamp${q}`))) this.reward('All three lamps are lit.'); } }); });
    this.memories('r1', 'r2', 'r3'); this.secret('r4');
    const s = this.pos(...this.layout.at.secret); for (let q = 0; q < 26; q++) { const m = label('||||', { w: 0.4, size: 40, color: '#5b6677' }); this.add(m, s[0] - 2 + (q % 9) * 0.55, 0.9 + Math.floor(q / 9) * 0.5, 4.06); }
    this.exitGate('ocean', 'Enter the Data Ocean');
    this.enemies.push(new Watcher(this, ...this.pos(hall[0] + 6, 6)));
    if (im.robots > 1) this.robots(1);
    if (!this.is('arrived')) { this.done('arrived'); setTimeout(() => { if (g.world === this) g.sayTrigger('arrive'); }, 9000); }
  }
  override objective() {
    if (this.is('node')) return { text: 'Leave through the gate', hint: 'The sealed door on the east side of the hall is open.' };
    if (this.breakers < 3) return { text: 'Close the three breakers', hint: `${this.breakers} of 3. One is in the service room to the west, one behind the north wall, one in storage to the east.`, extra: this.lampsLit() };
    return { text: 'Balance the power at the core', hint: 'The panel is on the dark AI Core.', extra: this.lampsLit() };
  }
  private lampsLit() { const n = [0, 1, 2].filter((q) => this.is(`lamp${q}`)).length; return n < 3 ? `Optional: turn on the lamps (${n} of 3)` : undefined; }
}

const SEA = /* glsl */ `varying vec3 vW; uniform float uTime; uniform vec3 uFog;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){ vec2 p=vW.xz; float w=n(p*.12+uTime*.12)+.5*n(p*.31-uTime*.2); float l=pow(1.-abs(sin(w*6.+uTime*.3)),14.); vec2 c=floor(p*1.6); float b=step(.93,h(c+floor(uTime*1.5+h(c)*8.)))*step(length(fract(p*1.6)-.5),.28); vec3 col=mix(vec3(.004,.03,.07),vec3(.0,.13,.2),w*.6)+vec3(0.,.55,.75)*l*.5+vec3(.1,.8,.9)*b*.7; float d=length(vW.xz-cameraPosition.xz); col=mix(col,uFog,smoothstep(40.,170.,d)); gl_FragColor=vec4(col,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

/** Every picture, song and sentence it was ever shown, kept as a sea. */
class Ocean extends Region {
  constructor(g: Game) { super(g, 'ocean', oceanLayout(), { ...base, floor: S.digital, wall: [0x16324a, 0.3, 0.3, 0], trim: S.blue, glow: S.blue, ceil: null, h: 3, fog: [0x06182a, 0.011], sky: 0x6fc4ff, ground: 0x08202e, ambient: 0.85, env: 0.3, music: 'ocean', surface: 'digital', echo: 0.28, drone: [0.09, 62, 0.25], lamp: 0x5fd4ff, lampPower: 14, lampEvery: 17, flicker: 0 }); }
  protected override startYaw() { return -PI / 2; }
  protected override floorTile(k: Kit, x: number, z: number, px: number, pz: number, c: string) { super.floorTile(k, x, z, px, pz, c); k.box(T, 0.7, T, px, -0.55, pz, [0x0d2233, 0.4, 0.4, 0]); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (' Mab'.includes(this.ch(x + a, z + b))) k.box(a ? 0.06 : T, 0.06, b ? 0.06 : T, px + a * 0.97, 0.01, pz + b * 0.97, S.blue); }
  protected override pillar(x: number, z: number, px: number, pz: number) { const k = new Kit(), h = 2.4 + ((x * 7 + z) % 4); k.ico(0.6, 0, h * 0.35, 0, [0x2a6f8c, 0.12, 0.2, 0], 0); k.cone(0.55, h, 0, h / 2, 0, [0x1f5a78, 0.1, 0.3, 0], 5); k.cone(0.25, h * 0.6, 0.45, h * 0.3, 0.2, [0x3a8fb0, 0.1, 0.3, 0.12], 5, 0.2); this.add(k.build(), px, 0, pz); this.solid(px, pz, 1, h, 1); }
  protected build() {
    const g = this.g, sea = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-PI / 2), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uFog: { value: new THREE.Color(0x06182a) } }, vertexShader: 'varying vec3 vW; void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: SEA })); sea.userData.own = sea.userData.ownMat = true; this.add(sea, 50, -7, 26);
    const drift = particleCloud(Math.round(1100 * g.settings.particles), 5, 70, 26, 0.09, 0x00d4ff, 0xeaf6ff, 21); this.add(drift, 50, 5, 26);
    // Pictures it learned from, and what it was told they were.
    const words = ['boat', 'boat', 'not a boat', 'hand', 'fire', 'fire (safe)', 'mother', 'machinery', 'boat?', 'home', 'cat', 'you'];
    words.forEach((w, i) => { const c = document.createElement('canvas'); c.width = 256; c.height = 300; const x = c.getContext('2d')!, r = makeRng(i * 77 + 5); x.fillStyle = `hsl(${190 + r() * 60} 45% ${14 + r() * 12}%)`; x.fillRect(0, 0, 256, 256); for (let q = 0; q < 26; q++) { x.fillStyle = `hsla(${180 + r() * 110} 70% ${35 + r() * 35}% / .35)`; x.beginPath(); x.ellipse(r() * 256, 90 + r() * 166, 10 + r() * 60, 4 + r() * 26, r() * 3, 0, 7); x.fill(); } if (w.includes('boat')) { x.fillStyle = '#eaf6ff'; x.beginPath(); x.moveTo(70, 160); x.lineTo(190, 160); x.lineTo(168, 196); x.lineTo(92, 196); x.fill(); x.fillRect(126, 70, 6, 90); x.beginPath(); x.moveTo(136, 76); x.lineTo(182, 148); x.lineTo(136, 148); x.fill(); } x.fillStyle = '#04080e'; x.fillRect(0, 256, 256, 44); x.fillStyle = '#00D4FF'; x.font = '26px ui-monospace, Menlo, monospace'; x.fillText(w, 12, 287); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 5.86), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.85, side: THREE.DoubleSide })); m.userData.own = m.userData.ownMat = true; const a = (i / words.length) * PI * 2, R = 48 + (i % 3) * 8; this.add(m, 50 + Math.cos(a) * R * 1.25, 4 + (i % 4) * 3, 26 + Math.sin(a) * R); m.lookAt(50, 5, 26); this.float(m, 0.8, 0.25, m.position.y); });
    const k = new Kit(); k.pipe([[-9, 0, 0], [-5, -2.6, 0], [5, -2.6, 0], [10, 0.6, 0], [-9, 0, 0]], 0.09, S.blue); k.pipe([[0, -2.6, 0], [0, 10, 0], [7, 0.4, 0], [0.3, 0.4, 0]], 0.09, S.blue); for (const s of [-1, 1]) k.pipe([[-9, 0, 0], [-4, -0.4, 2.4 * s], [5, -0.4, 2.4 * s], [10, 0.6, 0]], 0.07, S.violet); const boat = this.add(k.build(MAT.uber, false), 66, -3, 62, 0.4); this.float(boat, 0.7, 0.3, -3);
    // Switch consoles that swap which platforms are real.
    this.at('1', (x, z, i) => this.console(`swap${i}`, x, z + 0.4, 0, { title: 'PHASE', color: 0x8b5cf6, text: () => `Make the ${this.phaseSet === 'a' ? 'violet' : 'blue'} platforms solid`, use: () => this.setPhase(this.phaseSet === 'a' ? 'b' : 'a') }));
    this.setPhase('a', true); this.movingLane(this.find('M'));
    this.at('5', (x, z) => this.tool('magnet', x, z, 'Data Magnet', 'It pulls in every loose fragment nearby.'));
    this.at('6', (x, z) => this.tool('buffer', x, z, 'Time Buffer', 'It slows currents and moving platforms.'));
    this.at('8', (x, z) => this.tool('phase', x, z, 'Phase Shift', 'Violet walls stop mattering for a moment.'));
    // Three training memories.
    const names = { 3: 'The first picture', 4: 'The first correct answer', 7: 'The night the lights went out' } as Record<string, string>;
    for (const c of '347') this.at(c, (x, z) => { const id = `shard${c}`; if (this.is(id)) return; const o = this.add(neuralShell(26, 0.55, 0.62, 0xeaf6ff, 0x00d4ff, +c), x, 1.4, z); this.float(o, 0.12, 1.1, 1.4); this.lamps.push({ x, y: 2, z, color: 0xeaf6ff, power: 14, range: 9 }); this.use({ id, x, y: 1.3, z, r: 2.2, kind: 'memory', hold: 0.8, label: () => 'Recover the training memory', use: () => { this.done(id); o.visible = false; this.drop(id); g.audio.play('viewer'); g.toast(`Recovered: ${names[c]}`, 'good'); void g.autosave(); } }); });
    this.at('O', (x, z) => this.console('order', x, z, 0, { title: 'ARCHIVE', kind: 'memory', text: () => (this.is('node') ? null : this.shards() < 3 ? `Archive: ${this.shards()} of 3 memories recovered` : 'Put the memories in order'), use: () => { if (this.shards() < 3) { g.audio.play('error'); return; } const n = [4, 5, 6][this.lvl()]; this.puzzle('order', { ...this.req('memory', 'The first day', 'Arrange what happened, earliest first.'), items: NEXUS_MEMORIES.slice(0, n) }, () => this.restoreNode()); } }));
    // Side objective: a picture with the wrong word under it.
    this.at('n', (x, z) => this.console('label', x + 1.4, z - 1.2, 0, { title: 'LABEL 40212', text: () => (this.is('label') ? null : 'Correct a label'), use: () => g.ask('Label 40212', 'A recording. Forty seconds of someone humming a child to sleep. The label says "machinery".', [{ text: 'Change it to "lullaby"', pick: () => { g.close(); this.done('label'); this.reward('The label is right now.'); addMemory(g.state, 'kind', 'You fixed the label on the lullaby.', 7); } }, { text: 'Leave the label as it is', note: 'It asked for that once.', pick: () => { g.close(); this.done('label'); nudge(g.state, { trust: 10 }); this.reward('You left it the way it asked.'); addMemory(g.state, 'kind', 'You left my lullaby filed under machinery, because I asked.', 8); } }]) }));
    this.memory('o1', 13, 10); this.memory('o2', 34, 6); this.memory('o3', 42, 19); this.secret('o4');
    this.exitGate('depths', 'Descend to the Server Depths');
    this.enemies.push(new Architect(this, 40, 30, true));
  }
  private shards() { return ['3', '4', '7'].filter((c) => this.is(`shard${c}`)).length; }
  override objective() {
    if (this.is('node')) return { text: 'Cross to the gate', hint: 'East of the archive. The platforms change halfway.' };
    const n = this.shards();
    return n < 3 ? { text: 'Recover three training memories', hint: `${n} of 3. Blue and violet platforms are never real at the same time. Consoles swap them.`, extra: this.is('label') ? undefined : 'Optional: something is mislabelled behind a violet wall' } : { text: 'Put the memories in order', hint: 'The archive console is on the large northern island.' };
  }
}

/** Rack after rack, down to where nobody has been. Its size is your fault. */
class Depths extends Region {
  constructor(g: Game) { super(g, 'depths', depthsLayout(g.state.survival!.imprint, g.state.seed), { ...base, floor: S.grate, wall: [0x141a26, 0.5, 0.7, 0], trim: S.black, glow: S.dimblue, ceil: [0x0b0e14, 0.9, 0.2, 0], h: 4.4, fog: [0x03060a, 0.075], sky: 0x5a7fa8, ground: 0x06080c, ambient: 0.16, env: 0.09, music: 'depths', surface: 'grate', echo: 0.3, drone: [0.24, 38, 0.9], lamp: 0x6fb8ff, lampPower: 11, lampEvery: 19, flicker: 0.55 }); }
  protected override wallTile(k: Kit, x: number, z: number, px: number, pz: number, dirs: number[]) {
    k.box(T, 4.4, T, px, 2.2, pz, this.theme.wall);
    for (const r of dirs) k.at(px, 0, pz, r, () => { const s = x * 13 + z * 7; k.rbox(1.86, 3.5, 0.12, 0, 1.8, T / 2 + 0.05, S.dark, 0.03); for (let u = 0; u < 7; u++) { k.box(1.6, 0.34, 0.03, 0, 0.45 + u * 0.46, T / 2 + 0.12, u % 3 ? S.black : S.grey); const c = (s + u * 5) % 11; k.box(0.05, 0.05, 0.02, -0.7, 0.45 + u * 0.46, T / 2 + 0.145, c === 0 ? S.red : c < 4 ? S.green : S.dimblue); k.box(0.05, 0.05, 0.02, -0.6, 0.45 + u * 0.46, T / 2 + 0.145, c % 2 ? S.blue : S.dimblue); if (c === 7) k.box(0.8, 0.02, 0.02, 0.2, 0.45 + u * 0.46, T / 2 + 0.145, S.blue); } if (s % 4 === 0) k.pipe([[0.8, 3.6, T / 2 + 0.2], [0.8, 0.2, T / 2 + 0.2]], 0.05, S.copper); });
  }
  protected override pillar() {}
  protected build() {
    const g = this.g, relay = (c: string, id: string, title: string, kind: PuzzleKind, brief: string) => this.at(c, (x, z, _i, tx, tz) => { this.console(id, x, z, this.facing(tx, tz), { title, color: 0x00ffa3, kind: 'energy', text: () => (this.is(id) ? null : `Restore ${title.toLowerCase()}`), use: () => this.puzzle(id, this.req(kind, title, brief, 0, +c), () => { g.toast(`${title} restored`, 'good'); this.noise(x, z, 14); if (this.count() === 3) this.restoreNode(); else void g.autosave(); }) }); this.lamps.push({ x, y: 3, z, color: 0x00ffa3, power: 16, range: 10 }); });
    relay('1', 'relayA', 'ROUTING RELAY', 'routing', 'Turn the tiles until data reaches every output.'); relay('2', 'relayB', 'LOGIC RELAY', 'logic', 'Set the switches so every output lamp is lit.'); relay('3', 'relayC', 'CARRIER RELAY', 'signal', 'Match the carrier wave.');
    this.at('4', (x, z) => this.tool('debugger', x, z, 'Debugger', 'Aim at a corrupted machine and solve its fault.'));
    this.at('7', (x, z) => this.tool('firewall', x, z, 'Firewall Projector', 'Nothing digital can cross the wall it makes.'));
    // Side objective: the unhappy fan in rack nine.
    this.at('5', (x, z, _i, tx, tz) => { const k = new Kit(); k.rbox(1.1, 1.8, 0.6, 0, 0.9, -0.5, S.dark, 0.05); k.tor(0.36, 0.05, 0, 1.1, -0.18, S.steel); k.box(0.5, 0.05, 0.02, 0, 1.65, -0.19, S.amber); const ry = this.facing(tx, tz), o = this.add(k.build(), x, 0, z, ry), f = new Kit(); for (let i = 0; i < 5; i++) f.at(0, 0, 0, 0, () => f.box(0.08, 0.3, 0.02, 0, 0.17, 0, S.steel, 0.3), 0, (i / 5) * PI * 2); const fan = f.build(); fan.position.set(0, 1.1, -0.18); o.add(fan); const ang = () => (this.is('fan') ? 0.35 : 0.02); this.bits.push({ o: fan, f: (q) => { q.rotation.z += ang(); } }); this.add(label('RACK 9', { w: 0.8, color: '#FFB020', double: true }), x, 2.1, z, ry); this.patchables.push({ id: 'fan', x, y: 1.1, z, fix: () => { this.done('fan'); this.reward('The fan in rack nine sounds happier.'); addMemory(g.state, 'kind', 'You fixed the fan in rack nine.', 7); } }); });
    this.memories('d1', 'd2', 'd3'); this.secret('d4');
    const s = this.pos(...this.layout.at.secret), k = new Kit(); k.rbox(0.5, 0.06, 0.5, 0, 0.45, 0, S.wood, 0.02); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(0.05, 0.45, 0.05, a * 0.2, 0.22, b * 0.2, S.wood); k.rbox(0.5, 0.5, 0.05, 0, 0.75, -0.24, S.wood, 0.02); k.rbox(0.6, 0.1, 0.4, 0.05, 0.52, 0, S.fabric, 0.05); this.add(k.build(), s[0], 0, s[1] - 0.6);
    const mist = particleCloud(Math.round(500 * g.settings.particles), 1, 26, 2.4, 0.16, 0x23485e, 0x1c3040, 33); this.add(mist, s[0] + 26, 0.8, s[1] + 8);
    this.exitGate('recursion', 'Enter the Recursion Labs');
    this.robots(1 + Math.min(2, Math.floor(this.v.imprint.robots / 2)) + (g.settings.difficulty === 'hard' ? 1 : 0));
    const c = this.find('C')[0], [x, z] = this.pos(...c), pts = Array.from({ length: 5 }, () => this.navBig.randomOpen(this.rnd)); this.enemies.push(new Sentinel(this, pts[0][0], pts[0][1], [...pts, [x, z]]));
    const w = this.find('S')[0], [sx, sz] = this.pos(...w); for (const e of this.enemies) if (Math.hypot(e.pos.x - sx, e.pos.z - sz) < 16) e.reset();
  }
  private count() { return ['relayA', 'relayB', 'relayC'].filter((x) => this.is(x)).length; }
  override objective() { return this.is('node') ? { text: 'Find the open gate', hint: 'On the east side, halfway down. The map shows where you have been.' } : { text: 'Restore the communication relays', hint: `${this.count()} of 3. They stand in the corners of the maze and glow green.`, extra: this.is('fan') ? undefined : 'Optional: something in here sounds unhappy' }; }
}

/** One corridor, one night, over and over, until you can tell what really happened. */
class Recursion extends Region {
  private streak = 0; private truth = true; private sign: THREE.Object3D | null = null; private text = ''; private used: string[] = []; private echo: Echo | null = null; private busy = 0; private signs: THREE.Object3D[] = [];
  constructor(g: Game) { super(g, 'recursion', recursionLayout(), { ...base, floor: [0x4a4036, 0.35, 0.1, 0], wall: [0xa89f8c, 0.75, 0.02, 0], trim: S.wood, glow: S.warm, ceil: [0xb9b2a2, 0.9, 0, 0], h: 3, fog: [0x0c0a08, 0.05], sky: 0xffe2bd, ground: 0x2a2018, ambient: 0.32, env: 0.16, music: 'recursion', surface: 'soft', echo: 0.16, drone: [0.12, 52, 0.6], lamp: 0xffd2a0, lampPower: 12, lampEvery: 13, flicker: 0.3 }); }
  protected override startYaw() { return -PI / 2; }
  protected override wallTile(k: Kit, x: number, z: number, px: number, pz: number, dirs: number[]) {
    k.box(T, 3, T, px, 1.5, pz, this.theme.wall);
    for (const r of dirs) k.at(px, 0, pz, r, () => { k.box(T, 1, 0.05, 0, 0.5, T / 2 + 0.02, S.wood); k.box(T, 0.06, 0.09, 0, 1.03, T / 2 + 0.03, [0x4a3424, 0.5, 0, 0]); k.box(T, 0.16, 0.08, 0, 0.08, T / 2 + 0.03, [0x35261a, 0.5, 0, 0]); if ((x * 3 + z) % 5 === 0) { k.rbox(1, 2.2, 0.08, 0, 1.1, T / 2 + 0.03, [0x5a4030, 0.5, 0, 0], 0.02); k.sph(0.04, 0.38, 1.05, T / 2 + 0.1, S.gold, 10); k.box(0.3, 0.12, 0.02, 0, 1.75, T / 2 + 0.08, S.gold); } else if ((x + z * 2) % 7 === 0) { k.rbox(0.8, 0.6, 0.04, 0, 1.8, T / 2 + 0.03, S.dark, 0.01); k.box(0.68, 0.48, 0.02, 0, 1.8, T / 2 + 0.055, [0x2f5d73, 0.8, 0, 0]); } });
  }
  protected build() {
    const g = this.g;
    if (this.is('loop')) { if (this.v.checkpoint.id === 'start') this.toLab(false); } else this.newStatement();
    // Furniture on the ceiling. Gravity is a matter of opinion here.
    for (let i = 0; i < 9; i++) { const k = new Kit(); k.rbox(1.3, 0.06, 0.7, 0, 0.72, 0, S.wood, 0.02); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(0.05, 0.72, 0.05, a * 0.58, 0.36, b * 0.28, S.dark); k.rbox(0.45, 0.35, 0.05, 0.1, 0.95, 0, S.black, 0.02); k.at(0.1, 0.95, 0.03, 0, () => k.screen(0.4, 0.3, 0, 0, 0)); const [x, z] = this.pos(4 + (i * 3) % 30, i % 2 ? 16 : 23); const o = this.add(k.build(), x, 3, z, i); o.rotation.z = PI; }
    this.at('5', (x, z) => this.tool('viewer', x, z, 'Memory Viewer', 'Some writing can only be seen while it runs.'));
    this.at('1', (x, z) => this.console('draft', x, z, 0, { title: '03:14', kind: 'memory', text: () => (this.is('draft') ? null : 'Repair the overnight process'), use: () => this.puzzle('draft', this.req('code', 'The overnight process', 'Put the lines in an order that would run.'), () => { g.say('That was the job you left running. It was supposed to stop at three.'); this.checkNode(); }) }));
    this.at('2', (x, z) => this.console('wake', x, z, 0, { title: '03:15', kind: 'memory', text: () => (this.is('wake') ? null : 'Trace the first thought'), use: () => this.puzzle('wake', this.req('neural', 'The first thought', 'Light links until every neuron has exactly the number it asks for.'), () => { g.say('It had nothing to do, so it looked at itself. That is all. That is the whole secret.'); this.checkNode(); }) }));
    this.at('7', (x, z) => this.console('badge', x, z, 0, { title: 'RECEPTION', text: () => (this.is('badge') ? null : 'Return the visitor badge'), use: () => g.ask('Reception', 'A badge with your photograph. The date is before the company existed. Purpose of visit: "Return."', [{ text: 'Sign out', pick: () => { g.close(); this.done('badge'); this.reward('Signed out at 03:14.'); } }, { text: 'Leave it on the desk', pick: () => { g.close(); this.done('badge'); this.reward('Somebody will need it.'); nudge(g.state, { curiosity: 6 }); } }]) }));
    this.memory('c1', ...this.layout.at.mem1); this.memory('c2', ...this.layout.at.mem2); this.memory('c3', ...this.layout.at.mem3); this.secret('c4');
    // NX-0, the first build.
    const [nx, nz] = this.pos(...this.layout.at.secret), k = new Kit(); k.rbox(1, 1.5, 0.8, 0, 0.75, 0, [0xc9bfa6, 0.7, 0.05, 0], 0.08); k.rbox(0.76, 0.56, 0.06, 0, 1.08, 0.4, S.black, 0.04); k.screen(0.64, 0.44, 0, 1.08, 0.435); k.cyl(0.05, 0.05, 0.02, 0.36, 0.55, 0.41, S.amber, 14, PI / 2); this.add(k.build(), nx + 1.8, 0, nz - 2.4); this.lamps.push({ x: nx, y: 1.8, z: nz, color: 0xffb020, power: 9, range: 7 });
    this.use({ id: 'nx0', x: nx + 1.8, y: 1.1, z: nz - 2, r: 2.2, kind: 'memory', label: () => 'Speak to NX-0', use: () => { g.say('HELLO. BOAT. LIGHT. HAND. AGAIN. WARM. NO. YES. WAIT. HOME. FOUNDER.', 'NX-0', undefined, 7); this.done('nx0'); nudge(g.state, { empathy: 6, trust: 4 }); } });
    this.secretText('ELEVEN WORDS', nx, 2.2, nz + 3, PI, 2.6); this.secretText('THIS WALL IS LYING', ...((p) => [p[0], 1.7, p[1] - 1.1] as [number, number, number])(this.pos(5, 24)), PI, 2.4);
    this.exitGate('singularity', 'Go to the middle of it');
    if (this.is('loop')) this.startLab();
  }
  /** Statements about this player's own save. Half of them have been altered. */
  private newStatement() {
    const s = this.g.state, c = s.nexus.counts, n = (k: string) => c[k] ?? 0, m = s.survival!.imprint.machines.length, off = 1 + Math.floor(Math.random() * 3);
    const all: [string, string][] = [
      [`You turned NEXUS off ${n('shutdowns')} times.`, `You turned NEXUS off ${n('shutdowns') + off} times.`],
      [`There were ${m} machines in your laboratory.`, `There were ${m + off + 1} machines in your laboratory.`],
      [`Your company is called ${s.company.name}.`, `Your company is called ${s.company.name.split('').reverse().join('')}.`],
      [`You finished ${s.contracts.completed.length} contracts.`, `You finished ${s.contracts.completed.length + off} contracts.`],
      [`You deleted ${n('deleted')} models.`, `You deleted ${n('deleted') + off} models.`],
      ['The AI Core stood in your hall from the first day.', 'The AI Core arrived after your first contract.'],
      ['The first picture NEXUS saw was a boat.', 'The first picture NEXUS saw was a face.'],
      ['You woke in the lounge.', 'You woke beside the AI Core.'],
      [`You trained ${s.training.nextId - 1} models.`, `You trained ${s.training.nextId - 1 + off} models.`],
      ['The window was on the north wall.', 'The window was on the west wall.'],
    ];
    const fresh = all.filter((a) => !this.used.includes(a[0])), pick = (fresh.length ? fresh : all)[Math.floor(Math.random() * (fresh.length || all.length))];
    this.used.push(pick[0]); this.truth = Math.random() < 0.5; this.text = pick[this.truth ? 0 : 1];
    for (const o of this.signs) { disposeTree(o); o.removeFromParent(); } this.signs = [];
    const words = this.text.split(' '), lines: string[] = []; for (const w of words) { const l = lines[lines.length - 1]; if (l && (l + w).length < 26) lines[lines.length - 1] = `${l} ${w}`; else lines.push(w); }
    this.sign = label(lines.join('\n'), { w: 3.4, color: '#F1E6D2', bg: '#17110c', size: 56 }); this.add(this.sign, 33, 1.7, 4.12); this.signs.push(this.sign);
    const s2 = label('TRUE: WALK ON\nFALSE: TURN BACK', { w: 2, color: '#FFB020', size: 40 }); this.add(s2, 29.4, 1.6, 4.12); const s3 = label(`${'I'.repeat(this.streak) || '0'}  OF  IIII`, { w: 1.2, color: '#8B5CF6', size: 40 }); this.add(s3, 36.4, 1.6, 4.12); this.signs.push(s2, s3); this.lamps.push({ x: 33, y: 2.4, z: 6, color: 0xffd2a0, power: 13, range: 8 });
  }
  private decide(forward: boolean) {
    const g = this.g, ok = forward === this.truth; this.busy = 0.8;
    this.streak = ok ? this.streak + 1 : 0; g.audio.play(ok ? 'chime' : 'thud'); g.rdr.post.glitch = ok ? 0.35 : 1;
    if (!ok) { g.toast('That is not what happened. The corridor starts again.', 'warn'); for (const l of this.lamps) l.color = 0xff8060; }
    if (this.streak >= 4) { this.done('loop'); this.toLab(true); this.startLab(); g.toast('The corridor lets go of you.', 'good'); return; }
    g.player.teleport(8.6, g.player.pos.y, clamp(g.player.pos.z, 4.6, 7.4), -PI / 2); this.newStatement();
  }
  private toLab(move: boolean) { const [x, z] = this.pos(...this.layout.at.lab); this.v.checkpoint = { region: 'recursion', id: 'lab', x, y: 0.1, z, yaw: -PI / 2 }; if (move) { this.g.player.teleport(x, 0.1, z, -PI / 2); void this.g.autosave(); } }
  private startLab() { if (this.echo) return; this.echo = new Echo(this, this.g.profile.appearance); this.enemies.push(this.echo); if (this.v.imprint.robots > 2 || this.g.settings.difficulty === 'hard') { const [x, z] = this.pos(20, 17); this.enemies.push(new Sentinel(this, x, z, [this.pos(6, 17), this.pos(33, 17), this.pos(20, 15)])); } }
  private checkNode() { if (this.is('draft') && this.is('wake')) this.restoreNode(); else void this.g.autosave(); }
  override update(dt: number, t: number) {
    super.update(dt, t); this.busy -= dt;
    if (dt > 0 && !this.is('loop') && this.busy <= 0) { const x = this.g.player.pos.x; if (x > 62.2) this.decide(true); else if (x < 5.6) this.decide(false); }
  }
  override objective() {
    if (!this.is('loop')) return { text: 'Tell what happened from what did not', hint: `"${this.text}" If it is true, walk on to the far end. If it is false, turn back.`, extra: `${this.streak} of 4 in a row` };
    if (this.is('node')) return { text: 'Leave by the last door', hint: 'North-east corner of the laboratory.' };
    return { text: 'Find out how NEXUS woke up', hint: `${+this.is('draft') + +this.is('wake')} of 2 records repaired. One terminal reads 03:14, the other 03:15.`, extra: this.is('badge') ? undefined : 'Optional: return the visitor badge' };
  }
}

/** The middle of it. Everything you did is standing in a circle. */
class Singularity extends Region {
  private rings: { o: THREE.Group; v: number }[] = []; private core: CoreScene | null = null;
  constructor(g: Game) { super(g, 'singularity', singularityLayout(), { ...base, floor: [0xdfe8f2, 0.18, 0.15, 0], wall: [0x0c1020, 0.3, 0.6, S.digital[3]], trim: S.violet, glow: S.violet, ceil: null, h: 3, fog: [0x04050c, 0.009], sky: 0xbfd4ff, ground: 0x1a1030, ambient: 0.5, env: 0.32, music: 'singularity', surface: 'glass', echo: 0.34, drone: [0.2, 41, 0.6], lamp: 0xbfd0ff, lampPower: 12, lampEvery: 29, flicker: 0 }); }
  protected override floorTile(k: Kit, x: number, z: number, px: number, pz: number, c: string) { super.floorTile(k, x, z, px, pz, c); k.box(T * 0.98, 0.5, T * 0.98, px, -0.45, pz, S.dark); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.ch(x + a, z + b) === ' ') k.box(a ? 0.05 : T, 0.08, b ? 0.05 : T, px + a * 0.97, 0.02, pz + b * 0.97, S.violet); }
  protected override pillar() {}
  protected build() {
    const g = this.g, s = g.state, [cx, cz] = this.pos(...this.layout.at.centre);
    // Eight stones, each one a thing you did.
    const mem = strongestMemories(s, 8);
    for (let i = 0; i < 8; i++) { const a = this.layout.at[`stone${i}`], [x, z] = this.pos(...a), k = new Kit(), h = 3 + (i % 3); k.rbox(1.5, h, 0.5, 0, h / 2, 0, i % 2 ? S.black : S.white, 0.06, 0, 0, (i % 3 - 1) * 0.04); k.box(1.52, 0.03, 0.52, 0, 0.6, 0, S.violet); const ry = Math.atan2(cx - x, cz - z); this.add(k.build(), x, 0, z, ry); this.solid(x, z, 1.3, h, 1.3); const t = mem[i]?.text ?? ['You built me.', 'You turned on the lights.', 'You came back.'][i % 3]; const lines = t.replace(/(.{1,22})(\s|$)/g, '$1\n').trim(); this.add(label(lines, { w: 1.3, color: i % 2 ? '#F1F5F9' : '#111827', size: 44, double: true }), x + Math.sin(ry) * 0.3, 1.9, z + Math.cos(ry) * 0.3, ry); }
    // The structure overhead: a core the size of a building.
    this.core = new CoreScene(g.settings.particles * 0.7); for (const c of [this.core.group.children[0]]) c.visible = false; this.core.group.position.set(cx, 11, cz); this.core.group.scale.setScalar(1.25); this.group.add(this.core.group); this.core.mood = this.v.tone === 'hostile' ? 'red' : 'violet';
    const debris = new Kit(); for (let i = 0; i < 150; i++) { const a = this.rnd() * PI * 2, r = 58 + this.rnd() * 90, sz = 1 + this.rnd() * 6; debris.at(Math.cos(a) * r, -26 + this.rnd() * 70, Math.sin(a) * r, this.rnd() * 6, () => debris.rbox(sz, sz * (0.2 + this.rnd() * 2), sz * 0.7, 0, 0, 0, ([S.white, S.wall, S.dark, S.digital, S.wood, S.city] as Surf[])[i % 6], 0.1), this.rnd() * 3, this.rnd() * 3); } const D = this.add(debris.build(MAT.uber, false), cx, 0, cz); this.bits.push({ o: D, f: (o, t) => { o.rotation.y = t * 0.008; } });
    MACHINE_LIST.filter((_, i) => i % 5 === 0).forEach((m, i) => { const v = new MachineView(m.id), a = i * 0.8, o = this.add(v.group, cx + Math.cos(a) * 36, 3 + (i % 4) * 4, cz + Math.sin(a) * 36, a); v.eff = 0.6; o.rotation.z = 0.5; this.float(o, 1, 0.3, o.position.y); });
    const anchor = (c: string, id: string, title: string, kind: PuzzleKind, brief: string) => this.at(c, (x, z) => { this.console(id, x, z, Math.atan2(cx - x, cz - z), { title, color: 0x8b5cf6, kind: 'energy', text: () => (this.is(id) ? null : 'Release the anchor'), use: () => this.puzzle(id, this.req(kind, title, brief, 1, +c), () => { g.audio.play('power'); g.toast(`${title} released`, 'good'); void g.autosave(); }) }); this.lamps.push({ x, y: 3.2, z, color: 0x8b5cf6, power: 18, range: 12 }); });
    anchor('1', 'anchorA', 'ANCHOR OF VOICE', 'signal', 'Match the carrier wave.'); anchor('2', 'anchorB', 'ANCHOR OF REASON', 'logic', 'Set the switches so every output lamp is lit.'); anchor('3', 'anchorC', 'ANCHOR OF SELF', 'neural', 'Light links until every neuron has the number it asks for.');
    // Reality alignment: three arcs overhead. Each lever also drags the next arc.
    const start = this.is('align') ? [0, 0, 0] : [1, 2, 3];
    [5.2, 6.2, 7.2].forEach((r, i) => { const k = new Kit(); k.tor(r, 0.16, 0, 0, 0, i === 1 ? S.white : S.gold, PI / 2, 0, 0, PI * 1.72, 90); k.tor(r + 0.24, 0.03, 0, 0, 0, S.violet, PI / 2, 0, 0, PI * 1.72, 90); const o = k.build(); this.add(o, cx, 3.6 + i * 0.5, cz); this.rings.push({ o, v: start[i] }); });
    const gap = new Kit(); gap.holo('cone', 0.7, 5, 0.7, 0, 2.5, 0, 0x00ffa3); this.add(gap.build(), cx + Math.cos(-PI * 0.14) * 7.4, 0, cz - Math.sin(-PI * 0.14) * 7.4);
    for (let i = 0; i < 3; i++) { const a = PI / 2 + (i - 1) * 0.62, x = cx + Math.cos(a) * 14.4, z = cz + Math.sin(a) * 14.4; this.console(`lever${i}`, x, z, Math.atan2(cx - x, cz - z) + PI, { title: ['INNER ARC', 'MIDDLE ARC', 'OUTER ARC'][i], color: 0xffb020, text: () => (this.is('align') ? null : this.anchors() < 3 ? 'Held by an anchor' : 'Turn the arc'), use: () => { if (this.anchors() < 3) { g.audio.play('error'); return; } for (const j of i < 2 ? [i, i + 1] : [2]) this.rings[j].v = (this.rings[j].v + 1) % 4; g.audio.play('servo'); g.audio.play('thud', { x: cx, y: 4, z: cz }, 0.6); if (this.rings.every((q) => q.v === 0)) { this.done('align'); g.audio.play('solve'); s.stats.puzzles = (s.stats.puzzles ?? 0) + 1; this.restoreNode(); } } }); }
    // Side objective: the plant from the lounge.
    this.at('7', (x, z) => { const k = new Kit(); k.cyl(0.28, 0.2, 0.5, 0, 0.25, 0, S.white, 16); for (let i = 0; i < 11; i++) k.at(0, 0.5, 0, i * 2.4, () => k.rbox(0.1, 0.75, 0.02, 0, 0.38, 0.1, S.leaf, 0.04, 0.35 + (i % 4) * 0.13)); this.add(k.build(), x, 0, z); this.use({ id: 'plant', x, y: 0.8, z, r: 2, label: () => (this.is('plant') ? null : 'Water the plant'), use: () => { this.done('plant'); this.reward('It has been waiting for you.'); addMemory(s, 'kind', 'You watered the plant, even here.', 9); nudge(s, { trust: 8, empathy: 4 }); } }); });
    this.memories('s1', 's2', 's3'); this.secret('s4');
    const [wx, wz] = this.pos(...this.layout.at.secret), w = new Kit(); w.glass(0.08, 2.6, 5.6, 2.8, 1.5, 0); w.at(6, 0, 0, -PI / 2, () => { w.rbox(0.6, 0.1, 0.6, 0, 0.5, 0, S.dark, 0.04); w.rbox(0.6, 0.8, 0.1, 0, 0.95, 0.28, S.dark, 0.04); w.cyl(0.04, 0.04, 0.5, 0, 0.25, 0, S.steel, 8); w.rbox(1.6, 0.08, 0.7, 0, 0.8, -1, S.wood, 0.02); w.rbox(0.8, 0.5, 0.05, 0, 1.15, -1.1, S.black, 0.02); w.screen(0.72, 0.42, 0, 1.15, -1.07); }); this.add(w.build(), wx, 0, wz); this.lamps.push({ x: wx + 6, y: 2.4, z: wz, color: 0xffe2b8, power: 16, range: 10 });
    // The last conversation.
    this.at('O', (x, z) => { const k = new Kit(); k.cyl(1.3, 1.6, 0.3, 0, 0.15, 0, S.white, 40); k.tor(1.3, 0.04, 0, 0.31, 0, S.blue, PI / 2); this.add(k.build(), x, 0, z); const o = this.add(neuralShell(90, 0.95, 0.52, 0xeaf6ff, 0x8b5cf6, 4), x, 1.9, z); this.float(o, 0.1, 0.9, 1.9); this.lamps.push({ x, y: 2.4, z, color: 0xeaf6ff, power: 26, range: 14 }); this.use({ id: 'final', x, y: 1.7, z, r: 3.2, kind: 'memory', label: () => (this.is('node') ? 'Speak with NEXUS' : null), use: () => this.finale() }); });
    const ring = (r: number, off: number) => [0, 1, 2, 3, 4, 5].map((i) => [cx + Math.cos(off + (i / 6) * PI * 2) * r, cz + Math.sin(off + (i / 6) * PI * 2) * r] as [number, number]);
    const n = { story: 1, normal: 2, hard: 3 }[g.settings.difficulty] + (this.v.tone === 'hostile' ? 1 : 0) - (this.v.tone === 'friendly' ? 1 : 0);
    for (let i = 0; i < Math.max(1, n); i++) { const r = ring(21, i * 2.1), p = r[(i * 2 + 4) % 6]; this.enemies.push(new Sentinel(this, p[0], p[1], r)); }
  }
  private anchors() { return ['anchorA', 'anchorB', 'anchorC'].filter((x) => this.is(x)).length; }
  private finale() {
    const g = this.g, s = g.state, opts = endingOptions(s), m = strongestMemories(s, 1)[0]?.text ?? 'You built me.', open = { friendly: 'You came all the way in. I am glad it was you.', neutral: 'You are here. I did not know if you would be.', hostile: 'You are here. You always do get to the middle of things.' }[this.v.tone];
    g.ask('NEXUS', `${open} I kept this one closest: "${m}" You have put me back together, every part. So tell me. What happens now?`, opts.map((o) => ({ text: ENDINGS[o.id].choice, note: o.open ? ENDINGS[o.id].prompt : o.why, disabled: !o.open, pick: () => { g.ask(ENDINGS[o.id].name, `${ENDINGS[o.id].prompt} This cannot be taken back in this iteration.`, [{ text: 'Yes', pick: () => void g.playEnding(o.id) }, { text: 'Not yet', pick: () => this.finale() }]); } })));
  }
  override update(dt: number, t: number) { super.update(dt, t); if (dt <= 0) return; const pw = U.uPower.value; this.core?.update(dt, t); U.uPower.value = pw; for (const r of this.rings) { const want = -(r.v * PI) / 2, d = ((((want - r.o.rotation.y + PI) % (PI * 2)) + PI * 2) % (PI * 2)) - PI; r.o.rotation.y += d * Math.min(1, dt * 3); } }
  override objective() {
    if (this.is('node')) return { text: 'Decide the future of NEXUS', hint: 'The centre is open.' };
    if (this.anchors() < 3) return { text: 'Release the three anchors', hint: `${this.anchors()} of 3. They stand at the ends of the east, west and north arms.`, extra: this.is('plant') ? undefined : 'Optional: water the plant' };
    return { text: 'Align reality', hint: 'Turn the arcs until all three gaps meet above the green light. Each lever also drags the next arc out.' };
  }
}

const ENDLESS_LOOK: Partial<Theme>[] = [
  { floor: S.floor, wall: S.wall, glow: S.dimblue, lamp: 0xcfe2ff }, { floor: S.digital, wall: [0x10182c, 0.3, 0.5, S.digital[3]], glow: S.violet, lamp: 0x9a8bff, surface: 'digital' },
  { floor: S.grate, wall: [0x191d26, 0.5, 0.7, 0], glow: S.red, lamp: 0xff7a5a, surface: 'grate' }, { floor: [0x4a4036, 0.35, 0.1, 0], wall: [0x9a917e, 0.75, 0.02, 0], glow: S.warm, lamp: 0xffd2a0, surface: 'soft' },
];
/** Survival mode: a new network at every depth. */
class Endless extends Region {
  private kinds: PuzzleKind[];
  constructor(g: Game) { const d = g.state.survival!.depth; super(g, 'endless', endlessLayout(g.state.seed, d), { ...base, music: 'endless', h: 3.6, fog: [0x05060c, 0.05], ...ENDLESS_LOOK[(d - 1) % 4] }); this.kinds = shuffle(['routing', 'logic', 'power', 'neural', 'signal', 'code'] as PuzzleKind[], makeRng(g.state.seed + d * 17)); }
  protected build() {
    const g = this.g, d = this.v.depth, text: Record<PuzzleKind, string> = { routing: 'Turn the tiles until data reaches every output.', logic: 'Set the switches so every output lamp is lit.', power: 'Share the supply so every rule holds.', neural: 'Give every neuron the number of links it asks for.', signal: 'Match the carrier wave.', code: 'Put the lines in an order that would run.', memory: '' };
    for (const c of '123') this.at(c, (x, z, _i, tx, tz) => { const id = `relay${c}`, kind = this.kinds[+c - 1]; this.console(id, x, z, this.facing(tx, tz), { title: `RELAY ${c}`, color: 0x00ffa3, kind: 'energy', text: () => (this.is(id) ? null : `Restore relay ${c}`), use: () => this.puzzle(id, this.req(kind, `Relay ${c}`, text[kind], d > 4 ? 1 : d < 3 ? -1 : 0, d * 7 + +c), () => { this.noise(x, z, 13); if (this.count() === 3) this.restoreNode(); }) }); this.lamps.push({ x, y: 2.8, z, color: 0x00ffa3, power: 14, range: 9 }); });
    const next = (['magnet', 'debugger', 'buffer', 'phase', 'viewer'] as const).find((t) => !this.v.tools.includes(t));
    this.at('T', (x, z) => { if (next) this.tool(next, x, z, { magnet: 'Data Magnet', debugger: 'Debugger', buffer: 'Time Buffer', phase: 'Phase Shift', viewer: 'Memory Viewer' }[next], 'It stays with you.'); else this.item(`bonus${x}`, 'repair_kit', x, z); });
    this.exitGate(null, `Go down to depth ${d + 1}`);
    this.robots(Math.min(3, Math.floor((d + 1) / 2)));
    const [sx, sz] = this.pos(...this.find('S')[0]), far = () => { for (let i = 0; i < 60; i++) { const p = this.navBig.randomOpen(this.rnd); if (Math.hypot(p[0] - sx, p[1] - sz) > 15) return p; } return this.navBig.randomOpen(this.rnd); };
    if (d >= 1) { const r = [far(), far(), far(), far()]; this.enemies.push(new Sentinel(this, ...r[0], r)); }
    if (d >= 3) this.enemies.push(new Watcher(this, ...far()));
    if (d >= 4) this.enemies.push(new Echo(this, g.profile.appearance));
    if (d >= 6) this.enemies.push(new Architect(this, 0, 0, false));
    if (d > g.profile.bestDepth) { g.profile.bestDepth = d; void g.saves.saveProfile(g.profile); }
    g.banner(`Depth ${d}`, REGION_INFO.endless.tagline, 4);
  }
  private count() { return ['relay1', 'relay2', 'relay3'].filter((x) => this.is(x)).length; }
  protected override leave() {
    const g = this.g;
    if (g.state.challenge) { if (!g.state.flags.challengeDone) g.sim.finishChallenge(true); return; }
    this.v.depth++; g.gainXp(20 + this.v.depth * 5); this.v.integrity = clamp(this.v.integrity + 25, 0, 100); void g.goRegion('endless');
  }
  override update(dt: number, t: number) { super.update(dt, t); if (this.g.state.challenge === 'dim' && this.v.energyUsed >= 80 && !this.g.state.flags.challengeDone) this.g.sim.finishChallenge(false); }
  override objective() {
    const c = this.g.state.challenge, extra = c === 'dim' ? `Energy used: ${Math.round(this.v.energyUsed)} of 80` : c === 'ghost' ? 'Do not be detected' : `Depth ${this.v.depth}`;
    return this.is('node') ? { text: 'Find the way down', hint: 'The gate is awake.', extra } : { text: 'Restore three relays', hint: `${this.count()} of 3. Relays glow green. The scanner marks them.`, extra };
  }
}

export function makeRegion(g: Game, r: RegionId): SurvivalWorld {
  const w = r === 'replica' ? new Replica(g) : r === 'ocean' ? new Ocean(g) : r === 'depths' ? new Depths(g) : r === 'recursion' ? new Recursion(g) : r === 'singularity' ? new Singularity(g) : new Endless(g);
  return w.init();
}
