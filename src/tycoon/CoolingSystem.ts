import { clamp } from '../core/types';

export const AMBIENT = 21;

/** Temperature the hall settles at for a given heat load and cooling capacity. */
export function targetTemperature(heat: number, cooling: number): number {
  if (heat <= cooling) return AMBIENT + 8 * clamp(heat / Math.max(1, cooling));
  return Math.min(120, AMBIENT + 8 + ((heat - cooling) / Math.max(40, cooling)) * 45);
}

export function stepTemperature(t: number, target: number, dt: number): number {
  return t + (target - t) * (1 - Math.exp(-dt / 14));
}

/** Compute output factor for a hall temperature. Full speed to 45 C, 30% at 85 C. */
export const heatEfficiency = (t: number) => clamp(1 - ((t - 45) / 40) * 0.7, 0.3, 1);
