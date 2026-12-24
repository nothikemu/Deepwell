/**
 * Camera follow in logical pixels: more headroom than floor, a horizontal dead zone, a little
 * look-ahead, soft stops at the authored bounds and no bouncing on ladders or hops.
 */
import { DECK } from "../content/deck";
import { TILE_PX } from "../core/units";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "./viewport";

export interface FollowTarget {
  /** Feet position in logical pixels. */
  x: number;
  y: number;
  /** Horizontal speed in px/s. */
  vx: number;
  mode: "ground" | "air" | "ladder";
}

export interface CameraState {
  /** Centre of the view in logical pixels, y positive down. */
  x: number;
  y: number;
  anchorX: number;
  lookAhead: number;
  groundY: number;
}

const DEAD_HALF = 32;
const HEADROOM = 56;
const LOOK_SECONDS = 0.35;
const LOOK_MAX = 48;
const SOFT = 24;
const HOP_ALLOWANCE = 40;
const WORLD_WIDTH = DECK.width * TILE_PX;
const WORLD_HEIGHT = DECK.height * TILE_PX;

/** Ease into a bound instead of hitting it. */
function softClamp(value: number, low: number, high: number): number {
  if (value < low + SOFT) {
    return value <= low - SOFT ? low : low + (value - low + SOFT) ** 2 / (4 * SOFT);
  }
  if (value > high - SOFT) {
    return value >= high + SOFT ? high : high - (high + SOFT - value) ** 2 / (4 * SOFT);
  }
  return value;
}

const boundX = (x: number) => softClamp(x, LOGICAL_WIDTH / 2, WORLD_WIDTH - LOGICAL_WIDTH / 2);
const boundY = (y: number) => softClamp(y, LOGICAL_HEIGHT / 2, WORLD_HEIGHT - LOGICAL_HEIGHT / 2);

export function snapCamera(target: FollowTarget): CameraState {
  return {
    x: boundX(target.x),
    y: boundY(target.y - HEADROOM),
    anchorX: target.x,
    lookAhead: 0,
    groundY: target.y,
  };
}

const ease = (current: number, goal: number, rate: number, dt: number) =>
  current + (goal - current) * (1 - Math.exp(-rate * dt));

export function followCamera(
  camera: CameraState,
  target: FollowTarget,
  dt: number,
  reducedMotion: boolean,
): CameraState {
  const anchorX = Math.min(target.x + DEAD_HALF, Math.max(target.x - DEAD_HALF, camera.anchorX));
  const wantedLook = reducedMotion
    ? 0
    : Math.min(LOOK_MAX, Math.max(-LOOK_MAX, target.vx * LOOK_SECONDS));
  const lookAhead = reducedMotion ? 0 : ease(camera.lookAhead, wantedLook, 2.5, dt);
  const hopping = target.mode === "air" && Math.abs(target.y - camera.groundY) < HOP_ALLOWANCE;
  const groundY = hopping ? camera.groundY : target.y;

  const goalX = boundX(anchorX + lookAhead);
  const goalY = boundY(groundY - HEADROOM);
  return {
    x: reducedMotion ? goalX : ease(camera.x, goalX, 9, dt),
    y: ease(camera.y, goalY, reducedMotion ? 12 : 6, dt),
    anchorX,
    lookAhead,
    groundY,
  };
}
