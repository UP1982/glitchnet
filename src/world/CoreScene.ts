import * as THREE from 'three';
import { makeRng } from '../core/types';
import { Kit, disposeTree } from '../rendering/GeometryKit';
import { MAT, S, U } from '../rendering/Materials';

const PARTICLE_VERT = /* glsl */ `attribute float aS; uniform float uTime,uSize,uSwirl; varying float vA; varying float vH;
void main(){ vec3 p=position; float a=uTime*(.05+aS*.12)*uSwirl; float c=cos(a),s=sin(a); p.xz=mat2(c,-s,s,c)*p.xz; p.y+=sin(uTime*.4+aS*40.)*.35; vec4 m=modelViewMatrix*vec4(p,1.); vA=.35+.65*fract(aS*17.); vH=aS; gl_PointSize=uSize*(.4+aS)*(220./-m.z); gl_Position=projectionMatrix*m; }`;
const PARTICLE_FRAG = /* glsl */ `uniform vec3 uA,uB; varying float vA,vH; void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.0,d); a*=a*vA; gl_FragColor=vec4(mix(uA,uB,step(.68,fract(vH*7.3)))*a*1.6,a); 
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

/** Points that swirl around an origin. Reused by the menu, the core and the Singularity. */
export function particleCloud(n: number, r0: number, r1: number, h: number, size: number, a = 0x00d4ff, b = 0x8b5cf6, seed = 5): THREE.Points {
  const rnd = makeRng(seed);
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = rnd() * 6.283, r = r0 + (r1 - r0) * Math.sqrt(rnd()); p[i * 3] = Math.cos(t) * r; p[i * 3 + 1] = (rnd() - 0.5) * h; p[i * 3 + 2] = Math.sin(t) * r; s[i] = rnd(); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
  const m = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uSize: { value: size }, uSwirl: { value: 1 }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) } }, vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const x = new THREE.Points(g, m);
  x.userData.own = x.userData.ownMat = true; x.frustumCulled = false;
  return x;
}

const LINK_FRAG = /* glsl */ `varying float vT; varying float vI; uniform float uTime,uPulse; uniform vec3 uA,uB; void main(){ float p=fract(vI*.618-uTime*.35); float d=abs(vT-p); float b=exp(-d*d*90.)*1.8; gl_FragColor=vec4(mix(uA,uB,fract(vI*.37))*(.09+b*uPulse),.09+b);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
/** Neurons on a shell, linked to their neighbours, with pulses running along the links. */
export function neuralShell(n: number, radius: number, reach: number, a = 0x00d4ff, b = 0x8b5cf6, seed = 9): THREE.Group {
  const rnd = makeRng(seed), pts: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) { const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), t = i * 2.39996; pts.push(new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r).multiplyScalar(radius * (0.72 + rnd() * 0.36))); }
  const pos: number[] = [], tt: number[] = [], ii: number[] = [];
  let id = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (pts[i].distanceTo(pts[j]) < reach) { pos.push(...pts[i].toArray(), ...pts[j].toArray()); tt.push(0, 1); id++; ii.push(id, id); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(tt, 1)); g.setAttribute('aI', new THREE.Float32BufferAttribute(ii, 1));
  const mat = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uPulse: { value: 1 }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) } }, vertexShader: 'attribute float aT,aI; varying float vT,vI; void main(){vT=aT;vI=aI;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: LINK_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const lines = new THREE.LineSegments(g, mat);
  lines.userData.own = lines.userData.ownMat = true;
  const k = new Kit();
  pts.forEach((p, i) => k.ico(radius * (i % 7 === 0 ? 0.03 : 0.014), p.x, p.y, p.z, i % 3 ? S.blue : S.violet, 1));
  const grp = k.build(MAT.uber, false);
  grp.add(lines);
  return grp;
}

/** The giant suspended core behind the main menu. Endings use it as their stage. */
export class CoreScene {
  group = new THREE.Group();
  private rings: THREE.Group[] = [];
  private shell: THREE.Group;
  private inner: THREE.Group;
  private heart: THREE.Group;
  private clouds: THREE.Points[];
  private light = new THREE.PointLight(0x00d4ff, 260, 60, 1.6);
  private key = new THREE.PointLight(0x8b5cf6, 160, 60, 1.6);
  mood: 'blue' | 'violet' | 'red' | 'white' | 'dark' = 'blue';
  private level = 1;
  constructor(particles: number) {
    const k = new Kit();
    // Circular chamber: floor, gantries, ribs and racks.
    k.cyl(26, 26, 0.4, 0, -7.2, 0, S.floor, 64); k.cyl(4.2, 5.4, 1, 0, -6.6, 0, S.dark, 48); k.tor(4.3, 0.06, 0, -6.08, 0, S.blue, Math.PI / 2, 0, 0, Math.PI * 2, 64); k.cyl(3, 1.8, 1.6, 0, 8.4, 0, S.dark, 48); k.tor(2.4, 0.08, 0, 7.6, 0, S.violet, Math.PI / 2, 0, 0, Math.PI * 2, 48);
    for (let i = 0; i < 18; i++) k.at(0, 0, 0, (i / 18) * Math.PI * 2, () => {
      k.rbox(1.1, 18, 1.2, 0, 1, -19, i % 2 ? S.dark : S.grey, 0.1); k.box(0.07, 15, 0.05, 0, 1, -18.36, i % 3 ? S.dimblue : S.blue);
      k.at(3.3, -7, -18.2, 0, () => { for (let j = 0; j < 3; j++) { k.rbox(1.3, 3.2, 1.1, -1.5 + j * 1.5, 1.6, 0, S.dark, 0.04); for (let u = 0; u < 7; u++) k.box(0.9, 0.03, 0.02, -1.5 + j * 1.5, 0.4 + u * 0.4, 0.56, (u + j + i) % 4 ? S.dimblue : S.blue); } });
      k.box(6.4, 0.16, 1.6, 3.2, 0.2, -18, S.grate); k.box(6.4, 0.05, 0.05, 3.2, 1.25, -17.25, S.steel); k.pipe([[0, 9.6, -18.4], [0, 9.8, -9], [0, 8.6, -2.4]], 0.14, i % 2 ? S.copper : S.dark);
    });
    for (let i = 0; i < 3; i++) k.at(0, 0, 0, (i / 3) * Math.PI * 2, () => { k.pipe([[1.6, 8, 0], [5.2, 5.5, 0], [6, 0, 0], [5.2, -4.6, 0], [4.4, -6.2, 0]], 0.22, S.white); k.pipe([[1.4, 7.8, 0.3], [4.8, 5.3, 0.3], [5.7, 0, 0.3], [4.9, -4.6, 0.3]], 0.06, S.copper); });
    this.group.add(k.build());
    this.shell = neuralShell(170, 3.4, 1.05); this.inner = neuralShell(60, 1.9, 1.1, 0x8b5cf6, 0x00d4ff, 3); this.group.add(this.shell, this.inner);
    const h = new Kit(); h.ico(0.75, 0, 0, 0, S.lamp, 2); h.holo('sphere', 1.15, 1.15, 1.15, 0, 0, 0, 0x00d4ff); h.holo('ico', 1.5, 1.5, 1.5, 0, 0, 0, 0x8b5cf6); this.heart = h.build(MAT.uber, false); this.group.add(this.heart);
    [4.1, 4.5, 4.95].forEach((r, i) => { const q = new Kit(); q.tor(r, 0.07, 0, 0, 0, i === 1 ? S.white : S.steel, 0, 0, 0, Math.PI * 2, 96); for (let j = 0; j < 10; j++) { const a = (j / 10) * Math.PI * 2; q.at(Math.cos(a) * r, Math.sin(a) * r, 0, 0, () => { q.rbox(0.42, 0.26, 0.3, 0, 0, 0, S.dark, 0.05); q.box(0.2, 0.05, 0.31, 0, 0, 0, j % 2 ? S.blue : S.violet); }, 0, a); } const g = q.build(); this.rings.push(g); this.group.add(g); });
    this.clouds = [particleCloud(Math.round(900 * particles), 1, 5, 8, 0.05), particleCloud(Math.round(700 * particles), 6, 17, 14, 0.035, 0x3a78a8, 0x5a4aa8, 8)];
    this.group.add(...this.clouds, this.light, this.key);
    this.key.position.set(-9, 5, 8);
  }
  update(dt: number, t: number) {
    this.shell.rotation.y += dt * 0.09; this.shell.rotation.x = Math.sin(t * 0.13) * 0.2; this.inner.rotation.y -= dt * 0.2; this.heart.rotation.y += dt * 0.4;
    this.heart.scale.setScalar(1 + Math.sin(t * 1.5) * 0.06);
    this.rings.forEach((r, i) => r.rotation.set(t * 0.07 * (i + 1), t * (0.1 - i * 0.06), t * 0.05 * (i % 2 ? -1 : 1)));
    const want = { blue: 1, violet: 0.9, red: 0.8, white: 1.8, dark: 0.05 }[this.mood];
    this.level += (want - this.level) * Math.min(1, dt * 0.9);
    this.light.color.lerp(new THREE.Color({ blue: 0x00d4ff, violet: 0x8b5cf6, red: 0xff1744, white: 0xeaf6ff, dark: 0x123040 }[this.mood]), Math.min(1, dt * 1.2));
    this.light.intensity = 260 * this.level * (1 + Math.sin(t * 1.5) * 0.1); this.key.intensity = 160 * this.level;
    U.uPower.value = Math.max(0.04, Math.min(1.25, this.level));
    for (const c of this.clouds) c.visible = this.level > 0.08;
  }
  camera(cam: THREE.PerspectiveCamera, t: number, shot = 0) {
    const a = t * 0.045 + shot * 1.7, r = 12.4 + Math.sin(t * 0.07 + shot) * 1.6;
    cam.position.set(Math.sin(a) * r, 0.6 + Math.sin(t * 0.09 + shot * 2) * 2.4, Math.cos(a) * r);
    cam.lookAt(0, 0.2, 0);
  }
  dispose() { disposeTree(this.group); this.group.removeFromParent(); }
}
