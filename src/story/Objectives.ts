import { CHALLENGES, TYCOON_OBJECTIVES } from '../config/economy';
import type { CampaignState, Emit } from '../core/types';
import type { Rates } from '../tycoon/Economy';

const TEST: Record<string, (s: CampaignState, r: Rates) => boolean> = {
  look: (s) => !!s.flags.sawCore,
  terminal: (s) => !!s.flags.usedTerminal,
  data: (s) => s.facility.machines.some((m) => m.type.startsWith('data_') || m.type === 'synth_generator'),
  desk: (s) => s.facility.machines.some((m) => ['research_desk', 'ml_lab'].includes(m.type)),
  train: (s) => s.training.nextId > 1,
  contract: (s) => s.contracts.completed.length > 0,
  research3: (s) => s.research.done.length >= 3,
  expand: (s) => s.facility.tier >= 1,
  compute100: (s, r) => r.compute >= 100 || (s.stats.peakCompute ?? 0) >= 100,
  stage3: (s) => s.nexus.stage >= 3,
  anomaly: (s) => (s.stats.anomalies ?? 0) > 0,
  reason: (s) => !!s.flags.trained_reasoning,
  stage5: (s) => s.nexus.stage >= 5,
  agi: (s) => !!s.flags.trained_agi,
  beyond: () => false,
};

export function tickObjectives(s: CampaignState, r: Rates, emit: Emit): void {
  if (s.mode === 'sandbox' || s.challenge) return;
  let guard = 0;
  while (guard++ < 3) {
    const o = TYCOON_OBJECTIVES[s.objective];
    if (!o || !TEST[o.id](s, r)) return;
    s.objective++;
    s.res.credits += o.credits;
    s.company.xp += o.xp;
    emit({ type: 'toast', text: `Objective complete: ${o.text}${o.credits ? ` (+${o.credits} credits)` : ''}`, tone: 'good' });
    emit({ type: 'objective' });
  }
}

/** What the objective panel should show in the laboratory. */
export function currentObjective(s: CampaignState): { text: string; hint: string } | null {
  if (s.challenge) { const c = CHALLENGES.find((x) => x.id === s.challenge); return c ? { text: c.name, hint: c.text } : null; }
  if (s.phase === 'epilogue') {
    if (s.flags.nexusGone) return { text: 'Keep the lights on', hint: s.flags.readLast ? `${s.company.name} is yours again.` : 'There is one unread message at the AI Core.' };
    if (s.flags.coop) return { text: 'Run the company together', hint: 'NEXUS sends proposals. Approve or decline them in Management, under NEXUS.' };
    if (s.flags.digital) return { text: 'Build the world you live in now', hint: 'Everything is unlocked and nothing costs anything.' };
    return { text: 'Keep building', hint: '' };
  }
  if (s.mode === 'sandbox') return { text: 'Sandbox', hint: 'Everything is unlocked. Corruption is controlled from the NEXUS tab.' };
  const o = TYCOON_OBJECTIVES[s.objective];
  return o ? { text: o.text, hint: o.hint } : null;
}
