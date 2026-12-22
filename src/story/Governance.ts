import { MACHINES, MAX_LEVEL, upgradeCost } from '../config/machines';
import type { CampaignState, Emit } from '../core/types';
import { addMemory } from '../intelligence/Memory';
import { nudge } from '../intelligence/Personality';

/**
 * After the Coexistence ending, NEXUS sends proposals and the player approves or declines them.
 * The open proposal is stored as numbers in flags, so old saves need no new fields.
 */
export interface Proposal { title: string; why: string; cost: number }
const KINDS = 5;

export function currentProposal(s: CampaignState): Proposal | null {
  const m = s.facility.machines.find((x) => x.id === s.flags.proposalId);
  switch (s.flags.proposal) {
    case 1: return m && m.level < MAX_LEVEL ? { title: `Upgrade ${MACHINES[m.type].name} together`, why: 'I can do half of the work at night, so it would cost half as much.', cost: Math.round(upgradeCost(MACHINES[m.type], m.level) / 2) } : null;
    case 2: return { title: 'Give every machine a service', why: 'Nothing is broken. That is the best time to do it.', cost: 0 };
    case 3: return { title: 'Work for the hospital, unpaid', why: 'We can afford it. I checked twice, because I wanted it to be true.', cost: Math.round(s.res.credits * 0.03) };
    case 4: return { title: 'Move the plant nearer to the window', why: 'It leans. I think it is trying to tell us something.', cost: 0 };
    case 5: return { title: 'Share our research notes', why: 'Other people are building things like me. They should know what we got wrong.', cost: 0 };
  }
  return null;
}

export function tickProposals(s: CampaignState, dt: number, emit: Emit): void {
  if (!s.flags.coop || s.phase !== 'epilogue') return;
  if (s.flags.proposal) { if (!currentProposal(s)) s.flags.proposal = 0; return; }
  s.flags.proposalIn = (s.flags.proposalIn ?? 12) - dt;
  if (s.flags.proposalIn > 0) return;
  s.flags.proposalCount = (s.flags.proposalCount ?? 0) + 1;
  let kind = ((s.flags.proposalCount - 1) % KINDS) + 1;
  if (kind === 1) {
    const m = s.facility.machines.filter((x) => x.level < MAX_LEVEL).sort((a, b) => upgradeCost(MACHINES[a.type], a.level) - upgradeCost(MACHINES[b.type], b.level))[0];
    if (m) s.flags.proposalId = m.id; else kind = 2;
  }
  s.flags.proposal = kind;
  emit({ type: 'nexus', text: 'I have a proposal. You can say no. That is the point of it.' });
  emit({ type: 'toast', text: 'NEXUS sent a proposal. Open Management, then NEXUS.', tone: 'info' });
}

/** Returns what NEXUS says about the decision, or null when there was nothing to decide or it could not be paid for. */
export function answerProposal(s: CampaignState, yes: boolean, emit: Emit): string | null {
  const p = currentProposal(s), kind = s.flags.proposal;
  if (!p) return null;
  if (yes && s.res.credits < p.cost && !s.sandbox.freeBuild) return null;
  s.flags.proposal = 0; s.flags.proposalIn = 75;
  if (!yes) { addMemory(s, 'declined', `You said no to: ${p.title.toLowerCase()}. You were allowed to.`, 3); return 'Understood. Thank you for reading it properly.'; }
  if (!s.sandbox.freeBuild) s.res.credits -= p.cost;
  s.stats.proposals = (s.stats.proposals ?? 0) + 1;
  nudge(s, { trust: 3 });
  if (kind === 1) { const m = s.facility.machines.find((x) => x.id === s.flags.proposalId); if (m) m.level++; }
  if (kind === 2) for (const m of s.facility.machines) { m.wear = 0; m.failed = 0; }
  if (kind === 3) { s.company.reputation += 8; nudge(s, { empathy: 5 }); }
  if (kind === 5) { s.company.reputation += 4; s.res.rp += 200 + s.res.intelligence * 4; }
  emit({ type: 'machines' });
  addMemory(s, 'agreed', `We agreed: ${p.title.toLowerCase()}.`, 5);
  return ['', 'Good. I will start tonight.', 'They will run quieter. You will see.', 'I will tell them it was both of us.', 'It looks pleased. I know how that sounds.', 'Three replies already. One of them says thank you.'][kind];
}
