import * as THREE from 'three';
import type { Appearance } from '../core/types';
import { Kit, disposeTree } from '../rendering/GeometryKit';
import { MAT, S, type Surf } from '../rendering/Materials';

const hex = (c: string) => parseInt(c.slice(1), 16);
export const SUITS = ['#DFE5EC', '#1C2433', '#2A4B7C', '#5B3E8C', '#8C3E3E', '#2F6B52', '#C98A2B', '#4A5160'];
export const ACCENTS = ['#00D4FF', '#8B5CF6', '#00FFA3', '#FFB020', '#FF1744', '#F1F5F9'];

/** Original engineer figure built from jointed parts, animated in code. */
export class Avatar {
  group = new THREE.Group();
  private limbs: Record<string, THREE.Group> = {};
  private phase = 0;
  constructor(look: Appearance, private material: THREE.Material = MAT.uber) { this.build(look); }
  private build(a: Appearance) {
    const suit: Surf = [hex(a.suit), 0.7, 0.05, 0], ac: Surf = [hex(a.accent), 0.4, 0, 1.3], dark: Surf = S.black;
    const joint = (name: string, x: number, y: number, z: number, parent: THREE.Object3D, f: (k: Kit) => void) => { const k = new Kit(); f(k); const g = k.build(this.material); g.position.set(x, y, z); parent.add(g); this.limbs[name] = g; return g; };
    const coat = a.outfit === 'researcher';
    const torso = joint('torso', 0, 0.95, 0, this.group, (k) => {
      k.rbox(0.36, 0.22, 0.24, 0, 0.02, 0, coat ? S.white : suit, 0.07); k.rbox(0.44, 0.42, 0.27, 0, 0.32, 0, suit, 0.1); k.rbox(0.5, 0.14, 0.26, 0, 0.47, 0, suit, 0.06);
      if (coat) { k.rbox(0.42, 0.5, 0.29, 0, -0.18, 0, S.white, 0.06); k.box(0.02, 0.8, 0.02, 0, 0.12, -0.15, S.grey); }
      if (a.outfit === 'operator') { k.rbox(0.46, 0.3, 0.32, 0, 0.36, 0, dark, 0.06); k.box(0.3, 0.02, 0.02, 0, 0.42, -0.165, ac); }
      if (a.outfit === 'engineer') { k.box(0.05, 0.42, 0.01, -0.12, 0.3, -0.137, dark); k.box(0.05, 0.42, 0.01, 0.12, 0.3, -0.137, dark); }
      k.box(0.09, 0.05, 0.015, 0.1, 0.38, -0.15, ac); k.box(0.38, 0.05, 0.27, 0, -0.06, 0, dark);
      if (a.equipment === 'toolbelt') for (const x of [-0.18, -0.06, 0.08, 0.19]) k.rbox(0.07, 0.11, 0.06, x, -0.1, -0.15, x > 0 ? S.wood : S.steel, 0.01);
      if (a.equipment === 'shoulderlight') { k.cyl(0.035, 0.045, 0.09, 0.22, 0.58, -0.05, S.steel, 10, Math.PI / 2); k.sph(0.03, 0.22, 0.58, -0.1, S.lamp, 8); }
      if (a.pack === 'toolpack') { k.rbox(0.34, 0.42, 0.16, 0, 0.3, 0.21, S.dark, 0.05); k.box(0.2, 0.02, 0.01, 0, 0.4, 0.295, ac); }
      if (a.pack === 'tank') { k.cyl(0.08, 0.08, 0.42, -0.09, 0.3, 0.21, S.steel, 14); k.cyl(0.08, 0.08, 0.42, 0.09, 0.3, 0.21, S.steel, 14); k.tor(0.08, 0.012, -0.09, 0.42, 0.21, ac, Math.PI / 2); }
      if (a.pack === 'antenna') { k.rbox(0.28, 0.26, 0.12, 0, 0.32, 0.19, S.dark, 0.04); k.cyl(0.008, 0.008, 0.6, 0.1, 0.7, 0.2, S.steel, 6); k.sph(0.022, 0.1, 1, 0.2, ac, 8); }
    });
    joint('head', 0, 0.62, 0, torso, (k) => {
      k.cyl(0.06, 0.07, 0.1, 0, -0.03, 0, S.skin, 10); k.sph(0.125, 0, 0.12, 0, S.skin, 18, 1.15); k.sph(0.013, -0.045, 0.13, -0.118, S.black, 6); k.sph(0.013, 0.045, 0.13, -0.118, S.black, 6);
      if (a.headgear === 'helmet') { k.sph(0.165, 0, 0.13, 0.005, suit, 20, 1.08); k.rbox(0.22, 0.13, 0.06, 0, 0.13, -0.13, S.black, 0.05); k.box(0.18, 0.012, 0.01, 0, 0.185, -0.163, ac); }
      if (a.headgear === 'visor') { k.sph(0.13, 0, 0.16, 0.02, S.wood, 14, 0.95); k.rbox(0.27, 0.055, 0.17, 0, 0.14, -0.07, S.black, 0.03); k.box(0.24, 0.02, 0.01, 0, 0.14, -0.158, ac); }
      if (a.headgear === 'cap') { k.sph(0.135, 0, 0.17, 0, suit, 16, 0.75); k.rbox(0.2, 0.02, 0.14, 0, 0.19, -0.17, suit, 0.01); k.box(0.06, 0.03, 0.01, 0, 0.215, -0.125, ac); }
      if (a.headgear === 'hood') { k.sph(0.16, 0, 0.13, 0.035, suit, 16, 1.1); k.tor(0.13, 0.025, 0, 0.12, -0.06, suit); }
      if (a.headgear === 'none') k.sph(0.133, 0, 0.165, 0.02, S.wood, 16, 0.95);
    });
    for (const [n, x] of [['L', -0.29], ['R', 0.29]] as const) {
      const up = joint(`arm${n}`, x, 0.48, 0, torso, (k) => { k.sph(0.085, 0, 0, 0, suit, 12); k.rbox(0.12, 0.3, 0.13, 0, -0.16, 0, coat ? S.white : suit, 0.05); });
      joint(`fore${n}`, 0, -0.31, 0, up, (k) => { k.rbox(0.105, 0.27, 0.11, 0, -0.13, 0, coat ? S.white : suit, 0.04); k.box(0.11, 0.025, 0.115, 0, -0.22, 0, ac); k.rbox(0.08, 0.11, 0.09, 0, -0.31, 0, dark, 0.03); if (a.equipment === 'wristpad' && n === 'L') { k.rbox(0.13, 0.16, 0.03, 0, -0.13, -0.07, dark, 0.01); k.box(0.1, 0.12, 0.005, 0, -0.13, -0.088, ac); } });
    }
    for (const [n, x] of [['L', -0.11], ['R', 0.11]] as const) {
      const th = joint(`leg${n}`, x, 0.92, 0, this.group, (k) => k.rbox(0.16, 0.44, 0.18, 0, -0.22, 0, a.outfit === 'operator' ? S.dark : suit, 0.06));
      joint(`shin${n}`, 0, -0.43, 0, th, (k) => { k.rbox(0.14, 0.42, 0.15, 0, -0.2, 0, a.outfit === 'operator' ? S.dark : suit, 0.05); k.rbox(0.145, 0.1, 0.28, 0, -0.43, -0.04, dark, 0.04); k.box(0.147, 0.015, 0.2, 0, -0.41, -0.05, ac); });
    }
  }
  /** speed in metres per second, air true while off the ground. */
  update(dt: number, speed: number, crouch: boolean, air: boolean, t: number) {
    const L = this.limbs;
    this.phase += dt * (3.2 + speed * 1.55) * (speed > 0.1 ? 1 : 0);
    const amp = Math.min(1, speed / 3.4) * 0.65, s = Math.sin(this.phase), idle = Math.sin(t * 1.6) * 0.02;
    const cr = crouch ? 1 : 0;
    const ease = Math.min(1, dt * 12);
    const set = (n: string, x: number, z = 0) => { L[n].rotation.x += (x - L[n].rotation.x) * ease; L[n].rotation.z += (z - L[n].rotation.z) * ease; };
    if (air) { set('legL', 0.7); set('legR', 0.1); set('shinL', -1); set('shinR', -0.5); set('armL', 0.5, -0.5); set('armR', 0.5, 0.5); }
    else {
      set('legL', s * amp + cr * 1.1); set('legR', -s * amp + cr * 1.1);
      set('shinL', -Math.max(0, -Math.cos(this.phase)) * amp * 1.5 - cr * 1.8); set('shinR', -Math.max(0, Math.cos(this.phase)) * amp * 1.5 - cr * 1.8);
      set('armL', -s * amp * 0.9 + idle, -0.07); set('armR', s * amp * 0.9 + idle, 0.07);
    }
    set('foreL', 0.25 + amp * 0.6); set('foreR', 0.25 + amp * 0.6);
    L.torso.position.y += (0.95 - cr * 0.42 + Math.abs(Math.cos(this.phase)) * amp * 0.05 - L.torso.position.y) * ease;
    L.legL.position.y = L.legR.position.y = L.torso.position.y - 0.03;
    set('torso', -amp * 0.12 - cr * 0.35); set('head', cr * 0.3);
  }
  dispose() { disposeTree(this.group); this.group.removeFromParent(); }
}
export const DEFAULT_LOOK: Appearance = { suit: '#DFE5EC', accent: '#00D4FF', headgear: 'visor', pack: 'toolpack', outfit: 'engineer', equipment: 'wristpad' };
