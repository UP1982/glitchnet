import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FULL_VERT } from './Shaders';

/** Screen-space ambient occlusion from the depth buffer. Normals are rebuilt from depth derivatives. */
export class OcclusionPass extends Pass {
  private quad: FullScreenQuad;
  private mat: THREE.ShaderMaterial;
  constructor(private cam: THREE.PerspectiveCamera) {
    super();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uInv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() } },
      vertexShader: FULL_VERT, depthTest: false, depthWrite: false,
      fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse,tDepth; uniform mat4 uInv,uProj; varying vec2 vUv;
vec3 vp(vec2 uv){ float d=texture2D(tDepth,uv).x; vec4 p=uInv*vec4(vec3(uv,d)*2.-1.,1.); return p.xyz/p.w; }
void main(){
  vec4 col=texture2D(tDiffuse,vUv); float d0=texture2D(tDepth,vUv).x; if(d0>=.99999){gl_FragColor=col;return;}
  vec3 p=vp(vUv); vec3 n=normalize(cross(dFdx(p),dFdy(p)));
  float ang=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831; float occ=0.; float rad=.55;
  for(int i=0;i<14;i++){ float fi=float(i)+.5; float r=sqrt(fi/14.)*rad; float a=ang+fi*2.39996; vec2 off=vec2(cos(a),sin(a))*r*vec2(uProj[0][0],uProj[1][1])*.5/max(.3,-p.z);
    vec3 q=vp(vUv+off)-p; float l=length(q); occ+=max(0.,dot(n,q)/(l+.001)-.12)*smoothstep(rad*2.,rad*.4,l); }
  float ao=clamp(1.-occ/14.*2.1,0.,1.); gl_FragColor=vec4(col.rgb*mix(ao,1.,smoothstep(.6,2.5,dot(col.rgb,vec3(.33)))),col.a);
}` });
    this.quad = new FullScreenQuad(this.mat);
  }
  override render(gl: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    this.mat.uniforms.tDiffuse.value = read.texture;
    this.mat.uniforms.tDepth.value = read.depthTexture;
    this.mat.uniforms.uInv.value.copy(this.cam.projectionMatrixInverse);
    this.mat.uniforms.uProj.value.copy(this.cam.projectionMatrix);
    gl.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(gl);
  }
  override dispose() { this.mat.dispose(); this.quad.dispose(); }
}
