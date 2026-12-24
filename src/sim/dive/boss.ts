/**
 * Three big things that live below. Each warns before it acts, each can be turned aside, waited out
 * or gone round, and none of them follows you home.
 */
import { pxPerSecondToSubPerTick, TILE_SUB } from "../../core/units";
import type { ItemId } from "../../content/items";

export type BossId = "porter" | "bellwether" | "receiver";
export type Resolution =
  "redirected" | "waited" | "bypassed" | "rerouted" | "disabled" | "answered" | "kept" | "left";

export interface Arena {
  boss: BossId;
  x: number;
  y: number;
  cache: { x: number; y: number };
  /** Bellwether: two delivery flags and the outer switch. */
  switches: { x: number; y: number }[];
  /** A spot behind rock, for the Receiver. */
  cover: { x: number; y: number };
}

export interface BossState {
  x: number;
  y: number;
  mood: "walk" | "telegraph" | "sweep" | "cool" | "watch" | "drop" | "done";
  timer: number;
  /** Sweeps since it last cooled, and which vent it is making for. */
  count: number;
  vent: number;
  /** Ticks spent unseen, towards waiting the Porter out. */
  quiet: number;
  flags: [boolean, boolean];
  /** Column the Bellwether's weight is coming down on. */
  dropX: number;
  /** Receiver: pressure waves sat out from cover. */
  windows: number;
}

export const REWARDS: Record<BossId, readonly [ItemId, number][]> = {
  porter: [
    ["I600", 1],
    ["I113", 3],
  ],
  bellwether: [
    ["I578", 1],
    ["I062", 2],
  ],
  receiver: [["I582", 1]],
};

const centre = (c: number) => c * TILE_SUB + TILE_SUB / 2;
const WALK = pxPerSecondToSubPerTick(40);
const PUSH = pxPerSecondToSubPerTick(110);
export const WINDOWS_NEEDED = 3;

export function newBoss(arena: Arena, resolved: boolean): BossState {
  const y =
    arena.boss === "porter" ? arena.y + 2 : arena.boss === "bellwether" ? arena.y - 3 : arena.y;
  return {
    x: centre(arena.x),
    y: centre(y),
    mood: resolved ? "done" : arena.boss === "porter" ? "walk" : "watch",
    timer: arena.boss === "bellwether" ? 150 : 240,
    count: 0,
    vent: 0,
    quiet: 0,
    flags: [false, false],
    dropX: 0,
    windows: 0,
  };
}

export interface BossContext {
  diver: { x: number; y: number };
  lit: boolean;
  /** Is there rock between the diver and the thing? */
  covered: boolean;
}

export interface BossResult {
  telegraph?: boolean;
  hit?: { vx: number; vy: number; air: number };
  window?: number;
  waited?: boolean;
}

const cells = (sub: number) => sub / TILE_SUB;

function porter(boss: BossState, arena: Arena, ctx: BossContext): BossResult {
  const dx = cells(ctx.diver.x - boss.x);
  const distance = Math.hypot(dx, cells(ctx.diver.y - boss.y));
  // A dark, distant diver for long enough and it wanders off on its own migration.
  boss.quiet = !ctx.lit && distance > 5 && distance < 14 ? boss.quiet + 1 : 0;
  if (boss.quiet >= 1800) return { waited: true };
  switch (boss.mood) {
    case "walk": {
      const goal = centre(arena.x + [-5, 0, 5][boss.vent]!);
      const step = Math.sign(goal - boss.x) * Math.min(WALK, Math.abs(goal - boss.x));
      boss.x += step;
      if (boss.x === goal) {
        boss.mood = "telegraph";
        boss.timer = 90;
        return { telegraph: true };
      }
      return {};
    }
    case "telegraph":
      boss.timer -= 1;
      if (boss.timer <= 0) {
        boss.mood = "sweep";
        boss.timer = 30;
        // The safe island is up high, above the white bands.
        if (Math.abs(dx) < 4 && ctx.diver.y > centre(arena.y - 1)) {
          return { hit: { vx: Math.sign(dx || 1) * PUSH, vy: -PUSH / 2, air: 400 } };
        }
      }
      return {};
    case "sweep":
      boss.timer -= 1;
      if (boss.timer <= 0) {
        boss.count += 1;
        boss.vent = (boss.vent + 1) % 3;
        boss.mood = boss.count >= 2 ? "cool" : "walk";
        boss.timer = boss.count >= 2 ? 420 : 0;
      }
      return {};
    case "cool":
      boss.timer -= 1;
      if (boss.timer <= 0) {
        boss.mood = "walk";
        boss.count = 0;
      }
      return {};
    default:
      return {};
  }
}

function bellwether(boss: BossState, ctx: BossContext): BossResult {
  const below = ctx.diver.y > boss.y && Math.abs(cells(ctx.diver.x - boss.x)) <= 7;
  if (boss.mood === "drop") {
    boss.timer -= 1;
    if (boss.timer > 0) return {};
    boss.mood = "watch";
    boss.timer = 150;
    const under = Math.abs(ctx.diver.x - boss.dropX) <= TILE_SUB && below;
    return under ? { hit: { vx: 0, vy: PUSH, air: 300 } } : {};
  }
  boss.timer -= 1;
  if (boss.timer > 0) return {};
  // Its cone takes one side of the floor at a time.
  boss.count += 1;
  const side = boss.count % 2 ? -1 : 1;
  boss.timer = 150;
  if (below && Math.sign(ctx.diver.x - boss.x || 1) === side) {
    boss.mood = "drop";
    boss.timer = 60;
    boss.dropX = ctx.diver.x;
    return { telegraph: true };
  }
  return {};
}

function receiver(boss: BossState, ctx: BossContext): BossResult {
  boss.timer -= 1;
  if (boss.timer > 0) return {};
  boss.timer = 240;
  const dx = ctx.diver.x - boss.x;
  const dy = ctx.diver.y - boss.y;
  const distance = Math.hypot(cells(dx), cells(dy));
  if (distance > 10) return {};
  if (ctx.covered) {
    boss.windows = Math.min(WINDOWS_NEEDED, boss.windows + 1);
    return { window: boss.windows };
  }
  const length = Math.hypot(dx, dy) || 1;
  return {
    hit: { vx: Math.round((dx / length) * PUSH), vy: Math.round((dy / length) * PUSH), air: 120 },
  };
}

/** One motion tick. */
export function stepBoss(boss: BossState, arena: Arena, ctx: BossContext): BossResult {
  if (boss.mood === "done") return {};
  if (arena.boss === "porter") return porter(boss, arena, ctx);
  if (arena.boss === "bellwether") return bellwether(boss, ctx);
  return receiver(boss, ctx);
}
