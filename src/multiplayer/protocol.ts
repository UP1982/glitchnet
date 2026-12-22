import { ARCH, CATEGORY, CONTRACT } from '../config/economy';
import { MACHINES } from '../config/machines';
import { RESEARCH } from '../config/research';
import { TALKS } from '../config/dialogue';
import type { Command } from '../core/Simulation';
import type { Appearance, CampaignState, GameEvent } from '../core/types';

export type Role = 'director' | 'engineer' | 'researcher' | 'operator' | 'spectator';
export const ROLES: Record<Role, { name: string; text: string }> = {
  director: { name: 'Director', text: 'Opened the room. Can do everything.' },
  engineer: { name: 'Engineer', text: 'Builds, moves, upgrades and wires machines.' },
  researcher: { name: 'Researcher', text: 'Runs research, training and audits.' },
  operator: { name: 'Operator', text: 'Handles contracts, power priorities and NEXUS.' },
  spectator: { name: 'Spectator', text: 'Walks around and watches.' },
};
export const MAX_PLAYERS = 8;
export interface Pose { id: string; x: number; y: number; z: number; yaw: number; v: number; c: boolean }
export interface PeerInfo { id: string; name: string; role: Role; look: Appearance; online: boolean }
export type ToServer =
  | { t: 'create'; name: string; company: string; look: Appearance }
  | { t: 'join'; code: string; name: string; role: Role; look: Appearance; token?: string }
  | { t: 'cmd'; c: Command } | { t: 'pose'; p: Omit<Pose, 'id'> } | { t: 'chat'; text: string };
export type ToClient =
  | { t: 'hello'; rooms: number } | { t: 'joined'; code: string; id: string; token: string; state: CampaignState } | { t: 'state'; state: CampaignState }
  | { t: 'event'; e: GameEvent } | { t: 'result'; ok: boolean; message?: string; cmd: string } | { t: 'peers'; list: PeerInfo[] } | { t: 'poses'; list: Pose[] }
  | { t: 'chat'; who: string; text: string } | { t: 'error'; message: string };

const BUILD = ['place', 'sell', 'move', 'upgrade', 'undo', 'link', 'skin', 'expand', 'enable', 'priority'], LAB = ['research', 'train', 'trainPause', 'trainCancel', 'deleteModel', 'audit'], OPS = ['contract', 'enable', 'priority', 'permission', 'shutdown', 'answer'], ANY = ['repair', 'anomaly', 'flag'];
export function allowed(role: Role, cmd: string): boolean {
  if (role === 'spectator') return false;
  if (ANY.includes(cmd)) return true;
  if (role === 'director') return [...BUILD, ...LAB, ...OPS].includes(cmd);
  return (role === 'engineer' ? BUILD : role === 'researcher' ? LAB : OPS).includes(cmd);
}

const int = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= a && v <= b;
const num = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const has = (o: object, k: unknown): k is string => typeof k === 'string' && Object.hasOwn(o, k);
/** Rebuilds a command from untrusted input, field by field. Anything unexpected returns null. */
export function cleanCommand(x: unknown): Command | null {
  if (!x || typeof x !== 'object') return null;
  const c = x as Record<string, unknown>, id = int(c.id, 1, 1e7) ? c.id : null, on = c.on === true;
  switch (c.t) {
    case 'place': return has(MACHINES, c.type) && int(c.gx, 0, 99) && int(c.gz, 0, 99) && int(c.rot, 0, 3) ? { t: 'place', type: c.type, gx: c.gx, gz: c.gz, rot: c.rot } : null;
    case 'move': return id && int(c.gx, 0, 99) && int(c.gz, 0, 99) && int(c.rot, 0, 3) ? { t: 'move', id, gx: c.gx, gz: c.gz, rot: c.rot } : null;
    case 'sell': case 'upgrade': case 'repair': case 'anomaly': case 'deleteModel': return id ? { t: c.t, id } : null;
    case 'enable': return id ? { t: 'enable', id, on } : null;
    case 'priority': return id && int(c.p, 0, 2) ? { t: 'priority', id, p: c.p as 0 | 1 | 2 } : null;
    case 'link': return id && (c.hub === null || int(c.hub, 1, 1e7)) ? { t: 'link', id, hub: c.hub as number | null } : null;
    case 'skin': return id && int(c.skin, 0, 4) ? { t: 'skin', id, skin: c.skin } : null;
    case 'undo': case 'expand': case 'trainCancel': case 'shutdown': case 'audit': return { t: c.t };
    case 'research': return has(RESEARCH, c.id) ? { t: 'research', id: c.id } : null;
    case 'contract': return has(CONTRACT, c.id) ? { t: 'contract', id: c.id } : null;
    case 'trainPause': return { t: 'trainPause', on };
    case 'answer': return TALKS.some((t) => t.id === c.id) && int(c.choice, 0, 5) ? { t: 'answer', id: c.id as string, choice: c.choice } : null;
    case 'permission': return c.k === 'cameras' || c.k === 'network' || c.k === 'facility' ? { t: 'permission', k: c.k, on } : null;
    case 'flag': return c.k === 'sawCore' || c.k === 'usedTerminal' || c.k === 'viewedMemory' ? { t: 'flag', k: c.k } : null;
    case 'train': {
      const g = c.cfg as Record<string, unknown> | undefined; if (!g || typeof g !== 'object') return null;
      const obj = ['balanced', 'capability', 'efficiency', 'alignment'].find((o) => o === g.objective) as 'balanced' | undefined;
      if (!has(CATEGORY, g.category) || !has(ARCH, g.arch) || !obj || !num(g.params, 0.1, 1e7) || !num(g.dataset, 1, 1e8) || !int(g.epochs, 1, 40) || !num(g.alloc, 0.1, 1) || !int(g.safety, 0, 3) || !int(g.memory, 0, 3) || !int(g.autonomy, 0, 3)) return null;
      return { t: 'train', cfg: { category: g.category as 'text', arch: g.arch, params: g.params, dataset: g.dataset, epochs: g.epochs, alloc: g.alloc, objective: obj, safety: g.safety, memory: g.memory, autonomy: g.autonomy } };
    }
  }
  return null;
}
