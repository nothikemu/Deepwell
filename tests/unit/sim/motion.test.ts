import { describe, expect, it } from "vitest";
import { TILE_PX, TILE_SUB, pxToSub, subToPx } from "../../../src/core/units";
import { Grid } from "../../../src/sim/grid/Grid";
import {
  type Ladder,
  spawnMotion,
  stepMotion,
  type MoveIntent,
} from "../../../src/sim/motion/motion";

const NONE: MoveIntent = { left: false, right: false, up: false, down: false, hop: false };
const hold = (keys: Partial<MoveIntent>): MoveIntent => ({ ...NONE, ...keys });

/** '#' solid floor or wall, '=' hatch, '.' empty. */
const room = [
  "#..............#",
  "#..............#",
  "#..............#",
  "#..............#",
  "####=###########",
  "#..............#",
  "#..............#",
  "#..............#",
  "################",
];
const grid = Grid.fromRows(room);
const ladders: Ladder[] = [{ id: "main", column: 4, stations: [4, 8] }];

const run = (
  start: ReturnType<typeof spawnMotion>,
  intents: MoveIntent[],
  world = grid,
  list = ladders,
) => {
  let state = start;
  const events: string[] = [];
  for (const intent of intents) {
    const result = stepMotion(state, intent, world, list);
    state = result.state;
    events.push(...result.events.map((e) => e.type));
  }
  return { state, events };
};
const repeat = (intent: MoveIntent, ticks: number) => Array<MoveIntent>(ticks).fill(intent);
const feetPx = (s: ReturnType<typeof spawnMotion>) => subToPx(s.y);

describe("grounded movement", () => {
  it("stands still on the floor", () => {
    const { state } = run(spawnMotion(8, 8), repeat(NONE, 30));
    expect(state.mode).toBe("ground");
    expect(feetPx(state)).toBe(8 * TILE_PX);
  });

  it("wades at three fifths of walking speed", () => {
    const moving = run(spawnMotion(2, 8), repeat(hold({ right: true, wading: true }), 20));
    expect(subToPx(moving.state.vx) * 60).toBeCloseTo(92 * 0.6, 5);
  });

  it("accelerates to walk speed and brakes to a stop", () => {
    const moving = run(spawnMotion(2, 8), repeat(hold({ right: true }), 20));
    expect(subToPx(moving.state.vx) * 60).toBeCloseTo(92, 5);
    const stopped = run(moving.state, repeat(NONE, 10));
    expect(stopped.state.vx).toBe(0);
  });

  it("treats left and right together as neutral", () => {
    const { state } = run(spawnMotion(8, 8), repeat(hold({ left: true, right: true }), 20));
    expect(state.vx).toBe(0);
  });

  it("stops at a one cell obstacle without tunnelling even at absurd speed", () => {
    const pillar = Grid.fromRows([
      "................",
      "................",
      "..........#.....",
      "..........#.....",
      "################",
    ]);
    // 80 px per tick: one unswept step would land well past the pillar.
    const start = { ...spawnMotion(7, 4), vx: pxToSub(80) };
    const { state } = run(start, repeat(hold({ right: true }), 5), pillar, []);
    expect(subToPx(state.x) + 5).toBeCloseTo(10 * TILE_PX, 5);
  });

  it("does not drop through a hatch it walks across", () => {
    const { state } = run(spawnMotion(2, 4), repeat(hold({ right: true }), 60));
    expect(state.mode).toBe("ground");
    expect(feetPx(state)).toBe(4 * TILE_PX);
    expect(subToPx(state.x)).toBeGreaterThan(5 * TILE_PX);
  });
});

describe("hop", () => {
  const apex = () => {
    let state = spawnMotion(8, 8);
    let highest = state.y;
    for (let tick = 0; tick < 40; tick += 1) {
      state = stepMotion(state, hold({ hop: tick === 0 }), grid, ladders).state;
      highest = Math.min(highest, state.y);
    }
    return { rise: 8 * TILE_PX - subToPx(highest), end: state };
  };

  it("is low: it cannot clear a one tile step", () => {
    const { rise, end } = apex();
    expect(rise).toBeGreaterThan(12);
    expect(rise).toBeLessThan(TILE_PX);
    expect(end.mode).toBe("ground");
  });

  it("cannot pass a closed hatch from below", () => {
    const low = Grid.fromRows(["........", "...=....", "........", "........", "########"]);
    let state = spawnMotion(3, 4);
    let highest = state.y;
    for (let tick = 0; tick < 30; tick += 1) {
      state = stepMotion(state, hold({ hop: tick === 0 }), low, []).state;
      highest = Math.min(highest, state.y);
    }
    // Head stops at the underside of the hatch (row 1 ends at 32 px).
    expect(subToPx(highest) - 23).toBeGreaterThanOrEqual(2 * TILE_PX);
    expect(state.mode).toBe("ground");
  });

  it("rejects a second jump in the air", () => {
    const intents = [
      hold({ hop: true }),
      ...repeat(NONE, 5),
      hold({ hop: true }),
      ...repeat(NONE, 2),
    ];
    const { events } = run(spawnMotion(8, 8), intents);
    expect(events.filter((e) => e === "hop")).toHaveLength(1);
  });

  it("buffers a press made just before landing", () => {
    let state = spawnMotion(8, 8);
    state = stepMotion(state, hold({ hop: true }), grid, ladders).state;
    const events: string[] = [];
    for (let tick = 0; tick < 60; tick += 1) {
      // Press again three ticks before the feet touch down.
      const nearFloor = state.vy > 0 && 8 * TILE_PX - subToPx(state.y) < 5;
      const result = stepMotion(state, hold({ hop: nearFloor }), grid, ladders);
      state = result.state;
      events.push(...result.events.map((e) => e.type));
      if (events.includes("hop")) break;
    }
    expect(events).toContain("hop");
  });

  it("still jumps within six ticks of leaving a ledge", () => {
    const ledge = Grid.fromRows(["........", "........", "........", "####....", "########"]);
    let state = spawnMotion(3, 3);
    while (state.mode === "ground") {
      state = stepMotion(state, hold({ right: true }), ledge, []).state;
    }
    const result = stepMotion(state, hold({ right: true, hop: true }), ledge, []);
    expect(result.events.map((e) => e.type)).toContain("hop");
  });
});

describe("ladders", () => {
  const atLadderTop = () => spawnMotion(4, 4);

  it("climbs down through the hatch and arrives on the lower floor", () => {
    const { state } = run(atLadderTop(), repeat(hold({ down: true }), 90));
    expect(state.mode).toBe("ground");
    expect(feetPx(state)).toBe(8 * TILE_PX);
    expect(subToPx(state.x)).toBeCloseTo(4.5 * TILE_PX, 5);
  });

  it("climbs back up and stands on the upper floor again", () => {
    const down = run(atLadderTop(), repeat(hold({ down: true }), 90)).state;
    const { state } = run(down, repeat(hold({ up: true }), 90));
    expect(state.mode).toBe("ground");
    expect(feetPx(state)).toBe(4 * TILE_PX);
  });

  it("reverses halfway and can hang between stations", () => {
    const half = run(atLadderTop(), repeat(hold({ down: true }), 20)).state;
    expect(half.mode).toBe("ladder");
    const held = run(half, repeat(NONE, 30)).state;
    expect(held.mode).toBe("ladder");
    expect(held.y).toBe(half.y);
    const back = run(held, repeat(hold({ up: true }), 40)).state;
    expect(feetPx(back)).toBe(4 * TILE_PX);
    expect(back.mode).toBe("ground");
  });

  it("ignores sideways input and hops between stations", () => {
    const half = run(atLadderTop(), repeat(hold({ down: true }), 20)).state;
    const { state, events } = run(half, repeat(hold({ right: true, hop: true }), 10));
    expect(state.mode).toBe("ladder");
    expect(state.x).toBe(half.x);
    expect(events).not.toContain("hop");
  });

  it("acquires from a few pixels off centre and centres on the rails", () => {
    const start = { ...atLadderTop(), x: pxToSub(4.5 * TILE_PX + 6) };
    const { state } = run(start, repeat(hold({ down: true }), 12));
    expect(state.mode).toBe("ladder");
    expect(subToPx(state.x)).toBeCloseTo(4.5 * TILE_PX, 5);
  });

  it("pauses at a floor on the way past, so stopping there is easy", () => {
    const tall = Grid.fromRows([
      "#..........#",
      "#..........#",
      "####=#######",
      "#..........#",
      "#..........#",
      "####=#######",
      "#..........#",
      "#..........#",
      "############",
    ]);
    const list = [{ id: "tall", column: 4, stations: [2, 5, 8] }];
    let state = spawnMotion(4, 2);
    let held = 0;
    for (let tick = 0; tick < 120; tick += 1) {
      state = stepMotion(state, hold({ down: true }), tall, list).state;
      if (state.mode === "ladder" && state.y === 5 * TILE_SUB) held += 1;
    }
    expect(held).toBeGreaterThanOrEqual(12);
    expect(feetPx(state)).toBe(8 * TILE_PX);

    // Releasing during the pause steps onto the middle floor.
    state = spawnMotion(4, 2);
    while (!(state.mode === "ladder" && state.y === 5 * TILE_SUB)) {
      state = stepMotion(state, hold({ down: true }), tall, list).state;
    }
    state = stepMotion(state, NONE, tall, list).state;
    expect(state.mode).toBe("ground");
    expect(feetPx(state)).toBe(5 * TILE_PX);
  });

  it("prefers climbing over hopping when both are pressed", () => {
    const down = run(atLadderTop(), repeat(hold({ down: true }), 90)).state;
    const { state, events } = run(down, [hold({ up: true, hop: true })]);
    expect(state.mode).toBe("ladder");
    expect(events).not.toContain("hop");
  });
});
