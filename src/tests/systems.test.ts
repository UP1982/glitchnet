import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { Room, cleanLook, HOLD_SEAT, type Conn, type Member } from '../../server/rooms';
import { Simulation, createCampaign } from '../core/Simulation';
import { allowed, cleanCommand, MAX_PLAYERS, type ToClient } from '../multiplayer/protocol';
import { SaveManager } from '../persistence/SaveManager';
import { answerProposal, currentProposal, tickProposals } from '../story/Governance';

const fresh = (company = 'Test') => createCampaign({ mode: 'story', company, seed: 3 });
let n = 0;
const manager = async () => { const m = new SaveManager(); await m.open(`test${n++}`); return m; };

describe('saves', () => {
  it('writes, reads, lists and removes', async () => {
    const m = await manager(), s = fresh('Kestrel'); s.res.credits = 1234;
    await m.write('slot1', s);
    expect((await m.read('slot1'))!.state.res.credits).toBe(1234);
    expect((await m.list()).map((r) => r.meta.company)).toEqual(['Kestrel']);
    await m.remove('slot1');
    expect(await m.read('slot1')).toBeNull();
  });
  it('falls back to the backup when the newest copy is damaged', async () => {
    const m = await manager(), s = fresh();
    s.res.credits = 1; await m.write('slot1', s); s.res.credits = 2; await m.write('slot1', s);
    const rec = (await m.list())[0];
    await (m as unknown as { change(o: unknown[]): Promise<void> }).change([{ store: 'saves', key: 'slot1', value: { ...rec, json: rec.json.slice(0, 50) } }]);
    const r = (await m.read('slot1'))!;
    expect(r.recovered).toBe(true); expect(r.state.res.credits).toBe(1);
  });
  it('keeps a limited number of automatic saves', async () => {
    const m = await manager(); for (let i = 0; i < 14; i++) await m.write(`auto:${i}`, fresh());
    const c = (await m.list()).length; expect(c).toBeGreaterThan(1); expect(c).toBeLessThan(14);
  });
  it('exports, imports and refuses changed files', async () => {
    const m = await manager(), t = m.exportText(fresh('Kestrel'));
    expect(m.importText(t).company.name).toBe('Kestrel');
    expect(() => m.importText(t.replace('Kestrel', 'Kestral'))).toThrow('damaged');
    for (const bad of ['', '{}', '[]', 'null', '{"game":"GLITCHNET"}']) expect(() => m.importText(bad)).toThrow();
  });
});

describe('proposals after Coexistence', () => {
  it('asks, charges and remembers the answer', () => {
    const s = fresh(); s.phase = 'epilogue'; s.flags.coop = 1; s.res.credits = 1e6;
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      for (let k = 0; k < 400 && !currentProposal(s); k++) tickProposals(s, 0.5, () => {});
      const p = currentProposal(s)!; expect(p).toBeTruthy(); seen.push(p.title);
      const before = s.res.credits; expect(answerProposal(s, i !== 1, () => {})).toBeTruthy();
      expect(s.res.credits).toBe(i === 1 ? before : before - p.cost);
    }
    expect(new Set(seen).size).toBe(5);
    expect(answerProposal(s, true, () => {})).toBeNull();
  });
});

describe('co-op rooms', () => {
  const join = (r: Room, name: string, role: Parameters<Room['join']>[2], token?: string) => { const got: ToClient[] = []; const conn: Conn = { send: (m) => got.push(structuredClone(m)) }; return { m: r.join(conn, name, role, cleanLook(null), token) as Member, got }; };
  const place = { t: 'place', type: 'data_terminal', gx: 2, gz: 2, rot: 0 };
  it('lets the server decide, by role and by rule', () => {
    const r = new Room('Lab', () => false), a = join(r, 'A', 'spectator'), b = join(r, 'B', 'researcher'), c = join(r, 'C', 'director');
    expect([a.m.role, b.m.role, c.m.role]).toEqual(['director', 'researcher', 'engineer']);
    const count = () => r.sim.state.facility.machines.length, start = count();
    r.command(b.m, place); expect(count()).toBe(start);
    r.command(c.m, place); expect(count()).toBe(start + 1);
    r.command(a.m, place); expect(count()).toBe(start + 1);
    r.sim.state.res.credits = 0; r.command(a.m, { ...place, gx: 8 }); expect(count()).toBe(start + 1);
  });
  it('holds a seat for someone who drops, and replaces a lost director', () => {
    const r = new Room('Lab', () => false), a = join(r, 'A', 'director'), b = join(r, 'B', 'operator');
    r.leave(a.m, 1000); r.tick(0.1, 2000);
    expect(join(r, 'A', 'engineer', a.m.token).m.id).toBe(a.m.id);
    r.leave(a.m, 3000); r.tick(0.1, 3000 + HOLD_SEAT + 1);
    expect(r.members).toHaveLength(1); expect(b.m.role).toBe('director');
  });
  it('is limited to eight', () => { const r = new Room('Lab', () => false); for (let i = 0; i < MAX_PLAYERS; i++) join(r, `${i}`, 'engineer'); expect(join(r, 'late', 'engineer').m).toBe('That room is full.'); });
  it('rejects anything that is not a known command', () => {
    for (const bad of [null, 1, 'x', {}, { t: 'win' }, { ...place, gx: 1.5 }, { ...place, gx: -1 }, { ...place, type: '__proto__' }, { ...place, type: 'nope' }, { t: 'sell', id: '1' }, { t: 'train', cfg: { params: Infinity } }, { t: 'research', id: 'constructor' }]) expect(cleanCommand(bad)).toBeNull();
    expect(cleanCommand({ ...place, credits: 1e9 })).toEqual(place);
    expect(allowed('spectator', 'undo')).toBe(false);
  });
  it('sends the same state everyone can load', () => { const r = new Room('Lab', () => false), a = join(r, 'A', 'director'); r.tick(1.1, 1); const m = a.got.findLast((x) => x.t === 'state')!; expect(m.t === 'state' && new Simulation(m.state, () => {}).state.company.name).toBe('Lab'); });
});
