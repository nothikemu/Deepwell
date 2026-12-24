/**
 * Things that happen to the station, whether the director calls them, a storm brings them or a
 * test sets them off. Each opens its story in the log.
 */
import { FIRE, FUEL, SEAMS, STORM, SURGE_POINTS } from "../../content/hazards";
import type { ItemId } from "../../content/items";
import { BEDS, residentSpec, type ResidentId } from "../../content/residents";
import { hashCell } from "../../core/random";
import { REGIONS } from "../../content/sea";
import { findRoute } from "../crew/nav";
import { clockOf, whereIs } from "../crew/planner";
import { residentOf, type Resident } from "../crew/state";
import { release } from "../crew/step";
import { useTool } from "../dive/tools";
import { roomAt, ROOMS } from "../station/layout";
import type { World } from "../world";
import { cause, decide, warn } from "./log";
import { blocksOf } from "./safety";
import type { StormDamage } from "./state";

export type HazardEvent =
  | { type: "alarm"; key: string; tone: "warn" | "bad" | "good"; text: string }
  | { type: "tool_broken"; item: ItemId };

export const alarm = (
  key: string,
  text: string,
  tone: "warn" | "bad" | "good" = "bad",
): HazardEvent => ({ type: "alarm", key, tone, text });

const roomName = (x: number, y: number) => ROOMS[roomAt(x, y)]?.name ?? "the deck";

export function openBreach(world: World, id: string): HazardEvent[] {
  const seam = SEAMS.find((s) => s.id === id);
  if (!seam || world.station.breaches.some((b) => b.id === id)) return [];
  world.station.breaches = [...world.station.breaches, { id, x: seam.x, y: seam.y }];
  const key = `breach:${id}`;
  const now = clockOf(world).now;
  const text = `Water is coming in at ${seam.name}.`;
  cause(world.hazards, key, now, `A seam gave at ${seam.name}.`);
  warn(world.hazards, key, now, text);
  return [alarm(key, text)];
}

export function ignite(world: World, id: string, why = "Something caught"): HazardEvent[] {
  const spot = FUEL.find((f) => f.id === id);
  if (!spot || world.station.fires.some((f) => f.id === id)) return [];
  world.station.fires = [
    ...world.station.fires,
    { id, x: spot.x, y: spot.y, fuel: FIRE.fuel, age: 0 },
  ];
  const key = `fire:${id}`;
  const now = clockOf(world).now;
  const text = `Fire in ${roomName(spot.x, spot.y)}, at ${spot.name}.`;
  cause(world.hazards, key, now, `${why} at ${spot.name}.`);
  warn(world.hazards, key, now, text);
  return [alarm(key, text)];
}

/** A surge parts a cable, and now and then sets something beside it alight. */
export function surge(world: World): HazardEvent[] {
  const station = world.station;
  const choices = SURGE_POINTS.flatMap(([x, y]) =>
    station.segments.filter(
      (s) => s.medium === "bus" && s.x === x && s.y === y && s.state === "intact",
    ),
  );
  const h = world.hazards;
  h.count += 1;
  const segment = choices[Math.floor(hashCell(world.seed, h.count, 3, 23) * choices.length)];
  if (!segment) return [];
  segment.state = "broken";
  station.revision += 1;
  const key = `surge:${h.count}`;
  const now = clockOf(world).now;
  const room = roomName(segment.x, segment.y);
  const text = `A cable parted in ${room}.`;
  h.surges = [...h.surges, { key, segment: segment.id }];
  cause(h, key, now, "A power surge ran through the bus.");
  warn(h, key, now, text);
  const events: HazardEvent[] = [alarm(key, text, "warn")];
  const near = FUEL.find(
    (f) => roomAt(f.x, f.y) === roomAt(segment.x, segment.y) && Math.abs(f.x - segment.x) <= 4,
  );
  if (near && hashCell(world.seed, h.count, 7, 29) < 0.3) {
    events.push(...ignite(world, near.id, "Sparks from the parted cable landed"));
  }
  return events;
}

export function scheduleStorm(
  world: World,
  { inMinutes, minutes = STORM.minutes, damage }: StormPlan,
): HazardEvent[] {
  const h = world.hazards;
  if (h.storm) return [];
  h.count += 1;
  const now = clockOf(world).now;
  const from = now + inMinutes;
  const key = `storm:${h.count}`;
  h.storm = {
    key,
    from,
    to: from + minutes,
    damage,
    warned: false,
    blowing: false,
    struck: false,
  };
  cause(h, key, now, "The glass is falling. A squall is on the way.");
  return [alarm(key, "The glass is falling. A squall is on the way.", "warn")];
}

export interface StormPlan {
  inMinutes: number;
  minutes?: number;
  damage: StormDamage;
}

export function sendRival(world: World, region: number): HazardEvent[] {
  const h = world.hazards;
  if (h.rival) return [];
  h.count += 1;
  const clock = clockOf(world);
  const key = `rival:${h.count}`;
  h.rival = { key, region, leaves: clock.now + 480, met: false };
  h.lastRival = clock.day;
  const field = REGIONS[region]!.name;
  cause(h, key, clock.now, "A patched sail off the east side: the Tern's salvage crew.");
  warn(h, key, clock.now, `Their diver is working ${field}.`);
  return [alarm(key, `The Tern's diver is working ${field}.`, "warn")];
}

/** Somebody goes down where they stand. */
export function collapse(world: World, id: ResidentId): HazardEvent[] {
  const r = residentOf(world.crew, id);
  if (r.hurt !== null) return [];
  release(world, r);
  const now = clockOf(world).now;
  r.hurt = now;
  r.pose = "sleep";
  const name = residentSpec(id).name;
  const key = `collapse:${id}`;
  cause(world.hazards, key, now, `${name} went down.`);
  warn(world.hazards, key, now, `${name} needs a hand up.`);
  return [alarm(key, `${name} is down and needs a hand.`)];
}

/** Get someone on their feet and on the way to their own bunk. */
export function help(
  world: World,
  patient: Resident,
  events: { push(e: HazardEvent): void },
): void {
  if (patient.hurt === null) return;
  const clock = clockOf(world);
  const spec = residentSpec(patient.id);
  patient.hurt = null;
  patient.exposure = 0;
  patient.mendingUntil = clock.now + 480;
  const bed = BEDS.find((b) => b.id === spec.bed)!;
  const from = whereIs(patient);
  const blocks = blocksOf(world);
  const route = from ? findRoute(from, bed.spot, blocks.ladders, blocks.spans) : null;
  patient.task = {
    kind: "sleep",
    job: null,
    label: "Resting after a scare",
    spot: route ? bed.spot : (from ?? bed.spot),
    progress: 0,
    total: 0,
    score: 1500,
    until: patient.mendingUntil,
  };
  patient.route = route ?? [];
  world.crew.leases.push({
    resource: `bed:${bed.id}`,
    owner: patient.id,
    until: patient.mendingUntil,
  });
  const key = `collapse:${patient.id}`;
  decide(world.hazards, key, clock.now, `Got ${spec.name} off the floor and into a bunk.`);
  events.push(alarm(key, `${spec.name} is up, and heading to their bunk.`, "good"));
}

/** Rock wears a tool; in the end it gives out and the loan pick is what's left. */
export function wearTool(world: World, item: ItemId): HazardEvent[] {
  const result = useTool(world.dive, world.inventory, item);
  world.inventory = result.inventory;
  return result.broken ? [{ type: "tool_broken", item }] : [];
}
