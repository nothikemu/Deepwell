/**
 * The M5 gate: trouble with a way out. Flooding with the power gone, a sealed fire, evacuation
 * with the route taken away, a rescue cut off, a week of squalls, wear, a rival and an animal.
 */
import { describe, expect, it } from "vitest";
import { recipeFor } from "../../../src/content/recipes";
import { residentOf, rowSub } from "../../../src/sim/crew/state";
import { TILE_SUB } from "../../../src/core/units";
import { centreCell, gearOf } from "../../../src/sim/dive/dive";
import { terrainFor } from "../../../src/sim/dive/terrain";
import {
  collapse,
  ignite,
  openBreach,
  scheduleStorm,
  sendRival,
  wearTool,
} from "../../../src/sim/hazard/events";
import { stagesOf } from "../../../src/sim/hazard/log";
import { countItem, giveItems } from "../../../src/sim/inventory/inventory";
import { spawnMotion } from "../../../src/sim/motion/motion";
import { audit } from "../../../src/sim/station/audit";
import { supplyFor } from "../../../src/sim/station/step";
import {
  applyCommand,
  createWorld,
  IDLE_INPUT,
  stepWorld,
  type World,
  type WorldEvent,
} from "../../../src/sim/world";

const TICKS = 45;
const run = (world: World, minutes: number): WorldEvent[] => {
  const events: WorldEvent[] = [];
  for (let t = 0; t < minutes * TICKS; t += 1) events.push(...stepWorld(world, IDLE_INPUT));
  return events;
};
const until = (world: World, done: () => boolean, limit: number) => {
  for (let m = 0; m < limit; m += 1) {
    if (done()) return true;
    run(world, 1);
  }
  return done();
};
const stand = (world: World, column: number, floorRow: number) => {
  world.motion = spawnMotion(column, floorRow);
};
const press = (world: World, target: string) =>
  stepWorld(world, { ...IDLE_INPUT, interact: true, interactTarget: target });
const give = (world: World, item: string, count = 1) => {
  world.inventory = giveItems(world.inventory, item as "I445", count, ["pack"])!;
};
/** Each incident must tell its story in order. */
const inOrder = (world: World, key: string) => {
  const stages = stagesOf(world.hazards, key);
  expect(stages[0]).toBe("cause");
  expect(stages.at(-1)).toBe("recovery");
  const rank = { cause: 0, warning: 1, decision: 2, recovery: 3 };
  expect(stages.map((s) => rank[s])).toEqual([...stages].map((s) => rank[s]).sort((a, b) => a - b));
  expect(stages).toContain("warning");
  expect(stages).toContain("decision");
};
const put = (
  world: World,
  id: "mara" | "kit" | "ivo" | "sal" | "noor",
  column: number,
  row: number,
) => {
  const r = residentOf(world.crew, id);
  r.x = Math.round((column + 0.5) * TILE_SUB);
  r.y = rowSub(row);
  r.task = null;
  r.route = [];
  world.crew.leases = world.crew.leases.filter((l) => l.owner !== id);
  return r;
};

describe("flooding and power loss together", () => {
  it("drowns the bank, and a patch plus bailing brings the power back", { timeout: 60_000 }, () => {
    const world = createWorld();
    run(world, 60);
    openBreach(world, "seam.works");
    const swamped = () => world.station.disabled.includes("bank.works");
    expect(until(world, swamped, 240)).toBe(true);
    expect(supplyFor(world.station, "lamp.habitation")).toBe(0);
    expect(audit(world.station)).toEqual([]);

    give(world, "I445");
    stand(world, 22, 30);
    press(world, "breach.seam.works");
    run(world, 6);
    expect(world.station.breaches).toHaveLength(0);
    // Whoever is free helps bail; the books still balance and the bank dries out.
    expect(until(world, () => !swamped(), 360)).toBe(true);
    expect(supplyFor(world.station, "lamp.habitation")).toBeGreaterThan(0);
    expect(until(world, () => !world.hazards.open["breach:seam.works"], 360)).toBe(true);
    inOrder(world, "breach:seam.works");
    expect(audit(world.station)).toEqual([]);
  });
});

describe("a compartment fire", () => {
  it("dies when the bay is sealed, and the bay can be opened again", { timeout: 60_000 }, () => {
    const world = createWorld();
    run(world, 30);
    ignite(world, "crates.aft");
    stand(world, 56, 30);
    press(world, "door.aft");
    press(world, "door.aft");
    expect(world.station.sealed["door.aft"]).toBe(true);
    expect(until(world, () => world.station.fires.length === 0, 600)).toBe(true);
    expect(audit(world.station)).toEqual([]);
    press(world, "door.aft");
    expect(world.station.sealed["door.aft"]).toBe(false);
    run(world, 2);
    inOrder(world, "fire:crates.aft");
  });

  it("can be beaten out by hand", { timeout: 60_000 }, () => {
    const world = createWorld();
    run(world, 30);
    ignite(world, "bench");
    stand(world, 45, 30);
    press(world, "fire.bench");
    run(world, 8);
    expect(world.station.fires).toHaveLength(0);
    inOrder(world, "fire:bench");
  });
});

describe("evacuation", () => {
  it("takes another way when the first is cut", { timeout: 60_000 }, () => {
    const world = createWorld();
    run(world, 180);
    const mara = put(world, "mara", 20, 16);
    applyCommand(world, { kind: "muster", on: true });
    run(world, 1);
    expect(mara.task?.kind).toBe("muster");
    expect(mara.route.some((l) => l.kind === "climb" && l.ladder === "main")).toBe(true);
    ignite(world, "hooks");
    run(world, 1);
    expect(mara.route.some((l) => l.kind === "climb" && l.ladder === "main")).toBe(false);
    expect(until(world, () => mara.route.length === 0, 30)).toBe(true);
    expect(Math.floor(mara.y / TILE_SUB)).toBe(23);
  });
});

describe("a collapse and a rescue", () => {
  it("waits while every way is cut, then brings them to bed", { timeout: 60_000 }, () => {
    const world = createWorld();
    run(world, 180);
    const kit = put(world, "kit", 24, 30);
    // Everyone else is up on the weather deck, on the wrong side of both fires.
    for (const id of ["mara", "ivo", "sal", "noor"] as const) put(world, id, 20, 16);
    collapse(world, "kit");
    ignite(world, "hooks");
    ignite(world, "locker");
    run(world, 5);
    expect(kit.hurt).not.toBeNull();
    expect(world.crew.residents.some((r) => r.task?.kind === "rescue" && r.route.length)).toBe(
      false,
    );
    world.station.fires = [];
    expect(until(world, () => kit.hurt === null, 90)).toBe(true);
    expect(until(world, () => kit.task?.kind === "sleep", 90)).toBe(true);
    expect(until(world, () => !world.hazards.open["collapse:kit"], 600)).toBe(true);
    inOrder(world, "collapse:kit");
  });
});

describe("storms", () => {
  it(
    "are warned ahead, close the dive gate and leave something to fix",
    { timeout: 60_000 },
    () => {
      const world = createWorld();
      run(world, 30);
      scheduleStorm(world, { inMinutes: 100, minutes: 120, damage: "seam.aft" });
      run(world, 20);
      expect(stagesOf(world.hazards, world.hazards.storm!.key)).toContain("warning");
      run(world, 90);
      stand(world, 66, 36);
      expect(applyCommand(world, { kind: "dive" })).toMatchObject({ ok: false, reason: "storm" });
      expect(until(world, () => world.hazards.storm === null, 300)).toBe(true);
      expect(world.station.breaches.map((b) => b.id)).toContain("seam.aft");
      expect(applyCommand(world, { kind: "dive" }).ok).toBe(true);
    },
  );

  it("can be ridden out while you're being hauled home", { timeout: 60_000 }, () => {
    const world = createWorld();
    stand(world, 66, 36);
    expect(applyCommand(world, { kind: "dive" }).ok).toBe(true);
    scheduleStorm(world, { inMinutes: 10, minutes: 120, damage: "seam.works" });
    run(world, 30);
    const events = applyCommand(world, { kind: "rescue" }).events;
    expect(events.map((e) => e.type)).toContain("rescued");
    expect(world.place).toBe("rig");
    expect(world.station.breaches).toHaveLength(1);
    expect(audit(world.station)).toEqual([]);
  });

  it("can be lived through for days with the aft bay shut", { timeout: 240_000 }, () => {
    const world = createWorld();
    stand(world, 56, 30);
    press(world, "door.aft");
    press(world, "door.aft");
    for (let day = 0; day < 4; day += 1) {
      scheduleStorm(world, {
        inMinutes: 300,
        minutes: 180,
        damage: day % 2 ? "surge" : "seam.hab",
      });
      stand(world, 30, 16);
      for (let h = 0; h < 24; h += 1) {
        run(world, 60);
        expect(audit(world.station)).toEqual([]);
        // Anyone could have done this: patch, mend and put out whatever turns up.
        for (const breach of world.station.breaches) {
          give(world, "I445");
          stand(world, breach.x, breach.y + 1);
          press(world, `breach.${breach.id}`);
          run(world, 8);
        }
        for (const s of world.station.segments.filter((s) => s.state === "broken" && s.x !== 55)) {
          give(world, "I062");
          applyCommand(world, { kind: "repair", segment: s.id });
          stand(world, s.x, s.y > 23 ? 30 : 23);
          run(world, 8);
        }
      }
    }
    for (const r of world.crew.residents) expect(r.hurt).toBeNull();
    expect(world.station.fires).toHaveLength(0);
    expect(world.station.breaches).toHaveLength(0);
  });
});

describe("wear", () => {
  it("warns before a fan stops, and a service brings it back", { timeout: 60_000 }, () => {
    const world = createWorld();
    world.station.segments.find((s) => s.x === 55 && s.medium === "bus")!.state = "intact";
    world.station.condition["fan.aft"] = 30_020;
    const events = run(world, 30);
    expect(events.some((e) => e.type === "alarm" && e.key === "wear:fan.aft")).toBe(true);
    world.station.condition["fan.aft"] = 0;
    run(world, 2);
    const fan = world.station.devices.find((d) => d.id === "fan.aft");
    expect(fan?.kind === "fan" && fan.powered).toBe(false);
    give(world, "I063");
    applyCommand(world, { kind: "service", device: "fan.aft" });
    stand(world, 72, 30);
    run(world, 8);
    expect(world.station.condition["fan.aft"]).toBeGreaterThan(30_000);
  });

  it("breaks a worn drill and leaves the loan pick to work with", () => {
    const world = createWorld();
    give(world, "I136");
    expect(gearOf(world.inventory).drill).toBe(1);
    let events: WorldEvent[] = [];
    for (let i = 0; i < 400 && countItem(world.inventory, "I136", "pack"); i += 1) {
      events = wearTool(world, "I136");
    }
    expect(events.some((e) => e.type === "tool_broken")).toBe(true);
    expect(countItem(world.inventory, "I136", "pack")).toBe(0);
    expect(gearOf(world.inventory).pick).toBe(1);
    expect(recipeFor("I136")).toBeDefined();
  });
});

describe("a rival crew", () => {
  it("takes only what was never yours and leaves", { timeout: 60_000 }, () => {
    const world = createWorld();
    run(world, 30);
    const pack = JSON.stringify(world.inventory.containers.pack);
    sendRival(world, 1);
    expect(world.hazards.rival).not.toBeNull();
    expect(until(world, () => world.hazards.rival === null, 1440)).toBe(true);
    expect(JSON.stringify(world.inventory.containers.pack)).toBe(pack);
    inOrder(world, "rival:1");
  });
});

describe("the warden crab", () => {
  /** A dive with the diver a few cells from the nest. */
  const near = (setup: (world: World) => void) => {
    const world = createWorld();
    stand(world, 66, 36);
    applyCommand(world, { kind: "dive" });
    setup(world);
    const nest = terrainFor(world.seed).layout.nest;
    const d = world.dive.diver!;
    d.x = (nest.x + 4) * TILE_SUB + TILE_SUB / 2;
    d.y = nest.y * TILE_SUB + TILE_SUB / 2;
    const events: WorldEvent[] = [];
    for (let i = 0; i < 300; i += 1) events.push(...stepWorld(world, IDLE_INPUT));
    return { world, events };
  };

  it("warns before it lunges at a lit lamp", () => {
    const { events } = near((w) => (w.devices.handLamp = true));
    const types = events.map((e) => e.type);
    expect(types).toContain("creature_warning");
    expect(types.indexOf("creature_warning")).toBeLessThan(
      types.includes("creature_hit") ? types.indexOf("creature_hit") : Infinity,
    );
  });

  it("leaves a dark diver alone", () => {
    const { events, world } = near((w) => (w.devices.handLamp = false));
    expect(events.map((e) => e.type)).not.toContain("creature_warning");
    expect(centreCell(world.dive.diver!)[1]).toBe(terrainFor(world.seed).layout.nest.y);
  });

  it("sleeps through slack water", () => {
    const { events } = near((w) => {
      w.devices.handLamp = true;
      // Ninety minutes of running tide, then ninety of slack.
      w.station.step = 95 * 5;
    });
    expect(events.map((e) => e.type)).not.toContain("creature_warning");
  });

  it("goes after bait instead", () => {
    const { world } = near((w) => {
      w.devices.handLamp = false;
      w.inventory = giveItems(w.inventory, "I295", 1, ["pack"])!;
    });
    stepWorld(world, { ...IDLE_INPUT, interact: true });
    expect(countItem(world.inventory, "I295", "pack")).toBe(0);
    world.devices.handLamp = true;
    const events: WorldEvent[] = [];
    for (let i = 0; i < 300; i += 1) events.push(...stepWorld(world, IDLE_INPUT));
    expect(events.map((e) => e.type)).not.toContain("creature_warning");
  });
});

describe("difficulty", () => {
  it("lets a breach in more slowly in harbor than in blackwater", () => {
    const water = (level: "harbor" | "blackwater") => {
      const world = createWorld();
      applyCommand(world, { kind: "assist", level });
      openBreach(world, "seam.works");
      run(world, 20);
      return world.station.ledger.waterSea;
    };
    expect(water("harbor")).toBeLessThan(water("blackwater"));
  });

  it("keeps your salvage through a harbor rescue", () => {
    const world = createWorld();
    applyCommand(world, { kind: "assist", level: "harbor" });
    stand(world, 66, 36);
    applyCommand(world, { kind: "dive" });
    give(world, "I001");
    world.dive.diver!.haul = [{ item: "I001", count: 1 }];
    applyCommand(world, { kind: "rescue" });
    expect(countItem(world.inventory, "I001", "pack")).toBe(1);
    expect(world.dive.caches).toHaveLength(0);
  });
});
