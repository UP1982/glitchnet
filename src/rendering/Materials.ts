import * as THREE from 'three';
import { CABLE_FRAG, CABLE_VERT, HOLO_FRAG, HOLO_VERT, NOISE, SCREEN_FRAG, SCREEN_VERT } from './Shaders';

/** Uniforms shared by every material, so the whole world can react to one number. */
export const U = {
  uTime: { value: 0 },
  uCorrupt: { value: 0 },
  uGlitch: { value: 0 },
  uPower: { value: 1 },
  uMsg: { value: 0 },
  uMsgTex: { value: null as THREE.Texture | null },
  uScanPos: { value: new THREE.Vector3() },
  uScan: { value: -1 },
};

/** Surface description baked into vertices: colour, roughness, metalness, emission (negative selects a pattern). */
export type Surf = [color: number, rough: number, metal: number, emit: number];
export const PAT = { floor: -1, wall: -2, hazard: -3, city: -4, grate: -5, digital: -6, ceiling: -7 };

export const S = {
  white: [0xdfe5ec, 0.38, 0.05, 0], panel: [0xc9d2dc, 0.45, 0.1, 0], grey: [0x5b6677, 0.5, 0.35, 0], dark: [0x1c2433, 0.42, 0.7, 0],
  black: [0x0a0d13, 0.6, 0.3, 0], steel: [0x9aa5b4, 0.28, 0.95, 0], copper: [0xc77b48, 0.3, 0.95, 0], gold: [0xe0b050, 0.25, 1, 0], rubber: [0x11141a, 0.92, 0, 0],
  ceramic: [0xb9a894, 0.6, 0, 0], wood: [0x6b4c36, 0.65, 0, 0], leaf: [0x2f7d4a, 0.7, 0, 0], fabric: [0x2a3a55, 0.95, 0, 0], skin: [0xc98f6b, 0.7, 0, 0],
  blue: [0x00d4ff, 0.4, 0, 1.7], violet: [0x8b5cf6, 0.4, 0, 1.9], green: [0x00ffa3, 0.4, 0, 1.4], amber: [0xffb020, 0.4, 0, 1.7], red: [0xff1744, 0.4, 0, 2.1],
  lamp: [0xe6f2ff, 0.4, 0, 2.6], warm: [0xffe2b8, 0.4, 0, 2], dimblue: [0x0a4e66, 0.5, 0, 0.8],
  floor: [0x2a3240, 0.3, 0.55, PAT.floor], wall: [0xd3dbe4, 0.45, 0.06, PAT.wall], hazard: [0xffb020, 0.6, 0.1, PAT.hazard], city: [0x10151f, 0.5, 0.4, PAT.city],
  grate: [0x39424f, 0.45, 0.85, PAT.grate], digital: [0x0c1020, 0.35, 0.6, PAT.digital], ceil: [0x3b4555, 0.7, 0.2, PAT.ceiling],
} satisfies Record<string, Surf>;

const FRAG_HEAD = /* glsl */ `
varying vec3 vMat; varying vec3 vWp; varying vec3 vWn; uniform float uTime,uCorrupt,uPower,uScan,uWear; uniform vec3 uScanPos; uniform vec4 uTint;
${NOISE}
vec3 gEmit; float gRough;
void surfacePattern(inout vec3 col){
  gEmit=vec3(0.); gRough=0.;
  vec3 n=abs(vWn); vec2 p=n.y>.6?vWp.xz:(n.x>n.z?vWp.zy:vWp.xy);
  if(vMat.z>=0.){ gEmit=col*vMat.z; if(uTint.a>0.&&vMat.y<.2){ float hi=max(col.r,max(col.g,col.b)),lo=min(col.r,min(col.g,col.b)); if(lo>.3) col=mix(col,uTint.rgb*hi,uTint.a);} return; }
  float id=floor(.5-vMat.z);
  if(id<1.5){ vec2 g=abs(fract(p)-.5); float m=max(g.x,g.y); float v=h21(floor(p)); col*=.8+.35*v; col*=1.-.7*smoothstep(.478,.492,m); gRough=(v-.5)*.2+.12*vnoise(vec3(p*5.,1.)); vec2 b=abs(fract(p*.5)-.5); col+=vec3(0.,.035,.05)*smoothstep(.494,.498,max(b.x,b.y)); }
  else if(id<2.5){ vec2 q=p*vec2(.5,.75); vec2 g=abs(fract(q)-.5); float m=max(g.x*1.,g.y); float v=h21(floor(q)); col*=.9+.12*v; col*=1.-.62*smoothstep(.484,.492,m); vec2 b=fract(q)-.5; float bolt=smoothstep(.022,.016,length((abs(b)-vec2(.44,.43))*vec2(2.,1.33))); col*=1.-bolt*.4; gRough=(v-.5)*.12; }
  else if(id<3.5){ float s=step(.5,fract((p.x+p.y)*1.6)); col=mix(vec3(.012),col,s); }
  else if(id<4.5){ vec2 q=p*vec2(.32,.28); vec2 c=floor(q); vec2 f=fract(q); float on=step(.56,h21(c+floor(vWp.xz.yx*.013)*7.)); float w=step(.2,f.x)*step(f.x,.8)*step(.25,f.y)*step(f.y,.8); vec3 lc=mix(vec3(1.,.55,.2),vec3(.25,.7,1.),step(.62,h21(c*1.7))); gEmit=lc*on*w*(.25+.6*h21(c+3.))*step(n.y,.5); }
  else if(id<5.5){ vec2 g=abs(fract(p*vec2(6.,3.))-.5); float hole=step(g.x,.36)*step(g.y,.3); col*=1.-.88*hole; }
  else if(id<6.5){ vec2 q=p; vec2 g=abs(fract(q)-.5); float l=smoothstep(.485,.5,max(g.x,g.y)); vec2 g2=abs(fract(q*4.)-.5); float l2=smoothstep(.46,.5,max(g2.x,g2.y)); float pulse=pow(.5+.5*sin(vWp.x*.35+vWp.z*.42-uTime*1.4),8.); vec3 ec=mix(vec3(0.,.45,.8),vec3(.3,.06,.8),.5+.5*sin(vWp.x*.07+vWp.z*.05)); gEmit=ec*(l*(.35+pulse*1.4)+l2*.02); float v=h21(floor(q)+floor(uTime*.4+h21(floor(q))*9.)); gEmit+=ec*step(.985,v)*.5; }
  else { vec2 g=abs(fract(p*.5)-.5); col*=1.-.6*smoothstep(.47,.49,max(g.x,g.y)); }
}
vec3 corruptionVeins(){
  if(uCorrupt<.02) return vec3(0.);
  float n=vnoise(vWp*.55+vec3(0.,uTime*.04,0.)); float r=1.-abs(2.*vnoise(vWp*1.9+n*2.)-1.); float v=pow(r,16.)*smoothstep(1.-uCorrupt,1.25-uCorrupt,n+.12);
  float b=step(.992-uCorrupt*.012,h31(floor(vWp*5.)+floor(uTime*6.)));
  return mix(vec3(1.,.012,.08),vec3(.28,.08,.95),vnoise(vWp*.3+7.))*(v*2.2+b*.7*uCorrupt);
}`;

export interface UberOptions { tint?: number; tintAmount?: number; side?: THREE.Side }
/** One PBR material for nearly everything. Whole machines and rooms collapse into single draw calls. */
export function makeUber(o: UberOptions = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: o.side ?? THREE.FrontSide });
  const c = new THREE.Color(o.tint ?? 0xffffff);
  const tint = { value: new THREE.Vector4(c.r, c.g, c.b, o.tintAmount ?? 0) };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { uTint: tint, uWear: { value: 0 } });
    sh.vertexShader = `attribute vec3 aMat; varying vec3 vMat; varying vec3 vWp; varying vec3 vWn; uniform float uTime,uGlitch;\n${sh.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMat=aMat; mat4 wm=modelMatrix;
        #ifdef USE_INSTANCING
          wm=modelMatrix*instanceMatrix;
        #endif
        vec4 wpos=wm*vec4(transformed,1.); vWp=wpos.xyz; vWn=normalize(mat3(wm)*objectNormal);
        if(uGlitch>.001){ float sl=floor(wpos.y*5.)+floor(uTime*11.)*3.1; float r=fract(sin(sl*12.9898)*43758.5453); transformed.x+=step(1.-uGlitch*.25,r)*(fract(r*91.7)-.5)*.5*uGlitch; }`);
    sh.fragmentShader = `${FRAG_HEAD}\n${sh.fragmentShader}`
      .replace('#include <color_fragment>', '#include <color_fragment>\n surfacePattern(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vMat.x+gRough+(vnoise(vWp*9.)-.5)*.1,.06,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMat.y;')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance=gEmit*uPower+corruptionVeins();
        if(uScan>=0.){ float d=distance(vWp,uScanPos); totalEmissiveRadiance+=vec3(0.,.6,1.)*smoothstep(1.2,0.,abs(d-uScan))*exp(-d*.07)*.8; }`);
  };
  m.customProgramCacheKey = () => 'uber1';
  return m;
}

const fogU = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
export const makeScreen = () => new THREE.ShaderMaterial({ uniforms: { ...fogU(), ...U }, vertexShader: SCREEN_VERT, fragmentShader: SCREEN_FRAG, fog: true });
export const makeHolo = (alpha = 1) => new THREE.ShaderMaterial({ uniforms: { ...U, uAlpha: { value: alpha } }, vertexShader: HOLO_VERT, fragmentShader: HOLO_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
export const makeCable = () => new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: CABLE_VERT, fragmentShader: CABLE_FRAG });
const led = (c: number, k = 3) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });

export const SKINS = [
  { name: 'Standard', tint: 0xffffff, amount: 0 }, { name: 'Graphite', tint: 0x4a5160, amount: 0.95 }, { name: 'Signal Orange', tint: 0xff8a3c, amount: 0.9 },
  { name: 'Deep Teal', tint: 0x1f8a8a, amount: 0.9 }, { name: 'Violet Glass', tint: 0x9a7bf0, amount: 0.85 },
];

/** Materials are created once and shared by every mesh in the game. */
export const MAT = {
  uber: makeUber(),
  skins: SKINS.map((s) => makeUber({ tint: s.tint, tintAmount: s.amount })),
  screen: makeScreen(),
  holo: makeHolo(),
  cable: makeCable(),
  glass: new THREE.MeshStandardMaterial({ color: 0x9fd8ea, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6 }),
  led: { ok: led(0x00ffa3), slow: led(0xffb020), off: led(0x182030, 1), failed: led(0xff1744, 4) },
  pip: led(0x00d4ff, 1.8),
};

let msgCanvas: HTMLCanvasElement | null = null;
/** Text shown on every display at once during the takeover. */
export function setScreenMessage(text: string): void {
  msgCanvas ??= document.createElement('canvas');
  msgCanvas.width = 512; msgCanvas.height = 256;
  const g = msgCanvas.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const words = text.split(' ');
  const lines: string[] = [];
  g.font = '700 46px ui-monospace, Menlo, monospace';
  for (const w of words) { const l = lines[lines.length - 1]; if (l && g.measureText(`${l} ${w}`).width < 470) lines[lines.length - 1] = `${l} ${w}`; else lines.push(w); }
  lines.forEach((l, i) => g.fillText(l, 256, 128 + (i - (lines.length - 1) / 2) * 56));
  if (!U.uMsgTex.value) { U.uMsgTex.value = new THREE.CanvasTexture(msgCanvas); }
  U.uMsgTex.value.needsUpdate = true;
}
