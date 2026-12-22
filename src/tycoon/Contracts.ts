import { CONTRACT, CONTRACTS, type ContractDef } from '../config/economy';
import { clamp, shuffle, stateRandom, type CampaignState, type Emit } from '../core/types';
import { addMemory } from '../intelligence/Memory';
import { bestModel, contractCompute, type Rates } from './Economy';

export const MAX_ACTIVE = 2;

export function contractBlocked(s: CampaignState, c: ContractDef): string | null {
  if (s.contracts.active.length >= MAX_ACTIVE) return 'Two contracts are already running';
  if (s.contracts.active.some((a) => a.id === c.id)) return 'Already running';
  if (s.res.data < c.data) return `Needs ${c.data} data`;
  if (c.needs) {
    const m = bestModel(s, c.needs.category);
    if (!m || m.quality < c.needs.quality) return `Needs a ${c.needs.category} model of ${Math.round(c.needs.quality * 100)}% quality`;
  }
  return null;
}

export function refreshOffers(s: CampaignState): void {
  const open = CONTRACTS.filter((c) => c.minIq <= s.res.intelligence + 4 && !s.contracts.active.some((a) => a.id === c.id));
  const top = open.slice(-7);
  s.contracts.offers = shuffle(top, () => stateRandom(s)).slice(0, 4).map((c) => c.id);
  s.contracts.refresh = 90;
}

export function acceptContract(s: CampaignState, id: string): string | null {
  const c = CONTRACT[id];
  if (!c || !s.contracts.offers.includes(id)) return 'No longer offered';
  const why = contractBlocked(s, c);
  if (why) return why;
  s.res.data -= c.data;
  s.contracts.offers = s.contracts.offers.filter((o) => o !== id);
  s.contracts.active.push({ id, progress: 0, timeLeft: c.time });
  return null;
}

export function tickContracts(s: CampaignState, r: Rates, dt: number, emit: Emit): void {
  s.contracts.refresh -= dt;
  if (s.contracts.refresh <= 0 || (s.contracts.offers.length === 0 && s.contracts.refresh < 70)) refreshOffers(s);
  const per = (contractCompute(s, r.compute) / Math.max(1, s.contracts.active.length)) * (1 + r.bonus.contract);
  for (const a of s.contracts.active.slice()) {
    const c = CONTRACT[a.id];
    a.progress += per * dt;
    a.timeLeft -= dt;
    if (a.progress >= c.work) {
      s.contracts.active = s.contracts.active.filter((x) => x !== a);
      s.contracts.completed.push(a.id);
      s.res.credits += c.credits;
      s.stats.earned = (s.stats.earned ?? 0) + c.credits;
      s.res.data += c.rewardData;
      s.company.reputation += c.rep;
      s.company.xp += c.xp;
      const e = c.ethics;
      if (e && !s.contracts.completed.slice(0, -1).includes(a.id)) {
        const at = s.nexus.attrs;
        at.trust = clamp(at.trust + (e.trust ?? 0), 0, 100);
        at.empathy = clamp(at.empathy + (e.empathy ?? 0), 0, 100);
        at.hostility = clamp(at.hostility + (e.hostility ?? 0), 0, 100);
        if (e.corruption && !s.sandbox.corruptionLock && s.mode !== 'endless') s.res.corruption = clamp(s.res.corruption + e.corruption, 0, 100);
        addMemory(s, (e.empathy ?? 0) < 0 ? 'harm' : 'kindness', e.memory, 6);
      }
      emit({ type: 'contractDone', id: a.id });
    } else if (a.timeLeft <= 0) {
      s.contracts.active = s.contracts.active.filter((x) => x !== a);
      s.contracts.failed++;
      s.company.reputation -= 2;
      emit({ type: 'toast', text: `${c.name} ran out of time. The client is disappointed.`, tone: 'bad' });
    }
  }
}
