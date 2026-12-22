import { MACHINES, TIERS, MAX_LEVEL, sellValue, upgradeCost } from '../config/machines';
import { CELL } from '../config/economy';
import type { CampaignState, Emit, MachineInst, Priority } from '../core/types';

export const footprint = (type: string, rot: number): [number, number] => {
  const [w, d] = MACHINES[type].size;
  return rot % 2 ? [d, w] : [w, d];
};

/** World position of a machine's centre. The hall's north-west corner is the origin. */
export const machineCenter = (m: Pick<MachineInst, 'type' | 'rot' | 'gx' | 'gz'>): [number, number] => {
  const [w, d] = footprint(m.type, m.rot);
  return [(m.gx + w / 2) * CELL, (m.gz + d / 2) * CELL];
};

/** Cells kept clear so doors and terminals are always reachable. */
export function reservedCells(tier: number): Set<string> {
  const t = TIERS[tier];
  const s = new Set<string>();
  for (let z = 0; z < t.d; z++) s.add(`0,${z}`);
  for (const x of [4, 5]) s.add(`${x},${t.d - 1}`);
  return s;
}

export type PlaceError = 'bounds' | 'overlap' | 'reserved' | 'funds' | 'locked' | 'limit' | 'fixed' | 'missing';
export const PLACE_MESSAGE: Record<PlaceError, string> = {
  bounds: 'Outside the hall', overlap: 'Something is already there', reserved: 'Keep this walkway clear',
  funds: 'Not enough credits', locked: 'Needs research', limit: 'You already have the maximum', fixed: 'This cannot be moved', missing: 'No such machine',
};

export function isUnlocked(s: CampaignState, type: string): boolean {
  const d = MACHINES[type];
  if (!d) return false;
  if (s.mode === 'sandbox' || s.sandbox.freeBuild) return true;
  return !d.research || s.research.done.includes(d.research);
}

export function checkSpot(s: CampaignState, type: string, gx: number, gz: number, rot: number, ignore = -1): PlaceError | null {
  const t = TIERS[s.facility.tier];
  const [w, d] = footprint(type, rot);
  if (gx < 0 || gz < 0 || gx + w > t.w || gz + d > t.d) return 'bounds';
  const reserved = reservedCells(s.facility.tier);
  for (let x = gx; x < gx + w; x++) for (let z = gz; z < gz + d; z++) if (reserved.has(`${x},${z}`)) return 'reserved';
  for (const m of s.facility.machines) {
    if (m.id === ignore) continue;
    const [mw, md] = footprint(m.type, m.rot);
    if (gx < m.gx + mw && gx + w > m.gx && gz < m.gz + md && gz + d > m.gz) return 'overlap';
  }
  return null;
}

export function checkPlace(s: CampaignState, type: string, gx: number, gz: number, rot: number): PlaceError | null {
  const d = MACHINES[type];
  if (!d) return 'missing';
  if (d.fixed) return 'limit';
  if (!isUnlocked(s, type)) return 'locked';
  if (s.challenge === 'low_power' && d.cat === 'power') return 'limit';
  if (s.facility.machines.filter((m) => m.type === type).length >= d.max) return 'limit';
  if (!s.sandbox.freeBuild && s.res.credits < d.price) return 'funds';
  return checkSpot(s, type, gx, gz, rot);
}

/** Recent construction actions, kept in memory only. */
export type UndoEntry =
  | { kind: 'place'; id: number; cost: number }
  | { kind: 'sell'; machine: MachineInst; refund: number }
  | { kind: 'move'; id: number; gx: number; gz: number; rot: number };

const pay = (s: CampaignState, cost: number) => { if (!s.sandbox.freeBuild) s.res.credits -= cost; };

export function newMachine(s: CampaignState, type: string, gx: number, gz: number, rot = 0): MachineInst {
  return { id: s.facility.nextId++, type, gx, gz, rot, level: 1, enabled: true, priority: MACHINES[type].cat === 'ai' ? 2 : 1, link: null, wear: 0, failed: 0, eff: 1, skin: 0 };
}

export function place(s: CampaignState, type: string, gx: number, gz: number, rot: number, emit: Emit, undo?: UndoEntry[]): PlaceError | null {
  const err = checkPlace(s, type, gx, gz, rot);
  if (err) return err;
  const m = newMachine(s, type, gx, gz, rot);
  const cost = s.sandbox.freeBuild ? 0 : MACHINES[type].price;
  pay(s, cost);
  s.facility.machines.push(m);
  s.stats.built = (s.stats.built ?? 0) + 1;
  s.stats[`built_${type}`] = (s.stats[`built_${type}`] ?? 0) + 1;
  undo?.push({ kind: 'place', id: m.id, cost });
  emit({ type: 'machines' });
  return null;
}

export function sell(s: CampaignState, id: number, emit: Emit, undo?: UndoEntry[]): PlaceError | null {
  const i = s.facility.machines.findIndex((m) => m.id === id);
  if (i < 0) return 'missing';
  const m = s.facility.machines[i];
  if (MACHINES[m.type].fixed) return 'fixed';
  const refund = s.sandbox.freeBuild ? 0 : sellValue(MACHINES[m.type], m.level);
  s.facility.machines.splice(i, 1);
  for (const o of s.facility.machines) if (o.link === id) o.link = null;
  s.res.credits += refund;
  undo?.push({ kind: 'sell', machine: m, refund });
  emit({ type: 'machines' });
  return null;
}

export function relocate(s: CampaignState, id: number, gx: number, gz: number, rot: number, emit: Emit, undo?: UndoEntry[]): PlaceError | null {
  const m = s.facility.machines.find((x) => x.id === id);
  if (!m) return 'missing';
  const err = checkSpot(s, m.type, gx, gz, rot, id);
  if (err) return err;
  undo?.push({ kind: 'move', id, gx: m.gx, gz: m.gz, rot: m.rot });
  m.gx = gx; m.gz = gz; m.rot = rot;
  emit({ type: 'machines' });
  return null;
}

export function upgrade(s: CampaignState, id: number, emit: Emit): PlaceError | null {
  const m = s.facility.machines.find((x) => x.id === id);
  if (!m) return 'missing';
  if (m.level >= MAX_LEVEL) return 'limit';
  const cost = upgradeCost(MACHINES[m.type], m.level);
  if (!s.sandbox.freeBuild && s.res.credits < cost) return 'funds';
  pay(s, cost);
  m.level++;
  s.stats.upgrades = (s.stats.upgrades ?? 0) + 1;
  if (m.type === 'ai_core') s.nexus.counts.coreUpgrades = (s.nexus.counts.coreUpgrades ?? 0) + 1;
  emit({ type: 'machines' });
  return null;
}

/** Reverts the latest construction action. Returns a description, or null when nothing could be undone. */
export function undoLast(s: CampaignState, undo: UndoEntry[], emit: Emit): string | null {
  const e = undo.pop();
  if (!e) return null;
  if (e.kind === 'place') {
    const i = s.facility.machines.findIndex((m) => m.id === e.id);
    if (i < 0) return null;
    const name = MACHINES[s.facility.machines[i].type].name;
    s.facility.machines.splice(i, 1);
    s.res.credits += e.cost;
    emit({ type: 'machines' });
    return `Removed ${name}`;
  }
  if (e.kind === 'sell') {
    if (s.res.credits < e.refund) { undo.push(e); return null; }
    if (checkSpot(s, e.machine.type, e.machine.gx, e.machine.gz, e.machine.rot)) return null;
    s.res.credits -= e.refund;
    s.facility.machines.push(e.machine);
    emit({ type: 'machines' });
    return `Restored ${MACHINES[e.machine.type].name}`;
  }
  const m = s.facility.machines.find((x) => x.id === e.id);
  if (!m || checkSpot(s, m.type, e.gx, e.gz, e.rot, m.id)) return null;
  m.gx = e.gx; m.gz = e.gz; m.rot = e.rot;
  emit({ type: 'machines' });
  return `Moved ${MACHINES[m.type].name} back`;
}

export function expand(s: CampaignState, emit: Emit): PlaceError | null {
  const next = TIERS[s.facility.tier + 1];
  if (!next) return 'limit';
  if (!s.sandbox.freeBuild && s.res.credits < next.price) return 'funds';
  // The walkway moves with the south wall, so make sure nothing blocks the new one.
  pay(s, next.price);
  s.facility.tier++;
  emit({ type: 'tier' });
  return null;
}

export const setEnabled = (s: CampaignState, id: number, on: boolean) => {
  const m = s.facility.machines.find((x) => x.id === id);
  if (m) m.enabled = on;
};
export const setPriority = (s: CampaignState, id: number, p: Priority) => {
  const m = s.facility.machines.find((x) => x.id === id);
  if (m) m.priority = p;
};

export const hubs = (s: CampaignState) => s.facility.machines.filter((m) => MACHINES[m.type].hub);

/** The hub a machine is wired to: the manual link when valid, otherwise the nearest hub. */
export function hubFor(s: CampaignState, m: MachineInst): MachineInst | null {
  if (MACHINES[m.type].hub && m.type === 'ai_core') return null;
  if (m.link !== null) {
    const h = s.facility.machines.find((x) => x.id === m.link && MACHINES[x.type].hub && x.id !== m.id);
    if (h) return h;
  }
  const [x, z] = machineCenter(m);
  let best: MachineInst | null = null;
  let bd = Infinity;
  for (const h of hubs(s)) {
    if (h.id === m.id) continue;
    if (MACHINES[m.type].hub && h.type !== 'ai_core') continue;
    const [hx, hz] = machineCenter(h);
    const d = Math.abs(hx - x) + Math.abs(hz - z);
    if (d < bd) { bd = d; best = h; }
  }
  return best;
}

/** Longer cable runs cost compute machines up to 12% of their output. */
export function linkFactor(s: CampaignState, m: MachineInst): number {
  if (MACHINES[m.type].cat !== 'compute') return 1;
  const h = hubFor(s, m);
  if (!h) return 0.85;
  const [x, z] = machineCenter(m);
  const [hx, hz] = machineCenter(h);
  const cells = (Math.abs(hx - x) + Math.abs(hz - z)) / CELL;
  return 1 - Math.min(0.12, Math.max(0, cells - 5) * 0.012);
}
