import { create } from 'zustand';
import type { EndingId, RegionId } from '../core/types';
import type { PuzzleRequest } from '../puzzles/types';
import type { SaveRecord } from '../persistence/SaveManager';

export type Screen = 'boot' | 'menu' | 'game' | 'cut';
export type Overlay = null | 'manage' | 'pause' | 'settings' | 'inventory' | 'map' | 'nexus' | 'inspect' | 'puzzle' | 'wardrobe' | 'dead' | 'choice' | 'ending' | 'challenge' | 'save' | 'archives' | 'note' | 'depth';
export type MenuPage = 'main' | 'new' | 'load' | 'multiplayer' | 'achievements' | 'archives' | 'settings' | 'credits' | 'wardrobe';
export interface Toast { id: number; text: string; tone: 'info' | 'good' | 'warn' | 'bad' }
export interface Subtitle { who: string; text: string; mood?: string }
export interface Choice { text: string; note?: string; disabled?: boolean; pick: () => void }
export interface Peer { id: string; name: string; role: string }

export interface UIState {
  screen: Screen;
  overlay: Overlay;
  page: MenuPage;
  /** Bumped several times a second. Panels re-read the simulation when it changes. */
  rev: number;
  tab: string;
  prompt: { text: string; progress: number; hold: boolean } | null;
  toasts: Toast[];
  subtitle: Subtitle | null;
  log: { t: number; text: string }[];
  puzzle: (PuzzleRequest & { done: (ok: boolean) => void; override: boolean }) | null;
  inspect: number | null;
  build: { on: boolean; type: string | null; moving: number | null; rot: number; reason: string | null; cat: string };
  banner: { title: string; sub: string } | null;
  objective: { text: string; hint: string; extra?: string } | null;
  choice: { title: string; text: string; options: Choice[]; closable: boolean } | null;
  note: { title: string; text: string; secret?: boolean } | null;
  markers: { x: number; y: number; text: string; color: string }[];
  /** 0 calm, 1 fully detected. */
  threat: number;
  threatText: string;
  cooldowns: Record<string, number>;
  active: Record<string, number>;
  ending: EndingId | null;
  cutText: { speaker: string; text: string } | null;
  challenge: boolean | null;
  region: RegionId | null;
  saves: SaveRecord[];
  saving: 'idle' | 'busy' | 'ok' | 'error';
  touch: boolean;
  speed: number;
  settingsRev: number;
  frozenUi: boolean;
  net: { status: 'off' | 'connecting' | 'on' | 'lost'; code: string; peers: Peer[]; error: string | null; me: string };
  chat: { who: string; text: string; t: number }[];
}

export const useUI = create<UIState>(() => ({
  screen: 'boot', overlay: null, page: 'main', rev: 0, tab: 'overview', prompt: null, toasts: [], subtitle: null, log: [], puzzle: null, inspect: null,
  build: { on: false, type: null, moving: null, rot: 0, reason: null, cat: 'data' }, banner: null, objective: null, choice: null, note: null, markers: [], threat: 0, threatText: '', cooldowns: {}, active: {},
  ending: null, cutText: null, challenge: null, region: null, saves: [], saving: 'idle', touch: false, speed: 1, settingsRev: 0, frozenUi: false,
  net: { status: 'off', code: '', peers: [], error: null, me: '' }, chat: [],
}));
export const ui = { get: useUI.getState, set: useUI.setState, subscribe: useUI.subscribe };
