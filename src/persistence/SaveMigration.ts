import { SAVE_VERSION } from '../config/economy';
import { MACHINES, MAX_LEVEL, TIERS } from '../config/machines';
import { RESEARCH } from '../config/research';
import { createCampaign } from '../core/Simulation';
import { clamp, type CampaignState, type MachineInst } from '../core/types';
import { footprint } from '../tycoon/BuildingSystem';

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);

/** Steps that turn version n into n + 1. */
const STEPS: Record<number, (s: Raw) => void> = {
  // Version 1 kept money at the top level and had no contracts.
  1: (s) => { if (typeof s.credits === 'number') s.res = { ...(isObj(s.res) ? s.res : {}), credits: s.credits }; delete s.credits; },
  // Version 2 stored a single personality string instead of a NEXUS record.
  2: (s) => { if (typeof s.nexus === 'string') delete s.nexus; },
};

/** Copies valid values from `raw` over `base`, keeping the types that `base` has. */
function overlay<T>(base: T, raw: unknown): T {
  if (Array.isArray(base)) return (Array.isArray(raw) ? raw : base) as T;
  if (isObj(base)) {
    if (!isObj(raw)) return base;
    const out: Raw = { ...raw };
    for (const k of Object.keys(base)) out[k] = overlay((base as Raw)[k], raw[k]);
    return out as T;
  }
  if (typeof base === 'number') return (typeof raw === 'number' && Number.isFinite(raw) ? raw : base) as T;
  if (base === null) return (raw === undefined ? null : raw) as T;
  return (typeof raw === typeof base ? raw : base) as T;
}

export function checksum(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Turns anything that claims to be a campaign into a valid one, or throws with a readable reason. */
export function migrate(input: unknown): CampaignState {
  if (!isObj(input)) throw new Error('This is not a GLITCHNET save.');
  const raw = structuredClone(input);
  let v = typeof raw.version === 'number' ? raw.version : 0;
  if (v < 1) throw new Error('This is not a GLITCHNET save.');
  if (v > SAVE_VERSION) throw new Error('This save was made by a newer version of the game.');
  while (v < SAVE_VERSION) { STEPS[v]?.(raw); v++; }
  raw.version = SAVE_VERSION;
  const modes = ['story', 'sandbox', 'endless', 'survival', 'challenge'];
  if (!modes.includes(raw.mode as string)) raw.mode = 'story';
  const company = isObj(raw.company) ? String(raw.company.name ?? '') : '';
  const base = createCampaign({ mode: raw.mode as CampaignState['mode'], company, seed: typeof raw.seed === 'number' ? raw.seed : 1, challenge: (raw.challenge as string) ?? null });
  const s = overlay(base, raw);
  if (!['tycoon', 'takeover', 'survival', 'epilogue'].includes(s.phase)) s.phase = 'tycoon';
  if (s.phase === 'survival' && !isObj(s.survival)) s.phase = 'tycoon';
  s.res.credits = Math.max(0, s.res.credits); s.res.data = Math.max(0, s.res.data); s.res.rp = Math.max(0, s.res.rp);
  s.res.corruption = clamp(s.res.corruption, 0, 100);
  s.facility.tier = clamp(Math.floor(s.facility.tier), 0, TIERS.length - 1);
  s.nexus.stage = clamp(Math.floor(s.nexus.stage), 1, 7);
  for (const k of Object.keys(s.nexus.attrs) as (keyof typeof s.nexus.attrs)[]) s.nexus.attrs[k] = clamp(s.nexus.attrs[k], 0, 100);
  s.research.done = s.research.done.filter((r) => typeof r === 'string' && r in RESEARCH);
  s.facility.machines = cleanMachines(s.facility.machines, s.facility.tier);
  if (!s.facility.machines.some((m) => m.type === 'ai_core')) s.facility.machines = cleanMachines([...base.facility.machines.filter((m) => m.type === 'ai_core'), ...s.facility.machines], s.facility.tier);
  s.facility.nextId = Math.max(s.facility.nextId, 1 + Math.max(0, ...s.facility.machines.map((m) => m.id)));
  return s;
}

/** Drops machines that are unknown, out of bounds, duplicated or overlapping. */
function cleanMachines(list: MachineInst[], tier: number): MachineInst[] {
  const T = TIERS[tier], used = new Set<string>(), ids = new Set<number>(), out: MachineInst[] = [];
  for (const m of list) {
    if (!isObj(m) || !MACHINES[m.type as string] || !Number.isInteger(m.gx) || !Number.isInteger(m.gz) || ids.has(m.id)) continue;
    const rot = ((Math.floor(Number(m.rot) || 0) % 4) + 4) % 4, [w, d] = footprint(m.type, rot);
    if (m.gx < 0 || m.gz < 0 || m.gx + w > T.w || m.gz + d > T.d) continue;
    const cells: string[] = [];
    for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) cells.push(`${m.gx + x},${m.gz + z}`);
    if (cells.some((c) => used.has(c))) continue;
    cells.forEach((c) => used.add(c)); ids.add(m.id);
    const n = (x: unknown, dflt: number) => (typeof x === 'number' && Number.isFinite(x) ? x : dflt);
    out.push({ id: m.id, type: m.type, gx: m.gx, gz: m.gz, rot, level: clamp(Math.floor(n(m.level, 1)), 1, MAX_LEVEL), enabled: m.enabled !== false, priority: ([0, 1, 2].includes(m.priority) ? m.priority : 1), link: typeof m.link === 'number' ? m.link : null, wear: clamp(n(m.wear, 0)), failed: Math.max(0, n(m.failed, 0)), eff: clamp(n(m.eff, 1), 0, 2), skin: Math.max(0, Math.floor(n(m.skin, 0))) });
  }
  return out;
}
