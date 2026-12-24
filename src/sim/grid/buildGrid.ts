import type { DeckPlan } from "../../content/deck";
import { CellFlag, Grid } from "./Grid";

export function buildDeckGrid(deck: DeckPlan): Grid {
  const grid = new Grid(deck.width, deck.height);
  for (const floor of deck.floors) {
    for (let x = floor.from; x <= floor.to; x += 1) grid.add(x, floor.row, CellFlag.SOLID);
  }
  for (const wall of deck.walls) {
    for (let y = wall.fromRow; y <= wall.toRow; y += 1) grid.add(wall.column, y, CellFlag.WALL);
  }
  for (const gate of deck.gates) {
    for (let y = gate.fromRow; y <= gate.toRow; y += 1) grid.add(gate.column, y, CellFlag.GATE);
  }
  for (const ladder of deck.ladders) {
    const top = ladder.stations[0] ?? 0;
    const bottom = ladder.stations.at(-1) ?? 0;
    for (let y = top; y <= bottom; y += 1) grid.add(ladder.column, y, CellFlag.LADDER);
    // Every station above the bottom is a floor the ladder passes through: make it a hatch.
    for (const row of ladder.stations.slice(0, -1)) {
      const flags = grid.get(ladder.column, row);
      grid.set(ladder.column, row, (flags & ~CellFlag.SOLID) | CellFlag.HATCH);
    }
  }
  return grid;
}
