/**
 * Growing the open decks and taking pieces down again: placement that checks support and space,
 * construction as ordinary work, and removal only when nothing and nobody would be lost.
 */
import { BUILD_ROWS, CANTILEVER, moduleSpec, type ModuleSpec } from "../../content/expansion";
import { DECK, type DeckPlan, type FloorSpan, type WallColumn } from "../../content/deck";
import { TILE_SUB } from "../../core/units";
import { buildDeckGrid } from "../grid/buildGrid";
import { countItem, giveItems, type InventoryState } from "../inventory/inventory";
import type { DeckModule, StationState } from "../station/state";
import type { World } from "../world";

const baseFloor = (row: number): FloorSpan => DECK.floors.find((f) => f.row === row)!;

const covers = (m: { column: number; length: number }, x: number) =>
  x >= m.column && x < m.column + m.length;

/** Every module on a row, planned ones included. */
const onRow = (state: StationState, row: number) => state.modules.filter((m) => m.row === row);

const solidAt = (state: StationState, row: number, x: number, planned = true) => {
  const floor = baseFloor(row);
  return (
    (x >= floor.from && x <= floor.to) ||
    onRow(state, row).some((m) => (planned || m.built) && covers(m, x))
  );
};

/** Cells past the nearest thing that holds weight: the old deck, or a frame's strut. */
function reachPast(state: StationState, row: number, column: number, length: number): number {
  const floor = baseFloor(row);
  const west = column < floor.from;
  const far = west ? column : column + length - 1;
  const supports = [
    west ? floor.from : floor.to,
    ...onRow(state, row)
      .filter((m) => m.kind === "frame" && (west ? m.column < floor.from : m.column > floor.to))
      .map((m) => (west ? m.column : m.column + m.length - 1)),
  ];
  return Math.min(...supports.map((s) => Math.abs(far - s)));
}

export type PlacementProblem = "cannot_build" | "occupied" | "unsupported";

export function moduleProblem(
  state: StationState,
  kind: ModuleSpec["kind"],
  row: number,
  column: number,
): PlacementProblem | null {
  const { length } = moduleSpec(kind);
  if (!(BUILD_ROWS as readonly number[]).includes(row)) return "cannot_build";
  if (column < 2 || column + length > DECK.width - 2) return "cannot_build";
  for (let x = column; x < column + length; x += 1) {
    if (solidAt(state, row, x)) return "occupied";
  }
  // It must join something already standing.
  if (!solidAt(state, row, column - 1, false) && !solidAt(state, row, column + length, false)) {
    return "unsupported";
  }
  if (kind === "span" && reachPast(state, row, column, length) > CANTILEVER) return "unsupported";
  return null;
}

/** The next free place for a module on one side of a deck. */
export function moduleSite(state: StationState, row: number, side: -1 | 1, length: number): number {
  const floor = baseFloor(row);
  let edge = side < 0 ? floor.from : floor.to;
  while (solidAt(state, row, edge + side)) edge += side;
  return side < 0 ? edge - length : edge + 1;
}

export type BuildRefusal = PlacementProblem | "missing_parts" | "busy";

export function queueModule(
  state: StationState,
  inventory: InventoryState,
  kind: ModuleSpec["kind"],
  row: number,
  column: number,
): { ok: true } | { ok: false; reason: BuildRefusal } {
  const problem = moduleProblem(state, kind, row, column);
  if (problem) return { ok: false, reason: problem };
  const spec = moduleSpec(kind);
  if (countItem(inventory, spec.item, "pack") < 1) return { ok: false, reason: "missing_parts" };
  if (state.orders.some((o) => o.kind === "deck")) return { ok: false, reason: "busy" };
  state.nextId += 1;
  const module: DeckModule = {
    id: state.nextId,
    kind,
    row,
    column,
    length: spec.length,
    built: false,
  };
  state.modules = [...state.modules, module];
  // Stand on what's already there, at the edge it grows from.
  const west = solidAt(state, row, column - 1, false);
  state.nextId += 1;
  state.orders.push({
    id: state.nextId,
    kind: "deck",
    module: module.id,
    item: spec.item,
    x: column,
    y: row - 1,
    centre: west ? column - 0.5 : column + spec.length + 0.5,
    floorRow: row,
    progress: 0,
    total: spec.ticks,
    blocked: null,
  });
  return { ok: true };
}

/** Who or what would be left standing on nothing. */
export function removalBlockers(world: World, id: number): string[] {
  const module = world.station.modules.find((m) => m.id === id);
  if (!module) return ["nothing"];
  const floor = baseFloor(module.row);
  const side = module.column < floor.from ? -1 : 1;
  const beyond = onRow(world.station, module.row).some((m) =>
    side < 0 ? m.column < module.column : m.column > module.column,
  );
  const blockers = beyond ? ["another span hangs from it"] : [];
  const on = (x: number, row: number) => row === module.row && covers(module, Math.floor(x));
  if (world.place === "rig" && on(world.motion.x / TILE_SUB, world.motion.y / TILE_SUB)) {
    blockers.push("you're standing on it");
  }
  if (world.crew.residents.some((r) => on(r.x / TILE_SUB, r.y / TILE_SUB))) {
    blockers.push("someone is on it");
  }
  if (on(world.crew.cat.x / TILE_SUB, world.crew.cat.y / TILE_SUB)) blockers.push("Bean is on it");
  if (world.decor.some((d) => d.row === module.row && covers(module, d.column))) {
    blockers.push("something is hanging from it");
  }
  return blockers;
}

/** Take a span down and hand back its kit. */
export function removeModule(world: World, id: number): boolean {
  if (removalBlockers(world, id).length) return false;
  const module = world.station.modules.find((m) => m.id === id)!;
  const next = giveItems(world.inventory, moduleSpec(module.kind).item, 1, ["pack"]);
  if (!next) return false;
  world.inventory = next;
  world.station.modules = world.station.modules.filter((m) => m.id !== id);
  world.station.orders = world.station.orders.filter((o) => o.kind !== "deck" || o.module !== id);
  rebuildDeck(world);
  return true;
}

/** Floors, end walls and the collision grid with every finished span in place. */
export function rebuildDeck(world: World): void {
  const built = world.station.modules.filter((m) => m.built);
  const floors = DECK.floors.map((floor) => {
    const extra = built.filter((m) => m.row === floor.row);
    return {
      ...floor,
      from: Math.min(floor.from, ...extra.map((m) => m.column)),
      to: Math.max(floor.to, ...extra.map((m) => m.column + m.length - 1)),
    };
  });
  const walls = DECK.walls.map((wall): WallColumn => {
    const old = DECK.floors.find(
      (f) => f.row === wall.toRow && (wall.column === f.from - 1 || wall.column === f.to + 1),
    );
    if (!old) return wall;
    const floor = floors.find((f) => f.row === old.row)!;
    return { ...wall, column: wall.column === old.from - 1 ? floor.from - 1 : floor.to + 1 };
  });
  const deck: DeckPlan = { ...DECK, floors, walls };
  world.deck = deck;
  world.grid = buildDeckGrid(deck);
}
