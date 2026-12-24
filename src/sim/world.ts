/**
 * The authoritative world: everything that replays. It imports no renderer, browser or clock.
 */
import { DECK, type DeckPlan, type FixtureSpec } from "../content/deck";
import type { ItemId } from "../content/items";
import {
  PANTRY_STOCK,
  SPARES,
  STRAINER_BUNDLE,
  STRAINER_CYCLE,
  TIDE_MOUNT,
} from "../content/station";
import type { ResidentId } from "../content/residents";
import { REPAIR_PARTS } from "../content/utilities";
import { clamp } from "../core/math";
import { asTick, TILE_SUB, type Tick } from "../core/units";
import { CalendarClock, DUSK_MINUTE, TICKS_PER_MINUTE, type CalendarEvent } from "./calendar";
import {
  abandon,
  createDiveState,
  startDive,
  stepDive,
  type DiveEvent,
  type DiveState,
} from "./dive/dive";
import {
  applyCrew,
  CREW_KINDS,
  crewTargets,
  petCat,
  talkTo,
  type CrewCommand,
} from "./crew/commands";
import { createCrew, type CrewState } from "./crew/state";
import { crewDawn, crewMinute, crewMove, type CrewEvent } from "./crew/step";
import { shine } from "./crew/garden";
import { buildDeckGrid } from "./grid/buildGrid";
import type { Grid } from "./grid/Grid";
import { focusTarget, reachable } from "./interaction/interaction";
import {
  countItem,
  createInventory,
  giveItems,
  transact,
  type ContainerId,
  type InventoryCommand,
  type InventoryState,
  type Receipt,
  type RejectReason,
} from "./inventory/inventory";
import {
  spawnMotion,
  stepMotion,
  type MotionEvent,
  type MotionState,
  type MoveIntent,
} from "./motion/motion";
import { createStation, type StationState } from "./station/state";
import { environmentStep, type Actor, type StationEvent, type StepContext } from "./station/step";
import {
  advanceWork,
  cancelOrder,
  queueBuild,
  queueDismantle,
  queueRepair,
  queueRotate,
  startCraft,
  stationFixtureId,
  stationTargets,
  stopCraft,
  togglePedalling,
  type CraftStation,
  type Plan,
  type Target,
  type WorkEvent,
  type Worker,
  type WorkReason,
} from "./station/work";

/** The environment runs five times a calendar minute. */
export const ENV_TICKS = 9;
/** A manual override lasts an hour of station time, in environment steps. */
export const OVERRIDE_STEPS = 60 * 5;
/** Highest trace gas threshold, in per mille, and longest fan delay in steps. */
const MAX_TRACE = 100;
const MAX_DELAY = 100;
const CASK_RAIN = 600;
/** The west gate at the landing is the way down. */
export const DIVE_GATE = "gate.west";
/** A rescue takes an hour of station time. */
export const RESCUE_MINUTES = 60;
/** Where the figure steps out of the water. */
const SURFACE_SPOT = { column: 67, floorRow: 36 };
/** Away from every room, so nobody is breathing or opening doors. */
const AWAY: StepContext["player"] = { x: -100, y: 0, mode: "ground" };

export interface TickInput extends MoveIntent {
  /** Pressed this tick. */
  interact: boolean;
  /** A pointer click names its target; otherwise the focused one is used. */
  interactTarget?: string;
  /** Toggle the hand lamp. */
  lamp: boolean;
  /** Below the water: set an anchor. */
  anchor?: boolean;
  /** Below the water: sound the rock around you. */
  scan?: boolean;
}

export const IDLE_INPUT: Readonly<TickInput> = Object.freeze({
  left: false,
  right: false,
  up: false,
  down: false,
  hop: false,
  interact: false,
  lamp: false,
});

export type DeviceId = "lamp" | "beacon" | "handLamp";

export type RejectKey =
  RejectReason | WorkReason | "too_far" | "locked" | "nothing_here" | "not_carried" | "no_room";

export type WorldEvent =
  | MotionEvent
  | CalendarEvent
  | StationEvent
  | WorkEvent
  | { type: "device_toggled"; device: DeviceId; on: boolean }
  | { type: "container_opened"; container: ContainerId }
  | { type: "station_opened"; station: CraftStation }
  | { type: "inspect_opened"; target: string }
  | { type: "operated"; target: string; on: boolean }
  | { type: "order_queued" }
  | { type: "craft_started"; output: ItemId }
  | { type: "salvage_caught"; item: ItemId }
  | DiveEvent
  | CrewEvent
  | { type: "planner_opened" }
  | { type: "talk_opened"; who: ResidentId }
  | { type: "bed_opened"; bed: number }
  | { type: "tank_opened" }
  | { type: "counter_opened" }
  | { type: "log_opened" }
  | { type: "rejected"; reason: RejectKey; target?: string; part?: ItemId }
  | { type: "transfer"; receipt: Receipt; command: InventoryCommand };

export type Place = "rig" | "sea";

export interface World {
  tick: Tick;
  /** Seeds everything generated: the sea below and the weather. */
  readonly seed: number;
  place: Place;
  dive: DiveState;
  readonly deck: DeckPlan;
  readonly grid: Grid;
  readonly calendar: CalendarClock;
  motion: MotionState;
  inventory: InventoryState;
  devices: Record<DeviceId, boolean>;
  station: StationState;
  crew: CrewState;
  focusId: string | null;
}

export function createWorld(deck: DeckPlan = DECK, seed = 6): World {
  let inventory = createInventory({
    containers: [
      { id: "pack", size: 12 },
      { id: "locker", size: 8 },
      { id: "crate", size: 6 },
      { id: "spares", size: 24 },
      { id: "strainer", size: 6 },
      { id: "pantry", size: 24 },
    ],
    quickSlots: 5,
    contents: {
      pack: [{ item: "I121", count: 1 }],
      crate: deck.crate,
      spares: SPARES,
      pantry: [...PANTRY_STOCK],
    },
  });
  const lamp = transact(inventory, { kind: "assignQuick", quick: 0, slot: 0 });
  if (lamp.ok) inventory = lamp.next;

  return {
    tick: asTick(0),
    seed,
    place: "rig",
    dive: createDiveState(seed),
    deck,
    grid: buildDeckGrid(deck),
    calendar: new CalendarClock(),
    motion: spawnMotion(deck.spawn.column, deck.spawn.floorRow),
    inventory,
    devices: { lamp: false, beacon: true, handLamp: false },
    station: createStation(deck.width * deck.height),
    crew: createCrew(),
    focusId: null,
  };
}

/** Everything that can be walked up to, fixed or built. */
export function worldTargets(world: World): FixtureSpec[] {
  return [...world.deck.fixtures, ...stationTargets(world.station), ...crewTargets(world)];
}

export function workerOf(world: World): Worker {
  const { x, y, mode } = world.motion;
  return { x: x / TILE_SUB, y: y / TILE_SUB, mode };
}

function toggle(world: World, device: DeviceId): WorldEvent {
  const on = !world.devices[device];
  world.devices = { ...world.devices, [device]: on };
  return { type: "device_toggled", device, on };
}

const carriesHandLamp = (world: World) => countItem(world.inventory, "I121", "pack") > 0;

const planned = (plan: Plan, target: string, part?: ItemId): WorldEvent =>
  plan.ok
    ? { type: "order_queued" }
    : { type: "rejected", reason: plan.reason, target, ...(part ? { part } : {}) };

/** Doors, levers, cutoffs, dynamos and faults: things you operate by hand. */
function operate(world: World, target: FixtureSpec): WorldEvent {
  const station = world.station;
  const operated = (on: boolean): WorldEvent => {
    station.revision += 1;
    return { type: "operated", target: target.id, on };
  };
  if (target.kind === "door") {
    station.doors = { ...station.doors, [target.id]: !station.doors[target.id] };
    return operated(station.doors[target.id]!);
  }
  if (target.kind === "lever") {
    const vent = station.devices.find((d) => d.id === target.device);
    if (vent?.kind !== "vent") return { type: "rejected", reason: "nothing_here" };
    vent.open = !vent.open;
    return operated(vent.open);
  }
  if (target.kind === "segment") {
    const segment = station.segments.find((s) => `segment:${s.id}` === target.id);
    if (!segment) return { type: "rejected", reason: "nothing_here" };
    if (segment.state === "broken" || segment.leaking) {
      const part = REPAIR_PARTS[segment.medium];
      return planned(queueRepair(station, world.inventory, segment.id), target.id, part);
    }
    segment.state = segment.state === "closed" ? "intact" : "closed";
    return operated(segment.state === "intact");
  }
  const device = station.devices.find((d) => d.id === target.id);
  if (device?.kind === "dynamo") return operated(togglePedalling(station, device.id));
  if (device) return { type: "inspect_opened", target: device.id };
  return { type: "rejected", reason: "nothing_here" };
}

function interact(world: World, target: FixtureSpec | undefined): WorldEvent[] {
  if (!target) return [{ type: "rejected", reason: "nothing_here" }];
  if (!reachable(target, world.grid, world.motion)) {
    return [{ type: "rejected", reason: "too_far", target: target.id }];
  }
  if (target.kind === "resident") {
    const who = target.id.slice("resident.".length) as ResidentId;
    return [...talkTo(world, who), { type: "talk_opened", who }];
  }
  if (target.kind === "cat") return petCat(world);
  return [use(world, target)];
}

function use(world: World, target: FixtureSpec): WorldEvent {
  switch (target.kind) {
    case "switch":
      return toggle(world, target.device === "beacon" ? "beacon" : "lamp");
    case "crate":
    case "locker":
    case "chest":
      return {
        type: "container_opened",
        container: (target.container ?? target.kind) as ContainerId,
      };
    case "gate":
      if (target.id === DIVE_GATE) return { type: "planner_opened" };
      return { type: "rejected", reason: "locked", target: target.id };
    case "press":
    case "bench":
    case "kiln":
    case "precision":
      return { type: "station_opened", station: target.kind };
    case "mount": {
      const tide = world.station.devices.find((d) => d.kind === "tide");
      if (tide) return { type: "inspect_opened", target: tide.id };
      const plan = queueBuild(
        world.station,
        world.inventory,
        "I172",
        TIDE_MOUNT.x,
        TIDE_MOUNT.y,
        0,
      );
      return planned(plan, target.id, "I172");
    }
    case "counter":
      return { type: "counter_opened" };
    case "range":
      return { type: "inspect_opened", target: "range.hab" };
    case "bed":
      return { type: "bed_opened", bed: target.id === "bed.a" ? 0 : 1 };
    case "brood":
      return { type: "tank_opened" };
    case "radio":
      return { type: "log_opened" };
    case "door":
    case "lever":
    case "machine":
    case "segment":
    case "resident":
    case "cat":
      return operate(world, target);
  }
}

/** Once a day, at dawn: salvage in the strainer and rain in the cask. */
function dawn(world: World): WorldEvent[] {
  const events: WorldEvent[] = [];
  const item = STRAINER_CYCLE[world.calendar.snapshot().day % STRAINER_CYCLE.length]!;
  const caught = giveItems(world.inventory, item, STRAINER_BUNDLE, ["strainer"]);
  if (caught) {
    world.inventory = caught;
    events.push({ type: "salvage_caught", item });
  }
  const cask = world.station.devices.find((d) => d.kind === "tank" && d.role === "source");
  if (cask?.kind === "tank") {
    const rain = Math.min(CASK_RAIN, cask.capacity - cask.amount);
    cask.amount += rain;
    world.station.ledger.waterRain += rain;
  }
  events.push(...crewDawn(world));
  return events;
}

/** Where the crew stand, for doors, hatches and breathing. */
function crewActors(world: World): Actor[] {
  return world.crew.residents.map((r) => ({
    x: r.x / TILE_SUB,
    y: r.y / TILE_SUB,
    mode: r.route[0]?.kind === "climb" && r.y % TILE_SUB !== 0 ? "ladder" : "ground",
  }));
}

export function stepContext(world: World): StepContext {
  const others = crewActors(world);
  const lampSwitch = world.devices.lamp;
  if (world.place !== "rig") return { player: AWAY, others, lampSwitch };
  const { x, y, mode } = workerOf(world);
  return { player: { x, y, mode }, others, lampSwitch };
}

/** Loose water at the figure's feet, about a third of a cell, slows walking. */
const WADING_MARKS = 350;

export function standingInWater(world: World): boolean {
  const { x, y } = workerOf(world);
  const cell = (Math.floor(y) - 1) * world.deck.width + Math.floor(x);
  return (world.station.water[cell] ?? 0) >= WADING_MARKS;
}

function surface(world: World): void {
  world.place = "rig";
  world.dive.diver = null;
  world.motion = spawnMotion(SURFACE_SPOT.column, SURFACE_SPOT.floorRow);
}

/** Time passes while the figure is away: the station keeps running and the days turn. */
export function advanceOffscreen(world: World, minutes: number): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let i = 0; i < minutes; i += 1) {
    for (let tick = 0; tick < TICKS_PER_MINUTE; tick += 1) {
      events.push(...crewMove(world));
      if (tick % ENV_TICKS === 0) events.push(...environment(world));
    }
    const calendar = world.calendar.advanceMinute();
    events.push(...calendar);
    events.push(...crewMinute(world));
    if (calendar.some((e) => e.type === "phase_changed" && e.phase === "dawn"))
      events.push(...dawn(world));
  }
  // Nothing said during the lost time is heard afterwards.
  for (const r of world.crew.residents) r.speech = null;
  return events.filter((e) => e.type !== "bark");
}

/** A rescue keeps tools and records; this dive's salvage waits where the diver was. */
function rescue(world: World, reason: "air" | "pressure" | "called"): WorldEvent[] {
  const before = world.dive.caches.length;
  world.inventory = abandon(world.dive, world.inventory);
  const events: WorldEvent[] = [{ type: "rescued", reason }];
  if (world.dive.caches.length > before) events.push({ type: "cache_left" });
  surface(world);
  events.push(...advanceOffscreen(world, RESCUE_MINUTES));
  return events;
}

function stepSea(world: World, input: TickInput): WorldEvent[] {
  const events: WorldEvent[] = [];
  const result = stepDive(world.dive, world.inventory, input, world.tick);
  world.inventory = result.inventory;
  events.push(...result.events);
  if (world.devices.handLamp && !carriesHandLamp(world)) events.push(toggle(world, "handLamp"));
  if (result.outcome === "surfaced") {
    surface(world);
    events.push({ type: "surfaced" });
  } else if (result.outcome) events.push(...rescue(world, result.outcome));
  return events;
}

/** One environment step, with daylight falling on the beds. */
function environment(world: World): StationEvent[] {
  shine(world.crew, world.calendar.snapshot().minute);
  return environmentStep(world.station, stepContext(world), world.deck.width);
}

/** One 60 Hz motion tick. */
export function stepWorld(world: World, input: TickInput): WorldEvent[] {
  world.tick = asTick(world.tick + 1);
  const events: WorldEvent[] = [];
  if (world.place === "sea") {
    world.focusId = null;
    events.push(...stepSea(world, input));
  } else events.push(...stepRig(world, input));

  events.push(...crewMove(world));
  if (world.tick % ENV_TICKS === 0) events.push(...environment(world));

  const calendar = world.calendar.onTick(world.tick);
  events.push(...calendar);
  if (world.tick % TICKS_PER_MINUTE === 0) events.push(...crewMinute(world));
  if (calendar.some((e) => e.type === "phase_changed" && e.phase === "dawn"))
    events.push(...dawn(world));
  return events;
}

/** The figure on the rig: walking, interacting and working. */
function stepRig(world: World, input: TickInput): WorldEvent[] {
  const events: WorldEvent[] = [];
  const moved = stepMotion(
    world.motion,
    { ...input, wading: standingInWater(world) },
    world.grid,
    world.deck.ladders,
  );
  world.motion = moved.state;
  events.push(...moved.events);

  const targets = worldTargets(world);
  const focus = focusTarget(targets, world.grid, world.motion);
  world.focusId = focus?.id ?? null;

  if (input.lamp) {
    if (carriesHandLamp(world)) events.push(toggle(world, "handLamp"));
    else events.push({ type: "rejected", reason: "not_carried" });
  }
  if (input.interact) {
    const target = input.interactTarget
      ? targets.find((f) => f.id === input.interactTarget)
      : (focus ?? undefined);
    events.push(...interact(world, target));
  }

  const work = advanceWork(world.station, world.inventory, workerOf(world));
  world.inventory = work.inventory;
  events.push(...work.events);
  return events;
}

export type StationCommand =
  | { kind: "build"; item: ItemId; x: number; y: number; rotation: number }
  | ({ kind: "dismantle" } & Target)
  | ({ kind: "rotate" } & Target)
  | { kind: "repair"; segment: number }
  | { kind: "cancelOrder"; order: number }
  | { kind: "craft"; station: CraftStation; output: ItemId }
  | { kind: "cancelCraft"; station: CraftStation }
  | { kind: "setFan"; device: string; control: "auto" | "on" | "off" }
  | { kind: "setRank"; device: string; rank: number }
  /** Trace gas thresholds in per mille: fans run above `high` and rest below `low`. */
  | { kind: "setRule"; device: string; low: number; high: number }
  /** Environment steps a fan waits before it obeys a change. */
  | { kind: "setDelay"; device: string; delay: number }
  | { kind: "operate"; target: string };

export type DiveCommand = { kind: "dive" } | { kind: "rescue" };

export type WorldCommand =
  | InventoryCommand
  | StationCommand
  | DiveCommand
  | CrewCommand
  | { kind: "devAdvanceToDusk" }
  | { kind: "devReset" };

export type ApplyResult =
  { ok: true; events: WorldEvent[] } | { ok: false; reason: RejectKey; events: WorldEvent[] };

const INVENTORY_KINDS = ["move", "quickTransfer", "takeAll", "split", "assignQuick"] as const;

/** Below the water only the pack is to hand. */
const packOnly = (command: InventoryCommand): boolean => {
  switch (command.kind) {
    case "assignQuick":
      return true;
    case "split":
      return command.from.container === "pack";
    case "move":
      return command.from.container === "pack" && command.to.container === "pack";
    default:
      return false;
  }
};

const isCrew = (command: WorldCommand): command is CrewCommand => CREW_KINDS.includes(command.kind);

const isInventory = (command: WorldCommand): command is InventoryCommand =>
  (INVENTORY_KINDS as readonly string[]).includes(command.kind);

const touchedContainers = (command: InventoryCommand): string[] => {
  switch (command.kind) {
    case "move":
      return [command.from.container, command.to.container];
    case "quickTransfer":
      return [command.from.container, command.to];
    case "takeAll":
      return [command.from, command.to];
    case "split":
      return [command.from.container];
    case "assignQuick":
      return [];
  }
};

const refuse = (reason: RejectKey, part?: ItemId): ApplyResult => ({
  ok: false,
  reason,
  events: [{ type: "rejected", reason, ...(part ? { part } : {}) }],
});

const accept = (...events: WorldEvent[]): ApplyResult => ({ ok: true, events });

const inReach = (world: World, id: string): boolean => {
  const target = worldTargets(world).find((t) => t.id === id);
  return target !== undefined && reachable(target, world.grid, world.motion);
};

function applyStation(world: World, command: StationCommand): ApplyResult {
  const station = world.station;
  const queued = (plan: Plan, part?: ItemId): ApplyResult =>
    plan.ok ? accept({ type: "order_queued" }) : refuse(plan.reason, part);

  switch (command.kind) {
    case "build":
      return queued(
        queueBuild(station, world.inventory, command.item, command.x, command.y, command.rotation),
        command.item,
      );
    case "dismantle":
      return queued(queueDismantle(station, command));
    case "rotate":
      return queued(queueRotate(station, command));
    case "repair": {
      const segment = station.segments.find((s) => s.id === command.segment);
      return queued(
        queueRepair(station, world.inventory, command.segment),
        segment ? REPAIR_PARTS[segment.medium] : undefined,
      );
    }
    case "cancelOrder":
      cancelOrder(station, command.order);
      return accept();
    case "craft": {
      if (!inReach(world, stationFixtureId(command.station))) return refuse("too_far");
      const result = startCraft(station, world.inventory, command.station, command.output);
      if (!result.ok) return refuse(result.reason);
      world.inventory = result.inventory;
      return accept({ type: "craft_started", output: command.output });
    }
    case "cancelCraft": {
      if (!inReach(world, stationFixtureId(command.station))) return refuse("too_far");
      const result = stopCraft(station, world.inventory, command.station);
      if (!result.ok) return refuse(result.reason);
      world.inventory = result.inventory;
      return accept();
    }
    case "setFan":
    case "setRank": {
      if (!inReach(world, command.device)) return refuse("too_far");
      const fan = station.devices.find((d) => d.id === command.device);
      if (fan?.kind !== "fan") return refuse("nothing_here");
      if (command.kind === "setRank") fan.rank = Math.max(0, Math.min(3, command.rank));
      else {
        fan.controller = {
          ...fan.controller,
          override:
            command.control === "auto"
              ? null
              : { value: command.control === "on", until: station.step + OVERRIDE_STEPS },
        };
      }
      station.revision += 1;
      return accept();
    }
    case "setRule": {
      if (!inReach(world, command.device)) return refuse("too_far");
      const gauge = station.devices.find((d) => d.id === command.device);
      if (gauge?.kind !== "gauge") return refuse("nothing_here");
      const high = clamp(command.high, 2, MAX_TRACE);
      gauge.rule = { ...gauge.rule, high, low: clamp(command.low, 1, high - 1) };
      station.revision += 1;
      return accept();
    }
    case "setDelay": {
      if (!inReach(world, command.device)) return refuse("too_far");
      const fan = station.devices.find((d) => d.id === command.device);
      if (fan?.kind !== "fan") return refuse("nothing_here");
      fan.controller = { ...fan.controller, delay: clamp(command.delay, 0, MAX_DELAY), pending: 0 };
      station.revision += 1;
      return accept();
    }
    case "operate": {
      if (!inReach(world, command.target)) return refuse("too_far");
      const target = worldTargets(world).find((t) => t.id === command.target)!;
      const event = operate(world, target);
      return event.type === "rejected" ? refuse(event.reason, event.part) : accept(event);
    }
  }
}

/** A committed command: reach, contents and capacity are all rechecked here. */
export function applyCommand(world: World, command: WorldCommand): ApplyResult {
  if (command.kind === "devAdvanceToDusk") {
    return { ok: true, events: world.calendar.advanceTo(DUSK_MINUTE - 1) };
  }
  if (command.kind === "devReset") {
    world.motion = spawnMotion(world.deck.spawn.column, world.deck.spawn.floorRow);
    return { ok: true, events: [] };
  }
  if (command.kind === "dive") {
    if (world.place !== "rig" || !inReach(world, DIVE_GATE)) return refuse("too_far");
    startDive(world.dive, world.inventory);
    world.place = "sea";
    return accept({ type: "dived" });
  }
  if (command.kind === "rescue") {
    if (world.place !== "sea") return refuse("nothing_here");
    return { ok: true, events: rescue(world, "called") };
  }
  if (world.place !== "rig" && !(isInventory(command) && packOnly(command)))
    return refuse("too_far");
  if (isCrew(command)) {
    const result = applyCrew(world, command, (id) => inReach(world, id));
    return result.ok ? accept() : refuse(result.reason);
  }
  if (!isInventory(command)) return applyStation(world, command);

  const targets = worldTargets(world);
  for (const container of touchedContainers(command)) {
    if (container === "pack") continue;
    const fixture = targets.find((f) => (f.container ?? f.kind) === container);
    if (!fixture || !reachable(fixture, world.grid, world.motion)) return refuse("too_far");
  }

  const result = transact(world.inventory, command);
  if (!result.ok) return refuse(result.reason);
  world.inventory = result.next;
  const events: WorldEvent[] = [{ type: "transfer", receipt: result.receipt, command }];
  if (world.devices.handLamp && !carriesHandLamp(world)) events.push(toggle(world, "handLamp"));
  return { ok: true, events };
}
