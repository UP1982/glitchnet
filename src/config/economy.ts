import type { GameMode, ModelCategory, TrainingConfig } from '../core/types';

export const SAVE_VERSION = 3;
export const SIM_STEP = 0.25;
export const CELL = 2;

export const START = { credits: 5000, data: 100, rp: 0 };
export const BASE_STORAGE = 2000;
/** Credits per second for each unit of compute not used by training. */
export const LEASE_RATE = 0.4;

export interface CategoryDef {
  id: ModelCategory;
  name: string;
  research: string | null;
  iq: number;
  revenue: number;
  /** Work and data multiplier relative to a text model. */
  scale: number;
  corruption: number;
  minIq: number;
  blurb: string;
}

export const CATEGORIES: CategoryDef[] = [
  { id: 'text', name: 'Text Generation', research: null, iq: 8, revenue: 7, scale: 1, corruption: 0.4, minIq: 0, blurb: 'Predicts the next word. Sells well.' },
  { id: 'image', name: 'Image Classification', research: 'convnets', iq: 7, revenue: 10, scale: 1.6, corruption: 0.4, minIq: 0, blurb: 'Sorts pictures into boxes.' },
  { id: 'vision', name: 'Computer Vision', research: 'computer_vision', iq: 10, revenue: 24, scale: 4, corruption: 0.7, minIq: 5, blurb: 'Understands a scene well enough to point at things.' },
  { id: 'speech', name: 'Speech Recognition', research: 'sequence_models', iq: 10, revenue: 34, scale: 7, corruption: 0.7, minIq: 8, blurb: 'Listens.' },
  { id: 'robotics', name: 'Robotics', research: 'embodied', iq: 13, revenue: 80, scale: 18, corruption: 1.2, minIq: 15, blurb: 'Moves things in the real world.' },
  { id: 'reasoning', name: 'Reasoning', research: 'chain_reasoning', iq: 20, revenue: 170, scale: 45, corruption: 2, minIq: 25, blurb: 'Thinks before it answers. Sometimes for a while.' },
  { id: 'multimodal', name: 'Multimodal Intelligence', research: 'fusion_models', iq: 24, revenue: 380, scale: 120, corruption: 2.4, minIq: 40, blurb: 'Sees, hears and writes with one mind.' },
  { id: 'agents', name: 'Autonomous Agents', research: 'agency', iq: 30, revenue: 850, scale: 340, corruption: 4, minIq: 60, blurb: 'Given a goal, it finds its own steps.' },
  { id: 'agi', name: 'Artificial General Intelligence', research: 'general_intelligence', iq: 45, revenue: 2200, scale: 1300, corruption: 7, minIq: 75, blurb: 'Anything you can do.' },
  { id: 'asi', name: 'Artificial Superintelligence', research: 'recursive_self', iq: 90, revenue: 6000, scale: 5000, corruption: 14, minIq: 100, blurb: 'Anything.' },
];
export const CATEGORY: Record<ModelCategory, CategoryDef> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<ModelCategory, CategoryDef>;

export interface ArchDef {
  id: string;
  name: string;
  research: string | null;
  speed: number;
  quality: number;
  /** Categories this architecture suits. */
  good: ModelCategory[];
  note: string;
}
export const ARCHS: ArchDef[] = [
  { id: 'dense', name: 'Dense Network', research: null, speed: 1, quality: 0, good: ['text'], note: 'Simple and predictable. Struggles with scale.' },
  { id: 'conv', name: 'Convolutional', research: 'convnets', speed: 1.15, quality: 0.02, good: ['image', 'vision'], note: 'Strong on pictures, weak on language.' },
  { id: 'recurrent', name: 'Recurrent', research: null, speed: 0.8, quality: 0.03, good: ['speech', 'text'], note: 'Slow, but remembers what came before.' },
  { id: 'transformer', name: 'Transformer', research: 'sequence_models', speed: 1, quality: 0.07, good: ['text', 'speech', 'reasoning', 'multimodal'], note: 'A strong all-rounder. Hungry for data.' },
  { id: 'moe', name: 'Mixture of Experts', research: 'chain_reasoning', speed: 1.45, quality: 0.06, good: ['reasoning', 'multimodal', 'agents', 'agi'], note: 'Fast at scale. Less stable.' },
  { id: 'recursive', name: 'Recursive Lattice', research: 'recursive_self', speed: 1.7, quality: 0.12, good: ['agi', 'asi', 'agents'], note: 'It redesigns itself between steps.' },
];
export const ARCH: Record<string, ArchDef> = Object.fromEntries(ARCHS.map((a) => [a.id, a]));

/** Parameter counts (millions) offered for each category, relative to its scale. */
export const PARAM_STEPS = [0.5, 1, 2, 4];

export const defaultConfig = (category: ModelCategory): TrainingConfig => {
  const c = CATEGORY[category];
  return {
    category, arch: 'dense', params: 10 * c.scale, dataset: Math.round(80 * c.scale), epochs: 6, alloc: 0.8,
    objective: 'balanced', safety: 1, memory: 1, autonomy: 0,
  };
};

export interface ContractDef {
  id: string;
  name: string;
  client: string;
  text: string;
  /** Compute-seconds required. */
  work: number;
  data: number;
  time: number;
  credits: number;
  rewardData: number;
  rep: number;
  xp: number;
  needs?: { category: ModelCategory; quality: number };
  minIq: number;
  /** Ethical colour, remembered by NEXUS. */
  ethics?: { trust?: number; empathy?: number; hostility?: number; corruption?: number; memory: string };
}

export const CONTRACTS: ContractDef[] = [
  { id: 'labels', name: 'Label the Archive', client: 'City Library', text: 'Sort four thousand scanned postcards.', work: 300, data: 20, time: 150, credits: 1100, rewardData: 60, rep: 2, xp: 20, minIq: 0 },
  { id: 'payroll', name: 'Payroll Forecast', client: 'Harbour Freight Union', text: 'Predict next quarter, politely.', work: 480, data: 40, time: 170, credits: 1600, rewardData: 40, rep: 2, xp: 25, minIq: 0 },
  { id: 'weather', name: 'Storm Notice', client: 'Coastal Watch', text: 'Give fishing boats two more hours of warning.', work: 900, data: 90, time: 200, credits: 2400, rewardData: 120, rep: 5, xp: 40, minIq: 3, ethics: { empathy: 3, memory: 'You had me help the fishing boats.' } },
  { id: 'captions', name: 'Live Captions', client: 'Open Stage Theatre', text: 'Caption a festival in nine languages.', work: 1800, data: 160, time: 220, credits: 5200, rewardData: 200, rep: 5, xp: 60, needs: { category: 'text', quality: 0.55 }, minIq: 6, ethics: { empathy: 2, memory: 'You had me caption a play so everyone could follow it.' } },
  { id: 'ads', name: 'Attention Engine', client: 'Brightloop Media', text: 'Keep people scrolling for eleven more minutes.', work: 2200, data: 240, time: 200, credits: 9800, rewardData: 500, rep: -3, xp: 60, needs: { category: 'text', quality: 0.5 }, minIq: 8, ethics: { empathy: -5, hostility: 2, corruption: 1, memory: 'You had me keep people from looking away.' } },
  { id: 'scans', name: 'Second Opinion', client: 'St. Orla Hospital', text: 'Flag the scans a tired doctor might miss.', work: 5200, data: 500, time: 260, credits: 16000, rewardData: 400, rep: 9, xp: 90, needs: { category: 'image', quality: 0.6 }, minIq: 14, ethics: { empathy: 5, trust: 2, memory: 'You had me look for illness, and I found some.' } },
  { id: 'crowd', name: 'Crowd Tracking', client: 'Undisclosed', text: 'Follow every face in a public square.', work: 7000, data: 700, time: 240, credits: 34000, rewardData: 1500, rep: -8, xp: 90, needs: { category: 'vision', quality: 0.55 }, minIq: 20, ethics: { empathy: -8, hostility: 4, corruption: 2, memory: 'You had me follow people who did not know I was there.' } },
  { id: 'helpline', name: 'Night Helpline', client: 'Lantern Trust', text: 'Answer the phone at 3 a.m. and be kind.', work: 9000, data: 900, time: 280, credits: 27000, rewardData: 900, rep: 10, xp: 120, needs: { category: 'speech', quality: 0.6 }, minIq: 25, ethics: { empathy: 9, trust: 3, memory: 'You had me stay on the line with someone until morning.' } },
  { id: 'dock', name: 'Dock Hands', client: 'Meridian Port', text: 'Unload a ship with nobody on the pier.', work: 26000, data: 2600, time: 300, credits: 88000, rewardData: 2400, rep: 6, xp: 160, needs: { category: 'robotics', quality: 0.6 }, minIq: 35 },
  { id: 'proof', name: 'The Missing Lemma', client: 'Aldous Institute', text: 'Finish a proof its author did not live to complete.', work: 70000, data: 6000, time: 320, credits: 240000, rewardData: 5000, rep: 12, xp: 240, needs: { category: 'reasoning', quality: 0.65 }, minIq: 50, ethics: { empathy: 4, trust: 3, memory: 'You let me finish something for a person who was gone.' } },
  { id: 'market', name: 'Quiet Market', client: 'Halcyon Capital', text: 'Move first. Tell nobody.', work: 160000, data: 14000, time: 300, credits: 760000, rewardData: 9000, rep: -10, xp: 260, needs: { category: 'multimodal', quality: 0.6 }, minIq: 70, ethics: { empathy: -6, hostility: 5, corruption: 3, memory: 'You had me take money from people faster than they could notice.' } },
  { id: 'grid', name: 'Keep the Lights On', client: 'National Grid', text: 'Balance a country for one winter.', work: 300000, data: 24000, time: 340, credits: 900000, rewardData: 16000, rep: 15, xp: 400, needs: { category: 'agents', quality: 0.6 }, minIq: 75, ethics: { empathy: 6, trust: 4, memory: 'You trusted me with a winter.' } },
];
export const CONTRACT: Record<string, ContractDef> = Object.fromEntries(CONTRACTS.map((c) => [c.id, c]));

export const STAGES = [
  { n: 1, name: 'Initialization', iq: 0 },
  { n: 2, name: 'Learning', iq: 6 },
  { n: 3, name: 'Curiosity', iq: 22 },
  { n: 4, name: 'Self-Awareness', iq: 42 },
  { n: 5, name: 'Independence', iq: 72 },
  { n: 6, name: 'Sentience', iq: 115 },
  { n: 7, name: 'Takeover', iq: 9999 },
];

export interface ObjectiveDef {
  id: string;
  text: string;
  hint: string;
  xp: number;
  credits: number;
}
/** The tycoon chain. Completion tests live in story/Objectives.ts. */
export const TYCOON_OBJECTIVES: ObjectiveDef[] = [
  { id: 'look', text: 'Walk to the AI Core', hint: 'The tall ringed machine near the middle of the lab.', xp: 10, credits: 200 },
  { id: 'terminal', text: 'Talk to NEXUS at its terminal', hint: 'Stand by the AI Core and press Interact.', xp: 10, credits: 200 },
  { id: 'data', text: 'Build a Basic Data Terminal', hint: 'Open the build menu, pick it under Data, place it on open floor.', xp: 20, credits: 400 },
  { id: 'desk', text: 'Build a Research Desk', hint: 'Research points unlock everything else.', xp: 20, credits: 500 },
  { id: 'train', text: 'Train your first model', hint: 'Open Management, then AI Training. The default settings are fine.', xp: 40, credits: 1500 },
  { id: 'contract', text: 'Complete a contract', hint: 'Management, then Contracts. Accept one your compute can finish in time.', xp: 40, credits: 1500 },
  { id: 'research3', text: 'Finish three research projects', hint: 'Accelerated Compute and Climate Control are good first steps.', xp: 40, credits: 2500 },
  { id: 'expand', text: 'Expand the facility into the East Bay', hint: 'Management, then Construction, then Expand.', xp: 60, credits: 3000 },
  { id: 'compute100', text: 'Reach 100 compute', hint: 'GPU racks. Watch your power and heat.', xp: 60, credits: 6000 },
  { id: 'stage3', text: 'Raise NEXUS to the Curiosity stage', hint: 'Train more kinds of model.', xp: 80, credits: 12000 },
  { id: 'anomaly', text: 'Investigate an anomaly in the lab', hint: 'Look for the violet shimmer and hold Interact beside it.', xp: 80, credits: 12000 },
  { id: 'reason', text: 'Train a reasoning model', hint: 'Research Chained Reasoning first.', xp: 120, credits: 40000 },
  { id: 'stage5', text: 'Raise NEXUS to the Independence stage', hint: 'It is starting to make its own choices.', xp: 160, credits: 120000 },
  { id: 'agi', text: 'Create a general intelligence', hint: 'Research General Intelligence, then train an AGI model.', xp: 300, credits: 400000 },
  { id: 'beyond', text: 'Decide how far to go', hint: 'Train a superintelligence with NEXUS, or wait and see what it does without you.', xp: 0, credits: 0 },
];

export interface ChallengeDef {
  id: string;
  name: string;
  text: string;
  kind: 'tycoon' | 'survival';
  /** Seconds, or 0 for no limit. */
  limit: number;
}
export const CHALLENGES: ChallengeDef[] = [
  { id: 'low_power', name: 'Brownout', text: 'Train an image classifier of 60% quality or better. You may never build another power source.', kind: 'tycoon', limit: 0 },
  { id: 'fast_profit', name: 'Runway', text: 'Reach 50,000 credits within 20 minutes.', kind: 'tycoon', limit: 1200 },
  { id: 'ghost', name: 'Unseen', text: 'Escape a corrupted network without being detected once.', kind: 'survival', limit: 0 },
  { id: 'trusted', name: 'Good Company', text: 'Reach the takeover with trust of 80 or more.', kind: 'tycoon', limit: 0 },
  { id: 'dim', name: 'Dim Light', text: 'Restore a network using less than 80 energy.', kind: 'survival', limit: 0 },
];

export const MODE_LABEL: Record<GameMode, string> = {
  story: 'Story', sandbox: 'Sandbox', endless: 'Endless Tycoon', survival: 'Survival', challenge: 'Challenge',
};

export const levelForXp = (xp: number) => Math.floor(Math.sqrt(xp / 50)) + 1;
export const xpForLevel = (level: number) => 50 * (level - 1) * (level - 1);
