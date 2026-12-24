/**
 * Each calendar minute: weather moving through, the rival boat, stories closing, emergency jobs for
 * anyone free, and the director deciding whether tomorrow brings anything.
 */
import { ASSIST, CONDITION, RIVAL, SEAMS, STORM } from "../../content/hazards";
import { DECK } from "../../content/deck";
import { DOORS } from "../../content/station";
import { hashCell } from "../../core/random";
import { clockOf, type Clock } from "../crew/planner";
import { residentSpec } from "../../content/residents";
import { roomAt, roomIndex, ROOMS } from "../station/layout";
import { conditionOf, roomWater } from "../station/perils";
import { footprint, type Device } from "../station/state";
import { queueBail, queueDouse } from "../station/work";
import { workerOf, type World } from "../world";
import { alarm, openBreach, scheduleStorm, sendRival, surge, type HazardEvent } from "./events";
import { cause, decide, recover, warn } from "./log";
import type { StormDamage } from "./state";
import { serviceOpen } from "../projects";

const DUSK = 18 * 60;
const MORNING = 9 * 60;
/** Water on a floor cell worth bailing. */
const PUDDLE = 60;

const DEVICE_NAMES: Partial<Record<Device["kind"], string>> = {
  fan: "The fan",
  dynamo: "The dynamo",
  tide: "The tide wheel",
  range: "The galley range",
  aerator: "The tank pump",
};

function weather(world: World, clock: Clock, events: HazardEvent[]): void {
  const h = world.hazards;
  const storm = h.storm;
  if (!storm) return;
  if (!storm.warned && clock.now >= storm.from - STORM.warning) {
    storm.warned = true;
    const text = "Squall coming. Get what's loose indoors and finish any dive.";
    warn(h, storm.key, clock.now, text);
    events.push(alarm(storm.key, text, "warn"));
  }
  if (!storm.blowing && clock.now >= storm.from) {
    storm.blowing = true;
    h.lastStorm = clock.day;
    events.push(alarm(storm.key, "The squall is here.", "warn"));
  }
  if (storm.blowing && !storm.struck && clock.now >= storm.from + STORM.strike) {
    storm.struck = true;
    const below = world.place === "sea";
    decide(h, storm.key, clock.now, below ? "You were below when it hit." : "Rode it out aboard.");
    if (storm.damage === "surge") events.push(...surge(world));
    else if (storm.damage !== "none") events.push(...openBreach(world, storm.damage));
  }
  if (clock.now >= storm.to) {
    recover(h, storm.key, clock.now, "The squall has gone over.");
    events.push(alarm(storm.key, "The squall has gone over.", "good"));
    h.storm = null;
  }
  // Rain fills the barrel and the cask while it blows.
  if (storm.blowing && clock.minute % 5 === 0) {
    world.crew.barrel = Math.min(3000, world.crew.barrel + 40);
    const cask = world.station.devices.find((d) => d.kind === "tank" && d.role === "source");
    if (cask?.kind === "tank") {
      const rain = Math.min(20, cask.capacity - cask.amount);
      cask.amount += rain;
      world.station.ledger.waterRain += rain;
    }
  }
}

function rival(world: World, clock: Clock, events: HazardEvent[]): void {
  const h = world.hazards;
  const visit = h.rival;
  if (!visit || clock.now < visit.leaves) return;
  decide(h, visit.key, clock.now, visit.met ? "You traded words." : "You left them to it.");
  recover(h, visit.key, clock.now, "The Tern cast off with what they found.");
  events.push(alarm(visit.key, "The Tern cast off.", "good"));
  h.rival = null;
}

/** Is this room behind a wedged door? */
const shutAway = (world: World, room: number) =>
  DOORS.some((d) => world.station.sealed[d.id] && d.rooms.some((id) => roomIndex(id) === room));

/** Close any story whose trouble is over. */
function settle(world: World, clock: Clock, events: HazardEvent[]): void {
  const h = world.hazards;
  const station = world.station;
  for (const key of Object.keys(h.open)) {
    const [kind, id] = key.split(":") as [string, string];
    if (kind === "fire" && !station.fires.some((f) => f.id === id)) {
      recover(h, key, clock.now, "The fire is out.");
      events.push(alarm(key, "The fire is out.", "good"));
    }
    if (kind === "breach" && !station.breaches.some((b) => b.id === id)) {
      const seam = SEAMS.find((s) => s.id === id)!;
      const room = roomAt(seam.x, seam.y);
      const drowned = station.disabled.some((device) => {
        const d = station.devices.find((o) => o.id === device);
        return d && footprint(d).some(([x, y]) => roomAt(x, y) === room);
      });
      if (h.open[key] !== "decision") decide(h, key, clock.now, "Shut the water out.");
      if (roomWater(station, room) < 800 && !drowned) {
        recover(h, key, clock.now, "The floor is dry again.");
        events.push(alarm(key, `${ROOMS[room]!.name} is dry again.`, "good"));
      }
    }
  }
  h.surges = h.surges.filter((s) => {
    if (station.segments.find((o) => o.id === s.segment)?.state === "broken") return true;
    decide(h, s.key, clock.now, "Mended the parted cable.");
    recover(h, s.key, clock.now, "Power is through again.");
    return false;
  });
  for (const d of station.devices) {
    const name = DEVICE_NAMES[d.kind];
    if (!name) continue;
    const key = `wear:${d.id}`;
    const worn = conditionOf(station, d.id) < CONDITION.worn;
    if (worn && !h.open[key]) {
      cause(h, key, clock.now, `${name} has been working hard.`);
      const text = `${name} is wearing out. Service it with cloth or grease.`;
      warn(h, key, clock.now, text);
      events.push(alarm(key, text, "warn"));
    } else if (!worn && h.open[key]) {
      decide(h, key, clock.now, "Serviced it.");
      recover(h, key, clock.now, `${name} runs well again.`);
    }
  }
  for (const r of world.crew.residents) {
    if (r.mendingUntil && r.hurt === null && clock.now >= r.mendingUntil) {
      r.mendingUntil = 0;
      const name = residentSpec(r.id).name;
      recover(h, `collapse:${r.id}`, clock.now, `${name} is back on their feet.`);
      events.push(alarm(`collapse:${r.id}`, `${name} is back on their feet.`, "good"));
    }
  }
}

/** Fires and puddles become jobs anyone free will take. */
function jobs(world: World): void {
  const station = world.station;
  const yours =
    world.place === "rig"
      ? roomAt(Math.floor(workerOf(world).x), Math.floor(workerOf(world).y) - 1)
      : -1;
  station.orders = station.orders.filter((o) => {
    if (o.kind === "douse") {
      const fire = station.fires.find((f) => f.id === o.fire);
      if (!fire) return false;
      const room = roomAt(fire.x, fire.y);
      // Behind a wedged door only you, if you're in there, will fight it.
      return !shutAway(world, room) || room === yours;
    }
    if (o.kind === "patch") return station.breaches.some((b) => b.id === o.breach);
    return true;
  });
  for (const fire of station.fires) {
    if (!shutAway(world, roomAt(fire.x, fire.y))) queueDouse(station, fire.id);
  }
  const width = DECK.width;
  ROOMS.forEach((room, i) => {
    // No use bailing against an open seam.
    if (station.breaches.some((b) => roomAt(b.x, b.y) === i)) return;
    // A floor grate copes with a drip by itself.
    const worth = station.devices.some((d) => d.kind === "grate" && roomAt(d.x, d.y) === i)
      ? 400
      : PUDDLE;
    const drowned = station.disabled.some((id) => {
      const d = station.devices.find((o) => o.id === id);
      return d && footprint(d).some(([x, y]) => roomAt(x, y) === i);
    });
    let queued = station.orders.filter((o) => o.kind === "bail" && o.floorRow === room.floorRow);
    for (let x = room.x0 + 1; x <= room.x1 - 1 && queued.length < 3; x += 3) {
      const depth = Math.max(
        ...[x - 1, x, x + 1].map((c) => station.water[room.y1 * width + c] ?? 0),
      );
      if (depth > worth || (drowned && depth > 0)) {
        if (queueBail(station, x, room.floorRow).ok) queued = [...queued, station.orders.at(-1)!];
      }
    }
  });
}

const DAMAGE: readonly StormDamage[] = ["seam.aft", "seam.works", "surge", "none", "seam.hab"];

/** Plans tomorrow's weather at dusk, and whether anyone calls in the morning. */
function direct(world: World, clock: Clock, events: HazardEvent[]): void {
  const h = world.hazards;
  const quiet = clock.now < h.quietUntil || Object.keys(h.open).some((k) => !k.startsWith("wear"));
  if (clock.minute === DUSK && h.stormPlanned !== clock.day) {
    h.stormPlanned = clock.day;
    // The observatory sees weather a day further out.
    const ahead = serviceOpen(world, "observatory") ? 2 : 1;
    const tomorrow = clock.day + ahead;
    if (!quiet && !h.storm && tomorrow >= 3 && tomorrow - h.lastStorm >= 3) {
      if (hashCell(world.seed, tomorrow, 1, 31) < ASSIST[world.assist].storm) {
        const start = 12 * 60 + Math.floor(hashCell(world.seed, tomorrow, 2, 31) * 240);
        const damage = DAMAGE[Math.floor(hashCell(world.seed, tomorrow, 3, 31) * DAMAGE.length)]!;
        events.push(
          ...scheduleStorm(world, { inMinutes: 1440 * ahead - clock.minute + start, damage }),
        );
      }
    }
  }
  if (clock.minute === MORNING && h.rivalPlanned !== clock.day) {
    h.rivalPlanned = clock.day;
    if (!quiet && !h.rival && !h.storm && clock.day >= 4 && clock.day - h.lastRival >= 4) {
      if (hashCell(world.seed, clock.day, 4, 31) < 0.4) {
        const pick = Math.floor(hashCell(world.seed, clock.day, 5, 31) * RIVAL.regions.length);
        events.push(...sendRival(world, RIVAL.regions[pick]!));
      }
    }
  }
}

export function hazardMinute(world: World): HazardEvent[] {
  const events: HazardEvent[] = [];
  const clock = clockOf(world);
  weather(world, clock, events);
  rival(world, clock, events);
  settle(world, clock, events);
  jobs(world);
  direct(world, clock, events);
  return events;
}
