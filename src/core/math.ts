/** Integer division that rounds toward negative infinity. */
export function floorDiv(value: number, divisor: number): number {
  return Math.floor(value / divisor);
}

/** Remainder that is always in [0, divisor) for a positive divisor. */
export function positiveMod(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Move `current` toward `target` by at most `step` without overshooting. */
export function approach(current: number, target: number, step: number): number {
  if (current < target) return Math.min(current + step, target);
  if (current > target) return Math.max(current - step, target);
  return current;
}
