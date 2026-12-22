import * as THREE from 'three';
import type { Physics } from '../core/Physics';
import type { Input } from '../core/Input';
import type { Settings } from '../core/Settings';
import { clamp, type Appearance } from '../core/types';
import { Avatar } from './Avatar';

export type Surface = 'metal' | 'soft' | 'glass' | 'digital' | 'grate';
const WALK = 3.7, RUN = 6.4, SNEAK = 1.8, JUMP = 6.7, GRAVITY = 18;

export interface PlayerHooks { step: (s: Surface, loud: number) => void; land: (v: number) => void; jump: () => void }

export class Player {
  pos = new THREE.Vector3();
  private prev = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  grounded = false;
  crouching = false;
  sprinting = false;
  hidden = false;
  frozen = false;
  third = false;
  canSprint = true;
  ice = 0;
  surface: Surface = 'metal';
  speed = 0;
  avatar: Avatar;
  /** Extra camera offset for scripted moments. */
  shake = 0;
  push = new THREE.Vector3();
  private air = 0;
  private jumpBuf = 0;
  private stepD = 0;
  private eye = 1.62;
  private bobT = 0;
  private boom = 0;
  constructor(private phys: Physics, private settings: () => Settings, look: Appearance, private hooks: PlayerHooks) { this.avatar = new Avatar(look); }
  setPhysics(p: Physics) { this.phys = p; }
  setLook(look: Appearance) { const parent = this.avatar.group.parent; this.avatar.dispose(); this.avatar = new Avatar(look); parent?.add(this.avatar.group); }

  /** Feet position. */
  teleport(x: number, y: number, z: number, yaw = this.yaw) {
    this.pos.set(x, y, z); this.prev.copy(this.pos); this.vel.set(0, 0, 0); this.push.set(0, 0, 0); this.yaw = yaw; this.sync();
  }
  private sync() { const h = this.phys.half + this.phys.radius; this.phys.body.setTranslation({ x: this.pos.x, y: this.pos.y + h + 0.02, z: this.pos.z }, true); }

  fixed(dt: number, input: Input) {
    this.prev.copy(this.pos);
    if (this.frozen || this.hidden) { this.speed = 0; this.vel.set(0, 0, 0); return; }
    const m = input.active ? input.move() : { x: 0, y: 0 };
    const wantCrouch = input.active && input.isDown('crouch');
    if (wantCrouch !== this.crouching) {
      // Stand up only when there is headroom.
      if (wantCrouch || this.phys.clear(this.pos.x, this.pos.y + 1, this.pos.z, this.pos.x, this.pos.y + 1.75, this.pos.z)) { this.crouching = wantCrouch; this.phys.setCrouch(wantCrouch); }
    }
    this.sprinting = input.active && input.isDown('sprint') && this.canSprint && !this.crouching && Math.hypot(m.x, m.y) > 0.3 && m.y > -0.1;
    if (!this.sprinting && Math.hypot(m.x, m.y) < 0.1) input.stopToggles();
    const max = this.crouching ? SNEAK : this.sprinting ? RUN : WALK;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const wx = (m.x * cos - m.y * sin) * max, wz = (-m.x * sin - m.y * cos) * max;
    const accel = this.grounded ? (this.ice > 0 ? 2.2 : 13) : 5;
    const k = 1 - Math.exp(-accel * dt);
    this.vel.x += (wx - this.vel.x) * k;
    this.vel.z += (wz - this.vel.z) * k;
    this.air = this.grounded ? 0 : this.air + dt;
    this.jumpBuf = input.active && input.hit('jump') ? 0.13 : this.jumpBuf - dt;
    if (this.jumpBuf > 0 && this.air < 0.12 && this.vel.y <= 0.1) { this.vel.y = JUMP; this.jumpBuf = 0; this.air = 1; this.grounded = false; this.hooks.jump(); }
    else if (this.grounded) this.vel.y = Math.min(this.vel.y, 0) - 0.5;
    this.vel.y = Math.max(-26, this.vel.y - GRAVITY * dt);
    if (this.grounded && this.vel.y < -2) this.vel.y = -2;
    const mv = { x: (this.vel.x + this.push.x) * dt, y: (this.vel.y + this.push.y) * dt, z: (this.vel.z + this.push.z) * dt };
    // Ride whatever platform is underfoot.
    const under = this.phys.movers.size ? this.phys.ray(this.pos.x, this.pos.y + 0.3, this.pos.z, 0, -1, 0, 0.7) : null;
    const mover = under && this.phys.movers.get(under.handle);
    if (mover) { mv.x += mover.dx; mv.y += mover.dy; mv.z += mover.dz; }
    this.sync();
    const c = this.phys.controller;
    if (this.vel.y > 0.1) c.disableSnapToGround(); else c.enableSnapToGround(0.35);
    c.computeColliderMovement(this.phys.capsule, mv);
    const r = c.computedMovement();
    const was = this.grounded, vy = this.vel.y;
    this.grounded = c.computedGrounded();
    this.pos.x += r.x; this.pos.y += r.y; this.pos.z += r.z;
    if (this.grounded && !was && vy < -4) this.hooks.land(-vy);
    if (mv.y > 0 && r.y < mv.y * 0.4 && this.vel.y > 0) this.vel.y = 0;
    const gx = r.x / dt - this.push.x - (mover ? mover.dx / dt : 0), gz = r.z / dt - this.push.z - (mover ? mover.dz / dt : 0);
    this.speed = Math.hypot(gx, gz);
    if (this.speed < Math.hypot(this.vel.x, this.vel.z) * 0.5) { this.vel.x = gx; this.vel.z = gz; }
    this.push.multiplyScalar(Math.exp(-6 * dt));
    this.sync();
    if (this.grounded) {
      this.stepD += this.speed * dt;
      if (this.stepD > (this.sprinting ? 2.3 : this.crouching ? 1.3 : 1.7)) { this.stepD = 0; this.hooks.step(this.surface, this.sprinting ? 1 : this.crouching ? 0.12 : 0.45); }
    }
  }

  look(input: Input) {
    if (!input.active || this.frozen) return;
    this.yaw -= input.lookX;
    this.pitch = clamp(this.pitch - input.lookY, -1.5, 1.5);
  }

  /** Interpolates between fixed steps and places the camera. */
  frame(alpha: number, dt: number, t: number, cam: THREE.PerspectiveCamera) {
    const s = this.settings();
    const p = this.prev.clone().lerp(this.pos, alpha);
    this.eye += ((this.crouching ? 0.98 : 1.62) - this.eye) * Math.min(1, dt * 12);
    this.bobT += dt * (this.grounded ? this.speed : 0) * 1.85;
    const bob = s.bob && !s.reducedMotion && !this.third ? Math.min(1, this.speed / 4) : 0;
    const bx = Math.cos(this.bobT) * 0.022 * bob, by = Math.abs(Math.sin(this.bobT)) * 0.036 * bob;
    const target = new THREE.Vector3(p.x, p.y + this.eye + by, p.z);
    cam.rotation.set(this.pitch, this.yaw, -bx * 0.12, 'YXZ');
    this.boom += ((this.third ? 2.7 : 0) - this.boom) * Math.min(1, dt * 9);
    if (this.boom > 0.05) {
      const back = new THREE.Vector3(0.35, 0.1, 1).applyEuler(cam.rotation).normalize();
      const hit = this.phys.ray(target.x, target.y, target.z, back.x, back.y, back.z, this.boom + 0.25);
      target.addScaledVector(back, hit ? Math.max(0.1, hit.distance - 0.25) : this.boom);
    } else target.add(new THREE.Vector3(bx, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw));
    if (this.shake > 0 && s.shake && !s.reducedMotion) { target.x += (Math.random() - 0.5) * this.shake * 0.12; target.y += (Math.random() - 0.5) * this.shake * 0.12; }
    this.shake = Math.max(0, this.shake - dt * 1.6);
    cam.position.copy(target);
    const fov = s.fov + (this.sprinting && !s.reducedMotion ? 5 : 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 7); cam.updateProjectionMatrix(); }
    this.avatar.group.visible = this.boom > 0.8 && !this.hidden;
    this.avatar.group.position.copy(p);
    this.avatar.group.rotation.y = this.yaw;
    this.avatar.update(dt, this.speed, this.crouching, !this.grounded, t);
  }
  forward(out = new THREE.Vector3()) { return out.set(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')); }
  eyePos(out = new THREE.Vector3()) { return out.set(this.pos.x, this.pos.y + this.eye, this.pos.z); }
}
