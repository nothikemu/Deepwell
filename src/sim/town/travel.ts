/**
 * The boat between the rig and Port Remnant. The crossing runs the rig's clock a minute a tick, and
 * stops for bad news so you can turn back.
 */
import {
  CROSSING_MINUTES,
  FIRST_BOAT,
  LAST_BOAT,
  RIG_LANDING,
  TOWN_DECK,
} from "../../content/town";
import { residentSpec } from "../../content/residents";
import { clockOf, onShift } from "../crew/planner";
import { spawnMotion } from "../motion/motion";
import { supplyFor } from "../station/step";
import { advanceOffscreen, type World, type WorldEvent } from "../world";

/** Whether orders can reach the rig from off it. */
export const radioWorks = (world: World) => supplyFor(world.station, "radio.hab") > 0;

export type SailRefusal = "storm" | "too_late" | "busy";

export function sailRefusal(world: World): SailRefusal | null {
  if (world.hazards.storm?.blowing) return "storm";
  if (world.place !== "town") return world.place === "rig" ? null : "busy";
  const { minute } = world.calendar.snapshot();
  return minute >= LAST_BOAT || minute < FIRST_BOAT ? "too_late" : null;
}

/** What the watchkeeper is told before the boat lets go. */
export function tripPlan(world: World) {
  const clock = clockOf(world);
  const home = world.place === "town";
  const arrives = clock.now + CROSSING_MINUTES;
  const jobs: string[] = [];
  if (world.crew.cooking) jobs.push("a batch on the range");
  if (world.station.orders.length) jobs.push(`${world.station.orders.length} work orders queued`);
  const down = world.crew.residents.filter((r) => r.hurt !== null).length;
  if (down) jobs.push(`${down} resident needs help`);
  const onDuty = world.crew.residents
    .filter((r) => onShift(residentSpec(r.id), arrives % 1440))
    .map((r) => residentSpec(r.id).name);
  return {
    home,
    leaves: clock.now,
    arrives,
    lastBoat: LAST_BOAT,
    space: (world.inventory.containers.pack ?? []).filter((s) => s === null).length,
    jobs,
    onDuty,
    storm: world.hazards.storm,
    missed: !home && arrives % 1440 >= LAST_BOAT - CROSSING_MINUTES,
  };
}

export function sail(world: World): WorldEvent[] {
  const to = world.place === "town" ? "rig" : "town";
  world.town.voyage = { to, left: CROSSING_MINUTES, total: CROSSING_MINUTES, held: null };
  world.place = "boat";
  return [{ type: "voyage_started", to }];
}

function arrive(world: World): WorldEvent[] {
  const voyage = world.town.voyage!;
  world.town.voyage = null;
  if (voyage.to === "rig") {
    world.place = "rig";
    world.motion = spawnMotion(RIG_LANDING.column, RIG_LANDING.floorRow);
    return [{ type: "arrived", place: "rig" }];
  }
  world.place = "town";
  world.motion = spawnMotion(TOWN_DECK.spawn.column, TOWN_DECK.spawn.floorRow);
  const events: WorldEvent[] = [{ type: "arrived", place: "town" }];
  if (!world.town.visited) {
    world.town.visited = true;
    events.push(
      { type: "bark", speaker: "Tavi", text: "Station Six! Watch the third board. Welcome." },
      { type: "bark", speaker: "Luz", text: "Come by the seed counter after noon. Take a look." },
    );
  }
  return events;
}

/** One tick aboard: a calendar minute passes unless there's news to answer. */
export function voyageTick(world: World): WorldEvent[] {
  const voyage = world.town.voyage;
  if (!voyage) return arrive(world);
  if (voyage.held) return [];
  const events = advanceOffscreen(world, 1);
  voyage.left -= 1;
  const news = events.find((e) => e.type === "alarm" && e.tone === "bad");
  if (news && news.type === "alarm" && voyage.left > 0) {
    voyage.held = news.text;
    events.push({ type: "voyage_held", text: news.text });
  }
  if (voyage.left <= 0) events.push(...arrive(world));
  return events;
}

export function voyageChoice(world: World, choice: "carry" | "back"): boolean {
  const voyage = world.town.voyage;
  if (!voyage?.held) return false;
  voyage.held = null;
  if (choice === "back") {
    const gone = voyage.total - voyage.left;
    world.town.voyage = {
      to: voyage.to === "town" ? "rig" : "town",
      left: Math.max(1, gone),
      total: Math.max(1, gone),
      held: null,
    };
  }
  return true;
}

/** Sleep on a bench in the public shed until the morning boat. The rig keeps going. */
export function sleepInShed(world: World): WorldEvent[] {
  const { minute } = clockOf(world);
  const minutes = (FIRST_BOAT - minute + 1440) % 1440 || 1440;
  const events = advanceOffscreen(world, minutes);
  return [...events.filter((e) => e.type !== "bark"), { type: "slept" }];
}
