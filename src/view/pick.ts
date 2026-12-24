import type { FixtureSpec } from "../content/deck";
import { TILE_PX } from "../core/units";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "./viewport";

const HALF_WIDTH = 12;
const HEIGHT = 36;
/** The downward look draws things on the back wall this many pixels high. */
const WALL_LEAN = 6;

/** The fixture drawn under a logical picture point, given the camera centre in station pixels. */
export function pickFixture(
  fixtures: readonly FixtureSpec[],
  camera: { x: number; y: number },
  point: { x: number; y: number },
): string | null {
  const x = camera.x + (point.x - LOGICAL_WIDTH / 2);
  const y = camera.y + (point.y - LOGICAL_HEIGHT / 2);
  let best: { id: string; distance: number } | null = null;
  for (const fixture of fixtures) {
    const centre = (fixture.column + 0.5) * TILE_PX;
    const floor = fixture.floorRow * TILE_PX;
    const top = fixture.top === undefined ? floor - HEIGHT : fixture.top * TILE_PX - 3;
    // A cable or cutoff is only its own cell; everything else reaches down to the floor.
    const bottom = fixture.kind === "segment" ? top + TILE_PX + 6 : floor + 2;
    const lean = fixture.top === undefined ? 0 : WALL_LEAN;
    if (Math.abs(x - centre) > HALF_WIDTH || y < top - lean || y > bottom) continue;
    const distance = Math.abs(x - centre);
    if (!best || distance < best.distance) best = { id: fixture.id, distance };
  }
  return best?.id ?? null;
}
