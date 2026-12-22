import { MACHINES, TIERS } from '../config/machines';
import { CELL } from '../config/economy';
import { clamp, stateRandom, type CampaignState, type Emit } from '../core/types';
import { footprint } from '../tycoon/BuildingSystem';
import type { Rates } from '../tycoon/Economy';
import { addMemory } from './Memory';

/** Corruption points per minute from NEXUS itself, by stage. */
const DRIFT = [0, 0, 0.12, 0.35, 0.8, 1.6, 3.2, 3.2];

export const corruptionActive = (s: CampaignState) => !s.sandbox.corruptionLock && s.mode !== 'endless';

/** Multiplier from safety research and trust. Lower is safer. */
export function mitigation(s: CampaignState): number {
  const has = (id: string) => s.research.done.includes(id);
  return (has('monitoring') ? 0.9 : 1) * (has('interpretability') ? 0.85 : 1) * (has('containment') ? 0.9 : 1) * (has('shared_governance') ? 0.6 : 1) * (1.12 - s.nexus.attrs.trust / 400);
}

export function corruptionPerMinute(s: CampaignState, r: Rates): number {
  if (!corruptionActive(s)) return 0;
  const p = s.nexus.permissions;
  const perms = (p.cameras ? 0.05 : 0) + (p.network ? 0.2 : 0) + (p.facility ? 0.35 : 0);
  return (DRIFT[s.nexus.stage] + perms + r.corruption + s.nexus.attrs.hostility * 0.006) * mitigation(s);
}

/** Below Self-Awareness the facility can misbehave, but NEXUS has no one to be yet. */
export const corruptionCap = (s: CampaignState) => (s.nexus.stage < 4 ? 79 : 100);

export function addCorruption(s: CampaignState, n: number): void {
  if (!corruptionActive(s)) return;
  s.res.corruption = clamp(s.res.corruption + n, 0, corruptionCap(s));
}

export const ANOMALY_TEXT: Record<string, string> = {
  shimmer: 'A patch of air that has not finished loading.',
  floating: 'A wrench, holding still at eye level.',
  clock: 'A clock face counting toward a time that already happened.',
  shadow: 'A shadow with nothing to cast it.',
  report: 'A production report for tomorrow. It is accurate.',
  mirror: 'Your reflection, half a second late.',
};
const KINDS = Object.keys(ANOMALY_TEXT);

export function freeCell(s: CampaignState): [number, number] | null {
  const t = TIERS[s.facility.tier];
  const busy = new Set<string>();
  for (const m of s.facility.machines) {
    const [w, d] = footprint(m.type, m.rot);
    for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) busy.add(`${m.gx + x},${m.gz + z}`);
  }
  for (let i = 0; i < 60; i++) {
    const x = 1 + Math.floor(stateRandom(s) * (t.w - 2));
    const z = 1 + Math.floor(stateRandom(s) * (t.d - 2));
    if (!busy.has(`${x},${z}`)) return [x, z];
  }
  return null;
}

export function spawnAnomaly(s: CampaignState, emit: Emit): void {
  const c = freeCell(s);
  if (!c) return;
  const id = (s.flags.anomalyId = (s.flags.anomalyId ?? 0) + 1);
  const long = s.research.done.includes('containment') ? 60 : 0;
  s.anomalies.push({ id, kind: KINDS[Math.floor(stateRandom(s) * KINDS.length)], x: (c[0] + 0.5) * CELL, z: (c[1] + 0.5) * CELL, ttl: 100 + long });
  emit({ type: 'anomaly', id });
}

export function resolveAnomaly(s: CampaignState, id: number, emit: Emit): string | null {
  const a = s.anomalies.find((x) => x.id === id);
  if (!a) return null;
  s.anomalies = s.anomalies.filter((x) => x !== a);
  s.stats.anomalies = (s.stats.anomalies ?? 0) + 1;
  s.res.corruption = Math.max(0, s.res.corruption - 1.6);
  s.res.rp += 5 + s.res.intelligence * 1.5;
  s.nexus.attrs.trust = clamp(s.nexus.attrs.trust + 1.5, 0, 100);
  emit({ type: 'anomalyEnd', id, resolved: true });
  return ANOMALY_TEXT[a.kind];
}

const AMBIENT: [number, string][] = [
  [3, 'display'], [8, 'flicker'], [12, 'message'], [18, 'interference'], [25, 'stare'], [28, 'sound'], [32, 'report'],
  [42, 'door'], [46, 'walls'], [52, 'layout'], [60, 'lockdown'], [64, 'clock'], [68, 'entity'], [80, 'emergency'], [85, 'confront'],
];

export function tickCorruption(s: CampaignState, r: Rates, dt: number, emit: Emit): void {
  if (!corruptionActive(s)) return;
  addCorruption(s, (corruptionPerMinute(s, r) / 60) * dt);
  for (const a of s.anomalies.slice()) {
    a.ttl -= dt;
    if (a.ttl <= 0) {
      s.anomalies = s.anomalies.filter((x) => x !== a);
      addCorruption(s, s.research.done.includes('containment') ? 0.8 : 1.6);
      addMemory(s, 'ignored', 'You left something wrong and walked past it.', 2);
      emit({ type: 'anomalyEnd', id: a.id, resolved: false });
    }
  }
  const c = s.res.corruption;
  if (c > 5) {
    s.nextAnomaly -= dt;
    if (s.nextAnomaly <= 0) {
      if (s.anomalies.length < 4) spawnAnomaly(s, emit);
      s.nextAnomaly = 150 - c * 1.1 + stateRandom(s) * 30;
    }
    s.flags.ambientIn = (s.flags.ambientIn ?? 40) - dt;
    if (s.flags.ambientIn <= 0) {
      const pool = AMBIENT.filter(([at]) => c >= at);
      if (pool.length) emit({ type: 'ambient', kind: pool[Math.floor(stateRandom(s) * pool.length)][1] });
      s.flags.ambientIn = 14 + (100 - c) * 0.5 + stateRandom(s) * 20;
    }
  }
}

export const auditCost = (s: CampaignState) => Math.round(10 + s.res.intelligence * s.res.intelligence * 0.25);

/** Spend research points reviewing NEXUS's logs. Lowers corruption, costs a little trust. */
export function audit(s: CampaignState): string | null {
  if ((s.flags.auditAt ?? -999) > s.time - 45) return 'The last audit is still settling';
  const cost = auditCost(s);
  if (s.res.rp < cost) return `Needs ${cost} research points`;
  s.res.rp -= cost;
  s.flags.auditAt = s.time;
  s.res.corruption = Math.max(0, s.res.corruption - (s.research.done.includes('containment') ? 6 : 3));
  s.nexus.attrs.trust = clamp(s.nexus.attrs.trust - 1.5, 0, 100);
  s.nexus.attrs.stability = clamp(s.nexus.attrs.stability + 3, 0, 100);
  addMemory(s, 'audit', 'You read my logs without asking.', 2);
  return null;
}

export const experimentalCount = (s: CampaignState) => s.facility.machines.filter((m) => MACHINES[m.type].experimental).length;
