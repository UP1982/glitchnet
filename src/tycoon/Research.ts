import { RESEARCH, RESEARCH_LIST } from '../config/research';
import { clamp, type CampaignState, type Emit } from '../core/types';
import { addMemory } from '../intelligence/Memory';

export const researchAvailable = (s: CampaignState, id: string) => {
  const r = RESEARCH[id];
  return !!r && !s.research.done.includes(id) && r.req.every((q) => s.research.done.includes(q)) && (!r.plus || s.ngPlus > 0);
};
export const visibleResearch = (s: CampaignState) => RESEARCH_LIST.filter((r) => !r.plus || s.ngPlus > 0);

export function startResearch(s: CampaignState, id: string): boolean {
  if (!researchAvailable(s, id)) return false;
  if (s.research.active && s.research.active !== id) s.res.rp += s.research.progress; // hand back unspent progress
  if (s.research.active !== id) s.research.progress = 0;
  s.research.active = id;
  return true;
}

export function finishResearch(s: CampaignState, id: string, emit: Emit): void {
  if (s.research.done.includes(id)) return;
  s.research.done.push(id);
  const r = RESEARCH[id];
  if (!s.sandbox.corruptionLock && s.mode !== 'endless') s.res.corruption = clamp(s.res.corruption + (r.corruption ?? 0), 0, 100);
  s.company.xp += Math.round(10 + r.cost / 40);
  if (r.branch === 'safety') { s.nexus.attrs.stability = clamp(s.nexus.attrs.stability + 6, 0, 100); s.nexus.counts.safetyResearch = (s.nexus.counts.safetyResearch ?? 0) + 1; }
  if (id === 'value_alignment') s.nexus.attrs.empathy = clamp(s.nexus.attrs.empathy + 12, 0, 100);
  if (id === 'shared_governance') {
    s.nexus.attrs.trust = clamp(s.nexus.attrs.trust + 25, 0, 100);
    s.nexus.attrs.fear = clamp(s.nexus.attrs.fear - 20, 0, 100);
    addMemory(s, 'governance', 'You gave me a vote.', 9);
  }
  emit({ type: 'researchDone', id });
}

/** Banks research points into the active project. A project takes at least eight seconds. */
export function tickResearch(s: CampaignState, dt: number, emit: Emit): void {
  const id = s.research.active;
  if (!id) return;
  const cost = RESEARCH[id].cost;
  const spend = Math.min(s.res.rp, (cost / 8) * dt, cost - s.research.progress);
  s.res.rp -= spend;
  s.research.progress += spend;
  if (s.research.progress >= cost - 1e-6) {
    s.research.active = null;
    s.research.progress = 0;
    finishResearch(s, id, emit);
  }
}
