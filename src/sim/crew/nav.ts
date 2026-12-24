/**
 * Routes across the rig: walk along a floor, climb a ladder, walk on. Columns are cells and may be
 * fractional; a figure at column c stands at the middle of that cell.
 */
import { DECK } from "../../content/deck";
import type { Spot } from "../../content/residents";

export type Leg =
  | { kind: "walk"; column: number }
  | { kind: "climb"; ladder: string; column: number; from: number; to: number };

interface Node {
  column: number;
  row: number;
  ladder: string | null;
}

/** Climbing is slower than walking. */
const CLIMB_COST = 1.4;

export const floorFor = (row: number) => DECK.floors.find((f) => f.row === row);

export function onFloor(spot: Spot): boolean {
  const floor = floorFor(spot.floorRow);
  return !!floor && spot.column >= floor.from && spot.column <= floor.to;
}

function nodes(blocked: readonly string[]): Node[] {
  return DECK.ladders
    .filter((l) => !blocked.includes(l.id))
    .flatMap((l) => l.stations.map((row) => ({ column: l.column, row, ladder: l.id })));
}

/** A stretch of floor that can't be walked through, such as a fire or a sealed door. */
export interface Span {
  row: number;
  from: number;
  to: number;
}

/** The shortest way, or null when there is none. */
export function findRoute(
  from: Spot,
  to: Spot,
  blocked: readonly string[] = [],
  spans: readonly Span[] = [],
): Leg[] | null {
  // Anyone already inside a stretch may still walk out of it.
  const barred = (a: Node, b: Node) =>
    spans.some(
      (s) =>
        s.row === a.row &&
        Math.max(a.column, b.column) > s.from &&
        Math.min(a.column, b.column) < s.to &&
        !(a.column >= s.from && a.column <= s.to),
    );
  if (!onFloor(from) || !onFloor(to)) return null;
  const all: Node[] = [
    { column: from.column, row: from.floorRow, ladder: null },
    { column: to.column, row: to.floorRow, ladder: null },
    ...nodes(blocked),
  ];
  const cost = all.map(() => Infinity);
  const back = all.map(() => -1);
  const done = all.map(() => false);
  cost[0] = 0;
  for (;;) {
    let best = -1;
    for (let i = 0; i < all.length; i += 1) {
      if (!done[i] && cost[i]! < Infinity && (best < 0 || cost[i]! < cost[best]!)) best = i;
    }
    if (best < 0) return null;
    if (best === 1) break;
    done[best] = true;
    const a = all[best]!;
    all.forEach((b, i) => {
      if (done[i]) return;
      let step = Infinity;
      if (a.row === b.row) step = barred(a, b) ? Infinity : Math.abs(a.column - b.column);
      else if (a.ladder !== null && a.ladder === b.ladder)
        step = Math.abs(a.row - b.row) * CLIMB_COST;
      if (cost[best]! + step < cost[i]!) {
        cost[i] = cost[best]! + step;
        back[i] = best;
      }
    });
  }
  const path: number[] = [1];
  while (path[0] !== 0) path.unshift(back[path[0]!]!);
  const legs: Leg[] = [];
  for (let k = 1; k < path.length; k += 1) {
    const a = all[path[k - 1]!]!;
    const b = all[path[k]!]!;
    if (a.row === b.row) {
      if (a.column === b.column) continue;
      const last = legs.at(-1);
      if (last?.kind === "walk") last.column = b.column;
      else legs.push({ kind: "walk", column: b.column });
    } else
      legs.push({ kind: "climb", ladder: a.ladder!, column: a.column, from: a.row, to: b.row });
  }
  return legs;
}

/** Cells walked and climbed, weighted as routes are chosen. */
export function routeCost(from: Spot, legs: readonly Leg[]): number {
  let total = 0;
  let column = from.column;
  for (const leg of legs) {
    if (leg.kind === "walk") total += Math.abs(leg.column - column);
    else total += Math.abs(leg.to - leg.from) * CLIMB_COST;
    column = leg.column;
  }
  return total;
}
