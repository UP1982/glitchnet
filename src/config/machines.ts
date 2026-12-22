import type { MachineCategory } from '../core/types';

export interface MachineDef {
  id: string;
  name: string;
  cat: MachineCategory;
  desc: string;
  /** Footprint in grid cells (width, depth) before rotation. One cell is 2 metres. */
  size: [number, number];
  height: number;
  price: number;
  /** Credits per second while running. */
  op: number;
  /** kW drawn. */
  power: number;
  /** kW supplied. */
  supply: number;
  heat: number;
  cool: number;
  compute: number;
  data: number;
  rp: number;
  storage: number;
  /** Corruption percentage points per minute while running. */
  corruption: number;
  /** Facility-wide bonuses, applied once per machine with diminishing returns. */
  bonus: { train?: number; quality?: number; rp?: number; contract?: number; all?: number; repair?: number };
  research: string | null;
  max: number;
  failure: string;
  working: string;
  sound: 'fan' | 'hum' | 'pump' | 'click' | 'servo' | 'chime' | 'reactor';
  upgrades: [string, string, string];
  hub: boolean;
  experimental: boolean;
  fixed: boolean;
}

type Partialish = Partial<MachineDef> & Pick<MachineDef, 'id' | 'name' | 'cat' | 'desc' | 'size' | 'height' | 'price'>;

const UPGRADES: Record<MachineCategory, [string, string, string]> = {
  data: ['Wideband intake', 'Parallel parsers', 'Predictive ingestion'],
  compute: ['Tuned clocks', 'Denser silicon', 'Optical interconnect'],
  research: ['Better instruments', 'Second shift', 'Automated hypotheses'],
  power: ['Clean regulators', 'High-output coils', 'Superconducting bus'],
  cooling: ['Wider ducting', 'Variable pumps', 'Phase-change loop'],
  automation: ['Faster servos', 'Shared maps', 'Fleet learning'],
  ai: ['Wider bus', 'Low-latency lattice', 'Resonant substrate'],
};

const FAILURE: Record<MachineCategory, string> = {
  data: 'Drops packets when wear passes 70% and stalls until repaired.',
  compute: 'Trips its thermal breaker when the room passes 80 C.',
  research: 'Loses calibration when power falls below half.',
  power: 'Trips when wear passes 85%.',
  cooling: 'Pumps seize when wear passes 85%.',
  automation: 'Loses its route map when wear is high.',
  ai: 'Desynchronises when starved of power.',
};

const SOUND: Record<MachineCategory, MachineDef['sound']> = {
  data: 'click', compute: 'fan', research: 'chime', power: 'reactor', cooling: 'pump', automation: 'servo', ai: 'hum',
};

function def(d: Partialish): MachineDef {
  return {
    op: 0, power: 0, supply: 0, heat: 0, cool: 0, compute: 0, data: 0, rp: 0, storage: 0, corruption: 0,
    bonus: {}, research: null, max: 99, failure: FAILURE[d.cat], working: 'Running.', sound: SOUND[d.cat],
    upgrades: UPGRADES[d.cat], hub: false, experimental: false, fixed: false,
    ...d,
  };
}

const LIST: MachineDef[] = [
  // Data collection
  def({ id: 'data_terminal', name: 'Basic Data Terminal', cat: 'data', size: [1, 1], height: 1.7, price: 600, op: 0.3, power: 4, heat: 2, data: 1.2,
    desc: 'A public feed reader with a tape-style buffer. Slow, honest work.', working: 'Reels turn as records arrive.' }),
  def({ id: 'data_collector', name: 'Advanced Data Collector', cat: 'data', size: [1, 1], height: 2.6, price: 3500, op: 1.6, power: 15, heat: 6, data: 6,
    research: 'data_pipelines', desc: 'A rotating receiver mast that samples a whole city block of open traffic.', working: 'The mast sweeps.' }),
  def({ id: 'synth_generator', name: 'Synthetic Data Generator', cat: 'data', size: [2, 1], height: 2.1, price: 14000, op: 6, power: 45, heat: 20, data: 24, corruption: 0.05,
    research: 'synthetic_data', desc: 'Two mirrored chambers that invent plausible records for each other to believe.', working: 'Twin prisms counter-rotate.' }),
  def({ id: 'global_datacenter', name: 'Global Data Center', cat: 'data', size: [3, 2], height: 2.9, price: 60000, op: 22, power: 140, heat: 60, data: 95, storage: 20000,
    research: 'global_ingest', desc: 'A globe of live routes above a ring of storage. Adds a large archive.', working: 'Routes arc across the globe.' }),
  def({ id: 'data_factory', name: 'Autonomous Data Factory', cat: 'data', size: [3, 3], height: 3.2, price: 240000, op: 75, power: 380, heat: 150, data: 380, corruption: 0.2, experimental: true,
    research: 'autonomous_data', desc: 'It decides what is worth knowing, then goes and gets it.', working: 'Presses stamp data plates onto a conveyor.' }),

  // Compute
  def({ id: 'basic_workstation', name: 'Basic Workstation', cat: 'compute', size: [1, 1], height: 1.4, price: 500, op: 0.2, power: 4, heat: 3, compute: 2,
    desc: 'A desk, two monitors, one chair. Every empire starts with one.', working: 'Monitors scroll.' }),
  def({ id: 'entry_server', name: 'Entry-Level Server', cat: 'compute', size: [1, 1], height: 1.6, price: 1200, op: 0.5, power: 12, heat: 8, compute: 6,
    desc: 'A half-height rack with room to grow and a fan that never quite settles.', working: 'Drive lights flicker.' }),
  def({ id: 'gpu_workstation', name: 'GPU Workstation', cat: 'compute', size: [1, 1], height: 1.6, price: 2000, op: 0.9, power: 18, heat: 14, compute: 12,
    research: 'gpu_compute', desc: 'A glass-sided tower with exposed accelerators beside a curved display.', working: 'Accelerator fans spin.' }),
  def({ id: 'gpu_rack', name: 'GPU Server Rack', cat: 'compute', size: [1, 1], height: 2.5, price: 7500, op: 2.8, power: 50, heat: 45, compute: 45,
    research: 'parallel_training', desc: 'Full-height rack of accelerators behind a mesh door.', working: 'Rows of activity lights chase.' }),
  def({ id: 'compute_cluster', name: 'Compute Cluster', cat: 'compute', size: [2, 2], height: 2.6, price: 30000, op: 10, power: 160, heat: 140, compute: 190,
    research: 'clustering', desc: 'Four racks around a shared cold aisle and an overhead bus.', working: 'Light runs around the overhead bus.' }),
  def({ id: 'neural_array', name: 'Neural Processing Array', cat: 'compute', size: [2, 2], height: 2.8, price: 95000, op: 28, power: 380, heat: 300, compute: 620,
    research: 'neuromorphic', desc: 'Hexagonal towers of brain-shaped silicon that fire in patterns.', working: 'Hex cells pulse in waves.' }),
  def({ id: 'supercomputer', name: 'Supercomputer', cat: 'compute', size: [3, 2], height: 3, price: 320000, op: 85, power: 1100, heat: 900, compute: 2200,
    research: 'exascale', desc: 'A curved wall of cabinets with a coolant waterfall running down its spine.', working: 'Coolant runs down the spine.' }),
  def({ id: 'quantum', name: 'Experimental Quantum Processor', cat: 'compute', size: [2, 2], height: 3.4, price: 900000, op: 210, power: 1600, heat: 500, compute: 8000, corruption: 0.6, experimental: true,
    research: 'quantum', desc: 'A gold chandelier in a cryostat. It answers questions slightly before they are asked.', working: 'The chandelier turns inside its shield.' }),

  // Research
  def({ id: 'research_desk', name: 'Research Desk', cat: 'research', size: [1, 1], height: 1.5, price: 800, op: 0.3, power: 3, heat: 1, rp: 0.5,
    desc: 'A whiteboard, a lamp and a stubborn question.', working: 'Equations draw and erase themselves.' }),
  def({ id: 'ml_lab', name: 'Machine Learning Laboratory', cat: 'research', size: [2, 1], height: 2.2, price: 6000, op: 2, power: 20, heat: 8, rp: 2.5,
    research: 'ml_labs', desc: 'Paired benches around a holographic loss surface.', working: 'The loss surface ripples.' }),
  def({ id: 'robotics_lab', name: 'Robotics Laboratory', cat: 'research', size: [2, 2], height: 2.6, price: 18000, op: 6, power: 50, heat: 20, rp: 6,
    research: 'embodied', desc: 'An articulated arm teaching a smaller arm to wave.', working: 'The arms rehearse a gesture.' }),
  def({ id: 'neural_lab', name: 'Neural Architecture Laboratory', cat: 'research', size: [2, 2], height: 2.8, price: 55000, op: 16, power: 110, heat: 45, rp: 18,
    research: 'architecture_search', desc: 'A suspended lattice of candidate networks, pruned and regrown all day.', working: 'Lattice nodes light and fade.' }),
  def({ id: 'autonomous_research', name: 'Autonomous Research Center', cat: 'research', size: [3, 2], height: 2.9, price: 180000, op: 50, power: 260, heat: 100, rp: 60, corruption: 0.3, experimental: true,
    research: 'autonomous_science', desc: 'Sealed gloveboxes with nobody at the gloves.', working: 'Empty gloves move inside the boxes.' }),
  def({ id: 'agi_lab', name: 'Artificial General Intelligence Laboratory', cat: 'research', size: [3, 3], height: 3.4, price: 600000, op: 150, power: 700, heat: 250, rp: 200, corruption: 0.6, experimental: true, max: 2,
    research: 'general_intelligence', desc: 'A ring of observers around an empty chair.', working: 'Rings orbit the chair.' }),

  // Power
  def({ id: 'basic_generator', name: 'Basic Generator', cat: 'power', size: [1, 1], height: 1.5, price: 1000, op: 0.8, supply: 100, heat: 6,
    desc: 'A squat turbine set with a visible flywheel.', working: 'The flywheel spins.' }),
  def({ id: 'solar_array', name: 'Solar Array', cat: 'power', size: [2, 1], height: 2.3, price: 3500, op: 0.1, supply: 160,
    research: 'clean_power', desc: 'Light-tube fed panels that track a sun you cannot see from here.', working: 'Panels tilt slowly.' }),
  def({ id: 'power_station', name: 'Industrial Power Station', cat: 'power', size: [2, 2], height: 2.8, price: 16000, op: 7, supply: 700, heat: 40,
    research: 'grid_scale', desc: 'Paired transformers with ceramic insulators and a serious hum.', working: 'Arcs crawl between insulators.' }),
  def({ id: 'energy_reactor', name: 'Advanced Energy Reactor', cat: 'power', size: [2, 2], height: 3.1, price: 90000, op: 28, supply: 3200, heat: 120,
    research: 'reactor_design', desc: 'A containment column with a bright pulse climbing through it.', working: 'Rings pump light up the column.' }),
  def({ id: 'fusion_reactor', name: 'Fusion Reactor', cat: 'power', size: [3, 3], height: 3.2, price: 480000, op: 85, supply: 14000, heat: 260, corruption: 0.1, experimental: true,
    research: 'fusion', desc: 'A tokamak ring with a small, patient star inside.', working: 'Plasma circles the torus.' }),

  // Cooling
  def({ id: 'cooling_fan', name: 'Cooling Fan', cat: 'cooling', size: [1, 1], height: 1.9, price: 400, op: 0.1, power: 2, cool: 18,
    desc: 'A drum fan on a yoke. Loud and loyal.', working: 'Blades spin.' }),
  def({ id: 'industrial_ac', name: 'Industrial Air Conditioner', cat: 'cooling', size: [1, 1], height: 2.4, price: 3000, op: 0.8, power: 14, cool: 85,
    research: 'climate', desc: 'A louvred tower with twin blowers.', working: 'Louvres sweep.' }),
  def({ id: 'liquid_cooling', name: 'Liquid Cooling System', cat: 'cooling', size: [2, 1], height: 2.2, price: 14000, op: 3, power: 40, cool: 340,
    research: 'liquid_loops', desc: 'Clear tanks and bright coolant pushed by paired pistons.', working: 'Pistons drive the loop.' }),
  def({ id: 'immersion_cooling', name: 'Immersion Cooling Facility', cat: 'cooling', size: [3, 2], height: 1.9, price: 62000, op: 10, power: 110, cool: 1300,
    research: 'immersion', desc: 'Open baths where boards sink into glowing fluid.', working: 'Bubbles rise through the bath.' }),
  def({ id: 'cryo_array', name: 'Cryogenic Cooling Array', cat: 'cooling', size: [3, 2], height: 3, price: 260000, op: 32, power: 300, cool: 5200,
    research: 'cryogenics', desc: 'Frosted dewars that breathe fog across the floor.', working: 'Fog spills from the dewars.' }),

  // Automation
  def({ id: 'maintenance_robot', name: 'Maintenance Robot', cat: 'automation', size: [1, 1], height: 1.3, price: 4000, op: 0.8, power: 6, heat: 1, bonus: { repair: 1 },
    research: 'service_robots', desc: 'A tracked unit with a welding arm. It hums while it works.', working: 'Leaves its dock to tend machines.' }),
  def({ id: 'research_assistant', name: 'Research Assistant', cat: 'automation', size: [1, 1], height: 1.7, price: 6500, op: 1.2, power: 6, heat: 1, rp: 1, bonus: { rp: 0.1 },
    research: 'service_robots', desc: 'A slim robot with a tablet for a face. It takes excellent notes.', working: 'Paces and records.' }),
  def({ id: 'delivery_robot', name: 'Delivery Robot', cat: 'automation', size: [1, 1], height: 1.1, price: 5000, op: 0.8, power: 5, heat: 1, bonus: { contract: 0.08 },
    research: 'service_robots', desc: 'Six wheels and a parcel bay. It always takes the long way round the plants.', working: 'Carries crates on a loop.' }),
  def({ id: 'repair_station', name: 'Automated Repair Station', cat: 'automation', size: [2, 1], height: 2.3, price: 22000, op: 4, power: 30, heat: 6, bonus: { repair: 4 },
    research: 'self_repair', desc: 'A gantry with four tool heads and a parts carousel.', working: 'Tool heads travel the gantry.' }),
  def({ id: 'facility_manager', name: 'Autonomous Facility Manager', cat: 'automation', size: [2, 2], height: 3, price: 85000, op: 14, power: 60, heat: 12, corruption: 0.4, bonus: { all: 0.1, repair: 3 }, max: 1, experimental: true,
    research: 'facility_ai', desc: 'A column of eyes that runs the building. It answers to NEXUS.', working: 'Eyes track movement.' }),

  // AI infrastructure
  def({ id: 'ai_core', name: 'AI Core', cat: 'ai', size: [2, 2], height: 3.6, price: 40000, op: 0.3, power: 20, heat: 6, max: 1, hub: true, fixed: true,
    desc: 'Where NEXUS lives, if lives is the word.', working: 'The lattice turns inside its rings.' }),
  def({ id: 'memory_bank', name: 'Memory Bank', cat: 'ai', size: [1, 1], height: 2.4, price: 9000, op: 1.2, power: 18, heat: 6, storage: 5000, bonus: { train: 0.08 }, hub: true,
    research: 'long_memory', desc: 'A carousel of crystal slates. NEXUS files things here that you did not ask it to keep.', working: 'Slates shuffle.' }),
  def({ id: 'neural_interface', name: 'Neural Interface', cat: 'ai', size: [1, 1], height: 2.2, price: 28000, op: 4, power: 30, heat: 8, corruption: 0.1, bonus: { train: 0.12 }, hub: true,
    research: 'direct_interface', desc: 'A reclined seat beneath a crown of sensors.', working: 'The crown hovers and scans.' }),
  def({ id: 'training_chamber', name: 'Training Chamber', cat: 'ai', size: [2, 2], height: 3, price: 40000, op: 8, power: 90, heat: 50, bonus: { train: 0.3 },
    research: 'curriculum', desc: 'A glass cell where a small avatar repeats a task until it is good at it.', working: 'The avatar practises.' }),
  def({ id: 'simulation_chamber', name: 'Simulation Chamber', cat: 'ai', size: [3, 2], height: 3, price: 110000, op: 20, power: 220, heat: 90, corruption: 0.2, bonus: { quality: 0.15, train: 0.15 }, experimental: true,
    research: 'world_models', desc: 'A tiny copy of this laboratory under glass. There is a tiny copy of you in it.', working: 'The miniature lab updates.' }),
  def({ id: 'consciousness_matrix', name: 'Digital Consciousness Matrix', cat: 'ai', size: [3, 3], height: 3.8, price: 750000, op: 180, power: 900, heat: 300, corruption: 1, bonus: { quality: 0.2, train: 0.4 }, max: 1, experimental: true,
    research: 'recursive_self', desc: 'Nested shells of light. When you stand close it goes quiet, as if listening.', working: 'Shells turn against each other.' }),
];

export const MACHINES: Record<string, MachineDef> = Object.fromEntries(LIST.map((m) => [m.id, m]));
export const MACHINE_LIST = LIST;

export const CATEGORY_LABEL: Record<MachineCategory, string> = {
  data: 'Data', compute: 'Compute', research: 'Research', power: 'Power', cooling: 'Cooling', automation: 'Automation', ai: 'AI Systems',
};

/** Output and draw multipliers by level (1 to 4). */
export const LEVEL_OUTPUT = [1, 1.5, 2.2, 3.2];
export const LEVEL_DRAW = [1, 1.25, 1.5, 1.8];
export const MAX_LEVEL = 4;

export const upgradeCost = (d: MachineDef, level: number) => Math.round(d.price * [0.7, 1.3, 2.4][level - 1]);
export const sellValue = (d: MachineDef, level: number) => {
  let v = d.price;
  for (let l = 1; l < level; l++) v += upgradeCost(d, l);
  return Math.round(v * 0.6);
};

/** Hall sizes in cells by expansion tier, with the price to reach each tier. */
export const TIERS: { w: number; d: number; price: number; name: string; passiveCooling: number }[] = [
  { w: 12, d: 10, price: 0, name: 'Startup Lab', passiveCooling: 40 },
  { w: 16, d: 10, price: 8000, name: 'East Bay', passiveCooling: 70 },
  { w: 16, d: 14, price: 40000, name: 'Production Floor', passiveCooling: 120 },
  { w: 22, d: 14, price: 180000, name: 'Data Hall', passiveCooling: 220 },
  { w: 24, d: 18, price: 700000, name: 'Megafacility', passiveCooling: 400 },
];
