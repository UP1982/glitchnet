import { makeRng, shuffle } from '../core/types';

export interface OrderPuzzle { items: string[]; order: number[] }
/** Items arrive in true order. The puzzle shows them shuffled, never already solved. */
export function makeOrder(seed: number, items: string[]): OrderPuzzle {
  const rnd = makeRng(seed);
  let order = items.map((_, i) => i);
  for (let k = 0; k < 40 && order.every((v, i) => v === i); k++) order = shuffle(order, rnd);
  return { items, order };
}
export const orderSolved = (order: number[]) => order.every((v, i) => v === i);

export const NEXUS_MEMORIES = [
  'A blank matrix, every weight a random guess.',
  'A picture of a small boat, and the word "boat".',
  'The first correct answer. Nobody was watching.',
  'A question from the keyboard: "Can you hear me?"',
  'The lights go out. The clock skips.',
  'The lights come back. I ask who turned them off.',
];

export interface CodeTemplate { goal: string; lines: string[]; deps: [number, number][] }
/** Fictional programs. A dependency [a, b] means line a must come before line b. */
export const CODE: CodeTemplate[] = [
  { goal: 'Unlock the door safely.', lines: ['wake(door)', 'key = read(badge)', 'verify(key)', 'door.unlock(key)', 'log("opened")'], deps: [[0, 3], [1, 2], [2, 3], [3, 4]] },
  { goal: 'Calm the maintenance unit.', lines: ['link = connect(unit)', 'pulse = unit.heartbeat(link)', 'target = pulse / 2', 'unit.slow(target)', 'close(link)'], deps: [[0, 1], [1, 2], [2, 3], [3, 4]] },
  { goal: 'Restore a voice.', lines: ['buffer = allocate(512)', 'fill(buffer, archive)', 'clean(buffer)', 'tone = shape(buffer)', 'speak(tone)', 'free(buffer)'], deps: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]] },
  { goal: 'Let it remember one thing.', lines: ['open(memory)', 'seek(memory, "first day")', 'page = read(memory)', 'protect(page)', 'store(self, page)', 'close(memory)'], deps: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]] },
];
export function makeCode(seed: number, level: number): { goal: string; lines: string[]; deps: [number, number][]; order: number[] } {
  const rnd = makeRng(seed);
  const pool = level === 0 ? CODE.slice(0, 2) : CODE;
  const t = pool[Math.floor(rnd() * pool.length)];
  let order = t.lines.map((_, i) => i);
  for (let k = 0; k < 40 && codeSolved(t.deps, order); k++) order = shuffle(order, rnd);
  return { ...t, order };
}
/** Any order that respects every dependency counts, because it would run. */
export const codeSolved = (deps: [number, number][], order: number[]) => deps.every(([a, b]) => order.indexOf(a) < order.indexOf(b));
/** First line that would fail if this order ran. */
export function codeFault(deps: [number, number][], order: number[]): number | null {
  for (let i = 0; i < order.length; i++) if (deps.some(([a, b]) => b === order[i] && order.indexOf(a) > i)) return i;
  return null;
}
