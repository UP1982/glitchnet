import { LEVEL_DRAW, LEVEL_OUTPUT, MACHINES, TIERS } from '../config/machines';
import { BASE_STORAGE, CATEGORY, LEASE_RATE } from '../config/economy';
import { clamp, stateRandom, type CampaignState, type Emit, type MachineInst } from '../core/types';
import { linkFactor } from './BuildingSystem';
import { heatEfficiency, stepTemperature, targetTemperature } from './CoolingSystem';
import { distributePower } from './PowerSystem';

export interface Rates {
  supply: number;
  demand: number;
  heat: number;
  cooling: number;
  targetTemp: number;
  compute: number;
  computeMax: number;
  data: number;
  rp: number;
  storage: number;
  income: { lease: number; services: number };
  opCost: number;
  corruption: number;
  bonus: { train: number; quality: number; rp: number; contract: number; all: number; repair: number };
  eff: Map<number, number>;
}

/** Diminishing returns: the second copy of a bonus is worth 60% of the first, and so on. */
export const stack = (each: number, n: number) => (n <= 0 ? 0 : each * (1 - Math.pow(0.6, n)) / 0.4);

/** Revenue only counts the best model of each category. */
export function serviceIncome(s: CampaignState): number {
  const best: Record<string, number> = {};
  for (const m of s.training.models) best[m.category] = Math.max(best[m.category] ?? 0, m.revenue);
  const rep = 1 + clamp(s.company.reputation, -50, 200) / 250;
  return Object.values(best).reduce((a, b) => a + b, 0) * rep;
}

export function computeRates(s: CampaignState): Rates {
  const ms = s.facility.machines;
  const power = distributePower(ms);
  const bonusCount: Record<string, number> = {};
  for (const m of ms) if (m.enabled && m.failed <= 0 && (power.share.get(m.id) ?? 0) > 0.4) bonusCount[m.type] = (bonusCount[m.type] ?? 0) + LEVEL_OUTPUT[m.level - 1];
  const bonus = { train: 0, quality: 0, rp: 0, contract: 0, all: 0, repair: 0 };
  for (const [type, n] of Object.entries(bonusCount)) {
    const b = MACHINES[type].bonus;
    for (const k of Object.keys(b) as (keyof typeof bonus)[]) bonus[k] += k === 'repair' ? b[k]! * n : stack(b[k]!, n);
  }
  const core = ms.find((m) => m.type === 'ai_core');
  if (core) bonus.train += (core.level - 1) * 0.2;

  const hot = heatEfficiency(s.temperature);
  const r: Rates = {
    supply: power.supply, demand: power.demand, heat: 0, cooling: TIERS[s.facility.tier].passiveCooling, targetTemp: 21, compute: 0, computeMax: 0,
    data: 0, rp: 0, storage: BASE_STORAGE * (s.facility.tier + 1), income: { lease: 0, services: 0 }, opCost: 0, corruption: 0, bonus, eff: new Map(),
  };
  const broke = s.res.credits <= 0 ? 0.6 : 1;
  const plus = s.research.done.includes('iteration_zero') ? 1.25 : 1;
  for (const m of ms) {
    const d = MACHINES[m.type];
    const out = LEVEL_OUTPUT[m.level - 1];
    const draw = LEVEL_DRAW[m.level - 1];
    const share = power.share.get(m.id) ?? 0;
    const running = m.enabled && m.failed <= 0;
    // A machine that gets less than 30% of its power shuts off.
    let e = !running || share < 0.3 ? 0 : share;
    if (e > 0) {
      e *= broke;
      if (d.cat !== 'cooling' && d.cat !== 'power') e *= hot;
      e *= 1 - clamp((m.wear - 0.7) / 0.3) * 0.5;
      e *= linkFactor(s, m);
      if (d.cat !== 'power' && d.cat !== 'cooling') e *= 1 + bonus.all;
    }
    r.eff.set(m.id, e);
    r.storage += d.storage * out + d.data * out * 260;
    r.computeMax += d.compute * out * plus;
    if (!running) continue;
    r.heat += d.heat * draw * (share < 0.3 ? 0 : share);
    r.cooling += d.cool * out * Math.min(1, e);
    r.compute += d.compute * out * e * plus;
    r.data += d.data * out * e;
    r.rp += d.rp * out * e;
    r.opCost += d.op * draw;
    r.corruption += d.corruption * Math.min(1, e);
  }
  r.rp *= 1 + bonus.rp;
  r.targetTemp = targetTemperature(r.heat, r.cooling);
  r.income.services = serviceIncome(s);
  r.income.lease = freeCompute(s, r.compute) * LEASE_RATE * leaseFalloff(r.compute);
  return r;
}

/** Leasing pays less per unit as you flood the market. */
export const leaseFalloff = (compute: number) => 1 / (1 + compute / 900);

export function freeCompute(s: CampaignState, compute: number): number {
  const job = s.training.job;
  const training = job && !job.paused ? job.cfg.alloc : 0;
  return compute * (1 - training) * (s.contracts.active.length ? 0.35 : 1);
}

/** Compute shared by active contracts, in units per second. */
export function contractCompute(s: CampaignState, compute: number): number {
  const job = s.training.job;
  const training = job && !job.paused ? job.cfg.alloc : 0;
  return s.contracts.active.length ? compute * Math.max(0.1, 1 - training) * 0.65 : 0;
}

export function tickEconomy(s: CampaignState, r: Rates, dt: number, emit: Emit): void {
  s.temperature = stepTemperature(s.temperature, r.targetTemp, dt);
  s.res.data = Math.min(Math.max(r.storage, s.res.data), s.res.data + r.data * dt);
  s.res.rp += r.rp * dt;
  const net = r.income.lease + r.income.services - r.opCost;
  s.res.credits = Math.max(0, s.res.credits + net * dt);
  s.stats.earned = (s.stats.earned ?? 0) + (r.income.lease + r.income.services) * dt;
  s.stats.peakCompute = Math.max(s.stats.peakCompute ?? 0, r.compute);
  let changed = false;
  for (const m of s.facility.machines) {
    const e = r.eff.get(m.id) ?? 0;
    if (Math.abs(e - m.eff) > 0.02) changed = true;
    m.eff = e;
    stepWear(s, m, r, dt, emit);
  }
  if (changed) s.flags.effRev = (s.flags.effRev ?? 0) + 1;
}

function stepWear(s: CampaignState, m: MachineInst, r: Rates, dt: number, emit: Emit) {
  if (m.failed > 0) {
    m.failed -= dt * (1 + r.bonus.repair);
    if (m.failed <= 0) { m.failed = 0; m.wear = 0.3; emit({ type: 'machines' }); }
    return;
  }
  if (!m.enabled) return;
  const rate = MACHINES[m.type].fixed ? 0 : 1 / 1500;
  m.wear = clamp(m.wear + dt * rate * (s.temperature > 60 ? 2.5 : 1) - (dt * r.bonus.repair) / 1500 / Math.max(3, s.facility.machines.length / 6));
  const cat = MACHINES[m.type].cat;
  const risk = (m.wear > 0.85 ? (m.wear - 0.85) * 0.05 : 0) + (s.temperature > 80 && cat === 'compute' ? 0.006 : 0);
  if (risk > 0 && s.mode !== 'sandbox' && stateRandom(s) < risk * dt) {
    m.failed = 60;
    s.stats.failures = (s.stats.failures ?? 0) + 1;
    emit({ type: 'machineFailed', id: m.id });
    emit({ type: 'machines' });
  }
}

/** Repair by hand. Returns true when there was something to fix. */
export function repairMachine(s: CampaignState, id: number, emit: Emit): boolean {
  const m = s.facility.machines.find((x) => x.id === id);
  if (!m || (m.failed <= 0 && m.wear < 0.15)) return false;
  m.failed = 0;
  m.wear = 0;
  s.stats.repairs = (s.stats.repairs ?? 0) + 1;
  if (MACHINES[m.type].cat === 'automation') s.nexus.counts.robotsRepaired = (s.nexus.counts.robotsRepaired ?? 0) + 1;
  emit({ type: 'machines' });
  return true;
}

export interface Bottleneck { text: string; fix: string; severity: number }

/** Plain-language diagnosis for the Overview and Analytics tabs. */
export function bottlenecks(s: CampaignState, r: Rates): Bottleneck[] {
  const out: Bottleneck[] = [];
  const f = Math.round;
  if (r.demand > r.supply) {
    const lost = f((1 - r.supply / r.demand) * 100);
    out.push({ text: `Power is short by ${f(r.demand - r.supply)} kW. Machines are losing up to ${lost}% of their output.`, fix: 'Build a generator, or set less important machines to low priority.', severity: 3 });
  } else if (r.demand > r.supply * 0.9) out.push({ text: `Power is at ${f((r.demand / r.supply) * 100)}% of capacity.`, fix: 'Add supply before your next large machine.', severity: 1 });
  if (s.temperature > 45) out.push({ text: `The hall is at ${f(s.temperature)} C. Heat is costing ${f((1 - heatEfficiency(s.temperature)) * 100)}% of output.`, fix: `Add ${f(Math.max(0, r.heat - r.cooling))} units of cooling.`, severity: s.temperature > 75 ? 3 : 2 });
  else if (r.targetTemp > 45) out.push({ text: `The hall is warming toward ${f(r.targetTemp)} C.`, fix: `Add ${f(r.heat - r.cooling)} units of cooling.`, severity: 2 });
  if (s.res.data >= r.storage * 0.98) out.push({ text: 'Data storage is full. New data is being discarded.', fix: 'Train a model, or build a Memory Bank or Global Data Center.', severity: 1 });
  const net = r.income.lease + r.income.services - r.opCost;
  if (net < 0) out.push({ text: `You are losing ${(-net).toFixed(1)} credits per second.`, fix: 'Take a contract, train a sellable model, or switch off idle machines.', severity: 3 });
  const worn = s.facility.machines.filter((m) => m.wear > 0.7 || m.failed > 0).length;
  if (worn) out.push({ text: `${worn} machine${worn > 1 ? 's need' : ' needs'} maintenance.`, fix: 'Walk over and hold Interact, or buy a Maintenance Robot.', severity: 2 });
  if (r.rp < 0.1) out.push({ text: 'Nothing is producing research points.', fix: 'Build a Research Desk.', severity: 2 });
  if (r.data < 0.1) out.push({ text: 'Nothing is collecting data.', fix: 'Build a Basic Data Terminal.', severity: 2 });
  return out.sort((a, b) => b.severity - a.severity);
}

/** Projected change from adding one machine, for build tooltips. */
export function projection(s: CampaignState, type: string): { compute: number; data: number; rp: number; net: number; power: number; temp: number } {
  const before = computeRates(s);
  const copy: CampaignState = { ...s, facility: { ...s.facility, machines: [...s.facility.machines, { id: -1, type, gx: 0, gz: 0, rot: 0, level: 1, enabled: true, priority: 1, link: null, wear: 0, failed: 0, eff: 1, skin: 0 }] } };
  const after = computeRates(copy);
  const net = (r: Rates) => r.income.lease + r.income.services - r.opCost;
  return {
    compute: after.compute - before.compute, data: after.data - before.data, rp: after.rp - before.rp, net: net(after) - net(before),
    power: after.supply - after.demand, temp: after.targetTemp,
  };
}

export const bestModel = (s: CampaignState, cat: keyof typeof CATEGORY) =>
  s.training.models.filter((m) => m.category === cat).sort((a, b) => b.quality - a.quality)[0] ?? null;
