/**
 * Which ways are cut, where it's dangerous to stand and where to shelter. Read by the crew's
 * planner and by the walking code.
 */
import { DECK } from "../../content/deck";
import { REFUGES, type Refuge } from "../../content/hazards";
import type { Spot } from "../../content/residents";
import { DOORS } from "../../content/station";
import { TILE_SUB } from "../../core/units";
import { GAS, SPECIES } from "../atmosphere/gas";
import { findRoute, routeCost, type Leg, type Span } from "../crew/nav";
import type { Resident } from "../crew/state";
import { roomAt } from "../station/layout";
import type { World } from "../world";

export interface Blocks {
  ladders: string[];
  spans: Span[];
}

/** Ladders and stretches of floor nobody will use while fire or a sealed door is in the way. */
export function blocksOf(world: World): Blocks {
  const { fires, sealed } = world.station;
  const ladders = [...world.crew.blockedLadders];
  for (const ladder of DECK.ladders) {
    const cut = fires.some(
      (f) => Math.abs(f.x - ladder.column) <= 1.5 && ladder.stations.includes(f.y + 1),
    );
    if (cut) ladders.push(ladder.id);
  }
  const spans: Span[] = fires.map((f) => ({ row: f.y + 1, from: f.x - 0.6, to: f.x + 0.6 }));
  for (const door of DOORS) {
    if (sealed[door.id]) {
      spans.push({ row: door.floorRow, from: door.column - 0.6, to: door.column - 0.4 });
    }
  }
  return { ladders, spans };
}

export type Danger = "fire" | "air" | "water";

/** What makes a spot unsafe to stand in, if anything. */
export function dangerAt(world: World, column: number, floorRow: number): Danger | null {
  const x = Math.floor(column + 0.5);
  if (world.station.fires.some((f) => f.y + 1 === floorRow && Math.abs(f.x - column) <= 4)) {
    return "fire";
  }
  if ((world.station.water[(floorRow - 1) * DECK.width + x] ?? 0) > 500) return "water";
  const room = roomAt(x, floorRow - 1);
  if (room < 0) return null;
  const oxygen = world.station.air.gas[room * SPECIES + GAS.oxygen]!;
  return (oxygen * 1000) / (world.station.air.total(room) || 1) < 150 ? "air" : null;
}

const refugeSafe = (world: World, refuge: Refuge) =>
  !world.station.fires.some(
    (f) => f.y + 1 === refuge.spot.floorRow && Math.abs(f.x - refuge.spot.column) <= 6,
  ) &&
  dangerAt(world, refuge.spot.column, refuge.spot.floorRow) === null &&
  (refuge.indoors || !world.hazards.storm?.blowing);

/** Somewhere safe to go: the mess for a muster, otherwise whatever is nearest. */
export function refugeFor(
  world: World,
  from: Spot,
  blocks: Blocks,
  muster: boolean,
): Refuge | null {
  const reachable = REFUGES.filter((r) => refugeSafe(world, r)).flatMap((refuge) => {
    const route = findRoute(from, refuge.spot, blocks.ladders, blocks.spans);
    return route ? [{ refuge, cost: routeCost(from, route) }] : [];
  });
  if (muster) {
    const mess = reachable.find((r) => r.refuge.id === "mess");
    if (mess) return mess.refuge;
  }
  return reachable.sort((a, b) => a.cost - b.cost)[0]?.refuge ?? null;
}

/** Whether what is left of someone's route now runs into something. */
export function routeCut(r: Resident, blocks: Blocks): boolean {
  let column = r.x / TILE_SUB - 0.5;
  let row = r.y / TILE_SUB;
  return r.route.some((leg: Leg) => {
    if (leg.kind === "climb") {
      const onRungs = Math.abs(row - leg.from) > 0.01 && row !== leg.to;
      column = leg.column;
      row = leg.to;
      return !onRungs && blocks.ladders.includes(leg.ladder);
    }
    const from = column;
    column = leg.column;
    return blocks.spans.some(
      (s) =>
        s.row === Math.round(row) &&
        Math.max(from, leg.column) > s.from &&
        Math.min(from, leg.column) < s.to &&
        !(from >= s.from && from <= s.to),
    );
  });
}
