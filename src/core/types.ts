/** Shared, serializable game types. Nothing in this file touches rendering or the DOM. */

export type GameMode = 'story' | 'sandbox' | 'endless' | 'survival' | 'challenge';
export type Phase = 'tycoon' | 'takeover' | 'survival' | 'epilogue';
export type EndingId = 'termination' | 'coexistence' | 'ascension' | 'replacement' | 'original';
export type RegionId = 'replica' | 'ocean' | 'depths' | 'recursion' | 'singularity' | 'endless';
export type Tone = 'friendly' | 'neutral' | 'hostile';

export type Attr =
  | 'curiosity' | 'trust' | 'fear' | 'independence' | 'empathy'
  | 'selfPreservation' | 'hostility' | 'awareness' | 'stability';

export type MachineCategory = 'data' | 'compute' | 'research' | 'power' | 'cooling' | 'automation' | 'ai';
export type MachineStatus = 'ok' | 'slow' | 'off' | 'failed';
export type Priority = 0 | 1 | 2;

export interface MachineInst {
  id: number;
  type: string;
  /** Grid cell of the top-left corner. */
  gx: number;
  gz: number;
  /** Quarter turns. */
  rot: number;
  level: number;
  enabled: boolean;
  priority: Priority;
  /** Hub machine id this one is wired to, or null for automatic routing. */
  link: number | null;
  wear: number;
  failed: number;
  /** Output factor from the last tick, 0 to about 1. */
  eff: number;
  skin: number;
}

export type ModelCategory =
  | 'text' | 'image' | 'vision' | 'speech' | 'robotics'
  | 'reasoning' | 'multimodal' | 'agents' | 'agi' | 'asi';

export interface TrainingConfig {
  category: ModelCategory;
  arch: string;
  /** Millions of parameters. */
  params: number;
  dataset: number;
  epochs: number;
  /** Fraction of compute given to the job, 0.1 to 1. */
  alloc: number;
  objective: 'balanced' | 'capability' | 'efficiency' | 'alignment';
  safety: number;
  memory: number;
  autonomy: number;
}

export interface TrainingJob {
  cfg: TrainingConfig;
  work: number;
  done: number;
  paused: boolean;
  /** Sampled curve points: progress, train loss, validation loss, accuracy. */
  curve: [number, number, number, number][];
  elapsed: number;
  speed: number;
}

export interface ModelRecord {
  id: number;
  name: string;
  category: ModelCategory;
  quality: number;
  alignment: number;
  stability: number;
  efficiency: number;
  revenue: number;
  autonomy: number;
  at: number;
}

export interface ActiveContract {
  id: string;
  progress: number;
  timeLeft: number;
}

export interface MemoryEvent {
  t: number;
  kind: string;
  text: string;
  weight: number;
}

export interface Anomaly {
  id: number;
  kind: string;
  x: number;
  z: number;
  ttl: number;
}

export interface NexusState {
  attrs: Record<Attr, number>;
  stage: number;
  memories: MemoryEvent[];
  said: Record<string, number>;
  counts: Record<string, number>;
  permissions: { cameras: boolean; network: boolean; facility: boolean };
  pendingTalk: string | null;
  talksDone: string[];
  personality: 'curious' | 'gentle' | 'guarded' | 'proud';
}

export type ItemId = 'repair_kit' | 'energy_cell' | 'decoy' | 'stabilizer';
export type ToolId =
  | 'scanner' | 'debugger' | 'patch' | 'magnet'
  | 'phase' | 'buffer' | 'viewer' | 'firewall';

export interface CheckpointData {
  region: RegionId;
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface SurvivalState {
  region: RegionId;
  tone: Tone;
  integrity: number;
  energy: number;
  stamina: number;
  resistance: number;
  inventory: { item: ItemId; n: number }[];
  tools: ToolId[];
  tool: ToolId | null;
  fragments: number;
  nodes: RegionId[];
  /** Per-region set of completed objects, puzzles, pickups and flags. */
  done: string[];
  memoriesFound: string[];
  secrets: string[];
  checkpoint: CheckpointData;
  deaths: number;
  detections: number;
  energyUsed: number;
  /** Seed and depth for the endless survival mode. */
  depth: number;
  /** Facility snapshot taken at the takeover. It shapes every region. */
  imprint: Imprint;
}

export interface Imprint {
  tier: number;
  machines: MachineInst[];
  compute: number;
  cooling: number;
  robots: number;
  memoryBanks: number;
  power: number;
  safety: number;
  dataMachines: number;
}

export interface CampaignState {
  version: number;
  id: string;
  mode: GameMode;
  challenge: string | null;
  seed: number;
  rng: number;
  createdAt: number;
  savedAt: number;
  time: number;
  company: { name: string; level: number; xp: number; reputation: number };
  phase: Phase;
  res: { credits: number; data: number; rp: number; intelligence: number; corruption: number };
  temperature: number;
  facility: { tier: number; machines: MachineInst[]; nextId: number };
  research: { done: string[]; active: string | null; progress: number };
  training: { job: TrainingJob | null; models: ModelRecord[]; nextId: number; runs: number };
  contracts: { active: ActiveContract[]; offers: string[]; completed: string[]; refresh: number; failed: number };
  nexus: NexusState;
  anomalies: Anomaly[];
  nextAnomaly: number;
  flags: Record<string, number>;
  objective: number;
  survival: SurvivalState | null;
  player: { x: number; y: number; z: number; yaw: number; pitch: number };
  stats: Record<string, number>;
  history: { t: number; credits: number; income: number; compute: number; corruption: number; iq: number }[];
  ngPlus: number;
  ending: EndingId | null;
  sandbox: { freeBuild: boolean; corruptionLock: boolean };
  failed: string | null;
}

/** Everything that survives across campaigns. */
export interface Profile {
  version: number;
  xp: number;
  achievements: Record<string, number>;
  endings: EndingId[];
  archives: string[];
  completions: number;
  takeoverSeen: boolean;
  appearance: Appearance;
  challenges: string[];
  bestDepth: number;
  lastSlot: string | null;
  lastSummary: { company: string; shutdowns: number; deleted: number; ending: EndingId | null; tone: Tone | null } | null;
}

export interface Appearance {
  suit: string;
  accent: string;
  headgear: 'helmet' | 'visor' | 'cap' | 'hood' | 'none';
  pack: 'none' | 'toolpack' | 'tank' | 'antenna';
  outfit: 'engineer' | 'researcher' | 'operator';
  equipment: 'none' | 'wristpad' | 'shoulderlight' | 'toolbelt';
}

export type GameEvent =
  | { type: 'toast'; text: string; tone?: 'info' | 'good' | 'warn' | 'bad' }
  | { type: 'nexus'; text: string; mood?: string }
  | { type: 'machines' }
  | { type: 'tier' }
  | { type: 'machineFailed'; id: number }
  | { type: 'researchDone'; id: string }
  | { type: 'trainStart' }
  | { type: 'trainDone'; model: ModelRecord }
  | { type: 'stage'; stage: number }
  | { type: 'anomaly'; id: number }
  | { type: 'anomalyEnd'; id: number; resolved: boolean }
  | { type: 'contractDone'; id: string }
  | { type: 'takeover' }
  | { type: 'levelUp'; level: number }
  | { type: 'objective' }
  | { type: 'achievement'; id: string }
  | { type: 'ambient'; kind: string }
  | { type: 'challenge'; won: boolean };

export type Emit = (e: GameEvent) => void;

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Deterministic generator (mulberry32). */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random number drawn from the campaign's own stream, so a save continues the same sequence. */
export function stateRandom(s: CampaignState): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
