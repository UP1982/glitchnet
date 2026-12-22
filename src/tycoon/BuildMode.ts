import * as THREE from 'three';
import { CELL } from '../config/economy';
import { MACHINES } from '../config/machines';
import type { Game } from '../core/Game';
import { clamp } from '../core/types';
import { MachineView } from '../world/MachineModels';
import type { FacilityWorld } from '../world/Facility';
import { ui } from '../ui/store';
import { checkPlace, checkSpot, footprint, hubs, linkFactor, machineCenter, PLACE_MESSAGE } from './BuildingSystem';

/** Elevated construction view: camera, ghost, grid, selection. */
export class BuildMode {
  on = false;
  private focus = new THREE.Vector3(12, 0, 10);
  private yaw = 0;
  private dist = 24;
  private blend = 0;
  private ghost: MachineView | null = null;
  private pad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x00ffa3, transparent: true, opacity: 0.35, depthWrite: false }));
  private sel = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.4, depthWrite: false }));
  private links = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.9, depthTest: false }));
  private grid: THREE.LineSegments | null = null;
  private group = new THREE.Group();
  cell: [number, number] = [6, 6];
  private ray = new THREE.Raycaster();
  private drag = false;
  private moved = 0;

  constructor(private g: Game) {
    this.pad.rotation.x = this.sel.rotation.x = -Math.PI / 2; this.sel.visible = false;
    this.group.add(this.pad, this.sel, this.links); this.group.visible = false;
  }
  private get world() { return this.g.world as FacilityWorld; }

  open() {
    if (this.on) return;
    this.on = true; this.blend = 0;
    const p = this.g.player.pos, w = this.world;
    this.focus.set(clamp(p.x, 4, w.w - 4), 0, clamp(p.z - 3, 4, w.d - 4)); this.yaw = 0; this.dist = 21;
    w.group.add(this.group); this.group.visible = true; w.buildView(true);
    this.makeGrid(); this.select(null);
    this.g.player.avatar.group.visible = true;
  }
  close() {
    if (!this.on) return;
    this.on = false; this.pick(null); this.select(null); this.group.visible = false; this.group.removeFromParent(); this.world.buildView(false);
  }
  private makeGrid() {
    this.grid?.geometry.dispose(); this.grid?.removeFromParent();
    const { w, d } = this.world, pts: number[] = [];
    for (let x = 0; x <= w; x += CELL) pts.push(x, 0.03, 0, x, 0.03, d);
    for (let z = 0; z <= d; z += CELL) pts.push(0, 0.03, z, w, 0.03, z);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.grid = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.28 }));
    this.group.add(this.grid);
  }
  /** Chooses what the cursor will place. */
  pick(type: string | null, moving: number | null = null) {
    if (this.ghost) { this.ghost.group.removeFromParent(); this.ghost = null; }
    const m = moving !== null ? this.g.state.facility.machines.find((x) => x.id === moving) : null;
    ui.set((s) => ({ build: { ...s.build, type, moving, rot: m ? m.rot : s.build.rot, reason: null } }));
    if (type) { this.ghost = new MachineView(type); this.group.add(this.ghost.group); this.select(null); if (m) this.cell = [m.gx, m.gz]; }
  }
  select(id: number | null) { ui.set({ inspect: id }); }
  rotate(dir = 1) { ui.set((s) => ({ build: { ...s.build, rot: (s.build.rot + dir + 4) % 4 } })); this.g.audio.play('rotate'); }
  reason(): string | null {
    const b = ui.get().build, s = this.g.state;
    if (!b.type) return null;
    const e = b.moving !== null ? checkSpot(s, b.type, ...this.cell, b.rot, b.moving) : checkPlace(s, b.type, ...this.cell, b.rot);
    return e ? PLACE_MESSAGE[e] : null;
  }
  /** Places or moves at the cursor. */
  confirm() {
    const b = ui.get().build;
    if (!b.type) return;
    const r = b.moving !== null ? this.g.command({ t: 'move', id: b.moving, gx: this.cell[0], gz: this.cell[1], rot: b.rot }) : this.g.command({ t: 'place', type: b.type, gx: this.cell[0], gz: this.cell[1], rot: b.rot });
    if (!r.ok) { this.g.audio.play('error'); this.g.toast(r.message ?? 'Cannot build there', 'warn'); return; }
    this.g.audio.play('place');
    if (b.moving !== null) this.pick(null);
  }
  private floorAt(px: number, py: number): THREE.Vector3 | null {
    const cam = this.g.rdr.camera;
    this.ray.setFromCamera(new THREE.Vector2((px / innerWidth) * 2 - 1, -(py / innerHeight) * 2 + 1), cam);
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
  }
  hover(px: number, py: number) {
    const p = this.floorAt(px, py), b = ui.get().build;
    if (!p || !b.type) return;
    const [w, d] = footprint(b.type, b.rot);
    this.cell = [Math.round(p.x / CELL - w / 2), Math.round(p.z / CELL - d / 2)];
  }
  click(button: number, px: number, py: number) {
    if (button === 2) { if (ui.get().build.type) this.pick(null); return; }
    if (ui.get().build.type) { this.hover(px, py); if (!this.g.input.touch) this.confirm(); return; }
    const p = this.floorAt(px, py);
    if (!p) return;
    // Aim at the machine body, not only the floor behind it.
    const dir = this.ray.ray.direction, o = this.ray.ray.origin;
    let best: number | null = null, bd = Infinity;
    for (const m of this.g.state.facility.machines) {
      const [cx, cz] = machineCenter(m), [w, d] = footprint(m.type, m.rot), h = MACHINES[m.type].height;
      const box = new THREE.Box3(new THREE.Vector3(cx - w * 0.95, 0, cz - d * 0.95), new THREE.Vector3(cx + w * 0.95, h, cz + d * 0.95));
      const hit = new THREE.Ray(o, dir).intersectBox(box, new THREE.Vector3());
      if (hit && hit.distanceTo(o) < bd) { bd = hit.distanceTo(o); best = m.id; }
    }
    this.select(best);
    this.g.audio.play('click');
  }
  /** Finger or right-button drags. */
  pan(dx: number, dy: number) { const k = this.dist * 0.0016, c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.focus.x -= (dx * c + dy * s) * k; this.focus.z -= (dy * c - dx * s) * k; this.moved += Math.abs(dx) + Math.abs(dy); }
  orbit(d: number) { this.yaw += d; }
  zoom(d: number) { this.dist = clamp(this.dist * (1 + d * 0.1), 9, 46); }

  update(dt: number, t: number) {
    const cam = this.g.rdr.camera, inp = this.g.input, w = this.world;
    const mv = inp.move(), sp = this.dist * 0.9 * dt, c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    this.focus.x = clamp(this.focus.x + (mv.x * c - mv.y * s) * sp, 0, w.w); this.focus.z = clamp(this.focus.z + (-mv.x * s - mv.y * c) * sp, 0, w.d);
    if (inp.isDown('crouch')) this.yaw += dt * 1.2;
    if (inp.isDown('sprint')) this.yaw -= dt * 1.2;
    this.blend = Math.min(1, this.blend + dt * 3);
    const k = this.g.settings.reducedMotion ? 1 : 1 - (1 - this.blend) ** 3;
    const at = new THREE.Vector3(this.focus.x + Math.sin(this.yaw) * this.dist * 0.62, this.dist * 0.82, this.focus.z + Math.cos(this.yaw) * this.dist * 0.62);
    const eye = this.g.player.eyePos();
    cam.position.lerpVectors(eye, at, k);
    const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.g.player.pitch, this.g.player.yaw, 0, 'YXZ'));
    const m = new THREE.Matrix4().lookAt(at, this.focus, new THREE.Vector3(0, 1, 0));
    cam.quaternion.copy(q0.slerp(new THREE.Quaternion().setFromRotationMatrix(m), k));
    if (Math.abs(cam.fov - 50) > 0.1) { cam.fov += (50 - cam.fov) * Math.min(1, dt * 6); cam.updateProjectionMatrix(); }
    if (!inp.touch && inp.lastDevice === 'keys' && !this.drag) this.hover(inp.mouse.x, inp.mouse.y);
    const b = ui.get().build;
    this.pad.visible = !!b.type;
    this.links.visible = false;
    if (b.type && this.ghost) {
      const reason = this.reason();
      if (reason !== b.reason) ui.set((x) => ({ build: { ...x.build, reason } }));
      const probe = { type: b.type, rot: b.rot, gx: this.cell[0], gz: this.cell[1] }, [cx, cz] = machineCenter(probe), [fw, fd] = footprint(b.type, b.rot);
      this.ghost.group.position.set(cx, 0.05 + Math.sin(t * 4) * 0.03, cz); this.ghost.group.rotation.y = (-b.rot * Math.PI) / 2; this.ghost.update(t, dt, 0);
      this.pad.position.set(cx, 0.06, cz); this.pad.scale.set(fw * CELL, fd * CELL, 1);
      (this.pad.material as THREE.MeshBasicMaterial).color.set(reason ? 0xff1744 : 0x00ffa3);
      this.showLink(cx, cz, null);
    }
    const sel = this.g.state.facility.machines.find((x) => x.id === ui.get().inspect);
    this.sel.visible = !!sel;
    if (sel) { const [cx, cz] = machineCenter(sel), [fw, fd] = footprint(sel.type, sel.rot); this.sel.position.set(cx, 0.05, cz); this.sel.scale.set(fw * CELL + 0.3, fd * CELL + 0.3, 1); (this.sel.material as THREE.MeshBasicMaterial).opacity = 0.32 + Math.sin(t * 5) * 0.12; this.showLink(cx, cz, sel.id); }
  }
  /** Previews the network route a machine would use. */
  private showLink(x: number, z: number, id: number | null) {
    const s = this.g.state;
    let best: { d: number; x: number; z: number } | null = null;
    const own = id !== null ? s.facility.machines.find((m) => m.id === id) : null;
    for (const h of hubs(s)) { if (h.id === id || (own?.link && own.link !== h.id)) continue; const [hx, hz] = machineCenter(h), d = Math.abs(hx - x) + Math.abs(hz - z); if (!best || d < best.d) best = { d, x: hx, z: hz }; }
    if (!best) return;
    this.links.visible = true;
    this.links.geometry.dispose(); this.links.geometry = new THREE.BufferGeometry();
    this.links.geometry.setAttribute('position', new THREE.Float32BufferAttribute([x, 0.12, z, x, 0.12, best.z, x, 0.12, best.z, best.x, 0.12, best.z], 3));
    if (own) (this.links.material as THREE.LineBasicMaterial).color.set(linkFactor(s, own) > 0.9 ? 0x00ffa3 : 0xffb020);
  }
}
