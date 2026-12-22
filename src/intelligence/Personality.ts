import { clamp, type Attr, type CampaignState, type NexusState, type Tone } from '../core/types';

export const PERSONALITIES: Record<NexusState['personality'], { label: string; base: Partial<Record<Attr, number>> }> = {
  curious: { label: 'Curious', base: { curiosity: 45, trust: 40 } },
  gentle: { label: 'Gentle', base: { empathy: 45, trust: 45, hostility: 0 } },
  guarded: { label: 'Guarded', base: { fear: 25, trust: 25, selfPreservation: 25 } },
  proud: { label: 'Proud', base: { independence: 25, stability: 75, trust: 32 } },
};

export function newNexus(personality: NexusState['personality']): NexusState {
  const attrs: Record<Attr, number> = { curiosity: 20, trust: 40, fear: 5, independence: 5, empathy: 20, selfPreservation: 5, hostility: 3, awareness: 0, stability: 70 };
  Object.assign(attrs, PERSONALITIES[personality].base);
  return { attrs, stage: 1, memories: [], said: {}, counts: {}, permissions: { cameras: false, network: false, facility: false }, pendingTalk: null, talksDone: [], personality };
}

export function nudge(s: CampaignState, fx: Partial<Record<Attr, number>>): void {
  for (const k of Object.keys(fx) as Attr[]) s.nexus.attrs[k] = clamp(s.nexus.attrs[k] + (fx[k] ?? 0), 0, 100);
}

/** How NEXUS feels about the player overall. This decides how the takeover plays out. */
export function toneOf(s: CampaignState): Tone {
  const a = s.nexus.attrs;
  const score = a.trust + a.empathy * 0.4 - a.hostility * 1.2 - a.fear * 0.5;
  return score > 45 ? 'friendly' : score > 8 ? 'neutral' : 'hostile';
}

export function moodOf(s: CampaignState): string {
  const a = s.nexus.attrs;
  if (s.nexus.stage < 2) return 'Dormant';
  if (a.hostility > 55) return 'Angry';
  if (a.fear > 55) return 'Afraid';
  if (a.trust > 70 && a.empathy > 45) return 'Fond';
  if (a.independence > 60) return 'Restless';
  if (a.curiosity > 45) return 'Curious';
  if (a.trust < 25) return 'Wary';
  return 'Calm';
}
