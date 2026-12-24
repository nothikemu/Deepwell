/**
 * Generated rock plus what the player has changed. Generation is a pure function of the seed, so
 * unloading a chunk loses nothing: only digging and switches are stored.
 */
import type { ItemId } from "../../content/items";
import {
  CHUNK,
  lootOf,
  REGIONS,
  regionIndexAt,
  Rock,
  SEA_DEPTH,
  SEA_HALF_WIDTH,
} from "../../content/sea";
import { floorDiv, positiveMod } from "../../core/math";
import { hashCell } from "../../core/random";
import { buildLayout, type Lift, type SeaLayout } from "./layout";

/** How far either side of the guaranteed route is always open. */
export const ROUTE_RADIUS = 2.6;

export interface SeaEdits {
  /** Dug cells per chunk, as sorted indexes within the chunk. */
  dug: Record<string, number[]>;
  switches: Record<string, boolean>;
}

export const chunkKey = (cx: number, cy: number) => `${cx},${cy}`;
export const chunkOf = (x: number, y: number) => ({
  cx: floorDiv(x, CHUNK),
  cy: floorDiv(y, CHUNK),
});
export const indexInChunk = (x: number, y: number) =>
  positiveMod(y, CHUNK) * CHUNK + positiveMod(x, CHUNK);

/** Smooth value noise on a lattice `scale` cells apart. */
function noise(seed: number, x: number, y: number, scale: number, salt: number): number {
  const gx = floorDiv(x, scale);
  const gy = floorDiv(y, scale);
  const fx = positiveMod(x, scale) / scale;
  const fy = positiveMod(y, scale) / scale;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const at = (i: number, j: number) => hashCell(seed, gx + i, gy + j, salt);
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * smooth(fx);
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * smooth(fx);
  return top + (bottom - top) * smooth(fy);
}

function distanceToSegment(px: number, py: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t =
    length === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / length));
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}

export class Terrain {
  readonly layout: SeaLayout;
  private readonly chunks = new Map<string, Uint8Array>();
  private readonly guaranteed = new Map<string, ItemId>();

  constructor(readonly seed: number) {
    this.layout = buildLayout(seed);
    this.placeGuaranteed();
  }

  /** The rock as generated, before any digging. */
  generated(x: number, y: number): number {
    if (y < 0) return Rock.water;
    if (x < -SEA_HALF_WIDTH || x >= SEA_HALF_WIDTH || y >= SEA_DEPTH) return Rock.bedrock;
    const { cx, cy } = chunkOf(x, y);
    return this.chunk(cx, cy)[indexInChunk(x, y)]!;
  }

  chunk(cx: number, cy: number): Uint8Array {
    const key = chunkKey(cx, cy);
    let cells = this.chunks.get(key);
    if (!cells) {
      cells = this.generate(cx, cy);
      this.chunks.set(key, cells);
    }
    return cells;
  }

  /** Forget generated chunks; they will be rebuilt exactly as before. */
  unload(): void {
    this.chunks.clear();
  }

  private generate(cx: number, cy: number): Uint8Array {
    const cells = new Uint8Array(CHUNK * CHUNK);
    const x0 = cx * CHUNK;
    const y0 = cy * CHUNK;
    const { route, fills, carves } = this.layout;
    const near = route.slice(1).flatMap((b, i) => {
      const a = route[i]!;
      const lo = Math.min(a[1], b[1]) - 4;
      const hi = Math.max(a[1], b[1]) + 4;
      return hi < y0 || lo > y0 + CHUNK ? [] : [[a, b] as const];
    });
    const overlaps = (r: { x0: number; y0: number; x1: number; y1: number }) =>
      r.x1 >= x0 && r.x0 < x0 + CHUNK && r.y1 >= y0 && r.y0 < y0 + CHUNK;
    const paint = (r: { x0: number; y0: number; x1: number; y1: number }, rock: number) => {
      for (let y = Math.max(r.y0, y0); y <= Math.min(r.y1, y0 + CHUNK - 1); y += 1) {
        for (let x = Math.max(r.x0, x0); x <= Math.min(r.x1, x0 + CHUNK - 1); x += 1) {
          cells[indexInChunk(x, y)] = rock;
        }
      }
    };

    for (let y = y0; y < y0 + CHUNK; y += 1) {
      for (let x = x0; x < x0 + CHUNK; x += 1) {
        const i = indexInChunk(x, y);
        if (y < 0) continue;
        if (x < -SEA_HALF_WIDTH || x >= SEA_HALF_WIDTH || y >= SEA_DEPTH) {
          cells[i] = Rock.bedrock;
          continue;
        }
        const spec = REGIONS[regionIndexAt(y)]!;
        const solid = noise(this.seed, x, y, 9, 1) * 0.65 + noise(this.seed, x, y, 3, 2) * 0.35;
        // The top rows stay open so the way down reads from the gate.
        const open = y < 6 ? y / 6 : 1;
        if (solid < spec.density * open) {
          cells[i] = noise(this.seed, x, y, 5, 3) > 0.62 ? spec.seam : spec.rock;
        }
      }
    }
    for (const fill of fills) if (overlaps(fill)) paint(fill, fill.rock);
    for (const carve of carves) if (overlaps(carve)) paint(carve, Rock.water);
    // The guaranteed route is cut last, so nothing can close it.
    for (let y = Math.max(0, y0); y < y0 + CHUNK; y += 1) {
      for (let x = x0; x < x0 + CHUNK; x += 1) {
        if (near.some(([a, b]) => distanceToSegment(x, y, a, b) <= ROUTE_RADIUS)) {
          cells[indexInChunk(x, y)] = Rock.water;
        }
      }
    }
    return cells;
  }

  private surface(x: number, y: number): boolean {
    const rock = this.generated(x, y);
    if (rock === Rock.water || rock === Rock.bedrock || rock === Rock.timber) return false;
    return [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].some(([dx, dy]) => this.generated(x + dx!, y + dy!) === Rock.water);
  }

  /** Every field offers one of each of its finds near the way in, before chance adds more. */
  private placeGuaranteed(): void {
    REGIONS.forEach((spec, r) => {
      const [wx] = this.layout.route[2 + r * 2]!;
      lootOf(r).forEach((item, k) => {
        const startY = spec.from + 6 + k * 5;
        for (let ring = 0; ring < 30; ring += 1) {
          for (let dx = -ring; dx <= ring; dx += 1) {
            for (const dy of [-ring, ring]) {
              const x = wx + dx;
              const y = Math.max(spec.from, Math.min(spec.to - 1, startY + dy));
              if (this.surface(x, y) && !this.guaranteed.has(`${x},${y}`)) {
                this.guaranteed.set(`${x},${y}`, item);
                return;
              }
            }
          }
        }
      });
    });
  }

  /** The find set in a cell's rock, if any. */
  deposit(x: number, y: number): ItemId | null {
    const fixed = this.guaranteed.get(`${x},${y}`);
    if (fixed) return fixed;
    if (y < 4 || hashCell(this.seed, x, y, 7) >= 0.018 || !this.surface(x, y)) return null;
    const loot = lootOf(regionIndexAt(y));
    return loot[Math.floor(hashCell(this.seed, x, y, 8) * loot.length)]!;
  }
}

const cache = new Map<number, Terrain>();
export function terrainFor(seed: number): Terrain {
  let terrain = cache.get(seed);
  if (!terrain) {
    terrain = new Terrain(seed);
    cache.set(seed, terrain);
  }
  return terrain;
}

export const isDug = (edits: SeaEdits, x: number, y: number): boolean => {
  const { cx, cy } = chunkOf(x, y);
  return edits.dug[chunkKey(cx, cy)]?.includes(indexInChunk(x, y)) ?? false;
};

export function dig(edits: SeaEdits, x: number, y: number): void {
  const { cx, cy } = chunkOf(x, y);
  const key = chunkKey(cx, cy);
  const list = edits.dug[key] ?? [];
  const i = indexInChunk(x, y);
  if (!list.includes(i)) edits.dug = { ...edits.dug, [key]: [...list, i].sort((a, b) => a - b) };
}

/** The rock in a cell as the diver meets it: digging opens it, switches move gates. */
export function cellAt(edits: SeaEdits, terrain: Terrain, x: number, y: number): number {
  if (isDug(edits, x, y)) return Rock.water;
  for (const gate of terrain.layout.gates) {
    const { x0, y0, x1, y1 } = gate.cells;
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
      return edits.switches[gate.id] ? Rock.water : gate.rock;
    }
  }
  return terrain.generated(x, y);
}

export const depositAt = (edits: SeaEdits, terrain: Terrain, x: number, y: number) =>
  isDug(edits, x, y) ? null : terrain.deposit(x, y);

/** Where a counterweight sits on a given tick: rest, travel down, rest, travel up. */
export function liftTop(lift: Lift, tick: number, edits?: SeaEdits): number {
  // A thrown brake holds the car at the top of its shaft.
  if (edits?.switches[lift.brake]) return lift.top;
  const phase = positiveMod(tick + lift.offset, lift.period) / lift.period;
  const span = lift.bottom - lift.top;
  let f: number;
  if (phase < 1 / 6) f = 0;
  else if (phase < 1 / 2) f = (phase - 1 / 6) * 3;
  else if (phase < 2 / 3) f = 1;
  else f = 1 - (phase - 2 / 3) * 3;
  return lift.top + Math.round(span * f);
}

export function inLift(
  terrain: Terrain,
  x: number,
  y: number,
  tick: number,
  edits?: SeaEdits,
): boolean {
  return terrain.layout.lifts.some((lift) => {
    const top = liftTop(lift, tick, edits);
    return x >= lift.x && x < lift.x + lift.width && y >= top && y < top + lift.height;
  });
}
