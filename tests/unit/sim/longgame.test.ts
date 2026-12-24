/**
 * The long game: finish one ambition and turn down another, carry on into a new season, and meet or
 * go round each of the three big things below.
 */
import { describe, expect, it } from "vitest";
import { PROJECTS } from "../../../src/content/projects";
import { TILE_SUB } from "../../../src/core/units";
import { terrainFor } from "../../../src/sim/dive/terrain";
import { countItem, giveItems } from "../../../src/sim/inventory/inventory";
import { spawnMotion } from "../../../src/sim/motion/motion";
import { measures, projectState } from "../../../src/sim/projects";
import { CalendarClock } from "../../../src/sim/calendar";
import {
  advanceOffscreen,
  applyCommand,
  createWorld,
  IDLE_INPUT,
  stepWorld,
} from "../../../src/sim/world";
import type { World, WorldCommand, WorldEvent } from "../../../src/sim/world";

const send = (world: World, command: WorldCommand) => applyCommand(world, command);
const give = (world: World, item: string, count: number) => {
  for (let left = count; left > 0; left -= 1) {
    world.inventory = giveItems(world.inventory, item as "I061", 1, ["pack"])!;
  }
};
const run = (world: World, ticks: number, input = IDLE_INPUT) => {
  const events: WorldEvent[] = [];
  for (let i = 0; i < ticks; i += 1) events.push(...stepWorld(world, input));
  return events;
};

describe("ambitions", () => {
  it(
    "finishes a refuge, turns down the observatory and carries on into the next season",
    { timeout: 120_000 },
    () => {
      const world = createWorld();
      world.town.requests = { supper: { status: "done", given: 3, by: null, season: 0 } };
      const refuge = PROJECTS.find((p) => p.id === "refuge")!;
      for (const stage of refuge.stages) {
        for (const [item, count] of stage.needs) give(world, item, count);
        expect(send(world, { kind: "project", id: "refuge", action: "contribute" }).ok).toBe(true);
      }
      expect(projectState(world, "refuge").status).toBe("done");
      expect(send(world, { kind: "project", id: "observatory", action: "decline" }).ok).toBe(true);
      expect(projectState(world, "observatory").status).toBe("declined");

      (world as { calendar: CalendarClock }).calendar = new CalendarClock({
        day: 14,
        minute: 23 * 60,
      });
      const chits = world.town.chits;
      advanceOffscreen(world, 60 * 24 * 3);
      expect(world.calendar.snapshot().day).toBeGreaterThan(15);
      expect(projectState(world, "refuge").status).toBe("done");
      expect(measures(world).hospitality).toBeGreaterThan(0);
      expect(world.town.chits).toBeGreaterThan(chits);
      // Services can be closed with the history kept, and the declined one taken up after all.
      expect(send(world, { kind: "project", id: "refuge", action: "toggle" }).ok).toBe(true);
      const guests = measures(world).hospitality;
      advanceOffscreen(world, 60 * 24 * 2);
      expect(measures(world).hospitality).toBe(guests);
      expect(send(world, { kind: "project", id: "observatory", action: "revisit" }).ok).toBe(true);
      expect(projectState(world, "observatory").status).toBe("open");
    },
  );

  it("wants evidence before a stage can be filled", () => {
    const world = createWorld();
    give(world, "I061", 10);
    give(world, "I063", 10);
    expect(send(world, { kind: "project", id: "refuge", action: "contribute" })).toMatchObject({
      ok: false,
      reason: "unproven",
    });
    expect(countItem(world.inventory, "I061", "pack")).toBe(10);
  });
});

/** A dive beside one of the three, with the arena found and the pressure suit to reach it. */
function beside(boss: "porter" | "bellwether" | "receiver", dx = 0, dy = 0) {
  const world = createWorld();
  world.motion = spawnMotion(66, 36);
  // A courier suit rated all the way down.
  give(world, "I153", 1);
  expect(send(world, { kind: "dive" }).ok).toBe(true);
  const arena = terrainFor(world.seed).layout.arenas.find((a) => a.boss === boss)!;
  const d = world.dive.diver!;
  d.x = (arena.x + dx) * TILE_SUB + TILE_SUB / 2;
  d.y = (arena.y + dy) * TILE_SUB + TILE_SUB / 2;
  d.air = 100_000;
  return { world, arena, d };
}

describe("the Ash Porter", () => {
  it("can be turned aside while it cools", () => {
    const { world, d } = beside("porter", -3, -3);
    const porter = () => world.dive.bosses.porter!;
    for (let i = 0; i < 3000 && porter().mood !== "cool"; i += 1) run(world, 1);
    expect(porter().mood).toBe("cool");
    d.x = porter().x + TILE_SUB;
    d.y = porter().y;
    const events = run(world, 1, { ...IDLE_INPUT, interact: true });
    expect(events).toContainEqual(
      expect.objectContaining({ type: "boss_resolved", how: "redirected" }),
    );
    expect(world.dive.journal.bosses.porter).toBe("redirected");
    expect(countItem(world.inventory, "I600", "pack")).toBe(1);
  });

  it("can be gone round to its cache", () => {
    const { world, arena, d } = beside("porter", -3, -3);
    d.x = arena.cache.x * TILE_SUB + TILE_SUB / 2;
    d.y = arena.cache.y * TILE_SUB + TILE_SUB / 2;
    run(world, 2);
    expect(world.dive.journal.bosses.porter).toBe("bypassed");
  });
});

describe("the Bellwether and the Long Receiver", () => {
  it("lets both delivery flags send the Bellwether's weights elsewhere", () => {
    const { world, arena, d } = beside("bellwether");
    for (const flag of arena.switches.slice(0, 2)) {
      d.x = flag.x * TILE_SUB + TILE_SUB / 2;
      d.y = flag.y * TILE_SUB + TILE_SUB / 2;
      run(world, 1, { ...IDLE_INPUT, interact: true });
    }
    expect(world.dive.journal.bosses.bellwether).toBe("rerouted");
  });

  it("opens three listening windows from cover, and lets you keep the recording", () => {
    const { world, arena, d } = beside("receiver");
    const cover = arena.cover;
    d.x = cover.x * TILE_SUB + TILE_SUB / 2;
    d.y = cover.y * TILE_SUB + TILE_SUB / 2;
    for (let i = 0; i < 1500 && (world.dive.bosses.receiver?.windows ?? 0) < 3; i += 1)
      run(world, 1);
    expect(world.dive.bosses.receiver!.windows).toBe(3);
    expect(send(world, { kind: "resolve", choice: "kept" }).ok).toBe(true);
    expect(world.dive.journal.bosses.receiver).toBe("kept");
  });
});
