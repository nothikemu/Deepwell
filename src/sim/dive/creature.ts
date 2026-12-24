/**
 * The warden crab in the Apron. It watches a lit diver, raises its claws before it lunges at where
 * you were, sleeps through slack water, ignores the dark and would rather eat bait. It never dies
 * and never leaves its own patch.
 */
import { pxPerSecondToSubPerTick, pxToSub, TILE_SUB } from "../../core/units";

export type CrabMood = "den" | "watch" | "warn" | "lunge" | "rest" | "feed";

export interface Crab {
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  mood: CrabMood;
  timer: number;
  /** Where it is lunging: where you were when it raised its claws. */
  tx: number;
  ty: number;
  /** Tick until which a hit can't land again. */
  safeUntil: number;
  fedUntil: number;
}

export interface CrabEnv {
  /** The tide is slack: it sleeps. */
  slack: boolean;
  lit: boolean;
}

export type CrabSignal = "warning" | "hit" | null;

const LIT_SIGHT = pxToSub(112);
const LIT_STRIKE = pxToSub(72);
const DARK = pxToSub(22);
const CONTACT = pxToSub(14);
const TERRITORY = 6 * TILE_SUB;
const LUNGE = pxPerSecondToSubPerTick(140);
const CRAWL = pxPerSecondToSubPerTick(40);
const WARNING_TICKS = 90;
const LUNGE_TICKS = 24;
const REST_TICKS = 120;

export function newCrab(nest: { x: number; y: number }): Crab {
  const x = nest.x * TILE_SUB + TILE_SUB / 2;
  const y = nest.y * TILE_SUB + TILE_SUB / 2;
  return {
    x,
    y,
    homeX: x,
    homeY: y,
    mood: "den",
    timer: 0,
    tx: x,
    ty: y,
    safeUntil: 0,
    fedUntil: 0,
  };
}

function crawl(crab: Crab, x: number, y: number, speed: number): void {
  const dx = x - crab.x;
  const dy = y - crab.y;
  const far = Math.hypot(dx, dy);
  if (far <= speed) {
    crab.x = x;
    crab.y = y;
    return;
  }
  crab.x += Math.round((dx * speed) / far);
  crab.y += Math.round((dy * speed) / far);
}

/** One motion tick. */
export function stepCrab(
  crab: Crab,
  diver: { x: number; y: number },
  env: CrabEnv,
  tick: number,
): CrabSignal {
  const distance = Math.hypot(diver.x - crab.x, diver.y - crab.y);
  if (crab.fedUntil > tick) {
    crab.mood = "feed";
    return null;
  }
  if (env.slack && crab.mood !== "lunge") {
    crab.mood = "den";
    crawl(crab, crab.homeX, crab.homeY, CRAWL);
    return null;
  }
  switch (crab.mood) {
    case "warn":
      crab.timer -= 1;
      if (crab.timer <= 0) {
        crab.mood = "lunge";
        crab.timer = LUNGE_TICKS;
      }
      return null;
    case "lunge": {
      crawl(crab, crab.tx, crab.ty, LUNGE);
      if (Math.hypot(crab.x - crab.homeX, crab.y - crab.homeY) > TERRITORY) crab.timer = 0;
      crab.timer -= 1;
      if (crab.timer <= 0) {
        crab.mood = "rest";
        crab.timer = REST_TICKS;
      }
      if (distance <= CONTACT && crab.safeUntil <= tick) {
        crab.safeUntil = tick + 120;
        return "hit";
      }
      return null;
    }
    case "rest":
      crawl(crab, crab.homeX, crab.homeY, CRAWL);
      crab.timer -= 1;
      if (crab.timer <= 0) crab.mood = "den";
      return null;
    default: {
      const sight = env.lit ? LIT_SIGHT : DARK;
      const strike = env.lit ? LIT_STRIKE : DARK;
      const near = Math.hypot(diver.x - crab.homeX, diver.y - crab.homeY) <= TERRITORY + strike;
      if (distance <= strike && near) {
        crab.mood = "warn";
        crab.timer = WARNING_TICKS;
        crab.tx = diver.x;
        crab.ty = diver.y;
        return "warning";
      }
      crab.mood = distance <= sight ? "watch" : "den";
      crawl(crab, crab.homeX, crab.homeY, CRAWL);
      return null;
    }
  }
}
