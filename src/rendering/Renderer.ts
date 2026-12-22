import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OcclusionPass } from './PostProcessing';
import { FINAL_FRAG, FULL_VERT } from './Shaders';
import { LightPool } from './Lighting';
import type { Settings } from '../core/Settings';

export interface PostState { glitch: number; aberration: number; vignette: number; grain: number; fade: number; fadeColor: number; hurt: number; scan: number; distort: number; saturate: number }

/** Owns the WebGL context, the camera, postprocessing and quality scaling. */
export class Renderer {
  gl: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(72, 1, 0.05, 900);
  lights: LightPool;
  post: PostState = { glitch: 0, aberration: 0.0015, vignette: 0.5, grain: 0.025, fade: 1, fadeColor: 0x000000, hurt: 0, scan: 0, distort: 0, saturate: 1 };
  fps = 60;
  private composer!: EffectComposer;
  private final!: ShaderPass;
  private bloom: UnrealBloomPass | null = null;
  private scale = 1;
  private slow = 0;
  private fast = 0;
  private key = '';
  private w = 0;
  private h = 0;
  constructor(public canvas: HTMLCanvasElement, private settings: () => Settings) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 0.95;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    const pm = new THREE.PMREMGenerator(this.gl);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.4;
    this.lights = new LightPool(({ low: 5, medium: 8, high: 11, ultra: 14, custom: 9 } as const)[settings().preset]);
    this.scene.add(this.lights.group);
    this.scene.add(this.camera);
    this.applySettings();
  }

  /** Rebuilds the effect chain only when something that shapes it has changed. */
  applySettings() {
    const s = this.settings();
    this.camera.far = s.viewDistance * 6;
    this.camera.updateProjectionMatrix();
    this.gl.shadowMap.enabled = s.shadows > 0;
    this.scene.environmentIntensity = s.reflections ? this.envLevel : this.envLevel * 0.45;
    const key = [s.bloom, s.ao, s.aa, s.motionBlur].join();
    if (key !== this.key) {
      this.key = key;
      this.composer?.dispose();
      const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: s.aa === 'msaa' ? 4 : 0 });
      this.composer = new EffectComposer(this.gl, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      if (s.ao) {
        for (const x of [this.composer.renderTarget1, this.composer.renderTarget2]) x.depthTexture = new THREE.DepthTexture(4, 4);
        this.composer.addPass(new OcclusionPass(this.camera));
      }
      this.bloom = s.bloom > 0 ? new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.5, 1.5) : null;
      if (this.bloom) this.composer.addPass(this.bloom);
      if (s.motionBlur) this.composer.addPass(new AfterimagePass(0.55));
      this.composer.addPass(new OutputPass());
      if (s.aa === 'smaa') this.composer.addPass(new SMAAPass());
      this.final = new ShaderPass(new THREE.ShaderMaterial({
        uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2() }, uTime: { value: 0 }, uGlitch: { value: 0 }, uAberration: { value: 0 }, uVignette: { value: 0 }, uGrain: { value: 0 }, uFade: { value: 0 }, uFadeColor: { value: new THREE.Color() }, uHurt: { value: 0 }, uHurtColor: { value: new THREE.Color(0.5, 0, 0.05) }, uScan: { value: 0 }, uDistort: { value: 0 }, uCvd: { value: 0 }, uSaturate: { value: 1 } },
        vertexShader: FULL_VERT, fragmentShader: FINAL_FRAG,
      }));
      this.composer.addPass(this.final);
      this.w = 0;
    }
    if (this.bloom) this.bloom.strength = 0.3 * s.bloom;
    this.resize(true);
  }
  envLevel = 0.4;
  setEnvironment(level: number) { this.envLevel = level; this.scene.environmentIntensity = this.settings().reflections ? level : level * 0.45; }

  resize(force = false) {
    const w = window.innerWidth, h = window.innerHeight;
    if (!force && w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    const s = this.settings();
    const pr = Math.min(window.devicePixelRatio || 1, 2) * s.resolution * (s.dynamicRes ? this.scale : 1);
    this.gl.setPixelRatio(pr);
    this.gl.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  /** Lowers render resolution when frames run long, and raises it again when there is room. */
  private adapt(dt: number) {
    const s = this.settings();
    this.fps += (1 / Math.max(dt, 0.001) - this.fps) * 0.05;
    if (!s.dynamicRes || document.hidden) return;
    const goal = s.fpsLimit > 0 ? Math.min(s.fpsLimit, 60) : 60;
    if (this.fps < goal * 0.84) { this.slow += dt; this.fast = 0; } else if (this.fps > goal * 0.96) { this.fast += dt; this.slow = 0; } else { this.slow = this.fast = 0; }
    if (this.slow > 1.2 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale - 0.1); this.slow = 0; this.resize(true); }
    if (this.fast > 8 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.05); this.fast = 0; this.resize(true); }
  }
  get resolutionScale() { return this.scale; }

  render(t: number, dt: number) {
    this.resize();
    this.adapt(dt);
    this.lights.update(this.camera.getWorldPosition(new THREE.Vector3()), t, dt);
    const s = this.settings(), p = this.post, u = this.final.uniforms;
    const calm = s.reducedDistortion ? 0.12 : 1;
    u.uRes.value.set(this.w, this.h);
    u.uTime.value = t;
    u.uGlitch.value = p.glitch * s.glitch * calm;
    u.uAberration.value = p.aberration * calm;
    u.uVignette.value = p.vignette; u.uGrain.value = p.grain; u.uFade.value = p.fade; u.uFadeColor.value.set(p.fadeColor);
    u.uHurt.value = p.hurt * (s.reducedFlashing ? 0.5 : 1); u.uScan.value = p.scan; u.uDistort.value = p.distort * calm * s.glitch;
    u.uSaturate.value = p.saturate;
    u.uCvd.value = ['none', 'protan', 'deutan', 'tritan'].indexOf(s.colorblind);
    this.composer.render(dt);
  }
}
