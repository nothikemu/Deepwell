import type { DeckPlan, FloorSpan } from "../../content/deck";
import { buildDeckGrid } from "./buildGrid";
import type { Grid } from "./Grid";

/** A standing actor is 23 px tall, so it needs two clear cells above a floor. */
const bodyClear = (grid: Grid, column: number, floorRow: number): boolean =>
  !grid.isBlocking(column, floorRow - 1) && !grid.isBlocking(column, floorRow - 2);

const covers = (floor: FloorSpan, column: number): boolean =>
  column >= floor.from && column <= floor.to;

/** Returns every broken rule in a deck plan. An empty list means the plan is walkable. */
export function validateDeck(deck: DeckPlan): string[] {
  const problems: string[] = [];
  const inBounds = (x: number, y: number) => x >= 0 && x < deck.width && y >= 0 && y < deck.height;

  for (const floor of deck.floors) {
    if (
      floor.from > floor.to ||
      !inBounds(floor.from, floor.row) ||
      !inBounds(floor.to, floor.row)
    ) {
      problems.push(`floor ${floor.id} is outside the canvas`);
    }
  }
  for (const wall of [...deck.walls, ...deck.gates]) {
    if (!inBounds(wall.column, wall.fromRow) || !inBounds(wall.column, wall.toRow)) {
      problems.push(`wall at column ${wall.column} is outside the canvas`);
    }
  }

  const grid = buildDeckGrid(deck);
  const floorAt = (column: number, row: number) =>
    deck.floors.find((f) => f.row === row && covers(f, column));

  for (const ladder of deck.ladders) {
    const top = ladder.stations[0] ?? 0;
    const bottom = ladder.stations.at(-1) ?? 0;
    ladder.stations.forEach((row, index) => {
      if (index > 0 && row <= (ladder.stations[index - 1] ?? 0)) {
        problems.push(`ladder ${ladder.id} stations are not in order`);
      }
      if (!floorAt(ladder.column, row)) {
        problems.push(`ladder ${ladder.id} has a station with no floor at row ${row}`);
        return;
      }
      for (const column of [ladder.column - 1, ladder.column, ladder.column + 1]) {
        if (!floorAt(column, row) || !bodyClear(grid, column, row)) {
          problems.push(`ladder ${ladder.id} landing at row ${row} is not open`);
          break;
        }
      }
    });
    for (const floor of deck.floors) {
      if (floor.row >= top && floor.row < bottom && covers(floor, ladder.column)) {
        if (!ladder.stations.includes(floor.row)) {
          problems.push(`ladder ${ladder.id} passes ${floor.id} without a hatch`);
        }
      }
    }
  }

  const { column, floorRow } = deck.spawn;
  if (!floorAt(column, floorRow) || !bodyClear(grid, column, floorRow)) {
    problems.push("spawn is not on a clear floor");
  }

  // Walking between any two ladders that share a floor must be possible.
  for (const floor of deck.floors) {
    const columns = deck.ladders
      .filter((l) => l.stations.includes(floor.row) && covers(floor, l.column))
      .map((l) => l.column);
    const min = Math.min(...columns);
    const max = Math.max(...columns);
    for (let x = min; columns.length > 1 && x <= max; x += 1) {
      if (!bodyClear(grid, x, floor.row)) {
        problems.push(`${floor.id} is split between its ladders at column ${x}`);
        break;
      }
    }
    // No floor may end in open air over the sea.
    for (const edge of [floor.from - 1, floor.to + 1]) {
      const continues = deck.floors.some((f) => f.row === floor.row && covers(f, edge));
      if (
        !continues &&
        !(grid.isBlocking(edge, floor.row - 1) && grid.isBlocking(edge, floor.row - 2))
      ) {
        problems.push(`${floor.id} has an unguarded edge at column ${edge}`);
      }
    }
  }

  for (const fixture of deck.fixtures) {
    const near = fixture.kind === "gate" ? [-1, 1] : [0];
    if (!near.some((offset) => floorAt(fixture.column + offset, fixture.floorRow))) {
      problems.push(`fixture ${fixture.id} is not on a floor`);
    }
  }
  for (const kind of ["crate", "locker"] as const) {
    if (deck.fixtures.filter((f) => f.kind === kind).length !== 1) {
      problems.push(`the deck needs exactly one ${kind}`);
    }
  }
  return problems;
}
