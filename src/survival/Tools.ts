import * as THREE from 'three';
import { TOOLS, TOOL_ORDER } from '../config/tools';
import type { ToolId } from '../core/types';
import { chronologicalMemories } from '../intelligence/Memory';
import { Kit } from '../rendering/GeometryKit';
import { U } from '../rendering/Materials';
import { ui } from '../ui/store';
import type { SurvivalWorld } from './SurvivalWorld';
import { spendEnergy, takeItem, useItem } from './SurvivalSystem';

/** The eight digital tools: costs, cooldowns and what each one does to the world. */
export class Tools {
  private cool: Partial<Record<ToolId, number>> = {};
  private live: Partial<Record<ToolId, number>> = {};
  private scanR = -1;
  private uiT = 0;
  /** Set while the Memory Viewer is running. Hidden writing becomes visible. */
  viewing = 0;
  constructor(private w: SurvivalWorld) {}
  private get g() { return this.w.g; }

  digit(n: number) { const t = TOOL_ORDER[n - 1]; if (t && this.w.v.tools.includes(t)) this.select(t); }
  select(t: ToolId) { this.w.v.tool = t; this.g.audio.play('click'); this.g.bump(); }
  cycle(d: number) { const own = TOOL_ORDER.filter((t) => this.w.v.tools.includes(t)); if (!own.length) return; const i = this.w.v.tool ? own.indexOf(this.w.v.tool) : 0; this.select(own[(i + d + own.length) % own.length]); }

  use() {
    const v = this.w.v, t = v.tool, g = this.g;
    if (!t || g.player.hidden) return;
    const d = TOOLS[t];
    if ((this.cool[t] ?? 0) > 0) { g.audio.play('error', undefined, 0.6); return; }
    if (v.energy < d.energy) { g.audio.play('error'); g.toast('Not enough energy', 'warn'); return; }
    if (!this.fire(t)) { g.audio.play('error', undefined, 0.6); return; }
    spendEnergy(v, d.energy); this.cool[t] = d.cooldown; if (d.duration) this.live[t] = d.duration;
    g.bump();
  }
  /** Things in front of the player, nearest to the crosshair first. */
  private aim<T extends { x: number; z: number; y?: number }>(list: T[], range: number, cone = 0.86): T | null {
    const eye = this.g.player.eyePos(), f = this.g.player.forward();
    let best: T | null = null, bs = cone;
    for (const o of list) { const dx = o.x - eye.x, dy = (o.y ?? 1) - eye.y, dz = o.z - eye.z, l = Math.hypot(dx, dy, dz); if (l > range) continue; const dot = (dx * f.x + dy * f.y + dz * f.z) / l; if (dot > bs) { bs = dot; best = o; } }
    return best;
  }
  private fire(t: ToolId): boolean {
    const g = this.g, w = this.w, p = g.player.pos;
    switch (t) {
      case 'scanner': U.uScanPos.value.set(p.x, p.y + 1, p.z); this.scanR = 0; g.audio.play('scan'); w.scan(26); w.noise(p.x, p.z, 5); return true;
      case 'patch': {
        const list = [...w.bridges.filter((b) => !w.is(b.id)).map((b) => ({ x: b.x, z: b.z, y: b.door ? 1.4 : 0, fix: () => w.repair(b) })), ...w.patchables.filter((q) => !w.is(q.id))];
        const q = this.aim(list, 13, 0.8); if (!q) { g.toast('Aim at something damaged. The scanner marks it green.', 'info'); return false; }
        g.audio.play('patch'); this.beam(q.x, q.y ?? 1, q.z, 0x00ffa3); q.fix(); return true;
      }
      case 'magnet': { const n = w.magnet(); if (!n) { g.toast('No loose fragments nearby.', 'info'); return false; } g.audio.play('magnet'); return true; }
      case 'buffer': w.slow = 0.25; g.audio.play('buffer'); return true;
      case 'phase': w.setPhased(true); g.audio.play('phase'); return true;
      case 'debugger': {
        const e = this.aim(w.enemies.filter((x) => x.active && x.debuggable && !x.stunned).map((x) => ({ x: x.pos.x, z: x.pos.z, y: 1, e: x })), 14, 0.8);
        if (!e) { g.toast('Aim at a corrupted machine.', 'info'); return false; }
        g.audio.play('debug'); this.beam(e.x, 1, e.z, 0xff7a45);
        g.openPuzzle({ kind: Math.random() < 0.5 ? 'code' : 'logic', level: 0, seed: Math.floor(Math.random() * 1e6), title: `Debug: ${e.e.name}`, brief: 'Solve the fault and it will sleep for a while.' }, (ok) => { if (ok) { e.e.stun(TOOLS.debugger.duration + 6); g.toast(`${e.e.name} suspended`, 'good'); } });
        return true;
      }
      case 'firewall': {
        const f = g.player.forward().setY(0).normalize(), x = p.x + f.x * 2.4, z = p.z + f.z * 2.4, ry = Math.atan2(f.x, f.z), k = new Kit();
        k.holo('box', 4, 3, 0.12, 0, 1.5, 0, 0xff1744); k.holo('box', 4, 3, 0.3, 0, 1.5, 0, 0xffb020); const m = k.build(); w.add(m, x, 0, z, ry); w.walls.push({ x, z, ry, until: g.time + TOOLS.firewall.duration, mesh: m }); g.audio.play('firewall'); return true;
      }
      case 'viewer': {
        this.viewing = 7; w.reveal(true); g.audio.play('viewer');
        const m = chronologicalMemories(g.state, 24); const pick = m[Math.floor(Math.random() * m.length)];
        g.say(pick ? pick.text : 'You built me.', 'NEXUS, remembering', undefined, 4); g.state.flags.viewedMemory = 1; return true;
      }
    }
  }
  private beam(x: number, y: number, z: number, color: number) {
    const e = this.g.player.eyePos(), a = new THREE.Vector3(e.x, e.y - 0.25, e.z), b = new THREE.Vector3(x, y, z), len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, len, 6), new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending })); m.userData.own = m.userData.ownMat = true;
    m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); this.w.group.add(m);
    this.w.fadeOut(m, 0.4, (l) => { (m.material as THREE.MeshBasicMaterial).opacity = l / 0.4; });
  }
  /** Uses or throws something from the inventory. */
  item(i: number) {
    const v = this.w.v, g = this.g, it = v.inventory[i]?.item; if (!it) return;
    if (it === 'decoy') {
      takeItem(v, i); g.close();
      const f = g.player.forward(), p = g.player.pos, hit = g.player.eyePos(), r = this.w.phys.ray(hit.x, hit.y, hit.z, f.x, Math.min(f.y, 0.1), f.z, 14), d = Math.max(1, (r?.distance ?? 12) - 0.6), x = p.x + f.x * d, z = p.z + f.z * d;
      g.audio.play('decoy', { x, y: 0.5, z }); g.toast('Decoy thrown', 'info');
      for (let k = 1; k <= 5; k++) setTimeout(() => { if (g.world === this.w) { g.audio.play('decoy', { x, y: 0.5, z }); this.w.enemies.forEach((e) => e.hear(x, z, 22, true)); } }, k * 1100);
      return;
    }
    const u = useItem(v, i);
    if (u) { g.audio.play(u === 'energy_cell' ? 'power' : 'repair'); g.toast(u === 'repair_kit' ? 'Integrity restored' : u === 'energy_cell' ? 'Energy restored' : 'Resistance raised', 'good'); } else g.toast('You do not need that right now.', 'info');
    g.bump();
  }
  update(dt: number, _t: number) {
    const w = this.w, post = this.g.rdr.post;
    for (const k of Object.keys(this.cool) as ToolId[]) this.cool[k] = Math.max(0, this.cool[k]! - dt);
    for (const k of Object.keys(this.live) as ToolId[]) { const was = this.live[k]!; this.live[k] = Math.max(0, was - dt); if (was > 0 && this.live[k] === 0) { if (k === 'buffer') { w.slow = 1; this.g.audio.play('reverse', undefined, 0.5); } if (k === 'phase') w.setPhased(false); } }
    if (this.scanR >= 0) { this.scanR += dt * 24; U.uScan.value = this.scanR; if (this.scanR > 32) { this.scanR = -1; U.uScan.value = -1; } }
    if (this.viewing > 0) { this.viewing -= dt; if (this.viewing <= 0) w.reveal(false); }
    post.distort += (((this.live.phase ?? 0) > 0 ? 0.35 : (this.live.buffer ?? 0) > 0 ? 0.15 : 0) - post.distort) * dt * 6;
    this.uiT -= dt;
    if (this.uiT <= 0) { this.uiT = 0.12; ui.set({ cooldowns: { ...this.cool } as Record<string, number>, active: { ...this.live } as Record<string, number> }); }
  }
}
