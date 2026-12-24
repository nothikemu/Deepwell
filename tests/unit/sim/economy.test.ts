import { describe, expect, it } from "vitest";
import type { ItemId } from "../../../src/content/items";
import { countItem, giveItems } from "../../../src/sim/inventory/inventory";
import { spawnMotion } from "../../../src/sim/motion/motion";
import { inspect } from "../../../src/sim/station/inspect";
import { createDevice } from "../../../src/sim/station/state";
import {
  applyCommand,
  createWorld,
  IDLE_INPUT,
  stepWorld,
  type World,
} from "../../../src/sim/world";

const run = (world: World, ticks: number) => {
  for (let i = 0; i < ticks; i += 1) stepWorld(world, IDLE_INPUT);
};
const give = (world: World, item: ItemId, count: number) => {
  world.inventory = giveItems(world.inventory, item, count, ["pack"])!;
};
const bank = (world: World) => world.station.devices.find((d) => d.id === "bank.works")!;
/**
 * The earlier repair: the kiln and the tide wheel sit beyond the broken cable. The crew are stood
 * down and the tank emptied so only the thing under test draws power.
 */
const mended = () => {
  const world = createWorld();
  for (const job of Object.keys(world.crew.priorities) as (keyof typeof world.crew.priorities)[]) {
    world.crew.priorities[job] = 0;
  }
  world.crew.tank.fish = [];
  for (const segment of world.station.segments)
    if (segment.state === "broken") segment.state = "intact";
  return world;
};
/** One bank moves six units a minute; the kiln draws eight. A second, tapped off the bus. */
const withSecondBank = () => {
  const world = mended();
  const tap = world.station.segments.find((s) => s.medium === "bus" && s.x === 30 && s.y === 27)!;
  Object.assign(tap, { shape: "junction", rotation: 2 });
  const second = createDevice({ kind: "bank", id: "bank.second", x: 30, y: 28, charge: 600 });
  world.station.devices.push(second);
  return world;
};

describe("salvage that changes the rig", () => {
  it("fires sea iron in the powered kiln, and only while someone stays by it", () => {
    const world = withSecondBank();
    give(world, "I013", 2);
    world.motion = spawnMotion(73, 16);
    expect(applyCommand(world, { kind: "craft", station: "kiln", output: "I073" }).ok).toBe(true);
    run(world, 200);
    const partly = world.station.crafting.kiln!.progress;
    expect(partly).toBeGreaterThan(0);
    world.motion = spawnMotion(40, 16);
    run(world, 300);
    expect(world.station.crafting.kiln!.progress).toBe(partly);
    world.motion = spawnMotion(73, 16);
    run(world, 900);
    expect(world.station.crafting.kiln).toBeNull();
    expect(countItem(world.inventory, "I073", "pack")).toBe(1);
  });

  it("cannot run the kiln from one bank alone, and says why", () => {
    const world = mended();
    give(world, "I013", 2);
    world.motion = spawnMotion(73, 16);
    applyCommand(world, { kind: "craft", station: "kiln", output: "I073" });
    run(world, 200);
    expect(world.station.crafting.kiln!.progress).toBe(0);
    expect(inspect(world.station, "kiln.deck")).toMatchObject({
      status: "Short of supply",
      reason: "It draws 8 units a minute; what is joined to it gives 6.",
    });
  });

  it("holds the kiln job when there is no power", () => {
    const world = withSecondBank();
    for (const d of world.station.devices) if (d.kind === "bank") d.charge = 0;
    give(world, "I013", 2);
    world.motion = spawnMotion(73, 16);
    applyCommand(world, { kind: "craft", station: "kiln", output: "I073" });
    run(world, 200);
    expect(world.station.crafting.kiln!.progress).toBe(0);
  });

  it("hangs a tide wheel at the landing that feeds the banks on the running tide", () => {
    const world = mended();
    give(world, "I172", 1);
    world.motion = spawnMotion(81, 36);
    stepWorld(world, { ...IDLE_INPUT, interact: true });
    expect(world.station.orders).toHaveLength(1);
    run(world, 200);
    expect(world.station.devices.some((d) => d.kind === "tide")).toBe(true);
    expect(countItem(world.inventory, "I172", "pack")).toBe(0);
    const before = bank(world);
    const charge = before.kind === "bank" ? before.charge : 0;
    const generated = world.station.ledger.powerGenerated;
    run(world, 450);
    expect(world.station.ledger.powerGenerated).toBeGreaterThan(generated);
    const after = bank(world);
    expect(after.kind === "bank" && after.charge).toBeGreaterThan(charge);
  });
});
