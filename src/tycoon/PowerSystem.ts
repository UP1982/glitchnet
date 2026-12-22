import { MACHINES, LEVEL_DRAW, LEVEL_OUTPUT } from '../config/machines';
import type { MachineInst } from '../core/types';

export interface PowerResult {
  supply: number;
  demand: number;
  /** Power share each machine receives, by id. */
  share: Map<number, number>;
}

/**
 * Hands out power by priority. High-priority machines are filled first, then normal, then low.
 * Machines inside one priority band share any shortage equally, so they slow down together.
 */
export function distributePower(machines: MachineInst[]): PowerResult {
  let supply = 0;
  let demand = 0;
  const bands: [MachineInst, number][][] = [[], [], []];
  const share = new Map<number, number>();
  for (const m of machines) {
    const d = MACHINES[m.type];
    const running = m.enabled && m.failed <= 0;
    if (!running) { share.set(m.id, 0); continue; }
    supply += d.supply * LEVEL_OUTPUT[m.level - 1];
    const draw = d.power * LEVEL_DRAW[m.level - 1];
    demand += draw;
    if (draw > 0) bands[m.priority].push([m, draw]);
    else share.set(m.id, 1);
  }
  let left = supply;
  for (const p of [2, 1, 0]) {
    const need = bands[p].reduce((a, [, w]) => a + w, 0);
    const f = need <= 0 ? 1 : Math.min(1, left / need);
    for (const [m] of bands[p]) share.set(m.id, f);
    left = Math.max(0, left - need * f);
  }
  return { supply, demand, share };
}
