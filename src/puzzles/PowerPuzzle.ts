import { makeRng, shuffle } from '../core/types';
import type { Level } from './types';

export type Clue = { k: 'min'; a: number; n: number } | { k: 'more'; a: number; b: number } | { k: 'sum'; a: number; b: number; n: number } | { k: 'equal'; a: number; b: number };
export interface PowerPuzzle { names: string[]; budget: number; max: number; clues: Clue[]; solution: number[] }
const NAMES = ['Doors', 'Lighting', 'Coolant', 'Defence', 'Archive', 'Core'];

export function clueText(p: PowerPuzzle, c: Clue): string {
  const n = p.names;
  if (c.k === 'min') return `${n[c.a]} needs at least ${c.n}.`;
  if (c.k === 'more') return `${n[c.a]} must get more than ${n[c.b]}.`;
  if (c.k === 'sum') return `${n[c.a]} and ${n[c.b]} together draw exactly ${c.n}.`;
  return `${n[c.a]} and ${n[c.b]} share one breaker. They must match.`;
}
export const clueOk = (c: Clue, v: number[]) => (c.k === 'min' ? v[c.a] >= c.n : c.k === 'more' ? v[c.a] > v[c.b] : c.k === 'sum' ? v[c.a] + v[c.b] === c.n : v[c.a] === v[c.b]);
export const powerSolved = (p: PowerPuzzle, v: number[]) => v.reduce((a, b) => a + b, 0) === p.budget && p.clues.every((c) => clueOk(c, v));

export function countSolutions(p: PowerPuzzle, stop = 5): number {
  let n = 0;
  const v = new Array<number>(p.names.length).fill(0);
  const rec = (i: number, left: number) => {
    if (n >= stop) return;
    if (i === v.length) { if (left === 0 && p.clues.every((c) => clueOk(c, v))) n++; return; }
    for (let k = 0; k <= Math.min(p.max, left); k++) { v[i] = k; rec(i + 1, left - k); }
  };
  rec(0, p.budget);
  return n;
}

export function makePower(seed: number, level: Level): PowerPuzzle {
  const rnd = makeRng(seed);
  const n = 4 + level;
  const max = 5;
  const names = shuffle(NAMES, rnd).slice(0, n);
  const sol = names.map(() => 1 + Math.floor(rnd() * 4));
  const p: PowerPuzzle = { names, budget: sol.reduce((a, b) => a + b, 0), max, clues: [], solution: sol };
  const pool: Clue[] = [];
  for (let a = 0; a < n; a++) {
    pool.push({ k: 'min', a, n: sol[a] });
    for (let b = 0; b < n; b++) if (a !== b) {
      if (sol[a] > sol[b]) pool.push({ k: 'more', a, b });
      if (a < b) { pool.push({ k: 'sum', a, b, n: sol[a] + sol[b] }); if (sol[a] === sol[b]) pool.push({ k: 'equal', a, b }); }
    }
  }
  // Add clues until few enough answers remain to be worth reasoning about.
  for (const c of shuffle(pool, rnd)) {
    if (p.clues.length >= 3 + level && countSolutions(p) <= 3) break;
    if (p.clues.length < 6 + level) p.clues.push(c);
  }
  if (!powerSolved(p, sol)) throw new Error('unsolvable power puzzle');
  return p;
}
