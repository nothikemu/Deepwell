/** What you can ask of people and their food chain: priorities, orders, breaks, beds and the tank. */
import { cropOfSeed } from "../../content/food";
import type { FixtureSpec } from "../../content/deck";
import type { ItemId } from "../../content/items";
import { CAT_MOMENTS, residentSpec, type JobKind, type ResidentId } from "../../content/residents";
import { clamp } from "../../core/math";
import { hashCell } from "../../core/random";
import { TILE_SUB } from "../../core/units";
import { countItem, giveItems, takeItems } from "../inventory/inventory";
import type { World } from "../world";
import { harvest, plant, waterRoom } from "./garden";
import { clockOf, plan, whereIs } from "./planner";
import { residentOf } from "./state";
import { release, replan } from "./step";
import { speak, type Spoken } from "./talk";
import { addFish, removeFish } from "./tank";

export type CrewCommand =
  | { kind: "priority"; job: JobKind; level: number }
  | { kind: "assign"; resident: ResidentId; job: JobKind | null }
  | { kind: "protect"; resident: ResidentId }
  | { kind: "bedPlant"; cell: number; seed: ItemId }
  | { kind: "bedWater"; cell: number }
  | { kind: "bedPick"; cell: number }
  | { kind: "tankStock"; item: ItemId }
  | { kind: "tankTake"; item: ItemId }
  | { kind: "muster"; on: boolean };

export const CREW_KINDS: readonly string[] = [
  "priority",
  "assign",
  "protect",
  "bedPlant",
  "bedWater",
  "bedPick",
  "tankStock",
  "tankTake",
  "muster",
];

/** People are picked last, so anything you came for wins the key. */
const PERSON_PRIORITY = -40;

/** Everyone you can walk up to and talk with. */
export function crewTargets(world: World): FixtureSpec[] {
  const targets: FixtureSpec[] = [];
  for (const r of world.crew.residents) {
    const spot = whereIs(r);
    if (!spot || r.task?.kind === "sleep") continue;
    targets.push({
      id: `resident.${r.id}`,
      kind: "resident",
      column: spot.column,
      floorRow: spot.floorRow,
      priority: PERSON_PRIORITY,
    });
  }
  const cat = world.crew.cat;
  if (cat.y % TILE_SUB === 0) {
    targets.push({
      id: "cat.bean",
      kind: "cat",
      column: cat.x / TILE_SUB - 0.5,
      floorRow: cat.y / TILE_SUB,
      priority: PERSON_PRIORITY - 5,
    });
  }
  return targets;
}

/** Stopping to talk. Once a day it builds a little trust. */
export function talkTo(world: World, id: ResidentId): Spoken[] {
  const r = residentOf(world.crew, id);
  const { day, now } = clockOf(world);
  const events: Spoken[] = [];
  if (r.talkedDay !== day) {
    r.talkedDay = day;
    r.trust += 1;
  }
  r.needs.social = clamp(r.needs.social + 600, 0, 10_000);
  if (!r.memories.some((m) => m.source === "talk")) {
    r.memories = [
      ...r.memories,
      { source: "talk" as const, value: 300, until: now + 360, count: 1 },
    ];
  }
  r.facing = world.motion.x >= r.x ? 1 : -1;
  speak(world, r, r.trust > 2 ? "chat" : "greet", events, true);
  return events;
}

export function petCat(world: World): Spoken[] {
  const cat = world.crew.cat;
  const { day, now } = clockOf(world);
  if (cat.petDay !== day) {
    cat.petDay = day;
    cat.affinity += 1;
  }
  const lines = CAT_MOMENTS.pet;
  const text = lines[Math.floor(hashCell(world.seed, now, cat.affinity, 23) * lines.length)]!;
  return [{ type: "bark", speaker: "Bean", text }];
}

export type CrewRefusal = "too_far" | "nothing_here" | "missing_parts" | "no_room" | "occupied";

const bedFixture = (cell: number) => (cell < 4 ? "bed.a" : "bed.b");

/** Apply a crew command. `inReach` checks the figure can touch a fixture. */
export function applyCrew(
  world: World,
  command: CrewCommand,
  inReach: (id: string) => boolean,
): { ok: true } | { ok: false; reason: CrewRefusal } {
  const crew = world.crew;
  const clock = clockOf(world);
  const refuse = (reason: CrewRefusal) => ({ ok: false as const, reason });
  switch (command.kind) {
    case "muster":
      crew.muster = command.on;
      for (const r of crew.residents) replan(world, r, clock, []);
      return { ok: true };
    case "priority":
      crew.priorities = { ...crew.priorities, [command.job]: clamp(command.level, 0, 3) };
      for (const r of crew.residents) replan(world, r, clock, []);
      return { ok: true };
    case "assign": {
      const r = residentOf(crew, command.resident);
      if (command.job) crew.assigned = { ...crew.assigned, [r.id]: command.job };
      else {
        const next = { ...crew.assigned };
        delete next[r.id];
        crew.assigned = next;
      }
      // A direct order interrupts whatever isn't that job.
      if (r.task && r.task.job !== command.job) release(world, r);
      replan(world, r, clock, []);
      // Say why when it can't be done yet.
      r.refused =
        command.job && r.task?.job !== command.job
          ? (plan(world, r, clock).passed.find((p) => p.job === command.job)?.why ??
            "Nothing needs it just now.")
          : null;
      return { ok: true };
    }
    case "protect": {
      const habit = residentSpec(command.resident).habit;
      const today = clock.now - clock.minute + habit.minute + habit.duration;
      crew.protected = {
        ...crew.protected,
        [command.resident]: today > clock.now ? today : today + 1440,
      };
      return { ok: true };
    }
    case "bedPlant": {
      if (!inReach(bedFixture(command.cell))) return refuse("too_far");
      if (!cropOfSeed(command.seed)) return refuse("nothing_here");
      if (crew.beds[command.cell]?.seed) return refuse("occupied");
      const next = plant(crew, world.inventory, command.cell, command.seed);
      if (!next) return refuse("missing_parts");
      world.inventory = next;
      return { ok: true };
    }
    case "bedWater": {
      if (!inReach(bedFixture(command.cell))) return refuse("too_far");
      const cell = crew.beds[command.cell];
      if (!cell?.seed) return refuse("nothing_here");
      const marks = Math.min(crew.barrel, waterRoom(cell));
      if (marks === 0) return refuse("no_room");
      crew.barrel -= marks;
      cell.water += marks;
      return { ok: true };
    }
    case "bedPick": {
      if (!inReach(bedFixture(command.cell))) return refuse("too_far");
      const next = harvest(crew, world.inventory, command.cell);
      if (!next) return refuse(crew.beds[command.cell]?.ripe ? "no_room" : "nothing_here");
      world.inventory = next;
      return { ok: true };
    }
    case "tankStock": {
      if (!inReach("tank.brood")) return refuse("too_far");
      if (countItem(world.inventory, command.item, "pack") < 1) return refuse("missing_parts");
      if (!addFish(crew.tank, command.item)) return refuse("no_room");
      world.inventory = takeItems(world.inventory, [[command.item, 1]], ["pack"])!;
      return { ok: true };
    }
    case "tankTake": {
      if (!inReach("tank.brood")) return refuse("too_far");
      const given = giveItems(world.inventory, command.item, 1, ["pack"]);
      if (!given) return refuse("no_room");
      if (!removeFish(crew.tank, command.item)) return refuse("nothing_here");
      world.inventory = given;
      return { ok: true };
    }
  }
}
