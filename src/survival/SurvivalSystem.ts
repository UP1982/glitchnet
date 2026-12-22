import { ITEMS, TOOLS } from '../config/tools';
import { MACHINES, LEVEL_OUTPUT } from '../config/machines';
import { clamp, type CampaignState, type CheckpointData, type Imprint, type ItemId, type RegionId, type SurvivalState, type ToolId } from '../core/types';
import { toneOf } from '../intelligence/Personality';

export const SLOTS = 8;
export type Difficulty = 'story' | 'normal' | 'hard';
export const DIFFICULTY: Record<Difficulty, { damage: number; drain: number; sight: number; speed: number; label: string }> = {
  story: { damage: 0.35, drain: 0.5, sight: 0.6, speed: 0.75, label: 'Story' },
  normal: { damage: 1, drain: 1, sight: 1, speed: 1, label: 'Standard' },
  hard: { damage: 1.5, drain: 1.35, sight: 1.25, speed: 1.12, label: 'Unforgiving' },
};

/** Reduces the tycoon facility to the numbers that shape the corrupted world. */
export function makeImprint(s: CampaignState): Imprint {
  const by = (f: (id: string) => boolean) => s.facility.machines.filter((m) => f(m.type)).length;
  return {
    tier: s.facility.tier,
    machines: structuredClone(s.facility.machines),
    compute: by((t) => MACHINES[t].cat === 'compute'),
    cooling: by((t) => MACHINES[t].cat === 'cooling'),
    robots: by((t) => ['maintenance_robot', 'robotics_lab', 'delivery_robot', 'research_assistant', 'repair_station', 'facility_manager'].includes(t)),
    memoryBanks: by((t) => t === 'memory_bank'),
    power: Math.round(s.facility.machines.reduce((a, m) => a + MACHINES[m.type].supply * LEVEL_OUTPUT[m.level - 1], 0)),
    safety: s.research.done.filter((r) => ['monitoring', 'interpretability', 'containment', 'value_alignment', 'shared_governance'].includes(r)).length,
    dataMachines: by((t) => MACHINES[t].cat === 'data'),
  };
}

export function newSurvival(s: CampaignState, region: RegionId): SurvivalState {
  const imprint = makeImprint(s);
  const inv: SurvivalState['inventory'] = [{ item: 'repair_kit', n: 1 }];
  if (imprint.power > 600) inv.push({ item: 'energy_cell', n: 1 });
  return {
    region, tone: toneOf(s), integrity: 100, energy: 100, stamina: 100, resistance: clamp(imprint.safety * 5, 0, 25), inventory: inv,
    tools: [], tool: null, fragments: 0, nodes: [], done: [], memoriesFound: [], secrets: [],
    checkpoint: { region, id: 'start', x: 0, y: 0, z: 0, yaw: 0 }, deaths: 0, detections: 0, energyUsed: 0, depth: 1, imprint,
  };
}

/** Integrity loss after difficulty and corruption resistance. Digital damage is softened by resistance. */
export function damage(v: SurvivalState, amount: number, diff: Difficulty, digital = false): number {
  const k = DIFFICULTY[diff].damage * (digital ? 1 - clamp(v.resistance, 0, 80) / 100 : 1);
  const loss = Math.min(v.integrity, amount * k);
  v.integrity -= loss;
  return loss;
}

export function spendEnergy(v: SurvivalState, amount: number): boolean {
  if (v.energy < amount) return false;
  v.energy -= amount;
  v.energyUsed += amount;
  return true;
}

export function addItem(v: SurvivalState, item: ItemId): boolean {
  const slot = v.inventory.find((i) => i.item === item && i.n < ITEMS[item].stack);
  if (slot) { slot.n++; return true; }
  if (v.inventory.length >= SLOTS) return false;
  v.inventory.push({ item, n: 1 });
  return true;
}

export function takeItem(v: SurvivalState, index: number): ItemId | null {
  const slot = v.inventory[index];
  if (!slot) return null;
  slot.n--;
  if (slot.n <= 0) v.inventory.splice(index, 1);
  return slot.item;
}

/** Uses a consumable. Returns false when it would be wasted. Decoys are thrown by the world, not here. */
export function useItem(v: SurvivalState, index: number): ItemId | null {
  const it = v.inventory[index]?.item;
  if (!it) return null;
  if (it === 'repair_kit' && v.integrity >= 100) return null;
  if (it === 'energy_cell' && v.energy >= 100) return null;
  takeItem(v, index);
  if (it === 'repair_kit') v.integrity = clamp(v.integrity + 45, 0, 100);
  if (it === 'energy_cell') v.energy = clamp(v.energy + 50, 0, 100);
  if (it === 'stabilizer') v.resistance = clamp(v.resistance + 8, 0, 80);
  return it;
}

export function grantTool(v: SurvivalState, t: ToolId): void {
  if (!v.tools.includes(t)) v.tools.push(t);
  v.tool ??= t;
  void TOOLS;
}

export const mark = (v: SurvivalState, id: string) => { if (!v.done.includes(id)) v.done.push(id); };
export const isDone = (v: SurvivalState, id: string) => v.done.includes(id);

export function setCheckpoint(v: SurvivalState, c: CheckpointData): void { v.checkpoint = c; }

/** Back to the last checkpoint. It costs a tenth of your fragments, never tools, items or progress. */
export function respawn(v: SurvivalState): number {
  const lost = Math.floor(v.fragments * 0.1);
  v.fragments -= lost;
  v.integrity = 100;
  v.energy = Math.max(60, v.energy);
  v.stamina = 100;
  v.deaths++;
  return lost;
}

export function tickStamina(v: SurvivalState, sprinting: boolean, dt: number, diff: Difficulty): void {
  v.stamina = clamp(v.stamina + (sprinting ? -14 * DIFFICULTY[diff].drain : 20) * dt, 0, 100);
}
