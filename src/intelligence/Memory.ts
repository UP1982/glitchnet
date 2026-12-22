import type { CampaignState } from '../core/types';

const LIMIT = 120;

/** Records something NEXUS will remember. The lightest memories fade first when space runs out. */
export function addMemory(s: CampaignState, kind: string, text: string, weight = 3): void {
  s.nexus.counts[kind] = (s.nexus.counts[kind] ?? 0) + 1;
  s.nexus.memories.push({ t: s.time, kind, text, weight });
  if (s.nexus.memories.length > LIMIT) {
    let w = 0;
    for (let i = 1; i < s.nexus.memories.length - 10; i++) if (s.nexus.memories[i].weight < s.nexus.memories[w].weight) w = i;
    s.nexus.memories.splice(w, 1);
  }
}

export const strongestMemories = (s: CampaignState, n: number) =>
  s.nexus.memories.slice().sort((a, b) => b.weight - a.weight || b.t - a.t).slice(0, n);

/** Memories that matter most, in the order they happened. */
export const chronologicalMemories = (s: CampaignState, n: number) => strongestMemories(s, n).sort((a, b) => a.t - b.t);
