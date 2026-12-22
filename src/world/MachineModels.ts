import * as THREE from 'three';
import { MACHINES } from '../config/machines';
import { Kit } from '../rendering/GeometryKit';
import { MAT, S } from '../rendering/Materials';

/** Animation callback. e is the machine's current output, so starved machines visibly slow down. */
type Anim = (o: THREE.Object3D, t: number, e: number, dt: number) => void;
interface Part { at: [number, number, number]; build: (k: Kit) => void; anim: Anim }
type Model = (k: Kit) => Part[];

const spin = (ax: 'x' | 'y' | 'z', v: number): Anim => (o, _t, e, dt) => { o.rotation[ax] += v * e * dt; };
const bob = (amp: number, f: number, base: number, ph = 0): Anim => (o, t, e) => { o.position.y = base + Math.sin(t * f + ph) * amp * Math.min(1, e); };
const both = (...a: Anim[]): Anim => (o, t, e, dt) => a.forEach((f) => f(o, t, e, dt));
const P = (x: number, y: number, z: number, build: Part['build'], anim: Anim): Part => ({ at: [x, y, z], build, anim });
const PI = Math.PI;

const base = (k: Kit, w: number, d: number, h = 0.12) => { k.rbox(w, h, d, 0, h / 2, 0, S.dark, 0.03); k.box(w * 0.96, 0.015, 0.03, 0, h * 0.6, d / 2, S.blue); };
const fan = (k: Kit, r: number, blades: number) => { k.cyl(r * 0.22, r * 0.22, 0.08, 0, 0, 0, S.dark, 12, PI / 2); for (let i = 0; i < blades; i++) k.at(0, 0, 0, 0, () => k.box(r * 0.3, r * 0.82, 0.025, 0, r * 0.52, 0, S.grey, 0.45), 0, (i / blades) * PI * 2); };
const chair = (k: Kit, x: number, z: number, ry: number) => k.at(x, 0, z, ry, () => { k.cyl(0.26, 0.28, 0.05, 0, 0.05, 0, S.dark, 5); k.cyl(0.03, 0.03, 0.38, 0, 0.27, 0, S.steel, 8); k.rbox(0.48, 0.09, 0.46, 0, 0.5, 0, S.fabric, 0.04); k.rbox(0.44, 0.56, 0.08, 0, 0.86, -0.23, S.fabric, 0.04, -0.12); });
const rack = (k: Kit, h: number, w = 0.92, d = 1.1, units = 9) => {
  k.rbox(w, h, d, 0, h / 2 + 0.06, 0, S.dark, 0.03);
  k.box(w * 0.86, h * 0.9, 0.02, 0, h / 2 + 0.06, d / 2 + 0.005, S.black);
  for (let i = 0; i < units; i++) {
    const y = 0.2 + (i + 0.5) * ((h - 0.24) / units);
    k.box(w * 0.8, ((h - 0.24) / units) * 0.74, 0.03, 0, y, d / 2 + 0.015, S.grey);
    k.box(w * 0.3, 0.018, 0.01, -w * 0.2, y, d / 2 + 0.034, i % 3 ? S.blue : S.violet);
    k.box(0.03, 0.03, 0.01, w * 0.32, y, d / 2 + 0.034, i % 4 === 1 ? S.amber : S.green);
  }
  k.box(w * 0.9, 0.03, d * 0.9, 0, h + 0.075, 0, S.steel);
};
/** Chasing activity light for rack fronts. */
const chaser = (w: number, y0: number, y1: number, z: number, x = 0, speed = 1.4): Part => P(x, y0, z, (k) => k.box(w, 0.025, 0.012, 0, 0, 0, S.blue), (o, t, e) => { o.position.y = y0 + ((t * speed * e) % 1) * (y1 - y0); });

export const MODELS: Record<string, Model> = {
  data_terminal: (k) => {
    base(k, 1.2, 1); k.rbox(1, 1.35, 0.6, 0, 0.78, -0.1, S.white, 0.07); k.rbox(0.9, 0.12, 0.45, 0, 0.95, 0.32, S.dark, 0.03, 0.25);
    k.screen(0.7, 0.34, 0, 1.25, 0.21); k.box(0.78, 0.42, 0.02, 0, 1.25, 0.195, S.black); k.led(0.32, 1.02, 0.42); k.box(0.5, 0.03, 0.12, -0.1, 1.03, 0.36, S.grey, 0.25); k.cyl(0.015, 0.015, 0.5, 0.42, 1.7, -0.2, S.steel, 6); k.sph(0.035, 0.42, 1.96, -0.2, S.red, 8);
    const reel = (x: number): Part => P(x, 0.55, 0.215, (q) => { q.cyl(0.17, 0.17, 0.04, 0, 0, 0, S.steel, 24, PI / 2); for (let i = 0; i < 3; i++) q.at(0, 0, 0.025, 0, () => q.box(0.05, 0.12, 0.01, 0, 0.09, 0, S.black), 0, (i * PI * 2) / 3); }, spin('z', -3));
    return [reel(-0.22), reel(0.22)];
  },
  data_collector: (k) => {
    base(k, 1.5, 1.5); k.cyl(0.5, 0.68, 0.7, 0, 0.45, 0, S.white, 8); k.cyl(0.52, 0.52, 0.06, 0, 0.83, 0, S.blue, 8); k.cyl(0.09, 0.13, 1.1, 0, 1.35, 0, S.steel, 10); k.screen(0.5, 0.28, 0, 0.5, 0.63, 0, -0.18); k.led(0, 0.24, 0.72);
    for (let i = 0; i < 4; i++) k.at(0, 0, 0, (i * PI) / 2 + PI / 4, () => k.pipe([[0.5, 0.15, 0], [0.1, 1.1, 0]], 0.025, S.steel));
    return [P(0, 1.95, 0, (q) => { q.sph(0.14, 0, 0, 0, S.dark, 12); for (const s of [1, -1]) q.at(0, 0, 0, s > 0 ? 0 : PI, () => { q.cyl(0.5, 0.12, 0.2, 0, 0.12, 0.35, S.white, 20, PI / 2 - 0.35); q.cyl(0.44, 0.1, 0.14, 0, 0.13, 0.4, S.dark, 20, PI / 2 - 0.35); q.cyl(0.02, 0.02, 0.3, 0, 0.22, 0.6, S.blue, 6, PI / 2 - 0.35); }); q.cyl(0.02, 0.02, 0.45, 0, 0.32, 0, S.red, 6); }, spin('y', 1.1))];
  },
  synth_generator: (k) => {
    base(k, 3.6, 1.6);
    for (const x of [-1.05, 1.05]) { k.cyl(0.62, 0.68, 0.45, x, 0.34, 0, S.white, 6); k.glassCyl(0.52, 1.1, x, 1.1, 0, 6); k.cyl(0.64, 0.58, 0.3, x, 1.8, 0, S.white, 6); k.tor(0.55, 0.03, x, 0.6, 0, S.violet, PI / 2); }
    k.rbox(0.8, 1.2, 0.8, 0, 0.72, 0, S.dark, 0.05); k.screen(0.6, 0.45, 0, 0.95, 0.41); k.led(0, 0.6, 0.41); k.pipe([[-0.6, 1.9, 0], [-0.2, 2.05, 0], [0.2, 2.05, 0], [0.6, 1.9, 0]], 0.06, S.copper);
    const prism = (x: number, v: number, c: number) => P(x, 1.1, 0, (q) => { q.holo('ico', 0.34, 0.42, 0.34, 0, 0, 0, c); q.ico(0.15, 0, 0, 0, c === 0x8b5cf6 ? S.violet : S.blue); }, both(spin('y', v), spin('x', v * 0.4)));
    return [prism(-1.05, 1.6, 0x00d4ff), prism(1.05, -1.6, 0x8b5cf6)];
  },
  global_datacenter: (k) => {
    base(k, 5.6, 3.6); for (let i = 0; i < 10; i++) { const a = (i / 10) * PI * 2; k.at(Math.sin(a) * 2.15, 0, Math.cos(a) * 1.35, a, () => { k.rbox(0.8, 1.1, 0.5, 0, 0.67, 0, S.dark, 0.04); k.box(0.6, 0.8, 0.02, 0, 0.7, 0.255, S.black); for (let j = 0; j < 4; j++) k.box(0.5, 0.04, 0.01, 0, 0.42 + j * 0.18, 0.27, j % 2 ? S.blue : S.dimblue); }); }
    k.cyl(0.55, 0.7, 0.5, 0, 0.35, 0, S.white, 24); k.cone(0.4, 0.5, 0, 0.85, 0, S.dark); k.led(0, 0.45, 1.66, 0.3);
    return [P(0, 1.95, 0, (q) => { q.holo('sphere', 0.82, 0.82, 0.82, 0, 0, 0, 0x0a86c8); q.sph(0.5, 0, 0, 0, S.dimblue, 20); for (let i = 0; i < 6; i++) q.holo('ring', 0.95, 0.95, 0.95, 0, 0, 0, i % 2 ? 0x00ffa3 : 0x00d4ff, i * 0.5, i * 1.1); }, spin('y', 0.5))];
  },
  data_factory: (k) => {
    base(k, 5.7, 5.7); k.rbox(1.8, 2.4, 1.8, -1.7, 1.3, -1.7, S.white, 0.08); k.rbox(1.8, 1.9, 1.8, 1.7, 1.05, -1.7, S.panel, 0.08); k.cyl(0.35, 0.35, 1.2, -1.7, 2.9, -1.7, S.steel, 16); k.cyl(0.25, 0.25, 0.8, 1.7, 2.3, -1.7, S.steel, 16);
    k.rbox(5, 0.5, 1.1, 0, 0.4, 0.9, S.dark, 0.05); k.box(4.9, 0.04, 0.9, 0, 0.67, 0.9, S.rubber); for (const x of [-1.6, 0, 1.6]) { k.box(0.12, 1.7, 0.12, x - 0.45, 1.4, 0.3, S.hazard); k.box(0.12, 1.7, 0.12, x + 0.45, 1.4, 0.3, S.hazard); k.rbox(1.1, 0.3, 0.5, x, 2.3, 0.5, S.white, 0.04); }
    k.screen(1.2, 0.7, -1.7, 1.6, -0.79); k.screen(1.2, 0.5, 1.7, 1.3, -0.79); k.led(0, 0.45, 1.46, 0.5);
    const press = (x: number, ph: number) => P(x, 1.7, 0.8, (q) => { q.cyl(0.08, 0.08, 0.7, 0, 0.35, 0, S.steel, 10); q.rbox(0.7, 0.18, 0.6, 0, 0, 0, S.steel, 0.03); q.box(0.6, 0.02, 0.5, 0, -0.1, 0, S.violet); }, (o, t, e) => { o.position.y = 0.95 + Math.abs(Math.sin(t * 1.8 + ph)) * 0.75 * Math.min(1, e); });
    const plate = (ph: number) => P(0, 0.72, 0.9, (q) => q.rbox(0.5, 0.05, 0.4, 0, 0, 0, S.blue, 0.02), (o, t, e) => { o.position.x = -2.3 + (((t * 0.5 * Math.min(1, e) + ph) % 1) * 4.6); });
    return [press(-1.6, 0), press(0, 1), press(1.6, 2), plate(0), plate(0.33), plate(0.66)];
  },

  basic_workstation: (k) => {
    k.rbox(1.7, 0.06, 0.8, 0, 0.75, -0.3, S.wood, 0.02); for (const x of [-0.75, 0.75]) k.box(0.06, 0.74, 0.7, x, 0.37, -0.3, S.dark);
    for (const x of [-0.36, 0.38]) k.at(x, 0, 0, x < 0 ? 0.18 : -0.18, () => { k.rbox(0.68, 0.42, 0.04, 0, 1.15, -0.5, S.black, 0.02); k.screen(0.63, 0.36, 0, 1.15, -0.475); k.box(0.05, 0.25, 0.05, 0, 0.88, -0.53, S.steel); });
    k.box(0.5, 0.025, 0.17, 0, 0.79, -0.1, S.dark); k.box(0.46, 0.01, 0.13, 0, 0.805, -0.1, S.grey); k.cyl(0.04, 0.035, 0.1, 0.62, 0.83, -0.12, S.white, 12); k.rbox(0.22, 0.45, 0.45, -0.58, 0.28, -0.35, S.black, 0.02); k.led(-0.58, 0.42, -0.12, 0.06); chair(k, 0.05, 0.45, PI + 0.3);
    return [];
  },
  entry_server: (k) => {
    base(k, 1.1, 1.2); rack(k, 1.35, 0.9, 1, 5); k.led(0.3, 1.32, 0.53); k.screen(0.4, 0.14, -0.12, 1.3, 0.532);
    return [P(0, 1.47, 0, (q) => { q.tor(0.24, 0.025, 0, 0, 0, S.dark, PI / 2); }, () => {}), P(0, 1.47, 0, (q) => q.at(0, 0, 0, 0, () => fan(q, 0.23, 5), PI / 2), spin('y', 9)), chaser(0.7, 0.25, 1.1, 0.54, 0, 1)];
  },
  gpu_workstation: (k) => {
    k.rbox(1.8, 0.07, 0.85, 0, 0.75, -0.25, S.white, 0.02); k.rbox(0.1, 0.72, 0.75, 0.8, 0.36, -0.25, S.dark); k.rbox(0.1, 0.72, 0.75, -0.8, 0.36, -0.25, S.dark);
    for (let i = -2; i <= 2; i++) k.at(-0.2, 0, 0.45, -i * 0.22, () => { k.box(0.24, 0.42, 0.03, 0, 1.18, -1, S.black); k.screen(0.235, 0.38, 0, 1.18, -0.98); }); k.box(0.3, 0.04, 0.2, -0.2, 0.8, -0.45, S.steel); k.box(0.04, 0.25, 0.04, -0.2, 0.9, -0.5, S.steel);
    k.rbox(0.36, 0.62, 0.6, 0.64, 1.1, -0.3, S.black, 0.03); k.glass(0.02, 0.56, 0.54, 0.45, 1.1, -0.3); k.box(0.02, 0.05, 0.46, 0.5, 1.2, -0.3, S.violet); k.box(0.02, 0.05, 0.46, 0.5, 1, -0.3, S.blue); k.led(0.64, 1.35, 0.01, 0.08); k.box(0.52, 0.03, 0.17, -0.2, 0.8, -0.05, S.dark); chair(k, -0.1, 0.5, PI - 0.2);
    return [0.95, 1.25].map((y) => P(0.64, y, 0.01, (q) => { q.tor(0.13, 0.015, 0, 0, 0, S.blue); fan(q, 0.12, 7); }, spin('z', 12)));
  },
  gpu_rack: (k) => {
    base(k, 1.2, 1.5); rack(k, 2.2, 1, 1.2, 10); for (const x of [-0.53, 0.53]) k.box(0.05, 2.2, 0.08, x, 1.16, 0.56, S.steel); k.led(0, 2.22, 0.62, 0.5); k.pipe([[-0.35, 2.3, -0.3], [-0.35, 2.6, -0.3]], 0.05, S.copper); k.pipe([[0.35, 2.3, -0.3], [0.35, 2.6, -0.3]], 0.05, S.blue);
    return [chaser(0.8, 0.25, 2.1, 0.64), chaser(0.8, 0.25, 2.1, 0.64, 0, 0.83)];
  },
  compute_cluster: (k) => {
    base(k, 3.7, 3.7); for (const [x, z, r] of [[-1, -1, PI / 2], [-1, 1, PI / 2], [1, -1, -PI / 2], [1, 1, -PI / 2]] as const) k.at(x * 1.15, 0, z * 0.85, r, () => rack(k, 2, 1.4, 1, 8));
    k.box(3.4, 0.18, 0.3, 0, 2.4, 0.9, S.steel); k.box(3.4, 0.18, 0.3, 0, 2.4, -0.9, S.steel); k.box(0.3, 0.18, 2.1, 1.5, 2.4, 0, S.steel); k.box(0.3, 0.18, 2.1, -1.5, 2.4, 0, S.steel); k.box(0.9, 0.02, 3, 0, 0.13, 0, S.dimblue); k.glass(0.04, 1.9, 0.9, 0, 1.1, 1.7); k.led(0, 2.4, 1.06, 0.5);
    return [0, 0.5].map((ph) => P(0, 2.52, 0, (q) => q.rbox(0.35, 0.06, 0.35, 0, 0, 0, S.blue, 0.02), (o, t, e) => { const u = ((t * 0.35 * e + ph) % 1) * 4, s = Math.floor(u), f = u - s; const c = [[-1.5, 0.9], [1.5, 0.9], [1.5, -0.9], [-1.5, -0.9]]; const a = c[s % 4], b = c[(s + 1) % 4]; o.position.x = a[0] + (b[0] - a[0]) * f; o.position.z = a[1] + (b[1] - a[1]) * f; }));
  },
  neural_array: (k) => {
    base(k, 3.7, 3.7); const spots: [number, number, number][] = [[0, 0, 2.6], [1.15, 0, 1.9], [-1.15, 0, 1.9], [0.58, 1, 1.5], [-0.58, 1, 1.5], [0.58, -1, 2.2], [-0.58, -1, 2.2]];
    for (const [x, z, h] of spots) { k.cyl(0.5, 0.54, h, x, h / 2 + 0.1, z, S.dark, 6); k.cyl(0.4, 0.5, 0.1, x, h + 0.14, z, S.white, 6); for (let i = 0; i < 5; i++) k.cyl(0.515, 0.515, 0.02, x, 0.35 + (i * (h - 0.4)) / 5, z, i % 2 ? S.violet : S.dimblue, 6); } k.led(0, 0.3, 1.86, 0.4); k.screen(0.6, 0.4, 0, 1.1, 1.55, 0, -0.2); k.box(0.7, 0.5, 0.05, 0, 1.1, 1.52, S.black, -0.2);
    return spots.map(([x, z, h], i) => P(x, h + 0.24, z, (q) => q.cyl(0.24, 0.32, 0.08, 0, 0, 0, i % 2 ? S.blue : S.violet, 6), (o, t, e) => { const s = 0.5 + 0.5 * Math.max(0, Math.sin(t * 3 - i * 0.9)) * e; o.scale.set(s, 1 + s * 2, s); }));
  },
  supercomputer: (k) => {
    base(k, 5.7, 3.6); for (let i = -4; i <= 4; i++) { const a = i * 0.17; k.at(Math.sin(a) * 5.2, 0, -5.4 + Math.cos(a) * 5.2 - 0.6, a, () => { k.rbox(0.84, 2.6, 0.9, 0, 1.4, 0, i % 2 ? S.white : S.dark, 0.05); k.box(0.6, 2, 0.02, 0, 1.4, 0.455, S.black); for (let j = 0; j < 8; j++) k.box(0.5, 0.03, 0.01, 0, 0.6 + j * 0.23, 0.47, j % 3 ? S.blue : S.violet); }); }
    k.glass(1, 2.3, 0.1, 0, 1.3, 0.55); k.box(1.1, 0.16, 0.5, 0, 2.62, 0.4, S.steel); k.rbox(1.4, 0.4, 0.7, 0, 0.3, 0.7, S.steel, 0.05); k.led(0, 0.36, 1.06, 0.6); k.rbox(1, 0.9, 0.4, 1.7, 0.55, 1.2, S.white, 0.05, 0, -0.4); k.screen(0.7, 0.35, 1.64, 1.1, 1.3, -0.4, -0.5);
    return [0, 0.25, 0.5, 0.75].map((ph) => P(0, 1.3, 0.56, (q) => { for (let i = -3; i <= 3; i++) q.box(0.05, 0.3, 0.02, i * 0.13, Math.sin(i * 9) * 0.2, 0, S.blue); }, (o, t, e) => { o.position.y = 2.4 - ((t * 0.6 * e + ph) % 1) * 2; }));
  },
  quantum: (k) => {
    base(k, 3.6, 3.6); for (let i = 0; i < 4; i++) k.at(0, 0, 0, (i * PI) / 2 + PI / 4, () => { k.rbox(0.2, 3.1, 0.2, 1.75, 1.6, 0, S.white, 0.04); k.box(1.8, 0.16, 0.16, 0.9, 3.2, 0, S.white); }); k.cyl(0.9, 0.9, 0.3, 0, 3.2, 0, S.steel, 24); k.glassCyl(1.05, 2.4, 0, 1.6, 0, 32); k.cyl(1.1, 1.2, 0.3, 0, 0.25, 0, S.dark, 32); k.tor(1.06, 0.04, 0, 0.42, 0, S.violet, PI / 2); k.led(0, 0.28, 1.2, 0.4);
    return [P(0, 3, 0, (q) => { [0.72, 0.62, 0.5, 0.38, 0.26].forEach((r, i) => { q.cyl(r, r, 0.05, 0, -0.2 - i * 0.42, 0, S.gold, 28); for (let j = 0; j < 8; j++) { const a = (j / 8) * PI * 2; q.cyl(0.015, 0.015, 0.42, Math.cos(a) * r * 0.8, -0.4 - i * 0.42, Math.sin(a) * r * 0.8, S.gold, 6); } q.tor(r * 0.75, 0.018, 0, -0.32 - i * 0.42, 0, S.copper, PI / 2); }); q.cyl(0.14, 0.1, 0.3, 0, -2.2, 0, S.violet, 12); }, spin('y', 0.35)), P(0, 1.5, 0, (q) => { q.holo('ring', 1.25, 1.25, 1.25, 0, 0, 0, 0x8b5cf6, PI / 2); }, bob(0.7, 0.8, 1.6))];
  },

  research_desk: (k) => {
    k.rbox(1.5, 0.06, 0.7, 0, 0.75, 0.1, S.wood, 0.02); for (const x of [-0.68, 0.68]) k.cyl(0.03, 0.03, 0.74, x, 0.37, 0.1, S.steel, 8); k.rbox(1.7, 1, 0.05, 0, 1.25, -0.7, S.white, 0.02); k.screen(1.55, 0.85, 0, 1.25, -0.67); for (const x of [-0.75, 0.75]) k.box(0.05, 1.4, 0.05, x, 0.7, -0.74, S.steel);
    k.box(0.25, 0.03, 0.32, -0.3, 0.79, 0.15, S.white); k.box(0.22, 0.05, 0.3, -0.5, 0.8, 0.05, S.violet, 0, 0.4); k.box(0.2, 0.09, 0.26, 0.45, 0.82, 0, S.fabric, 0, -0.2); k.led(0.7, 0.8, 0.4, 0.05); chair(k, 0.1, 0.62, PI); k.cyl(0.08, 0.09, 0.03, 0.55, 0.79, 0.25, S.dark, 12);
    return [P(0.55, 0.8, 0.25, (q) => { q.pipe([[0, 0, 0], [0.05, 0.3, -0.05], [-0.15, 0.48, 0]], 0.012, S.steel); q.cone(0.09, 0.1, -0.17, 0.47, 0, S.amber); }, (o, t) => { o.rotation.y = Math.sin(t * 0.3) * 0.25; })];
  },
  ml_lab: (k) => {
    base(k, 3.7, 1.7); for (const x of [-1.25, 1.25]) { k.rbox(1, 0.85, 1.3, x, 0.52, 0, S.white, 0.05); k.box(0.94, 0.03, 1.24, x, 0.97, 0, S.dark); k.rbox(0.6, 0.4, 0.05, x, 1.3, -0.35, S.black, 0.02); k.screen(0.55, 0.34, x, 1.3, -0.32); k.cyl(0.05, 0.04, 0.16, x + 0.3, 1.06, 0.3, S.blue, 10); k.cyl(0.05, 0.04, 0.12, x + 0.15, 1.04, 0.35, S.green, 10); }
    k.cyl(0.6, 0.7, 0.6, 0, 0.4, 0, S.dark, 24); k.tor(0.58, 0.03, 0, 0.72, 0, S.blue, PI / 2); k.led(0, 0.35, 0.7);
    return [P(0, 1.2, 0, (q) => { for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) { const h = Math.exp(-(x * x + z * z) / 9) * 0.55 + 0.08 * Math.sin(x * 1.7) * Math.cos(z * 1.3); q.holo('box', 0.09, 0.05 + Math.abs(h), 0.09, x * 0.11, -0.3 + Math.abs(h) / 2, z * 0.11, h > 0.3 ? 0x8b5cf6 : 0x00d4ff); } }, spin('y', 0.4))];
  },
  robotics_lab: (k) => {
    base(k, 3.7, 3.7); k.box(3, 0.02, 0.15, 0, 0.13, 1.7, S.hazard); k.box(0.15, 0.02, 3.4, 1.7, 0.13, 0, S.hazard); k.cyl(0.5, 0.6, 0.4, -0.7, 0.3, -0.5, S.dark, 20); k.cyl(0.25, 0.3, 0.25, 1, 0.25, 0.7, S.dark, 16); k.rbox(1.2, 1.1, 0.5, 1, 0.65, -1.5, S.white, 0.05); k.screen(0.9, 0.5, 1, 1.35, -1.27, 0, -0.3); k.led(1, 0.9, -1.24); k.rbox(0.9, 0.5, 0.5, -1.2, 0.36, 1.3, S.panel, 0.04); k.box(0.3, 0.3, 0.3, -1.2, 0.76, 1.3, S.amber, 0, 0.4);
    const arm = (x: number, z: number, y: number, s: number, ph: number) => P(x, y, z, (q) => q.at(0, 0, 0, 0, () => { q.sph(0.25, 0, 0.1, 0, S.white, 14); q.rbox(0.22, 1.1, 0.26, 0, 0.6, 0, S.white, 0.05, 0.25); q.sph(0.17, 0, 1.12, 0.14, S.dark, 12); q.rbox(0.16, 0.9, 0.18, 0, 1.45, 0.42, S.white, 0.04, 0.9); q.sph(0.11, 0, 1.73, 0.78, S.dark, 10); q.box(0.04, 0.24, 0.04, -0.07, 1.68, 0.95, S.steel, 1.2); q.box(0.04, 0.24, 0.04, 0.07, 1.68, 0.95, S.steel, 1.2); q.box(0.05, 0.05, 0.05, 0, 1.75, 0.88, S.blue); }, 0, 0, s), (o, t, e) => { o.rotation.y = Math.sin(t * 0.9 + ph) * 0.9 * e; o.rotation.z = Math.sin(t * 2.4 + ph) * 0.14 * e; });
    return [arm(-0.7, -0.5, 0.5, 1, 0), arm(1, 0.7, 0.35, 0.5, 0.35)];
  },
  neural_lab: (k) => {
    base(k, 3.7, 3.7); k.cyl(0.8, 0.95, 0.35, 0, 0.28, 0, S.white, 6); k.tor(0.8, 0.035, 0, 0.47, 0, S.violet, PI / 2, 0, 0, PI * 2, 6); for (let i = 0; i < 3; i++) k.at(0, 0, 0, (i * PI * 2) / 3, () => { k.pipe([[0, 0.1, 1.7], [0, 2.4, 1.5], [0, 2.75, 0]], 0.06, S.white); k.rbox(0.9, 0.6, 0.35, 0, 1, 1.72, S.dark, 0.04, -0.4); k.screen(0.76, 0.46, 0, 1.08, 1.9, 0, -0.4); }); k.led(0, 0.25, 1.86, 0.3);
    const nodes = Array.from({ length: 16 }, (_, i) => { const y = 1 - (i / 15) * 2, r = Math.sqrt(1 - y * y), a = i * 2.4; return [Math.cos(a) * r, y, Math.sin(a) * r] as [number, number, number]; });
    return [P(0, 1.55, 0, (q) => { nodes.forEach((n, i) => { q.sph(0.07, n[0] * 0.8, n[1] * 0.8, n[2] * 0.8, i % 3 ? S.blue : S.violet, 8); nodes.forEach((m, j) => { if (j > i && Math.hypot(n[0] - m[0], n[1] - m[1], n[2] - m[2]) < 0.75) q.pipe([[n[0] * 0.8, n[1] * 0.8, n[2] * 0.8], [m[0] * 0.8, m[1] * 0.8, m[2] * 0.8]], 0.012, S.dimblue, 5); }); }); }, both(spin('y', 0.5), (o, t, e) => o.scale.setScalar(1 + Math.sin(t * 1.4) * 0.07 * e)))];
  },
  autonomous_research: (k) => {
    base(k, 5.7, 3.7); for (const x of [-1.8, 0, 1.8]) { k.rbox(1.6, 0.9, 1.5, x, 0.55, -0.5, S.white, 0.06); k.glass(1.5, 1, 1.4, x, 1.5, -0.5); k.box(1.56, 0.1, 1.46, x, 2.05, -0.5, S.dark); k.box(1.2, 0.03, 0.2, x, 2.0, -0.5, S.lamp); for (const s of [-0.32, 0.32]) k.tor(0.17, 0.03, x + s, 1.4, 0.21, S.steel); k.cyl(0.1, 0.1, 0.3, x + 0.4, 1.15, -0.7, S.green, 10); k.cyl(0.08, 0.08, 0.2, x - 0.4, 1.1, -0.8, S.violet, 10); }
    k.rbox(4.6, 0.7, 0.4, 0, 0.45, 1.4, S.dark, 0.05); k.screen(4, 0.35, 0, 0.95, 1.42, 0, -0.8); k.led(0, 0.5, 1.61, 0.6);
    return [-1.8, 0, 1.8].flatMap((x, i) => [-0.32, 0.32].map((s, j) => P(x + s, 1.4, -0.05, (q) => { q.cyl(0.08, 0.13, 0.5, 0, 0, -0.1, S.rubber, 10, PI / 2); q.sph(0.09, 0, 0, -0.38, S.rubber, 8); }, (o, t, e) => { o.rotation.x = Math.sin(t * 1.7 + i + j * 2) * 0.35 * e; o.rotation.y = Math.cos(t * 1.2 + i * 2 + j) * 0.3 * e; })));
  },
  agi_lab: (k) => {
    base(k, 5.7, 5.7); k.cyl(1.2, 1.4, 0.25, 0, 0.24, 0, S.white, 32); chair(k, 0, 0, 0); k.at(0, 0.36, 0, 0, () => chair(k, 0, 0, 0));
    for (let i = 0; i < 8; i++) k.at(0, 0, 0, (i / 8) * PI * 2, () => { k.rbox(1.1, 1.8, 0.35, 0, 1, 2.45, S.dark, 0.05); k.box(0.9, 1.4, 0.02, 0, 1.1, 2.265, S.black); k.at(0, 0, 0, PI, () => k.screen(0.8, 0.9, 0, 1.3, -2.25)); k.sph(0.12, 0, 2.1, 2.4, S.white, 12); k.sph(0.06, 0, 2.1, 2.3, S.blue, 8); }); k.led(0, 0.3, 2.84, 0.8);
    return [1.5, 1.75, 2].map((r, i) => P(0, 2.7, 0, (q) => { q.tor(r, 0.05, 0, 0, 0, i === 1 ? S.violet : S.white, PI / 2, 0, 0, PI * 2, 48); for (let j = 0; j < 6; j++) { const a = (j / 6) * PI * 2; q.sph(0.09, Math.cos(a) * r, 0, Math.sin(a) * r, S.blue, 8); } }, (o, t, e) => { o.rotation.set(Math.sin(t * 0.5 + i) * 0.35 * e, t * (0.4 + i * 0.2) * (i % 2 ? -1 : 1) * e, 0); }));
  },

  basic_generator: (k) => {
    base(k, 1.7, 1.5); k.rbox(1.1, 0.8, 0.8, -0.1, 0.58, -0.1, [0xd08a1e, 0.45, 0.2, 0], 0.06); k.cyl(0.3, 0.3, 0.7, -0.1, 1.08, -0.1, S.steel, 18, 0, PI / 2); k.pipe([[-0.5, 1.1, -0.35], [-0.5, 1.5, -0.35]], 0.07, S.steel); k.rbox(0.4, 0.4, 0.1, -0.35, 0.65, 0.34, S.dark, 0.03); k.screen(0.3, 0.2, -0.35, 0.7, 0.395); k.led(-0.35, 0.52, 0.4); for (let i = 0; i < 5; i++) k.box(0.03, 0.5, 0.02, 0.05 + i * 0.09, 0.58, 0.31, S.black);
    return [P(0.62, 0.72, -0.1, (q) => { q.cyl(0.46, 0.46, 0.09, 0, 0, 0, S.dark, 28, 0, PI / 2); q.tor(0.45, 0.04, 0, 0, 0, S.steel, 0, PI / 2); for (let i = 0; i < 4; i++) q.at(0.05, 0, 0, 0, () => q.box(0.03, 0.14, 0.14, 0, 0.28, 0, S.amber), (i * PI) / 2); }, spin('x', 7))];
  },
  solar_array: (k) => {
    base(k, 3.6, 1.4, 0.1); for (const x of [-1.1, 1.1]) k.cyl(0.07, 0.1, 1.3, x, 0.7, 0, S.steel, 10); k.rbox(0.6, 0.6, 0.5, 0, 0.4, 0, S.white, 0.04); k.screen(0.4, 0.25, 0, 0.45, 0.255); k.led(0, 0.2, 0.26);
    return [-0.95, 0.95].map((x, i) => P(x, 1.45, 0, (q) => { q.rbox(1.7, 0.06, 1.3, 0, 0, 0, S.steel, 0.02); for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) q.box(0.38, 0.02, 0.38, -0.61 + a * 0.41, 0.04, -0.41 + b * 0.41, [0x0a2a6a, 0.12, 0.7, 0.12]); }, (o, t) => { o.rotation.x = 0.5 + Math.sin(t * 0.15 + i * 0.4) * 0.28; }));
  },
  power_station: (k) => {
    base(k, 3.7, 3.6); for (const x of [-0.95, 0.95]) { k.rbox(1.4, 1.3, 1.8, x, 0.78, -0.3, S.grey, 0.06); for (let i = 0; i < 6; i++) k.box(0.06, 1, 0.24, x - 0.5 + i * 0.2, 0.75, 0.7, S.steel); for (const z of [-0.9, -0.3, 0.3]) { for (let j = 0; j < 4; j++) k.cyl(0.14, 0.17, 0.09, x, 1.5 + j * 0.13, z, S.ceramic, 14); k.sph(0.09, x, 2.08, z, S.copper, 10); } k.box(0.05, 0.05, 1.3, x, 2.12, -0.3, S.copper); }
    k.rbox(1.6, 0.9, 0.4, 0, 0.55, 1.5, S.white, 0.05); k.screen(0.9, 0.35, -0.2, 1.05, 1.6, 0, -0.5); k.led(0.5, 0.75, 1.71, 0.2); k.box(3.5, 0.02, 0.14, 0, 0.13, 1.72, S.hazard);
    return [0, 1].map((i) => P(0, 2.1, -0.9 + i * 1.2, (q) => { let y = 0; for (let j = 0; j < 7; j++) { const ny = Math.sin(j * 5 + i * 3) * 0.13; q.pipe([[-0.95 + j * 0.27, y, 0], [-0.95 + (j + 1) * 0.27, j === 6 ? 0 : ny, Math.cos(j * 3) * 0.06]], 0.014, S.lamp, 4); y = ny; } }, (o, t, e) => { o.visible = e > 0.2 && Math.sin(t * 23 + i * 7) * Math.sin(t * 5.7 + i) > 0.55; o.scale.y = Math.sin(t * 60) > 0 ? 1 : -1; }));
  },
  energy_reactor: (k) => {
    base(k, 3.7, 3.7); k.cyl(1.2, 1.45, 0.6, 0, 0.4, 0, S.white, 8); k.cyl(1.25, 1.05, 0.5, 0, 2.85, 0, S.white, 8); k.glassCyl(0.75, 1.9, 0, 1.65, 0, 28); k.cyl(0.2, 0.2, 1.9, 0, 1.65, 0, S.blue, 14); for (let i = 0; i < 4; i++) k.at(0, 0, 0, (i * PI) / 2 + PI / 4, () => { k.rbox(0.24, 2.2, 0.35, 1.15, 1.6, 0, S.dark, 0.04); k.pipe([[1.7, 0.1, 0], [1.7, 0.8, 0], [1.25, 0.8, 0]], 0.09, S.copper); }); k.screen(0.7, 0.35, 0, 0.45, 1.38, 0, -0.1); k.led(0, 0.68, 1.3, 0.3);
    return [0, 0.33, 0.66].map((ph) => P(0, 1.6, 0, (q) => { q.tor(0.52, 0.055, 0, 0, 0, S.blue, PI / 2); q.tor(0.6, 0.03, 0, 0, 0, S.lamp, PI / 2); }, (o, t, e) => { const u = (t * 0.7 * e + ph) % 1; o.position.y = 0.8 + u * 1.7; o.scale.setScalar(0.7 + Math.sin(u * PI) * 0.35); }));
  },
  fusion_reactor: (k) => {
    base(k, 5.7, 5.7); k.cyl(0.5, 0.7, 2.6, 0, 1.4, 0, S.steel, 20); for (let i = 0; i < 5; i++) k.tor(0.6, 0.06, 0, 0.6 + i * 0.45, 0, S.copper, PI / 2); for (let i = 0; i < 12; i++) k.at(0, 1.45, 0, (i / 12) * PI * 2, () => { k.tor(0.78, 0.1, 1.85, 0, 0, i % 2 ? S.white : S.dark, 0, 0, 0, PI * 2, 20); k.rbox(0.35, 1, 0.3, 2.4, -0.85, 0, S.dark, 0.04); });
    k.rbox(1.2, 0.95, 0.5, 0, 0.6, 2.55, S.white, 0.05); k.screen(0.9, 0.4, 0, 1.15, 2.62, 0, -0.5); k.led(0, 0.8, 2.81, 0.4);
    return [P(0, 1.45, 0, (q) => { q.tor(1.85, 0.3, 0, 0, 0, [0x7a3cff, 0.4, 0, 1.6], PI / 2, 0, 0, PI * 2, 48); q.tor(1.85, 0.14, 0, 0, 0, [0xffd0ff, 0.4, 0, 3], PI / 2, 0, 0, PI * 2, 48); }, (o, t, e) => { o.scale.set(1, 0.7 + 0.12 * Math.sin(t * 11) * e, 1); o.visible = e > 0.05; }), P(0, 1.45, 0, (q) => { for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; q.sph(0.16, Math.cos(a) * 1.85, 0, Math.sin(a) * 1.85, S.lamp, 10); } }, spin('y', 6))];
  },

  cooling_fan: (k) => {
    base(k, 1.4, 1); k.box(0.1, 1.5, 0.14, -0.72, 0.85, 0, S.steel); k.box(0.1, 1.5, 0.14, 0.72, 0.85, 0, S.steel); k.tor(0.62, 0.09, 0, 1.12, 0, S.white, 0, 0, 0, PI * 2, 36); k.tor(0.62, 0.05, 0, 1.12, 0.14, S.steel); for (let i = 0; i < 6; i++) k.at(0, 1.12, 0.17, 0, () => k.box(0.012, 1.24, 0.012, 0, 0, 0, S.steel), 0, (i * PI) / 6); k.led(0, 0.2, 0.44);
    return [P(0, 1.12, 0, (q) => fan(q, 0.56, 5), spin('z', 14))];
  },
  industrial_ac: (k) => {
    base(k, 1.6, 1.5); k.rbox(1.35, 2.1, 1.2, 0, 1.18, 0, S.white, 0.07); k.box(1.1, 0.75, 0.02, 0, 0.6, 0.605, S.black); k.screen(0.4, 0.2, 0.3, 2, 0.61); k.led(-0.35, 2, 0.61, 0.2); k.pipe([[0.5, 2.2, -0.4], [0.5, 2.55, -0.4], [0.5, 2.55, -0.72]], 0.08, S.steel);
    const v = Array.from({ length: 6 }, (_, i) => P(0, 0.3 + i * 0.12, 0.62, (q) => q.box(1.06, 0.015, 0.1, 0, 0, 0, S.steel), (o, t, e) => { o.rotation.x = Math.sin(t * 0.8) * 0.7 * e; }));
    return [...v, ...[-0.32, 0.32].map((x) => P(x, 1.42, 0.62, (q) => { q.tor(0.27, 0.03, 0, 0, 0, S.dark); q.cyl(0.26, 0.26, 0.01, 0, 0, -0.02, S.black, 24, PI / 2); fan(q, 0.24, 6); }, spin('z', 11)))];
  },
  liquid_cooling: (k) => {
    base(k, 3.7, 1.6); for (const x of [-1.25, -0.5]) { k.glassCyl(0.32, 1.5, x, 1, 0); k.cyl(0.22, 0.22, 1.4, x, 1, 0, [0x00a8d8, 0.15, 0, 0.7], 18); k.cyl(0.36, 0.36, 0.14, x, 0.24, 0, S.steel, 20); k.cyl(0.36, 0.36, 0.14, x, 1.8, 0, S.steel, 20); } k.rbox(1.7, 0.9, 1.1, 0.9, 0.58, 0, S.dark, 0.05); k.pipe([[-1.25, 1.88, 0], [-1.25, 2.1, 0], [1.4, 2.1, 0], [1.4, 1, 0]], 0.07, S.copper); k.pipe([[-0.5, 0.3, 0.45], [0.2, 0.3, 0.45]], 0.07, S.blue); k.screen(0.6, 0.3, 0.9, 0.6, 0.56); k.led(1.4, 0.6, 0.56);
    return [0.6, 1.15].map((x, i) => P(x, 1.3, 0, (q) => { q.cyl(0.05, 0.05, 0.7, 0, -0.1, 0, S.steel, 10); q.cyl(0.18, 0.18, 0.16, 0, 0.25, 0, S.white, 16); }, (o, t, e) => { o.position.y = 1.32 + Math.sin(t * 5 + i * PI) * 0.2 * e; }));
  },
  immersion_cooling: (k) => {
    base(k, 5.7, 3.7); for (const x of [-1.4, 1.4]) { k.rbox(2.5, 0.15, 2.8, x, 0.2, 0, S.steel, 0.04); for (const [w, d, dx, dz] of [[2.5, 0.12, 0, 1.35], [2.5, 0.12, 0, -1.35], [0.12, 2.8, 1.2, 0], [0.12, 2.8, -1.2, 0]] as const) k.rbox(w, 0.95, d, x + dx, 0.65, dz, S.white, 0.04); k.box(2.3, 0.02, 2.6, x, 0.98, 0, [0x00c8b8, 0.06, 0, 0.55]); for (let i = 0; i < 6; i++) { k.box(0.06, 0.8, 2, x - 0.85 + i * 0.34, 0.75, 0, S.dark); k.box(0.07, 0.04, 1.8, x - 0.85 + i * 0.34, 1.17, 0, i % 2 ? S.blue : S.green); } }
    k.rbox(0.5, 1.6, 0.9, 0, 0.9, -1.1, S.dark, 0.05); k.pipe([[0, 1.7, -1.1], [0, 1.85, -0.2], [0, 1.85, 1], [0, 0.4, 1.2]], 0.09, S.copper); k.screen(0.36, 0.5, 0, 1.25, -0.64); k.led(0, 0.6, 1.5, 0.1); 
    return Array.from({ length: 10 }, (_, i) => P((i % 2 ? 1.4 : -1.4) + Math.sin(i * 7) * 0.9, 0.98, Math.cos(i * 5) * 1.1, (q) => q.sph(0.05, 0, 0, 0, S.lamp, 8), (o, t, e) => { const u = (t * (0.7 + (i % 3) * 0.2) + i * 0.37) % 1; o.position.y = 0.96 + u * 0.1; o.scale.setScalar(Math.max(0.01, (1 - u) * e)); }));
  },
  cryo_array: (k) => {
    base(k, 5.7, 3.7); for (let i = 0; i < 6; i++) { const x = -2 + (i % 3) * 2, z = i < 3 ? -0.85 : 0.85; k.cyl(0.62, 0.62, 1.9, x, 1.15, z, S.white, 24); k.sph(0.62, x, 2.1, z, S.white, 20, 0.6); k.cyl(0.64, 0.64, 0.08, x, 0.7, z, S.steel, 24); k.cyl(0.64, 0.64, 0.08, x, 1.6, z, S.steel, 24); k.cyl(0.1, 0.1, 0.3, x, 2.55, z, S.copper, 10); k.box(0.12, 0.8, 0.02, x, 1.15, z + 0.625, S.blue); } k.pipe([[-2, 2.7, -0.85], [2, 2.7, -0.85], [2, 2.7, 0.85], [-2, 2.7, 0.85]], 0.08, S.copper); k.screen(0.5, 0.3, -1, 1, 1.5); k.box(0.6, 0.4, 0.04, -1, 1, 1.47, S.black); k.led(1, 1, 1.5, 0.3); k.cyl(0.03, 0.03, 0.9, -1, 0.5, 1.45, S.steel, 6);
    return Array.from({ length: 6 }, (_, i) => P(-2 + (i % 3) * 2, 0.2, i < 3 ? -0.85 : 0.85, (q) => { q.holo('sphere', 1, 0.18, 1, 0, 0, 0, 0x3a6a80); }, (o, t, e) => { const u = (t * 0.18 + i * 0.23) % 1; const s = (0.6 + u * 0.9) * Math.min(1, e + 0.01); o.scale.set(s, 1 - u * 0.7, s); }));
  },

  maintenance_robot: (k) => { base(k, 1.4, 1.4); k.rbox(1.1, 0.9, 0.2, 0, 0.55, -0.55, S.dark, 0.04); k.led(0, 0.85, -0.44, 0.4); k.box(0.7, 0.02, 0.7, 0, 0.13, 0.05, S.hazard); return []; },
  research_assistant: (k) => { base(k, 1.2, 1.2); k.cyl(0.42, 0.45, 0.06, 0, 0.14, 0, S.blue, 24); k.rbox(0.5, 1.5, 0.12, 0, 0.8, -0.5, S.dark, 0.04); k.led(0, 1.4, -0.43, 0.2); return []; },
  delivery_robot: (k) => { base(k, 1.6, 1.4); k.rbox(1.3, 0.7, 0.3, 0, 0.45, -0.5, S.white, 0.05); for (const x of [-0.4, 0, 0.4]) k.rbox(0.3, 0.28, 0.26, x, 0.95, -0.5, x ? S.wood : [0x9a6a3a, 0.8, 0, 0], 0.02); k.led(0, 0.5, -0.34, 0.4); return []; },
  repair_station: (k) => {
    base(k, 3.7, 1.7); for (const x of [-1.7, 1.7]) { k.rbox(0.2, 2.1, 0.25, x, 1.15, -0.5, S.hazard, 0.03); k.rbox(0.2, 2.1, 0.25, x, 1.15, 0.5, S.hazard, 0.03); k.box(0.2, 0.2, 1.3, x, 2.2, 0, S.white); } k.box(3.6, 0.14, 0.14, 0, 2.25, 0.4, S.steel); k.box(3.6, 0.14, 0.14, 0, 2.25, -0.4, S.steel); k.rbox(2.4, 0.6, 1.1, 0, 0.4, 0, S.dark, 0.05); k.box(2.3, 0.02, 1, 0, 0.71, 0, S.grate); k.led(0, 0.45, 0.56, 0.4); k.screen(0.4, 0.3, 1.45, 1.2, 0.64);
    return [P(0, 2.1, 0, (q) => { q.rbox(0.7, 0.25, 1, 0, 0, 0, S.white, 0.04); q.cyl(0.05, 0.05, 0.7, -0.2, -0.4, 0.2, S.steel, 8); q.cone(0.06, 0.16, -0.2, -0.8, 0.2, S.blue, 10, PI); q.cyl(0.05, 0.05, 0.5, 0.2, -0.35, -0.2, S.steel, 8); q.cyl(0.12, 0.12, 0.05, 0.2, -0.6, -0.2, S.steel, 14); }, (o, t, e) => { o.position.x = Math.sin(t * 0.8) * 1.05 * e; }), P(0, 0.9, 0, (q) => { q.cyl(0.32, 0.32, 0.06, 0, 0, 0, S.steel, 6); for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; q.box(0.1, 0.12, 0.1, Math.cos(a) * 0.24, 0.08, Math.sin(a) * 0.24, i % 2 ? S.amber : S.copper); } }, spin('y', 0.8))];
  },
  facility_manager: (k) => {
    base(k, 3.6, 3.6); k.cyl(0.55, 0.9, 0.8, 0, 0.5, 0, S.dark, 8); k.cyl(0.4, 0.5, 1.7, 0, 1.7, 0, S.white, 8); k.cyl(0.65, 0.4, 0.35, 0, 2.75, 0, S.dark, 8); for (let i = 0; i < 4; i++) k.at(0, 0, 0, (i * PI) / 2, () => { k.rbox(1.2, 0.8, 0.12, 0, 0.75, 1.5, S.dark, 0.04, -0.35); k.screen(1.05, 0.62, 0, 0.78, 1.57, 0, -0.35); k.pipe([[0, 0.3, 0.7], [0, 0.3, 1.4]], 0.05, S.steel); }); k.led(0, 0.25, 1.8, 0.4);
    return Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * PI * 2 * 2, y = 1.05 + i * 0.17; return P(Math.sin(a) * 0.46, y, Math.cos(a) * 0.46, (q) => { q.sph(0.13, 0, 0, 0, S.white, 14); q.sph(0.07, 0, 0, 0.085, S.violet, 10); q.sph(0.03, 0, 0, 0.145, S.black, 8); }, (o, t, e) => { o.rotation.y = a + Math.sin(t * 0.7 + i * 1.3) * 0.7 * e; o.rotation.x = Math.cos(t * 0.9 + i) * 0.3 * e; }); });
  },

  ai_core: (k) => {
    k.cyl(1.55, 1.8, 0.3, 0, 0.15, 0, S.dark, 40); k.tor(1.6, 0.03, 0, 0.31, 0, S.blue, PI / 2, 0, 0, PI * 2, 56); k.cyl(1.05, 1.35, 0.35, 0, 0.47, 0, S.white, 40); k.cyl(0.5, 0.95, 0.35, 0, 0.8, 0, S.dark, 40);
    for (let i = 0; i < 3; i++) k.at(0, 0, 0, (i * PI * 2) / 3 + PI / 3, () => { k.rbox(0.34, 2.6, 0.26, 1.45, 1.6, 0, S.white, 0.07, 0, 0, 0.1); k.box(0.02, 2, 0.05, 1.24, 1.6, 0, S.blue, 0, 0, 0.1); k.rbox(1.35, 0.24, 0.24, 0.72, 3.05, 0, S.white, 0.06, 0, 0, -0.18); });
    k.cyl(0.75, 0.42, 0.4, 0, 3.32, 0, S.dark, 40); k.tor(0.6, 0.04, 0, 3.12, 0, S.blue, PI / 2); k.at(0, 0, 0, 0, () => { k.rbox(0.9, 0.7, 0.3, 0, 0.75, 1.72, S.dark, 0.04, -0.55); k.screen(0.78, 0.5, 0, 0.86, 1.86, 0, -0.55); }); k.led(0, 0.4, 1.72, 0.3); k.glassCyl(1.08, 1.95, 0, 2, 0, 40);
    const net = Array.from({ length: 26 }, (_, i) => { const y = 1 - (i / 25) * 2, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r] as [number, number, number]; });
    return [
      P(0, 2, 0, (q) => { net.forEach((n, i) => { q.sph(0.042, n[0] * 0.62, n[1] * 0.62, n[2] * 0.62, i % 4 ? S.blue : S.violet, 8); net.forEach((m, j) => { if (j > i && Math.hypot(n[0] - m[0], n[1] - m[1], n[2] - m[2]) < 0.62) q.pipe([[n[0] * 0.62, n[1] * 0.62, n[2] * 0.62], [m[0] * 0.62, m[1] * 0.62, m[2] * 0.62]], 0.008, S.dimblue, 4); }); }); }, both(spin('y', 0.45), (o, t) => o.scale.setScalar(1 + Math.sin(t * 1.1) * 0.05))),
      P(0, 2, 0, (q) => { q.ico(0.24, 0, 0, 0, S.lamp, 1); q.holo('sphere', 0.36, 0.36, 0.36, 0, 0, 0, 0x00d4ff); }, both(spin('y', -0.8), (o, t) => o.scale.setScalar(0.9 + Math.sin(t * 2.2) * 0.14))),
      ...[0.82, 0.92, 1.01].map((r, i) => P(0, 2, 0, (q) => { q.tor(r, 0.022, 0, 0, 0, i === 1 ? S.violet : S.steel, 0, 0, 0, PI * 2, 48); q.rbox(0.14, 0.09, 0.09, r, 0, 0, S.white, 0.02); q.rbox(0.14, 0.09, 0.09, -r, 0, 0, S.white, 0.02); }, (o, t, e) => { o.rotation.set(t * (0.3 + i * 0.17) * e, t * (0.5 - i * 0.3) * e, 0); })),
    ];
  },
  memory_bank: (k) => {
    base(k, 1.5, 1.5); k.cyl(0.62, 0.7, 0.4, 0, 0.3, 0, S.white, 6); k.cyl(0.7, 0.62, 0.3, 0, 2.25, 0, S.white, 6); for (let i = 0; i < 3; i++) k.at(0, 0, 0, (i * PI * 2) / 3, () => k.box(0.07, 1.7, 0.07, 0.62, 1.3, 0, S.dark)); k.cyl(0.08, 0.08, 1.7, 0, 1.3, 0, S.violet, 10); k.led(0, 0.35, 0.63);
    return [0, 1, 2, 3].map((r) => P(0, 0.72 + r * 0.4, 0, (q) => { for (let i = 0; i < 6; i++) q.at(0, 0, 0, (i / 6) * PI * 2, () => q.rbox(0.03, 0.3, 0.26, 0.05, 0, 0.36, i % 2 ? [0x6a4cff, 0.1, 0.1, 0.5] : [0x3aa0d8, 0.1, 0.1, 0.35], 0.01)); }, (o, t, e) => { const s = Math.floor(t * 0.5 + r * 0.37), f = Math.min(1, ((t * 0.5 + r * 0.37) % 1) * 3); o.rotation.y = (s + f * f * (3 - 2 * f)) * (PI / 3) * (r % 2 ? -1 : 1) * Math.ceil(e); }));
  },
  neural_interface: (k) => {
    base(k, 1.5, 1.8); k.cyl(0.35, 0.45, 0.3, 0, 0.27, 0.1, S.dark, 16); k.rbox(0.6, 0.14, 0.7, 0, 0.55, 0.25, S.white, 0.05); k.rbox(0.58, 0.95, 0.13, 0, 1, -0.28, S.white, 0.05, -0.45); k.rbox(0.36, 0.25, 0.12, 0, 1.48, -0.52, S.fabric, 0.05, -0.45); k.rbox(0.54, 0.1, 0.5, 0, 0.36, 0.72, S.white, 0.04, 0.6); for (const x of [-0.38, 0.38]) k.rbox(0.1, 0.08, 0.5, x, 0.82, 0.15, S.dark, 0.03); k.pipe([[0, 0.2, -0.75], [0, 2.1, -0.75], [0, 2.15, -0.45]], 0.05, S.steel); k.led(0, 0.2, 0.91);
    return [P(0, 1.9, -0.45, (q) => { q.tor(0.26, 0.035, 0, 0, 0, S.white, PI / 2); for (let i = 0; i < 9; i++) { const a = (i / 9) * PI * 2; q.box(0.02, 0.16, 0.02, Math.cos(a) * 0.26, -0.1, Math.sin(a) * 0.26, i % 3 ? S.blue : S.violet); } }, both(spin('y', 0.9), bob(0.07, 1.3, 1.9)))];
  },
  training_chamber: (k) => {
    base(k, 3.7, 3.7); for (const x of [-1.6, 1.6]) for (const z of [-1.6, 1.6]) k.rbox(0.2, 2.7, 0.2, x, 1.45, z, S.white, 0.04); k.rbox(3.5, 0.2, 3.5, 0, 2.85, 0, S.white, 0.05); k.box(2.6, 0.02, 2.6, 0, 2.74, 0, S.lamp); k.glass(3, 2.5, 0.04, 0, 1.45, -1.6); k.glass(0.04, 2.5, 3, -1.6, 1.45, 0); k.glass(0.04, 2.5, 3, 1.6, 1.45, 0); k.box(3, 0.02, 3, 0, 0.13, 0, S.digital); k.screen(1, 0.25, 0, 2.6, 1.65); k.led(0, 0.3, 1.86, 0.4);
    return [P(0, 0.15, 0, (q) => { q.holo('sphere', 0.17, 0.2, 0.17, 0, 1.45, 0, 0x00ffa3); q.holo('cyl', 0.2, 0.55, 0.15, 0, 0.95, 0, 0x00ffa3); q.holo('cyl', 0.07, 0.6, 0.07, -0.1, 0.32, 0, 0x00ffa3); q.holo('cyl', 0.07, 0.6, 0.07, 0.1, 0.32, 0, 0x00ffa3); }, (o, t, e) => { o.position.x = Math.sin(t * 0.9) * 0.9 * e; o.position.y = 0.15 + Math.abs(Math.sin(t * 3.6)) * 0.3 * e; o.rotation.y = Math.cos(t * 0.9) > 0 ? PI / 2 : -PI / 2; }), P(0.9, 0.5, 0.4, (q) => q.holo('box', 0.4, 0.4, 0.4, 0, 0, 0, 0x00d4ff), spin('y', 0.8)), P(-0.9, 0.9, -0.5, (q) => q.holo('box', 0.4, 0.4, 0.4, 0, 0, 0, 0x8b5cf6), both(spin('y', -0.8), bob(0.3, 1, 0.9)))];
  },
  simulation_chamber: (k) => {
    base(k, 5.7, 3.7); k.rbox(5, 0.8, 3, 0, 0.5, 0, S.dark, 0.06); k.glass(4.7, 1.6, 2.7, 0, 1.75, 0); k.rbox(5, 0.12, 3, 0, 2.6, 0, S.white, 0.04); for (const x of [-2.35, 2.35]) for (const z of [-1.35, 1.35]) k.box(0.08, 1.7, 0.08, x, 1.75, z, S.white); k.box(4.2, 0.04, 2.3, 0, 0.93, 0, S.floor); k.box(4.2, 0.5, 0.05, 0, 1.17, -1.15, S.white); k.box(0.05, 0.5, 2.3, -2.1, 1.17, 0, S.white); for (let i = 0; i < 9; i++) k.box(0.2, 0.24 + (i % 3) * 0.1, 0.2, -1.6 + (i % 5) * 0.75, 1.07 + (i % 3) * 0.05, -0.7 + Math.floor(i / 5) * 1.1, i % 2 ? S.dark : S.white); k.box(3.6, 0.03, 0.4, 0, 2.52, 0, S.lamp); k.led(0, 0.6, 1.51, 0.5); k.screen(1.4, 0.4, 0, 0.5, 1.52);
    return [P(0, 1.02, 0, (q) => { q.cyl(0.035, 0.045, 0.14, 0, 0, 0, S.blue, 8); q.sph(0.035, 0, 0.1, 0, S.lamp, 8); }, (o, t, e) => { o.position.x = Math.sin(t * 0.4) * 1.5 * e; o.position.z = Math.sin(t * 0.8) * 0.4 + 0.3; }), P(0.2, 1.25, -0.1, (q) => { q.tor(0.16, 0.015, 0, 0, 0, S.violet, PI / 2); q.ico(0.07, 0, 0, 0, S.lamp); }, spin('x', 1))];
  },
  consciousness_matrix: (k) => {
    base(k, 5.7, 5.7); k.cyl(2, 2.4, 0.3, 0, 0.27, 0, S.dark, 6); k.cyl(1.2, 1.7, 0.4, 0, 0.6, 0, S.white, 6); for (let i = 0; i < 6; i++) k.at(0, 0, 0, (i / 6) * PI * 2, () => { k.rbox(0.24, 3.4, 0.4, 2.45, 1.8, 0, S.dark, 0.05, 0, 0, 0.16); k.box(0.02, 2.9, 0.12, 2.3, 1.8, 0, i % 2 ? S.violet : S.blue, 0, 0, 0.16); }); k.led(0, 0.3, 2.84, 0.6);
    return [1.6, 1.25, 0.9].map((r, i) => P(0, 2.2, 0, (q) => { q.holo('ico', r, r, r, 0, 0, 0, [0x00d4ff, 0x8b5cf6, 0xff1744][i]); q.tor(r * 0.95, 0.02, 0, 0, 0, i % 2 ? S.violet : S.blue); }, (o, t, e) => { o.rotation.set(t * 0.2 * (i + 1) * e, t * 0.33 * (i % 2 ? -1 : 1) * e, 0); })).concat([P(0, 2.2, 0, (q) => q.sph(0.4, 0, 0, 0, S.lamp, 20), (o, t) => o.scale.setScalar(0.85 + Math.sin(t * 1.3) * 0.18))]);
  },
};

interface Template { solid: THREE.BufferGeometry | null; screen: THREE.BufferGeometry | null; glass: THREE.BufferGeometry | null; holo: THREE.BufferGeometry | null; led: THREE.BufferGeometry | null; parts: { at: [number, number, number]; geos: [THREE.BufferGeometry, 'solid' | 'holo'][]; anim: Anim }[] }
const templates = new Map<string, Template>();
function template(type: string): Template {
  let t = templates.get(type);
  if (t) return t;
  const k = new Kit();
  const parts = MODELS[type](k).map((p) => {
    const q = new Kit();
    p.build(q);
    const geos: [THREE.BufferGeometry, 'solid' | 'holo'][] = [];
    const s = q.weld('solid'), h = q.weld('holo');
    if (s) geos.push([s, 'solid']);
    if (h) geos.push([h, 'holo']);
    return { at: p.at, geos, anim: p.anim };
  });
  t = { solid: k.weld('solid'), screen: k.weld('screen'), glass: k.weld('glass'), holo: k.weld('holo'), led: k.weld('led'), parts };
  templates.set(type, t);
  return t;
}

const pipGeo = new THREE.BoxGeometry(0.1, 0.05, 0.03);

/** One machine in the world. Geometry is shared between copies, so forty racks cost forty transforms. */
export class MachineView {
  group = new THREE.Group();
  private parts: { o: THREE.Object3D; anim: Anim }[] = [];
  private led: THREE.Mesh | null = null;
  private solid: THREE.Mesh | null = null;
  private pips = new THREE.Group();
  private level = 0;
  private detail = true;
  eff = 1;
  constructor(public type: string, skin = 0) {
    const t = template(type);
    const add = (g: THREE.BufferGeometry | null, m: THREE.Material, shadow = false) => { if (!g) return null; const x = new THREE.Mesh(g, m); x.castShadow = shadow; x.receiveShadow = shadow; this.group.add(x); return x; };
    this.solid = add(t.solid, MAT.skins[skin] ?? MAT.uber, true);
    add(t.screen, MAT.screen); add(t.glass, MAT.glass); add(t.holo, MAT.holo);
    this.led = add(t.led, MAT.led.ok);
    for (const p of t.parts) {
      const o = new THREE.Group();
      o.position.set(...p.at);
      for (const [g, l] of p.geos) { const x = new THREE.Mesh(g, l === 'solid' ? MAT.uber : MAT.holo); x.castShadow = l === 'solid'; o.add(x); }
      this.group.add(o);
      this.parts.push({ o, anim: p.anim });
    }
    this.group.add(this.pips);
  }
  setSkin(i: number) { if (this.solid) this.solid.material = MAT.skins[i] ?? MAT.uber; }
  setLevel(n: number) {
    if (n === this.level) return;
    this.level = n;
    this.pips.clear();
    const d = MACHINES[this.type].size[1];
    for (let i = 1; i < n; i++) { const m = new THREE.Mesh(pipGeo, MAT.pip); m.position.set((i - 2) * 0.16, 0.18, d - 0.12); this.pips.add(m); }
  }
  setStatus(s: 'ok' | 'slow' | 'off' | 'failed') { if (this.led) this.led.material = MAT.led[s]; }
  update(t: number, dt: number, dist: number) {
    const near = dist < 34;
    if (near !== this.detail) { this.detail = near; for (const p of this.parts) p.o.visible = near || this.type === 'ai_core' || this.type === 'fusion_reactor'; }
    if (!near && this.type !== 'ai_core') return;
    for (const p of this.parts) p.anim(p.o, t, this.eff, dt);
  }
}
