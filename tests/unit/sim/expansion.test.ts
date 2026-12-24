/** Growing the decks, shifting a machine while wet, and keeping a name and a keepsake. */
import { describe, expect, it } from "vitest";
import { TILE_SUB } from "../../../src/core/units";
import { SaveManager } from "../../../src/app/Saves";
import { MemoryBackend } from "../../../src/platform/saves/memory";
import { openBreach } from "../../../src/sim/hazard/events";
import { countItem, giveItems } from "../../../src/sim/inventory/inventory";
import { spawnMotion } from "../../../src/sim/motion/motion";
import { audit } from "../../../src/sim/station/audit";
import {
  applyCommand,
  createWorld,
  IDLE_INPUT,
  stepWorld,
  type World,
  type WorldCommand,
} from "../../../src/sim/world";

const send = (world: World, command: WorldCommand) => applyCommand(world, command);
const run = (world: World, ticks: number, input = IDLE_INPUT) => {
  for (let i = 0; i < ticks; i += 1) stepWorld(world, input);
};
const give = (world: World, item: string, count = 1) => {
  world.inventory = giveItems(world.inventory, item as "I366", count, ["pack"])!;
};
const stand = (world: World, column: number, row: number) => {
  world.motion = spawnMotion(column, row);
};

describe("building on", () => {
  it("refuses places with no room, no support or no open sky", () => {
    const world = createWorld();
    give(world, "I366", 5);
    const extend = (column: number, row = 16, module: "span" | "frame" = "span") =>
      send(world, { kind: "extend", module, row, column });
    expect(extend(20)).toMatchObject({ ok: false, reason: "occupied" });
    expect(extend(2)).toMatchObject({ ok: false, reason: "unsupported" });
    expect(extend(18, 23)).toMatchObject({ ok: false, reason: "cannot_build" });
    expect(extend(9).ok).toBe(true);
  });

  it("lets a span be raised, walked on and taken down again", () => {
    const world = createWorld();
    give(world, "I366", 1);
    expect(send(world, { kind: "extend", module: "span", row: 16, column: 9 }).ok).toBe(true);
    expect(world.grid.isSolid(10, 16)).toBe(false);
    stand(world, 12, 16);
    run(world, 320);
    expect(world.grid.isSolid(10, 16)).toBe(true);
    expect(countItem(world.inventory, "I366", "pack")).toBe(0);
    const id = world.station.modules[0]!.id;
    run(world, 30, { ...IDLE_INPUT, left: true });
    expect(world.motion.x / TILE_SUB).toBeLessThan(12);
    expect(send(world, { kind: "removeModule", id })).toMatchObject({ ok: false });
    stand(world, 20, 16);
    expect(send(world, { kind: "removeModule", id }).ok).toBe(true);
    expect(world.grid.isSolid(10, 16)).toBe(false);
    expect(countItem(world.inventory, "I366", "pack")).toBe(1);
  });

  it("needs a frame to reach further out", () => {
    const world = createWorld();
    give(world, "I366", 3);
    give(world, "I365", 1);
    const build = (column: number, module: "span" | "frame") => {
      const result = send(world, { kind: "extend", module, row: 16, column });
      if (result.ok) {
        stand(world, column + 3, 16);
        run(world, 460);
      }
      return result;
    };
    expect(build(9, "span").ok).toBe(true);
    expect(build(6, "span").ok).toBe(true);
    expect(build(3, "span")).toMatchObject({ ok: false, reason: "unsupported" });
    expect(build(3, "frame").ok).toBe(true);
    expect(world.grid.isSolid(3, 16)).toBe(true);
  });
});

describe("shifting a machine", () => {
  it("moves the bank while the room is flooding and the lamp is lit, losing nothing", () => {
    const world = createWorld();
    world.devices = { ...world.devices, lamp: true };
    openBreach(world, "seam.works");
    run(world, 45 * 30);
    const charge = () =>
      world.station.devices.reduce((n, d) => n + (d.kind === "bank" ? d.charge : 0), 0);
    expect(send(world, { kind: "shift", device: "bank.works", x: 28, y: 28 })).toMatchObject({
      ok: false,
      reason: "occupied",
    });
    expect(send(world, { kind: "shift", device: "bank.works", x: 36, y: 28 }).ok).toBe(true);
    const before = charge();
    stand(world, 37, 30);
    run(world, 250);
    const bank = world.station.devices.find((d) => d.id === "bank.works")!;
    expect([bank.x, bank.y]).toEqual([36, 28]);
    expect(charge()).toBeGreaterThan(before - 2000);
    expect(audit(world.station)).toEqual([]);
  });
});

describe("a name and a keepsake", () => {
  it("survive saving, export and import, and a rescue", async () => {
    const world = createWorld();
    expect(send(world, { kind: "rename", name: "  The Long Light  " }).ok).toBe(true);
    expect(send(world, { kind: "rename", name: "\u0007" })).toMatchObject({ ok: false });
    give(world, "I569");
    stand(world, 31, 16);
    expect(send(world, { kind: "decorate", item: "I569" }).ok).toBe(true);
    expect(send(world, { kind: "decorate", item: "I121" })).toMatchObject({ ok: false });
    const saves = new SaveManager(
      new MemoryBackend(),
      () => "now",
      () => "w",
    );
    await saves.save("slot.1", world);
    const text = (await saves.export("slot.1"))!;
    expect((await saves.import(text, "slot.2")).ok).toBe(true);
    const loaded = await saves.load("slot.2");
    if (!loaded.ok) throw new Error(loaded.reason);
    const copy = loaded.world;
    expect(copy.name).toBe("The Long Light");
    expect(copy.decor).toEqual([expect.objectContaining({ item: "I569", column: 31, row: 16 })]);
    stand(copy, 66, 36);
    send(copy, { kind: "dive" });
    send(copy, { kind: "rescue" });
    expect(copy.name).toBe("The Long Light");
    expect(copy.decor).toHaveLength(1);
    stand(copy, 31, 16);
    expect(send(copy, { kind: "takeDown", id: copy.decor[0]!.id }).ok).toBe(true);
    expect(countItem(copy.inventory, "I569", "pack")).toBe(1);
  });
});
