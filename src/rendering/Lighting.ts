import * as THREE from 'three';

export interface LightSpot { x: number; y: number; z: number; color: number; power: number; range: number; flicker?: number; on?: boolean }

/**
 * A fixed set of real point lights that follow the most important light positions near the camera.
 * The count never changes at run time, so shaders never recompile, and a room can have hundreds of lamps.
 */
export class LightPool {
  group = new THREE.Group();
  private lights: THREE.PointLight[] = [];
  private owner: (LightSpot | null)[] = [];
  spots: LightSpot[] = [];
  power = 1;
  private timer = 0;
  constructor(count: number) {
    for (let i = 0; i < count; i++) { const l = new THREE.PointLight(0xffffff, 0, 10, 1.6); this.lights.push(l); this.owner.push(null); this.group.add(l); }
  }
  clear() { this.spots = []; this.owner.fill(null); for (const l of this.lights) l.intensity = 0; }
  update(cam: THREE.Vector3, t: number, dt: number) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.2;
      const best = this.spots.filter((s) => s.on !== false).map((s) => ({ s, k: s.power / (4 + (s.x - cam.x) ** 2 + (s.y - cam.y) ** 2 + (s.z - cam.z) ** 2) })).sort((a, b) => b.k - a.k).slice(0, this.lights.length).map((x) => x.s);
      const free: number[] = [];
      this.owner.forEach((o, i) => { if (!o || !best.includes(o)) { this.owner[i] = null; free.push(i); } });
      for (const s of best) if (!this.owner.includes(s)) { const i = free.pop(); if (i === undefined) break; this.owner[i] = s; this.lights[i].intensity = 0; this.lights[i].position.set(s.x, s.y, s.z); this.lights[i].distance = s.range; }
    }
    this.lights.forEach((l, i) => {
      const s = this.owner[i];
      let want = 0;
      if (s && s.on !== false) {
        l.color.set(s.color); l.position.set(s.x, s.y, s.z);
        const f = s.flicker ? (Math.sin(t * 31 + s.x * 7) * Math.sin(t * 17 + s.z) > 1 - s.flicker * 1.6 ? 0.15 : 1) : 1;
        want = s.power * f * this.power;
      }
      l.intensity += (want - l.intensity) * Math.min(1, dt * 14);
    });
  }
}
