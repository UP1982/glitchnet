import { LINES, TALKS, type Line, type LineCtx, type Talk, type Trigger } from '../config/dialogue';
import { MACHINES } from '../config/machines';
import { stateRandom, type CampaignState } from '../core/types';
import { toneOf } from './Personality';

export function lineContext(s: CampaignState): LineCtx {
  const p = s.nexus.permissions;
  return {
    attrs: s.nexus.attrs, counts: s.nexus.counts, corruption: s.res.corruption, stage: s.nexus.stage,
    tone: s.survival?.tone ?? toneOf(s), plus: s.ngPlus, perms: +p.cameras + +p.network + +p.facility,
    machines: s.survival?.imprint.machines.length ?? s.facility.machines.length, region: s.survival?.region ?? '',
  };
}

function favourite(s: CampaignState): string {
  const n: Record<string, number> = {};
  for (const m of s.facility.machines) if (m.type !== 'ai_core') n[m.type] = (n[m.type] ?? 0) + 1;
  const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return best ? MACHINES[best[0]].name : 'empty floor';
}

export function fill(s: CampaignState, text: string): string {
  const c = s.nexus.counts;
  const v: Record<string, string | number> = {
    company: s.company.name, machines: s.facility.machines.length, fav: favourite(s), shutdowns: c.shutdowns ?? 0, deleted: c.deleted ?? 0,
    hours: (s.time / 3600).toFixed(1), models: s.training.models.length, repairs: s.stats.repairs ?? 0, name: 'Founder',
  };
  return text.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? k));
}

/** Picks an eligible line, always preferring the ones NEXUS has said least. */
export function pickLine(s: CampaignState, t: Trigger): string | null {
  const k = lineContext(s);
  const ok = LINES.filter((l: Line) => l.t === t && k.stage >= l.s[0] && k.stage <= l.s[1] && (!l.r || l.r === k.region) && (!l.c || l.c(k)));
  if (!ok.length) return null;
  const min = Math.min(...ok.map((l) => s.nexus.said[l.x] ?? 0));
  const fresh = ok.filter((l) => (s.nexus.said[l.x] ?? 0) === min);
  const line = fresh[Math.floor(stateRandom(s) * fresh.length)];
  s.nexus.said[line.x] = min + 1;
  return fill(s, line.x);
}

export function nextTalk(s: CampaignState): Talk | null {
  const k = lineContext(s);
  return TALKS.find((t) => t.stage <= s.nexus.stage && !s.nexus.talksDone.includes(t.id) && (!t.when || t.when(k))) ?? null;
}
