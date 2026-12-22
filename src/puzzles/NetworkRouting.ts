import { makeRng } from '../core/types';
import type { Level } from './types';

/** Tile openings as bits: 1 north, 2 east, 4 south, 8 west. */
export interface RoutingPuzzle { w: number; h: number; tiles: number[]; solution: number[]; source: number; sinks: number[] }
export const DIRS: [number, number, number, number][] = [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]];
export const rotate = (t: number) => ((t << 1) & 15) | (t >> 3);

/** Tiles reached by data from the source. */
export function flow(p: Pick<RoutingPuzzle, 'w' | 'h' | 'source'>, tiles: number[]): Set<number> {
  const seen = new Set([p.source]);
  const q = [p.source];
  while (q.length) {
    const i = q.pop()!;
    const x = i % p.w, y = Math.floor(i / p.w);
    for (const [dx, dy, a, b] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= p.w || ny >= p.h) continue;
      const j = ny * p.w + nx;
      if (tiles[i] & a && tiles[j] & b && !seen.has(j)) { seen.add(j); q.push(j); }
    }
  }
  return seen;
}
export const routingSolved = (p: RoutingPuzzle, tiles = p.tiles) => { const f = flow(p, tiles); return p.sinks.every((s) => f.has(s)); };

/** Builds a random spanning tree, which is solved by definition, then scrambles the rotations. */
export function makeRouting(seed: number, level: Level): RoutingPuzzle {
  const rnd = makeRng(seed);
  const [w, h] = ([[4, 3], [5, 4], [6, 5]] as const)[level];
  const n = w * h;
  const sol = new Array<number>(n).fill(0);
  const source = Math.floor(rnd() * h) * w;
  const seen = new Set([source]);
  const stack = [source];
  while (stack.length) {
    const i = stack[stack.length - 1 - (rnd() < 0.25 ? Math.floor(rnd() * stack.length) : 0)];
    const x = i % w, y = Math.floor(i / w);
    const opts = DIRS.filter(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx >= 0 && ny >= 0 && nx < w && ny < h && !seen.has(ny * w + nx); });
    if (!opts.length) { stack.splice(stack.indexOf(i), 1); continue; }
    const [dx, dy, a, b] = opts[Math.floor(rnd() * opts.length)];
    const j = (y + dy) * w + x + dx;
    sol[i] |= a; sol[j] |= b;
    seen.add(j); stack.push(j);
  }
  const leaves = sol.map((t, i) => [t, i]).filter(([t, i]) => i !== source && [1, 2, 4, 8].includes(t)).map(([, i]) => i).sort((a, b) => (b % w) - (a % w));
  const p: RoutingPuzzle = { w, h, tiles: [], solution: sol, source, sinks: leaves.slice(0, level + 1) };
  let guard = 0;
  do { p.tiles = sol.map((t) => { let r = t; for (let k = Math.floor(rnd() * 4); k > 0; k--) r = rotate(r); return r; }); } while (routingSolved(p) && guard++ < 50);
  if (!routingSolved(p, sol)) throw new Error('unsolvable routing puzzle');
  return p;
}
