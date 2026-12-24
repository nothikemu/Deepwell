/**
 * The authoritative world: everything that replays. It imports no renderer, browser or clock.
 */
import { DECK, type DeckPlan, type FixtureSpec } from "../content/deck";
import { asTick, type Tick } from "../core/units";
import { CalendarClock, DUSK_MINUTE, type CalendarEvent } from "./calendar";
import { buildDeckGrid } from "./grid/buildGrid";
import type { Grid } from "./grid/Grid";
import { focusTarget, reachable } from "./interaction/interaction";
import {
  countItem,
  createInventory,
  transact,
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

export interface TickInput extends MoveIntent {
  /** Pressed this tick. */
  interact: boolean;
  /** A pointer click names its target; otherwise the focused one is used. */
  interactTarget?: string;
  /** Toggle the hand lamp. */
  lamp: boolean;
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

export type RejectKey = RejectReason | "too_far" | "locked" | "nothing_here" | "not_carried";

export type WorldEvent =
  | MotionEvent
  | CalendarEvent
  | { type: "device_toggled"; device: DeviceId; on: boolean }
  | { type: "container_opened"; container: "crate" | "locker" }
  | { type: "rejected"; reason: RejectKey; target?: string }
  | { type: "transfer"; receipt: Receipt; command: InventoryCommand };

export interface World {
  tick: Tick;
  readonly deck: DeckPlan;
  readonly grid: Grid;
  readonly calendar: CalendarClock;
  motion: MotionState;
  inventory: InventoryState;
  devices: Record<DeviceId, boolean>;
  focusId: string | null;
}

export function createWorld(deck: DeckPlan = DECK): World {
  let inventory = createInventory({
    containers: [
      { id: "pack", size: 12 },
      { id: "locker", size: 8 },
      { id: "crate", size: 6 },
    ],
    quickSlots: 5,
    contents: { pack: [{ item: "I121", count: 1 }], crate: deck.crate },
  });
  const lamp = transact(inventory, { kind: "assignQuick", quick: 0, slot: 0 });
  if (lamp.ok) inventory = lamp.next;

  return {
    tick: asTick(0),
    deck,
    grid: buildDeckGrid(deck),
    calendar: new CalendarClock(),
    motion: spawnMotion(deck.spawn.column, deck.spawn.floorRow),
    inventory,
    devices: { lamp: false, beacon: true, handLamp: false },
    focusId: null,
  };
}

function toggle(world: World, device: DeviceId): WorldEvent {
  const on = !world.devices[device];
  world.devices = { ...world.devices, [device]: on };
  return { type: "device_toggled", device, on };
}

const carriesHandLamp = (world: World) => countItem(world.inventory, "I121", "pack") > 0;

function interact(world: World, target: FixtureSpec | undefined): WorldEvent {
  if (!target) return { type: "rejected", reason: "nothing_here" };
  if (!reachable(target, world.grid, world.motion)) {
    return { type: "rejected", reason: "too_far", target: target.id };
  }
  switch (target.kind) {
    case "switch":
      return toggle(world, target.device ?? "lamp");
    case "crate":
    case "locker":
      return { type: "container_opened", container: target.kind };
    case "gate":
      return { type: "rejected", reason: "locked", target: target.id };
  }
}

/** One 60 Hz motion tick. */
export function stepWorld(world: World, input: TickInput): WorldEvent[] {
  world.tick = asTick(world.tick + 1);
  const events: WorldEvent[] = [];

  const moved = stepMotion(world.motion, input, world.grid, world.deck.ladders);
  world.motion = moved.state;
  events.push(...moved.events);

  const focus = focusTarget(world.deck.fixtures, world.grid, world.motion);
  world.focusId = focus?.id ?? null;

  if (input.lamp) {
    if (carriesHandLamp(world)) events.push(toggle(world, "handLamp"));
    else events.push({ type: "rejected", reason: "not_carried" });
  }
  if (input.interact) {
    const target = input.interactTarget
      ? world.deck.fixtures.find((f) => f.id === input.interactTarget)
      : (focus ?? undefined);
    events.push(interact(world, target));
  }

  events.push(...world.calendar.onTick(world.tick));
  return events;
}

export type WorldCommand = InventoryCommand | { kind: "devAdvanceToDusk" } | { kind: "devReset" };

export type ApplyResult =
  { ok: true; events: WorldEvent[] } | { ok: false; reason: RejectKey; events: WorldEvent[] };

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

/** A committed command: reach, contents and capacity are all rechecked here. */
export function applyCommand(world: World, command: WorldCommand): ApplyResult {
  if (command.kind === "devAdvanceToDusk") {
    return { ok: true, events: world.calendar.advanceTo(DUSK_MINUTE - 1) };
  }
  if (command.kind === "devReset") {
    world.motion = spawnMotion(world.deck.spawn.column, world.deck.spawn.floorRow);
    return { ok: true, events: [] };
  }
  const refuse = (reason: RejectKey): ApplyResult => ({
    ok: false,
    reason,
    events: [{ type: "rejected", reason }],
  });

  for (const container of touchedContainers(command)) {
    if (container === "pack") continue;
    const fixture = world.deck.fixtures.find((f) => f.kind === container);
    if (!fixture || !reachable(fixture, world.grid, world.motion)) return refuse("too_far");
  }

  const result = transact(world.inventory, command);
  if (!result.ok) return refuse(result.reason);
  world.inventory = result.next;
  const events: WorldEvent[] = [{ type: "transfer", receipt: result.receipt, command }];
  if (world.devices.handLamp && !carriesHandLamp(world)) events.push(toggle(world, "handLamp"));
  return { ok: true, events };
}
