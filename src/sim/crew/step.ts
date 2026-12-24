/**
 * One tick and one minute of life aboard: moving, working, eating, tiring, talking, and the things
 * only dawn settles.
 */
import { dishFor } from "../../content/food";
import { DECK } from "../../content/deck";
import type { ItemId } from "../../content/items";
import {
  DOREEN_LINES,
  residentSpec,
  type DoreenNote,
  type LineContext,
  type ResidentId,
} from "../../content/residents";
import { approach, clamp } from "../../core/math";
import { hashCell } from "../../core/random";
import { pxPerSecondToSubPerTick, TILE_SUB } from "../../core/units";
import { countItem, giveItems, takeItems } from "../inventory/inventory";
import { roomAt, roomIndex, ROOMS } from "../station/layout";
import { devicesOf, type Order } from "../station/state";
import { cancelOrder, completeOrder, type WorkEvent } from "../station/work";
import type { World } from "../world";
import { catMinute, catStep } from "./cat";
import { growOneDay, harvest, plant, seedToSow, sortSeed, thirsty, waterRoom } from "./garden";
import { abandonCooking, plateUp, spoil, startCooking, takePortion } from "./kitchen";
import { collapse, help, type HazardEvent } from "../hazard/events";
import { blocksOf, dangerAt, routeCut } from "../hazard/safety";
import { findRoute } from "./nav";
import {
  bedSpot,
  chargeShare,
  clockOf,
  mealKey,
  mealWindows,
  openMeal,
  plan,
  whereIs,
  within,
  type Clock,
  type Option,
} from "./planner";
import { BARREL, rowSub, type MemorySource, type Resident, type Task } from "./state";
import { speak, type Spoken } from "./talk";
import { fishCount, tankDay } from "./tank";
import { walkRoute } from "./walk";
import type { Leg } from "./nav";

export type CrewEvent =
  | HazardEvent
  | Spoken
  | WorkEvent
  | { type: "cooked"; item: ItemId }
  | { type: "meal_eaten"; who: ResidentId; item: ItemId };

// A little slower than the watchkeeper; crossing the rig takes a few game minutes.
const WALK = pxPerSecondToSubPerTick(80);
const CLIMB = pxPerSecondToSubPerTick(60);
const LEASE_MINUTES = 120;
/** Work that tires a person faster than idling. */
const TOIL = new Set([
  "cook",
  "fill",
  "water",
  "harvest",
  "plant",
  "sort",
  "feed",
  "order",
  "pedal",
]);

type Climb = Extract<Leg, { kind: "climb" }>;
const heading = (leg: Climb) => Math.sign(leg.to - leg.from);
const overlapping = (a: Climb, b: Climb) =>
  Math.min(a.from, a.to) < Math.max(b.from, b.to) &&
  Math.min(b.from, b.to) < Math.max(a.from, a.to);

/** One climber direction at a time on a ladder; whoever waited longest goes next. */
function ladderTaken(world: World, r: Resident, leg: Climb): boolean {
  return world.crew.residents.some((o) => {
    const other = o.route[0];
    if (o === r || other?.kind !== "climb" || other.ladder !== leg.ladder) return false;
    if (heading(other) === heading(leg) || !overlapping(leg, other)) return false;
    const onRungs = o.y !== rowSub(other.from);
    return onRungs || (o.queued !== null && o.queued < (r.queued ?? world.tick));
  });
}

function travel(world: World, r: Resident): void {
  const leg = r.route[0]!;
  if (leg.kind === "climb" && r.y === rowSub(leg.from)) {
    if (blocksOf(world).ladders.includes(leg.ladder)) {
      release(world, r);
      return;
    }
    if (ladderTaken(world, r, leg)) {
      r.queued ??= world.tick;
      r.stuck = "Waiting for the ladder";
      r.pose = "idle";
      return;
    }
  }
  if (r.queued !== null) {
    r.queued = null;
    r.stuck = null;
  }
  r.pose = leg.kind === "climb" ? "climb" : "walk";
  walkRoute(r, WALK, CLIMB);
}

function remember(r: Resident, source: MemorySource, value: number, until: number): void {
  const held = r.memories.find((m) => m.source === source);
  if (held) {
    // The same thing again weighs less each time.
    held.count += 1;
    held.value = Math.trunc(value / held.count);
    held.until = Math.max(held.until, until);
    return;
  }
  r.memories = [...r.memories, { source, value, until, count: 1 }].slice(-12);
}

/** Drop a task and every claim on it. */
function finish(world: World, r: Resident): void {
  world.crew.leases = world.crew.leases.filter((l) => l.owner !== r.id);
  r.task = null;
  r.route = [];
  r.pose = "idle";
  r.stuck = null;
  r.queued = null;
}

/** Interrupt: give back what was not used, keep what was started. */
export function release(world: World, r: Resident): void {
  const t = r.task;
  if (!t) return finish(world, r);
  if (t.kind === "eat" && t.portion && t.progress === 0) {
    if (dishFor(t.portion)) {
      world.crew.counter.unshift({ item: t.portion, cooked: clockOf(world).now });
    } else {
      world.inventory = giveItems(world.inventory, t.portion, 1, ["pantry"]) ?? world.inventory;
    }
  }
  if (t.kind === "cook") world.inventory = abandonCooking(world.crew, world.inventory);
  if (t.kind === "water" && t.carry) {
    world.crew.barrel = Math.min(BARREL.capacity, world.crew.barrel + t.carry);
  }
  finish(world, r);
}

function eaten(world: World, r: Resident, clock: Clock, events: CrewEvent[]): void {
  const t = r.task!;
  const spec = residentSpec(r.id);
  const dish = t.portion ? dishFor(t.portion) : undefined;
  r.needs.satiety = clamp(r.needs.satiety + (dish ? dish.satiety * 100 : 1000), 0, 10_000);
  remember(r, dish ? "hot_meal" : "cold_meal", dish ? 400 : -300, clock.now + 360);
  const window = openMeal(spec, clock.minute);
  if (window !== null) r.ate = [...r.ate, mealKey(clock.day, window)].slice(-9);
  for (const o of world.crew.residents) {
    if (o === r || o.task?.kind !== "eat" || o.route.length) continue;
    for (const who of [r, o]) {
      remember(who, "shared_meal", 600, clock.now + 720);
      who.needs.social = clamp(who.needs.social + 600, 0, 10_000);
    }
  }
  if (t.portion) events.push({ type: "meal_eaten", who: r.id, item: t.portion });
}

/** Take the order's part and finish it, exactly as the watchkeeper would. */
function fitOrder(world: World, order: Order, events: CrewEvent[]): void {
  const outcome = completeOrder(world.station, world.inventory, order);
  if ("blocked" in outcome) {
    if (order.blocked !== outcome.blocked)
      events.push({ type: "work_blocked", reason: outcome.blocked });
    order.blocked = outcome.blocked;
    return;
  }
  world.inventory = outcome.inventory;
  cancelOrder(world.station, order.id);
  events.push({ type: "work_done", kind: order.kind });
}

/** One tick of whatever the resident is standing at. */
function act(world: World, r: Resident, clock: Clock, events: CrewEvent[]): void {
  const t = r.task!;
  const crew = world.crew;
  switch (t.kind) {
    case "sleep":
      r.pose = "sleep";
      if (clock.now < t.until) return;
      remember(
        r,
        r.needs.comfort > 5000 ? "slept_well" : "slept_badly",
        r.needs.comfort > 5000 ? 300 : -400,
        clock.now + 600,
      );
      finish(world, r);
      speak(world, r, "wake", events);
      return;
    case "eat":
      r.pose = "eat";
      t.progress += 1;
      if (t.progress >= t.total) {
        eaten(world, r, clock, events);
        finish(world, r);
      }
      return;
    case "cook": {
      const job = crew.cooking;
      if (!job) return finish(world, r);
      world.station.running.range = true;
      if (job.progress < job.total) {
        const range = world.station.devices.find((d) => d.kind === "range");
        if (range?.kind !== "range" || !range.powered) {
          r.pose = "idle";
          r.stuck = "The range has no power";
          if (clock.now >= t.until) finish(world, r);
          return;
        }
        r.stuck = null;
        r.pose = "work";
        job.progress += 1;
        return;
      }
      if (plateUp(crew, clock.now)) {
        events.push({ type: "cooked", item: crew.lastDish! });
        return finish(world, r);
      }
      r.pose = "idle";
      r.stuck = "The counter is full";
      if (clock.now >= t.until) finish(world, r);
      return;
    }
    case "fill": {
      r.pose = "work";
      t.progress += 1;
      if (t.progress < t.total) return;
      const marks = Math.min(crew.barrel, waterRoom(crew.beds[t.cell!]!));
      const from = whereIs(r);
      const route = from ? findRoute(from, bedSpot(t.cell!), crew.blockedLadders) : null;
      if (marks === 0 || !route) return finish(world, r);
      crew.barrel -= marks;
      r.task = {
        ...t,
        kind: "water",
        spot: bedSpot(t.cell!),
        progress: 0,
        total: 90,
        carry: marks,
      };
      r.route = route;
      return;
    }
    case "water": {
      r.pose = "work";
      t.progress += 1;
      if (t.progress < t.total) return;
      const cell = crew.beds[t.cell!]!;
      cell.water += t.carry ?? 0;
      return finish(world, r);
    }
    case "harvest":
    case "plant": {
      r.pose = "work";
      t.progress += 1;
      if (t.progress < t.total) return;
      const seed = seedToSow(crew, world.inventory);
      const next =
        t.kind === "harvest"
          ? harvest(crew, world.inventory, t.cell!)
          : seed
            ? plant(crew, world.inventory, t.cell!, seed)
            : null;
      world.inventory = next ?? world.inventory;
      return finish(world, r);
    }
    case "sort": {
      r.pose = "work";
      t.progress += 1;
      if (t.progress < t.total) return;
      world.inventory = sortSeed(crew, world.inventory) ?? world.inventory;
      return finish(world, r);
    }
    case "feed": {
      r.pose = "work";
      t.progress += 1;
      if (t.progress < t.total) return;
      const cake = countItem(world.inventory, "I454", "pantry") > 0;
      const food = cake
        ? ("I454" as ItemId)
        : (world.inventory.containers.pantry ?? []).find(
            (s) => s && Number(s.item.slice(1)) >= 265 && Number(s.item.slice(1)) <= 294,
          )?.item;
      const next = food ? takeItems(world.inventory, [[food, 1]], ["pantry"]) : null;
      if (next) {
        world.inventory = next;
        crew.tank.feed += cake ? 2 : 1;
      }
      return finish(world, r);
    }
    case "order": {
      const order = world.station.orders.find((o) => o.id === t.order);
      if (!order || order.blocked) return finish(world, r);
      r.pose = "work";
      order.progress = Math.min(order.total, order.progress + 1);
      if (order.progress < order.total) return;
      fitOrder(world, order, events);
      return finish(world, r);
    }
    case "rescue": {
      const patient = crew.residents.find((o) => o.id === t.partner);
      if (!patient || patient.hurt === null) return finish(world, r);
      r.pose = "work";
      t.progress += 1;
      if (t.progress < t.total) return;
      help(world, patient, events);
      return finish(world, r);
    }
    case "flee":
    case "muster":
      r.pose = "idle";
      break;
    case "pedal": {
      const dynamo = world.station.devices.find((d) => d.kind === "dynamo");
      const done = chargeShare(world) > 0.8 || clock.now >= t.until || crew.priorities.power === 0;
      if (dynamo?.kind !== "dynamo" || done) return finish(world, r);
      dynamo.assisted = true;
      r.pose = "work";
      return;
    }
    case "anchor":
      r.pose = "work";
      if (r.id === "noor" && clock.minute % 60 < 10) world.station.running.radio = true;
      break;
    case "habit":
      r.pose = r.id === "mara" || r.id === "ivo" ? "work" : "sit";
      break;
    case "chat":
      r.pose = "talk";
      break;
    case "rest":
      r.pose = "idle";
      break;
  }
  if (clock.now >= t.until) finish(world, r);
}

/** Every motion tick: walk, climb and work. */
export function crewMove(world: World): CrewEvent[] {
  const events: CrewEvent[] = [];
  const clock = clockOf(world);
  world.station.running = { range: false, aerator: false, radio: false };
  for (const d of world.station.devices) if (d.kind === "dynamo") d.assisted = false;
  for (const r of world.crew.residents) {
    if (r.hurt !== null) {
      r.pose = "sleep";
      continue;
    }
    if (r.route.length) travel(world, r);
    else if (r.task) act(world, r, clock, events);
    else r.pose = "idle";
    if (r.speech && world.tick >= r.speech.until) r.speech = null;
  }
  catStep(world);
  // The aerator runs ten minutes in every two hours while there is stock.
  if (fishCount(world.crew.tank) > 0 && clock.minute % 120 < 10) {
    world.station.running.aerator = true;
    const aerator = world.station.devices.find((d) => d.kind === "aerator");
    if (aerator?.kind === "aerator" && aerator.powered) world.crew.tank.aired = true;
  }
  return events;
}

/** The conditions around a person. */
export function surroundings(world: World, r: Resident, clock: Clock) {
  const column = Math.floor(r.x / TILE_SUB);
  const row = Math.floor(r.y / TILE_SUB);
  const room = roomAt(column, row - 1);
  const total = room < 0 ? 1 : world.station.air.total(room) || 1;
  const air = (species: number) =>
    room < 0 ? 0 : (world.station.air.gas[room * 5 + species]! * 1000) / total;
  const badAir = room >= 0 && (air(0) < 190 || air(2) + air(3) > 10);
  const wet = (world.station.water[(row - 1) * DECK.width + column] ?? 0) > 350;
  const evening = clock.minute >= 19 * 60 + 30 || clock.minute < 6 * 60;
  const lampLit =
    world.devices.lamp && devicesOf(world.station, "lamp").some((lamp) => lamp.powered);
  const dark = room === roomIndex("habitation") && evening && !lampLit;
  return { room, badAir, wet, dark };
}

function tickNeeds(world: World, r: Resident, clock: Clock): void {
  const asleep = r.task?.kind === "sleep" && !r.route.length;
  const toiling = !!r.task && TOIL.has(r.task.kind) && !r.route.length;
  const n = r.needs;
  n.satiety = clamp(n.satiety - (asleep ? 2 : 5), 0, 10_000);
  n.energy = clamp(n.energy + (asleep ? 17 : toiling ? -10 : -7), 0, 10_000);
  n.social = clamp(n.social + (r.task?.kind === "chat" ? 60 : asleep ? 0 : -4), 0, 10_000);
  const here = surroundings(world, r, clock);
  r.discomfort = asleep ? null : here.badAir ? "air" : here.wet ? "wet" : here.dark ? "dark" : null;
  const target =
    8500 - (here.badAir ? 4000 : 0) - (here.wet ? 2500 : 0) - (here.dark && !asleep ? 1500 : 0);
  n.comfort = approach(n.comfort, target, 60);
  if (here.badAir) remember(r, "bad_air", -300, clock.now + 180);
  if (here.wet) remember(r, "wet_floor", -200, clock.now + 120);
  r.memories = r.memories.filter((m) => m.until > clock.now);
}

/** A meal window that closes on an awake, unfed person is remembered. */
function missedMeals(r: Resident, clock: Clock): void {
  const spec = residentSpec(r.id);
  mealWindows(spec).forEach(([, to], i) => {
    if (clock.minute !== to || r.task?.kind === "sleep") return;
    if (!r.ate.includes(mealKey(clock.day, i))) remember(r, "missed_meal", -400, clock.now + 360);
  });
}

function stillWanted(world: World, r: Resident, clock: Clock): boolean {
  const t = r.task!;
  const crew = world.crew;
  if (routeCut(r, blocksOf(world))) return false;
  switch (t.kind) {
    case "order": {
      const order = world.station.orders.find((o) => o.id === t.order);
      return !!order && !order.blocked;
    }
    case "harvest":
      return crew.beds[t.cell!]!.ripe > 0;
    case "fill":
      return thirsty(crew.beds[t.cell!]!);
    case "plant":
      return crew.beds[t.cell!]!.seed === null;
    case "sort":
      return !seedToSow(crew, world.inventory);
    case "cook":
      return crew.cooking !== null;
    case "pedal":
      return chargeShare(world) < 0.8;
    case "rescue":
      return crew.residents.find((o) => o.id === t.partner)?.hurt !== null;
    case "muster":
      return crew.muster && clock.now < t.until;
    case "sleep":
    case "habit":
    case "anchor":
    case "rest":
    case "chat":
    case "flee":
      return clock.now < t.until;
    default:
      return true;
  }
}

/** Keep at it unless something clearly more pressing turns up. */
function keeps(current: Task, next: Task): boolean {
  // Danger and alarms cut in at once.
  if (next.score >= 2000 && next.score > current.score) return false;
  // A protected break starts on time, whatever is in hand.
  if (next.kind === "habit" && next.score >= 800 && current.kind !== "sleep") {
    return current.kind === "habit";
  }
  if (current.kind === "eat" || current.kind === "water") return next.score < 900;
  if (current.kind === "sleep") return !(next.kind === "eat" && next.score >= 900);
  if (current.kind === next.kind && current.label === next.label) return true;
  return next.score <= current.score + 120;
}

/** Claim what the choice needs and set off. */
function begin(
  world: World,
  r: Resident,
  choice: Option & { route: Leg[] },
  clock: Clock,
): boolean {
  const crew = world.crew;
  const t: Task = { ...choice.task };
  if (t.kind === "eat") {
    const portion = takePortion(crew);
    if (portion) t.portion = portion.item;
    else {
      const raw = (world.inventory.containers.pantry ?? []).find(
        (s) => s && Number(s.item.slice(1)) >= 265 && Number(s.item.slice(1)) <= 294,
      )?.item;
      const next = raw ? takeItems(world.inventory, [[raw, 1]], ["pantry"]) : null;
      if (!raw || !next) return false;
      world.inventory = next;
      t.portion = raw;
    }
  }
  if (t.kind === "cook") {
    const next = startCooking(crew, world.inventory);
    if (!next) return false;
    world.inventory = next;
    t.total = crew.cooking!.total;
    t.until = clock.now + 90;
  }
  for (const resource of choice.resources) {
    crew.leases.push({ resource, owner: r.id, until: clock.now + LEASE_MINUTES });
  }
  r.task = t;
  r.route = choice.route;
  r.stuck = null;
  return true;
}

/** Whoever you were chatting with joins in if they were only resting. */
function invite(world: World, r: Resident, clock: Clock): void {
  const partner = world.crew.residents.find((o) => o.id === r.task?.partner);
  if (!partner || (partner.task && partner.task.kind !== "rest")) return;
  partner.task = {
    kind: "chat",
    job: null,
    label: `Talking with ${residentSpec(r.id).name}`,
    spot: whereIs(partner) ?? { column: 55, floorRow: 23 },
    progress: 0,
    total: 0,
    score: 180,
    until: clock.now + 20,
    partner: r.id,
  };
  partner.route = [];
}

export function replan(world: World, r: Resident, clock: Clock, events: CrewEvent[]): void {
  if (r.hurt !== null) return;
  if (r.task && !stillWanted(world, r, clock)) release(world, r);
  if (!whereIs(r)) return;
  const { best, passed } = plan(world, r, clock);
  const stranded = passed.find((p) => p.why === "No route there.");
  if (!best) {
    if (!r.task) {
      const why = passed[0]?.why ?? "Nothing to do.";
      r.trace = { chosen: "Standing by", why, passed, minute: clock.now };
    }
    r.stuck = stranded ? `No route: ${stranded.label.toLowerCase()}` : r.stuck;
    return;
  }
  if (r.task && keeps(r.task, best.task)) {
    r.trace = { ...r.trace, passed };
    for (const l of world.crew.leases) if (l.owner === r.id) l.until = clock.now + LEASE_MINUTES;
    return;
  }
  release(world, r);
  if (!begin(world, r, best, clock)) return;
  r.trace = { chosen: best.task.label, why: best.why, passed, minute: clock.now };
  if (stranded) r.stuck = `No route: ${stranded.label.toLowerCase()}`;
  if (r.task!.kind === "chat") invite(world, r, clock);
  if (TOIL.has(r.task!.kind) && hashCell(world.seed, clock.now, r.x % 97, 13) < 0.25) {
    speak(world, r, "work", events);
  }
}

/** A word about whatever is on their mind. */
function remarks(world: World, r: Resident, clock: Clock, events: CrewEvent[]): void {
  const spec = residentSpec(r.id);
  if (r.task?.kind === "sleep") return;
  const here = surroundings(world, r, clock);
  const roll = hashCell(world.seed, clock.now, spec.id.length, 17);
  const pick: LineContext | null = here.badAir
    ? "air"
    : here.wet
      ? "wet"
      : here.dark
        ? "dark"
        : chargeShare(world) < 0.1
          ? "power"
          : r.stuck?.startsWith("No route")
            ? "stuck"
            : r.needs.satiety < 2500
              ? "hungry"
              : r.needs.energy < 2000
                ? "tired"
                : clock.minute === spec.shift[1]
                  ? "rest"
                  : r.task?.kind === "eat" && roll < 0.2
                    ? r.task.portion && dishFor(r.task.portion)
                      ? "meal"
                      : "cold"
                    : r.task?.kind === "chat" && roll < 0.15
                      ? "chat"
                      : r.task?.kind === "rest" && roll < 0.02
                        ? "idle"
                        : null;
  if (pick) speak(world, r, pick, events);
  // Hail you once in a while when you pass.
  if (world.place !== "rig" || clock.now - r.greeted < 360) return;
  const dx = Math.abs(world.motion.x - r.x) / TILE_SUB;
  if (dx < 2.5 && world.motion.y === r.y && speak(world, r, "greet", events)) r.greeted = clock.now;
}

/** Too long somewhere dangerous and they go down. */
function exposure(world: World, r: Resident, events: CrewEvent[]): void {
  if (r.hurt !== null) return;
  const spot = whereIs(r);
  const danger = spot ? dangerAt(world, spot.column, spot.floorRow) : null;
  r.exposure = danger ? r.exposure + 1 : Math.max(0, r.exposure - 1);
  if (r.exposure >= 6) events.push(...collapse(world, r.id));
}

/** The station's own notes, once a day each. */
export function doreen(world: World, key: DoreenNote, events: CrewEvent[]): void {
  const crew = world.crew;
  const { day, now } = clockOf(world);
  if (crew.noted[key] === day) return;
  crew.noted = { ...crew.noted, [key]: day };
  const text = DOREEN_LINES[key];
  crew.notes = [...crew.notes, { minute: now, key, text }].slice(-40);
  if (world.place === "rig" && devicesOf(world.station, "bank").some((b) => b.charge > 0)) {
    events.push({ type: "bark", speaker: "DOREEN", text });
  }
}

function watch(world: World, clock: Clock, events: CrewEvent[]): void {
  if (chargeShare(world) < 0.2) doreen(world, "power", events);
  const bad = ROOMS.some((_, i) => {
    const total = world.station.air.total(i) || 1;
    return (world.station.air.gas[i * 5]! * 1000) / total < 190;
  });
  if (bad) doreen(world, "air", events);
  const hungry = world.crew.residents.some((r) => {
    const window = openMeal(residentSpec(r.id), clock.minute);
    return window !== null && r.needs.satiety < 3000 && !r.ate.includes(mealKey(clock.day, window));
  });
  if (hungry && !world.crew.counter.length && !world.crew.cooking) doreen(world, "noFood", events);
  if (world.crew.residents.some((r) => r.stuck?.startsWith("No route")))
    doreen(world, "noRoute", events);
}

/** A passing word when you go below or come back. */
function departures(world: World, events: CrewEvent[]): void {
  const away = world.place === "sea";
  if (away === world.crew.away) return;
  world.crew.away = away;
  const awake = world.crew.residents.filter((r) => r.task?.kind !== "sleep");
  const speaker = awake[Math.floor(hashCell(world.seed, world.tick, 1, 19) * awake.length)];
  if (speaker) speak(world, speaker, away ? "diverOut" : "diverHome", events, true);
}

/** Each calendar minute: needs, claims, choices and the log. */
export function crewMinute(world: World): CrewEvent[] {
  const events: CrewEvent[] = [];
  const clock = clockOf(world);
  const crew = world.crew;
  crew.leases = crew.leases.filter((l) => l.until > clock.now);
  for (const id of Object.keys(crew.protected) as ResidentId[]) {
    if (crew.protected[id]! <= clock.now) delete crew.protected[id];
  }
  departures(world, events);
  // Trouble makes everyone look up at once.
  const alarm =
    crew.muster ||
    world.station.fires.length > 0 ||
    crew.residents.some((r) => r.hurt !== null) ||
    world.station.orders.some((o) => o.kind === "bail");
  for (const r of crew.residents) {
    tickNeeds(world, r, clock);
    exposure(world, r, events);
    missedMeals(r, clock);
    if (r.task && routeCut(r, blocksOf(world))) release(world, r);
    if (!r.task || clock.minute % 5 === 0 || alarm) replan(world, r, clock, events);
    if (r.hurt === null) remarks(world, r, clock, events);
  }
  catMinute(world, events);
  watch(world, clock, events);
  return events;
}

/** Dawn settles the beds, the tank and yesterday's food. */
export function crewDawn(world: World): CrewEvent[] {
  const events: CrewEvent[] = [];
  const clock = clockOf(world);
  world.crew.barrel = Math.min(BARREL.capacity, world.crew.barrel + BARREL.rain);
  for (const note of growOneDay(world.crew)) doreen(world, note, events);
  for (const note of tankDay(world.crew)) doreen(world, note, events);
  if (spoil(world.crew, clock.now) > 0) doreen(world, "spoiled", events);
  return events;
}

export { within };
