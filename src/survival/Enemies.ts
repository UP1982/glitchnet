import * as THREE from 'three';
import { clamp, type Appearance } from '../core/types';
import { Avatar } from '../player/Avatar';
import { Kit, disposeTree } from '../rendering/GeometryKit';
import { MAT, S, makeHolo, type Surf } from '../rendering/Materials';
import { DIFFICULTY } from './SurvivalSystem';
import type { SurvivalWorld } from './SurvivalWorld';

export type EnemyState = 'patrol' | 'investigate' | 'search' | 'chase' | 'windup' | 'recover' | 'stunned' | 'flee' | 'dormant';
const PI = Math.PI;
const wrap = (a: number) => ((((a + PI) % (PI * 2)) + PI * 2) % (PI * 2)) - PI;

/** Finite state machine shared by every hostile entity: senses, movement, pursuit and giving up. */
export abstract class Enemy {
  group = new THREE.Group();
  pos: THREE.Vector3;
  yaw = 0;
  state: EnemyState = 'patrol';
  /** 0 unaware, 1 certain. */
  detect = 0;
  active = true;
  debuggable = false;
  protected path: [number, number][] = [];
  protected timer = 0;
  protected last = { x: 0, z: 0 };
  protected repath = 0;
  protected big = true;
  protected walk = 1.5;
  protected run = 4.4;
  protected sight = 11;
  protected fov = 1.05;
  protected hearing = 1;
  protected hitDamage = 24;
  protected reach = 1.35;
  protected giveUp = 6;
  private lost = 0;
  private warned = 0;
  private stepD = 0;
  private startPos: THREE.Vector3;
  private searches = 0;

  constructor(protected w: SurvivalWorld, x: number, z: number, public name: string) { this.pos = new THREE.Vector3(x, 0, z); this.startPos = this.pos.clone(); this.group.position.copy(this.pos); w.group.add(this.group); }
  protected get g() { return this.w.g; }
  protected get diff() { return DIFFICULTY[this.g.settings.difficulty]; }
  get hunting() { return this.active && (this.state === 'chase' || this.state === 'windup'); }
  get stunned() { return this.state === 'stunned'; }
  get threat() { return !this.active || this.stunned ? 0 : this.hunting ? 1 : this.state === 'search' || this.state === 'investigate' ? Math.max(0.45, this.detect) : this.detect; }
  get status() { return this.hunting ? `${this.name}: pursuing` : this.state === 'search' ? `${this.name}: searching` : this.state === 'investigate' ? `${this.name}: investigating` : this.detect > 0.05 ? `${this.name}: noticing` : ''; }
  protected dist() { const p = this.g.player.pos; return Math.hypot(p.x - this.pos.x, p.z - this.pos.z); }
  protected nav() { return this.big ? this.w.navBig : this.w.nav; }
  protected speed(run: boolean) { return (run ? this.run : this.walk) * this.diff.speed * (this.g.settings.simplified ? 0.8 : 1); }

  sees(): boolean {
    const p = this.g.player; if (p.hidden || !this.active) return false;
    const d = this.dist(), r = this.sight * this.diff.sight * (p.crouching ? 0.6 : 1) * (this.g.flashOn ? 1.2 : 1);
    if (d > r) return false;
    const a = Math.abs(wrap(Math.atan2(-(p.pos.x - this.pos.x), -(p.pos.z - this.pos.z)) - this.yaw));
    if (a > (this.hunting ? 2.2 : this.fov / 2) && d > 1.6) return false;
    return this.w.phys.clear(this.pos.x, 1.3, this.pos.z, p.pos.x, p.pos.y + (p.crouching ? 0.7 : 1.3), p.pos.z);
  }
  hear(x: number, z: number, loud: number, lure = false) {
    if (!this.active || ['chase', 'windup', 'stunned', 'flee', 'dormant', 'recover'].includes(this.state) && !(lure && this.state === 'chase')) return;
    if (Math.hypot(x - this.pos.x, z - this.pos.z) > loud * this.hearing * this.diff.sight) return;
    if (this.state !== 'investigate') this.notice();
    this.last = { x: x + (Math.random() - 0.5) * 2, z: z + (Math.random() - 0.5) * 2 }; this.state = 'investigate'; this.timer = 9; this.repath = 0;
  }
  sawHide(x: number, z: number) { if (this.hunting && this.dist() < 7) { this.last = { x, z }; this.state = 'search'; this.timer = 7; this.searches = 9; this.repath = 0; } }
  /** First sign of attention. There is always one of these before a chase. */
  private notice() { if (this.g.time < this.warned) return; this.warned = this.g.time + 7; this.g.audio.play('servo', { x: this.pos.x, y: 1.4, z: this.pos.z }); }
  scanned() {}
  stun(t: number) { this.state = 'stunned'; this.timer = t; this.detect = 0; this.path = []; this.g.audio.play('powerdown', this.pos); }
  reset() { this.state = 'patrol'; this.detect = 0; this.path = []; this.timer = 0; const p = this.g.state.survival!.checkpoint; this.pos.copy(this.startPos); if (Math.hypot(this.pos.x - p.x, this.pos.z - p.z) < 10) this.farAway(); }
  /** Moves somewhere the player is not. */
  protected farAway(min = 14) {
    const n = this.nav(), p = this.w.v.checkpoint, q = this.g.player.pos;
    for (let i = 0; i < 60; i++) { const [x, z] = n.randomOpen(Math.random); if (Math.hypot(x - p.x, z - p.z) > min && Math.hypot(x - q.x, z - q.z) > min) { this.pos.set(x, 0, z); return true; } }
    return false;
  }
  protected goto(x: number, z: number, run: boolean, dt: number): boolean {
    this.repath -= dt;
    if (this.repath <= 0 || !this.path.length) { this.repath = run ? 0.45 : 1.6; this.path = this.nav().path(this.pos.x, this.pos.z, x, z) ?? []; }
    while (this.path.length && Math.hypot(this.path[0][0] - this.pos.x, this.path[0][1] - this.pos.z) < 0.35) this.path.shift();
    if (!this.path.length) return true;
    const [tx, tz] = this.path[0], dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz) || 1;
    const want = Math.atan2(-dx, -dz), turn = wrap(want - this.yaw);
    this.yaw = wrap(this.yaw + clamp(turn, -dt * (run ? 8 : 4), dt * (run ? 8 : 4)));
    const v = Math.min(d, this.speed(run) * dt * clamp(Math.cos(turn) + 0.15, 0.05, 1)), nx = this.pos.x + (dx / d) * v, nz = this.pos.z + (dz / d) * v;
    if (this.w.blocked(nx, nz)) { this.path = []; this.repath = 0.8; return false; }
    this.pos.x = nx; this.pos.z = nz; this.stepD += v;
    if (this.stepD > (run ? 1.5 : 1.1)) { this.stepD = 0; this.footfall(run); }
    return false;
  }
  protected footfall(run: boolean) { this.g.audio.step('metal', run ? 0.9 : 0.4, this.pos); }
  protected face(x: number, z: number, dt: number, k = 5) { this.yaw = wrap(this.yaw + clamp(wrap(Math.atan2(-(x - this.pos.x), -(z - this.pos.z)) - this.yaw), -dt * k, dt * k)); }
  protected patrolPoint(): [number, number] { return this.nav().randomOpen(Math.random); }

  tick(dt: number, t: number) {
    if (!this.active || dt <= 0) return;
    this.think(dt, t);
    this.group.position.copy(this.pos); this.group.rotation.y = this.yaw;
    this.animate(dt, t);
  }
  protected think(dt: number, _t: number) {
    const p = this.g.player, seen = !['stunned', 'recover', 'dormant', 'flee'].includes(this.state) && this.sees(), d = this.dist();
    if (seen) { this.last = { x: p.pos.x, z: p.pos.z }; this.lost = 0; if (this.detect < 0.05) this.notice(); this.detect = clamp(this.detect + dt * (d < 4 ? 2.6 : 1.25) * this.diff.sight * (p.crouching ? 0.6 : 1)); } else { this.lost += dt; if (this.state !== 'chase') this.detect = clamp(this.detect - dt * 0.4); }
    switch (this.state) {
      case 'patrol': {
        if (this.detect >= 1) { this.startChase(); break; }
        if (this.detect > 0.25) { this.face(this.last.x, this.last.z, dt); break; }
        this.timer -= dt;
        if (this.timer > 0) break;
        if (!this.path.length) { const [x, z] = this.patrolPoint(); this.path = this.nav().path(this.pos.x, this.pos.z, x, z) ?? []; this.repath = 99; if (!this.path.length) { this.timer = 1; break; } }
        const e = this.path[this.path.length - 1]; this.repath = 99;
        if (this.goto(e[0], e[1], false, dt)) this.timer = 1 + Math.random() * 2.2;
        break;
      }
      case 'investigate': {
        if (this.detect >= 1) { this.startChase(); break; }
        this.timer -= dt;
        if (this.goto(this.last.x, this.last.z, false, dt * 1.35) || this.timer <= 0) { this.state = 'search'; this.timer = 6; this.searches = 0; }
        break;
      }
      case 'chase': {
        if (this.lost > (p.hidden ? 0.6 : this.giveUp)) { this.state = 'search'; this.timer = 8; this.searches = 0; this.path = []; break; }
        const tx = this.lost < 1.2 && !p.hidden ? p.pos.x : this.last.x, tz = this.lost < 1.2 && !p.hidden ? p.pos.z : this.last.z;
        if (seen && this.canStrike(d)) { this.state = 'windup'; this.timer = 0.5; this.g.audio.play('alert', this.pos, 0.6); break; }
        if (this.goto(tx, tz, true, dt) && this.lost > 1.2) { this.state = 'search'; this.timer = 7; this.searches = 0; }
        break;
      }
      case 'windup': this.face(p.pos.x, p.pos.z, dt, 9); this.timer -= dt; if (this.timer <= 0) { this.strike(d); this.state = 'recover'; this.timer = 2.8; } break;
      case 'recover': this.timer -= dt; if (this.timer <= 0) { this.detect = 0.5; this.state = 'search'; this.timer = 6; this.searches = 0; } break;
      case 'search': this.searching(dt); break;
      case 'stunned': this.timer -= dt; if (this.timer <= 0) { this.state = 'patrol'; this.g.audio.play('servo', this.pos); } break;
      case 'flee': this.timer -= dt; if (this.path.length) this.goto(...this.path[this.path.length - 1], true, dt); if (this.timer <= 0) { this.state = 'patrol'; this.path = []; } break;
    }
  }
  protected canStrike(d: number) { return d < this.reach; }
  protected strike(d: number) { const p = this.g.player; if (d < this.reach + 0.5 && !p.hidden && this.w.phys.clear(this.pos.x, 1, this.pos.z, p.pos.x, p.pos.y + 1, p.pos.z)) this.g.hurt(this.hitDamage * (this.g.settings.simplified ? 0.6 : 1), true, this.pos); }
  protected startChase() {
    this.state = 'chase'; this.path = []; this.repath = 0; this.lost = 0; this.w.v.detections++;
    this.g.audio.play(this.g.settings.horror < 0.3 ? 'alert' : 'sting'); if (this.g.settings.horror > 0.6 && !this.g.settings.noLoud) this.g.audio.play('screech', this.pos, 0.5);
    this.g.sayTrigger('hunt', 0.5);
    if (this.g.state.challenge === 'ghost' && !this.g.state.flags.challengeDone) this.g.sim.finishChallenge(false);
  }
  /** Checks places near where it lost you, then gives up. */
  protected searching(dt: number) {
    if (this.detect >= 1) { this.startChase(); return; }
    this.timer -= dt;
    const p = this.g.player;
    if (this.searches === 9) {
      // It watched you hide, so it opens the door.
      const L = this.w.hidingNear(this.last.x, this.last.z, 1)[0], ex = L ? L.x + Math.sin(L.ry) * 1.2 : this.last.x, ez = L ? L.z + Math.cos(L.ry) * 1.2 : this.last.z;
      if (this.goto(ex, ez, true, dt) || Math.hypot(ex - this.pos.x, ez - this.pos.z) < 0.8) { if (p.hidden && L && Math.hypot(p.pos.x - L.x, p.pos.z - L.z) < 0.5) { this.w.unhide(true); this.g.hurt(this.hitDamage * 0.8, true, this.pos); this.state = 'recover'; this.timer = 3.2; } this.searches = 0; }
      return;
    }
    if (this.timer <= 0) { this.state = 'patrol'; this.path = []; this.detect = 0; return; }
    if (!this.path.length) { const a = Math.random() * PI * 2, r = 2 + Math.random() * 4; this.last = { x: this.last.x + Math.cos(a) * r * 0.5, z: this.last.z + Math.sin(a) * r * 0.5 }; const c = this.nav().nearest(this.last.x, this.last.z); if (c) { const [x, z] = this.nav().toWorld(...c); this.path = this.nav().path(this.pos.x, this.pos.z, x, z) ?? []; this.repath = 99; } if (!this.path.length) this.yaw += dt * 2; } else { const e = this.path[this.path.length - 1]; this.goto(e[0], e[1], false, dt * 1.2); }
  }
  protected abstract animate(dt: number, t: number): void;
  dispose() { disposeTree(this.group); this.group.removeFromParent(); }
}

const VOID: Surf = [0x040406, 0.85, 0.1, 0];
const spots = (n: number, r: number, y: number, k: Kit, s: Surf, size: number) => { for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2; k.box(size, size, size, Math.cos(a) * r, y, Math.sin(a) * r, s); } };

/** Tall and patient. It only moves when nobody is looking, and it cannot stand the scanner. */
export class Watcher extends Enemy {
  protected override sight = 40; protected override run = 5.2; protected override walk = 4.6; protected override hitDamage = 26; protected override reach = 1.3;
  private met = false; private away = 0; private look = 0; private parts: THREE.Group; private stareT = 0;
  constructor(w: SurvivalWorld, x: number, z: number) {
    super(w, x, z, 'Watcher');
    const k = new Kit(); k.rbox(0.3, 1.25, 0.2, 0, 1.75, 0, VOID, 0.08); for (const s of [-1, 1]) { k.rbox(0.1, 1.3, 0.1, s * 0.12, 0.62, 0, VOID, 0.04); k.rbox(0.07, 0.85, 0.07, s * 0.27, 1.85, 0, VOID, 0.03, 0, 0, s * 0.12); k.rbox(0.06, 0.95, 0.06, s * 0.36, 1.05, -0.06, VOID, 0.03, 0.12, 0, s * 0.04); for (let f = 0; f < 4; f++) k.cone(0.012, 0.3, s * 0.38 + (f - 1.5) * 0.028, 0.45, -0.1, VOID, 4, PI); }
    this.group.add(k.build());
    const h = new Kit(); h.sph(0.16, 0, 0.1, 0, VOID, 14, 1.35); h.cyl(0.11, 0.11, 0.03, 0, 0.12, -0.15, S.black, 24, PI / 2); h.tor(0.1, 0.012, 0, 0.12, -0.165, S.red); h.cyl(0.03, 0.03, 0.02, 0, 0.12, -0.17, S.red, 14, PI / 2); h.tor(0.3, 0.008, 0, 0.12, 0, S.red, 0.3); this.parts = h.build(); this.parts.position.set(0, 2.45, 0); this.group.add(this.parts);
  }
  override get hunting() { return this.active && !this.away && this.dist() < 7 && !this.watched(); }
  override get threat() { const d = this.dist(); return this.away > 0 ? 0 : clamp(1.15 - d / 16); }
  override get status() { return this.away > 0 || this.dist() > 14 ? '' : 'Watcher: do not look away'; }
  private watched() {
    const c = this.g.rdr.camera, v = new THREE.Vector3(this.pos.x, 1.6, this.pos.z), d = v.distanceTo(c.position); if (d > 45 || this.g.player.hidden) return false;
    v.project(c); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.3) return false;
    const e = this.g.player.eyePos(); return this.w.phys.clear(e.x, e.y, e.z, this.pos.x, 2.3, this.pos.z) || this.w.phys.clear(e.x, e.y, e.z, this.pos.x, 1, this.pos.z);
  }
  override scanned() { if (this.dist() > 16) return; this.g.audio.play('screech', this.pos, 0.7); this.banish(26); this.g.toast('The Watcher recoils from the light.', 'good'); }
  private banish(t: number) { this.away = t; this.farAway(18); this.group.visible = false; }
  override hear() {}
  override reset() { this.banish(20); }
  protected override think(dt: number) {
    if (this.away > 0) { this.away -= dt; this.group.visible = false; if (this.away <= 0) { if (this.farAway(12) && !this.watched()) { this.group.visible = true; this.away = 0; } else this.away = 1; } return; }
    if (this.state === 'stunned') { this.timer -= dt; if (this.timer <= 0) this.state = 'patrol'; return; }
    const seen = this.watched(), d = this.dist(), p = this.g.player;
    this.face(p.pos.x, p.pos.z, dt, 20);
    if (seen) {
      this.look += dt; this.stareT += dt;
      if (!this.met && d < 24) { this.met = true; this.g.unlock('ghost_machine'); this.g.audio.play('reverse'); this.g.toast('It moves when you are not looking. The scanner hurts it.', 'warn'); }
      if (this.stareT > 9 && d > 6) { this.stareT = 0; this.banish(14); }
      return;
    }
    if (this.look > 0.4) { this.look = 0; }
    if (p.hidden) { if (d < 5) this.banish(12); return; }
    if (d < this.reach) { this.g.hurt(this.hitDamage * (this.g.settings.simplified ? 0.6 : 1), true, this.pos); this.g.audio.play('sting'); this.g.rdr.post.glitch = 1; this.banish(24); return; }
    this.goto(p.pos.x, p.pos.z, d < 9, dt * (0.55 + this.g.settings.horror * 0.45));
  }
  protected override footfall() { if (this.dist() < 12) this.g.audio.play('servo', this.pos, 0.35); }
  protected animate(_dt: number, t: number) { this.parts.rotation.z = Math.sin(t * 0.7) * 0.18; this.parts.rotation.x = Math.sin(t * 9) * 0.02; }
}

/** A maintenance machine that hunts by sound and knows the tunnels. */
export class Crawler extends Enemy {
  protected override big = false; protected override walk = 2.1; protected override run = 5.5; protected override sight = 6.5; protected override fov = 2.1; protected override hearing = 1.7; protected override giveUp = 4; protected override hitDamage = 26; override debuggable = true;
  private legs: THREE.Group[] = []; private body: THREE.Group; private checks: { x: number; z: number; ry: number }[] = []; private phase = Math.random() * 6; private last0 = new THREE.Vector3();
  constructor(w: SurvivalWorld, x: number, z: number) {
    super(w, x, z, 'Crawler');
    const k = new Kit(); k.rbox(0.62, 0.3, 1, 0, 0, 0, [0xb0702a, 0.6, 0.35, 0], 0.09); k.rbox(0.5, 0.14, 0.7, 0, 0.18, 0.05, S.dark, 0.05); k.rbox(0.36, 0.2, 0.3, 0, 0.02, -0.6, S.black, 0.05); for (const s of [-1, 0, 1]) k.sph(0.045, s * 0.11, 0.04 + (s ? 0 : 0.05), -0.76, S.red, 8); k.pipe([[0.15, 0.2, 0.3], [0.2, 0.45, 0.1], [0.05, 0.25, -0.3]], 0.03, S.copper); k.box(0.63, 0.04, 0.2, 0, 0, 0.25, S.hazard); k.at(0, 0.28, 0.35, 0, () => k.pipe([[0, 0, 0], [0, 0.35, 0.15], [0, 0.45, -0.25]], 0.03, S.steel));
    this.body = k.build(); this.body.position.y = 0.55; this.group.add(this.body);
    for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, z0 = -0.35 + Math.floor(i / 2) * 0.35, l = new Kit(); l.rbox(0.42, 0.06, 0.07, s * 0.2, 0.1, 0, S.steel, 0.02, 0, 0, s * 0.45); l.rbox(0.05, 0.62, 0.05, s * 0.42, -0.1, 0, S.dark, 0.02, 0, 0, s * 0.18); l.sph(0.035, s * 0.47, -0.42, 0, S.rubber, 6); const lg = l.build(); lg.position.set(s * 0.28, 0, z0); this.body.add(lg); this.legs.push(lg); }
  }
  protected override footfall(run: boolean) { this.g.audio.play('servo', this.pos, run ? 0.7 : 0.3); }
  protected override searching(dt: number) {
    // Works through nearby lockers. A quiet player has good odds, and it never checks the same one twice.
    if (!this.checks.length && this.timer > 5.5 && Math.random() < dt * 0.8) this.checks = this.w.hidingNear(this.pos.x, this.pos.z, 9).slice(0, 2);
    const c = this.checks[0];
    if (c && this.detect < 1) {
      const x = c.x + Math.sin(c.ry) * 1.25, z = c.z + Math.cos(c.ry) * 1.25; this.timer = Math.max(this.timer, 2);
      if (this.goto(x, z, false, dt * 1.3)) { this.checks.shift(); this.g.audio.play('thud', this.pos); const p = this.g.player; if (p.hidden && Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 0.5) { if (Math.random() < 0.3 * this.diff.damage) { this.w.unhide(true); this.g.hurt(18, true, this.pos); this.state = 'recover'; this.timer = 3.4; this.checks = []; } else this.g.toast('It taps the door, listens, and moves on.', 'info'); } }
      return;
    }
    super.searching(dt);
  }
  protected animate(dt: number) {
    const v = this.pos.distanceTo(this.last0) / Math.max(dt, 0.001); this.last0.copy(this.pos); this.phase += dt * Math.min(v, 7) * 4.5;
    this.legs.forEach((l, i) => { const a = this.phase + (i % 3) * 2.1 + (i % 2) * PI; l.rotation.y = Math.sin(a) * 0.35 * Math.min(1, v); l.rotation.z = Math.max(0, Math.cos(a)) * 0.3 * Math.min(1, v) * (i % 2 ? 1 : -1); });
    this.body.position.y = this.stunned ? 0.3 : 0.55 + Math.sin(this.phase * 2) * 0.025; this.body.rotation.z = this.stunned ? 0.15 : 0;
  }
}

/** A warden with a visible field of view. Everything it can see is painted on the floor. */
export class Sentinel extends Enemy {
  protected override sight = 9.5; protected override fov = 1.0; protected override run = 3.9; protected override walk = 1.7; protected override giveUp = 5; protected override hitDamage = 16; override debuggable = true; protected override hearing = 0.7;
  private cone: THREE.Mesh; private rings: THREE.Group; private lamp: THREE.Mesh; private mat = makeHolo(0.75); private col: THREE.BufferAttribute;
  constructor(w: SurvivalWorld, x: number, z: number, private route: [number, number][] = []) {
    super(w, x, z, 'Sentinel');
    const k = new Kit(); k.cone(0.42, 1.2, 0, 0.75, 0, S.white, 6, PI); k.cyl(0.45, 0.32, 0.34, 0, 1.52, 0, S.white, 6); k.cyl(0.3, 0.42, 0.28, 0, 1.84, 0, S.dark, 6); k.box(0.5, 0.05, 0.05, 0, 1.55, -0.4, S.red); for (const s of [-1, 1]) k.rbox(0.12, 0.8, 0.35, s * 0.62, 1.5, 0, S.white, 0.05, 0, 0, s * -0.12); this.group.add(k.build());
    const r = new Kit(); r.tor(0.7, 0.025, 0, 0, 0, S.steel, PI / 2); spots(6, 0.7, 0, r, S.red, 0.06); this.rings = r.build(); this.rings.position.y = 1.15; this.group.add(this.rings);
    const g = new THREE.CircleGeometry(1, 26, PI / 2 - this.fov / 2, this.fov); g.rotateX(-PI / 2); this.col = new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3); g.setAttribute('aCol', this.col);
    this.cone = new THREE.Mesh(g, this.mat); this.cone.position.y = 0.06; this.cone.userData.own = this.cone.userData.ownMat = true; this.group.add(this.cone);
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), new THREE.MeshBasicMaterial({ color: 0x00d4ff })); this.lamp.position.set(0, 1.86, -0.32); this.lamp.userData.own = this.lamp.userData.ownMat = true; this.group.add(this.lamp);
  }
  private leg = 0;
  protected override patrolPoint(): [number, number] { if (!this.route.length) return super.patrolPoint(); this.leg = (this.leg + 1) % this.route.length; return this.route[this.leg]; }
  protected override canStrike(d: number) { return d < 7.5; }
  /** Fires a bolt after a clear wind-up. Breaking line of sight dodges it. */
  protected override strike(d: number) { const p = this.g.player; this.g.audio.play('zap', this.pos); if (d < 10 && !p.hidden && this.w.phys.clear(this.pos.x, 1.7, this.pos.z, p.pos.x, p.pos.y + 1.1, p.pos.z) && !this.w.walls.length) this.g.hurt(this.hitDamage, true, this.pos); const len = Math.min(d, 10), m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6).rotateX(PI / 2), new THREE.MeshBasicMaterial({ color: 0xff1744, transparent: true })); m.userData.own = m.userData.ownMat = true; m.position.set(this.pos.x - Math.sin(this.yaw) * len * 0.5, 1.6, this.pos.z - Math.cos(this.yaw) * len * 0.5); m.rotation.y = this.yaw; this.w.group.add(m); this.w.fadeOut(m, 0.35, (l) => { (m.material as THREE.MeshBasicMaterial).opacity = l / 0.35; }); }
  protected animate(dt: number, t: number) {
    const off = this.stunned, hot = this.hunting, c = off ? [0.02, 0.03, 0.05] : hot ? [1, 0.02, 0.06] : this.detect > 0.1 || this.state !== 'patrol' ? [1, 0.45, 0.02] : [0, 0.4, 0.8];
    for (let i = 0; i < this.col.count; i++) this.col.setXYZ(i, c[0], c[1], c[2]); this.col.needsUpdate = true;
    const r = this.sight * this.diff.sight * (this.g.player.crouching ? 0.6 : 1); this.cone.scale.set(r, 1, r); this.cone.visible = !off;
    (this.lamp.material as THREE.MeshBasicMaterial).color.setRGB(c[0] * 2, c[1] * 2, c[2] * 2);
    this.rings.rotation.y += dt * (hot ? 5 : 1.2); this.group.position.y = off ? -0.12 : 0.12 + Math.sin(t * 1.8) * 0.06;
  }
  override footfall() {}
}

/** Repeats your own movements a few seconds late. The more corrupted the network, the more it gets wrong. */
export class Echo extends Enemy {
  private body: Avatar; private log: { x: number; y: number; z: number; yaw: number; v: number; c: boolean }[] = []; private acc = 0; private head = 0; private wait = 0; private spd = 0; private crouch = false; private drift = new THREE.Vector2(); private mat = makeHolo(0.9); private closing = 0;
  delay = 9;
  constructor(w: SurvivalWorld, look: Appearance) {
    super(w, 0, 0, 'Echo');
    this.body = new Avatar({ ...look, suit: '#1C2433', accent: '#8B5CF6' }); this.group.add(this.body.group); this.group.visible = false; this.mat.dispose();
  }
  override get hunting() { return this.group.visible && this.dist() < 6; }
  override get threat() { return this.group.visible ? clamp(1.2 - this.dist() / 11) : 0; }
  override get status() { return this.group.visible && this.dist() < 12 ? 'Echo: following your footsteps' : ''; }
  override hear() {}
  override sawHide() {}
  override reset() { this.log = []; this.head = 0; this.delay = 10; this.group.visible = false; }
  protected override think(dt: number) {
    const p = this.g.player;
    this.acc += dt;
    while (this.acc >= 0.05) { this.acc -= 0.05; if (!p.hidden) this.log.push({ x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, v: p.speed, c: p.crouching }); }
    this.delay = Math.max(3.2 / this.diff.speed, this.delay - dt * 0.05);
    if (this.state === 'stunned') { this.timer -= dt; if (this.timer <= 0) this.state = 'patrol'; return; }
    const want = this.log.length - this.delay * 20;
    if (want < 1) return;
    if (!this.group.visible) { this.group.visible = true; this.g.audio.play('reverse', this.pos); this.head = want; this.g.toast('Something is repeating your steps. Do not double back into it.', 'warn'); }
    if (this.wait > 0) { this.wait -= dt; this.spd = 0; return; }
    const err = this.g.state.res.corruption / 100;
    if (Math.random() < dt * 0.06 * (1 + err * 2)) { this.wait = 0.4 + Math.random() * 1.4 * err; this.g.audio.play('glitch', this.pos, 0.5); }
    this.head = Math.min(this.log.length - 1, this.head + dt * 20 * (this.head < want ? 1.25 : 0.95));
    const q = this.log[Math.floor(this.head)];
    if (this.w.blocked(q.x, q.z)) { this.delay += 3; this.head = Math.max(0, this.head - 1); this.wait = 1; return; }
    this.drift.x += (Math.sin(this.g.time * 0.9) * err * 0.7 - this.drift.x) * dt; this.drift.y += (Math.cos(this.g.time * 0.7) * err * 0.7 - this.drift.y) * dt;
    const nx = q.x + this.drift.x, nz = q.z + this.drift.y; if (this.w.navBig.walkable(nx, nz)) this.pos.set(nx, q.y, nz); else this.pos.set(q.x, q.y, q.z);
    this.yaw = q.yaw; this.spd = q.v; this.crouch = q.c;
    this.closing -= dt;
    if (this.dist() < 0.95 && this.closing <= 0 && !p.hidden) { this.g.hurt(22, true, this.pos); this.g.rdr.post.glitch = 1; this.closing = 3; this.delay = 9; this.head = Math.max(0, this.log.length - 180); }
    if (this.log.length > 4000) { this.log.splice(0, 2000); this.head = Math.max(0, this.head - 2000); }
  }
  protected animate(dt: number, t: number) { this.body.update(dt, this.spd, this.crouch, false, t); this.body.group.position.x = Math.random() < 0.05 ? (Math.random() - 0.5) * 0.3 : 0; }
  override dispose() { this.body.dispose(); super.dispose(); }
}

/** It never touches you. It edits the place you are standing in. */
export class Architect extends Enemy {
  private rings: THREE.Group[] = []; private next = 16; private plan: (() => void) | null = null; private warnT = 0; private blocks: { mesh: THREE.Object3D; body: ReturnType<SurvivalWorld['phys']['box']>; until: number }[] = [];
  constructor(w: SurvivalWorld, x: number, z: number, private swap: boolean) {
    super(w, x, z, 'Architect');
    const k = new Kit(); k.ico(0.55, 0, 0, 0, S.white, 0); k.ico(0.3, 0, 1.1, 0, S.black, 0); k.box(0.3, 0.03, 0.03, 0, 1.12, -0.26, S.violet); for (let i = 0; i < 7; i++) k.rbox(0.1, 1.2 + (i % 3) * 0.5, 0.05, Math.sin(i * 0.9) * 0.5, -1.2 - (i % 3) * 0.25, Math.cos(i * 0.9) * 0.4, S.white, 0.02); this.group.add(k.build());
    [1.3, 1.7, 2.2].forEach((r, i) => { const q = new Kit(); q.tor(r, 0.03, 0, 0, 0, i % 2 ? S.violet : S.gold); for (let j = 0; j < 5; j++) { const a = (j / 5) * PI * 2 + i; q.at(Math.cos(a) * r, Math.sin(a) * r, 0, 0, () => q.box(0.2, 0.2, 0.2, 0, 0, 0, S.white), 0, a); } const g = q.build(); this.rings.push(g); this.group.add(g); });
  }
  override get hunting() { return false; }
  override get threat() { return this.warnT > 0 ? 0.6 : 0; }
  override get status() { return this.warnT > 0 ? 'Architect: rearranging' : ''; }
  override hear() {}
  override sawHide() {}
  override reset() { this.next = 16; this.plan = null; this.warnT = 0; }
  protected override think(dt: number) {
    const p = this.g.player.pos, t = this.g.time;
    for (const b of this.blocks.slice()) if (t > b.until) { this.w.phys.remove(b.body); this.w.fadeOut(b.mesh, 0.5, (l) => { b.mesh.position.y = -(0.5 - l) * 5; }); this.blocks.splice(this.blocks.indexOf(b), 1); }
    if (this.plan) { this.warnT -= dt; if (this.warnT <= 0) { this.plan(); this.plan = null; this.next = (17 - this.g.state.res.corruption * 0.04) / this.diff.speed; } return; }
    this.next -= dt;
    if (this.next > 0) return;
    // Every change is announced, and nothing is ever raised where you stand.
    this.warnT = 2.2; this.g.audio.play('reverse'); 
    if (this.swap && Math.random() < 0.55) { this.g.toast('The Architect is swapping the platforms.', 'warn'); this.plan = () => this.w.setPhase(this.w.phaseSet === 'a' ? 'b' : 'a'); return; }
    const spots: [number, number][] = [];
    for (let i = 0; i < 12; i++) { const a = Math.random() * PI * 2, r = 3.5 + Math.random() * 4, cx = Math.floor((p.x + Math.cos(a) * r) / 2), cz = Math.floor((p.z + Math.sin(a) * r) / 2); if (this.w.ch(cx, cz) === '.' && this.w.ch(cx + 1, cz) !== ' ' && this.w.ch(cx - 1, cz) !== ' ') spots.push([cx, cz]); }
    if (!spots.length) { this.next = 5; this.warnT = 0; return; }
    const pick = spots.slice(0, 2); for (const [a, b] of pick) this.w.mark(a * 2 + 1, 0.8, b * 2 + 1, 'Wall rising', '#B794FF', 2.2);
    this.plan = () => { for (const [a, b] of pick) { const x = a * 2 + 1, z = b * 2 + 1; if (Math.hypot(this.g.player.pos.x - x, this.g.player.pos.z - z) < 1.6) continue; const k = new Kit(); k.rbox(1.9, 2.6, 1.9, 0, 1.3, 0, S.white, 0.06); k.box(1.94, 0.05, 1.94, 0, 1.2, 0, S.violet); const m = this.w.add(k.build(), x, 0, z); this.blocks.push({ mesh: m, body: this.w.phys.box(x, 1.3, z, 0.95, 1.3, 0.95), until: this.g.time + 11 }); this.g.audio.play('thud', { x, y: 1, z }); } };
  }
  override tick(dt: number, t: number) {
    this.think(dt); const p = this.g.player.pos, a = t * 0.11;
    this.pos.set(p.x + Math.cos(a) * 17, 0, p.z + Math.sin(a) * 17); this.group.position.set(this.pos.x, 8 + Math.sin(t * 0.5) * 1.2, this.pos.z); this.group.lookAt(p.x, 5, p.z); this.group.rotateY(PI);
    this.rings.forEach((r, i) => r.rotation.set(t * (0.2 + i * 0.1) * (this.warnT > 0 ? 5 : 1), t * 0.13 * (i + 1), 0));
  }
  protected animate() {}
}
void MAT;
