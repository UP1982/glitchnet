export type Preset = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type Action =
  | 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'jump' | 'crouch' | 'interact' | 'flashlight' | 'build' | 'rotate'
  | 'manage' | 'map' | 'inventory' | 'perspective' | 'pause' | 'use' | 'nextTool' | 'undo';

export interface Settings {
  preset: Preset;
  resolution: number; shadows: 0 | 1 | 2 | 3; textures: 'low' | 'high'; aa: 'none' | 'smaa' | 'msaa'; ao: boolean; bloom: number; reflections: boolean;
  particles: number; viewDistance: number; motionBlur: boolean; glitch: number; fpsLimit: number; dynamicRes: boolean; showFps: boolean;
  volume: { master: number; music: number; sfx: number; dialogue: number; ambient: number };
  sensitivity: number; invertY: boolean; fov: number; bob: boolean; shake: boolean; toggleSprint: boolean; toggleCrouch: boolean;
  difficulty: 'story' | 'normal' | 'hard'; horror: number; simplified: boolean; puzzleHints: boolean; tutorial: boolean;
  subtitles: boolean; textSize: number; colorblind: 'none' | 'protan' | 'deutan' | 'tritan'; reducedMotion: boolean; reducedFlashing: boolean; reducedDistortion: boolean; noLoud: boolean;
  touchScale: number; touchSwap: boolean; touchOpacity: number;
  keys: Record<Action, string>;
}

export const DEFAULT_KEYS: Record<Action, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', jump: 'Space', crouch: 'ControlLeft', interact: 'KeyE', flashlight: 'KeyF',
  build: 'KeyB', rotate: 'KeyR', manage: 'Tab', map: 'KeyM', inventory: 'KeyI', perspective: 'KeyV', pause: 'Escape', use: 'KeyQ', nextTool: 'KeyX', undo: 'KeyZ',
};
export const ACTION_LABEL: Record<Action, string> = {
  forward: 'Move forward', back: 'Move back', left: 'Move left', right: 'Move right', sprint: 'Sprint', jump: 'Jump', crouch: 'Crouch', interact: 'Interact', flashlight: 'Flashlight',
  build: 'Build menu', rotate: 'Rotate object', manage: 'Management', map: 'Map', inventory: 'Inventory', perspective: 'Change view', pause: 'Pause', use: 'Use tool', nextTool: 'Next tool', undo: 'Undo construction',
};

type Gfx = Pick<Settings, 'resolution' | 'shadows' | 'textures' | 'aa' | 'ao' | 'bloom' | 'reflections' | 'particles' | 'viewDistance' | 'motionBlur'>;
export const PRESETS: Record<Exclude<Preset, 'custom'>, Gfx> = {
  low: { resolution: 0.6, shadows: 0, textures: 'low', aa: 'none', ao: false, bloom: 0, reflections: false, particles: 0.3, viewDistance: 70, motionBlur: false },
  medium: { resolution: 0.75, shadows: 1, textures: 'high', aa: 'smaa', ao: false, bloom: 0.8, reflections: true, particles: 0.6, viewDistance: 100, motionBlur: false },
  high: { resolution: 0.9, shadows: 2, textures: 'high', aa: 'smaa', ao: false, bloom: 1, reflections: true, particles: 1, viewDistance: 140, motionBlur: false },
  ultra: { resolution: 1, shadows: 3, textures: 'high', aa: 'msaa', ao: true, bloom: 1, reflections: true, particles: 1.5, viewDistance: 180, motionBlur: false },
};

export function defaultSettings(mobile = false): Settings {
  const preset = mobile ? 'low' : 'medium';
  return {
    preset, ...PRESETS[preset], glitch: 1, fpsLimit: 0, dynamicRes: true, showFps: false,
    volume: { master: 0.8, music: 0.6, sfx: 0.8, dialogue: 0.8, ambient: 0.7 },
    sensitivity: 1, invertY: false, fov: 74, bob: true, shake: true, toggleSprint: false, toggleCrouch: false,
    difficulty: 'normal', horror: 1, simplified: false, puzzleHints: true, tutorial: true,
    subtitles: true, textSize: 1, colorblind: 'none', reducedMotion: false, reducedFlashing: false, reducedDistortion: false, noLoud: false,
    touchScale: 1, touchSwap: false, touchOpacity: 0.7, keys: { ...DEFAULT_KEYS },
  };
}

/** Fills in anything missing from an older or damaged settings record. */
export function mergeSettings(base: Settings, saved: unknown): Settings {
  if (!saved || typeof saved !== 'object') return base;
  const o = saved as Partial<Settings>;
  const out = { ...base } as unknown as Record<string, unknown>;
  for (const k of Object.keys(base) as (keyof Settings)[]) if (o[k] !== undefined && typeof o[k] === typeof base[k]) out[k] = o[k];
  const r = out as unknown as Settings;
  r.volume = { ...base.volume, ...(o.volume ?? {}) };
  r.keys = { ...base.keys, ...(o.keys ?? {}) };
  return r;
}

export const keyLabel = (code: string) =>
  code.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'Shift').replace('ControlLeft', 'Ctrl').replace('Escape', 'Esc').replace('Arrow', '').replace('Mouse0', 'Click');
