import type { FixtureSpec } from "../../content/deck";
import { TILE_PX, TILE_SUB, subToPx } from "../../core/units";
import type { Grid } from "../grid/Grid";
import type { MotionState } from "../motion/motion";

export const REACH_PX = 22;
/** Turning your back on something makes it slightly less likely to be picked. */
const BACK_PENALTY_PX = 10;

const centrePx = (fixture: FixtureSpec) => (fixture.column + 0.5) * TILE_PX;

/** Feet on the same floor, close enough, with no solid cell between. */
export function reachable(
  fixture: FixtureSpec,
  grid: Grid,
  motion: MotionState,
  reachPx: number = REACH_PX,
): boolean {
  if (motion.mode !== "ground" || motion.y !== fixture.floorRow * TILE_SUB) return false;
  const x = subToPx(motion.x);
  if (Math.abs(centrePx(fixture) - x) > reachPx) return false;
  const from = Math.floor(x / TILE_PX);
  // Two wide machines sit on a half column.
  const to = Math.floor(fixture.column);
  const step = Math.sign(to - from);
  for (let column = from; column !== to; column += step) {
    if (grid.isBlocking(column, fixture.floorRow - 1)) return false;
  }
  return true;
}

export function focusTarget(
  fixtures: readonly FixtureSpec[],
  grid: Grid,
  motion: MotionState,
  reachPx: number = REACH_PX,
): FixtureSpec | null {
  const x = subToPx(motion.x);
  const score = (fixture: FixtureSpec) => {
    const dx = centrePx(fixture) - x;
    const behind = Math.abs(dx) > 4 && Math.sign(dx) !== motion.facing;
    return Math.abs(dx) + (behind ? BACK_PENALTY_PX : 0) - (fixture.priority ?? 0);
  };
  const candidates = fixtures
    .filter((fixture) => reachable(fixture, grid, motion, reachPx))
    .sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id));
  return candidates[0] ?? null;
}
