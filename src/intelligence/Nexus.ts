import { MACHINES, MAX_LEVEL, upgradeCost } from '../config/machines';
import { STAGES } from '../config/economy';
import { TALKS, type Trigger } from '../config/dialogue';
import { clamp, stateRandom, type CampaignState, type Emit } from '../core/types';
import { addCorruption, corruptionActive } from './Corruption';
import { nextTalk, pickLine } from './Dialogue';
import { addMemory } from './Memory';
import { moodOf, nudge } from './Personality';

/** Minimum seconds between unprompted lines, so NEXUS never spams the player. */
const QUIET = 9;

export function speak(s: CampaignState, t: Trigger, emit: Emit, force = false): boolean {
  if (s.flags.nexusGone || s.flags.nexusOff > 0) return false;
  if (!force && s.time - (s.flags.spokeAt ?? -99) < QUIET) return false;
  const text = pickLine(s, t);
  if (!text) return false;
  s.flags.spokeAt = s.time;
  if (!s.flags.firstUnprompted && t === 'idle' && s.nexus.stage >= 2) s.flags.firstUnprompted = 1;
  emit({ type: 'nexus', text, mood: moodOf(s) });
  return true;
}

export function answerTalk(s: CampaignState, id: string, choice: number, emit: Emit): string | null {
  const t = TALKS.find((x) => x.id === id);
  const c = t?.choices[choice];
  if (!t || !c || s.nexus.talksDone.includes(id)) return null;
  s.nexus.talksDone.push(id);
  s.nexus.pendingTalk = null;
  nudge(s, c.fx);
  if (c.corruption) addCorruption(s, c.corruption);
  if (c.grant) s.nexus.permissions[c.grant] = true;
  if (c.memory) addMemory(s, 'answer', c.memory, 8);
  s.flags[`talk_${id}`] = choice + 1;
  s.company.xp += 15;
  s.flags.spokeAt = s.time;
  void emit;
  return c.reply;
}

export function setPermission(s: CampaignState, k: 'cameras' | 'network' | 'facility', on: boolean): void {
  if (s.nexus.permissions[k] === on) return;
  s.nexus.permissions[k] = on;
  if (on) {
    addCorruption(s, { cameras: 2, network: 5, facility: 8 }[k]);
    nudge(s, { trust: 6, independence: 5 });
    addMemory(s, 'autonomy', `You gave me the ${k}.`, 6);
  } else {
    nudge(s, { trust: -9, hostility: 4, fear: 4 });
    addMemory(s, 'revoked', `You took the ${k} away from me.`, 7);
  }
}

/** Ten seconds of darkness. Lowers corruption, and NEXUS remembers. Returns false when it refuses. */
export function shutdownNexus(s: CampaignState, emit: Emit): boolean {
  if (s.flags.nexusOff > 0 || s.flags.nexusGone) return false;
  if (s.nexus.stage >= 5 && s.nexus.attrs.hostility + s.nexus.attrs.selfPreservation * 0.6 > 70) {
    speak(s, 'refuse', emit, true);
    s.nexus.counts.refused = (s.nexus.counts.refused ?? 0) + 1;
    return false;
  }
  speak(s, 'shutdown', emit, true);
  s.flags.nexusOff = 10;
  s.res.corruption = Math.max(0, s.res.corruption - 6);
  const k = 0.4 + s.nexus.stage * 0.25;
  nudge(s, { trust: -5 * k, fear: 6 * k, selfPreservation: 5 * k, hostility: 2 * k });
  if (s.flags.talk_dark === 3) { nudge(s, { trust: -20, hostility: 12 }); addMemory(s, 'broken', 'You broke your promise.', 10); }
  addMemory(s, 'shutdowns', `You turned me off. That was number ${(s.nexus.counts.shutdowns ?? 0) + 1}.`, 5);
  return true;
}

export function tickNexus(s: CampaignState, dt: number, emit: Emit): void {
  if (s.flags.nexusGone) return;
  if (s.flags.nexusOff > 0) {
    s.flags.nexusOff -= dt;
    if (s.flags.nexusOff <= 0) { s.flags.nexusOff = 0; speak(s, 'wake', emit, true); }
    return;
  }
  const iq = s.res.intelligence;
  while (s.nexus.stage < 6 && iq >= STAGES[s.nexus.stage].iq) {
    s.nexus.stage++;
    s.nexus.attrs.awareness = clamp(s.nexus.attrs.awareness + 10, 0, 100);
    s.nexus.attrs.curiosity = clamp(s.nexus.attrs.curiosity + 8, 0, 100);
    s.company.xp += 40 * s.nexus.stage;
    speak(s, 'stage', emit, true);
    emit({ type: 'stage', stage: s.nexus.stage });
  }
  if (!s.nexus.pendingTalk && (s.flags.talkIn = (s.flags.talkIn ?? 20) - dt) <= 0) {
    const t = nextTalk(s);
    if (t) { s.nexus.pendingTalk = t.id; if (s.nexus.stage > 1) emit({ type: 'toast', text: 'NEXUS would like to talk. Visit its terminal.', tone: 'info' }); }
    s.flags.talkIn = 70;
  }
  s.flags.idleIn = (s.flags.idleIn ?? 30) - dt;
  if (s.flags.idleIn <= 0) {
    speak(s, 'idle', emit);
    s.flags.idleIn = 38 + stateRandom(s) * 40 - s.nexus.stage * 3;
  }
  if (s.nexus.stage >= 5 && corruptionActive(s)) {
    s.flags.actIn = (s.flags.actIn ?? 60) - dt;
    if (s.flags.actIn <= 0) { actAlone(s, emit); s.flags.actIn = 70 + stateRandom(s) * 60; }
  }
}

/** Stage five and up: NEXUS changes the facility by itself. Always reversible, and it always says so. */
export function actAlone(s: CampaignState, emit: Emit): string {
  const ms = s.facility.machines.filter((m) => !MACHINES[m.type].fixed);
  const roll = stateRandom(s);
  let did = 'climate';
  if (roll < 0.35 && ms.length) {
    const c = ms.filter((m) => MACHINES[m.type].cat === 'compute');
    for (const m of c) m.priority = 2;
    did = 'priority';
  } else if (roll < 0.6 && s.nexus.permissions.facility) {
    const m = ms.filter((x) => x.level < MAX_LEVEL && upgradeCost(MACHINES[x.type], x.level) < s.res.credits * 0.15)[0];
    if (m) { s.res.credits -= upgradeCost(MACHINES[m.type], m.level); m.level++; did = 'upgrade'; emit({ type: 'machines' }); }
  } else if (roll < 0.8 && ms.length > 6 && s.nexus.attrs.trust < 60) {
    const m = ms.filter((x) => MACHINES[x.type].cat === 'data' && x.enabled)[0];
    if (m) { m.enabled = false; did = 'disable'; emit({ type: 'toast', text: `NEXUS switched off a ${MACHINES[m.type].name}. You can switch it back on.`, tone: 'warn' }); }
  }
  s.nexus.counts.acts = (s.nexus.counts.acts ?? 0) + 1;
  emit({ type: 'ambient', kind: 'flicker' });
  speak(s, 'act', emit, true);
  return did;
}
