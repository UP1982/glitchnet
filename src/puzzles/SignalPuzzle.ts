import { makeRng } from '../core/types';
import type { Level } from './types';

export interface Signal { f: number; a: number; p: number }
export interface SignalPuzzle { target: Signal; start: Signal; tol: number }
export const wave = (s: Signal, x: number) => s.a * Math.sin(x * s.f * Math.PI * 2 + s.p * Math.PI * 2);
const phaseGap = (a: number, b: number) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); };
export const signalError = (p: SignalPuzzle, s: Signal) => Math.max(Math.abs(s.f - p.target.f) / 5, Math.abs(s.a - p.target.a), phaseGap(s.p, p.target.p) * 1.4);
export const signalSolved = (p: SignalPuzzle, s: Signal) => signalError(p, s) <= p.tol;

export function makeSignal(seed: number, level: Level): SignalPuzzle {
  const rnd = makeRng(seed);
  const q = (v: number, step: number) => Math.round(v / step) * step;
  const p: SignalPuzzle = { target: { f: q(1.2 + rnd() * 3.6, 0.1), a: q(0.35 + rnd() * 0.6, 0.05), p: q(rnd() * 0.95, 0.05) }, start: { f: 1, a: 0.3, p: 0 }, tol: [0.075, 0.055, 0.04][level] };
  if (signalSolved(p, p.start)) p.target.f = 4;
  return p;
}
