/**
 * The watchkeeper's own hands: repairs, building, dismantling, crafting and pedalling. Orders wait
 * until someone stands close enough, and a part is only used up when the job is done.
 */
import { DECK, type FixtureSpec } from "../../content/deck";
import { CONDITION, PATCH_PARTS, SERVICE_PARTS } from "../../content/hazards";
import { getItem, type ItemId } from "../../content/items";
import { recipeFor, type StationId } from "../../content/recipes";
import { STATION_FIXTURES, TIDE_MOUNT } from "../../content/station";
import { DEVICE_ITEMS, placeableFor, REPAIR_PARTS, SEGMENT_ITEMS } from "../../content/utilities";
import { cancelJob, collectJob, startJob, workJob } from "../crafting/crafting";
import { countItem, giveItems, takeItems, type InventoryState } from "../inventory/inventory";
import { WATER_CAPACITY } from "../fluids/water";
import { floorRowFor, inStation, roomAt, ROOMS } from "./layout";
import {
  createDevice,
  footprint,
  type CraftStation,
  type Order,
  type Segment,
  type StationState,
} from "./state";
import { bail, conditionOf } from "./perils";
import { leakCell } from "./step";

export interface Worker {
  /** Feet position in cells. */
  x: number;
  y: number;
  mode: "ground" | "air" | "ladder";
}

/** Motion ticks of attended work. */
export const WORK_TICKS = {
  repair: 180,
  douse: 180,
  patch: 180,
  bail: 150,
  service: 180,
  move: 240,
  segment: 90,
  device: 180,
  dismantle: 120,
  rotate: 60,
} as const;
/** How far from a job's centre the worker can be, in cells. */
export const WORK_REACH = 1.6;

export type WorkEvent =
  | { type: "work_done"; kind: Order["kind"] }
  | { type: "work_blocked"; reason: "no_part" | "no_room" }
  | { type: "crafted"; output: ItemId };

export type WorkReason = "missing_parts" | "busy" | "not_broken" | "cannot_build" | "occupied";
export type Plan = { ok: true } | { ok: false; reason: WorkReason };

/** Built-in fittings a machine may not stand in front of, as column spans on Works. */
const FITTINGS: readonly [number, number][] = [
  [33, 35],
  [43, 47],
  [48, 48],
  [50, 52],
];

const refuse = (reason: WorkReason): Plan => ({ ok: false, reason });

export const atSite = (worker: Worker, centre: number, floorRow: number): boolean =>
  worker.mode === "ground" &&
  Math.abs(worker.y - floorRow) < 0.01 &&
  Math.abs(worker.x - centre) <= WORK_REACH;

const segmentById = (state: StationState, id: number) => state.segments.find((s) => s.id === id);

/** The best of some interchangeable parts that is in the pack and not already promised. */
const pickPart = (
  state: StationState,
  inventory: InventoryState,
  parts: readonly ItemId[],
): ItemId | null => parts.find((item) => spare(state, inventory, item) >= 1) ?? null;

/** Parts already promised to queued orders. */
export function reserved(state: StationState, item: ItemId): number {
  return state.orders.filter((o) => {
    if (o.kind === "build") return o.item === item;
    if (o.kind === "patch" || o.kind === "service" || o.kind === "deck") return o.item === item;
    if (o.kind !== "repair") return false;
    const segment = segmentById(state, o.segment);
    return segment !== undefined && REPAIR_PARTS[segment.medium] === item;
  }).length;
}

const spare = (state: StationState, inventory: InventoryState, item: ItemId) =>
  countItem(inventory, item, "pack") - reserved(state, item);

type NewOrder = Order extends infer O
  ? O extends Order
    ? Omit<O, "id" | "progress" | "blocked">
    : never
  : never;

function addOrder(state: StationState, order: NewOrder): void {
  state.nextId += 1;
  state.orders.push({ ...order, id: state.nextId, progress: 0, blocked: null });
}

export function queueRepair(state: StationState, inventory: InventoryState, id: number): Plan {
  const segment = segmentById(state, id);
  if (!segment || (segment.state !== "broken" && !segment.leaking)) return refuse("not_broken");
  if (state.orders.some((o) => o.kind === "repair" && o.segment === id)) return refuse("busy");
  const floorRow = floorRowFor(segment.x, segment.y);
  if (floorRow === null) return refuse("cannot_build");
  if (spare(state, inventory, REPAIR_PARTS[segment.medium]) < 1) return refuse("missing_parts");
  addOrder(state, {
    kind: "repair",
    segment: id,
    x: segment.x,
    y: segment.y,
    centre: segment.x + 0.5,
    floorRow,
    total: WORK_TICKS.repair,
  });
  return { ok: true };
}

/** Why a part cannot go at a cell, or null if it can. */
export function placementError(
  state: StationState,
  item: ItemId,
  x: number,
  y: number,
  ignore?: number,
): "cannot_build" | "occupied" | null {
  const part = placeableFor(item);
  if (!part) return "cannot_build";
  if (part.type === "device" && part.kind === "tide") {
    if (x !== TIDE_MOUNT.x || y !== TIDE_MOUNT.y) return "cannot_build";
    const there = state.devices.some((d) => d.kind === "tide");
    const queued = state.orders.some(
      (o) => o.kind === "build" && o.id !== ignore && o.item === item,
    );
    return there || queued ? "occupied" : null;
  }
  const pending = state.orders.filter((o) => o.kind === "build" && o.id !== ignore);
  if (part.type === "segment") {
    if (!inStation(x, y) || floorRowFor(x, y) === null) return "cannot_build";
    const same = (s: { x: number; y: number }) => s.x === x && s.y === y;
    const laid = state.segments.some((s) => s.medium === part.medium && same(s));
    const queued = pending.some((o) => {
      const other = o.kind === "build" ? placeableFor(o.item) : null;
      return other?.type === "segment" && other.medium === part.medium && same(o);
    });
    return laid || queued ? "occupied" : null;
  }
  const room = roomAt(x, y);
  if (room < 0 || roomAt(x + 1, y + 1) !== room || y + 1 !== ROOMS[room]!.y1) return "cannot_build";
  const overlaps = (left: number, width: number) => left < x + 2 && x < left + width;
  const blocked =
    DECK.ladders.some((l) => overlaps(l.column, 1)) ||
    (ROOMS[room]!.floorRow === 30 && FITTINGS.some(([a, b]) => overlaps(a, b - a + 1))) ||
    state.devices.some((d) =>
      footprint(d).some(([cx, cy]) => overlaps(cx, 1) && (cy === y || cy === y + 1)),
    ) ||
    pending.some((o) => {
      const other = o.kind === "build" ? placeableFor(o.item) : null;
      return other?.type === "device" && overlaps(o.x, 2) && o.y === y;
    });
  return blocked ? "occupied" : null;
}

export function queueBuild(
  state: StationState,
  inventory: InventoryState,
  item: ItemId,
  x: number,
  y: number,
  rotation: number,
): Plan {
  const error = placementError(state, item, x, y);
  if (error) return refuse(error);
  if (spare(state, inventory, item) < 1) return refuse("missing_parts");
  const part = placeableFor(item)!;
  const device = part.type === "device";
  const mounted = part.type === "device" && part.kind === "tide";
  addOrder(state, {
    kind: "build",
    item,
    rotation,
    x,
    y,
    centre: mounted ? x - 1 : x + (device ? 1 : 0.5),
    floorRow: mounted ? 36 : floorRowFor(x, y)!,
    total: device ? WORK_TICKS.device : WORK_TICKS.segment,
  });
  return { ok: true };
}

/** Stand beside a fire and beat it out; either side will do. */
export function queueDouse(state: StationState, id: string): Plan {
  const fire = state.fires.find((f) => f.id === id);
  if (!fire) return refuse("cannot_build");
  if (state.orders.some((o) => o.kind === "douse" && o.fire === id)) return refuse("busy");
  const floorRow = floorRowFor(fire.x, fire.y);
  if (floorRow === null) return refuse("cannot_build");
  addOrder(state, {
    kind: "douse",
    fire: id,
    x: fire.x,
    y: fire.y,
    centre: fire.x + 0.5,
    floorRow,
    total: WORK_TICKS.douse,
  });
  return { ok: true };
}

export function queuePatch(state: StationState, inventory: InventoryState, id: string): Plan {
  const breach = state.breaches.find((b) => b.id === id);
  if (!breach) return refuse("not_broken");
  if (state.orders.some((o) => o.kind === "patch" && o.breach === id)) return refuse("busy");
  const item = pickPart(state, inventory, PATCH_PARTS);
  const floorRow = floorRowFor(breach.x, breach.y);
  if (floorRow === null) return refuse("cannot_build");
  if (!item) return refuse("missing_parts");
  addOrder(state, {
    kind: "patch",
    breach: id,
    item,
    x: breach.x,
    y: breach.y,
    centre: breach.x + 0.5,
    floorRow,
    total: WORK_TICKS.patch,
  });
  return { ok: true };
}

/** Scoop the water around one column of a floor over the side. */
export function queueBail(state: StationState, column: number, floorRow: number): Plan {
  if (roomAt(column, floorRow - 1) < 0) return refuse("cannot_build");
  if (
    state.orders.some(
      (o) => o.kind === "bail" && o.floorRow === floorRow && Math.abs(o.x - column) < 3,
    )
  )
    return refuse("busy");
  addOrder(state, {
    kind: "bail",
    x: column,
    y: floorRow - 1,
    centre: column + 0.5,
    floorRow,
    total: WORK_TICKS.bail,
  });
  return { ok: true };
}

export function queueService(state: StationState, inventory: InventoryState, id: string): Plan {
  const d = state.devices.find((o) => o.id === id);
  if (!d || conditionOf(state, id) >= CONDITION.full - 1000) return refuse("not_broken");
  if (state.orders.some((o) => o.kind === "service" && o.device === id)) return refuse("busy");
  const item = pickPart(state, inventory, SERVICE_PARTS);
  const floorRow = d.kind === "tide" ? 36 : floorRowFor(d.x, d.y);
  if (floorRow === null) return refuse("cannot_build");
  if (!item) return refuse("missing_parts");
  addOrder(state, {
    kind: "service",
    device: id,
    item,
    x: d.x,
    y: d.y,
    centre: d.kind === "tide" ? d.x - 1 : d.x + d.w / 2,
    floorRow,
    total: WORK_TICKS.service,
  });
  return { ok: true };
}

export interface Target {
  segment?: number | undefined;
  device?: string | undefined;
}

/** A job on something already there: taking it down or turning it. */
function queueOn(
  state: StationState,
  kind: "dismantle" | "rotate",
  target: Target,
  allowed: (kind: string) => boolean,
): Plan {
  const segment = target.segment === undefined ? undefined : segmentById(state, target.segment);
  const device = segment ? undefined : state.devices.find((d) => d.id === target.device);
  if (!segment && !(device && allowed(device.kind))) return refuse("cannot_build");
  const busy = state.orders.some(
    (o) =>
      (o.kind === "dismantle" || o.kind === "rotate") &&
      o.kind === kind &&
      o.segment === (segment?.id ?? null) &&
      o.device === (device?.id ?? null),
  );
  if (busy) return refuse("busy");
  const x = segment?.x ?? device!.x;
  const y = segment?.y ?? device!.y;
  const floorRow = device?.kind === "tide" ? 36 : floorRowFor(x, y);
  if (floorRow === null) return refuse("cannot_build");
  addOrder(state, {
    kind,
    segment: segment?.id ?? null,
    device: device?.id ?? null,
    x,
    y,
    centre: x + (segment ? 0.5 : device!.w / 2),
    floorRow,
    total: WORK_TICKS[kind],
  });
  return { ok: true };
}

export const REMOVABLE: readonly string[] = ["bank", "dynamo", "fan", "tide"];

export const queueDismantle = (state: StationState, target: Target): Plan =>
  queueOn(state, "dismantle", target, (kind) => REMOVABLE.includes(kind));

/** Only a fan has a facing that matters. */
export const queueRotate = (state: StationState, target: Target): Plan =>
  queueOn(state, "rotate", target, (kind) => kind === "fan");

export function cancelOrder(state: StationState, id: number): void {
  const order = state.orders.find((o) => o.id === id);
  state.orders = state.orders.filter((o) => o.id !== id);
  // A plan taken back leaves no half-drawn deck behind; a finished one stays.
  if (order?.kind === "deck") {
    state.modules = state.modules.filter((m) => m.built || m.id !== order.module);
  }
}

function spill(state: StationState, segment: Segment): void {
  const cell = leakCell(segment);
  if (!cell || segment.amount === 0) return;
  const i = cell[1] * DECK.width + cell[0];
  const held = Math.min(segment.amount, WATER_CAPACITY - state.water[i]!);
  state.water[i]! += held;
  // Whatever the cell cannot hold runs over the side.
  state.ledger.waterOverboard += segment.amount - held;
  segment.amount = 0;
  segment.liquid = null;
}

type Outcome = { inventory: InventoryState } | { blocked: "no_part" | "no_room" };

const spend = (inventory: InventoryState, item: ItemId) =>
  takeItems(inventory, [[item, 1]], ["pack"]);

const MOVABLE = new Set(["bank", "dynamo", "fan"]);

/** Whether a machine could stand somewhere else, ignoring where it stands now. */
export function moveProblem(state: StationState, id: string, x: number, y: number) {
  const d = state.devices.find((o) => o.id === id);
  if (!d || !MOVABLE.has(d.kind)) return "cannot_build" as const;
  const without = { ...state, devices: state.devices.filter((o) => o !== d) };
  return placementError(without, DEVICE_ITEMS[d.kind as "bank" | "dynamo" | "fan"], x, y);
}

/** Shift a machine with everything in it: charge, wear and settings go with it. */
export function queueMove(state: StationState, id: string, x: number, y: number): Plan {
  const problem = moveProblem(state, id, x, y);
  if (problem) return refuse(problem);
  if (state.orders.some((o) => o.kind === "move" && o.device === id)) return refuse("busy");
  const floorRow = floorRowFor(x, y);
  if (floorRow === null) return refuse("cannot_build");
  addOrder(state, {
    kind: "move",
    device: id,
    to: { x, y },
    x,
    y,
    centre: x + 1,
    floorRow,
    total: WORK_TICKS.move,
  });
  return { ok: true };
}

/** Do the finished job, spending its part from the pack. */
export function completeOrder(
  state: StationState,
  inventory: InventoryState,
  order: Order,
): Outcome {
  if (order.kind === "deck") {
    const module = state.modules.find((m) => m.id === order.module);
    if (!module) return { inventory };
    const next = spend(inventory, order.item);
    if (!next) return { blocked: "no_part" };
    state.modules = state.modules.map((m) => (m === module ? { ...m, built: true } : m));
    state.revision += 1;
    return { inventory: next };
  }
  if (order.kind === "move") {
    const d = state.devices.find((o) => o.id === order.device);
    if (!d) return { inventory };
    if (moveProblem(state, order.device, order.to.x, order.to.y)) return { blocked: "no_room" };
    d.x = order.to.x;
    d.y = order.to.y;
    state.revision += 1;
    return { inventory };
  }
  if (order.kind === "douse") {
    state.fires = state.fires.filter((f) => f.id !== order.fire);
    state.revision += 1;
    return { inventory };
  }
  if (order.kind === "bail") {
    for (let x = order.x - 1; x <= order.x + 1; x += 1) {
      if (roomAt(x, order.y) >= 0) bail(state, x, order.y);
    }
    return { inventory };
  }
  if (order.kind === "patch" || order.kind === "service") {
    if (order.kind === "patch" && !state.breaches.some((b) => b.id === order.breach))
      return { inventory };
    const next = spend(inventory, order.item);
    if (!next) return { blocked: "no_part" };
    if (order.kind === "patch") {
      state.breaches = state.breaches.filter((b) => b.id !== order.breach);
    } else {
      const restored = order.item === SERVICE_PARTS[0] ? CONDITION.full : CONDITION.cloth;
      state.condition[order.device] = Math.max(conditionOf(state, order.device), restored);
    }
    state.revision += 1;
    return { inventory: next };
  }
  if (order.kind === "repair") {
    const segment = segmentById(state, order.segment);
    if (!segment) return { inventory };
    const next = takeItems(inventory, [[REPAIR_PARTS[segment.medium], 1]], ["pack"]);
    if (!next) return { blocked: "no_part" };
    if (segment.state === "broken") segment.state = "intact";
    segment.leaking = false;
    state.revision += 1;
    return { inventory: next };
  }
  if (order.kind === "build") {
    if (placementError(state, order.item, order.x, order.y, order.id))
      return { blocked: "no_room" };
    const next = takeItems(inventory, [[order.item, 1]], ["pack"]);
    if (!next) return { blocked: "no_part" };
    place(state, order);
    return { inventory: next };
  }
  if (order.kind === "rotate") {
    if (order.segment !== null) {
      const segment = segmentById(state, order.segment);
      if (segment) segment.rotation = (segment.rotation + 1) % 4;
    } else {
      const fan = state.devices.find((d) => d.id === order.device);
      if (fan?.kind === "fan") fan.direction = fan.direction === "west" ? "east" : "west";
    }
    state.revision += 1;
    return { inventory };
  }
  if (order.segment !== null) {
    const segment = segmentById(state, order.segment);
    if (!segment) return { inventory };
    const item = SEGMENT_ITEMS[segment.medium][segment.shape];
    const next = item ? giveItems(inventory, item, 1, ["pack"]) : inventory;
    if (!next) return { blocked: "no_room" };
    spill(state, segment);
    state.segments = state.segments.filter((s) => s.id !== segment.id);
    state.revision += 1;
    return { inventory: next };
  }
  const device = state.devices.find((d) => d.id === order.device);
  if (
    !device ||
    (device.kind !== "bank" &&
      device.kind !== "dynamo" &&
      device.kind !== "fan" &&
      device.kind !== "tide")
  ) {
    return { inventory };
  }
  const next = giveItems(inventory, DEVICE_ITEMS[device.kind], 1, ["pack"]);
  if (!next) return { blocked: "no_room" };
  if (device.kind === "bank") state.ledger.powerDiscarded += device.charge;
  state.devices = state.devices.filter((d) => d !== device);
  state.revision += 1;
  return { inventory: next };
}

function place(state: StationState, order: Order & { kind: "build" }): void {
  const part = placeableFor(order.item)!;
  state.nextId += 1;
  state.revision += 1;
  const { x, y, rotation } = order;
  if (part.type === "segment") {
    state.segments.push({
      id: state.nextId,
      medium: part.medium,
      shape: part.shape,
      rotation: ((rotation % 4) + 4) % 4,
      x,
      y,
      state: "intact",
      leaking: false,
      liquid: null,
      amount: 0,
    });
    return;
  }
  const id = `${part.kind}.built.${state.nextId}`;
  const spec =
    part.kind === "bank"
      ? { kind: part.kind, id, x, y, charge: 0 }
      : part.kind === "fan"
        ? {
            kind: part.kind,
            id,
            x,
            y,
            direction: rotation % 2 === 0 ? ("west" as const) : ("east" as const),
          }
        : { kind: part.kind, id, x, y };
  state.devices = [...state.devices, createDevice(spec)].sort((a, b) => a.id.localeCompare(b.id));
}

export type { CraftStation };
export const STATIONS: readonly CraftStation[] = ["press", "bench", "kiln", "precision"];

const stationOfRecipe = (station: StationId): CraftStation =>
  station === "install" ? "bench" : station;

export function startCraft(
  state: StationState,
  inventory: InventoryState,
  station: CraftStation,
  output: ItemId,
): { ok: true; inventory: InventoryState } | { ok: false; reason: WorkReason } {
  if (state.crafting[station]) return { ok: false, reason: "busy" };
  const recipe = recipeFor(output);
  if (!recipe || stationOfRecipe(recipe.station) !== station)
    return { ok: false, reason: "cannot_build" };
  state.nextId += 1;
  const result = startJob(inventory, output, state.nextId, ["pack"]);
  if (!result.ok) return { ok: false, reason: "missing_parts" };
  state.crafting[station] = result.job;
  return { ok: true, inventory: result.inventory };
}

export function stopCraft(
  state: StationState,
  inventory: InventoryState,
  station: CraftStation,
): { ok: true; inventory: InventoryState } | { ok: false; reason: "no_room" | "nothing_here" } {
  const job = state.crafting[station];
  if (!job) return { ok: false, reason: "nothing_here" };
  const next = cancelJob(inventory, job, ["pack"]);
  if (!next) return { ok: false, reason: "no_room" };
  state.crafting[station] = null;
  return { ok: true, inventory: next };
}

export function togglePedalling(state: StationState, id: string): boolean {
  const dynamo = state.devices.find((d) => d.id === id);
  if (dynamo?.kind !== "dynamo") return false;
  dynamo.pedalled = !dynamo.pedalled;
  return dynamo.pedalled;
}

const stationSpot = (station: CraftStation) => STATION_FIXTURES.find((f) => f.kind === station)!;
/** The fixture a craft command must be in reach of. */
export const stationFixtureId = (station: CraftStation) => stationSpot(station).id;

/** One motion tick of whatever the worker is standing by. */
export function advanceWork(
  state: StationState,
  inventory: InventoryState,
  worker: Worker,
): { inventory: InventoryState; events: WorkEvent[] } {
  const events: WorkEvent[] = [];
  let pedalling = false;
  for (const d of state.devices) {
    if (d.kind !== "dynamo" || !d.pedalled) continue;
    const floorRow = floorRowFor(d.x, d.y);
    d.pedalled = floorRow !== null && atSite(worker, d.x + d.w / 2, floorRow);
    pedalling ||= d.pedalled;
  }
  if (pedalling) return { inventory, events };

  const order = state.orders.find((o) => atSite(worker, o.centre, o.floorRow));
  if (order) {
    order.progress = Math.min(order.total, order.progress + 1);
    if (order.progress < order.total) return { inventory, events };
    const outcome = completeOrder(state, inventory, order);
    if ("blocked" in outcome) {
      if (order.blocked !== outcome.blocked)
        events.push({ type: "work_blocked", reason: outcome.blocked });
      order.blocked = outcome.blocked;
      return { inventory, events };
    }
    cancelOrder(state, order.id);
    events.push({ type: "work_done", kind: order.kind });
    return { inventory: outcome.inventory, events };
  }

  state.attending = null;
  for (const station of STATIONS) {
    const job = state.crafting[station];
    const spot = stationSpot(station);
    if (!job || !atSite(worker, spot.column + 0.5, spot.floorRow)) continue;
    // A kiln or precision table holds the job until it has power.
    if (station === "kiln" || station === "precision") {
      state.attending = station;
      const bench = state.devices.find((d) => d.kind === station);
      const powered = bench !== undefined && "powered" in bench && bench.powered;
      if (job.progress < job.total && !powered) continue;
    }
    const worked = workJob(job, 1);
    state.crafting[station] = worked;
    const delivered = collectJob(inventory, worked, ["pack"]);
    if (!delivered) continue;
    state.crafting[station] = null;
    events.push({ type: "crafted", output: worked.recipe });
    return { inventory: delivered, events };
  }
  return { inventory, events };
}

export interface Activity {
  label: string;
  /** 0 to 1, or null for work with no end, such as cranking. */
  ratio: number | null;
}

const ORDER_LABELS: Record<Order["kind"], string> = {
  repair: "Mending",
  douse: "Beating out the fire",
  patch: "Patching",
  bail: "Bailing",
  service: "Servicing",
  deck: "Raising the deck",
  move: "Shifting the machine",
  build: "Fitting",
  dismantle: "Taking down",
  rotate: "Turning",
};

/** What the worker is doing right now, in the same order advanceWork chooses it. */
export function activeWork(state: StationState, worker: Worker): Activity | null {
  if (state.devices.some((d) => d.kind === "dynamo" && d.pedalled)) {
    return { label: "Cranking", ratio: null };
  }
  const order = state.orders.find((o) => atSite(worker, o.centre, o.floorRow));
  if (order) {
    const waiting =
      order.blocked === "no_part"
        ? "Waiting for the part"
        : order.blocked
          ? "No room to finish"
          : null;
    return { label: waiting ?? ORDER_LABELS[order.kind], ratio: order.progress / order.total };
  }
  for (const station of STATIONS) {
    const job = state.crafting[station];
    const spot = stationSpot(station);
    if (!job || !atSite(worker, spot.column + 0.5, spot.floorRow)) continue;
    const full = job.progress >= job.total;
    const bench = state.devices.find((d) => d.kind === station);
    const starved = !full && bench !== undefined && "powered" in bench && !bench.powered;
    const making = `Making ${getItem(job.recipe).name}`;
    return {
      label: full ? "No room for it yet" : starved ? "No power. Inspect says why" : making,
      ratio: job.progress / job.total,
    };
  }
  return null;
}

/** Everything on a floor that can be walked up to, beyond the fixed deck fixtures. */
export function stationTargets(state: StationState): FixtureSpec[] {
  const targets: FixtureSpec[] = STATION_FIXTURES.map((f) => ({ ...f }));
  for (const d of state.devices) {
    if (d.kind === "lamp" || d.kind === "grate" || d.kind === "outfall" || d.kind === "vent")
      continue;
    // Benches are reached through their station fixtures.
    if (d.kind === "kiln" || d.kind === "precision") continue;
    const floorRow = d.kind === "tide" ? 36 : floorRowFor(d.x, d.y);
    if (floorRow === null) continue;
    targets.push({ id: d.id, kind: "machine", column: d.x + d.w / 2 - 0.5, floorRow, top: d.y });
  }
  for (const s of state.segments) {
    const faulty = s.state === "broken" || s.leaking;
    if (!faulty && s.shape !== "cutoff") continue;
    const floorRow = floorRowFor(s.x, s.y);
    if (floorRow === null) continue;
    targets.push({
      id: `segment:${s.id}`,
      kind: "segment",
      column: s.x,
      floorRow,
      top: s.y,
      // A fault is what you came over for.
      ...(faulty ? { priority: 16 } : {}),
    });
  }
  return targets;
}
