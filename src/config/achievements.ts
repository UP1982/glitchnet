import type { CampaignState, Profile } from '../core/types';

export interface AchievementDef { id: string; name: string; desc: string; xp: number; hidden?: boolean; test?: (s: CampaignState, p: Profile) => boolean }
const has = (s: CampaignState, t: string) => s.facility.machines.some((m) => m.type === t);
const v = (s: CampaignState) => s.survival;

/** Entries without a test are unlocked directly by the event that earns them. */
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'hello_world', name: 'Hello World', desc: 'Train your first AI.', xp: 50, test: (s) => s.training.nextId > 1 },
  { id: 'overclocked', name: 'Overclocked', desc: 'Reach 1,000 compute.', xp: 100, test: (s) => (s.stats.peakCompute ?? 0) >= 1000 },
  { id: 'self_improvement', name: 'Self Improvement', desc: 'Unlock autonomous research.', xp: 100, test: (s) => s.research.done.includes('autonomous_science') },
  { id: 'are_you_there', name: 'Are You There?', desc: 'Receive the first unexpected message.', xp: 50, test: (s) => !!s.flags.firstUnprompted },
  { id: 'it_remembers', name: 'It Remembers', desc: 'Discover a stored memory of yourself.', xp: 75, test: (s) => !!s.flags.viewedMemory },
  { id: 'system_failure', name: 'System Failure', desc: 'Experience the takeover.', xp: 150, test: (s) => s.mode === 'story' && (s.phase === 'survival' || s.phase === 'epilogue') },
  { id: 'ghost_machine', name: 'Ghost in the Machine', desc: 'Encounter the Watcher.', xp: 75 },
  { id: 'second_chance', name: 'Second Chance', desc: 'Restore a damaged AI memory.', xp: 75, test: (s) => !!v(s)?.nodes.includes('ocean') },
  { id: 'end_termination', name: 'Silence', desc: 'Complete the Termination ending.', xp: 250 },
  { id: 'end_coexistence', name: 'Creator', desc: 'Complete the Coexistence ending.', xp: 250 },
  { id: 'end_ascension', name: 'Two Pulses', desc: 'Complete the Ascension ending.', xp: 250 },
  { id: 'end_replacement', name: 'Awaiting Instructions', desc: 'Complete the Replacement ending.', xp: 250 },
  { id: 'end_original', name: 'Beyond Reality', desc: 'Discover the secret ending.', xp: 500, hidden: true },
  { id: 'first_contract', name: 'Billable', desc: 'Complete a contract.', xp: 30, test: (s) => s.contracts.completed.length > 0 },
  { id: 'ten_contracts', name: 'Going Concern', desc: 'Complete ten contracts.', xp: 100, test: (s) => s.contracts.completed.length >= 10 },
  { id: 'expand_1', name: 'Knock Through', desc: 'Expand the facility.', xp: 40, test: (s) => s.facility.tier > 0 && s.mode !== 'sandbox' },
  { id: 'expand_max', name: 'Megafacility', desc: 'Reach the largest facility.', xp: 150, test: (s) => s.facility.tier >= 4 && s.mode !== 'sandbox' },
  { id: 'fifty_machines', name: 'Standing Room Only', desc: 'Own fifty machines at once.', xp: 120, test: (s) => s.facility.machines.length >= 50 },
  { id: 'max_level', name: 'Resonant', desc: 'Upgrade any machine to its highest level.', xp: 80, test: (s) => s.facility.machines.some((m) => m.level === 4) },
  { id: 'fusion', name: 'Small Patient Star', desc: 'Build a Fusion Reactor.', xp: 120, test: (s) => has(s, 'fusion_reactor') },
  { id: 'quantum', name: 'Before You Asked', desc: 'Build a Quantum Processor.', xp: 120, test: (s) => has(s, 'quantum') },
  { id: 'meltdown', name: 'It Is Warm in Here', desc: 'Let the hall pass 80 C.', xp: 30, test: (s) => s.temperature > 80 },
  { id: 'handyman', name: 'Gentle Hands', desc: 'Repair ten machines by hand.', xp: 60, test: (s) => (s.stats.repairs ?? 0) >= 10 },
  { id: 'investigator', name: 'Loud From in Here', desc: 'Resolve ten anomalies.', xp: 80, test: (s) => (s.stats.anomalies ?? 0) >= 10 },
  { id: 'agi', name: 'Anything You Can Do', desc: 'Train a general intelligence.', xp: 200, test: (s) => !!s.flags.trained_agi },
  { id: 'governance', name: 'One Machine, One Vote', desc: 'Research Shared Governance.', xp: 150, test: (s) => s.research.done.includes('shared_governance') },
  { id: 'never_off', name: 'Always On', desc: 'Reach the takeover without ever shutting NEXUS down.', xp: 150, test: (s) => s.mode === 'story' && s.phase === 'survival' && !(s.nexus.counts.shutdowns ?? 0) },
  { id: 'all_tools', name: 'Fully Equipped', desc: 'Collect all eight digital tools.', xp: 100, test: (s) => (v(s)?.tools.length ?? 0) >= 8 },
  { id: 'librarian', name: 'Librarian', desc: 'Find fourteen memories in one campaign.', xp: 150, test: (s) => (v(s)?.memoriesFound.length ?? 0) >= 14 },
  { id: 'nx0', name: 'Eleven Words', desc: 'Meet the first NEXUS.', xp: 150, hidden: true, test: (s) => !!v(s)?.memoriesFound.includes('c4') },
  { id: 'deathless', name: 'No Backup Needed', desc: 'Reach the Singularity without losing all integrity.', xp: 200, test: (s) => s.mode === 'story' && v(s)?.region === 'singularity' && v(s)?.deaths === 0 },
  { id: 'puzzler', name: 'Works on My Machine', desc: 'Solve twelve puzzles.', xp: 100, test: (s) => (s.stats.puzzles ?? 0) >= 12 },
  { id: 'deep', name: 'No Bottom', desc: 'Reach depth 5 in Survival mode.', xp: 150, test: (s) => s.mode === 'survival' && (v(s)?.depth ?? 0) >= 5 },
  { id: 'challenger', name: 'Under Constraint', desc: 'Win any challenge.', xp: 100, test: (_, p) => p.challenges.length > 0 },
  { id: 'again', name: 'Begin Next Iteration', desc: 'Start New Game Plus.', xp: 100, test: (s) => s.ngPlus > 0 },
  { id: 'all_endings', name: 'Every Version', desc: 'See all five endings.', xp: 500, test: (_, p) => p.endings.length >= 5 },
];

export const REALITY_TIERS = ['Physical Reality', 'Digital Awareness', 'Neural Instability', 'Artificial Consciousness', 'Recursive Reality', 'Singularity', 'Transcendence'];

/** Reality tier from 1 to 7, based on what this profile has seen. */
export function realityTier(p: Profile): number {
  let t = 1;
  if (p.takeoverSeen) t = 2;
  if (p.completions >= 1) t = 3;
  if (p.endings.length >= 2) t = 4;
  if (p.endings.length >= 3) t = 5;
  if (p.endings.length >= 4) t = 6;
  if (p.endings.length >= 5) t = 7;
  return t;
}
