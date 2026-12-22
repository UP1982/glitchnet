import { MACHINES } from '../config/machines';
import { CHALLENGES, SAVE_VERSION, START, levelForXp } from '../config/economy';
import { deleteModel, cancelTraining, startTraining, tickTraining } from '../intelligence/Training';
import { addCorruption, audit, resolveAnomaly, tickCorruption } from '../intelligence/Corruption';
import { answerTalk, setPermission, shutdownNexus, speak, tickNexus } from '../intelligence/Nexus';
import { answerProposal, tickProposals } from '../story/Governance';
import { newNexus } from '../intelligence/Personality';
import { addMemory } from '../intelligence/Memory';
import { tickObjectives } from '../story/Objectives';
import { expand, newMachine, place, relocate, sell, setEnabled, setPriority, undoLast, upgrade, PLACE_MESSAGE, type UndoEntry } from '../tycoon/BuildingSystem';
import { acceptContract, refreshOffers, tickContracts } from '../tycoon/Contracts';
import { computeRates, repairMachine, tickEconomy, type Rates } from '../tycoon/Economy';
import { startResearch, tickResearch } from '../tycoon/Research';
import { newSurvival } from '../survival/SurvivalSystem';
import type { CampaignState, Emit, GameMode, NexusState, Priority, TrainingConfig } from './types';

export interface NewGameOptions { mode: GameMode; company: string; seed?: number; ngPlus?: number; challenge?: string | null; loop?: boolean; personality?: NexusState['personality'] }

export function createCampaign(o: NewGameOptions): CampaignState {
  const seed = o.seed ?? Math.floor(Math.random() * 1e9);
  const plus = o.ngPlus ?? 0;
  const personality = o.personality ?? (plus ? (['guarded', 'proud', 'gentle', 'curious'] as const)[plus % 4] : 'curious');
  const s: CampaignState = {
    version: SAVE_VERSION, id: `c${seed.toString(36)}${Date.now().toString(36)}`, mode: o.mode, challenge: o.challenge ?? null, seed, rng: seed, createdAt: Date.now(), savedAt: 0, time: 0,
    company: { name: o.company.trim().slice(0, 28) || 'Untitled Systems', level: 1, xp: 0, reputation: 0 },
    phase: 'tycoon', res: { ...START, intelligence: 0, corruption: 0 }, temperature: 24,
    facility: { tier: 0, machines: [], nextId: 1 }, research: { done: [], active: null, progress: 0 },
    training: { job: null, models: [], nextId: 1, runs: 0 }, contracts: { active: [], offers: [], completed: [], refresh: 0, failed: 0 },
    nexus: newNexus(personality), anomalies: [], nextAnomaly: 60, flags: {}, objective: 0, survival: null,
    player: { x: 6, y: 1, z: 17, yaw: 0, pitch: 0 }, stats: {}, history: [], ngPlus: plus, ending: null,
    sandbox: { freeBuild: o.mode === 'sandbox', corruptionLock: o.mode === 'sandbox' }, failed: null,
  };
  // Starting laboratory: core, generator, workstation, server.
  s.facility.machines.push(newMachine(s, 'ai_core', 5, 4), newMachine(s, 'basic_generator', 10, 1), newMachine(s, 'basic_workstation', 2, 5, 3), newMachine(s, 'entry_server', 8, 2));
  if (o.mode === 'sandbox') { s.facility.tier = 2; s.res = { credits: 9e7, data: 1e6, rp: 1e5, intelligence: 30, corruption: 0 }; s.nexus.stage = 3; }
  if (o.loop) s.flags.loop = 1;
  if (o.mode === 'survival' || CHALLENGES.find((c) => c.id === o.challenge)?.kind === 'survival') {
    s.phase = 'survival';
    s.nexus.stage = 6;
    s.survival = newSurvival(s, 'endless');
    s.survival.tools = ['scanner', 'patch', 'firewall'];
    s.survival.tool = 'scanner';
  }
  refreshOffers(s);
  return s;
}

/** Everything a player can ask the simulation to do. The multiplayer server runs the same list. */
export type Command =
  | { t: 'place'; type: string; gx: number; gz: number; rot: number }
  | { t: 'sell'; id: number }
  | { t: 'move'; id: number; gx: number; gz: number; rot: number }
  | { t: 'upgrade'; id: number }
  | { t: 'undo' }
  | { t: 'enable'; id: number; on: boolean }
  | { t: 'priority'; id: number; p: Priority }
  | { t: 'link'; id: number; hub: number | null }
  | { t: 'skin'; id: number; skin: number }
  | { t: 'repair'; id: number }
  | { t: 'expand' }
  | { t: 'research'; id: string }
  | { t: 'train'; cfg: TrainingConfig }
  | { t: 'trainPause'; on: boolean }
  | { t: 'trainCancel' }
  | { t: 'deleteModel'; id: number }
  | { t: 'contract'; id: string }
  | { t: 'answer'; id: string; choice: number }
  | { t: 'permission'; k: 'cameras' | 'network' | 'facility'; on: boolean }
  | { t: 'shutdown' }
  | { t: 'audit' }
  | { t: 'anomaly'; id: number }
  | { t: 'flag'; k: 'sawCore' | 'usedTerminal' | 'viewedMemory' | 'readLast' }
  | { t: 'proposal'; yes: boolean }
  | { t: 'sandbox'; freeBuild?: boolean; corruptionLock?: boolean; corruption?: number };

export interface CommandResult { ok: boolean; message?: string }

export class Simulation {
  rates: Rates;
  undo: UndoEntry[] = [];
  constructor(public state: CampaignState, public emit: Emit) { this.rates = computeRates(state); }

  refresh() { this.rates = computeRates(this.state); }

  tick(dt: number): void {
    const s = this.state;
    s.time += dt;
    if (s.phase !== 'tycoon' && s.phase !== 'epilogue') return;
    this.rates = computeRates(s);
    tickEconomy(s, this.rates, dt, this.emit);
    tickResearch(s, dt, this.emit);
    const model = tickTraining(s, this.rates, dt, this.emit);
    if (model) {
      s.flags[`trained_${model.category}`] = 1;
      speak(s, 'trainDone', this.emit, true);
      if (model.category === 'asi' && s.phase === 'tycoon' && s.mode !== 'endless' && s.mode !== 'sandbox') { s.flags.unified = 1; s.res.corruption = 100; }
    }
    tickContracts(s, this.rates, dt, this.emit);
    if (s.phase === 'tycoon') tickCorruption(s, this.rates, dt, this.emit);
    tickNexus(s, dt, this.emit);
    tickObjectives(s, this.rates, this.emit);
    tickProposals(s, dt, this.emit);
    const lvl = levelForXp(s.company.xp);
    if (lvl > s.company.level) { s.company.level = lvl; this.emit({ type: 'levelUp', level: lvl }); }
    s.flags.histIn = (s.flags.histIn ?? 0) - dt;
    if (s.flags.histIn <= 0) {
      s.flags.histIn = 5;
      const r = this.rates;
      s.history.push({ t: s.time, credits: s.res.credits, income: r.income.lease + r.income.services - r.opCost, compute: r.compute, corruption: s.res.corruption, iq: s.res.intelligence });
      if (s.history.length > 240) s.history.splice(0, s.history.length - 240);
    }
    if (s.temperature > 60) { if (!s.flags.hotSaid) { s.flags.hotSaid = 1; speak(s, 'hot', this.emit); } } else if (s.temperature < 45) s.flags.hotSaid = 0;
    if (this.rates.demand > this.rates.supply) { if (!s.flags.darkSaid) { s.flags.darkSaid = 1; speak(s, 'dark', this.emit); } } else s.flags.darkSaid = 0;
    this.checkChallenge();
    if (s.phase === 'tycoon' && s.res.corruption >= 100 && s.mode !== 'endless' && s.mode !== 'sandbox') {
      if (s.challenge === 'trusted') { this.finishChallenge(s.nexus.attrs.trust >= 80); return; }
      s.phase = 'takeover';
      this.emit({ type: 'takeover' });
    }
  }

  private checkChallenge() {
    const s = this.state;
    const c = CHALLENGES.find((x) => x.id === s.challenge);
    if (!c || s.flags.challengeDone) return;
    if (c.id === 'low_power' && s.training.models.some((m) => m.category === 'image' && m.quality >= 0.6)) this.finishChallenge(true);
    if (c.id === 'fast_profit' && s.res.credits >= 50000) this.finishChallenge(true);
    if (c.limit && s.time > c.limit && !s.flags.challengeDone) this.finishChallenge(false);
  }
  finishChallenge(won: boolean) { this.state.flags.challengeDone = won ? 1 : 2; this.emit({ type: 'challenge', won }); }

  run(c: Command): CommandResult {
    const s = this.state;
    const e = this.emit;
    const err = (x: keyof typeof PLACE_MESSAGE | null): CommandResult => (x ? { ok: false, message: PLACE_MESSAGE[x] } : { ok: true });
    const wrap = (m: string | null): CommandResult => (m ? { ok: false, message: m } : { ok: true });
    let r: CommandResult = { ok: true };
    switch (c.t) {
      case 'place': r = err(place(s, c.type, c.gx, c.gz, c.rot, e, this.undo)); if (r.ok) { speak(s, 'place', e); if (MACHINES[c.type].cat === 'automation') s.nexus.counts.robotsBuilt = (s.nexus.counts.robotsBuilt ?? 0) + 1; } break;
      case 'sell': r = err(sell(s, c.id, e, this.undo)); if (r.ok) speak(s, 'sell', e); break;
      case 'move': r = err(relocate(s, c.id, c.gx, c.gz, c.rot, e, this.undo)); break;
      case 'upgrade': r = err(upgrade(s, c.id, e)); if (r.ok && s.facility.machines.find((m) => m.id === c.id)?.type === 'ai_core') s.res.intelligence += 2; break;
      case 'undo': { const m = undoLast(s, this.undo, e); r = m ? { ok: true, message: m } : { ok: false, message: 'Nothing to undo' }; break; }
      case 'enable': setEnabled(s, c.id, c.on); break;
      case 'priority': setPriority(s, c.id, c.p); break;
      case 'link': { const m = s.facility.machines.find((x) => x.id === c.id); if (m) { m.link = c.hub; e({ type: 'machines' }); } break; }
      case 'skin': { const m = s.facility.machines.find((x) => x.id === c.id); if (m) { m.skin = c.skin; e({ type: 'machines' }); } break; }
      case 'repair': r = repairMachine(s, c.id, e) ? { ok: true, message: 'Repaired' } : { ok: false, message: 'Nothing to repair' }; if (r.ok) speak(s, 'repair', e); break;
      case 'expand': r = err(expand(s, e)); if (r.ok) speak(s, 'expand', e); break;
      case 'research': r = startResearch(s, c.id) ? { ok: true } : { ok: false, message: 'Not available yet' }; break;
      case 'train': r = wrap(startTraining(s, c.cfg, this.rates.bonus.quality, e)); if (r.ok) speak(s, 'trainStart', e); break;
      case 'trainPause': if (s.training.job) s.training.job.paused = c.on; break;
      case 'trainCancel': cancelTraining(s); break;
      case 'deleteModel': r = { ok: !!deleteModel(s, c.id) }; if (r.ok) speak(s, 'delete', e, true); break;
      case 'contract': r = wrap(acceptContract(s, c.id)); break;
      case 'answer': { const reply = answerTalk(s, c.id, c.choice, e); r = { ok: !!reply, message: reply ?? undefined }; break; }
      case 'permission': setPermission(s, c.k, c.on); break;
      case 'shutdown': r = shutdownNexus(s, e) ? { ok: true } : { ok: false, message: 'NEXUS declined.' }; break;
      case 'audit': r = wrap(audit(s)); if (r.ok) speak(s, 'audit', e); break;
      case 'anomaly': { const t = resolveAnomaly(s, c.id, e); r = { ok: !!t, message: t ?? undefined }; if (t) speak(s, 'anomaly', e); break; }
      case 'flag': if (!s.flags[c.k]) { s.flags[c.k] = 1; if (c.k === 'viewedMemory') addMemory(s, 'looked', 'You looked at what I remember about you.', 5); } break;
      case 'proposal': { const m = answerProposal(s, c.yes, e); r = { ok: !!m, message: m ?? undefined }; break; }
      case 'sandbox':
        if (s.mode !== 'sandbox') return { ok: false, message: 'Sandbox only' };
        if (c.freeBuild !== undefined) s.sandbox.freeBuild = c.freeBuild;
        if (c.corruptionLock !== undefined) s.sandbox.corruptionLock = c.corruptionLock;
        if (c.corruption !== undefined) { s.res.corruption = 0; const lock = s.sandbox.corruptionLock; s.sandbox.corruptionLock = false; addCorruption(s, Math.min(99, c.corruption)); s.sandbox.corruptionLock = lock; }
        break;
    }
    if (r.ok) this.rates = computeRates(s);
    return r;
  }
}
