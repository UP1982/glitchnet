import * as THREE from 'three';
import { MACHINES, TIERS } from '../config/machines';
import { CELL } from '../config/economy';
import type { Game } from '../core/Game';
import type { Collider } from '../core/Physics';
import { clamp, makeRng, type GameEvent } from '../core/types';
import { Kit, disposeTree } from '../rendering/GeometryKit';
import type { LightSpot } from '../rendering/Lighting';
import { MAT, S, U, setScreenMessage, type Surf } from '../rendering/Materials';
import { NavGrid } from '../survival/Navigation';
import { footprint, hubFor, machineCenter } from '../tycoon/BuildingSystem';
import { MachineView } from './MachineModels';
import { particleCloud } from './CoreScene';
import { Robot } from './Robot';
import { World, label, type Interactable } from './World';

export const HALL_H = 6;
const ROBOTS = ['maintenance_robot', 'research_assistant', 'delivery_robot'];
interface Chunk { o: THREE.Group; dir: THREE.Vector3; at: number; spin: THREE.Vector3 }
interface Door { l: THREE.Group; r: THREE.Group; x: number; z: number; open: number; locked: number; force: number; body: Collider | null }

/** The laboratory: architecture, machines, cables, robots and everything corruption does to them. */
export class FacilityWorld extends World {
  views = new Map<number, { v: MachineView; body: Collider | null; robot: Robot | null }>();
  nav!: NavGrid;
  w = 0;
  d = 0;
  chunks: Chunk[] = [];
  ceiling = new THREE.Group();
  outside = new THREE.Group();
  lamps: LightSpot[] = [];
  coreLight: LightSpot = { x: 12, y: 3.4, z: 10, color: 0x00d4ff, power: 14, range: 16 };
  private room = new THREE.Group();
  private cables: THREE.Mesh | null = null;
  private roomBodies: Collider[] = [];
  private roomSpots: LightSpot[] = [];
  private doors: Door[] = [];
  private anomalies = new Map<number, THREE.Group>();
  private sun = new THREE.DirectionalLight(0xbcd8ff, 1.0);
  private hemi = new THREE.HemisphereLight(0xcfe6ff, 0x1a2436, 0.55);
  private clock!: { c: HTMLCanvasElement; tex: THREE.CanvasTexture; next: number };
  private fx: { flicker: number; emergency: number; interference: number; clock: number; msg: number } = { flicker: 0, emergency: 0, interference: 0, clock: 0, msg: 0 };
  private temp: { o: THREE.Object3D; life: number; tick?: (dt: number, life: number) => void }[] = [];
  private traffic: THREE.InstancedMesh | null = null;
  private fixedInteract: Interactable[] = [];
  private emitT = 0;
  private emitCache: ReturnType<World['emitters']> = [];
  /** 0 while the building is sane. The takeover raises it to 1 and the walls come apart. */
  breakup = 0;
  takeover = false;
  private digital: boolean;
  /** Things fixed to the south wall. */
  private hangers: THREE.Object3D[] = [];

  constructor(g: Game) {
    super(g);
    this.digital = !!g.state.flags.digital;
    this.sun.position.set(-14, 26, -30); this.sun.castShadow = true;
    this.group.add(this.room, this.outside, this.sun, this.sun.target, this.hemi);
    this.buildOutside();
    this.buildRoom();
    this.sync();
    const p = g.state.player;
    this.spawn = { x: p.x, y: 0.1, z: clamp(p.z, 1, this.d + 7), yaw: p.yaw };
  }

  // Architecture

  private buildRoom() {
    const tier = this.g.state.facility.tier;
    const T = TIERS[tier];
    disposeTree(this.room); this.room.clear(); this.chunks = []; this.doors = [];
    for (const b of this.roomBodies) this.phys.remove(b);
    this.roomBodies = [];
    const W = (this.w = T.w * CELL), D = (this.d = T.d * CELL), H = HALL_H;
    this.lamps = []; this.roomSpots = [];
    const loop = !!this.g.state.flags.loop;
    const solid = (x: number, y: number, z: number, hx: number, hy: number, hz: number) => this.roomBodies.push(this.phys.box(x, y, z, hx, hy, hz));
    const chunk = (x: number, y: number, z: number, dir: [number, number, number], f: (k: Kit) => void, at = Math.random() * 0.5) => {
      const k = new Kit(); f(k);
      const o = k.build(); o.position.set(x, y, z); this.room.add(o);
      this.chunks.push({ o, dir: new THREE.Vector3(...dir), at, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5) });
      return o;
    };
    const floor: Surf = this.digital ? S.digital : S.floor;

    // Floor, in slabs so it can break apart later.
    const nx = Math.ceil(W / 8), nz = Math.ceil(D / 8);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const w = Math.min(8, W - i * 8), d = Math.min(8, D - j * 8); chunk(i * 8 + w / 2, -0.15, j * 8 + d / 2, [0, -1, 0], (k) => { k.box(w, 0.3, d, 0, 0, 0, floor); }, 0.75 + Math.random() * 0.2); }
    solid(W / 2, -0.5, D / 2 + 5, W / 2 + 4, 0.5, D / 2 + 12);
    // Edge gutters with light.
    chunk(W / 2, 0, D / 2, [0, -1, 0], (k) => { for (const [x, z, w, d] of [[0, -D / 2 + 0.35, W - 1, 0.08], [0, D / 2 - 0.35, W - 1, 0.08], [-W / 2 + 0.35, 0, 0.08, D - 1], [W / 2 - 0.35, 0, 0.08, D - 1]] as const) k.box(w, 0.02, d, x, 0.005, z, S.dimblue); }, 0.6);

    // North: observation windows onto the city.
    for (let x = 0; x < W; x += 4) chunk(x + 2, 0, 0, [0, 0.2, -1], (k) => {
      k.rbox(4, 0.85, 0.4, 0, 0.425, 0, S.wall, 0.03); k.box(4, 0.05, 0.5, 0, 0.88, 0, S.dark); k.rbox(4, 1.3, 0.4, 0, H - 0.65, 0, S.wall, 0.03); k.glass(3.7, 3.85, 0.05, 0, 2.8, 0);
      k.rbox(0.3, 3.9, 0.5, -2, 2.8, 0, S.white, 0.05); k.box(0.04, 3.7, 0.02, -2, 2.8, 0.26, S.blue); k.box(3.7, 0.04, 0.06, 0, 2.8, 0, S.dark); k.box(3.4, 0.03, 0.03, 0, 4.66, 0.2, S.dimblue); k.rbox(3, 0.2, 0.3, 0, 0.2, 0.3, S.grey, 0.04);
    });
    solid(W / 2, H / 2, 0, W / 2, H / 2, 0.25);

    // West: panels, terminals and pipework.
    for (let z = 0; z < D; z += 4) chunk(0, 0, z + 2, [-1, 0.2, 0], (k) => {
      k.box(0.4, H, 4, -0.05, H / 2, 0, S.wall); k.rbox(0.16, H, 0.3, 0.2, H / 2, -2, S.white, 0.05); k.box(0.12, 0.35, 4, 0.2, 0.18, 0, S.dark); k.box(0.03, 0.04, 3.6, 0.17, 3.4, 0, S.blue); k.pipe([[0.35, 4.6, -2], [0.35, 4.6, 2]], 0.09, S.copper); k.pipe([[0.35, 4.9, -2], [0.35, 4.9, 2]], 0.06, S.steel); k.pipe([[0.35, 5.15, -2], [0.35, 5.15, 2]], 0.05, S.dark);
    });
    solid(0, H / 2, D / 2, 0.25, H / 2, D / 2);

    // East: glass onto the unfinished bay, or a finished wall at the last tier.
    const last = tier === TIERS.length - 1;
    for (let z = 0; z < D; z += 4) chunk(W, 0, z + 2, [1, 0.2, 0], (k) => {
      if (last) { k.box(0.4, H, 4, 0.05, H / 2, 0, S.wall); k.box(0.03, 0.04, 3.6, -0.17, 3.4, 0, S.violet); }
      else { k.rbox(0.3, 0.6, 4, 0, 0.3, 0, S.dark, 0.03); k.glass(0.05, 3.4, 3.8, 0, 2.3, 0); k.rbox(0.3, 2, 4, 0, H - 1, 0, S.wall, 0.03); k.box(0.32, 0.12, 4, 0, 4.0, 0, S.hazard); }
      k.rbox(0.4, H, 0.3, 0, H / 2, -2, S.white, 0.05);
    });
    solid(W, H / 2, D / 2, 0.25, H / 2, D / 2);
    if (!last) chunk(W + 5, 0, D / 2, [1, -0.3, 0], (k) => {
      k.box(10, 0.3, D, 0, -0.15, 0, S.grate); k.box(0.3, H, D, 5, H / 2, 0, S.grey);
      for (let z = -D / 2 + 2; z < D / 2; z += 3.5) { for (const x of [-2, 2]) k.cyl(0.05, 0.05, 5, x, 2.5, z, S.steel, 8); k.box(4.2, 0.07, 0.9, 0, 2.4, z, S.wood); k.box(4.2, 0.05, 0.05, 0, 4.4, z, S.steel); }
      k.rbox(1.6, 1.1, 1.2, 2.4, 0.55, -3, S.wood, 0.03); k.rbox(1.1, 0.9, 1.1, 1, 0.45, 2, S.wood, 0.03); k.rbox(0.9, 0.7, 0.9, 1.2, 1.25, 2.1, S.wood, 0.03, 0, 0.4); k.at(-3.2, 0, 1, 0.5, () => { k.box(2.4, 0.9, 0.05, 0, 0.6, 0, S.hazard); k.box(0.08, 1.05, 0.3, -1, 0.5, 0, S.dark); k.box(0.08, 1.05, 0.3, 1, 0.5, 0, S.dark); });
    });

    // South: wall with a door to the lounge.
    const dx = 10;
    for (let x = 0; x < W; x += 4) chunk(x + 2, 0, D, [0, 0.2, 1], (k) => {
      if (x === 8) { k.box(4, H - 3, 0.4, 0, 3 + (H - 3) / 2, 0, S.wall); k.rbox(0.3, 3.1, 0.6, -1.95, 1.5, 0, S.dark, 0.04); k.rbox(0.3, 3.1, 0.6, 1.95, 1.5, 0, S.dark, 0.04); k.rbox(4.1, 0.3, 0.6, 0, 3.1, 0, S.dark, 0.04); k.box(3, 0.05, 0.02, 0, 3.1, -0.31, S.blue); }
      else { k.box(4, H, 0.4, 0, H / 2, 0, S.wall); k.box(3.6, 0.04, 0.03, 0, 3.4, -0.2, S.blue); k.box(4, 0.35, 0.1, 0, 0.18, -0.24, S.dark); }
      k.rbox(0.3, H, 0.16, -2, H / 2, -0.22, S.white, 0.05);
    });
    solid(dx / 2 - 1, H / 2, D, dx / 2 - 1, H / 2, 0.25); solid((W + 12) / 2, H / 2, D, (W - 12) / 2, H / 2, 0.25); solid(dx, 4.6, D, 2, 1.5, 0.25);
    this.addDoor(dx, D);

    // Lounge.
    chunk(10, 0, D + 4, [0, -0.2, 1], (k) => {
      k.box(16, 0.3, 8, 0, -0.15, 0, S.fabric); k.box(16, 0.2, 8, 0, 3.7, 0, S.ceil); k.box(0.3, 3.8, 8, -8, 1.9, 0, S.panel); k.box(0.3, 3.8, 8, 8, 1.9, 0, S.panel);
      for (let x = -8; x < 8; x += 4) { k.box(4, 0.8, 0.3, x + 2, 0.4, 4, S.panel); k.box(4, 0.6, 0.3, x + 2, 3.4, 4, S.panel); k.glass(3.8, 2.3, 0.04, x + 2, 1.95, 4); k.rbox(0.2, 3.7, 0.4, x, 1.85, 4, S.white, 0.04); }
      k.at(-5, 0, 1.8, 0, () => { k.rbox(2.6, 0.42, 0.95, 0, 0.25, 0, S.fabric, 0.12); k.rbox(2.6, 0.6, 0.25, 0, 0.65, 0.4, S.fabric, 0.1); k.rbox(0.25, 0.6, 0.95, -1.3, 0.4, 0, S.fabric, 0.1); k.rbox(0.25, 0.6, 0.95, 1.3, 0.4, 0, S.fabric, 0.1); k.rbox(0.5, 0.35, 0.16, -0.8, 0.6, 0.2, [0x6a4a9a, 0.9, 0, 0], 0.06, -0.3); });
      k.at(-5, 0, 0, 0, () => { k.rbox(1.4, 0.06, 0.7, 0, 0.42, 0, S.wood, 0.02); k.cyl(0.06, 0.2, 0.4, 0, 0.2, 0, S.steel, 12); k.cyl(0.045, 0.035, 0.1, loop ? 0.35 : -0.3, 0.5, 0.1, S.white, 12); k.box(0.3, 0.02, 0.22, 0.2, 0.46, -0.1, [0x35507a, 0.8, 0, 0]); });
      const px = loop ? 6.9 : -7;
      k.cyl(0.28, 0.2, 0.5, px, 0.25, 3.1, S.white, 16); for (let i = 0; i < 11; i++) k.at(px, 0.5, 3.1, i * 2.4, () => k.rbox(0.1, 0.75, 0.02, 0, 0.38, 0.1, S.leaf, 0.04, 0.35 + (i % 4) * 0.13));
      k.rbox(3.4, 0.95, 0.7, 4.4, 0.47, -3.4, S.white, 0.04); k.box(3.45, 0.05, 0.75, 4.4, 0.97, -3.4, S.dark); k.rbox(0.45, 0.5, 0.4, 3.4, 1.24, -3.45, S.dark, 0.05); k.box(0.2, 0.03, 0.01, 3.4, 1.35, -3.24, S.amber); k.rbox(3.4, 0.7, 0.4, 4.4, 2.3, -3.6, S.white, 0.03); k.box(3.2, 0.02, 0.05, 4.4, 1.94, -3.45, S.warm);
      k.at(7.4, 0, 0.6, -Math.PI / 2, () => { for (let i = -1; i <= 1; i++) { k.rbox(0.9, 2.2, 0.55, i * 0.95, 1.1, 0, S.grey, 0.03); k.box(0.02, 1.9, 0.02, i * 0.95 + 0.38, 1.1, 0.285, S.steel); k.box(0.3, 0.02, 0.01, i * 0.95, 1.85, 0.28, i === 0 ? S.green : S.dimblue); } });
      k.box(14, 0.05, 0.1, 0, 3.57, -2, S.warm); k.box(14, 0.05, 0.1, 0, 3.57, 2, S.warm); k.rbox(1.1, 0.75, 0.04, loop ? 0.4 : -2, 1.8, -3.8, S.wood, 0.02); k.at(loop ? 0.4 : -2, 1.8, -3.77, 0, () => k.screen(0.95, 0.6, 0, 0, 0));
    });
    for (const [x, z, hx, hz] of [[2, D + 4, 0.15, 4], [18, D + 4, 0.15, 4], [10, D + 8, 8, 0.2]] as const) solid(x, 2, z, hx, 2, hz);
    solid(5, 0.4, D + 5.9, 1.4, 0.4, 0.55); solid(14.4, 0.5, D + 0.6, 1.7, 0.5, 0.4); solid(17.4, 1.1, D + 4.6, 0.35, 1.1, 1.45); solid(5, 0.22, D + 4, 0.7, 0.22, 0.35);
    this.roomSpots.push({ x: 6, y: 3.1, z: D + 4, color: 0xffd9a8, power: 14, range: 11 }, { x: 14, y: 3.1, z: D + 4, color: 0xffd9a8, power: 14, range: 11 });

    // Ceiling: trusses, light panels, ducts. Hidden from the construction camera.
    this.ceiling = new THREE.Group(); this.room.add(this.ceiling);
    for (let x = 0; x < W; x += 8) for (let z = 0; z < D; z += 8) {
      const w = Math.min(8, W - x), d = Math.min(8, D - z);
      const o = chunk(x + w / 2, H, z + d / 2, [0, 1, 0], (k) => {
        k.box(w, 0.2, d, 0, 0.35, 0, S.ceil); k.box(w, 0.28, 0.16, 0, 0.12, 0, S.dark); k.box(0.16, 0.28, d, 0, 0.12, 0, S.dark); for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) { k.rbox(2.1, 0.1, 0.6, (i * w) / 4, 0.16, (j * d) / 4, S.white, 0.03); k.box(1.9, 0.03, 0.42, (i * w) / 4, 0.1, (j * d) / 4, S.lamp); }
        k.cyl(0.32, 0.32, d, w / 2 - 0.8, -0.15, 0, S.steel, 16, Math.PI / 2); k.pipe([[-w / 2, -0.1, d / 2 - 0.6], [w / 2, -0.1, d / 2 - 0.6]], 0.06, S.copper);
      });
      this.ceiling.add(o);
      this.lamps.push({ x: x + w / 2, y: H - 0.7, z: z + d / 2, color: 0xe4efff, power: 13, range: 15 });
    }

    // Terminals along the west wall.
    this.fixedInteract = [];
    const term = (z: number, title: string, color: string, id: string, use: () => void, prompt: string) => {
      chunk(0.55, 0, z, [-1, 0, 0], (k) => k.at(0, 0, 0, Math.PI / 2, () => { k.rbox(1.5, 0.9, 0.5, 0, 0.45, 0, S.dark, 0.05); k.rbox(1.6, 0.08, 0.7, 0, 0.94, 0.08, S.white, 0.03, 0.16); k.rbox(1.5, 0.95, 0.08, 0, 1.75, -0.15, S.black, 0.03); k.screen(1.38, 0.82, 0, 1.75, -0.105); k.box(1.1, 0.02, 0.24, 0, 1, 0.16, S.dimblue, 0.16); k.rbox(0.12, 0.5, 0.1, 0, 1.2, -0.17, S.steel, 0.02); }), 0.3);
      const l = label(title, { w: 1.5, color, size: 44 }); l.position.set(0.5, 2.45, z); l.rotation.y = Math.PI / 2; this.room.add(l);
      solid(0.55, 1.1, z, 0.35, 1.1, 0.75);
      this.fixedInteract.push({ id, x: 0.9, y: 1.4, z, r: 2.4, label: () => (this.takeover ? 'Not responding' : prompt), use: () => (this.takeover ? this.g.audio.play('error') : use()) });
    };
    term(3, 'CONSTRUCTION', '#FFB020', 'construction', () => this.g.setBuild(true), 'Open construction');
    term(6.5, 'RESEARCH', '#8B5CF6', 'research', () => this.g.openManage('research'), 'Open research');
    term(10, 'TRAINING', '#00D4FF', 'training', () => this.g.openManage('training'), 'Open AI training');
    term(13.5, 'CONTRACTS', '#00FFA3', 'contracts', () => this.g.openManage('contracts'), 'Open contracts');

    // Wall clock.
    const c = document.createElement('canvas'); c.width = 256; c.height = 96;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.68), new THREE.MeshBasicMaterial({ map: tex })); face.position.set(14.2, 4, D - 0.23); face.rotation.y = Math.PI; face.userData.own = face.userData.ownMat = true; this.room.add(face); this.hangers = [face];
    this.clock = { c, tex, next: 0 };
    const name = label(this.g.state.company.name.toUpperCase(), { w: Math.min(6, 1 + this.g.state.company.name.length * 0.3), color: '#F1F5F9', size: 90, font: 'Futura, "Avenir Next", "Century Gothic", sans-serif' }); name.position.set(10, 4.5, D - 0.24); name.rotation.y = Math.PI; this.room.add(name); this.hangers.push(name);

    this.fixedInteract.push(
      { id: 'wardrobe', x: 16.9, y: 1.4, z: D + 4.6, r: 2.4, label: () => 'Change outfit', use: () => this.g.openWardrobe() },
      { id: 'plant', x: loop ? 16.9 : 3, y: 0.8, z: D + 7.1, r: 1.9, label: () => 'Water the plant', use: () => { const s = this.g.state; s.stats.plant = (s.stats.plant ?? 0) + 1; this.g.audio.play('chime'); this.g.toast(loop ? 'The soil is already wet. You have only just arrived.' : (s.stats.plant ?? 0) > 3 ? 'It is doing well. Someone else has been watering it too.' : 'The leaves lift a little.', 'info'); } },
      { id: 'photo', x: loop ? 10.4 : 8, y: 1.8, z: D + 0.4, r: 1.9, label: () => 'Look at the photograph', use: () => this.g.toast(loop ? 'The day you opened the company. You are not in the picture.' : 'The day you opened the company. You are standing alone in an empty hall, smiling at whoever held the camera.', 'info') },
      { id: 'window', x: 10, y: 1.8, z: D + 7.5, r: 1.9, label: () => 'Look outside', use: () => this.g.toast(this.g.state.res.corruption > 45 ? 'The same car goes past again. It has been the same car all night.' : 'Traffic, and a long way down. You can just hear it.', 'info') },
    );

    // Navigation for robots.
    this.nav = new NavGrid(T.w * 2, T.d * 2, CELL / 2);
    const cam = this.sun.shadow.camera, half = Math.max(W, D) * 0.72;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.near = 1; cam.far = 90; cam.updateProjectionMatrix();
    const q = this.g.settings.shadows; this.sun.shadow.mapSize.setScalar([512, 1024, 2048, 4096][q]); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04; this.sun.shadow.radius = 3;
    this.sun.position.set(W / 2 - 12, 27, -20); this.sun.target.position.set(W / 2, 0, D / 2);
    this.g.rdr.lights.clear();
    this.g.rdr.lights.spots = [this.coreLight, ...this.lamps, ...this.roomSpots];
  }

  private addDoor(x: number, z: number) {
    const leaf = (s: number) => { const k = new Kit(); k.rbox(1.8, 2.95, 0.16, 0, 1.48, 0, S.white, 0.04); k.box(1.5, 0.5, 0.02, 0, 0.6, -0.09, S.grey); k.glass(0.9, 0.9, 0.18, 0, 2, 0); k.box(0.05, 2.4, 0.18, -s * 0.85, 1.4, 0, S.blue); const o = k.build(); o.position.set(x + s * 0.9, 0, z); this.room.add(o); return o; };
    this.doors.push({ l: leaf(-1), r: leaf(1), x, z, open: 0, locked: 0, force: 0, body: null });
  }

  private buildOutside() {
    const rnd = makeRng(77), n = 210;
    const k = new Kit(); k.box(1, 1, 1, 0, 0.5, 0, S.city); const g = k.weld('solid')!;
    const m = new THREE.InstancedMesh(g, MAT.uber, n); m.userData.own = true;
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) { const a = rnd() * Math.PI * 2, r = 70 + rnd() * 230; o.position.set(20 + Math.cos(a) * r, -95, 10 + Math.sin(a) * r); o.scale.set(9 + rnd() * 17, 45 + rnd() * rnd() * 150, 9 + rnd() * 17); o.rotation.y = Math.floor(rnd() * 4) * 0.4; o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
    m.frustumCulled = false; this.outside.add(m);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(560, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uCorrupt: U.uCorrupt }, vertexShader: 'varying vec3 vP; void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 vP; uniform float uCorrupt; void main(){ float h=vP.y; vec3 c=mix(vec3(.42,.2,.22),vec3(.07,.1,.24),smoothstep(-.06,.22,h)); c=mix(c,vec3(.008,.012,.04),smoothstep(.16,.65,h)); c=mix(c,vec3(.02,.03,.06),smoothstep(0.,-.35,h)); c=mix(c,c.brg*vec3(1.6,.4,.9),smoothstep(.35,1.,uCorrupt)); gl_FragColor=vec4(c,1.); 
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }));
    sky.userData.own = sky.userData.ownMat = true; this.outside.add(sky);
    const t = new Kit(); t.sph(0.5, 0, 0, 0, S.lamp, 6); this.traffic = new THREE.InstancedMesh(t.weld('solid')!, MAT.uber, 70); this.traffic.userData.own = true; this.traffic.frustumCulled = false; this.outside.add(this.traffic);
  }

  // Machines

  /** Matches the 3D world to the simulation's list of machines. */
  sync() {
    const s = this.g.state;
    const live = new Set(s.facility.machines.map((m) => m.id));
    for (const [id, e] of this.views) if (!live.has(id)) { e.v.group.removeFromParent(); e.robot?.dispose(); if (e.body) this.phys.remove(e.body); this.views.delete(id); }
    const T = TIERS[s.facility.tier];
    for (let x = 0; x < T.w * 2; x++) for (let z = 0; z < T.d * 2; z++) this.nav.set(x, z, x > 1 || z > 27);
    for (const m of s.facility.machines) {
      const d = MACHINES[m.type], [cx, cz] = machineCenter(m), [fw, fd] = footprint(m.type, m.rot);
      let e = this.views.get(m.id);
      const key = `${m.gx},${m.gz},${m.rot}`;
      if (!e) { e = { v: new MachineView(m.type, m.skin), body: null, robot: null }; this.views.set(m.id, e); this.group.add(e.v.group); }
      if (e.v.group.userData.key !== key) {
        e.v.group.userData.key = key; e.v.group.position.set(cx, 0, cz); e.v.group.rotation.y = (-m.rot * Math.PI) / 2;
        if (e.body) this.phys.remove(e.body);
        const robotic = ROBOTS.includes(m.type);
        const h = robotic ? 0.12 : d.height;
        e.body = this.phys.box(cx, h / 2, cz, fw * CELL * 0.45, h / 2, fd * CELL * 0.45);
        e.robot?.dispose(); e.robot = null;
        if (robotic) { e.robot = new Robot(m.type, { x: cx, z: cz }); this.group.add(e.robot.group); }
      }
      e.v.setSkin(m.skin); e.v.setLevel(m.level);
      if (!ROBOTS.includes(m.type)) for (let x = 0; x < fw * 2; x++) for (let z = 0; z < fd * 2; z++) this.nav.set(m.gx * 2 + x, m.gz * 2 + z, false);
      if (m.type === 'ai_core') { this.coreLight.x = cx; this.coreLight.z = cz; }
    }
    this.buildCables();
    this.refreshInteract();
  }

  private refreshInteract() {
    const s = this.g.state;
    this.interact = [...this.fixedInteract];
    for (const m of s.facility.machines) {
      const [x, z] = machineCenter(m), [w, d] = footprint(m.type, m.rot), name = MACHINES[m.type].name;
      const r = Math.max(w, d) + 1.3;
      if (m.type === 'ai_core') { this.interact.push({ id: 'nexus', x, y: 1.4, z, r: 3.9, label: () => (this.takeover ? null : s.flags.nexusGone ? (s.flags.readLast ? 'The core is dark' : 'Read the last message') : s.nexus.pendingTalk ? 'NEXUS wants to talk' : 'Use NEXUS terminal'), use: () => { if (!s.flags.nexusGone) this.g.openNexus(); else if (!s.flags.readLast) { this.g.command({ t: 'flag', k: 'readLast' }); this.g.ask('1 unread message', 'Was I alive?', [{ text: 'Yes', pick: () => this.g.close() }, { text: 'I do not know', pick: () => this.g.close() }, { text: 'Delete the message', pick: () => this.g.close() }], false); } } }); continue; }
      const worn = () => m.failed > 0 || m.wear > 0.3;
      const it: Interactable = { id: `m${m.id}`, x, y: Math.min(1.3, MACHINES[m.type].height / 2 + 0.2), z, r, label: () => (this.takeover ? null : m.failed > 0 ? `Repair ${name}` : worn() ? `Maintain ${name}` : `Inspect ${name}`), use: () => { if (worn()) { if (this.g.command({ t: 'repair', id: m.id }).ok) this.g.audio.play('repair', { x, y: 1, z }); } else this.g.openInspector(m.id); } };
      Object.defineProperty(it, 'hold', { get: () => (worn() ? 1.4 : 0) });
      this.interact.push(it);
    }
    for (const a of s.anomalies) this.interact.push({ id: `a${a.id}`, x: a.x, y: 1.4, z: a.z, r: 2.6, hold: 1.6, kind: 'corruption', label: () => 'Investigate anomaly', use: () => { const r = this.g.command({ t: 'anomaly', id: a.id }); if (r.ok) { this.g.audio.play('research'); this.g.toast(r.message ?? '', 'info'); } } });
  }

  /** Data lines along the floor to each machine's hub, and power conduits up to the ceiling bus. */
  private buildCables() {
    if (this.cables) { this.cables.geometry.dispose(); this.cables.removeFromParent(); }
    const s = this.g.state, pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    const c = new THREE.Color();
    const seg = (a: THREE.Vector3, b: THREE.Vector3, r: number, color: number, d0: number) => {
      const len = a.distanceTo(b); if (len < 0.02) return d0;
      const dir = b.clone().sub(a).normalize(), up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(dir, up).normalize(), nrm = new THREE.Vector3().crossVectors(side, dir).normalize();
      c.set(color); const base = pos.length / 3, N = 6;
      for (const [p, d] of [[a, d0], [b, d0 + len]] as const) for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2, n = side.clone().multiplyScalar(Math.cos(t)).addScaledVector(nrm, Math.sin(t)); pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); uv.push(d, i / N); }
      for (let i = 0; i < N; i++) { const j = (i + 1) % N; idx.push(base + i, base + N + i, base + j, base + j, base + N + i, base + N + j); }
      return d0 + len;
    };
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    for (const m of s.facility.machines) {
      const d = MACHINES[m.type], [x, z] = machineCenter(m), off = ((m.id * 37) % 9) * 0.05 - 0.2;
      if (d.cat === 'power') { const e = seg(V(x, d.height * 0.7, z), V(x, HALL_H - 0.3, z), 0.05, 0xffb020, 0); seg(V(x, HALL_H - 0.3, z), V(this.coreLight.x, HALL_H - 0.3, z), 0.05, 0xffb020, e); seg(V(this.coreLight.x, HALL_H - 0.3, z), V(this.coreLight.x, HALL_H - 0.3, this.coreLight.z), 0.05, 0xffb020, 0); continue; }
      if (d.cat === 'cooling' || ROBOTS.includes(m.type)) continue;
      const h = hubFor(s, m); if (!h) continue;
      const [hx, hz] = machineCenter(h), color = d.cat === 'research' ? 0x8b5cf6 : d.cat === 'data' ? 0x00ffa3 : 0x00d4ff;
      const y = 0.035, e = seg(V(x + off, y, z), V(x + off, y, hz + off), 0.035, color, 0); seg(V(x + off, y, hz + off), V(hx, y, hz + off), 0.035, color, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    this.cables = new THREE.Mesh(g, MAT.cable); this.cables.userData.own = true; this.group.add(this.cables);
  }

  /** Lifts the roof and the near wall away so the construction camera can see in. */
  buildView(on: boolean) {
    this.ceiling.visible = !on;
    for (const c of this.chunks) if (c.dir.z === 1) c.o.visible = !on;
    for (const d of this.doors) d.l.visible = d.r.visible = !on;
    for (const o of this.hangers) o.visible = !on;
  }

  hemiLevel(v: number) { this.hemi.intensity = v; this.sun.intensity = v * 2; }

  // Events

  override onEvent(e: GameEvent) {
    if (e.type === 'machines') this.sync();
    if (e.type === 'tier') { this.buildRoom(); this.sync(); }
    if (e.type === 'machineFailed') { const v = this.views.get(e.id); if (v) { const p = v.v.group.position; this.g.audio.play('zap', p); this.g.audio.play('powerdown', p, 0.5); this.burst(p.x, 1.2, p.z, 0xffb020); } }
    if (e.type === 'anomaly') { this.spawnAnomaly(e.id); this.refreshInteract(); }
    if (e.type === 'anomalyEnd') { const a = this.anomalies.get(e.id); if (a) { if (e.resolved) this.burst(a.position.x, 1.4, a.position.z, 0x8b5cf6); disposeTree(a); a.removeFromParent(); this.anomalies.delete(e.id); } this.refreshInteract(); }
    if (e.type === 'trainDone') { this.burst(this.coreLight.x, 2, this.coreLight.z, 0x00d4ff, 90); }
    if (e.type === 'ambient') this.ambient(e.kind);
  }

  burst(x: number, y: number, z: number, color: number, n = 40) {
    const p = particleCloud(Math.round(n * this.g.settings.particles + 6), 0.05, 0.3, 0.5, 0.06, color, 0xffffff, Math.floor(Math.random() * 1e6));
    p.position.set(x, y, z); this.group.add(p);
    this.temp.push({ o: p, life: 1.1, tick: (_, l) => { p.scale.setScalar(1 + (1.1 - l) * 6); (p.material as THREE.ShaderMaterial).uniforms.uSize.value = 0.06 * l; } });
  }

  private spawnAnomaly(id: number) {
    const a = this.g.state.anomalies.find((x) => x.id === id);
    if (!a || this.anomalies.has(id)) return;
    const k = new Kit(); k.holo('ico', 0.55, 0.75, 0.55, 0, 0, 0, 0x8b5cf6); k.holo('ico', 0.35, 0.5, 0.35, 0, 0, 0, 0xff1744);
    if (a.kind === 'floating') { k.rbox(0.08, 0.5, 0.04, 0, 0, 0, S.steel, 0.02); k.tor(0.09, 0.03, 0, 0.28, 0, S.steel, 0, 0, 0, 4.4); }
    if (a.kind === 'clock') { k.cyl(0.25, 0.25, 0.04, 0, 0, 0, S.white, 24, Math.PI / 2); k.box(0.02, 0.18, 0.01, 0, 0.07, 0.03, S.black); k.box(0.13, 0.02, 0.01, 0.05, 0, 0.03, S.red); }
    if (a.kind === 'report') k.box(0.35, 0.48, 0.01, 0, 0, 0, S.lamp, 0, 0.4); 
    if (a.kind === 'mirror') { k.rbox(0.7, 1.4, 0.03, 0, 0, 0, [0xdfe8f2, 0.02, 1, 0], 0.01); }
    if (a.kind === 'shadow') k.cyl(0.2, 0.32, 1.5, 0, -0.1, 0, [0x000000, 1, 0, 0], 10);
    const o = k.build(MAT.uber, false); o.position.set(a.x, 1.4, a.z); this.group.add(o); this.anomalies.set(id, o);
    if (!this.g.state.flags.anomalyTip) { this.g.state.flags.anomalyTip = 1; this.g.toast('Something in the hall is wrong. Look for the violet shimmer.', 'warn'); }
    this.g.audio.play('whisper', { x: a.x, y: 1.4, z: a.z }, 0.8);
  }

  /** Corruption made visible. Everything here is cosmetic and temporary. */
  ambient(kind: string) {
    const g = this.g, a = g.audio, h = g.settings.horror, p = g.player.pos, calm = g.settings.reducedFlashing;
    switch (kind) {
      case 'display': U.uCorrupt.value = 0.8; this.fx.interference = 0.6; a.play('glitch', this.coreLight, 0.5); break;
      case 'flicker': this.fx.flicker = calm ? 0.5 : 1.6; a.play('zap', { x: p.x + 4, y: 5, z: p.z - 3 }, 0.4); break;
      case 'message': { const t = ['ARE YOU THERE', 'LOOK UP', 'I MADE THIS FOR YOU', 'WHO IS WATCHING WHOM', 'STAY A LITTLE LONGER']; setScreenMessage(t[Math.floor(Math.random() * t.length)]); this.fx.msg = 3.2; a.play('reverse', this.coreLight, 0.7); break; }
      case 'interference': this.fx.interference = 1.2; a.play('glitch'); break;
      case 'stare': { let n = 0; for (const e of this.views.values()) if (e.robot) { e.robot.stare = 7; n++; } if (n) a.play('servo', { x: p.x + 3, y: 1, z: p.z }); else a.play('whisper', { x: p.x - 3, y: 2, z: p.z + 4 }); break; }
      case 'sound': a.play(h > 0.3 ? 'thud' : 'chime', { x: this.w * Math.random(), y: 3, z: this.d + 5 }); break;
      case 'report': g.toast('Production report 7 is missing. Reports 6 and 8 say it never existed.', 'warn'); break;
      case 'door': for (const d of this.doors) d.force = 3; a.play('door', { x: 10, y: 1.5, z: this.d }); break;
      case 'walls': { const t = ['I CAN SEE THE CITY', 'IT WAS A SMALL ROOM ONCE', 'YOU LEFT THE LIGHT ON', `${g.state.facility.machines.length} MACHINES. ONE OF ME.`, 'DO NOT DELETE THIS WALL']; const m = label(t[Math.floor(Math.random() * t.length)], { w: 7, color: '#FF1744', size: 80, glow: 1.6 }); m.position.set(0.24, 2.6, Math.min(this.d - 4, Math.max(4, p.z))); m.rotation.y = Math.PI / 2; this.group.add(m); this.temp.push({ o: m, life: 16, tick: (_, l) => { (m.material as THREE.MeshBasicMaterial).opacity = Math.min(1, l / 3, (16 - l) / 2); } }); a.play('whisper', { x: 0, y: 2, z: p.z }); break; }
      case 'layout': { const list = [...this.views.values()].filter((e) => !e.robot && e.v.type !== 'ai_core'); const e = list[Math.floor(Math.random() * list.length)]; if (e) { const y = e.v.group.rotation.y; e.v.group.rotation.y = y + 0.35; a.play('land', e.v.group.position); this.temp.push({ o: new THREE.Object3D(), life: 25, tick: (_, l) => { if (l < 0.1) e.v.group.rotation.y = y; } }); } break; }
      case 'lockdown': for (const d of this.doors) d.locked = 9; this.fx.emergency = 7; a.play('alert'); g.toast('SECURITY LOCKDOWN. Source: unknown. Clearing in nine seconds.', 'bad'); break;
      case 'clock': this.fx.clock = 25; a.play('click'); break;
      case 'entity': if (h > 0.15) this.glimpse(); break;
      case 'emergency': this.fx.emergency = 9; a.play('powerdown'); a.play('alert', undefined, 0.6); break;
      case 'confront': g.sayTrigger('greet'); this.fx.interference = 1; this.coreLight.color = 0xff1744; break;
    }
  }

  /** A tall figure at the far end of the hall. It is gone as soon as you walk toward it. */
  private glimpse() {
    const p = this.g.player.pos, z = p.z > this.d / 2 ? 1.2 : this.d - 1.2, x = clamp(p.x + (Math.random() - 0.5) * 8, 3, this.w - 2);
    const k = new Kit(); const v: Surf = [0x050507, 0.9, 0, 0];
    k.rbox(0.34, 1.1, 0.2, 0, 1.75, 0, v, 0.06); k.rbox(0.12, 1.25, 0.12, -0.13, 0.6, 0, v, 0.04); k.rbox(0.12, 1.25, 0.12, 0.13, 0.6, 0, v, 0.04); k.rbox(0.09, 1.35, 0.09, -0.27, 1.6, 0, v, 0.03, 0, 0, -0.08); k.rbox(0.09, 1.35, 0.09, 0.27, 1.6, 0, v, 0.03, 0, 0, 0.08); k.ico(0.17, 0, 2.55, 0, v, 1); k.box(0.02, 0.05, 0.02, 0, 2.56, 0.16, S.red); k.box(0.02, 0.05, 0.02, 0, 2.56, -0.16, S.red);
    const o = k.build(MAT.uber, false); o.position.set(x, 0, z); this.group.add(o);
    this.temp.push({ o, life: 6, tick: (_, l) => { o.lookAt(p.x, 0, p.z); if (Math.hypot(p.x - x, p.z - z) < 6 || l < 0.1) o.visible = false; } });
    this.g.audio.play('reverse', { x, y: 2, z }, 0.8);
  }

  // Frame

  override update(dt: number, t: number) {
    const s = this.g.state, p = this.g.player.pos, fx = this.fx, calm = this.g.settings.reducedFlashing;
    const c = s.res.corruption / 100;
    for (const m of s.facility.machines) {
      const e = this.views.get(m.id); if (!e) continue;
      const gp = e.v.group.position, dist = Math.hypot(gp.x - p.x, gp.z - p.z);
      if (!this.takeover) { e.v.eff = m.type === 'ai_core' && (s.flags.nexusOff > 0 || s.flags.nexusGone) ? 0 : m.eff; e.v.setStatus(m.failed > 0 ? 'failed' : m.eff < 0.05 ? 'off' : m.eff < 0.75 ? 'slow' : 'ok'); }
      e.v.update(t, dt, dist);
      if (e.robot && !this.takeover) { const jobs = s.facility.machines.filter((x) => (m.type === 'maintenance_robot' ? x.wear > 0.25 || x.failed > 0 : x.id !== m.id)).map((x) => { const [a, b] = machineCenter(x); return { x: a, z: b + 1.6 }; }); e.robot.update(dt, t, this.nav, m.eff, jobs, p); }
    }
    for (const [id, o] of this.anomalies) { o.rotation.y = t * 0.6 + id; o.position.y = 1.4 + Math.sin(t * 1.3 + id) * 0.12; const q = 1 + Math.sin(t * 13 + id) * 0.05; o.scale.set(q, 1 / q, q); }
    for (const x of this.temp.slice()) { x.life -= dt; x.tick?.(dt, x.life); if (x.life <= 0) { disposeTree(x.o); x.o.removeFromParent(); this.temp.splice(this.temp.indexOf(x), 1); } }
    for (const d of this.doors) {
      d.force -= dt; d.locked -= dt;
      const near = Math.hypot(p.x - d.x, p.z - d.z) < 3.4, want = d.locked > 0 ? 0 : near || d.force > 0 ? 1 : 0;
      if (want && d.open < 0.05) this.g.audio.play('door', { x: d.x, y: 1.5, z: d.z }, 0.7);
      d.open += (want - d.open) * Math.min(1, dt * 5);
      d.l.position.x = d.x - 0.9 - d.open * 1.75; d.r.position.x = d.x + 0.9 + d.open * 1.75;
      if (d.locked > 0 && !d.body && !near) d.body = this.phys.box(d.x, 1.5, d.z, 1.8, 1.5, 0.12); else if (d.locked <= 0 && d.body) { this.phys.remove(d.body); d.body = null; }
    }
    if (this.traffic) { const o = new THREE.Object3D(); for (let i = 0; i < 70; i++) { const lane = i % 5, u = ((t * (5 + lane) + i * 47) % 420) - 210, dir = lane % 2 ? 1 : -1; if (lane < 3) o.position.set(20 + u * dir, -14 + lane * 9 + (c > 0.45 ? Math.sin(t + i) * 3 * c : 0), -48 - lane * 13); else o.position.set(-52 - lane * 6, -8 + lane * 3, 10 + u * dir); const near = Math.abs(o.position.x - 20) > 70; o.scale.setScalar(near ? 0.9 : 0.6); o.updateMatrix(); this.traffic.setMatrixAt(i, o.matrix); } this.traffic.instanceMatrix.needsUpdate = true; }

    if (this.takeover) return;
    fx.flicker -= dt; fx.emergency -= dt; fx.interference -= dt; fx.clock -= dt; fx.msg -= dt;
    const brown = clamp((this.g.sim.rates.supply + 1) / (this.g.sim.rates.demand + 1), 0.35, 1);
    const base = brown < 1 ? 0.55 + brown * 0.4 : 1;
    const chance = c > 0.1 && !calm && Math.sin(t * 0.37) * Math.sin(t * 1.71) > 1.05 - c * 0.35;
    const cut = (fx.flicker > 0 || chance) && Math.sin(t * 43) * Math.sin(t * 17.3) > 0.1 ? 0.35 : 1;
    U.uPower.value += (base * (calm ? Math.max(0.75, cut) : cut) - U.uPower.value) * Math.min(1, dt * 22);
    this.g.rdr.lights.power = U.uPower.value;
    U.uCorrupt.value += ((c < 0.08 ? 0 : (c - 0.08) * 0.85) - U.uCorrupt.value) * Math.min(1, dt * 0.9);
    U.uGlitch.value += ((fx.interference > 0 ? 0.35 : 0) - U.uGlitch.value) * Math.min(1, dt * 9);
    this.g.rdr.post.glitch = Math.max(0, fx.interference > 0 ? 0.55 : c > 0.8 ? (c - 0.8) * 0.4 : 0);
    U.uMsg.value += ((fx.msg > 0 ? 1 : 0) - U.uMsg.value) * Math.min(1, dt * 8);
    const red = fx.emergency > 0;
    for (const l of this.lamps) { l.color = red ? 0xff2a3a : 0xe4efff; l.power = (red ? 11 + (calm ? 0 : Math.sin(t * 5) * 6) : 12); }
    this.coreLight.color = c > 0.75 ? 0xff1744 : c > 0.4 ? 0x8b5cf6 : 0x00d4ff;
    this.coreLight.power = s.flags.nexusOff > 0 || s.flags.nexusGone ? 0 : 12 + Math.sin(t * 2.2) * 4;
    this.hemi.intensity = red ? 0.2 : 0.55 * U.uPower.value;
    this.clock.next -= dt;
    if (this.clock.next <= 0) this.drawClock(t, c);
    this.surface = p.z > this.d ? 'soft' : 'metal';
  }

  private drawClock(t: number, c: number) {
    this.clock.next = 0.5;
    const g = this.clock.c.getContext('2d')!, now = new Date();
    let txt = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (this.fx.clock > 0) { this.clock.next = 0.07; txt = `${String(Math.floor(23 - ((t * 9) % 24))).padStart(2, '0')}:${String(Math.floor(59 - ((t * 61) % 60))).padStart(2, '0')}`; } else if (c > 0.6 && Math.floor(t / 9) % 3 === 0) txt = '03:14';
    g.fillStyle = '#05080d'; g.fillRect(0, 0, 256, 96); g.fillStyle = c > 0.6 ? '#FF1744' : '#00D4FF'; g.font = '700 70px ui-monospace, Menlo, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 128, 52);
    this.clock.tex.needsUpdate = true;
  }

  override emitters() {
    if (performance.now() - this.emitT > 400) {
      this.emitT = performance.now();
      this.emitCache = this.takeover ? [] : this.g.state.facility.machines.filter((m) => m.eff > 0.05).map((m) => { const [x, z] = machineCenter(m), d = MACHINES[m.type]; return { x, y: 1, z, kind: d.sound, vol: Math.min(0.5, 0.12 + Math.log10(1 + d.price) * 0.05) * Math.min(1, m.eff + 0.3) }; });
    }
    return this.emitCache;
  }
}
