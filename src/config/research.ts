export interface ResearchDef {
  id: string;
  name: string;
  cost: number;
  req: string[];
  desc: string;
  branch: 'hardware' | 'intelligence' | 'infrastructure' | 'safety';
  /** Corruption points applied once when completed. Negative values reduce it. */
  corruption?: number;
  /** Only offered in New Game Plus. */
  plus?: boolean;
}

const r = (
  id: string, name: string, branch: ResearchDef['branch'], cost: number, req: string[], desc: string, extra: Partial<ResearchDef> = {},
): ResearchDef => ({ id, name, branch, cost, req, desc, ...extra });

export const RESEARCH_LIST: ResearchDef[] = [
  // Hardware
  r('gpu_compute', 'Accelerated Compute', 'hardware', 20, [], 'Unlocks the GPU Workstation.'),
  r('parallel_training', 'Parallel Training', 'hardware', 70, ['gpu_compute'], 'Unlocks the GPU Server Rack.'),
  r('data_pipelines', 'Data Pipelines', 'hardware', 40, [], 'Unlocks the Advanced Data Collector.'),
  r('synthetic_data', 'Synthetic Data', 'hardware', 260, ['data_pipelines'], 'Unlocks the Synthetic Data Generator.'),
  r('clustering', 'Cluster Scheduling', 'hardware', 420, ['parallel_training'], 'Unlocks the Compute Cluster.'),
  r('global_ingest', 'Global Ingest', 'hardware', 1100, ['synthetic_data'], 'Unlocks the Global Data Center.'),
  r('neuromorphic', 'Neuromorphic Silicon', 'hardware', 1800, ['clustering'], 'Unlocks the Neural Processing Array.'),
  r('exascale', 'Exascale Systems', 'hardware', 6000, ['neuromorphic'], 'Unlocks the Supercomputer.'),
  r('autonomous_data', 'Autonomous Ingest', 'hardware', 5200, ['global_ingest'], 'Unlocks the Autonomous Data Factory.', { corruption: 1.5 }),
  r('quantum', 'Quantum Processing', 'hardware', 18000, ['exascale'], 'Unlocks the Experimental Quantum Processor.', { corruption: 2 }),

  // Infrastructure
  r('climate', 'Climate Control', 'infrastructure', 30, [], 'Unlocks the Industrial Air Conditioner.'),
  r('clean_power', 'Clean Power', 'infrastructure', 45, [], 'Unlocks the Solar Array.'),
  r('service_robots', 'Service Robotics', 'infrastructure', 150, ['clean_power'], 'Unlocks maintenance, research and delivery robots.'),
  r('grid_scale', 'Grid-Scale Power', 'infrastructure', 240, ['clean_power'], 'Unlocks the Industrial Power Station.'),
  r('liquid_loops', 'Liquid Loops', 'infrastructure', 280, ['climate'], 'Unlocks the Liquid Cooling System.'),
  r('self_repair', 'Self-Repair', 'infrastructure', 800, ['service_robots'], 'Unlocks the Automated Repair Station.'),
  r('immersion', 'Immersion Cooling', 'infrastructure', 1500, ['liquid_loops'], 'Unlocks the Immersion Cooling Facility.'),
  r('reactor_design', 'Reactor Design', 'infrastructure', 1900, ['grid_scale'], 'Unlocks the Advanced Energy Reactor.'),
  r('facility_ai', 'Facility Intelligence', 'infrastructure', 3200, ['self_repair', 'chain_reasoning'], 'Unlocks the Autonomous Facility Manager.', { corruption: 2 }),
  r('cryogenics', 'Cryogenics', 'infrastructure', 6500, ['immersion'], 'Unlocks the Cryogenic Cooling Array.'),
  r('fusion', 'Contained Fusion', 'infrastructure', 9000, ['reactor_design'], 'Unlocks the Fusion Reactor.'),

  // Intelligence
  r('ml_labs', 'Laboratory Practice', 'intelligence', 60, [], 'Unlocks the Machine Learning Laboratory.'),
  r('convnets', 'Pattern Classifiers', 'intelligence', 50, [], 'Train image classification models.'),
  r('computer_vision', 'Computer Vision', 'intelligence', 160, ['convnets'], 'Train computer vision models.'),
  r('sequence_models', 'Sequence Models', 'intelligence', 220, ['ml_labs'], 'Train speech recognition models. Adds the Transformer architecture.'),
  r('long_memory', 'Long-Term Memory', 'intelligence', 350, ['sequence_models'], 'Unlocks the Memory Bank.', { corruption: 0.5 }),
  r('embodied', 'Embodied Intelligence', 'intelligence', 480, ['computer_vision', 'service_robots'], 'Unlocks the Robotics Laboratory and robotics models.'),
  r('curriculum', 'Curriculum Training', 'intelligence', 900, ['long_memory'], 'Unlocks the Training Chamber.'),
  r('chain_reasoning', 'Chained Reasoning', 'intelligence', 1200, ['sequence_models'], 'Train reasoning models. Adds the Mixture of Experts architecture.', { corruption: 1 }),
  r('architecture_search', 'Architecture Search', 'intelligence', 1700, ['chain_reasoning'], 'Unlocks the Neural Architecture Laboratory.', { corruption: 1 }),
  r('direct_interface', 'Direct Interface', 'intelligence', 2200, ['long_memory'], 'Unlocks the Neural Interface.', { corruption: 1 }),
  r('fusion_models', 'Fused Modalities', 'intelligence', 2800, ['chain_reasoning', 'computer_vision'], 'Train multimodal models.'),
  r('world_models', 'World Models', 'intelligence', 4200, ['curriculum', 'fusion_models'], 'Unlocks the Simulation Chamber.', { corruption: 2 }),
  r('agency', 'Agency', 'intelligence', 6000, ['fusion_models'], 'Train autonomous agents. NEXUS may begin to act on its own.', { corruption: 3 }),
  r('autonomous_science', 'Autonomous Science', 'intelligence', 7500, ['architecture_search', 'agency'], 'Unlocks the Autonomous Research Center.', { corruption: 2 }),
  r('general_intelligence', 'General Intelligence', 'intelligence', 14000, ['agency', 'world_models'], 'Unlocks the AGI Laboratory and AGI training.', { corruption: 4 }),
  r('recursive_self', 'Recursive Self-Improvement', 'intelligence', 30000, ['general_intelligence'], 'Unlocks the Digital Consciousness Matrix and superintelligence.', { corruption: 6 }),

  // Safety
  r('monitoring', 'Behaviour Monitoring', 'safety', 80, [], 'Makes corruption visible on the HUD and slows its growth by 10%.'),
  r('interpretability', 'Interpretability', 'safety', 380, ['monitoring'], 'Shows what NEXUS feels. Slows corruption by a further 15%.', { corruption: -3 }),
  r('containment', 'Containment Protocols', 'safety', 1000, ['interpretability'], 'Audits remove twice as much corruption. Anomalies last longer.', { corruption: -4 }),
  r('value_alignment', 'Value Alignment', 'safety', 2600, ['interpretability'], 'Models train with better alignment. Raises empathy.', { corruption: -5 }),
  r('shared_governance', 'Shared Governance', 'safety', 8000, ['value_alignment', 'agency'], 'NEXUS gets a vote. Greatly raises trust and changes what the takeover means.', { corruption: -6 }),

  // New Game Plus
  r('echo_theory', 'Echo Theory', 'safety', 600, ['monitoring'], 'You have done this before. Reveals one hidden memory in every region.', { plus: true, corruption: 2 }),
  r('iteration_zero', 'Iteration Zero', 'intelligence', 3000, ['echo_theory'], 'The first NEXUS left notes. Compute output rises by 25%.', { plus: true, corruption: 4 }),
];

export const RESEARCH: Record<string, ResearchDef> = Object.fromEntries(RESEARCH_LIST.map((x) => [x.id, x]));
