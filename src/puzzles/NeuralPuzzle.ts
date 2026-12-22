import { makeRng, shuffle } from '../core/types';
import type { Level } from './types';

export interface NeuralPuzzle { nodes: { x: number; y: number; need: number }[]; edges: [number, number][]; solution: boolean[] }
export const degrees = (p: Pick<NeuralPuzzle, 'nodes' | 'edges'>, on: boolean[]) => { const d = p.nodes.map(() => 0); p.edges.forEach(([a, b], i) => { if (on[i]) { d[a]++; d[b]++; } }); return d; };
export const neuralSolved = (p: NeuralPuzzle, on: boolean[]) => degrees(p, on).every((d, i) => d === p.nodes[i].need);

/** Each neuron shows how many live links it needs. Requirements come from a hidden valid wiring. */
export function makeNeural(seed: number, level: Level): NeuralPuzzle {
  const rnd = makeRng(seed);
  const cols = [3, 4, 5][level], rows = [2, 3, 3][level];
  const nodes: NeuralPuzzle['nodes'] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) nodes.push({ x: (x + 0.5 + (rnd() - 0.5) * 0.35) / cols, y: (y + 0.5 + (rnd() - 0.5) * 0.35) / rows, need: 0 });
  const edges: [number, number][] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    if (x + 1 < cols) edges.push([i, i + 1]);
    if (y + 1 < rows) edges.push([i, i + cols]);
    if (x + 1 < cols && y + 1 < rows) edges.push(rnd() < 0.5 ? [i, i + cols + 1] : [i + 1, i + cols]);
  }
  const p: NeuralPuzzle = { nodes, edges: shuffle(edges, rnd).slice(0, Math.ceil(edges.length * 0.9)), solution: [] };
  do { p.solution = p.edges.map(() => rnd() < 0.5); degrees(p, p.solution).forEach((d, i) => (p.nodes[i].need = d)); } while (p.solution.filter(Boolean).length < cols);
  return p;
}
