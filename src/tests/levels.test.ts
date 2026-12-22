import { describe, expect, it } from 'vitest';
import { createCampaign } from '../core/Simulation';
import { MACHINE_LIST, TIERS } from '../config/machines';
import { newMachine, checkSpot } from '../tycoon/BuildingSystem';
import { makeImprint } from '../survival/SurvivalSystem';
import { find, layoutFor, reachable, type Layout } from '../survival/layouts';
import { makeRng, type Imprint, type RegionId } from '../core/types';

function imprint(seed: number, tier: number, n: number): Imprint {
  const s = createCampaign({ mode: 'story', company: 'T', seed }); s.facility.tier = tier;
  const r = makeRng(seed), T = TIERS[tier];
  for (let i = 0; i < n * 6 && s.facility.machines.length < n; i++) { const d = MACHINE_LIST[Math.floor(r() * MACHINE_LIST.length)]; if (d.fixed) continue; const x = Math.floor(r() * T.w), z = Math.floor(r() * T.d), rot = Math.floor(r() * 4); if (!checkSpot(s, d.id, x, z, rot)) s.facility.machines.push(newMachine(s, d.id, x, z, rot)); }
  return makeImprint(s);
}
const check = (l: Layout, need: string[]) => {
  const S = find(l, 'S'); expect(S.length).toBe(1);
  const all = reachable(l, S[0]), strict = reachable(l, S[0], true);
  for (const c of need) { const f = find(l, c); expect(f.length, `missing ${c}`).toBeGreaterThan(0); for (const q of f) expect(strict.has(q.join()), `${c} at ${q}`).toBe(true); }
  for (const [k, q] of Object.entries(l.at)) if (k.startsWith('mem') || k === 'secret') expect(all.has(q.join()), `${k} at ${q}`).toBe(true);
};

describe('levels', () => {
  it('keeps every goal reachable for many facilities', () => {
    for (let i = 0; i < 40; i++) {
      const im = imprint(100 + i, i % 5, [4, 12, 30, 60][i % 4]);
      const a = layoutFor('replica', im, i); check(a, ['1', '2', '3', '4', '5', 'X', 'C', 'R', 'l']); expect(find(a, 'l').length).toBe(3);
      check(layoutFor('depths', im, i), ['1', '2', '3', '4', '5', '7', 'X', 'C', 'R', 'H']);
    }
  });
  it('keeps handmade regions and procedural depths reachable', () => {
    const im = imprint(1, 0, 4);
    check(layoutFor('ocean', im, 1), ['3', '4', '5', '6', '7', '8', 'O', 'X', 'C', 'R', 'V']);
    check(layoutFor('singularity', im, 1), ['1', '2', '3', 'O', 'C', '7', 'V']);
    const r = layoutFor('recursion', im, 1), lab = reachable(r, r.at.lab, true), all = reachable(r, r.at.lab);
    for (const c of ['1', '2', '5', '7', 'X', 'C', 'V']) for (const q of find(r, c)) expect(lab.has(q.join()), c).toBe(true);
    for (const k of ['secret', 'mem1', 'mem2', 'mem3']) expect(all.has(r.at[k].join()), k).toBe(true);
    for (let i = 0; i < 60; i++) check(layoutFor('endless' as RegionId, im, i * 31, 1 + (i % 9)), ['1', '2', '3', 'X', 'C', 'R', 'T']);
  });
});
