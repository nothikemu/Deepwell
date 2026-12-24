/** The M4 gate: a meal unaided, blocked ways, handovers, dry beds, a full tank, breaks and beds. */
import { describe, expect, it } from "vitest";
import { RESIDENTS, residentSpec } from "../../../src/content/residents";
import { clockOf, demand } from "../../../src/sim/crew/planner";
import { residentOf, TANK_SPACES } from "../../../src/sim/crew/state";
import type { CrewEvent } from "../../../src/sim/crew/step";
import { usedSpace } from "../../../src/sim/crew/tank";
import { giveItems } from "../../../src/sim/inventory/inventory";
import { queueRepair } from "../../../src/sim/station/work";
import { audit } from "../../../src/sim/station/audit";
import {
  applyCommand,
  createWorld,
  IDLE_INPUT,
  stepWorld,
  type World,
  type WorldEvent,
} from "../../../src/sim/world";

const TICKS = 45;
const run = (world: World, minutes: number, each?: (world: World) => void): WorldEvent[] => {
  const events: WorldEvent[] = [];
  for (let m = 0; m < minutes; m += 1) {
    for (let t = 0; t < TICKS; t += 1) events.push(...stepWorld(world, IDLE_INPUT));
    each?.(world);
  }
  return events;
};
/** Run until a calendar minute of the current or next day. */
const runTo = (world: World, hour: number, minute = 0, each?: (world: World) => void) => {
  const now = clockOf(world).minute;
  return run(world, (hour * 60 + minute - now + 1440) % 1440, each);
};
const of = <T extends CrewEvent["type"]>(events: WorldEvent[], type: T) =>
  events.filter((e): e is Extract<CrewEvent, { type: T }> => e.type === type);
const task = (world: World, id: Parameters<typeof residentOf>[1]) =>
  residentOf(world.crew, id).task;

/** Every claim is single, and nobody holds a bed that is not theirs. */
function checkClaims(world: World) {
  const { leases, residents } = world.crew;
  expect(new Set(leases.map((l) => l.resource)).size).toBe(leases.length);
  for (const lease of leases) {
    const owner = residents.find((r) => r.id === lease.owner)!;
    expect(owner.task, `${lease.resource} held without a task`).not.toBeNull();
    if (lease.resource.startsWith("bed:")) {
      expect(lease.resource).toBe(`bed:${residentSpec(owner.id).bed}`);
    }
  }
  for (const r of residents) {
    for (const value of Object.values(r.needs)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(10_000);
    }
  }
}

describe("a day aboard", () => {
  it("cooks and eats a meal with no help", { timeout: 60_000 }, () => {
    const world = createWorld();
    const events = runTo(world, 13, 30);
    expect(of(events, "cooked").length).toBeGreaterThanOrEqual(2);
    const eaters = new Set(of(events, "meal_eaten").map((e) => e.who));
    expect(eaters.size).toBe(RESIDENTS.length);
  });

  it("says why someone is doing what they do", { timeout: 60_000 }, () => {
    const world = createWorld();
    runTo(world, 6, 10);
    for (const r of world.crew.residents) {
      expect(r.trace.why).not.toBe("");
      if (r.task) expect(r.trace.chosen).toBe(r.task.label);
    }
    const mara = residentOf(world.crew, "mara");
    expect(mara.trace.passed.length).toBeGreaterThan(0);
    expect(demand(world, clockOf(world))).toBeGreaterThanOrEqual(0);
  });

  it.each([
    ["every job normal", {}],
    ["cooking first and own work dropped", { cook: 3, anchor: 0, repair: 1 }],
  ] as const)(
    "keeps claims single and needs in range over a week, %s",
    { timeout: 300_000 },
    (_, ranks) => {
      const world = createWorld();
      world.crew.priorities = { ...world.crew.priorities, ...ranks };
      const eaten = new Map<string, number>();
      for (let day = 0; day < 7; day += 1) {
        const events = run(world, 1440, (w) => {
          if (clockOf(w).minute % 30 === 0) checkClaims(w);
        });
        for (const e of of(events, "meal_eaten")) eaten.set(e.who, (eaten.get(e.who) ?? 0) + 1);
        expect(audit(world.station)).toEqual([]);
      }
      for (const spec of RESIDENTS) expect(eaten.get(spec.id), spec.id).toBeGreaterThanOrEqual(10);
      for (const r of world.crew.residents) expect(r.needs.satiety).toBeGreaterThan(1500);
    },
  );
});

describe("blocked ways", () => {
  it("takes the other ladder when the main one is shut", { timeout: 60_000 }, () => {
    const world = createWorld();
    world.crew.blockedLadders = ["main"];
    const events = runTo(world, 13, 30);
    expect(of(events, "cooked").length).toBeGreaterThanOrEqual(1);
    const eaters = new Set(of(events, "meal_eaten").map((e) => e.who));
    expect(eaters.size).toBe(RESIDENTS.length);
  });

  it("releases what a stranded person held and reports it", { timeout: 60_000 }, () => {
    const world = createWorld();
    runTo(world, 7);
    world.crew.blockedLadders = ["main", "aft"];
    const events = run(world, 30);
    checkClaims(world);
    for (const r of world.crew.residents) {
      const floor = r.y / (16 * 3600);
      if (r.task && !r.route.length) expect(r.task.spot.floorRow).toBe(floor);
    }
    const notes = events.filter((e) => e.type === "bark" && e.speaker === "DOREEN");
    expect(world.crew.notes.some((n) => n.key === "noRoute") || notes.length > 0).toBe(true);
  });
});

describe("handing over", () => {
  it("lets another cook finish a half made dish", { timeout: 60_000 }, () => {
    const world = createWorld();
    for (let i = 0; i < 90 && !(world.crew.cooking && world.crew.cooking.progress > 120); i += 1) {
      run(world, 1);
    }
    const job = { ...world.crew.cooking! };
    const cook = world.crew.residents.find((r) => r.task?.kind === "cook")!;
    expect(applyCommand(world, { kind: "assign", resident: cook.id, job: "tend" }).ok).toBe(true);
    expect(cook.task?.kind).not.toBe("cook");
    expect(world.crew.cooking).toMatchObject({ dish: job.dish, progress: job.progress });
    const events = run(world, 120);
    expect(of(events, "cooked").map((e) => e.item)).toContain(job.dish);
  });
});

describe("beds and tank", () => {
  it("stalls a dry bed, warns, and waters it again", { timeout: 60_000 }, () => {
    const world = createWorld();
    world.crew.priorities = { ...world.crew.priorities, tend: 0 };
    for (const cell of world.crew.beds) cell.water = 0;
    const growth = world.crew.beds.map((b) => b.growth);
    runTo(world, 5, 5);
    expect(world.crew.notes.map((n) => n.key)).toContain("dry");
    expect(world.crew.beds.map((b) => b.growth)).toEqual(growth);
    expect(world.crew.beds[0]!.dry).toBe(1);
    applyCommand(world, { kind: "priority", job: "tend", level: 3 });
    runTo(world, 12);
    expect(world.crew.beds.slice(0, 3).every((b) => b.water > 0 || b.ripe > 0)).toBe(true);
  });

  it("stops breeding when the tank is full", { timeout: 60_000 }, () => {
    const world = createWorld();
    world.crew.tank = {
      fish: [{ item: "I295", count: TANK_SPACES, progress: 999 }],
      feed: 40,
      hungry: 0,
      aired: true,
    };
    runTo(world, 5, 5);
    expect(usedSpace(world.crew.tank)).toBe(TANK_SPACES);
    expect(world.crew.notes.map((n) => n.key)).toContain("fullTank");
  });
});

describe("breaks, beds and talk", () => {
  it("keeps a protected break whole", { timeout: 60_000 }, () => {
    const morning = () => {
      const world = createWorld();
      runTo(world, 8, 55);
      // A direct order to carry on with their own work, which would normally win.
      applyCommand(world, { kind: "assign", resident: "sal", job: "anchor" });
      return world;
    };
    const busy = morning();
    runTo(busy, 9, 10);
    expect(task(busy, "sal")?.kind).not.toBe("habit");

    const world = morning();
    applyCommand(world, { kind: "protect", resident: "sal" });
    const seen: (string | undefined)[] = [];
    runTo(world, 9, 59, (w) => {
      if (clockOf(w).minute >= 9 * 60 + 5) seen.push(task(w, "sal")?.kind);
    });
    expect(seen.length).toBeGreaterThan(40);
    expect(new Set(seen)).toEqual(new Set(["habit"]));
  });

  it("never lets a conversation starve an urgent job", { timeout: 60_000 }, () => {
    const world = createWorld();
    runTo(world, 8, 1);
    for (const id of ["mara", "ivo"] as const) {
      const r = residentOf(world.crew, id);
      r.route = [];
      r.task = {
        kind: "chat",
        job: null,
        label: "Talking",
        spot: { column: 55, floorRow: 23 },
        progress: 0,
        total: 0,
        score: 180,
        until: clockOf(world).now + 120,
      };
    }
    world.inventory = giveItems(world.inventory, "I062", 1, ["pack"])!;
    const broken = world.station.segments.find((s) => s.state === "broken")!;
    expect(queueRepair(world.station, world.inventory, broken.id).ok).toBe(true);
    const events = run(world, 30);
    expect(events).toContainEqual({ type: "work_done", kind: "repair" });
    expect(broken.state).toBe("intact");
  });
});

describe("ladders", () => {
  it("lets one direction climb at a time, the other waiting its turn", () => {
    const world = createWorld();
    runTo(world, 6, 1);
    const [mara, ivo] = ["mara", "ivo"].map((id) => residentOf(world.crew, id as "mara"));
    const hold = { ...mara!.task!, kind: "anchor" as const, until: clockOf(world).now + 60 };
    for (const [r, from, to] of [
      [mara!, 23, 30],
      [ivo!, 30, 23],
    ] as const) {
      r.y = from * 16 * 3600;
      r.x = 39.5 * 16 * 3600;
      r.task = { ...hold, spot: { column: 39, floorRow: to } };
      r.route = [{ kind: "climb", ladder: "main", column: 39, from, to }];
    }
    stepWorld(world, IDLE_INPUT);
    stepWorld(world, IDLE_INPUT);
    expect(mara!.y).toBeGreaterThan(23 * 16 * 3600);
    expect(ivo!.stuck).toBe("Waiting for the ladder");
    run(world, 6);
    expect(ivo!.y).toBeLessThan(30 * 16 * 3600);
  });
});

describe("direct orders", () => {
  it("say why when they can't be followed yet", () => {
    const world = createWorld();
    runTo(world, 8);
    world.inventory = {
      ...world.inventory,
      containers: { ...world.inventory.containers, pantry: [] },
    };
    applyCommand(world, { kind: "assign", resident: "mara", job: "cook" });
    expect(residentOf(world.crew, "mara").refused).not.toBeNull();
  });
});
