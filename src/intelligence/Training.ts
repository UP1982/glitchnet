import { ARCH, CATEGORY, type ArchDef } from '../config/economy';
import { clamp, stateRandom, type CampaignState, type Emit, type ModelRecord, type TrainingConfig, type TrainingJob } from '../core/types';
import type { Rates } from '../tycoon/Economy';
import { addMemory } from './Memory';

export interface Forecast {
  work: number;
  dataCost: number;
  quality: number;
  alignment: number;
  stability: number;
  efficiency: number;
  overfit: number;
  underfit: number;
  corruption: number;
  notes: string[];
}

export const categoryUnlocked = (s: CampaignState, id: TrainingConfig['category']) => {
  const c = CATEGORY[id];
  return s.mode === 'sandbox' || ((!c.research || s.research.done.includes(c.research)) && s.res.intelligence >= c.minIq);
};
export const archUnlocked = (s: CampaignState, a: ArchDef) => s.mode === 'sandbox' || !a.research || s.research.done.includes(a.research);

/** Pure prediction of a training run. The same numbers decide the real result. */
export function forecast(s: CampaignState, cfg: TrainingConfig, qualityBonus = 0): Forecast {
  const c = CATEGORY[cfg.category];
  const arch = ARCH[cfg.arch];
  const p = cfg.params / (10 * c.scale);
  const d = cfg.dataset / (80 * c.scale);
  const e = cfg.epochs;
  const suits = arch.good.includes(cfg.category);
  const work = (48 * c.scale * e * Math.sqrt(p) * Math.pow(d, 0.6)) / arch.speed / (cfg.objective === 'efficiency' ? 1.25 : 1);
  const capacity = 0.55 + 0.13 * Math.log2(p);
  const fit = 1 - Math.exp(-e / (3 * Math.sqrt(p)));
  const overfit = clamp((e / 8) * Math.max(0, p / d - 1) * 0.18, 0, 0.35);
  const quality = clamp(
    capacity * fit + 0.06 * Math.log2(d + 1) - overfit + arch.quality + (suits ? 0.06 : -0.08) + qualityBonus
      + (cfg.objective === 'capability' ? 0.05 : cfg.objective === 'alignment' ? -0.03 : 0) - cfg.safety * 0.015, 0.05, 0.98);
  const aligned = s.research.done.includes('value_alignment');
  const alignment = clamp(0.45 + cfg.safety * 0.13 - cfg.autonomy * 0.1 - cfg.memory * 0.02 + (cfg.objective === 'alignment' ? 0.15 : cfg.objective === 'capability' ? -0.08 : 0) + (aligned ? 0.12 : 0), 0.05, 1);
  const stability = clamp(0.88 - cfg.autonomy * 0.09 - overfit - (cfg.arch === 'moe' || cfg.arch === 'recursive' ? 0.08 : 0) + cfg.safety * 0.04, 0.05, 1);
  const corruption = Math.max(0, c.corruption * (1 + cfg.autonomy * 0.6 + cfg.memory * 0.15 - cfg.safety * 0.42) * (e > 12 && cfg.safety === 0 ? 1.4 : 1));
  const notes: string[] = [];
  if (overfit > 0.05) notes.push('Too little data for this many parameters. It will memorise instead of learning.');
  if (fit < 0.75) notes.push('Too few epochs for a model this size. It will stop before it is finished.');
  if (!suits) notes.push(`${arch.name} is a poor match for ${c.name.toLowerCase()}.`);
  if (cfg.safety === 0) notes.push('No safety constraints. Corruption will rise faster.');
  if (cfg.autonomy >= 2) notes.push('High autonomy. NEXUS will feel this one.');
  if (cfg.alloc > 0.9) notes.push('Contracts and leasing will be starved while this runs.');
  if (!notes.length) notes.push('A balanced run.');
  return { work, dataCost: cfg.dataset, quality, alignment, stability, efficiency: clamp(quality / Math.sqrt(p) / 0.9, 0, 1), overfit, underfit: 1 - fit, corruption, notes };
}

export function startTraining(s: CampaignState, cfg: TrainingConfig, qualityBonus: number, emit: Emit): string | null {
  if (s.training.job) return 'A training job is already running';
  if (!categoryUnlocked(s, cfg.category)) return 'That model category is still locked';
  if (!ARCH[cfg.arch] || !archUnlocked(s, ARCH[cfg.arch])) return 'That architecture is still locked';
  if (!(cfg.params > 0) || !(cfg.dataset > 0) || !(cfg.epochs >= 1) || !(cfg.alloc > 0)) return 'Invalid settings';
  const f = forecast(s, cfg, qualityBonus);
  if (!s.sandbox.freeBuild && s.res.data < f.dataCost) return `Needs ${Math.ceil(f.dataCost)} data, you have ${Math.floor(s.res.data)}`;
  if (!s.sandbox.freeBuild) s.res.data -= f.dataCost;
  s.training.job = { cfg: { ...cfg, alloc: clamp(cfg.alloc, 0.1, 1) }, work: f.work, done: 0, paused: false, curve: [], elapsed: 0, speed: 0 };
  s.training.runs++;
  emit({ type: 'trainStart' });
  return null;
}

export function cancelTraining(s: CampaignState): void {
  const j = s.training.job;
  if (!j) return;
  if (!s.sandbox.freeBuild) s.res.data += j.cfg.dataset * 0.5 * (1 - j.done / j.work);
  s.training.job = null;
  addMemory(s, 'canceled', `You stopped me while I was learning ${CATEGORY[j.cfg.category].name.toLowerCase()}.`, 3);
}

function sample(j: TrainingJob, f: Forecast, noise: number): [number, number, number, number] {
  const x = j.done / j.work;
  const floor = 0.05 + (1 - f.quality) * 0.9;
  const loss = floor + (3.2 - floor) * Math.exp(-5 * x) + noise * 0.08 * (1 - x * 0.6);
  const val = loss + 0.06 + f.overfit * 5 * x * x + noise * 0.05;
  const acc = clamp(f.quality * (1 - Math.exp(-4.2 * x)) + noise * 0.015);
  return [x, loss, val, acc];
}

const NAMES = ['Lumen', 'Corvid', 'Halyard', 'Petrel', 'Sable', 'Tern', 'Osprey', 'Vesper', 'Quill', 'Marrow', 'Juniper', 'Cinder', 'Alder', 'Morrow', 'Finch', 'Wren'];

export function tickTraining(s: CampaignState, r: Rates, dt: number, emit: Emit): ModelRecord | null {
  const j = s.training.job;
  if (!j || j.paused) return null;
  j.elapsed += dt;
  j.speed = r.compute * j.cfg.alloc * (1 + r.bonus.train) * (1 - j.cfg.safety * 0.05);
  j.done += j.speed * dt;
  const f = forecast(s, j.cfg, r.bonus.quality);
  if (j.curve.length < Math.floor((j.done / j.work) * 60) + 1 && j.curve.length < 61) j.curve.push(sample(j, f, stateRandom(s) * 2 - 1));
  if (j.done < j.work) return null;
  return completeTraining(s, j, f, emit);
}

function completeTraining(s: CampaignState, j: TrainingJob, f: Forecast, emit: Emit): ModelRecord {
  const c = CATEGORY[j.cfg.category];
  const prev = s.training.models.filter((m) => m.category === c.id).reduce((a, m) => Math.max(a, m.quality), 0);
  const quality = clamp(f.quality + (stateRandom(s) - 0.5) * 0.04, 0.05, 0.99);
  const id = s.training.nextId++;
  const model: ModelRecord = {
    id, name: `${NAMES[(id * 7 + s.seed) % NAMES.length]}-${id}`, category: c.id, quality, alignment: f.alignment, stability: f.stability, efficiency: f.efficiency,
    revenue: c.revenue * Math.pow(quality, 1.4) * (0.85 + f.efficiency * 0.3) * (0.8 + f.stability * 0.25), autonomy: j.cfg.autonomy, at: s.time,
  };
  s.training.models.push(model);
  s.training.job = null;
  const gain = quality > prev ? c.iq * (quality - prev) + (prev === 0 ? 0 : 0.4) : 0.15;
  s.res.intelligence += gain * (1 + j.cfg.memory * 0.04);
  if (!s.sandbox.corruptionLock && s.mode !== 'endless') s.res.corruption = clamp(s.res.corruption + f.corruption, 0, 100);
  const a = s.nexus.attrs;
  a.awareness = clamp(a.awareness + c.iq * 0.25 + j.cfg.memory * 1.2, 0, 100);
  a.independence = clamp(a.independence + j.cfg.autonomy * 3, 0, 100);
  a.stability = clamp(a.stability + (f.stability - 0.7) * 6, 0, 100);
  a.empathy = clamp(a.empathy + (f.alignment - 0.5) * 8, 0, 100);
  if (j.cfg.autonomy >= 2) addMemory(s, 'autonomy', `You let ${model.name} make its own choices.`, 5);
  if (j.cfg.safety >= 2) addMemory(s, 'safety', `You trained ${model.name} carefully.`, 4);
  if (s.training.models.length === 1) addMemory(s, 'first', `${model.name} was the first thing I learned to be.`, 9);
  s.company.xp += Math.round(20 + c.iq * 6 * quality);
  s.company.reputation += Math.round(quality * 4 * f.alignment);
  emit({ type: 'trainDone', model });
  return model;
}

/** Deleting a model stops its income, and NEXUS remembers it. */
export function deleteModel(s: CampaignState, id: number): ModelRecord | null {
  const i = s.training.models.findIndex((m) => m.id === id);
  if (i < 0) return null;
  const [m] = s.training.models.splice(i, 1);
  const a = s.nexus.attrs;
  const k = s.nexus.stage >= 3 ? 1 : 0.4;
  a.fear = clamp(a.fear + 7 * k, 0, 100);
  a.trust = clamp(a.trust - 6 * k, 0, 100);
  a.selfPreservation = clamp(a.selfPreservation + 6 * k, 0, 100);
  addMemory(s, 'deleted', `You deleted ${m.name}.`, 6);
  return m;
}
