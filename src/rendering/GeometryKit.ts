import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MAT, type Surf } from './Materials';

type Layer = 'solid' | 'glass' | 'screen' | 'holo' | 'led';
interface Piece { g: THREE.BufferGeometry; m: THREE.Matrix4; s: Surf | null; seed: number }
const cache = new Map<string, THREE.BufferGeometry>();
const geo = (key: string, make: () => THREE.BufferGeometry) => { let g = cache.get(key); if (!g) { g = make(); cache.set(key, g); } return g; };
const color = new THREE.Color();
const nm = new THREE.Matrix3();
const v = new THREE.Vector3();

/** Collects primitives and welds them into one geometry per layer. */
export class Kit {
  private layers: Record<Layer, Piece[]> = { solid: [], glass: [], screen: [], holo: [], led: [] };
  private m = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  private seed = 1;

  /** Runs fn inside a moved and rotated frame. */
  at(x: number, y: number, z: number, ry: number, fn: () => void, rx = 0, rz = 0, sc = 1): this {
    this.stack.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sc, sc, sc)));
    fn();
    this.m = this.stack.pop()!;
    return this;
  }
  private push(layer: Layer, g: THREE.BufferGeometry, x: number, y: number, z: number, s: Surf | null, rx = 0, ry = 0, rz = 0, sc?: THREE.Vector3) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), sc ?? new THREE.Vector3(1, 1, 1));
    this.layers[layer].push({ g, m: this.m.clone().multiply(m), s, seed: this.seed++ });
    return this;
  }
  /** Sharp box. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, s: Surf, rx = 0, ry = 0, rz = 0) {
    return this.push('solid', geo('box', () => new THREE.BoxGeometry(1, 1, 1)), x, y, z, s, rx, ry, rz, new THREE.Vector3(w, h, d));
  }
  /** Box with bevelled edges, for anything the player sees up close. */
  rbox(w: number, h: number, d: number, x: number, y: number, z: number, s: Surf, r = 0.04, rx = 0, ry = 0, rz = 0) {
    const rr = Math.min(r, w / 2.1, h / 2.1, d / 2.1);
    return this.push('solid', geo(`r${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${rr.toFixed(3)}`, () => new RoundedBoxGeometry(w, h, d, 1, rr)), x, y, z, s, rx, ry, rz);
  }
  cyl(r1: number, r2: number, h: number, x: number, y: number, z: number, s: Surf, seg = 20, rx = 0, rz = 0, ry = 0) {
    return this.push('solid', geo(`c${r1},${r2},${h.toFixed(3)},${seg}`, () => new THREE.CylinderGeometry(r1, r2, h, seg)), x, y, z, s, rx, ry, rz);
  }
  sph(r: number, x: number, y: number, z: number, s: Surf, seg = 16, sy = 1) {
    return this.push('solid', geo(`s${seg}`, () => new THREE.SphereGeometry(1, seg, Math.max(8, seg - 4))), x, y, z, s, 0, 0, 0, new THREE.Vector3(r, r * sy, r));
  }
  tor(R: number, r: number, x: number, y: number, z: number, s: Surf, rx = 0, ry = 0, rz = 0, arc = Math.PI * 2, seg = 32) {
    return this.push('solid', geo(`t${R},${r},${arc.toFixed(2)},${seg}`, () => new THREE.TorusGeometry(R, r, 8, seg, arc)), x, y, z, s, rx, ry, rz);
  }
  cone(r: number, h: number, x: number, y: number, z: number, s: Surf, seg = 16, rx = 0, rz = 0) { return this.cyl(0.001, r, h, x, y, z, s, seg, rx, rz); }
  ico(r: number, x: number, y: number, z: number, s: Surf, detail = 0) {
    return this.push('solid', geo(`i${detail}`, () => new THREE.IcosahedronGeometry(1, detail)), x, y, z, s, 0, 0, 0, new THREE.Vector3(r, r, r));
  }
  /** Pipe through a list of points. */
  pipe(pts: [number, number, number][], r: number, s: Surf, seg = 8) {
    const curve = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < pts.length; i++) curve.add(new THREE.LineCurve3(new THREE.Vector3(...pts[i - 1]), new THREE.Vector3(...pts[i])));
    for (let i = 1; i < pts.length; i++) {
      const a = new THREE.Vector3(...pts[i - 1]), b = new THREE.Vector3(...pts[i]);
      const len = a.distanceTo(b);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
      const c = a.add(b).multiplyScalar(0.5);
      this.push('solid', geo(`c${r},${r},1,${seg}`, () => new THREE.CylinderGeometry(r, r, 1, seg)), c.x, c.y, c.z, s, e.x, e.y, e.z, new THREE.Vector3(1, len, 1));
      if (i > 1) this.sph(r * 1.15, ...pts[i - 1], s, 8);
    }
    return this;
  }
  screen(w: number, h: number, x: number, y: number, z: number, ry = 0, rx = 0) {
    return this.push('screen', geo('plane', () => new THREE.PlaneGeometry(1, 1)), x, y, z, null, rx, ry, 0, new THREE.Vector3(w, h, 1));
  }
  glass(w: number, h: number, d: number, x: number, y: number, z: number) { return this.push('glass', geo('box', () => new THREE.BoxGeometry(1, 1, 1)), x, y, z, null, 0, 0, 0, new THREE.Vector3(w, h, d)); }
  glassCyl(r: number, h: number, x: number, y: number, z: number, seg = 24, rx = 0) { return this.push('glass', geo(`gc${r},${h},${seg}`, () => new THREE.CylinderGeometry(r, r, h, seg, 1, true)), x, y, z, null, rx); }
  holo(g: 'sphere' | 'ico' | 'box' | 'ring' | 'cyl' | 'cone', sx: number, sy: number, sz: number, x: number, y: number, z: number, c = 0x00d4ff, rx = 0, ry = 0, rz = 0) {
    const make: Record<typeof g, () => THREE.BufferGeometry> = {
      sphere: () => new THREE.SphereGeometry(1, 20, 14), ico: () => new THREE.IcosahedronGeometry(1, 0), box: () => new THREE.BoxGeometry(1, 1, 1),
      ring: () => new THREE.TorusGeometry(1, 0.03, 6, 40), cyl: () => new THREE.CylinderGeometry(1, 1, 1, 20, 1, true), cone: () => new THREE.CylinderGeometry(1, 0.2, 1, 20, 1, true),
    };
    return this.push('holo', geo(`h${g}`, make[g]), x, y, z, [c, 0, 0, 0], rx, ry, rz, new THREE.Vector3(sx, sy, sz));
  }
  /** Status light. Its colour follows the machine's state. */
  led(x: number, y: number, z: number, w = 0.12, h = 0.04, d = 0.02) { return this.push('led', geo('box', () => new THREE.BoxGeometry(1, 1, 1)), x, y, z, null, 0, 0, 0, new THREE.Vector3(w, h, d)); }

  /** Welds a layer. Returns null when nothing was added to it. */
  weld(layer: Layer): THREE.BufferGeometry | null {
    const ps = this.layers[layer];
    if (!ps.length) return null;
    let nv = 0, ni = 0;
    for (const p of ps) { nv += p.g.attributes.position.count; ni += p.g.index ? p.g.index.count : p.g.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    const col = layer === 'solid' || layer === 'holo' ? new Float32Array(nv * 3) : null;
    const mat = layer === 'solid' ? new Float32Array(nv * 3) : null;
    const uv = layer === 'screen' ? new Float32Array(nv * 2) : null;
    const seed = layer === 'screen' ? new Float32Array(nv) : null;
    let o = 0, io = 0;
    for (const p of ps) {
      const P = p.g.attributes.position, N = p.g.attributes.normal, T = p.g.attributes.uv;
      nm.getNormalMatrix(p.m);
      if (p.s) color.set(p.s[0]);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(p.m).toArray(pos, (o + i) * 3);
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, (o + i) * 3);
        if (col) color.toArray(col, (o + i) * 3);
        if (mat && p.s) { mat[(o + i) * 3] = p.s[1]; mat[(o + i) * 3 + 1] = p.s[2]; mat[(o + i) * 3 + 2] = p.s[3]; }
        if (uv) { uv[(o + i) * 2] = T.getX(i); uv[(o + i) * 2 + 1] = T.getY(i); seed![o + i] = p.seed * 1.618; }
      }
      if (p.g.index) for (let i = 0; i < p.g.index.count; i++) idx[io++] = p.g.index.getX(i) + o;
      else for (let i = 0; i < P.count; i++) idx[io++] = o + i;
      o += P.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (col) g.setAttribute(layer === 'solid' ? 'color' : 'aCol', new THREE.BufferAttribute(col, 3));
    if (mat) g.setAttribute('aMat', new THREE.BufferAttribute(mat, 3));
    if (uv) { g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed!, 1)); }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }
  /** Welds every layer into meshes under one group. */
  build(solid: THREE.Material = MAT.uber, shadow = true): THREE.Group {
    const grp = new THREE.Group();
    const add = (l: Layer, m: THREE.Material) => { const g = this.weld(l); if (g) { const x = new THREE.Mesh(g, m); if (l === 'solid') { x.castShadow = shadow; x.receiveShadow = true; } x.userData.own = true; grp.add(x); } };
    add('solid', solid); add('screen', MAT.screen); add('glass', MAT.glass); add('holo', MAT.holo); add('led', MAT.led.ok);
    return grp;
  }
}

/** Frees geometries that belong to a world. Shared caches and materials stay alive. */
export function disposeTree(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry && m.userData.own) m.geometry.dispose();
    if ((c as THREE.DirectionalLight).isDirectionalLight) (c as THREE.DirectionalLight).dispose();
    if ((c as THREE.InstancedMesh).isInstancedMesh) (c as THREE.InstancedMesh).dispose();
    if (m.userData.ownMat) { const x = m.material as THREE.MeshBasicMaterial; x.map?.dispose(); x.dispose(); }
  });
}
