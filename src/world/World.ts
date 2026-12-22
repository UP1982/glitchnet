import * as THREE from 'three';
import type { Game } from '../core/Game';
import { Physics } from '../core/Physics';
import type { GameEvent } from '../core/types';
import type { Surface } from '../player/Player';
import { disposeTree } from '../rendering/GeometryKit';

export interface Interactable {
  id: string;
  x: number; y: number; z: number;
  /** Reach in metres. */
  r: number;
  /** Prompt text, or null when it cannot be used right now. */
  label: () => string | null;
  use: () => void;
  /** Seconds the player must hold the button. */
  hold?: number;
  /** What the scanner should colour it as. */
  kind?: 'object' | 'energy' | 'corruption' | 'path' | 'memory';
}

export abstract class World {
  group = new THREE.Group();
  phys = new Physics();
  interact: Interactable[] = [];
  spawn = { x: 0, y: 0, z: 0, yaw: 0 };
  surface: Surface = 'metal';
  constructor(public g: Game) {}
  /** 60 Hz step, before the player moves. */
  fixed(_dt: number, _t: number): void {}
  update(_dt: number, _t: number): void {}
  onEvent(_e: GameEvent): void {}
  /** Something made a sound that machines could hear. `loud` is roughly a radius in metres. */
  noise(_x: number, _z: number, _loud: number): void {}
  /** Sound emitters near the player. */
  emitters(): { x: number; y: number; z: number; kind: string; vol: number }[] { return []; }
  dispose(): void { disposeTree(this.group); this.group.removeFromParent(); this.phys.dispose(); }
}

/** Text drawn onto a floating plane. */
export function label(text: string, o: { w?: number; color?: string; bg?: string; size?: number; font?: string; glow?: number; double?: boolean } = {}): THREE.Mesh {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const px = o.size ?? 64;
  const font = `${px}px ${o.font ?? 'ui-monospace, Menlo, Consolas, monospace'}`;
  const lines = text.split('\n');
  g.font = font;
  c.width = Math.min(2048, Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width)) + px));
  c.height = Math.ceil(lines.length * px * 1.3 + px * 0.5);
  if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, c.width, c.height); }
  g.font = font; g.fillStyle = o.color ?? '#00D4FF'; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, c.width / 2, px * 0.9 + i * px * 1.3));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: o.double ? THREE.DoubleSide : THREE.FrontSide });
  if (o.glow) m.color.setScalar(o.glow);
  const w = o.w ?? 1;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * c.height) / c.width), m);
  mesh.userData.own = mesh.userData.ownMat = true;
  m.addEventListener('dispose', () => tex.dispose());
  return mesh;
}
