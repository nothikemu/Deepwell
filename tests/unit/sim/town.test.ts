/**
 * The M6 gate: midnight at sea, a full pack at the stall, a missed market day, a delivery at
 * closing, a reload mid conversation, the way home with empty pockets and a festival seen from home.
 */
import { describe, expect, it } from "vitest";
import { ITEMS, getItem } from "../../../src/content/items";
import { RECIPES } from "../../../src/content/recipes";
import { FESTIVALS, PEOPLE } from "../../../src/content/town";
import { countItem, giveItems } from "../../../src/sim/inventory/inventory";
import { spawnMotion } from "../../../src/sim/motion/motion";
import { audit } from "../../../src/sim/station/audit";
import { buyPrice, sellPrice } from "../../../src/sim/town/prices";
import { offers, services, stampOf } from "../../../src/sim/town/shop";
import { horizonLights } from "../../../src/sim/town/festivals";
import { heartsOf } from "../../../src/sim/town/people";
import { CalendarClock } from "../../../src/sim/calendar";
import { clockOf } from "../../../src/sim/crew/planner";
import { scheduleStorm } from "../../../src/sim/hazard/events";
import {
  applyCommand,
  createWorld,
  IDLE_INPUT,
  stepWorld,
  type World,
  type WorldCommand,
  type WorldEvent,
} from "../../../src/sim/world";

const step = (world: World, ticks: number) => {
  const events: WorldEvent[] = [];
  for (let i = 0; i < ticks; i += 1) events.push(...stepWorld(world, IDLE_INPUT));
  return events;
};
const send = (world: World, command: WorldCommand) => applyCommand(world, command);
/** Jump the calendar to a day and time without running the station. */
const at = (world: World, day: number, hour: number, minute = 0) => {
  (world as { calendar: CalendarClock }).calendar = new CalendarClock({
    day,
    minute: hour * 60 + minute,
  });
};
const atGate = (world: World) => {
  world.motion = spawnMotion(86, 36);
};
const voyage = (world: World) => {
  for (let i = 0; i < 400 && world.place === "boat"; i += 1) {
    step(world, 1);
    if (world.town.voyage?.held) send(world, { kind: "voyage", choice: "carry" });
  }
};
/** Stand on the town quay beside whoever. */
const inTown = (world: World, column = 7, row = 30) => {
  world.place = "town";
  world.motion = spawnMotion(column, row);
};
const give = (world: World, item: string, count = 1) => {
  world.inventory = giveItems(world.inventory, item as "I265", count, ["pack"])!;
};
const fill = (world: World) => {
  for (let i = 0; i < 20; i += 1) {
    const next = giveItems(world.inventory, "I151", 1, ["pack"]);
    if (next) world.inventory = next;
  }
};

describe("the crossing", () => {
  it("runs past midnight with the rig kept going", { timeout: 60_000 }, () => {
    const world = createWorld();
    at(world, 1, 23);
    atGate(world);
    expect(send(world, { kind: "sail" }).ok).toBe(true);
    expect(world.place).toBe("boat");
    voyage(world);
    expect(world.place).toBe("town");
    expect(clockOf(world)).toMatchObject({ day: 2 });
    expect(clockOf(world).minute).toBeGreaterThanOrEqual(30);
    expect(audit(world.station)).toEqual([]);
    expect(world.crew.residents.some((r) => r.task)).toBe(true);
  });

  it("holds for bad news and can turn back", { timeout: 60_000 }, () => {
    const world = createWorld();
    atGate(world);
    scheduleStorm(world, { inMinutes: 10, minutes: 200, damage: "seam.works" });
    send(world, { kind: "sail" });
    for (let i = 0; i < 200 && !world.town.voyage?.held; i += 1) step(world, 1);
    expect(world.town.voyage?.held).toContain("Water is coming in");
    expect(send(world, { kind: "voyage", choice: "back" }).ok).toBe(true);
    voyage(world);
    expect(world.place).toBe("rig");
  });

  it("carries a muster over a working radio, and only then", () => {
    const world = createWorld();
    atGate(world);
    send(world, { kind: "sail" });
    expect(send(world, { kind: "muster", on: true }).ok).toBe(true);
    expect(world.crew.muster).toBe(true);
    for (const d of world.station.devices) if (d.kind === "bank") d.charge = 0;
    expect(send(world, { kind: "muster", on: false })).toMatchObject({ ok: false });
  });

  it("won't sail in a squall", () => {
    const world = createWorld();
    atGate(world);
    world.hazards.storm = {
      key: "storm:1",
      from: 0,
      to: 1_000_000,
      damage: "none",
      warned: true,
      blowing: true,
      struck: true,
    };
    expect(send(world, { kind: "sail" })).toMatchObject({ ok: false, reason: "storm" });
  });

  it("brings you home with empty pockets", () => {
    const world = createWorld();
    inTown(world, 5);
    world.town.chits = 0;
    at(world, 1, 12);
    expect(send(world, { kind: "sail" }).ok).toBe(true);
    voyage(world);
    expect(world.place).toBe("rig");
    expect(world.motion.y / 57600).toBe(36);
  });

  it("makes you sleep in the shed if you miss the last boat", () => {
    const world = createWorld();
    at(world, 1, 22);
    inTown(world, 5);
    expect(send(world, { kind: "sail" })).toMatchObject({ ok: false, reason: "too_late" });
    world.motion = spawnMotion(16, 30);
    expect(send(world, { kind: "shed" }).ok).toBe(true);
    expect(clockOf(world)).toMatchObject({ day: 2, minute: 6 * 60 });
    world.motion = spawnMotion(5, 30);
    expect(send(world, { kind: "sail" }).ok).toBe(true);
  });
});

describe("trade", () => {
  it("moves exact chits and goods, both ways", () => {
    const world = createWorld();
    inTown(world, 9);
    at(world, 1, 10);
    world.town.chits = 20;
    const stamp = stampOf(world);
    expect(send(world, { kind: "buy", person: "tavi", item: "I569", stamp }).ok).toBe(true);
    expect(world.town.chits).toBe(14);
    expect(countItem(world.inventory, "I569", "pack")).toBe(1);
    expect(send(world, { kind: "sell", item: "I569", count: 1, stamp }).ok).toBe(true);
    expect(world.town.chits).toBe(14 + sellPrice("I569", 1));
    expect(countItem(world.inventory, "I569", "pack")).toBe(0);
    expect(send(world, { kind: "sell", item: "I121", count: 1, stamp })).toMatchObject({
      ok: false,
      reason: "bound",
    });
  });

  it("takes no money when the pack is full", () => {
    const world = createWorld();
    inTown(world, 9);
    at(world, 1, 10);
    world.town.chits = 50;
    fill(world);
    expect(
      send(world, { kind: "buy", person: "tavi", item: "I569", stamp: stampOf(world) }),
    ).toMatchObject({ ok: false, reason: "no_room" });
    expect(world.town.chits).toBe(50);
  });

  it("refreshes a stale quote before any money moves", () => {
    const world = createWorld();
    inTown(world, 9);
    at(world, 1, 11, 59);
    world.town.chits = 50;
    const stamp = stampOf(world);
    at(world, 1, 12, 1);
    world.motion = spawnMotion(14, 30);
    expect(send(world, { kind: "buy", person: "tavi", item: "I569", stamp })).toMatchObject({
      ok: false,
      reason: "stale",
    });
    expect(world.town.chits).toBe(50);
  });

  it("keeps the market day shelf to market days", () => {
    const world = createWorld();
    at(world, 2, 10);
    expect(offers(world, "tavi").map((o) => o.item)).not.toContain("I571");
    at(world, 3, 10);
    expect(offers(world, "tavi").map((o) => o.item)).toContain("I571");
    at(world, 4, 10);
    expect(offers(world, "tavi").map((o) => o.item)).toContain("I569");
  });

  it("never pays more for something than it charges", () => {
    for (const item of ITEMS) {
      if (item.bound || !sellPrice(item.id, 1)) continue;
      for (const factor of [0.8, 1, 1.25]) {
        expect(sellPrice(item.id, factor), item.name).toBeLessThan(buyPrice(item.id, factor));
      }
    }
  });

  it("has no loop that turns bought parts into profit", () => {
    const sold = new Set<string>();
    for (const person of PEOPLE) for (const item of person.goods) sold.add(item);
    for (const item of ["I061", "I062", "I063", "I113", "I445"]) sold.add(item);
    for (const recipe of RECIPES) {
      if (!recipe.inputs.every(([id]) => sold.has(id))) continue;
      const cost = recipe.inputs.reduce((sum, [id, n]) => sum + buyPrice(id, 0.8) * n, 0);
      expect(sellPrice(recipe.output, 1.25), getItem(recipe.output).name).toBeLessThanOrEqual(cost);
    }
  });

  it("lists every service and when to find it", () => {
    const world = createWorld();
    const list = services(world);
    expect(list.map((s) => s.person).sort()).toEqual(PEOPLE.map((p) => p.id).sort());
    for (const s of list) expect(s.when).not.toBe("");
  });
});

describe("requests and people", () => {
  it("takes a delivery right up to closing and not after", () => {
    const world = createWorld();
    inTown(world, 36);
    at(world, 1, 9);
    expect(send(world, { kind: "accept", request: "supper" }).ok).toBe(true);
    give(world, "I265", 3);
    at(world, 1, 17, 59);
    expect(send(world, { kind: "deliver", request: "supper" }).ok).toBe(true);
    expect(world.town.requests.supper!.status).toBe("done");

    const late = createWorld();
    inTown(late, 36);
    at(late, 1, 9);
    send(late, { kind: "accept", request: "supper" });
    give(late, "I265", 3);
    at(late, 1, 18, 0);
    expect(send(late, { kind: "deliver", request: "supper" })).toMatchObject({
      ok: false,
      reason: "closed",
    });
    at(late, 2, 8);
    expect(send(late, { kind: "deliver", request: "supper" }).ok).toBe(true);
  });

  it("accepts part shares for the store and remembers them", () => {
    const world = createWorld();
    inTown(world, 36);
    at(world, 1, 9);
    send(world, { kind: "accept", request: "stores" });
    give(world, "I269", 2);
    send(world, { kind: "deliver", request: "stores" });
    expect(world.town.requests.stores).toMatchObject({ status: "open", given: 2 });
    give(world, "I265", 3);
    send(world, { kind: "deliver", request: "stores" });
    expect(world.town.requests.stores!.status).toBe("done");
    expect(world.town.ledger.length).toBeGreaterThan(0);
  });

  it("keeps a conversation through a reload and counts it once", () => {
    const world = createWorld();
    inTown(world, 9);
    at(world, 1, 9);
    world.town.trust.tavi = 200;
    send(world, { kind: "talk", person: "tavi" });
    expect(world.town.scene).toMatchObject({ who: "tavi", line: 0 });
    send(world, { kind: "sceneNext" });
    // A reload keeps only what the world saved.
    world.town = JSON.parse(JSON.stringify(world.town)) as World["town"];
    expect(world.town.scene).toMatchObject({ who: "tavi", line: 1 });
    send(world, { kind: "sceneNext" });
    send(world, { kind: "sceneNext" });
    const trust = world.town.trust.tavi;
    expect(send(world, { kind: "sceneChoose", option: "keep" }).ok).toBe(true);
    expect(world.town.scene).toBeNull();
    expect(world.town.choices["tavi.2"]).toBe("keep");
    send(world, { kind: "talk", person: "tavi" });
    expect(world.town.scene).toBeNull();
    expect(heartsOf(world.town, "tavi")).toBeGreaterThanOrEqual(2);
    expect(world.town.trust.tavi).toBeGreaterThanOrEqual(trust);
  });
});

describe("festivals", () => {
  it("leave a light you can see from the rig", () => {
    const world = createWorld();
    const thaw = FESTIVALS[0]!;
    at(world, thaw.day, 12);
    inTown(world, 52);
    give(world, "I235");
    const before = horizonLights(world.town);
    expect(send(world, { kind: "festival" }).ok).toBe(true);
    expect(horizonLights(world.town).length).toBeGreaterThan(before.length);
    expect(countItem(world.inventory, "I235", "pack")).toBe(0);
    expect(send(world, { kind: "festival" })).toMatchObject({ ok: false, reason: "busy" });
  });
});
