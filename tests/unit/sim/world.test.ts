import { describe, expect, it } from "vitest";
import { countItem } from "../../../src/sim/inventory/inventory";
import { audit } from "../../../src/sim/station/audit";
import { spawnMotion } from "../../../src/sim/motion/motion";
import {
  applyCommand,
  createWorld,
  IDLE_INPUT,
  standingInWater,
  stepWorld,
  type World,
} from "../../../src/sim/world";

describe("each dawn", () => {
  it("leaves salvage in the strainer and rain in the cask", () => {
    const world = createWorld();
    const cask = world.station.devices.find((d) => d.id === "cask.works");
    if (cask?.kind !== "tank") throw new Error("no cask");
    cask.amount = 100;
    world.station.ledger.baseline.water -= 2900;
    world.calendar.advanceTo(299);
    const before = countItem(world.inventory, "I001", "strainer");
    const events = [];
    for (let i = 0; i < 90; i += 1) events.push(...stepWorld(world, IDLE_INPUT));
    expect(events.some((e) => e.type === "salvage_caught")).toBe(true);
    const caught = ["I001", "I002", "I003", "I004", "I005", "I006"].reduce(
      (n, id) => n + countItem(world.inventory, id as "I001", "strainer"),
      0,
    );
    expect(caught).toBe(2 + before);
    expect(world.station.ledger.waterRain).toBe(600);
    expect(audit(world.station)).toEqual([]);
  });
});

describe("deep water", () => {
  it("is noticed under the figure's feet", () => {
    const world = createWorld();
    expect(standingInWater(world)).toBe(false);
    world.station.water[15 * 96 + 31] = 500;
    expect(standingInWater(world)).toBe(true);
  });
});

describe("tuning the automation", () => {
  const at = (column: number) => {
    const world = createWorld();
    world.motion = spawnMotion(column, 30);
    return world;
  };
  const gauge = (world: World) => world.station.devices.find((d) => d.id === "gauge.aft")!;

  it("changes the gauge's thresholds from beside it, keeping them in order", () => {
    const world = at(63);
    expect(
      applyCommand(world, { kind: "setRule", device: "gauge.aft", low: 20, high: 40 }).ok,
    ).toBe(true);
    expect(gauge(world)).toMatchObject({ rule: { low: 20, high: 40, wants: "high" } });
    applyCommand(world, { kind: "setRule", device: "gauge.aft", low: 90, high: 40 });
    // The rest level is held just under the run level.
    expect(gauge(world)).toMatchObject({ rule: { low: 39, high: 40 } });
    expect(
      applyCommand(at(31), { kind: "setRule", device: "gauge.aft", low: 5, high: 10 }).ok,
    ).toBe(false);
  });

  it("sets how long a fan waits before it obeys", () => {
    const world = at(72);
    expect(applyCommand(world, { kind: "setDelay", device: "fan.aft", delay: 25 }).ok).toBe(true);
    const fan = world.station.devices.find((d) => d.id === "fan.aft")!;
    expect(fan).toMatchObject({ controller: { delay: 25 } });
  });
});
