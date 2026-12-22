import { randomBytes, randomInt } from 'node:crypto';
import { Simulation, createCampaign } from '../src/core/Simulation';
import { SIM_STEP } from '../src/config/economy';
import type { Appearance } from '../src/core/types';
import { MAX_PLAYERS, ROLES, allowed, cleanCommand, type PeerInfo, type Pose, type Role, type ToClient } from '../src/multiplayer/protocol';

export interface Conn { send(m: ToClient): void }
interface Member { id: string; token: string; name: string; role: Role; look: Appearance; conn: Conn | null; pose: Pose; leftAt: number }
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const HOLD_SEAT = 120_000;
export const cleanText = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n) : '');
const COLOR = /^#[0-9a-fA-F]{6}$/;
export function cleanLook(x: unknown): Appearance {
  const a = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, one = <T extends string>(v: unknown, list: readonly T[]): T => (list.includes(v as T) ? (v as T) : list[0]);
  return { suit: COLOR.test(String(a.suit)) ? String(a.suit) : '#DFE5EC', accent: COLOR.test(String(a.accent)) ? String(a.accent) : '#00D4FF', headgear: one(a.headgear, ['visor', 'helmet', 'cap', 'hood', 'none'] as const), pack: one(a.pack, ['toolpack', 'none', 'tank', 'antenna'] as const), outfit: one(a.outfit, ['engineer', 'researcher', 'operator'] as const), equipment: one(a.equipment, ['wristpad', 'none', 'shoulderlight', 'toolbelt'] as const) };
}

/** One shared company. The server owns the simulation, and clients only ask for changes. */
export class Room {
  code: string; members: Member[] = []; sim: Simulation; emptyAt = 0; private acc = 0; private snap = 0; private dirty = true;
  constructor(company: string, taken: (c: string) => boolean) {
    do { this.code = Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); } while (taken(this.code));
    this.sim = new Simulation(createCampaign({ mode: 'endless', company }), (e) => this.all({ t: 'event', e }));
  }
  all(m: ToClient) { for (const p of this.members) p.conn?.send(m); }
  join(conn: Conn, name: string, role: Role, look: Appearance, token?: string): Member | string {
    let m = token ? this.members.find((x) => x.token === token) : undefined;
    if (m) { m.conn = conn; m.leftAt = 0; m.look = look; }
    else {
      if (this.members.length >= MAX_PLAYERS) return 'That room is full.';
      const free = this.members.length === 0 ? 'director' : role === 'director' || !Object.hasOwn(ROLES, role) ? 'engineer' : role;
      m = { id: randomBytes(4).toString('hex'), token: randomBytes(16).toString('hex'), name: name || 'Visitor', role: free, look, conn, leftAt: 0, pose: { id: '', x: 6, y: 0, z: 17, yaw: 0, v: 0, c: false } };
      m.pose.id = m.id; this.members.push(m);
    }
    conn.send({ t: 'joined', code: this.code, id: m.id, token: m.token, state: this.sim.state }); this.peers();
    return m;
  }
  peers() { const list: PeerInfo[] = this.members.map((m) => ({ id: m.id, name: m.name, role: m.role, look: m.look, online: !!m.conn })); this.all({ t: 'peers', list }); }
  leave(m: Member, now: number) { m.conn = null; m.leftAt = now; this.peers(); }
  command(m: Member, raw: unknown) {
    const c = cleanCommand(raw);
    if (!c) { m.conn?.send({ t: 'result', ok: false, message: 'Not understood', cmd: '?' }); return; }
    if (!allowed(m.role, c.t)) { m.conn?.send({ t: 'result', ok: false, message: `That is not part of the ${ROLES[m.role].name} role`, cmd: c.t }); return; }
    const r = this.sim.run(c); m.conn?.send({ t: 'result', ...r, cmd: c.t }); if (r.ok) this.dirty = true;
  }
  pose(m: Member, p: Record<string, unknown>) { const n = (v: unknown, a: number, b: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : 0); m.pose = { id: m.id, x: n(p?.x, -5, 80), y: n(p?.y, -2, 20), z: n(p?.z, -5, 80), yaw: n(p?.yaw, -1e4, 1e4), v: n(p?.v, 0, 10), c: p?.c === true }; }
  tick(dt: number, now: number) {
    const live = this.members.some((m) => m.conn);
    const n = this.members.length; this.members = this.members.filter((m) => m.conn || now - m.leftAt < HOLD_SEAT); if (this.members.length !== n) this.peers();
    if (!live) { this.emptyAt ||= now; return; } this.emptyAt = 0;
    // The room keeps a director for as long as anyone is in it.
    if (!this.members.some((m) => m.role === 'director')) { const m = this.members.find((x) => x.conn && x.role !== 'spectator') ?? this.members.find((x) => x.conn)!; m.role = 'director'; this.peers(); }
    this.acc += dt; let g = 0; while (this.acc >= SIM_STEP && g++ < 8) { this.acc -= SIM_STEP; this.sim.tick(SIM_STEP); }
    this.snap -= dt; if (this.snap <= 0 || this.dirty) { this.snap = 1; this.dirty = false; this.all({ t: 'state', state: this.sim.state }); }
    this.all({ t: 'poses', list: this.members.filter((m) => m.conn).map((m) => m.pose) });
  }
}
export type { Member };
