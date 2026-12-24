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
import { clockOf } from "./crew/planner";
import { buildDeckGrid } from "./grid/buildGrid";
import { ASSIST, RIVAL, type Assist } from "../content/hazards";
import { DOORS } from "../content/station";
import { fishOf } from "../content/sea";
import { help, type HazardEvent } from "./hazard/events";
import { decide } from "./hazard/log";
import { createHazards, type HazardState } from "./hazard/state";
import { TOWN_DECK, type PersonId } from "../content/town";
import { festivalOn, joinFestival } from "./town/festivals";
import { gift, peopleAt, sceneChoose, sceneNext, stopOf, talk } from "./town/people";
import {
  accept,
  cancel,
  deliver,
  expire,
  requestState,
  type RequestRefusal,
} from "./town/requests";
import { buy, raftBuy, sell, type TradeRefusal } from "./town/shop";
import { createTown, type TownState } from "./town/state";
import {
  radioWorks,
  sail,
  sailRefusal,
  sleepInShed,
  voyageChoice,
  voyageTick,
  type SailRefusal,
} from "./town/travel";
import { hazardMinute } from "./hazard/step";
import { terrainFor } from "./dive/terrain";
import { roomAt, roomIndex } from "./station/layout";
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
import { queueModule, rebuildDeck, removeModule, type BuildRefusal } from "./build/expansion";
import { decorate, rename, takeDown, type DecorRefusal } from "./build/decor";
import type { ProjectId } from "../content/projects";
import { followGuide, type Guide } from "./guide";
import {
  createRecord,
  projectAction,
  projectDawn,
  serviceOpen,
  type ProjectAction,
  type ProjectRefusal,
  type ProjectState,
  type Record as StationRecord,
} from "./projects";
import { resolveBoss } from "./dive/dive";
import {
  environmentStep,
  tideRunning,
  type Actor,
  type StationEvent,
  type StepContext,
} from "./station/step";
import {
  advanceWork,
  cancelOrder,
  queueBail,
  queueBuild,
  queueDismantle,
  queueDouse,
  queueMove,
  queuePatch,
  queueRepair,
  queueRotate,
  queueService,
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
/** The east gate is where the boat ties up. */
export const BOAT_GATE = "gate.east";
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
  | RejectReason
  | WorkReason
  | "too_far"
  | "locked"
  | "nothing_here"
  | "not_carried"
  | "no_room"
  | "storm"
  | TradeRefusal
  | RequestRefusal
  | SailRefusal
  | BuildRefusal
  | DecorRefusal
  | ProjectRefusal;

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
  | HazardEvent
  | { type: "planner_opened" }
  | { type: "talk_opened"; who: ResidentId }
  | { type: "travel_opened" }
  | { type: "map_opened" }
  | { type: "shed_opened" }
  | { type: "requests_opened" }
  | { type: "ledger_opened" }
  | { type: "festival_opened" }
  | { type: "person_opened"; who: PersonId }
  | { type: "scene_opened"; who: PersonId }
  | { type: "voyage_started"; to: "town" | "rig" }
  | { type: "voyage_held"; text: string }
  | { type: "arrived"; place: "town" | "rig" }
  | { type: "slept" }
  | { type: "traded"; item: ItemId; count: number; chits: number; bought: boolean }
  | { type: "request_done"; title: string; chits: number; text: string }
  | { type: "festival_joined"; name: string; text: string }
  | { type: "decor_changed" }
  | { type: "raft_opened" }
  | { type: "project"; name: string; stage: string; done: boolean }
  | { type: "reward"; item: ItemId; name: string }
  | { type: "renamed"; name: string }
  | { type: "bed_opened"; bed: number }
  | { type: "tank_opened" }
  | { type: "counter_opened" }
  | { type: "log_opened" }
  | { type: "rejected"; reason: RejectKey; target?: string; part?: ItemId }
  | { type: "transfer"; receipt: Receipt; command: InventoryCommand };

export type Place = "rig" | "sea" | "boat" | "town";

export interface Decoration {
  id: number;
  item: ItemId;
  column: number;
  row: number;
}

export interface World {
  tick: Tick;
  /** Seeds everything generated: the sea below and the weather. */
  readonly seed: number;
  place: Place;
  dive: DiveState;
  /** The rig's floors, including anything built on. */
  deck: DeckPlan;
  grid: Grid;
  readonly calendar: CalendarClock;
  motion: MotionState;
  inventory: InventoryState;
  devices: Record<DeviceId, boolean>;
  station: StationState;
  crew: CrewState;
  hazards: HazardState;
  town: TownState;
  readonly townGrid: Grid;
  /** Yours to name. */
  name: string;
  /** Keepsakes put up around the station. */
  decor: Decoration[];
  projects: Partial<globalThis.Record<ProjectId, ProjectState>>;
  /** How hard the sea is on you. */
  assist: Assist;
  /** The first watch's three small jobs. */
  guide: Guide;
  record: StationRecord;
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
    hazards: createHazards(),
    town: createTown(),
    name: "Station Six",
    decor: [],
    projects: {},
    assist: "watch",
    guide: { step: 0, done: false },
    record: createRecord(),
    townGrid: buildDeckGrid(TOWN_DECK),
    focusId: null,
  };
}

/** The floors and walls underfoot where the watchkeeper is. */
export const gridOf = (world: World): Grid =>
  world.place === "town" ? world.townGrid : world.grid;

/** The stalls, boards and whoever's about in Port Remnant just now. */
function townTargets(world: World): FixtureSpec[] {
  const { day, minute } = world.calendar.snapshot();
  const list: FixtureSpec[] = TOWN_DECK.fixtures.filter(
    (f) => f.kind !== "festival" || festivalOn(day) !== null,
  );
  if (requestState(world, "lamp")?.status === "open") {
    list.push({ id: "lamp.pier", kind: "sign", column: 23, floorRow: 30 });
  }
  for (const { spec, stop } of peopleAt(minute)) {
    list.push({
      id: `person.${spec.id}`,
      kind: "person",
      column: stop.column,
      floorRow: stop.floorRow,
      priority: 4,
    });
  }
  return list;
}

/** Everything that can be walked up to, fixed or built. */
export function worldTargets(world: World): FixtureSpec[] {
  if (world.place === "town") return townTargets(world);
  return [
    ...world.deck.fixtures,
    ...stationTargets(world.station),
    ...crewTargets(world),
    ...troubleTargets(world),
    ...(serviceOpen(world, "neighbourhood")
      ? [{ id: "raft.market", kind: "raft" as const, column: 80, floorRow: 36 }]
      : []),
    ...world.decor.map((d) => ({
      id: `decor.${d.id}`,
      kind: "decor" as const,
      column: d.column,
      floorRow: d.row,
      priority: -4,
    })),
  ];
}

/** Fires, open seams and the puddle you're standing in: things worth walking up to. */
function troubleTargets(world: World): FixtureSpec[] {
  const { fires, breaches } = world.station;
  const list: FixtureSpec[] = fires.map((f) => ({
    id: `fire.${f.id}`,
    kind: "fire",
    column: f.x,
    floorRow: f.y + 1,
    priority: 30,
  }));
  for (const b of breaches) {
    list.push({
      id: `breach.${b.id}`,
      kind: "breach",
      column: b.x,
      floorRow: b.y + 1,
      priority: 24,
    });
  }
  const { x, y, mode } = workerOf(world);
  const column = Math.floor(x);
  const depth = world.station.water[(Math.floor(y) - 1) * world.deck.width + column] ?? 0;
  if (mode === "ground" && depth > 60 && !breaches.some((b) => Math.abs(b.x - column) < 3)) {
    list.push({ id: "bail", kind: "bail", column: x - 0.5, floorRow: Math.floor(y) });
  }
  return list;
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
    // Latched open, then wedged shut, then back to swinging by itself.
    const sealed = station.sealed[target.id] ?? false;
    const latched = station.doors[target.id] ?? false;
    station.sealed = { ...station.sealed, [target.id]: latched };
    station.doors = { ...station.doors, [target.id]: !latched && !sealed };
    if (latched) sealDecision(world, target.id);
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

/** Wedging a door is a decision about whatever is going on behind it. */
function sealDecision(world: World, doorId: string): void {
  const door = DOORS.find((d) => d.id === doorId);
  if (!door) return;
  const rooms = door.rooms.map(roomIndex);
  const now = clockOf(world).now;
  for (const fire of world.station.fires) {
    if (rooms.includes(roomAt(fire.x, fire.y)))
      decide(world.hazards, `fire:${fire.id}`, now, "Wedged the bulkhead door shut.");
  }
  for (const breach of world.station.breaches) {
    if (rooms.includes(roomAt(breach.x, breach.y)))
      decide(world.hazards, `breach:${breach.id}`, now, "Wedged the bulkhead door shut.");
  }
}

function useTown(world: World, target: FixtureSpec): WorldEvent[] {
  if (target.id.startsWith("person.")) {
    const who = target.id.slice("person.".length) as PersonId;
    const events = talk(world, who);
    return events.some((e) => e.type === "scene_opened")
      ? events
      : [...events, { type: "person_opened", who }];
  }
  if (target.id === "lamp.pier") {
    const result = deliver(world, "lamp");
    return result.ok ? result.events : [{ type: "rejected", reason: result.reason }];
  }
  const opens: Partial<Record<FixtureSpec["kind"], WorldEvent>> = {
    boat: { type: "travel_opened" },
    sign: { type: "map_opened" },
    shed: { type: "shed_opened" },
    board: { type: "requests_opened" },
    ledger: { type: "ledger_opened" },
    festival: { type: "festival_opened" },
  };
  return [opens[target.kind] ?? { type: "rejected", reason: "nothing_here" }];
}

function interact(world: World, target: FixtureSpec | undefined): WorldEvent[] {
  if (!target) return [{ type: "rejected", reason: "nothing_here" }];
  if (!reachable(target, gridOf(world), world.motion)) {
    return [{ type: "rejected", reason: "too_far", target: target.id }];
  }
  if (world.place === "town") return useTown(world, target);
  if (target.kind === "decor") {
    const result = takeDown(world, Number(target.id.slice("decor.".length)));
    return [result.ok ? { type: "decor_changed" } : { type: "rejected", reason: result.reason }];
  }
  if (target.kind === "resident") {
    const who = target.id.slice("resident.".length) as ResidentId;
    const r = world.crew.residents.find((o) => o.id === who)!;
    if (r.hurt !== null) {
      const events: WorldEvent[] = [];
      help(world, r, events);
      return events;
    }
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
      if (target.id === BOAT_GATE) return { type: "travel_opened" };
      return { type: "rejected", reason: "locked", target: target.id };
    case "decor":
      return { type: "rejected", reason: "nothing_here" };
    case "raft":
      return { type: "raft_opened" };
    case "boat":
    case "sign":
    case "shed":
    case "board":
    case "ledger":
    case "festival":
    case "person":
      return { type: "rejected", reason: "nothing_here" };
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
    case "fire": {
      const id = target.id.slice("fire.".length);
      const plan = queueDouse(world.station, id);
      return plan.ok || plan.reason === "busy"
        ? { type: "order_queued" }
        : planned(plan, target.id);
    }
    case "breach":
      return planned(
        queuePatch(world.station, world.inventory, target.id.slice("breach.".length)),
        target.id,
        "I445",
      );
    case "bail":
      return planned(
        queueBail(world.station, Math.floor(target.column + 0.5), target.floorRow),
        target.id,
      );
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
  // Yesterday's trade moves today's prices; anything overdue lapses.
  world.town.yesterday = world.town.today;
  world.town.today = {};
  expire(world);
  events.push(...projectDawn(world));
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
  const extra = {
    seed: world.seed,
    storm: world.hazards.storm?.blowing ?? false,
    breach: ASSIST[world.assist].breach,
  };
  if (world.place !== "rig") return { player: AWAY, others, lampSwitch, ...extra };
  const { x, y, mode } = workerOf(world);
  return { player: { x, y, mode }, others, lampSwitch, ...extra };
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
    events.push(...crewMinute(world), ...hazardMinute(world));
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
  const level = ASSIST[world.assist];
  // In harbor the line brings your salvage up with you.
  if (level.keepHaul) world.dive.diver = null;
  else world.inventory = abandon(world.dive, world.inventory);
  const events: WorldEvent[] = [{ type: "rescued", reason }];
  if (world.dive.caches.length > before) events.push({ type: "cache_left" });
  surface(world);
  // Nothing new is sent your way for a couple of hours after a rescue.
  world.hazards.quietUntil = clockOf(world).now + level.rescueMinutes + 120;
  events.push(...advanceOffscreen(world, level.rescueMinutes));
  return events;
}

/** Where the rival's diver is working, when they're out. */
function visitorSpot(world: World): { x: number; y: number; met: boolean } | null {
  const rival = world.hazards.rival;
  if (!rival) return null;
  const items = fishOf(rival.region);
  const school = terrainFor(world.seed).layout.schools.find((s) => s.item === items[0]);
  return school ? { x: school.x + 2, y: school.y, met: rival.met } : null;
}

function stepSea(world: World, input: TickInput): WorldEvent[] {
  const events: WorldEvent[] = [];
  world.dive.visitor = visitorSpot(world);
  const result = stepDive(world.dive, world.inventory, input, world.tick, {
    slack: !tideRunning(world.station.step),
    lit: world.devices.handLamp,
    bite: ASSIST[world.assist].bite,
  });
  world.inventory = result.inventory;
  events.push(...result.events);
  const rival = world.hazards.rival;
  if (rival && result.events.some((e) => e.type === "rival_hailed")) {
    rival.met = true;
    decide(world.hazards, rival.key, clockOf(world).now, "Hailed their diver and traded a nod.");
    world.inventory = giveItems(world.inventory, RIVAL.gift, 1, ["pack"]) ?? world.inventory;
  }
  if (world.devices.handLamp && !carriesHandLamp(world)) events.push(toggle(world, "handLamp"));
  if (result.outcome === "surfaced") {
    surface(world);
    events.push({ type: "surfaced" });
  } else if (result.outcome) events.push(...rescue(world, result.outcome));
  return events;
}

/** A wedged door, or a fire, stops the figure like a wall. Anyone already inside can get out. */
function barStop(world: World, before: MotionState): void {
  const half = (TILE_SUB * 5) / 16;
  const bars = [
    ...DOORS.filter((d) => world.station.sealed[d.id]).map((d) => ({
      row: d.floorRow,
      from: d.column * TILE_SUB,
      to: d.column * TILE_SUB,
    })),
    ...world.station.fires.map((f) => ({
      row: f.y + 1,
      from: (f.x + 0.25) * TILE_SUB,
      to: (f.x + 0.75) * TILE_SUB,
    })),
  ];
  for (const bar of bars) {
    const { x, y } = world.motion;
    if (y !== bar.row * TILE_SUB) continue;
    if (before.x <= bar.from - half && x > bar.from - half) {
      world.motion = { ...world.motion, x: bar.from - half, vx: 0 };
    } else if (before.x >= bar.to + half && x < bar.to + half) {
      world.motion = { ...world.motion, x: bar.to + half, vx: 0 };
    }
  }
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
  } else if (world.place === "boat") {
    world.focusId = null;
    events.push(...voyageTick(world));
  } else if (world.place === "town") events.push(...stepTown(world, input));
  else events.push(...stepRig(world, input));

  const moved = crewMove(world);
  if (moved.some((e) => e.type === "work_done" && e.kind === "deck")) rebuildDeck(world);
  events.push(...moved);
  if (world.tick % ENV_TICKS === 0) events.push(...environment(world));

  const calendar = world.calendar.onTick(world.tick);
  events.push(...calendar);
  if (world.tick % TICKS_PER_MINUTE === 0)
    events.push(...crewMinute(world), ...hazardMinute(world));
  if (calendar.some((e) => e.type === "phase_changed" && e.phase === "dawn"))
    events.push(...dawn(world));
  return events;
}

/** The figure in Port Remnant: walking and talking. */
function stepTown(world: World, input: TickInput): WorldEvent[] {
  const events: WorldEvent[] = [];
  const moved = stepMotion(world.motion, input, world.townGrid, TOWN_DECK.ladders);
  world.motion = moved.state;
  events.push(...moved.events);
  const targets = townTargets(world);
  const focus = focusTarget(targets, world.townGrid, world.motion);
  world.focusId = focus?.id ?? null;
  if (world.motion.x > 86 * TILE_SUB) world.town.seenDeck = true;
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
  return events;
}

/** The figure on the rig: walking, interacting and working. */
function stepRig(world: World, input: TickInput): WorldEvent[] {
  const events: WorldEvent[] = [];
  const before = world.motion;
  const moved = stepMotion(
    world.motion,
    { ...input, wading: standingInWater(world) },
    world.grid,
    world.deck.ladders,
  );
  world.motion = moved.state;
  barStop(world, before);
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
  if (work.events.some((e) => e.type === "work_done" && e.kind === "deck")) rebuildDeck(world);
  followGuide(world);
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
  | { kind: "extend"; module: "span" | "frame"; row: number; column: number }
  | { kind: "removeModule"; id: number }
  /** Shift a machine, contents and all. */
  | { kind: "shift"; device: string; x: number; y: number }
  /** Queue grease or cloth for a worn machine. */
  | { kind: "service"; device: string }
  | { kind: "rename"; name: string }
  | { kind: "decorate"; item: ItemId }
  | { kind: "takeDown"; id: number }
  | { kind: "assist"; level: Assist }
  | { kind: "skipGuide" }
  | { kind: "raftBuy"; item: ItemId; stamp: string }
  | { kind: "project"; id: ProjectId; action: ProjectAction }
  /** What to do with the voice in the Long Receiver. */
  | { kind: "resolve"; choice: "answered" | "kept" | "left" }
  | { kind: "operate"; target: string };

export type DiveCommand = { kind: "dive" } | { kind: "rescue" };

/** The boat, the counters, the board and the people ashore. */
export type TownCommand =
  | { kind: "sail" }
  | { kind: "voyage"; choice: "carry" | "back" }
  | { kind: "shed" }
  | { kind: "watch"; resident: ResidentId | null }
  | { kind: "buy"; person: PersonId; item: ItemId; stamp: string }
  | { kind: "sell"; item: ItemId; count: number; stamp: string }
  | { kind: "talk"; person: PersonId }
  | { kind: "gift"; person: PersonId; item: ItemId }
  | { kind: "sceneNext" }
  | { kind: "sceneChoose"; option: string }
  | { kind: "accept" | "deliver" | "abandon"; request: string }
  | { kind: "festival" };

const TOWN_KINDS: readonly string[] = [
  "sail",
  "voyage",
  "shed",
  "watch",
  "buy",
  "sell",
  "talk",
  "gift",
  "sceneNext",
  "sceneChoose",
  "accept",
  "deliver",
  "abandon",
  "festival",
];

const isTown = (command: WorldCommand): command is TownCommand => TOWN_KINDS.includes(command.kind);

function applyTown(world: World, command: TownCommand): ApplyResult {
  const inTown = world.place === "town";
  const beside = (id: PersonId) => inTown && inReach(world, `person.${id}`);
  const atBoard = (request: string) => {
    if (!inTown) return false;
    if (request === "lamp") return inReach(world, "lamp.pier") || inReach(world, "board.requests");
    return (
      inReach(world, "board.requests") ||
      peopleAt(world.calendar.snapshot().minute).some(({ spec }) =>
        inReach(world, `person.${spec.id}`),
      )
    );
  };
  const outcome = (
    result: { ok: true; events: WorldEvent[] } | { ok: false; reason: RejectKey },
  ) => (result.ok ? accept1(...result.events) : refuse(result.reason));

  switch (command.kind) {
    case "watch":
      world.crew.watch = command.resident;
      return accept1();
    case "voyage":
      return voyageChoice(world, command.choice) ? accept1() : refuse("nothing_here");
    case "sail": {
      const gate = inTown ? "boat.home" : BOAT_GATE;
      if ((world.place !== "rig" && !inTown) || !inReach(world, gate)) return refuse("too_far");
      const reason = sailRefusal(world);
      return reason ? refuse(reason) : accept1(...sail(world));
    }
    case "shed":
      if (!inTown || !inReach(world, "shed")) return refuse("too_far");
      return accept1(...sleepInShed(world));
    case "buy":
      if (!beside(command.person)) return refuse("too_far");
      return outcome(buy(world, command.person, command.item, command.stamp));
    case "sell": {
      const near = peopleAt(world.calendar.snapshot().minute).some(({ spec }) => beside(spec.id));
      if (!near) return refuse("too_far");
      return outcome(sell(world, command.item, command.count, command.stamp));
    }
    case "talk":
      if (!beside(command.person) || !stopOf(command.person, world.calendar.snapshot().minute))
        return refuse("too_far");
      return accept1(...talk(world, command.person));
    case "gift":
      if (!beside(command.person)) return refuse("too_far");
      return outcome(gift(world, command.person, command.item));
    case "sceneNext":
      return sceneNext(world) ? accept1() : refuse("nothing_here");
    case "sceneChoose": {
      const events = sceneChoose(world, command.option);
      return events ? accept1(...events) : refuse("nothing_here");
    }
    case "accept":
      if (!atBoard(command.request)) return refuse("too_far");
      return outcome(accept(world, command.request));
    case "deliver":
      if (!atBoard(command.request)) return refuse("too_far");
      return outcome(deliver(world, command.request));
    case "abandon":
      return outcome(cancel(world, command.request));
    case "festival":
      if (!inTown || !inReach(world, "festival")) return refuse("too_far");
      return outcome(joinFestival(world));
  }
}

export type WorldCommand =
  | TownCommand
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

const accept1 = (...events: WorldEvent[]): ApplyResult => ({ ok: true, events });

const inReach = (world: World, id: string): boolean => {
  const target = worldTargets(world).find((t) => t.id === id);
  return target !== undefined && reachable(target, gridOf(world), world.motion);
};

function applyStation(world: World, command: StationCommand): ApplyResult {
  const station = world.station;
  const queued = (plan: Plan, part?: ItemId): ApplyResult =>
    plan.ok ? accept1({ type: "order_queued" }) : refuse(plan.reason, part);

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
      return accept1();
    case "service":
      return queued(queueService(station, world.inventory, command.device), "I063");
    case "extend": {
      const result = queueModule(
        station,
        world.inventory,
        command.module,
        command.row,
        command.column,
      );
      if (!result.ok) return refuse(result.reason);
      return accept1({ type: "order_queued" });
    }
    case "removeModule":
      if (!removeModule(world, command.id)) return refuse("occupied");
      return accept1();
    case "shift":
      return queued(queueMove(station, command.device, command.x, command.y));
    case "rename": {
      const result = rename(world, command.name);
      return result.ok ? accept1({ type: "renamed", name: world.name }) : refuse(result.reason);
    }
    case "decorate": {
      const result = decorate(world, command.item);
      return result.ok ? accept1({ type: "decor_changed" }) : refuse(result.reason);
    }
    case "raftBuy": {
      if (!inReach(world, "raft.market")) return refuse("too_far");
      const result = raftBuy(world, command.item, command.stamp);
      return result.ok ? accept1(...result.events) : refuse(result.reason);
    }
    case "project": {
      const result = projectAction(world, command.id, command.action);
      return result.ok ? accept1(...result.events) : refuse(result.reason);
    }
    case "resolve": {
      const boss = world.dive.bosses.receiver;
      if (!boss || boss.windows < 3 || !world.dive.diver) return refuse("nothing_here");
      const events: WorldEvent[] = [];
      world.inventory = resolveBoss(
        world.dive,
        world.inventory,
        "receiver",
        command.choice,
        events as DiveEvent[],
      );
      return accept1(...events);
    }
    case "skipGuide":
      world.guide = { step: world.guide.step, done: true };
      return accept1();
    case "assist":
      world.assist = command.level;
      return accept1();
    case "takeDown": {
      if (!inReach(world, `decor.${command.id}`)) return refuse("too_far");
      const result = takeDown(world, command.id);
      return result.ok ? accept1({ type: "decor_changed" }) : refuse(result.reason);
    }
    case "craft": {
      if (!inReach(world, stationFixtureId(command.station))) return refuse("too_far");
      const result = startCraft(station, world.inventory, command.station, command.output);
      if (!result.ok) return refuse(result.reason);
      world.inventory = result.inventory;
      return accept1({ type: "craft_started", output: command.output });
    }
    case "cancelCraft": {
      if (!inReach(world, stationFixtureId(command.station))) return refuse("too_far");
      const result = stopCraft(station, world.inventory, command.station);
      if (!result.ok) return refuse(result.reason);
      world.inventory = result.inventory;
      return accept1();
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
      return accept1();
    }
    case "setRule": {
      if (!inReach(world, command.device)) return refuse("too_far");
      const gauge = station.devices.find((d) => d.id === command.device);
      if (gauge?.kind !== "gauge") return refuse("nothing_here");
      const high = clamp(command.high, 2, MAX_TRACE);
      gauge.rule = { ...gauge.rule, high, low: clamp(command.low, 1, high - 1) };
      station.revision += 1;
      return accept1();
    }
    case "setDelay": {
      if (!inReach(world, command.device)) return refuse("too_far");
      const fan = station.devices.find((d) => d.id === command.device);
      if (fan?.kind !== "fan") return refuse("nothing_here");
      fan.controller = { ...fan.controller, delay: clamp(command.delay, 0, MAX_DELAY), pending: 0 };
      station.revision += 1;
      return accept1();
    }
    case "operate": {
      if (!inReach(world, command.target)) return refuse("too_far");
      const target = worldTargets(world).find((t) => t.id === command.target)!;
      const event = operate(world, target);
      return event.type === "rejected" ? refuse(event.reason, event.part) : accept1(event);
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
    if (world.hazards.storm?.blowing) return refuse("storm");
    startDive(world.dive, world.inventory);
    world.place = "sea";
    return accept1({ type: "dived" });
  }
  if (command.kind === "rescue") {
    if (world.place !== "sea") return refuse("nothing_here");
    return { ok: true, events: rescue(world, "called") };
  }
  if (isTown(command)) return applyTown(world, command);
  // Away from the rig only the pack is to hand, and whatever the radio can carry.
  const radioed = command.kind === "muster" && world.place !== "sea" && radioWorks(world);
  // The choice over the voice is made where it's heard.
  const listening = command.kind === "resolve" && world.place === "sea";
  const allowed = radioed || listening || (isInventory(command) && packOnly(command));
  if (world.place !== "rig" && !allowed) return refuse("too_far");
  if (isCrew(command)) {
    const result = applyCrew(world, command, (id) => inReach(world, id));
    return result.ok ? accept1() : refuse(result.reason);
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
