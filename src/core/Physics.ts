import RAPIER from '@dimforge/rapier3d-compat';

let ready = false;
export async function initPhysics(): Promise<void> { if (!ready) { await RAPIER.init(); ready = true; } }

export interface Hit { distance: number; handle: number; x: number; y: number; z: number }

/** Thin wrapper over Rapier: static boxes, moving platforms, rays and one character capsule. */
export class Physics {
  world = new RAPIER.World({ x: 0, y: -18, z: 0 });
  controller = this.world.createCharacterController(0.02);
  body: RAPIER.RigidBody;
  capsule: RAPIER.Collider;
  half = 0.55;
  radius = 0.32;
  movers = new Map<number, { dx: number; dy: number; dz: number }>();
  constructor() {
    this.controller.enableAutostep(0.45, 0.2, false);
    this.controller.enableSnapToGround(0.35);
    this.controller.setMaxSlopeClimbAngle(0.9);
    this.controller.setApplyImpulsesToDynamicBodies(false);
    this.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.capsule = this.world.createCollider(RAPIER.ColliderDesc.capsule(this.half, this.radius), this.body);
  }
  setCrouch(on: boolean) { this.half = on ? 0.2 : 0.55; this.capsule.setHalfHeight(this.half); }
  box(x: number, y: number, z: number, hx: number, hy: number, hz: number, ry = 0): RAPIER.Collider {
    const d = RAPIER.ColliderDesc.cuboid(Math.max(hx, 0.01), Math.max(hy, 0.01), Math.max(hz, 0.01)).setTranslation(x, y, z);
    if (ry) d.setRotation({ x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) });
    return this.world.createCollider(d);
  }
  remove(c: RAPIER.Collider) { this.movers.delete(c.handle); if (this.world.getCollider(c.handle)) this.world.removeCollider(c, false); }
  /** Slides a platform. Anyone standing on it is carried along. */
  slide(c: RAPIER.Collider, x: number, y: number, z: number) {
    const p = c.translation();
    this.movers.set(c.handle, { dx: x - p.x, dy: y - p.y, dz: z - p.z });
    c.setTranslation({ x, y, z });
  }
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): Hit | null {
    const h = this.world.castRay(new RAPIER.Ray({ x: ox, y: oy, z: oz }, { x: dx, y: dy, z: dz }), max, true, undefined, undefined, this.capsule);
    if (!h) return null;
    const d = h.timeOfImpact;
    return { distance: d, handle: h.collider.handle, x: ox + dx * d, y: oy + dy * d, z: oz + dz * d };
  }
  /** True when nothing solid lies between two points. */
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const l = Math.hypot(dx, dy, dz);
    if (l < 0.01) return true;
    const h = this.ray(ax, ay, az, dx / l, dy / l, dz / l, l);
    return !h || h.distance > l - 0.05;
  }
  step() { this.world.step(); }
  dispose() { this.world.free(); }
}
export type Collider = RAPIER.Collider;
