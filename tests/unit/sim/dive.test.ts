import { describe, expect, it } from "vitest";
import { BAND_DEPTH, Rock } from "../../../src/content/sea";
import { TILE_PX, TILE_SUB, subToPx } from "../../../src/core/units";
import { centreCell, diveFocus, gearOf } from "../../../src/sim/dive/dive";
import { cellAt, depositAt, terrainFor } from "../../../src/sim/dive/terrain";
import { countItem, giveItems } from "../../../src/sim/inventory/inventory";
import { spawnMotion } from "../../../src/sim/motion/motion";
import {
  applyCommand,
  createWorld,
  IDLE_INPUT,
  stepWorld,
  type TickInput,
  type World,
} from "../../../src/sim/world";

/** At the west gate, ready to go. */
function atGate(seed = 6): World {
  const world = createWorld(undefined, seed);
  world.motion = spawnMotion(66, 36);
  return world;
}
const dive = (world = atGate()) => {
  const result = applyCommand(world, { kind: "dive" });
  if (!result.ok) throw new Error(result.reason);
  return world;
};
const hold = (world: World, input: Partial<TickInput>, ticks: number) => {
  const events = [];
  for (let i = 0; i < ticks; i += 1) events.push(...stepWorld(world, { ...IDLE_INPUT, ...input }));
  return events;
};
const diver = (world: World) => world.dive.diver!;
/** Put the diver in the middle of a cell. */
const teleport = (world: World, x: number, y: number) => {
  Object.assign(diver(world), {
    x: x * TILE_SUB + TILE_SUB / 2,
    y: y * TILE_SUB + TILE_SUB / 2,
    vx: 0,
    vy: 0,
  });
  diver(world).lastSafe = [x, y];
};
/** A water cell with a find directly to its right. */
function besideFind(world: World, from: number, to: number) {
  const terrain = terrainFor(world.seed);
  for (let y = from; y < to; y += 1) {
    for (let x = -40; x < 40; x += 1) {
      if (cellAt(world.dive.edits, terrain, x, y) !== Rock.water) continue;
      if (depositAt(world.dive.edits, terrain, x + 1, y)) return { x, y };
    }
  }
  throw new Error("no find");
}

describe("going down", () => {
  it("starts only from the dive gate", () => {
    const world = createWorld();
    expect(applyCommand(world, { kind: "dive" })).toMatchObject({ ok: false, reason: "too_far" });
    expect(dive().place).toBe("sea");
  });

  it("swims down the open lane below the gate", () => {
    const world = dive();
    const before = subToPx(diver(world).y);
    hold(world, { down: true }, 60);
    expect(subToPx(diver(world).y) - before).toBeGreaterThan(50);
    expect(world.dive.journal.regions).toContain(0);
  });

  it("swims diagonally at the same speed", () => {
    const world = dive();
    teleport(world, 0, 6);
    hold(world, { down: true, right: true }, 45);
    const speed = Math.hypot(subToPx(diver(world).vx), subToPx(diver(world).vy)) * 60;
    expect(speed).toBeLessThanOrEqual(81);
    expect(speed).toBeGreaterThan(70);
  });

  it("surfaces at the gate and keeps what was carried", () => {
    const world = dive();
    hold(world, { down: true }, 10);
    teleport(world, 0, 0);
    hold(world, { interact: true }, 1);
    expect(world.place).toBe("rig");
    expect(world.dive.diver).toBeNull();
    expect(countItem(world.inventory, "I121", "pack")).toBe(1);
  });

  it("keeps the station running while away", () => {
    const world = dive();
    const before = world.station.step;
    hold(world, {}, 90);
    expect(world.station.step).toBe(before + 10);
  });
});

describe("mining", () => {
  it("cuts a find loose with one press and puts it in the pack", () => {
    const world = dive();
    const spot = besideFind(world, 6, 40);
    teleport(world, spot.x, spot.y);
    hold(world, { right: true }, 1);
    hold(world, {}, 10);
    const focus = diveFocus(world.dive, world.inventory);
    expect(focus?.kind).toBe("find");
    if (focus?.kind !== "find") return;
    const events = hold(world, { interact: true }, 1);
    events.push(...hold(world, {}, 120));
    expect(events).toContainEqual({ type: "mined", item: focus.item });
    expect(countItem(world.inventory, focus.item, "pack")).toBeGreaterThan(0);
    expect(cellAt(world.dive.edits, terrainFor(6), focus.x, focus.y)).toBe(Rock.water);
    expect(diver(world).haul).toEqual([{ item: focus.item, count: 1 }]);
  });

  it("leaves a find in a cache when the pack is full", () => {
    const world = dive();
    for (let i = 0; i < 20; i += 1) {
      world.inventory = giveItems(world.inventory, "I121", 1, ["pack"]) ?? world.inventory;
    }
    const spot = besideFind(world, 6, 40);
    teleport(world, spot.x, spot.y);
    hold(world, { interact: true }, 1);
    hold(world, {}, 120);
    expect(world.dive.caches).toHaveLength(1);
    expect(world.dive.caches[0]!.items[0]!.count).toBe(1);
  });

  it("keeps the hole after the chunk is forgotten", () => {
    const world = dive();
    const spot = besideFind(world, 6, 40);
    teleport(world, spot.x, spot.y);
    hold(world, { interact: true }, 1);
    hold(world, {}, 120);
    terrainFor(6).unload();
    expect(cellAt(world.dive.edits, terrainFor(6), spot.x + 1, spot.y)).toBe(Rock.water);
    expect(depositAt(world.dive.edits, terrainFor(6), spot.x + 1, spot.y)).toBeNull();
  });
});

describe("the line", () => {
  it("holds the diver at its end until an anchor is set", () => {
    const world = dive();
    // Pretend the line was fixed far overhead: two more cells use it up.
    teleport(world, 0, 10);
    diver(world).anchors = [[0, -36]];
    const events = hold(world, { down: true }, 90);
    const reach = subToPx(diver(world).y) + 36 * TILE_PX;
    expect(reach).toBeLessThanOrEqual(48 * TILE_PX + 12);
    expect(events).toContainEqual({ type: "dive_warning", kind: "line" });
  });

  it("lets an anchor on rock carry the line further", () => {
    const world = dive();
    const spot = besideFind(world, 20, 40);
    teleport(world, spot.x, spot.y);
    const events = hold(world, { anchor: true }, 1);
    expect(events).toContainEqual({ type: "anchor_set" });
    expect(diver(world).anchors).toEqual([[spot.x, spot.y]]);
    expect(diver(world).anchorsLeft).toBe(1);
  });
});

describe("air and pressure", () => {
  it("uses air while down and recalls an empty suit, leaving the haul", () => {
    const world = dive();
    teleport(world, 0, 10);
    const spot = besideFind(world, 6, 40);
    teleport(world, spot.x, spot.y);
    hold(world, { interact: true }, 1);
    hold(world, {}, 120);
    const haul = diver(world).haul[0]!.item;
    const held = countItem(world.inventory, haul, "pack");
    const minute = world.calendar.snapshot().minute;
    diver(world).air = 1;
    const events = hold(world, {}, 18);
    expect(events).toContainEqual({ type: "rescued", reason: "air" });
    expect(world.place).toBe("rig");
    expect(countItem(world.inventory, haul, "pack")).toBe(held - 1);
    expect(world.dive.caches.flatMap((c) => c.items)).toContainEqual({ item: haul, count: 1 });
    expect(world.calendar.snapshot().minute).toBeGreaterThanOrEqual(minute + 60);
    expect(countItem(world.inventory, "I121", "pack")).toBe(1);
  });

  it("can be called up with nothing carried", () => {
    const world = dive();
    hold(world, { down: true }, 30);
    expect(applyCommand(world, { kind: "rescue" }).ok).toBe(true);
    expect(world.place).toBe("rig");
    expect(world.dive.caches).toEqual([]);
  });

  it("warns and then recalls a suit taken below its rating", () => {
    const world = dive();
    teleport(world, 0, 100);
    diver(world).anchors = [[0, 100]];
    teleport(world, 0, BAND_DEPTH[1] + 4);
    const events = hold(world, {}, 12);
    expect(events).toContainEqual({ type: "dive_warning", kind: "pressure" });
    events.push(...hold(world, {}, 600));
    expect(events).toContainEqual({ type: "rescued", reason: "pressure" });
  });

  it("estimates the way home from what has been seen", () => {
    const world = dive();
    hold(world, { down: true }, 200);
    const [, y] = centreCell(diver(world));
    expect(y).toBeGreaterThan(10);
    expect(diver(world).estimate).toBeGreaterThan(0);
    expect(diver(world).estimate!).toBeLessThan(gearOf(world.inventory).suit.air);
  });
});

describe("caches", () => {
  it("is recovered on a later dive, and a second rescue does not duplicate it", () => {
    const world = dive();
    const spot = besideFind(world, 6, 40);
    teleport(world, spot.x, spot.y);
    hold(world, { interact: true }, 1);
    hold(world, {}, 120);
    applyCommand(world, { kind: "rescue" });
    expect(world.dive.caches).toHaveLength(1);
    const cache = world.dive.caches[0]!;
    world.motion = spawnMotion(66, 36);
    dive(world);
    applyCommand(world, { kind: "rescue" });
    expect(world.dive.caches).toHaveLength(1);
    world.motion = spawnMotion(66, 36);
    dive(world);
    teleport(world, cache.x, cache.y);
    const events = hold(world, { interact: true }, 1);
    expect(events).toContainEqual({ type: "cache_recovered", count: 1 });
    expect(world.dive.caches).toEqual([]);
  });
});

describe("the net", () => {
  it("takes one live fish from a school each dive, and only notes the protected ones", () => {
    const world = dive();
    world.inventory = giveItems(world.inventory, "I139", 1, ["pack"])!;
    const [school] = terrainFor(world.seed).layout.schools.filter((s) => s.item === "I295");
    teleport(world, school!.x, school!.y);
    expect(diveFocus(world.dive, world.inventory)?.kind).toBe("net");
    const events = hold(world, { interact: true }, 1);
    expect(events).toContainEqual({ type: "fish_netted", item: "I295" });
    expect(countItem(world.inventory, "I295", "pack")).toBe(1);
    expect(diveFocus(world.dive, world.inventory)?.kind).not.toBe("net");
    const [ray] = terrainFor(world.seed).layout.schools.filter((s) => s.item === "I309");
    teleport(world, ray!.x, ray!.y);
    expect(diveFocus(world.dive, world.inventory)?.kind).not.toBe("net");
  });
});
