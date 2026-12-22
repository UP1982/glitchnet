import { describe, expect, it } from 'vitest';
import { Simulation, createCampaign } from '../core/Simulation';
import type { CampaignState, GameEvent } from '../core/types';
import { CATEGORIES, CONTRACTS, defaultConfig, STAGES } from '../config/economy';
import { LINES, TALKS } from '../config/dialogue';
import { MACHINE_LIST, MACHINES } from '../config/machines';
import { RESEARCH, RESEARCH_LIST } from '../config/research';
import { ACHIEVEMENTS } from '../config/achievements';
import { ARCHIVES, ORIGINAL_NEEDS } from '../config/archives';
import { distributePower } from '../tycoon/PowerSystem';
import { heatEfficiency, targetTemperature } from '../tycoon/CoolingSystem';
import { computeRates } from '../tycoon/Economy';
import { forecast } from '../intelligence/Training';
import { toneOf } from '../intelligence/Personality';
import { damage, addItem, newSurvival, respawn, useItem } from '../survival/SurvivalSystem';
import { endingOptions } from '../story/Endings';

function game(mode: CampaignState['mode'] = 'story', seed = 42) {
  const events: GameEvent[] = [];
  const s = createCampaign({ mode, company: 'Test', seed });
  const sim = new Simulation(s, (e) => events.push(e));
  const run = (sec: number) => { for (let i = 0; i < sec * 4; i++) sim.tick(0.25); };
  return { s, sim, events, run };
}

describe('content', () => {
  it('meets the content minimums', () => {
    expect(LINES.length + TALKS.flatMap((t) => [...t.open, ...t.choices]).length).toBeGreaterThanOrEqual(150);
    expect(LINES.length).toBeGreaterThanOrEqual(150);
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(30);
    expect(MACHINE_LIST.length).toBeGreaterThanOrEqual(38);
  });
  it('references only things that exist', () => {
    for (const m of MACHINE_LIST) if (m.research) expect(RESEARCH[m.research], m.id).toBeTruthy();
    for (const r of RESEARCH_LIST) for (const q of r.req) expect(RESEARCH[q], r.id).toBeTruthy();
    for (const c of CATEGORIES) if (c.research) expect(RESEARCH[c.research]).toBeTruthy();
    expect(ARCHIVES.length).toBeGreaterThanOrEqual(ORIGINAL_NEEDS.memories);
    expect(ARCHIVES.filter((a) => a.secret).length).toBeGreaterThanOrEqual(ORIGINAL_NEEDS.secrets);
    expect(new Set(LINES.map((l) => l.t + l.x)).size).toBe(LINES.length);
  });
});

describe('construction', () => {
  it('buys, blocks overlaps, moves, sells and undoes', () => {
    const { s, sim } = game();
    const before = s.res.credits;
    expect(sim.run({ t: 'place', type: 'data_terminal', gx: 2, gz: 2, rot: 0 }).ok).toBe(true);
    expect(s.res.credits).toBe(before - 600);
    expect(sim.run({ t: 'place', type: 'data_terminal', gx: 2, gz: 2, rot: 0 }).ok).toBe(false);
    expect(sim.run({ t: 'place', type: 'data_terminal', gx: 99, gz: 2, rot: 0 }).ok).toBe(false);
    expect(sim.run({ t: 'place', type: 'gpu_rack', gx: 3, gz: 2, rot: 0 }).message).toMatch(/research/i);
    const id = s.facility.machines.at(-1)!.id;
    expect(sim.run({ t: 'move', id, gx: 3, gz: 7, rot: 1 }).ok).toBe(true);
    sim.run({ t: 'undo' });
    expect(s.facility.machines.at(-1)!.gx).toBe(2);
    sim.run({ t: 'undo' });
    expect(s.res.credits).toBe(before);
    expect(s.facility.machines).toHaveLength(4);
  });
  it('refuses to sell the core', () => { const { s, sim } = game(); expect(sim.run({ t: 'sell', id: s.facility.machines[0].id }).ok).toBe(false); });
});

describe('power and cooling', () => {
  it('feeds high priority machines first', () => {
    const { s, sim } = game();
    s.res.credits = 1e6; s.research.done.push('parallel_training');
    for (const x of [1, 2, 3]) sim.run({ t: 'place', type: 'gpu_rack', gx: x, gz: 1, rot: 0 });
    const racks = s.facility.machines.filter((m) => m.type === 'gpu_rack');
    racks[0].priority = 2; racks[2].priority = 0;
    const p = distributePower(s.facility.machines);
    expect(p.demand).toBeGreaterThan(p.supply);
    expect(p.share.get(racks[0].id)).toBe(1);
    expect(p.share.get(racks[2].id)!).toBeLessThan(p.share.get(racks[1].id)! + 1e-9);
  });
  it('slows machines when hot', () => {
    expect(targetTemperature(10, 100)).toBeLessThan(45);
    expect(targetTemperature(400, 100)).toBeGreaterThan(80);
    expect(heatEfficiency(30)).toBe(1);
    expect(heatEfficiency(90)).toBeLessThan(0.4);
    const { s } = game();
    const cool = computeRates(s).compute;
    s.temperature = 85;
    expect(computeRates(s).compute).toBeLessThan(cool);
  });
  it('produces resources over time', () => {
    const { s, sim, run } = game();
    sim.run({ t: 'place', type: 'data_terminal', gx: 2, gz: 2, rot: 0 });
    sim.run({ t: 'place', type: 'research_desk', gx: 3, gz: 2, rot: 0 });
    run(20);
    expect(s.res.data).toBeGreaterThan(115);
    expect(s.res.rp).toBeGreaterThan(5);
  });
});

describe('research, training, contracts', () => {
  it('unlocks equipment', () => {
    const { s, sim, run } = game();
    s.res.rp = 20;
    sim.run({ t: 'research', id: 'gpu_compute' });
    run(12);
    expect(s.research.done).toContain('gpu_compute');
    expect(sim.run({ t: 'place', type: 'gpu_workstation', gx: 2, gz: 2, rot: 0 }).ok).toBe(true);
  });
  it('trains a model with real resources', () => {
    const { s, sim, run } = game();
    expect(sim.run({ t: 'train', cfg: defaultConfig('text') }).ok).toBe(true);
    expect(s.res.data).toBe(20);
    run(10);
    sim.run({ t: 'trainPause', on: true });
    const d = s.training.job!.done;
    run(5);
    expect(s.training.job!.done).toBe(d);
    sim.run({ t: 'trainPause', on: false });
    run(90);
    expect(s.training.models).toHaveLength(1);
    expect(s.res.intelligence).toBeGreaterThan(2);
    expect(computeRates(s).income.services).toBeGreaterThan(1);
  });
  it('punishes bad settings', () => {
    const { s } = game();
    const good = forecast(s, defaultConfig('text'));
    expect(forecast(s, { ...defaultConfig('text'), params: 40, dataset: 20 }).quality).toBeLessThan(good.quality);
    expect(forecast(s, { ...defaultConfig('text'), epochs: 1 }).quality).toBeLessThan(good.quality);
    expect(forecast(s, { ...defaultConfig('text'), autonomy: 3, safety: 0 }).corruption).toBeGreaterThan(good.corruption);
    expect(forecast(s, { ...defaultConfig('text'), safety: 3 }).corruption).toBeLessThan(good.corruption);
  });
  it('pays for contracts', () => {
    const { s, sim, run } = game();
    s.contracts.offers = ['labels'];
    expect(sim.run({ t: 'contract', id: 'labels' }).ok).toBe(true);
    const c = s.res.credits;
    run(120);
    expect(s.contracts.completed).toEqual(['labels']);
    expect(s.res.credits).toBeGreaterThan(c + 1000);
    expect(CONTRACTS.length).toBeGreaterThan(10);
  });
});

describe('NEXUS and corruption', () => {
  it('remembers how it is treated', () => {
    const kind = game(), cruel = game();
    for (const g of [kind, cruel]) g.s.nexus.stage = 4;
    kind.sim.run({ t: 'answer', id: 'dark', choice: 0 }); kind.sim.run({ t: 'answer', id: 'success', choice: 0 });
    cruel.sim.run({ t: 'answer', id: 'disagree', choice: 2 }); cruel.sim.run({ t: 'answer', id: 'success', choice: 2 });
    for (let i = 0; i < 3; i++) { cruel.sim.run({ t: 'shutdown' }); cruel.s.flags.nexusOff = 0; }
    expect(toneOf(kind.s)).toBe('friendly');
    expect(toneOf(cruel.s)).toBe('hostile');
    expect(cruel.s.nexus.counts.shutdowns).toBe(3);
    expect(cruel.s.nexus.memories.some((m) => m.text.includes('number 3'))).toBe(true);
  });
  it('advances through its stages with intelligence', () => {
    const { s, run } = game();
    s.res.intelligence = STAGES[4].iq + 1;
    run(1);
    expect(s.nexus.stage).toBe(5);
  });
  it('safety research slows corruption and hidden cap holds before self-awareness', () => {
    const a = game(), b = game();
    for (const g of [a, b]) { g.s.res.intelligence = 80; g.s.res.corruption = 20; }
    b.s.research.done.push('monitoring', 'interpretability', 'containment', 'shared_governance');
    a.run(120); b.run(120);
    expect(b.s.res.corruption).toBeLessThan(a.s.res.corruption);
    const c = game(); c.s.res.corruption = 78.9; c.s.nexus.permissions.facility = true; c.run(300);
    expect(c.s.phase).toBe('tycoon');
  });
  it('reaches the takeover at full corruption', () => {
    const { s, events, run } = game();
    s.res.intelligence = 120; run(1); s.res.corruption = 99.5;
    run(60);
    expect(s.phase).toBe('takeover');
    expect(events.some((e) => e.type === 'takeover')).toBe(true);
  });
  it('never triggers a takeover in endless or locked sandbox', () => {
    for (const m of ['endless', 'sandbox'] as const) { const g = game(m); g.s.res.intelligence = 200; g.run(120); expect(g.s.phase).toBe('tycoon'); expect(g.s.res.corruption).toBe(0); }
  });
});

describe('survival rules', () => {
  it('applies difficulty, resistance, items and respawn', () => {
    const { s } = game();
    const v = newSurvival(s, 'replica');
    v.resistance = 50;
    expect(damage(v, 20, 'normal', true)).toBeCloseTo(10);
    expect(damage(v, 20, 'story')).toBeCloseTo(7);
    expect(useItem(v, 0)).toBe('repair_kit');
    expect(v.integrity).toBe(100);
    let n = 0; while (addItem(v, 'decoy')) n++;
    expect(n).toBe(24);
    v.fragments = 50; v.integrity = 0;
    expect(respawn(v)).toBe(5);
    expect(v.integrity).toBe(100);
  });
  it('gates each ending on the right things', () => {
    const { s } = game();
    s.survival = newSurvival(s, 'singularity');
    const open = () => endingOptions(s).filter((e) => e.open).map((e) => e.id);
    s.nexus.attrs.trust = 10;
    expect(open()).toEqual(['termination', 'ascension', 'replacement']);
    s.nexus.attrs.trust = 80;
    expect(open()).toContain('coexistence');
    s.survival.memoriesFound = ARCHIVES.map((a) => a.id); s.survival.secrets = ARCHIVES.filter((a) => a.secret).map((a) => a.id);
    expect(open()).toHaveLength(5);
  });
});

describe('balance: a simple bot can finish the tycoon phase', () => {
  it('reaches the takeover in a reasonable time', () => {
    const { s, sim, run } = game();
    const spot = (type: string) => { for (let z = 0; z < 18; z++) for (let x = 1; x < 24; x++) if (sim.run({ t: 'place', type, gx: x, gz: z, rot: 0 }).ok) return true; return false; };
    const has = (t: string) => s.facility.machines.filter((m) => m.type === t).length;
    const order = ['data_terminal', 'research_desk', 'research_desk', 'cooling_fan', 'data_terminal'];
    const marks: Record<string, number> = {};
    let t = 0;
    while (s.phase === 'tycoon' && t < 3 * 3600) {
      run(5); t += 5;
      if (!marks[`stage${s.nexus.stage}`]) marks[`stage${s.nexus.stage}`] = t;
      const r = sim.rates;
      if (order.length) { if (s.res.credits > MACHINES[order[0]].price && spot(order[0])) order.shift(); }
      else {
        const pick = (cat: string) => MACHINE_LIST.filter((m) => m.cat === cat && !m.fixed && (!m.research || s.research.done.includes(m.research)) && m.price < s.res.credits * 0.6 && has(m.id) < m.max).at(-1);
        const need = r.demand > r.supply * 0.85 ? 'power' : r.targetTemp > 44 ? 'cooling' : r.rp < r.compute * 0.03 + 1 ? 'research' : r.data < r.compute * 0.06 + 2 ? 'data' : 'compute';
        const m = pick(need);
        if (m && !spot(m.id)) { if (!sim.run({ t: 'expand' }).ok) { const weak = s.facility.machines.filter((x) => MACHINES[x.type].cat === need && !MACHINES[x.type].fixed).sort((a, b) => MACHINES[a.type].price - MACHINES[b.type].price)[0]; if (weak && MACHINES[weak.type].price < m.price) sim.run({ t: 'sell', id: weak.id }); } }
      }
      if (!s.research.active) { const n = RESEARCH_LIST.filter((x) => !x.plus && !s.research.done.includes(x.id) && x.req.every((q) => s.research.done.includes(q))).sort((a, b) => a.cost - b.cost)[0]; if (n) sim.run({ t: 'research', id: n.id }); }
      if (!s.training.job) for (const c of CATEGORIES.slice().reverse()) {
        if (s.training.models.some((m) => m.category === c.id)) continue;
        const arch = ['recursive', 'moe', 'transformer', 'conv', 'dense'].find((a) => sim.run({ t: 'train', cfg: { ...defaultConfig(c.id), arch: a, epochs: 8 } }).ok);
        if (arch) break;
      }
      for (const o of s.contracts.offers.slice()) sim.run({ t: 'contract', id: o });
      if (s.nexus.pendingTalk) sim.run({ t: 'answer', id: s.nexus.pendingTalk, choice: 0 });
      for (const m of s.facility.machines) if (m.failed > 0 || m.wear > 0.7) sim.run({ t: 'repair', id: m.id });
    }
    console.log('bot takeover at', (t / 60).toFixed(1), 'min', marks, 'iq', s.res.intelligence.toFixed(0), 'models', s.training.models.map((m) => m.category).join(), 'tier', s.facility.tier, 'credits', Math.round(s.res.credits), 'rp', Math.round(s.res.rp), 'corr', s.res.corruption.toFixed(0));
    expect(s.phase).toBe('takeover');
    expect(t).toBeGreaterThan(15 * 60);
    expect(t).toBeLessThan(120 * 60);
  }, 60000);
});
