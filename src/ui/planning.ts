/** Build mode and recipe search, without any page elements, so they can be tested. */
import { getItem, type ItemId } from "../content/items";
import { RECIPES, type Recipe } from "../content/recipes";
import { placeableFor, type Medium } from "../content/utilities";
import { countItem, type InventoryState } from "../sim/inventory/inventory";
import { connect } from "../sim/networks/conductors";
import { shapeSides } from "../sim/networks/sides";
import { deviceName } from "../sim/station/inspect";
import {
  footprint,
  type Device,
  type Order,
  type Segment,
  type StationState,
} from "../sim/station/state";
import { nodeOf, toConductor } from "../sim/station/step";
import {
  placementError,
  REMOVABLE,
  reserved,
  type CraftStation,
  type Target,
} from "../sim/station/work";
import type { Mark } from "../view/marks";

export type Tool =
  { kind: "place"; item: ItemId; count: number } | { kind: "remove" } | { kind: "cancel" };

/** Every placeable part in the pack, once each, then take down and cancel. */
export function buildTools(inventory: InventoryState): Tool[] {
  const items: ItemId[] = [];
  for (const stack of inventory.containers.pack ?? []) {
    if (stack && placeableFor(stack.item) && !items.includes(stack.item)) items.push(stack.item);
  }
  return [
    ...items.map((item) => ({
      kind: "place" as const,
      item,
      count: countItem(inventory, item, "pack"),
    })),
    { kind: "remove" },
    { kind: "cancel" },
  ];
}

export function cursorMark(
  state: StationState,
  inventory: InventoryState,
  tool: Tool,
  x: number,
  y: number,
  rotation: number,
): Mark {
  if (tool.kind === "remove") {
    return { x, y, w: 1, h: 1, tone: removableAt(state, x, y) ? "good" : "bad" };
  }
  if (tool.kind === "cancel") {
    return { x, y, w: 1, h: 1, tone: orderAt(state, x, y) ? "good" : "bad" };
  }
  const part = placeableFor(tool.item)!;
  const spare = countItem(inventory, tool.item, "pack") - reserved(state, tool.item);
  const ok = !placementError(state, tool.item, x, y) && spare > 0;
  if (part.type === "device") return { x, y, w: 2, h: 2, tone: ok ? "good" : "bad" };
  return { x, y, w: 1, h: 1, tone: ok ? "good" : "bad", sides: shapeSides(part.shape, rotation) };
}

const orderSize = (state: StationState, order: Order): [number, number] => {
  if (order.kind === "build") return placeableFor(order.item)?.type === "device" ? [2, 2] : [1, 1];
  if (order.kind === "deck") return [3, 1];
  if (order.kind === "move") return [2, 2];
  if (order.kind !== "service" && order.kind !== "dismantle" && order.kind !== "rotate")
    return [1, 1];
  if (order.kind !== "service" && order.segment !== null) return [1, 1];
  const device = state.devices.find((d) => d.id === order.device);
  return device ? [device.w, device.h] : [1, 1];
};

export function orderMarks(state: StationState): Mark[] {
  return state.orders.map((order) => {
    const [w, h] = orderSize(state, order);
    return { x: order.x, y: order.y, w, h, tone: "queued", progress: order.progress / order.total };
  });
}

export function orderAt(state: StationState, x: number, y: number): Order | undefined {
  return [...state.orders].reverse().find((order) => {
    const [w, h] = orderSize(state, order);
    return x >= order.x && x < order.x + w && y >= order.y && y < order.y + h;
  });
}

const MEDIUM_ORDER = ["bus", "signal", "fresh", "drain"];

/** What "take down" would act on at a cell: a machine first, else the topmost line. */
export function removableAt(state: StationState, x: number, y: number): Target | null {
  const device = state.devices.find(
    (d) => REMOVABLE.includes(d.kind) && footprint(d).some(([cx, cy]) => cx === x && cy === y),
  );
  if (device) return { device: device.id };
  const segments = state.segments
    .filter((s) => s.x === x && s.y === y)
    .sort((a, b) => MEDIUM_ORDER.indexOf(a.medium) - MEDIUM_ORDER.indexOf(b.medium));
  return segments[0] ? { segment: segments[0].id } : null;
}

/** What a medium runs between: the ends that anchor it, and the things worth naming once joined. */
const ENDS: Record<Medium, { anchor: (d: Device) => boolean; served: (d: Device) => boolean }> = {
  bus: {
    anchor: (d) => d.kind === "bank" || d.kind === "dynamo",
    served: (d) =>
      ["fan", "lamp", "kiln", "precision", "range", "aerator", "radio"].includes(d.kind),
  },
  signal: { anchor: (d) => d.kind === "gauge", served: (d) => d.kind === "fan" },
  fresh: {
    anchor: (d) => d.kind === "tank" && d.role === "source",
    served: (d) => d.kind === "tank" && d.role === "sink",
  },
  drain: {
    anchor: (d) => d.kind === "outfall",
    served: (d) => d.kind === "grate" || (d.kind === "tank" && d.role === "sink"),
  },
};
const PREDICTION: Record<Medium, string> = {
  bus: "Will power",
  signal: "Will carry the gauge's call to",
  fresh: "Will feed",
  drain: "Will drain",
};

function joined(state: StationState, segments: readonly Segment[], medium: Medium): Set<string> {
  const ends = ENDS[medium];
  const devices = state.devices.filter((d) => ends.anchor(d) || ends.served(d));
  const networks = connect(
    segments.filter((s) => s.medium === medium).map(toConductor),
    devices.map(nodeOf),
  );
  const found = new Set<string>();
  for (const network of networks) {
    const members = devices.filter((d) => network.nodes.includes(d.id));
    if (!members.some(ends.anchor)) continue;
    for (const d of members) if (ends.served(d)) found.add(d.id);
  }
  return found;
}

/** Compare now with after: what would a part at this spot join up? */
export function predictBuild(
  state: StationState,
  tool: Tool,
  x: number,
  y: number,
  rotation: number,
): string {
  if (tool.kind !== "place") return "";
  const part = placeableFor(tool.item)!;
  if (placementError(state, tool.item, x, y)) return "It can't go here.";
  if (part.type === "device") {
    return part.kind === "fan"
      ? "Draws through a wall duct when it faces one."
      : "Joins any cable that touches it.";
  }
  const added: Segment = {
    id: -1,
    medium: part.medium,
    shape: part.shape,
    rotation,
    x,
    y,
    state: "intact",
    leaking: false,
    liquid: null,
    amount: 0,
  };
  const before = joined(state, state.segments, part.medium);
  const names = [...joined(state, [...state.segments, added], part.medium)]
    .filter((id) => !before.has(id))
    .map((id) => deviceName(state.devices.find((d) => d.id === id)!));
  return names.length
    ? `${PREDICTION[part.medium]}: ${names.join(", ")}.`
    : "Connects nothing yet.";
}

/** A station's recipes, filtered by the product or any part it needs. */
export function searchRecipes(station: CraftStation, query: string): Recipe[] {
  const wanted = query.trim().toLowerCase();
  const matches = (id: ItemId) => getItem(id).name.toLowerCase().includes(wanted);
  return RECIPES.filter(
    (r) =>
      // Installation work is done at the workbench.
      (r.station === "install" ? "bench" : r.station) === station &&
      (!wanted || matches(r.output) || r.inputs.some(([id]) => matches(id))),
  );
}
