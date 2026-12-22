import * as THREE from 'three';
import { Kit, disposeTree } from '../rendering/GeometryKit';
import { S } from '../rendering/Materials';
import type { NavGrid } from '../survival/Navigation';

const PI = Math.PI;
export function robotMesh(type: string): { g: THREE.Group; moving: THREE.Group[]; head: THREE.Group } {
  const k = new Kit(), h = new Kit();
  const moving: THREE.Group[] = [];
  let headAt: [number, number, number] = [0, 1, 0];
  if (type === 'maintenance_robot') {
    for (const x of [-0.3, 0.3]) { k.rbox(0.16, 0.26, 0.8, x, 0.15, 0, S.rubber, 0.1); for (const z of [-0.26, 0, 0.26]) k.cyl(0.09, 0.09, 0.18, x, 0.13, z, S.steel, 12, 0, PI / 2); }
    k.rbox(0.52, 0.4, 0.66, 0, 0.45, 0, [0xe08a28, 0.45, 0.1, 0], 0.07); k.box(0.4, 0.03, 0.02, 0, 0.5, -0.34, S.black); k.cyl(0.05, 0.07, 0.3, 0, 0.75, 0.08, S.steel, 10);
    h.rbox(0.3, 0.17, 0.2, 0, 0, 0, S.white, 0.05); h.cyl(0.05, 0.05, 0.03, -0.07, 0, -0.11, S.blue, 14, PI / 2); h.cyl(0.05, 0.05, 0.03, 0.07, 0, -0.11, S.blue, 14, PI / 2); headAt = [0, 0.98, 0.05];
    const a = new Kit(); a.rbox(0.07, 0.36, 0.07, 0, 0.14, 0, S.steel, 0.02); a.rbox(0.06, 0.06, 0.34, 0, 0.32, -0.14, S.dark, 0.02); a.cone(0.03, 0.09, 0, 0.32, -0.34, S.blue, 8, PI / 2); const ag = a.build(); ag.position.set(0.3, 0.55, 0); moving.push(ag);
  } else if (type === 'research_assistant') {
    k.sph(0.2, 0, 0.18, 0, S.dark, 16); k.cyl(0.06, 0.1, 0.6, 0, 0.55, 0, S.white, 12); k.rbox(0.3, 0.4, 0.2, 0, 1, 0, S.white, 0.08); k.rbox(0.07, 0.36, 0.07, -0.2, 0.95, -0.04, S.grey, 0.03, 0.4); k.rbox(0.07, 0.36, 0.07, 0.2, 0.95, -0.04, S.grey, 0.03, 0.4);
    k.box(0.28, 0.02, 0.2, 0, 0.85, -0.25, S.dark, -0.3); h.rbox(0.32, 0.26, 0.05, 0, 0, 0, S.black, 0.03); h.at(0, 0, 0, PI, () => h.screen(0.28, 0.21, 0, 0, 0.028)); headAt = [0, 1.38, 0];
  } else {
    for (const x of [-0.26, 0.26]) for (const z of [-0.28, 0, 0.28]) k.cyl(0.1, 0.1, 0.08, x, 0.1, z, S.rubber, 14, 0, PI / 2);
    k.rbox(0.5, 0.34, 0.76, 0, 0.36, 0, S.white, 0.1); k.rbox(0.42, 0.05, 0.5, 0, 0.55, 0.06, S.dark, 0.02); k.cyl(0.008, 0.008, 0.5, 0.2, 0.75, 0.3, S.steel, 6); k.sph(0.03, 0.2, 1.02, 0.3, S.amber, 8); h.rbox(0.34, 0.08, 0.03, 0, 0, 0, S.black, 0.02); h.box(0.07, 0.03, 0.01, -0.08, 0, -0.017, S.blue); h.box(0.07, 0.03, 0.01, 0.08, 0, -0.017, S.blue); headAt = [0, 0.4, -0.385];
  }
  const g = k.build();
  const head = h.build();
  head.position.set(...headAt);
  g.add(head, ...moving);
  return { g, moving, head };
}

/** A small lab robot. It walks between jobs, waits, and sometimes stares. */
export class Robot {
  group: THREE.Group;
  private head: THREE.Group;
  private moving: THREE.Group[];
  private path: [number, number][] = [];
  private wait = 1;
  stare = 0;
  working = false;
  constructor(public type: string, private home: { x: number; z: number }) {
    const m = robotMesh(type);
    this.group = m.g; this.head = m.head; this.moving = m.moving;
    this.group.position.set(home.x, 0.12, home.z);
  }
  update(dt: number, t: number, nav: NavGrid, eff: number, jobs: { x: number; z: number }[], player: THREE.Vector3) {
    const p = this.group.position;
    if (this.stare > 0) {
      this.stare -= dt;
      const want = Math.atan2(-(player.x - p.x), -(player.z - p.z));
      const d = ((want - this.group.rotation.y + PI * 3) % (PI * 2)) - PI;
      this.head.rotation.y += (Math.max(-1.6, Math.min(1.6, d)) - this.head.rotation.y) * Math.min(1, dt * 5);
      return;
    }
    if (eff < 0.1) { this.head.rotation.x += (0.5 - this.head.rotation.x) * dt * 2; return; }
    this.head.rotation.x *= 1 - Math.min(1, dt * 4);
    this.head.rotation.y = Math.sin(t * 0.8 + this.home.x) * 0.35;
    if (this.moving[0]) this.moving[0].rotation.x = this.working ? Math.sin(t * 9) * 0.25 : -0.4;
    if (!this.path.length) {
      this.wait -= dt;
      if (this.wait > 0) return;
      this.working = false;
      const job = jobs[Math.floor(Math.random() * jobs.length)];
      const go = Math.random() < 0.2 || !job ? this.home : job;
      this.path = nav.path(p.x, p.z, go.x, go.z) ?? [];
      if (!this.path.length) this.wait = 2;
      return;
    }
    const [tx, tz] = this.path[0];
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.12) { this.path.shift(); if (!this.path.length) { this.wait = 2.5 + Math.random() * 4; this.working = true; } return; }
    const want = Math.atan2(-dx, -dz);
    const turn = ((want - this.group.rotation.y + PI * 3) % (PI * 2)) - PI;
    this.group.rotation.y += turn * Math.min(1, dt * 7);
    // Yield to the player instead of pushing through them.
    if (Math.hypot(player.x - p.x, player.z - p.z) < 1 && (player.x - p.x) * dx + (player.z - p.z) * dz > 0) return;
    const v = Math.min(d, 1.25 * dt * Math.max(0, Math.cos(turn)));
    p.x += (dx / d) * v; p.z += (dz / d) * v; p.y += (0.02 - p.y) * dt * 4;
    if (this.type === 'research_assistant') this.group.position.y = 0.02 + Math.sin(t * 3) * 0.015;
  }
  dispose() { disposeTree(this.group); this.group.removeFromParent(); }
}
