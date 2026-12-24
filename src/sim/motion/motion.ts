/**
 * Grounded movement, the low hop and ladders. Pure integer subpixel physics.
 *
 * Input rules:
 * - left + right is neutral, up + down is neutral;
 * - climbing wins over hopping when both are pressed at a ladder;
 * - on a ladder, hop and sideways input are ignored except at a floor, where releasing steps off;
 * - climbing past a floor pauses there briefly before carrying on;
 * - releasing up/down between floors leaves you hanging on the rails.
 */
import { approach, clamp } from "../../core/math";
import {
  TILE_SUB,
  pxPerSecond2ToSubPerTick2,
  pxPerSecondToSubPerTick,
  pxToSub,
} from "../../core/units";
import type { Grid } from "../grid/Grid";
import * as T from "./tuning";

export interface Ladder {
  id: string;
  column: number;
  stations: readonly number[];
}

export type MoveMode = "ground" | "air" | "ladder";

export interface MotionState {
  /** Feet centre in subpixels. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  mode: MoveMode;
  ladderId: string | null;
  coyote: number;
  jumpBuffer: number;
  landTicks: number;
  walkDistance: number;
  climbDistance: number;
  /** Ticks left of the pause at a floor passed on a ladder. */
  stationHold: number;
}

export interface MoveIntent {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  /** Pressed this tick. */
  hop: boolean;
  /** Standing in water deep enough to slow you. */
  wading?: boolean;
}

export interface MotionEvent {
  type: "hop" | "footstep" | "landed" | "rung" | "ladder_enter" | "ladder_exit";
}

const WALK = pxPerSecondToSubPerTick(T.WALK_SPEED);
const WADE = pxPerSecondToSubPerTick(T.WADE_SPEED);
const CLIMB = pxPerSecondToSubPerTick(T.CLIMB_SPEED);
const ACCEL = pxPerSecond2ToSubPerTick2(T.GROUND_ACCEL);
const BRAKE = pxPerSecond2ToSubPerTick2(T.BRAKING);
const GRAVITY = pxPerSecond2ToSubPerTick2(T.GRAVITY);
const TERMINAL = pxPerSecondToSubPerTick(T.TERMINAL_FALL);
const HOP = pxPerSecondToSubPerTick(T.HOP_SPEED);
const HALF_W = pxToSub(T.HITBOX_HALF_WIDTH_PX);
const HEIGHT = pxToSub(T.HITBOX_HEIGHT_PX);
const MAX_SUBSTEP = TILE_SUB / 2;
const ACQUIRE = pxToSub(T.LADDER_ACQUIRE_PX);
const SNAP = pxToSub(T.STATION_SNAP_PX);
const CENTERING = pxToSub(T.LADDER_CENTERING_PX_PER_TICK);
const FOOTSTEP = pxToSub(T.FOOTSTEP_PX);
const RUNG = pxToSub(T.RUNG_PX);
/** Landing below this speed is silent: walking over seams should not thud. */
const LANDING_SPEED = pxPerSecondToSubPerTick(60);

export function spawnMotion(column: number, floorRow: number): MotionState {
  return {
    x: column * TILE_SUB + TILE_SUB / 2,
    y: floorRow * TILE_SUB,
    vx: 0,
    vy: 0,
    facing: 1,
    mode: "ground",
    ladderId: null,
    coyote: T.COYOTE_TICKS,
    jumpBuffer: 0,
    landTicks: 0,
    walkDistance: 0,
    climbDistance: 0,
    stationHold: 0,
  };
}

function overlapsBlocking(state: MotionState, grid: Grid): boolean {
  const x0 = Math.floor((state.x - HALF_W) / TILE_SUB);
  const x1 = Math.floor((state.x + HALF_W - 1) / TILE_SUB);
  const y0 = Math.floor((state.y - HEIGHT) / TILE_SUB);
  const y1 = Math.floor((state.y - 1) / TILE_SUB);
  for (let cy = y0; cy <= y1; cy += 1) {
    for (let cx = x0; cx <= x1; cx += 1) {
      if (grid.isBlocking(cx, cy)) return true;
    }
  }
  return false;
}

export function isGrounded(state: MotionState, grid: Grid): boolean {
  if (state.y % TILE_SUB !== 0) return false;
  const row = state.y / TILE_SUB;
  const x0 = Math.floor((state.x - HALF_W) / TILE_SUB);
  const x1 = Math.floor((state.x + HALF_W - 1) / TILE_SUB);
  for (let cx = x0; cx <= x1; cx += 1) if (grid.isBlocking(cx, row)) return true;
  return false;
}

function moveX(state: MotionState, grid: Grid): void {
  let remaining = state.vx;
  while (remaining !== 0) {
    const step = clamp(remaining, -MAX_SUBSTEP, MAX_SUBSTEP);
    remaining -= step;
    state.x += step;
    if (overlapsBlocking(state, grid)) {
      state.x =
        step > 0
          ? Math.floor((state.x + HALF_W - 1) / TILE_SUB) * TILE_SUB - HALF_W
          : (Math.floor((state.x - HALF_W) / TILE_SUB) + 1) * TILE_SUB + HALF_W;
      state.vx = 0;
      return;
    }
  }
}

function moveY(state: MotionState, grid: Grid): void {
  let remaining = state.vy;
  while (remaining !== 0) {
    const step = clamp(remaining, -MAX_SUBSTEP, MAX_SUBSTEP);
    remaining -= step;
    state.y += step;
    if (overlapsBlocking(state, grid)) {
      state.y =
        step > 0
          ? Math.floor((state.y - 1) / TILE_SUB) * TILE_SUB
          : (Math.floor((state.y - HEIGHT) / TILE_SUB) + 1) * TILE_SUB + HEIGHT;
      state.vy = 0;
      return;
    }
  }
}

const ladderCentre = (ladder: Ladder) => ladder.column * TILE_SUB + TILE_SUB / 2;
const ladderTop = (ladder: Ladder) => (ladder.stations[0] ?? 0) * TILE_SUB;
const ladderBottom = (ladder: Ladder) => (ladder.stations.at(-1) ?? 0) * TILE_SUB;

function canAcquire(state: MotionState, ladder: Ladder, vertical: number): boolean {
  if (Math.abs(state.x - ladderCentre(ladder)) > ACQUIRE) return false;
  return vertical < 0
    ? state.y > ladderTop(ladder) && state.y <= ladderBottom(ladder)
    : state.y >= ladderTop(ladder) && state.y < ladderBottom(ladder);
}

function stepOff(state: MotionState, events: MotionEvent[]): void {
  state.mode = "ground";
  state.ladderId = null;
  state.vx = 0;
  state.vy = 0;
  state.coyote = T.COYOTE_TICKS;
  events.push({ type: "ladder_exit" });
}

function climb(
  state: MotionState,
  ladder: Ladder,
  horizontal: number,
  vertical: number,
  events: MotionEvent[],
): void {
  state.jumpBuffer = 0;
  state.x = approach(state.x, ladderCentre(ladder), CENTERING);

  if (vertical !== 0) {
    if (state.stationHold > 0) {
      state.stationHold -= 1;
      return;
    }
    const before = state.y;
    state.y = clamp(state.y + vertical * CLIMB, ladderTop(ladder), ladderBottom(ladder));
    const passed = ladder.stations.slice(1, -1).find((row) => {
      const at = row * TILE_SUB;
      return (before < at && state.y >= at) || (before > at && state.y <= at);
    });
    if (passed !== undefined) {
      state.y = passed * TILE_SUB;
      state.stationHold = T.STATION_HOLD_TICKS;
    }
    const moved = Math.abs(state.y - before);
    const rungs = Math.floor(state.climbDistance / RUNG);
    state.climbDistance += moved;
    if (Math.floor(state.climbDistance / RUNG) > rungs) events.push({ type: "rung" });
    const atEnd =
      (vertical < 0 && state.y === ladderTop(ladder)) ||
      (vertical > 0 && state.y === ladderBottom(ladder));
    if (atEnd) stepOff(state, events);
    return;
  }
  state.stationHold = 0;

  const station = ladder.stations.find((row) => Math.abs(state.y - row * TILE_SUB) <= SNAP);
  if (station !== undefined) {
    state.y = station * TILE_SUB;
    if (horizontal !== 0) state.facing = horizontal > 0 ? 1 : -1;
    stepOff(state, events);
  }
}

export function stepMotion(
  previous: MotionState,
  intent: MoveIntent,
  grid: Grid,
  ladders: readonly Ladder[],
): { state: MotionState; events: MotionEvent[] } {
  const state: MotionState = { ...previous };
  const events: MotionEvent[] = [];
  const horizontal = Number(intent.right) - Number(intent.left);
  const vertical = Number(intent.down) - Number(intent.up);

  if (state.mode !== "ladder" && vertical !== 0) {
    const ladder = ladders.find((l) => canAcquire(state, l, vertical));
    if (ladder) {
      state.mode = "ladder";
      state.ladderId = ladder.id;
      state.vx = 0;
      state.vy = 0;
      state.jumpBuffer = 0;
      state.coyote = 0;
      state.landTicks = 0;
      state.stationHold = 0;
      events.push({ type: "ladder_enter" });
    }
  }

  if (state.mode === "ladder") {
    const ladder = ladders.find((l) => l.id === state.ladderId);
    if (ladder) {
      climb(state, ladder, horizontal, vertical, events);
      return { state, events };
    }
    state.mode = "air";
    state.ladderId = null;
  }

  state.jumpBuffer = intent.hop ? T.HOP_BUFFER_TICKS : Math.max(0, state.jumpBuffer - 1);
  const grounded = isGrounded(state, grid);
  state.coyote = grounded ? T.COYOTE_TICKS : Math.max(0, state.coyote - 1);

  const braking = horizontal === 0 || (state.vx !== 0 && Math.sign(state.vx) !== horizontal);
  const pace = intent.wading ? WADE : WALK;
  state.vx = approach(state.vx, horizontal * pace, braking ? BRAKE : ACCEL);
  if (horizontal !== 0) state.facing = horizontal > 0 ? 1 : -1;

  if (state.jumpBuffer > 0 && state.coyote > 0) {
    state.vy = -HOP;
    state.jumpBuffer = 0;
    state.coyote = 0;
    events.push({ type: "hop" });
  }

  state.vy = Math.min(state.vy + GRAVITY, TERMINAL);
  const fallSpeed = state.vy;
  const startX = state.x;
  moveX(state, grid);
  moveY(state, grid);

  if (state.vy >= 0 && isGrounded(state, grid)) {
    if (previous.mode === "air" && fallSpeed > LANDING_SPEED) {
      events.push({ type: "landed" });
      state.landTicks = T.LANDING_TICKS;
    }
    state.mode = "ground";
    const steps = Math.floor(state.walkDistance / FOOTSTEP);
    state.walkDistance += Math.abs(state.x - startX);
    if (Math.floor(state.walkDistance / FOOTSTEP) > steps) events.push({ type: "footstep" });
  } else {
    state.mode = "air";
  }
  if (state.landTicks > 0 && !events.some((e) => e.type === "landed")) state.landTicks -= 1;

  return { state, events };
}
