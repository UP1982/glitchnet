import { describe, expect, it } from 'vitest';
import { makeRouting, routingSolved } from '../puzzles/NetworkRouting';
import { logicSolved, makeLogic } from '../puzzles/LogicGates';
import { CODE, codeFault, codeSolved, makeCode, makeOrder, orderSolved } from '../puzzles/MemoryPuzzle';
import { countSolutions, makePower, powerSolved } from '../puzzles/PowerPuzzle';
import { makeNeural, neuralSolved } from '../puzzles/NeuralPuzzle';
import { makeSignal, signalSolved } from '../puzzles/SignalPuzzle';
import type { Level } from '../puzzles/types';

const each = (f: (seed: number, l: Level) => void) => { for (let s = 1; s <= 150; s++) for (const l of [0, 1, 2] as Level[]) f(s * 7919, l); };

describe('procedural puzzles are always solvable and never start solved', () => {
  it('network routing', () => each((s, l) => { const p = makeRouting(s, l); expect(routingSolved(p, p.solution)).toBe(true); expect(routingSolved(p)).toBe(false); expect(p.sinks.length).toBeGreaterThan(0); }));
  it('logic gates', () => each((s, l) => { const p = makeLogic(s, l); expect(logicSolved(p, p.solution)).toBe(true); expect(logicSolved(p, p.start)).toBe(false); }));
  it('power distribution', () => each((s, l) => { const p = makePower(s, l); expect(powerSolved(p, p.solution)).toBe(true); expect(countSolutions(p)).toBeGreaterThan(0); expect(powerSolved(p, p.names.map(() => 0))).toBe(false); }));
  it('neural connections', () => each((s, l) => { const p = makeNeural(s, l); expect(neuralSolved(p, p.solution)).toBe(true); expect(neuralSolved(p, p.edges.map(() => false))).toBe(false); }));
  it('signal matching', () => each((s, l) => { const p = makeSignal(s, l); expect(signalSolved(p, p.target)).toBe(true); expect(signalSolved(p, p.start)).toBe(false); }));
  it('memory order and code repair', () => each((s, l) => {
    const m = makeOrder(s, ['a', 'b', 'c', 'd', 'e']); expect(orderSolved(m.order)).toBe(false); expect([...m.order].sort()).toEqual([0, 1, 2, 3, 4]);
    const c = makeCode(s, l); expect(codeSolved(c.deps, c.order)).toBe(false); expect(codeFault(c.deps, c.order)).not.toBeNull();
  }));
  it('every code template has a valid order', () => { for (const c of CODE) expect(codeSolved(c.deps, c.lines.map((_, i) => i))).toBe(true); });
});
