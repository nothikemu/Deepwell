/** Port directions for cables, pipes and signal wire. */
import type { Shape } from "../../content/utilities";

export const SIDE = { N: 1, E: 2, S: 4, W: 8 } as const;

export const OPPOSITE: Readonly<Record<number, number>> = { 1: 4, 2: 8, 4: 1, 8: 2 };

/** [side, dx, dy] with y positive down. */
export const NEIGHBOURS: readonly (readonly [number, number, number])[] = [
  [SIDE.N, 0, -1],
  [SIDE.E, 1, 0],
  [SIDE.S, 0, 1],
  [SIDE.W, -1, 0],
];

export type { Shape };

const BASE: Readonly<Record<Shape, number>> = {
  run: SIDE.W | SIDE.E,
  elbow: SIDE.N | SIDE.E,
  junction: SIDE.W | SIDE.N | SIDE.E,
  cutoff: SIDE.W | SIDE.E,
};

/** Clockwise quarter turns: north becomes east. */
export function rotateSides(sides: number, turns: number): number {
  let result = sides;
  for (let i = 0; i < ((turns % 4) + 4) % 4; i += 1) result = ((result << 1) | (result >> 3)) & 15;
  return result;
}

export const shapeSides = (shape: Shape, rotation: number): number =>
  rotateSides(BASE[shape], rotation);
