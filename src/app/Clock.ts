import { clamp } from "../core/math";
import { TICK_HZ } from "../core/units";

export const TICK_SECONDS = 1 / TICK_HZ;
export const MAX_STEPS_PER_FRAME = 8;
export const MAX_ELAPSED_SECONDS = 0.2;
const EPSILON = 1e-9;

/**
 * Turns real frame time into fixed 60 Hz steps. Wall time beyond the catch-up budget is discarded
 * and counted as slowdown; authoritative ticks are never skipped.
 */
export class FixedScheduler {
  private accumulator = 0;
  private resumed = false;
  droppedSeconds = 0;
  lastSteps = 0;

  get alpha(): number {
    return clamp(this.accumulator / TICK_SECONDS, 0, 1);
  }

  /** The next frame's elapsed time is meaningless (tab switch, suspend, pause). */
  markResumed(): void {
    this.resumed = true;
  }

  /** `step` may return false to stop early (a pause inside a step); unused time is kept. */
  advance(elapsedSeconds: number, speed: number, step: () => unknown): number {
    let elapsed = Math.max(0, elapsedSeconds);
    if (this.resumed) {
      elapsed = 0;
      this.resumed = false;
    }
    if (speed > 0) {
      const clamped = Math.min(elapsed, MAX_ELAPSED_SECONDS);
      this.droppedSeconds += elapsed - clamped;
      this.accumulator += clamped * speed;
    }
    const budget = Math.ceil(MAX_STEPS_PER_FRAME * Math.max(1, speed));
    let steps = 0;
    while (speed > 0 && this.accumulator + EPSILON >= TICK_SECONDS && steps < budget) {
      const more = step();
      this.accumulator = Math.max(0, this.accumulator - TICK_SECONDS);
      steps += 1;
      if (more === false) break;
    }
    const maxDebt = TICK_SECONDS * budget;
    if (this.accumulator > maxDebt) {
      this.droppedSeconds += this.accumulator - maxDebt;
      this.accumulator = maxDebt;
    }
    this.lastSteps = steps;
    return steps;
  }
}
