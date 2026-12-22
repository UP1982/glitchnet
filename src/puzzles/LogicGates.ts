import { makeRng } from '../core/types';
import type { Level } from './types';

export type Gate = 'AND' | 'OR' | 'XOR' | 'NOT';
export interface GateNode { g: Gate; a: number; b: number }
/** Signals 0..inputs-1 are switches. Gate k produces signal inputs+k. */
export interface LogicPuzzle { inputs: number; gates: GateNode[]; outputs: number[]; start: boolean[]; solution: boolean[] }

export function evaluate(p: Pick<LogicPuzzle, 'gates'>, sw: boolean[]): boolean[] {
  const v = sw.slice();
  for (const { g, a, b } of p.gates) v.push(g === 'AND' ? v[a] && v[b] : g === 'OR' ? v[a] || v[b] : g === 'XOR' ? v[a] !== v[b] : !v[a]);
  return v;
}
export const logicSolved = (p: LogicPuzzle, sw: boolean[]) => { const v = evaluate(p, sw); return p.outputs.every((o) => v[o]); };

export function makeLogic(seed: number, level: Level): LogicPuzzle {
  const rnd = makeRng(seed);
  const inputs = 3 + level;
  const kinds: Gate[] = level === 0 ? ['AND', 'OR', 'NOT'] : ['AND', 'OR', 'XOR', 'NOT'];
  for (let attempt = 0; attempt < 500; attempt++) {
    const gates: GateNode[] = [];
    const layers = [Array.from({ length: inputs }, (_, i) => i)];
    for (const size of level === 2 ? [4, 3, 2] : level === 1 ? [3, 2] : [2, 1]) {
      const prev = layers[layers.length - 1];
      const layer: number[] = [];
      for (let k = 0; k < size; k++) {
        const g = kinds[Math.floor(rnd() * kinds.length)];
        const a = prev[(k + (rnd() < 0.3 ? 1 : 0)) % prev.length];
        let b = prev[Math.floor(rnd() * prev.length)];
        if (b === a) b = prev[(prev.indexOf(a) + 1) % prev.length];
        gates.push({ g, a, b: g === 'NOT' ? a : b });
        layer.push(inputs + gates.length - 1);
      }
      layers.push(layer);
    }
    const p: LogicPuzzle = { inputs, gates, outputs: layers[layers.length - 1], start: [], solution: [] };
    const good: boolean[][] = [], bad: boolean[][] = [];
    for (let m = 0; m < 1 << inputs; m++) { const sw = Array.from({ length: inputs }, (_, i) => !!(m & (1 << i))); (logicSolved(p, sw) ? good : bad).push(sw); }
    // Accept circuits with at least one answer, but not so many that random clicking solves them.
    if (good.length >= 1 && good.length <= (1 << inputs) / (level === 0 ? 2.5 : 4)) {
      p.solution = good[Math.floor(rnd() * good.length)];
      p.start = bad.find((x) => x.every((q) => !q)) ?? bad[Math.floor(rnd() * bad.length)];
      return p;
    }
  }
  // Known-good fallback: a chain of ANDs.
  return { inputs, gates: Array.from({ length: inputs - 1 }, (_, i) => ({ g: 'AND' as Gate, a: i === 0 ? 0 : inputs + i - 1, b: i + 1 })), outputs: [inputs * 2 - 2], start: new Array(inputs).fill(false), solution: new Array(inputs).fill(true) };
}
