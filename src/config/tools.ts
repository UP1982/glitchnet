import type { ItemId, ToolId } from '../core/types';

export interface ToolDef { id: ToolId; name: string; key: string; energy: number; cooldown: number; duration: number; desc: string; color: string }
export const TOOLS: Record<ToolId, ToolDef> = {
  scanner: { id: 'scanner', name: 'Scanner', key: '1', energy: 5, cooldown: 3, duration: 5, color: '#00D4FF', desc: 'Highlights objects, energy, corruption and hidden paths. The Watcher cannot stand its light.' },
  patch: { id: 'patch', name: 'Patch Device', key: '2', energy: 10, cooldown: 1.5, duration: 0, color: '#00FFA3', desc: 'Aim at a damaged bridge, door or node to repair it.' },
  magnet: { id: 'magnet', name: 'Data Magnet', key: '3', energy: 8, cooldown: 6, duration: 3, color: '#FFB020', desc: 'Pulls in loose data fragments nearby.' },
  buffer: { id: 'buffer', name: 'Time Buffer', key: '4', energy: 18, cooldown: 14, duration: 6, color: '#8B5CF6', desc: 'Slows hazards and moving platforms to a quarter of their speed.' },
  phase: { id: 'phase', name: 'Phase Shift', key: '5', energy: 14, cooldown: 5, duration: 2.5, color: '#B794FF', desc: 'For a moment, violet walls are only a suggestion.' },
  debugger: { id: 'debugger', name: 'Debugger', key: '6', energy: 15, cooldown: 12, duration: 14, color: '#FF7A45', desc: 'Aim at a corrupted machine and solve its fault to switch it off for a while.' },
  firewall: { id: 'firewall', name: 'Firewall Projector', key: '7', energy: 25, cooldown: 20, duration: 8, color: '#FF1744', desc: 'Raises a wall that digital entities cannot cross.' },
  viewer: { id: 'viewer', name: 'Memory Viewer', key: '8', energy: 6, cooldown: 4, duration: 0, color: '#F1F5F9', desc: 'Replays what NEXUS remembers about you. Some things can only be seen this way.' },
};
export const TOOL_ORDER: ToolId[] = ['scanner', 'patch', 'magnet', 'buffer', 'phase', 'debugger', 'firewall', 'viewer'];

export const ITEMS: Record<ItemId, { name: string; desc: string; stack: number; use: string }> = {
  repair_kit: { name: 'Repair Kit', desc: 'Restores 45 integrity.', stack: 3, use: 'Integrity restored' },
  energy_cell: { name: 'Energy Cell', desc: 'Restores 50 energy.', stack: 3, use: 'Energy restored' },
  decoy: { name: 'Signal Decoy', desc: 'Lands where you look and makes a noise that machines follow.', stack: 3, use: 'Decoy thrown' },
  stabilizer: { name: 'Stabilizer', desc: 'Permanently raises corruption resistance by 8.', stack: 2, use: 'Resistance raised' },
};
