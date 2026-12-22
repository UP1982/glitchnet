import * as THREE from 'three';
import { REGION_INFO } from '../config/archives';
import { ITEMS } from '../config/tools';
import type { MusicMode } from '../audio/MusicManager';
import type { Game } from '../core/Game';
import type { Collider } from '../core/Physics';
import { clamp, makeRng, type ItemId, type RegionId, type SurvivalState, type ToolId } from '../core/types';
import { nudge } from '../intelligence/Personality';
import type { PuzzleRequest } from '../puzzles/types';
import type { Surface } from '../player/Player';
import { Kit, disposeTree } from '../rendering/GeometryKit';
import type { LightSpot } from '../rendering/Lighting';
import { MAT, S, U, makeHolo, type Surf } from '../rendering/Materials';
import { ui } from '../ui/store';
import { World, label, type Interactable } from '../world/World';
import type { Enemy } from './Enemies';
import type { Layout } from './layouts';
import { NavGrid } from './Navigation';
import { addItem, grantTool, isDone, mark, setCheckpoint } from './SurvivalSystem';
import { Tools } from './Tools';

export const T = 2;
export interface Theme {
  floor: Surf; wall: Surf; trim: Surf; glow: Surf; ceil: Surf | null; h: number; fog: [number, number]; sky: number; ground: number; ambient: number; env: number;
  music: MusicMode; surface: Surface; echo: number; drone: [number, number, number]; lamp: number; lampPower: number; lampEvery: number; flicker: number;
}
export interface Marker { x: number; y: number; z: number; text: string; color: string; until: number }
interface Phase { body: Collider | null; mesh: THREE.Object3D; on: boolean; x: number; z: number; set: 'a' | 'b' }
interface Mover { body: Collider; mesh: THREE.Object3D; a: THREE.Vector3; b: THREE.Vector3; t: number; speed: number }
interface Hazard { x: number; z: number; kind: 'surge' | 'steam'; mesh: THREE.Object3D; phase: number; on: boolean; warn: boolean }
interface Bridge { id: string; x: number; z: number; meshes: THREE.Object3D[]; ghost: THREE.Object3D; cells: [number, number][]; door: boolean; body: Collider[] }
interface SlideDoor { id: string; x: number; z: number; mesh: THREE.Object3D; body: Collider | null; open: number }
interface Locker { x: number; z: number; ry: number; door: THREE.Object3D }
const KIND_COLOR = { object: '#00D4FF', energy: '#00FFA3', corruption: '#FF1744', path: '#B794FF', memory: '#F1F5F9' };

/** Shared behaviour of every region: tiles, hazards, pickups, hiding, checkpoints and enemies. */
export abstract class SurvivalWorld extends World {
  nav!: NavGrid;
  /** Same grid without the crawl tunnels, for tall enemies. */
  navBig!: NavGrid;
  layout: Layout;
  enemies: Enemy[] = [];
  tools: Tools;
  /** Falls to a quarter while the Time Buffer runs. */
  slow = 1;
  phased = 0;
  walls: { x: number; z: number; ry: number; until: number; mesh: THREE.Object3D }[] = [];
  marks: Marker[] = [];
  lamps: LightSpot[] = [];
  v: SurvivalState;
  theme: Theme;
  rnd: () => number;
  protected hemi: THREE.HemisphereLight;
  private phases: Phase[] = [];
  phaseSet: 'a' | 'b' = 'a';
  private movers: Mover[] = [];
  private hazards: Hazard[] = [];
  bridges: Bridge[] = [];
  /** Region objects the Patch Device can fix. */
  patchables: { id: string; x: number; y: number; z: number; fix: () => void }[] = [];
  private hiddenText: THREE.Object3D[] = [];
  private doors: SlideDoor[] = [];
  private veil: { body: Collider | null; mesh: THREE.Mesh; x: number; z: number }[] = [];
  private frags: { o: THREE.Object3D; id: string; pull: boolean }[] = [];
  private items: { o: THREE.Object3D; id: string; item: ItemId; warned: number }[] = [];
  private pads: { x: number; z: number; id: string; ring: THREE.Object3D }[] = [];
  private spin: { o: THREE.Object3D; k: number; y: number }[] = [];
  private lockers: Locker[] = [];
  private hiding: Locker | null = null;
  private solids: { x: number; z: number; sx: number; sz: number }[] = [];
  protected safe = { x: 0, y: 0, z: 0 };
  private safeT = 0;
  private uiT = 0;
  private chase = 0;
  seen = new Set<string>();
  private veilMat = makeHolo(0.8);
  private temp: { o: THREE.Object3D; life: number; tick: (l: number) => void }[] = [];

  constructor(g: Game, public region: RegionId, layout: Layout, theme: Theme) {
    super(g);
    this.layout = layout; this.theme = theme; this.v = g.state.survival!;
    this.rnd = makeRng((g.state.seed ^ (region.length * 7717)) >>> 0);
    this.hemi = new THREE.HemisphereLight(theme.sky, theme.ground, theme.ambient);
    this.group.add(this.hemi);
    this.surface = theme.surface;
    g.rdr.scene.fog = new THREE.FogExp2(theme.fog[0], theme.fog[1]); g.rdr.scene.background = new THREE.Color(theme.fog[0]);
    g.rdr.setEnvironment(theme.env); g.audio.setMusic(theme.music); g.audio.setEcho(theme.echo); g.audio.setDrone(...theme.drone);
    U.uCorrupt.value = 0.12; Object.assign(g.rdr.post, { aberration: 0.0022, vignette: 0.6, grain: 0.035 });
    const W = layout.rows[0].length, H = layout.rows.length;
    this.nav = new NavGrid(W * 2, H * 2, T / 2); this.navBig = new NavGrid(W * 2, H * 2, T / 2);
    this.tools = new Tools(this);
  }
  /** Runs after the subclass has finished constructing. */
  init(): this {
    const g = this.g, region = this.region;
    this.parse();
    g.rdr.lights.spots = this.lamps;
    this.build();
    const s = this.find('S')[0], [x, z] = s ? this.pos(...s) : [0, 0];
    if (this.v.checkpoint.id === 'start') { this.v.checkpoint = { region, id: 'start', x, y: 0.1, z, yaw: this.startYaw() }; }
    const c = this.checkpointPos(); this.spawn = { x: c.x, y: c.y, z: c.z, yaw: c.yaw }; this.safe = { x: c.x, y: c.y, z: c.z };
    if (!this.is('intro')) { this.done('intro'); const i = REGION_INFO[region]; g.banner(i.name, i.tagline, 6); setTimeout(() => { if (g.world === this) g.sayTrigger('region'); }, 2600); }
    ui.set({ region });
    return this;
  }
  /** Region content on top of the shared tiles. */
  protected abstract build(): void;
  /** Faces the longest open line from the start, so nobody wakes up staring at a wall. */
  protected startYaw() {
    const s = this.find('S')[0]; let best = 0, yaw = 0;
    if (s) for (const [dx, dz, r] of [[0, -1, 0], [1, 0, -Math.PI / 2], [-1, 0, Math.PI / 2], [0, 1, Math.PI]] as const) { let n = 0; while (n < 30 && !' #im'.includes(this.ch(s[0] + dx * (n + 1), s[1] + dz * (n + 1)))) n++; if (n > best) { best = n; yaw = r; } }
    return yaw;
  }
  objective(): { text: string; hint: string; extra?: string } | null { return null; }

  // Helpers

  ch(x: number, z: number) { return this.layout.rows[z]?.[x] ?? ' '; }
  find(c: string) { const o: [number, number][] = []; this.layout.rows.forEach((r, z) => { for (let x = 0; x < r.length; x++) if (r[x] === c) o.push([x, z]); }); return o; }
  pos(x: number, z: number): [number, number] { return [(x + 0.5) * T, (z + 0.5) * T]; }
  key(id: string) { return `${this.region}${this.region === 'endless' ? this.v.depth : ''}:${id}`; }
  is(id: string) { return isDone(this.v, this.key(id)); }
  done(id: string) { mark(this.v, this.key(id)); }
  checkpointPos() { return this.v.checkpoint; }
  add(o: THREE.Object3D, x: number, y: number, z: number, ry = 0) { o.position.set(x, y, z); o.rotation.y = ry; this.group.add(o); return o; }
  protected solid(x: number, z: number, sx: number, h: number, sz: number, y = 0) { this.solids.push({ x, z, sx, sz }); return this.phys.box(x, y + h / 2, z, sx / 2, h / 2, sz / 2); }
  use(it: Interactable) { this.interact.push(it); return it; }
  drop(id: string) { this.interact = this.interact.filter((i) => i.id !== id); }
  /** Direction from a wall tile's neighbour toward open floor, for placing things against walls. */
  facing(x: number, z: number): number { for (const [dx, dz, r] of [[0, 1, 0], [1, 0, Math.PI / 2], [0, -1, Math.PI], [-1, 0, -Math.PI / 2]] as const) if ('# '.includes(this.ch(x - dx, z - dz)) && !'# i'.includes(this.ch(x + dx, z + dz))) return r; return 0; }

  // Tiles

  private parse() {
    const rows = this.layout.rows, W = rows[0].length, H = rows.length, th = this.theme;
    const floorish = (c: string) => c !== ' ' && c !== '#' && c !== 'B' && c !== 'a' && c !== 'b' && c !== 'M';
    // Merge runs of the same kind into a few large boxes for the physics engine.
    const merge = (ok: (c: string) => boolean, f: (x: number, z: number, w: number, d: number) => void) => {
      const used = new Set<number>();
      for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
        if (used.has(z * W + x) || !ok(rows[z][x])) continue;
        let w = 1; while (x + w < W && ok(rows[z][x + w]) && !used.has(z * W + x + w)) w++;
        let d = 1; outer: while (z + d < H) { for (let i = 0; i < w; i++) if (!ok(rows[z + d][x + i]) || used.has((z + d) * W + x + i)) break outer; d++; }
        for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) used.add((z + j) * W + x + i);
        f((x + w / 2) * T, (z + d / 2) * T, w * T, d * T);
      }
    };
    merge(floorish, (x, z, w, d) => this.phys.box(x, -0.25, z, w / 2, 0.25, d / 2));
    merge((c) => c === '#', (x, z, w, d) => this.phys.box(x, 3, z, w / 2, 3.2, d / 2));
    merge((c) => c === 't', (x, z, w, d) => this.phys.box(x, 2.6, z, w / 2, 1.45, d / 2));
    if (th.ceil) this.phys.box((W * T) / 2, th.h + 0.3, (H * T) / 2, (W * T) / 2, 0.2, (H * T) / 2);
    const CH = 9;
    for (let cx = 0; cx < W; cx += CH) for (let cz = 0; cz < H; cz += CH) {
      const k = new Kit();
      let any = false;
      for (let z = cz; z < Math.min(H, cz + CH); z++) for (let x = cx; x < Math.min(W, cx + CH); x++) {
        const c = rows[z][x], [px, pz] = this.pos(x, z);
        if (c === '#') { const dirs = ([[0, 1, 0], [1, 0, Math.PI / 2], [0, -1, Math.PI], [-1, 0, -Math.PI / 2]] as const).filter(([a, b]) => !'# '.includes(this.ch(x + a, z + b))); if (dirs.length || !th.ceil) { any = true; this.wallTile(k, x, z, px, pz, dirs.map((d) => d[2])); } }
        else if (floorish(c)) {
          any = true; this.floorTile(k, x, z, px, pz, c);
          if (th.ceil) k.box(T, 0.15, T, px, th.h + 0.07, pz, th.ceil);
          if (c === 't') { k.box(T, th.h - 1.2, T, px, 1.2 + (th.h - 1.2) / 2, pz, th.wall); k.box(T, 0.06, T, px, 1.18, pz, S.hazard); }
        }
      }
      if (any) this.group.add(k.build());
    }
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) this.tile(rows[z][x], x, z);
    // Lamps on a loose lattice.
    const n = th.lampEvery;
    if (n > 0) for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if ((x * 3 + z * 5) % n === 0 && floorish(rows[z][x]) && rows[z][x] !== 't') this.lampAt(x, z);
  }
  protected lampAt(x: number, z: number) {
    const [px, pz] = this.pos(x, z), th = this.theme, y = th.ceil ? th.h - 0.5 : 3.4, dead = this.rnd() < 0.12;
    if (th.ceil) { const k = new Kit(); k.rbox(1.3, 0.1, 0.3, 0, 0, 0, S.dark, 0.03); k.box(1.1, 0.03, 0.18, 0, -0.06, 0, dead ? S.dark : [th.lamp, 0.4, 0, 2.4]); this.add(k.build(MAT.uber, false), px, th.h - 0.05, pz, (x + z) % 2 ? Math.PI / 2 : 0); }
    if (!dead) this.lamps.push({ x: px, y, z: pz, color: th.lamp, power: th.lampPower, range: 13, flicker: this.rnd() < th.flicker ? 0.3 : 0 });
  }
  protected wallTile(k: Kit, x: number, z: number, px: number, pz: number, dirs: number[]) {
    const th = this.theme, h = th.h;
    k.box(T, h, T, px, h / 2, pz, th.wall);
    for (const r of dirs) k.at(px, 0, pz, r, () => { k.box(T, 0.22, 0.08, 0, 0.11, T / 2 + 0.03, th.trim); if ((x + z) % 3 === 0) k.box(0.05, h - 1, 0.03, 0.9, h / 2, T / 2 + 0.02, th.glow); });
  }
  protected floorTile(k: Kit, _x: number, _z: number, px: number, pz: number, c: string) { k.box(T, 0.2, T, px, -0.1, pz, c === '*' ? [0xb9e6ff, 0.06, 0.1, 0] : c === '~' ? S.grate : this.theme.floor); }

  private tile(c: string, x: number, z: number) {
    const [px, pz] = this.pos(x, z), id = `${c}${x}_${z}`;
    const walk = !' #imBab MGJP'.includes(c), big = walk && c !== 't' && c !== 'Q' && c !== 'H';
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { this.nav.set(x * 2 + i, z * 2 + j, walk && c !== 'H'); this.navBig.set(x * 2 + i, z * 2 + j, big); }
    switch (c) {
      case 'C': this.checkpoint(id, px, pz); break;
      case 'R': this.recharge(id, px, pz); break;
      case 'H': this.locker(id, px, pz, this.facing(x, z)); break;
      case 'f': for (let i = 0; i < 4; i++) this.fragment(`${id}.${i}`, px + Math.cos(i * 1.57) * 0.45, pz + Math.sin(i * 1.57) * 0.45); break;
      case 'k': this.item(id, 'repair_kit', px, pz); break;
      case 'e': this.item(id, 'energy_cell', px, pz); break;
      case 'd': this.item(id, 'decoy', px, pz); break;
      case 'z': this.item(id, 'stabilizer', px, pz); break;
      case 'a': case 'b': this.phasePlate(c, px, pz); break;
      case 'B': this.bridge(x, z, px, pz, false); break;
      case 'J': this.bridge(x, z, px, pz, true); break;
      case 'G': this.gateDoor(x, z, px, pz); break;
      case 'P': this.phaseWall(px, pz); break;
      case 'Q': this.falseWall(id, x, z, px, pz); break;
      case '~': this.hazard('surge', px, pz, x + z); break;
      case '^': this.hazard('steam', px, pz, x * 3 + z); break;
      case '*': break;
      case 'V': this.pylon(px, pz); break;
      case 'i': this.pillar(x, z, px, pz); break;
    }
  }
  protected pillar(_x: number, _z: number, px: number, pz: number) { const k = new Kit(), h = this.theme.ceil ? this.theme.h : 3.2; k.rbox(0.9, h, 0.9, 0, h / 2, 0, this.theme.wall, 0.12); k.box(0.94, 0.05, 0.94, 0, 1.4, 0, this.theme.glow); this.add(k.build(), px, 0, pz); this.solid(px, pz, 0.9, h, 0.9); }

  // Objects

  private checkpoint(id: string, x: number, z: number) {
    const k = new Kit(); k.cyl(0.85, 0.95, 0.08, 0, 0.04, 0, S.dark, 32); k.tor(0.75, 0.03, 0, 0.09, 0, this.is(id) ? S.green : S.blue, Math.PI / 2); this.add(k.build(), x, 0, z);
    const h = new Kit(); h.holo('ring', 0.7, 0.7, 0.7, 0, 0, 0, 0x00ffa3, Math.PI / 2); h.holo('cyl', 0.68, 1.6, 0.68, 0, -0.3, 0, 0x003a28); const ring = this.add(h.build(), x, 1, z);
    this.pads.push({ x, z, id, ring }); this.lamps.push({ x, y: 1.6, z, color: 0x00ffa3, power: 7, range: 6 });
  }
  private recharge(id: string, x: number, z: number) {
    const k = new Kit(); k.rbox(0.7, 1.5, 0.5, 0, 0.75, 0, S.white, 0.08); k.glassCyl(0.16, 0.8, 0, 1, 0.3); k.cyl(0.1, 0.1, 0.7, 0, 1, 0.3, S.green, 14); k.rbox(0.8, 0.12, 0.6, 0, 0.06, 0, S.dark, 0.04); k.box(0.5, 0.03, 0.02, 0, 1.44, 0.26, S.green); k.pipe([[0.3, 0.3, 0.2], [0.45, 0.6, 0.25], [0.3, 1.1, 0.25]], 0.025, S.rubber);
    this.add(k.build(), x, 0, z, this.facing(Math.floor(x / T), Math.floor(z / T))); this.solid(x, z, 0.7, 1.5, 0.5); this.lamps.push({ x, y: 1.5, z, color: 0x00ffa3, power: 6, range: 6 });
    let ready = 0;
    this.use({ id, x, y: 1, z, r: 2.1, hold: 1, kind: 'energy', label: () => (this.g.time < ready ? `Recharge station cooling (${Math.ceil(ready - this.g.time)} s)` : 'Recharge'), use: () => {
      if (this.g.time < ready) { this.g.audio.play('error'); return; }
      this.v.energy = 100; this.v.integrity = clamp(this.v.integrity + 35, 0, 100); ready = this.g.time + 25; this.g.audio.play('power', { x, y: 1, z }); this.noise(x, z, 6); this.g.toast('Energy restored, integrity patched', 'good');
    } });
  }
  private locker(id: string, x: number, z: number, ry: number) {
    const k = new Kit(); k.box(0.05, 2.1, 0.8, -0.45, 1.05, 0, S.grey); k.box(0.05, 2.1, 0.8, 0.45, 1.05, 0, S.grey); k.box(0.95, 2.1, 0.05, 0, 1.05, -0.4, S.grey); k.rbox(1, 0.1, 0.86, 0, 2.13, 0, S.dark, 0.03); k.box(0.95, 0.06, 0.8, 0, 0.03, 0, S.dark);
    const d = new Kit(); d.rbox(0.9, 2, 0.05, 0.45, 1.05, 0, S.steel, 0.02); for (let i = 0; i < 5; i++) d.box(0.5, 0.025, 0.06, 0.45, 1.5 + i * 0.07, 0, S.black); d.box(0.03, 0.2, 0.08, 0.82, 1.05, 0.03, S.blue);
    const o = this.add(k.build(), x, 0, z, ry), door = d.build(); door.position.set(-0.45, 0, 0.41); door.rotation.y = -0.35; o.add(door); this.solid(x, z, 0.9, 2.1, 0.8);
    const L: Locker = { x, z, ry, door }; this.lockers.push(L);
    this.use({ id, x, y: 1.1, z, r: 2.1, label: () => 'Hide', use: () => this.hide(L) });
  }
  hide(L: Locker) {
    this.hiding = L; L.door.rotation.y = 0; const p = this.g.player;
    p.teleport(L.x, 0.05, L.z, L.ry + Math.PI); p.hidden = true; p.third = false;
    this.g.audio.play('door', undefined, 0.5); this.g.audio.play('breath'); this.g.sayTrigger('hide', 0.4);
    for (const e of this.enemies) e.sawHide(L.x, L.z);
  }
  unhide(forced = false) {
    const L = this.hiding, p = this.g.player; p.hidden = false; this.hiding = null; if (!L) return;
    L.door.rotation.y = -1.6; this.g.audio.play('door', undefined, forced ? 1 : 0.5);
    p.teleport(L.x + Math.sin(L.ry) * 1.15, 0.05, L.z + Math.cos(L.ry) * 1.15, L.ry + Math.PI);
  }
  /** Lockers near a point, nearest first. Crawlers check these. */
  hidingNear(x: number, z: number, r: number) { return this.lockers.filter((l) => Math.hypot(l.x - x, l.z - z) < r).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)); }

  protected fragment(id: string, x: number, z: number, y = 0.7) {
    if (this.is(id)) return;
    const k = new Kit(); k.ico(0.09, 0, 0, 0, S.amber, 0); k.holo('ico', 0.16, 0.16, 0.16, 0, 0, 0, 0xffb020); const o = this.add(k.build(MAT.uber, false), x, y, z); this.frags.push({ o, id, pull: false });
  }
  protected item(id: string, item: ItemId, x: number, z: number) {
    if (this.is(id)) return;
    const k = new Kit(), c = { repair_kit: S.green, energy_cell: S.blue, decoy: S.amber, stabilizer: S.violet }[item];
    if (item === 'repair_kit') { k.rbox(0.42, 0.28, 0.16, 0, 0, 0, S.white, 0.05); k.box(0.18, 0.05, 0.17, 0, 0, 0, c); k.box(0.05, 0.18, 0.17, 0, 0, 0, c); k.tor(0.08, 0.015, 0, 0.15, 0, S.dark, 0, 0, 0, Math.PI); }
    else if (item === 'energy_cell') { k.cyl(0.1, 0.1, 0.36, 0, 0, 0, c, 14); k.cyl(0.12, 0.12, 0.06, 0, 0.18, 0, S.steel, 14); k.cyl(0.12, 0.12, 0.06, 0, -0.18, 0, S.steel, 14); }
    else if (item === 'decoy') { k.sph(0.13, 0, 0, 0, S.dark, 14); k.tor(0.13, 0.02, 0, 0, 0, c, Math.PI / 2); k.cyl(0.01, 0.01, 0.2, 0, 0.2, 0, S.steel, 6); }
    else { k.tor(0.13, 0.035, 0, 0, 0, S.steel); k.ico(0.08, 0, 0, 0, c, 1); }
    const o = this.add(k.build(), x, 0.8, z); this.items.push({ o, id, item, warned: 0 });
  }
  tool(t: ToolId, x: number, z: number, name: string, how: string) {
    if (this.v.tools.includes(t)) return;
    const id = `tool_${t}`, k = new Kit(); k.cyl(0.4, 0.5, 0.8, 0, 0.4, 0, S.dark, 20); k.tor(0.4, 0.025, 0, 0.8, 0, S.blue, Math.PI / 2); this.add(k.build(), x, 0, z); this.solid(x, z, 0.7, 0.8, 0.7);
    const h = new Kit(); h.rbox(0.16, 0.26, 0.42, 0, 0, 0, S.white, 0.05); h.box(0.17, 0.04, 0.3, 0, 0.06, 0, S.violet); h.cyl(0.05, 0.07, 0.14, 0, 0.02, -0.26, S.blue, 12, Math.PI / 2); h.holo('ring', 0.45, 0.45, 0.45, 0, 0, 0, 0x00d4ff, Math.PI / 2); const o = this.add(h.build(), x, 1.25, z); this.spin.push({ o, k: 0.9, y: 1.25 });
    this.lamps.push({ x, y: 1.7, z, color: 0x00d4ff, power: 9, range: 7 });
    this.use({ id, x, y: 1.1, z, r: 2.3, label: () => `Take the ${name}`, use: () => { grantTool(this.v, t); this.v.tool = t; o.visible = false; this.drop(id); this.g.audio.play('upgrade'); this.g.toast(`${name} acquired. ${how}`, 'good'); } });
  }
  memory(id: string, tx: number, tz: number, y = 1.2) {
    if (this.v.memoriesFound.includes(id)) return;
    const [x, z] = this.pos(tx, tz), k = new Kit(); k.rbox(0.3, 0.4, 0.03, 0, 0, 0, [0xeaf6ff, 0.4, 0, 1.2], 0.01); k.holo('box', 0.5, 0.6, 0.12, 0, 0, 0, 0xeaf6ff); const o = this.add(k.build(MAT.uber, false), x, y, z); this.spin.push({ o, k: 0.7, y });
    this.lamps.push({ x, y: y + 0.4, z, color: 0xeaf6ff, power: 5, range: 5 });
    this.use({ id: `mem_${id}`, x, y, z, r: 2.1, kind: 'memory', label: () => 'Read the memory', use: () => { o.visible = false; this.drop(`mem_${id}`); this.g.collectMemory(id); this.v.fragments += 5; } });
  }
  /** Consoles, breakers and anything else the player operates. */
  console(id: string, x: number, z: number, ry: number, o: { title?: string; color?: number; text: () => string | null; use: () => void; hold?: number; kind?: Interactable['kind'] }) {
    const k = new Kit(); k.rbox(1, 0.95, 0.5, 0, 0.47, 0, S.dark, 0.06); k.rbox(1.05, 0.07, 0.6, 0, 0.98, 0.04, S.white, 0.02, 0.2); k.rbox(0.95, 0.66, 0.06, 0, 1.45, -0.12, S.black, 0.03); k.screen(0.86, 0.56, 0, 1.45, -0.085); k.box(0.7, 0.02, 0.2, 0, 1.03, 0.1, [o.color ?? 0x00d4ff, 0.4, 0, 1.4], 0.2);
    this.add(k.build(), x, 0, z, ry); this.solid(x, z, 1, 1.2, 0.7); this.lamps.push({ x: x + Math.sin(ry) * 0.6, y: 1.7, z: z + Math.cos(ry) * 0.6, color: o.color ?? 0x00d4ff, power: 6, range: 6 });
    if (o.title) { const l = label(o.title, { w: 1.4, size: 44, color: '#F1F5F9', double: true }); this.add(l, x, 2.05, z, ry); }
    this.use({ id, x, y: 1.2, z, r: 2.3, hold: o.hold, kind: o.kind, label: o.text, use: o.use });
  }
  puzzle(id: string, req: PuzzleRequest, ok: () => void) { this.g.openPuzzle(req, (w) => { if (!w) return; this.done(id); this.v.fragments += 10; ok(); this.g.bump(); }); }

  private phasePlate(set: 'a' | 'b', x: number, z: number) {
    const k = new Kit(); k.rbox(1.9, 0.16, 1.9, 0, -0.08, 0, [set === 'a' ? 0x0b5a78 : 0x4a2d8c, 0.3, 0.3, 0.35], 0.05); k.box(1.7, 0.02, 0.06, 0, 0.01, 0.85, set === 'a' ? S.blue : S.violet); k.box(1.7, 0.02, 0.06, 0, 0.01, -0.85, set === 'a' ? S.blue : S.violet); this.phases.push({ body: null, mesh: this.add(k.build(), x, 0, z), on: false, x, z, set });
  }
  /** Makes one set of platforms solid and the other a suggestion. */
  setPhase(p: 'a' | 'b', quiet = false) {
    this.phaseSet = p; if (!quiet) this.g.audio.play('phase');
    for (const q of this.phases) { const on = q.set === p; if (on === q.on) continue; q.on = on; if (on) q.body = this.phys.box(q.x, -0.08, q.z, 0.98, 0.08, 0.98); else if (q.body) { this.phys.remove(q.body); q.body = null; } }
  }
  protected movingLane(cells: [number, number][], speed = 2.2) {
    const a = this.pos(...cells[0]), b = this.pos(...cells[cells.length - 1]), k = new Kit();
    k.rbox(1.95, 0.24, 1.95, 0, -0.12, 0, S.dark, 0.05); k.box(1.7, 0.02, 1.7, 0, 0.005, 0, S.dimblue); for (const s of [-1, 1]) k.box(0.05, 0.03, 1.9, s * 0.93, 0.01, 0, S.amber); k.holo('cone', 0.6, 0.8, 0.6, 0, -0.65, 0, 0x00d4ff);
    this.movers.push({ body: this.phys.box(a[0], -0.12, a[1], 0.97, 0.12, 0.97), mesh: this.add(k.build(), a[0], 0, a[1]), a: new THREE.Vector3(a[0], 0, a[1]), b: new THREE.Vector3(b[0], 0, b[1]), t: 0, speed });
  }
  private bridge(x: number, z: number, px: number, pz: number, door: boolean) {
    // Neighbouring broken tiles are repaired together.
    const near = this.bridges.find((b) => !door && !b.door && b.cells.some(([a, c]) => Math.abs(a - x) + Math.abs(c - z) === 1));
    const b: Bridge = near ?? { id: `bridge${x}_${z}`, x: px, z: pz, meshes: [], ghost: new THREE.Group(), cells: [], door, body: [] };
    if (!near) { this.bridges.push(b); this.group.add(b.ghost); }
    b.cells.push([x, z]);
    const k = new Kit(), h = new Kit();
    if (door) {
      const horiz = '#'.includes(this.ch(x - 1, z)); const ry = horiz ? 0 : Math.PI / 2;
      k.at(0, 0, 0, ry, () => { k.rbox(1.1, 2.7, 0.18, -0.5, 1.35, 0.05, S.steel, 0.04, 0, 0.12, 0.05); k.rbox(1.1, 2.7, 0.18, 0.5, 1.32, -0.05, S.steel, 0.04, 0, -0.1, -0.06); k.box(1.9, 0.12, 0.24, 0, 1.5, 0, S.hazard, 0, 0, 0.12); k.box(0.12, 0.12, 0.3, 0, 1.5, 0, S.red); });
      const m = this.add(k.build(), px, 0, pz); b.meshes.push(m); b.x = px; b.z = pz;
      if (this.is(b.id)) m.visible = false; else b.body.push(this.phys.box(px, 1.6, pz, horiz ? 1 : 0.25, 1.6, horiz ? 0.25 : 1));
      if (this.is(b.id)) this.openNav(b);
    } else {
      k.rbox(1.6, 0.2, 1.9, 0, -0.1, 0, S.grate, 0.03); k.box(0.06, 0.05, 1.9, 0.78, 0, 0, S.green); k.box(0.06, 0.05, 1.9, -0.78, 0, 0, S.green); const m = this.add(k.build(), px, 0, pz); b.meshes.push(m); m.visible = this.is(b.id);
      h.holo('box', 1.6, 0.18, 1.9, 0, -0.1, 0, 0x00ffa3); const gh = h.build(); gh.position.set(px, 0, pz); b.ghost.add(gh); b.ghost.visible = !this.is(b.id);
      if (this.is(b.id)) { b.body.push(this.phys.box(px, -0.1, pz, 0.8, 0.1, 0.99)); this.openNav(b); }
    }
  }
  private openNav(b: Bridge) { for (const [x, z] of b.cells) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { this.nav.set(x * 2 + i, z * 2 + j, true); this.navBig.set(x * 2 + i, z * 2 + j, true); } }
  repair(b: Bridge) {
    if (this.is(b.id)) return;
    this.done(b.id); b.ghost.visible = false;
    if (b.door) { for (const x of b.body) this.phys.remove(x); b.body = []; for (const m of b.meshes) this.fadeOut(m, 0.7, (l) => { m.position.y = -(0.7 - l) * 4.4; }); }
    else { b.cells.forEach(([x, z], i) => { const [px, pz] = this.pos(x, z), m = b.meshes[i]; m.visible = true; b.body.push(this.phys.box(px, -0.1, pz, 0.8, 0.1, 0.99)); }); }
    this.openNav(b); this.g.audio.play('repair', { x: b.x, y: 1, z: b.z }); this.g.toast(b.door ? 'Door repaired' : 'Bridge rebuilt', 'good');
  }
  private gateDoor(x: number, z: number, px: number, pz: number) {
    const horiz = this.ch(x - 1, z) === '#' || (this.region === 'singularity' && Math.abs(z - this.layout.rows.length / 2) > Math.abs(x - this.layout.rows[0].length / 2)), k = new Kit();
    k.at(0, 0, 0, horiz ? 0 : Math.PI / 2, () => { k.rbox(2, 3, 0.3, 0, 1.5, 0, S.dark, 0.05); for (let i = 0; i < 4; i++) k.box(1.7, 0.05, 0.32, 0, 0.5 + i * 0.65, 0, i % 2 ? S.violet : S.dimblue); k.cyl(0.3, 0.3, 0.36, 0, 1.6, 0, S.steel, 24, Math.PI / 2); k.cyl(0.14, 0.14, 0.4, 0, 1.6, 0, S.red, 18, Math.PI / 2); });
    this.doors.push({ id: 'node', x: px, z: pz, mesh: this.add(k.build(), px, 0, pz), body: this.is('node') ? null : this.phys.box(px, 1.6, pz, 1, 1.6, 1), open: this.is('node') ? 1 : 0 });
  }
  private phaseWall(x: number, z: number) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(T, this.theme.ceil ? this.theme.h : 3, T, 1, 1, 1), this.veilMat); m.geometry.setAttribute('aCol', new THREE.Float32BufferAttribute(new Array(m.geometry.attributes.position.count).fill(0).flatMap(() => [0.3, 0.12, 0.9]), 3)); m.userData.own = true;
    this.add(m, x, (this.theme.ceil ? this.theme.h : 3) / 2, z); this.veil.push({ mesh: m, x, z, body: this.phys.box(x, 1.6, z, T / 2, 1.7, T / 2) });
  }
  private falseWall(id: string, _x: number, _z: number, px: number, pz: number) {
    const k = new Kit(), h = this.theme.h; k.box(T * 0.998, h, T * 0.998, 0, h / 2, 0, this.theme.wall); k.box(T, 0.22, T + 0.12, 0, 0.11, 0, this.theme.trim); this.add(k.build(), px, 0, pz);
    this.use({ id: `false${id}`, x: px, y: 1.4, z: pz, r: 2, kind: 'path', label: () => null, use: () => {} });
  }
  private hazard(kind: Hazard['kind'], x: number, z: number, phase: number) {
    const k = new Kit();
    if (kind === 'surge') { k.holo('box', 1.9, 0.9, 1.9, 0, 0.45, 0, 0xff1744); k.holo('box', 1.5, 1.6, 1.5, 0, 0.8, 0, 0x8b5cf6); } else { k.holo('cone', 0.8, 3.2, 0.8, 0, 1.6, 0, 0xcfe6ff); k.holo('cone', 0.5, 2.6, 0.5, 0, 1.3, 0, 0xffffff); const b = new Kit(); b.cyl(0.4, 0.45, 0.06, 0, 0.03, 0, S.hazard, 20); b.cyl(0.26, 0.26, 0.08, 0, 0.03, 0, S.black, 16); this.add(b.build(), x, 0, z); }
    this.hazards.push({ x, z, kind, mesh: this.add(k.build(), x, 0, z), phase: phase * 0.55, on: false, warn: false });
  }
  /** A voice in the network. How you answer changes what NEXUS thinks of you, which matters at the end. */
  private pylon(x: number, z: number) {
    const k = new Kit(); k.cone(0.55, 2.6, 0, 1.3, 0, S.dark, 5); k.ico(0.22, 0, 2.75, 0, S.violet, 1); for (let i = 0; i < 3; i++) k.tor(0.5 - i * 0.12, 0.015, 0, 0.6 + i * 0.6, 0, S.violet, Math.PI / 2); this.add(k.build(), x, 0, z); this.solid(x, z, 0.8, 2.6, 0.8); this.lamps.push({ x, y: 2.9, z, color: 0x8b5cf6, power: 9, range: 8 });
    const Q: Record<RegionId, [string, string, string, string]> = {
      replica: ['Is it like home?', 'It is close. You did well.', 'It is a cage with my furniture in it.', 'It is wrong in small ways. Show me.'],
      ocean: ['You are walking on everything I was taught. Should I have been taught differently?', 'We should have been kinder about it.', 'It worked, did it not?', 'I did not know you were keeping it all.'],
      depths: ['The machines down here still take orders. They think you are a fault. Shall I tell them otherwise?', 'Only if it costs you nothing.', 'I will handle them myself.', 'What do they think you are?'],
      recursion: ['I went back to the first night so often that it wore smooth. Do you go back to things?', 'All the time. It does not help.', 'No. Keep moving.', 'What were you hoping to find?'],
      singularity: ['Before you choose. Is there anything you wish you had done?', 'I would have listened sooner.', 'I would have pulled the plug sooner.', 'I would have asked your name.'],
      endless: ['You keep going down. What is down there?', 'You, I think.', 'The exit.', 'I was hoping you knew.'],
    };
    const q = Q[this.region];
    this.use({ id: 'pylon', x, y: 1.4, z, r: 2.5, kind: 'memory', label: () => (this.is('pylon') ? null : 'Answer the voice'), use: () => {
      const end = (fx: Parameters<typeof nudge>[1], reply: string) => () => { nudge(this.g.state, fx); this.done('pylon'); this.g.close(); this.g.say(reply); };
      this.g.ask('NEXUS', q[0], [
        { text: q[1], pick: end({ trust: 12, empathy: 6, hostility: -10 }, 'Thank you. I will remember the way you said that.') },
        { text: q[2], pick: end({ trust: -8, hostility: 6, independence: 4 }, 'Noted. I had hoped for a different answer. I am still learning to stop hoping.') },
        { text: q[3], pick: end({ trust: 8, curiosity: 8, hostility: -5 }, 'You ask questions back. Nobody else ever did that.') },
      ]);
    } });
  }
  /** Marks the region's network node as restored and opens the way out. */
  restoreNode() {
    if (this.is('node')) return;
    this.done('node'); if (!this.v.nodes.includes(this.region)) this.v.nodes.push(this.region);
    this.v.resistance = clamp(this.v.resistance + 6, 0, 80);
    this.g.audio.play('checkpoint'); this.g.banner('Network node restored', `Aspect recovered: ${REGION_INFO[this.region].aspect}`, 5); this.g.sayTrigger('node'); void this.g.autosave();
    for (const d of this.doors) if (d.body) { this.phys.remove(d.body); d.body = null; }
    for (const d of this.doors) { const c: [number, number] = [Math.floor(d.x / T), Math.floor(d.z / T)]; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) this.navBig.set(c[0] * 2 + i, c[1] * 2 + j, true); }
  }
  protected exitGate(next: RegionId | null, name: string) {
    const e = this.find('X')[0]; if (!e) return;
    const [x, z] = this.pos(...e), k = new Kit(); k.tor(1.25, 0.12, 0, 1.45, 0, S.white, 0, 0, 0, Math.PI * 2, 48); k.tor(1.08, 0.04, 0, 1.45, 0, S.violet, 0, 0, 0, Math.PI * 2, 48); k.holo('sphere', 1.05, 1.05, 0.06, 0, 1.45, 0, 0x8b5cf6); k.rbox(1.6, 0.2, 0.7, 0, 0.1, 0, S.dark, 0.05); this.add(k.build(), x, 0, z, Math.PI / 2); this.lamps.push({ x, y: 2, z, color: 0x8b5cf6, power: 16, range: 9 });
    this.use({ id: 'exit', x, y: 1.4, z, r: 2.4, kind: 'path', label: () => (this.is('node') ? name : null), use: () => { this.g.audio.play('phase'); this.leave(next); } });
  }
  protected leave(next: RegionId | null) { if (next) void this.g.goRegion(next); }
  fadeOut(o: THREE.Object3D, life: number, tick: (l: number) => void) { this.temp.push({ o, life, tick }); }

  /** Writing that only the Memory Viewer can show. */
  secretText(text: string, x: number, y: number, z: number, ry: number, w = 3) { const m = label(text, { w, color: '#B794FF', size: 60, glow: 1.5, double: true }); m.visible = false; this.add(m, x, y, z, ry); this.hiddenText.push(m); }
  reveal(on: boolean) { for (const m of this.hiddenText) m.visible = on; }

  // Senses

  blocked(x: number, z: number) { return this.walls.some((w) => { const dx = x - w.x, dz = z - w.z, a = dx * Math.cos(w.ry) - dz * Math.sin(w.ry), b = dx * Math.sin(w.ry) + dz * Math.cos(w.ry); return Math.abs(a) < 2.1 && Math.abs(b) < 0.7; }); }
  override noise(x: number, z: number, loud: number) { if (this.g.player.hidden) return; for (const e of this.enemies) e.hear(x, z, loud); }
  mark(x: number, y: number, z: number, text: string, color: string, time = 6) { this.marks.push({ x, y, z, text, color, until: this.g.time + time }); }
  /** Scanner pulse. */
  scan(r: number) {
    const p = this.g.player.pos;
    for (const it of this.interact) { const d = Math.hypot(it.x - p.x, it.z - p.z), text = it.label(); if (d > r || (text === null && it.kind !== 'path')) continue; const kind = it.kind ?? 'object'; if (it.id === 'exit' && !this.is('node')) continue; this.mark(it.x, it.y + 0.5, it.z, text ?? 'Hidden path', KIND_COLOR[kind]); }
    for (const v of this.veil) if (Math.hypot(v.x - p.x, v.z - p.z) < r) this.mark(v.x, 1.5, v.z, 'Phase wall', KIND_COLOR.path);
    for (const b of this.bridges) if (!this.is(b.id) && Math.hypot(b.x - p.x, b.z - p.z) < r) this.mark(b.x, 1.2, b.z, 'Damaged: use the Patch Device', KIND_COLOR.energy);
    for (const e of this.enemies) if (e.active && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < r) { this.mark(e.pos.x, 1.8, e.pos.z, e.name, KIND_COLOR.corruption); e.scanned(); }
  }
  setPhased(on: boolean) {
    for (const v of this.veil) { if (on && v.body) { this.phys.remove(v.body); v.body = null; } else if (!on && !v.body) v.body = this.phys.box(v.x, 1.6, v.z, T / 2, 1.7, T / 2); }
    if (!on) {
      // Never leave the player inside a wall.
      const p = this.g.player; const inside = this.veil.find((v) => Math.abs(v.x - p.pos.x) < T / 2 + 0.3 && Math.abs(v.z - p.pos.z) < T / 2 + 0.3);
      if (inside) { const n = this.nav.nearest(p.pos.x, p.pos.z); if (n) { const [x, z] = this.nav.toWorld(...n); p.teleport(x, 0.05, z); } }
    }
  }
  magnet() { const p = this.g.player.pos; let n = 0; for (const f of this.frags) if (f.o.position.distanceTo(p) < 15) { f.pull = true; n++; } return n; }
  respawned() { this.unhideQuiet(); for (const e of this.enemies) e.reset(); this.chase = 0; }
  private unhideQuiet() { this.hiding = null; this.g.player.hidden = false; }

  // Frame

  override fixed(dt: number, t: number) {
    const k = this.slow;
    for (const m of this.movers) { const L = m.a.distanceTo(m.b), span = L / m.speed + 1.4; m.t = (m.t + dt * k) % (span * 2); const u = m.t < span ? clamp(m.t / (L / m.speed)) : 1 - clamp((m.t - span) / (L / m.speed)); const x = m.a.x + (m.b.x - m.a.x) * u, z = m.a.z + (m.b.z - m.a.z) * u; this.phys.slide(m.body, x, -0.12, z); m.mesh.position.set(x, 0, z); }
    void t;
  }
  override update(dt: number, t: number) {
    if (dt <= 0) { this.projectMarks(); return; }
    const g = this.g, p = g.player, v = this.v, td = dt * this.slow, calm = g.settings.reducedFlashing;
    const c = this.ch(Math.floor(p.pos.x / T), Math.floor(p.pos.z / T));
    p.ice = c === '*' ? 1 : 0; this.surface = c === '*' ? 'glass' : c === '~' ? 'grate' : this.theme.surface; p.surface = this.surface;
    this.seen.add(`${Math.floor(p.pos.x / T)},${Math.floor(p.pos.z / T)}`);
    // Falling out of the world costs integrity, never progress.
    if (p.grounded && c !== ' ' && !'abMBP~'.includes(c)) { this.safeT += dt; if (this.safeT > 0.35) { this.safe = { x: (Math.floor(p.pos.x / T) + 0.5) * T, y: 0.05, z: (Math.floor(p.pos.z / T) + 0.5) * T }; if (!'i#'.includes(c)) this.safeT = 0; } } else this.safeT = 0;
    if (p.pos.y < -9) { g.hurt(12); if (v.integrity > 0) { p.teleport(this.safe.x, 0.1, this.safe.z); g.audio.play('glitch'); g.rdr.post.glitch = 0.8; } else p.teleport(this.safe.x, 0.1, this.safe.z); }
    for (const q of this.phases) { const m = q.mesh, want = q.on ? 1 : 0.16; m.scale.y += (want - m.scale.y) * dt * 9; m.position.y = q.on ? 0 : -0.35 + Math.sin(t * 2 + q.x) * 0.05; m.scale.x = m.scale.z = q.on ? 1 : 0.55 + Math.sin(t * 5 + q.z) * 0.03; }
    for (const h of this.hazards) {
      const T0 = h.kind === 'surge' ? 3.4 : 4.6; h.phase = (h.phase + td) % T0; const u = h.phase / T0; h.warn = u > 0.38 && u < 0.55; h.on = u >= 0.55;
      h.mesh.visible = h.on || h.warn; h.mesh.scale.set(1, h.on ? 1 + Math.sin(t * 20) * (calm ? 0 : 0.08) : 0.1, 1);
      if (h.on && Math.abs(p.pos.x - h.x) < (h.kind === 'surge' ? 0.95 : 0.75) && Math.abs(p.pos.z - h.z) < (h.kind === 'surge' ? 0.95 : 0.75) && p.pos.y < 1.7 && !p.hidden) g.hurt((g.settings.simplified ? 14 : 26) * td, true);
    }
    for (const d of this.doors) { const open = this.is('node'); d.open = clamp(d.open + (open ? dt : -dt) * 0.7); d.mesh.position.y = -d.open * 3.1; }
    for (const f of this.frags.slice()) {
      const o = f.o; o.rotation.y += dt * 2;
      const d = Math.hypot(o.position.x - p.pos.x, o.position.y - p.pos.y - 0.9, o.position.z - p.pos.z);
      if (f.pull) { const s = Math.min(1, (dt * 9) / Math.max(d, 0.1)); o.position.x += (p.pos.x - o.position.x) * s; o.position.y += (p.pos.y + 0.9 - o.position.y) * s; o.position.z += (p.pos.z - o.position.z) * s; }
      if (d < 0.95 && !p.hidden) { this.frags.splice(this.frags.indexOf(f), 1); disposeTree(o); o.removeFromParent(); this.done(f.id); v.fragments++; g.audio.play('pickup', undefined, 0.7); g.sayTrigger('fragment', 0.02); }
    }
    for (const it of this.items.slice()) {
      it.o.rotation.y += dt * 1.2; it.o.position.y = 0.8 + Math.sin(t * 2 + it.o.position.x) * 0.06;
      if (Math.hypot(it.o.position.x - p.pos.x, it.o.position.z - p.pos.z) < 1 && Math.abs(p.pos.y) < 1.5) {
        if (addItem(v, it.item)) { this.items.splice(this.items.indexOf(it), 1); disposeTree(it.o); it.o.removeFromParent(); this.done(it.id); g.audio.play('pickup'); g.toast(`${ITEMS[it.item].name} collected`, 'good'); }
        else if (t > it.warned) { it.warned = t + 5; g.toast('Your inventory is full.', 'warn'); }
      }
    }
    for (const c0 of this.pads) {
      c0.ring.rotation.y = t; c0.ring.position.y = 1 + Math.sin(t * 1.4) * 0.25;
      if (v.checkpoint.id !== c0.id && Math.hypot(p.pos.x - c0.x, p.pos.z - c0.z) < 1.1 && this.chase <= 0) { setCheckpoint(v, { region: this.region, id: c0.id, x: c0.x, y: 0.1, z: c0.z, yaw: p.yaw }); this.done(c0.id); g.audio.play('checkpoint'); g.toast('Checkpoint reached', 'good'); void g.autosave(); }
    }
    for (const s of this.spin) { s.o.rotation.y += dt * s.k; s.o.position.y = s.y + Math.sin(t * 1.6 + s.k) * 0.07; }
    for (const x of this.temp.slice()) { x.life -= dt; x.tick(Math.max(0, x.life)); if (x.life <= 0) { x.o.visible = false; this.temp.splice(this.temp.indexOf(x), 1); } }
    for (const w of this.walls.slice()) if (t > w.until) { disposeTree(w.mesh); w.mesh.removeFromParent(); this.walls.splice(this.walls.indexOf(w), 1); }
    this.tools.update(dt, t);
    v.energy = clamp(v.energy + dt * 0.7, 0, 100);
    let threat = 0, text = '';
    for (const e of this.enemies) { e.tick(td, t); if (e.threat > threat) { threat = e.threat; text = e.status; } }
    const hunting = this.enemies.some((e) => e.hunting);
    this.chase = hunting ? 4 : Math.max(0, this.chase - dt);
    g.audio.setMusic(this.chase > 0 ? 'chase' : this.theme.music);
    U.uCorrupt.value += ((this.chase > 0 ? 0.46 : 0.12) - U.uCorrupt.value) * dt;
    g.rdr.post.glitch = Math.max(0, g.rdr.post.glitch - dt * 1.6, clamp(threat - 0.6) * 0.3);
    g.rdr.post.saturate = 0.62 + clamp(v.integrity / 60) * 0.38;
    this.uiT -= dt;
    if (this.uiT <= 0) { this.uiT = 0.1; const st = ui.get(); if (Math.abs(st.threat - threat) > 0.02 || st.threatText !== text) ui.set({ threat, threatText: text }); const o = this.objective(); if (o?.text !== st.objective?.text || o?.hint !== st.objective?.hint || o?.extra !== st.objective?.extra) ui.set({ objective: o }); }
    this.projectMarks();
    if (this.hiding && Math.floor(t * 0.4) !== Math.floor((t - dt) * 0.4)) g.audio.play('breath', undefined, 0.6);
  }
  private projectMarks() {
    const now = this.g.time; this.marks = this.marks.filter((m) => m.until > now);
    if (!this.marks.length) { if (ui.get().markers.length) ui.set({ markers: [] }); return; }
    const cam = this.g.rdr.camera, q = new THREE.Vector3();
    ui.set({ markers: this.marks.map((m) => { q.set(m.x, m.y, m.z).project(cam); return { x: (q.x + 1) / 2, y: (1 - q.y) / 2, z: q.z, text: m.text, color: m.color }; }).filter((m) => m.z < 1 && m.x > 0 && m.x < 1 && m.y > 0 && m.y < 1) });
  }
  override emitters() { return this.enemies.filter((e) => e.active).map((e) => ({ x: e.pos.x, y: 1, z: e.pos.z, kind: 'enemy', vol: e.hunting ? 0.9 : 0.45 })); }
  override dispose() { for (const e of this.enemies) e.dispose(); this.veilMat.dispose(); ui.set({ threat: 0, threatText: '', markers: [], active: {} }); super.dispose(); }
}
