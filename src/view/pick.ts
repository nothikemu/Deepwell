import type { FixtureSpec } from "../content/deck";
import { TILE_PX } from "../core/units";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "./viewport";

const HALF_WIDTH = 12;
const HEIGHT = 36;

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
    if (Math.abs(x - centre) > HALF_WIDTH || y < floor - HEIGHT || y > floor + 2) continue;
    const distance = Math.abs(x - centre);
    if (!best || distance < best.distance) best = { id: fixture.id, distance };
  }
  return best?.id ?? null;
}
