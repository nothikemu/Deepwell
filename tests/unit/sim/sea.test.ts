import { describe, expect, it } from "vitest";
import { lootOf, REGIONS, Rock, SEA_DEPTH } from "../../../src/content/sea";
import { buildLayout } from "../../../src/sim/dive/layout";
import {
  cellAt,
  chunkOf,
  depositAt,
  dig,
  liftTop,
  Terrain,
  terrainFor,
} from "../../../src/sim/dive/terrain";

const edits = () => ({ dug: {}, switches: {} });

/** Flood fill through open water from the gate. */
function reachable(terrain: Terrain, targets: [number, number][], switches = {}) {
  const state = { dug: {}, switches };
  const seen = new Set<string>(["0,1"]);
  const queue: [number, number][] = [[0, 1]];
  const wanted = new Set(targets.map(([x, y]) => `${x},${y}`));
  while (queue.length && wanted.size) {
    const [x, y] = queue.pop()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (ny < 0 || seen.has(key) || cellAt(state, terrain, nx, ny) !== Rock.water) continue;
      seen.add(key);
      wanted.delete(key);
      queue.push([nx, ny]);
    }
  }
  return [...wanted];
}

describe("generation", () => {
  it("is the same for the same seed and differs between seeds", () => {
    const a = new Terrain(6);
    const b = new Terrain(6);
    const c = new Terrain(7);
    expect(Array.from(a.chunk(0, 2))).toEqual(Array.from(b.chunk(0, 2)));
    expect(Array.from(a.chunk(0, 2))).not.toEqual(Array.from(c.chunk(0, 2)));
  });

  it("rebuilds a chunk identically after unloading it", () => {
    const terrain = new Terrain(3);
    const before = Array.from(terrain.chunk(-1, 4));
    terrain.unload();
    expect(Array.from(terrain.chunk(-1, 4))).toEqual(before);
  });

  it("handles negative columns", () => {
    expect(chunkOf(-1, 0)).toEqual({ cx: -1, cy: 0 });
    expect(chunkOf(-32, 31)).toEqual({ cx: -1, cy: 0 });
    expect(chunkOf(-33, 32)).toEqual({ cx: -2, cy: 1 });
  });

  it.each([1, 6, 11, 42, 99])(
    "keeps every field and shelter reachable for seed %i",
    { timeout: 30_000 },
    (seed) => {
      const terrain = new Terrain(seed);
      const { route, shelters, traces } = terrain.layout;
      const waypoints = route.slice(1);
      const hinged = { shutter: true, mirror: true, trellis: true };
      expect(reachable(terrain, waypoints)).toEqual([]);
      expect(
        reachable(
          terrain,
          shelters.map((s) => [s.x, s.y]),
        ),
      ).toEqual([]);
      expect(
        reachable(
          terrain,
          traces.map((t) => [t.x, t.y]),
          hinged,
        ),
      ).toEqual([]);
    },
  );

  it("offers every find of every field near its way in", () => {
    const terrain = new Terrain(6);
    REGIONS.forEach((spec, r) => {
      const found = new Set<string>();
      for (let y = spec.from; y <= Math.min(spec.to, SEA_DEPTH - 1); y += 1) {
        for (let x = -48; x < 48; x += 1) {
          const item = depositAt(edits(), terrain, x, y);
          if (item) found.add(item);
        }
      }
      for (const item of lootOf(r)) expect(found, `${spec.id} ${item}`).toContain(item);
    });
  });

  it("gives every field a landmark, a shelter, four traces and four fish", () => {
    const layout = buildLayout(6);
    REGIONS.forEach((_, r) => {
      expect(layout.landmarks.filter((l) => l.region === r)).toHaveLength(1);
      expect(layout.shelters.some((s) => s.region === r)).toBe(true);
      expect(layout.traces.filter((t) => t.region === r)).toHaveLength(4);
      expect(layout.schools.filter((s) => s.region === r)).toHaveLength(4);
    });
  });
});

describe("digging", () => {
  it("opens a tunnel across a chunk seam that survives unloading", () => {
    const terrain = terrainFor(6);
    const state = edits();
    for (const x of [30, 31, 32, 33]) dig(state, x, 63);
    terrain.unload();
    for (const x of [30, 31, 32, 33]) expect(cellAt(state, terrain, x, 63)).toBe(Rock.water);
    expect(Object.keys(state.dug).sort()).toEqual(["0,1", "1,1"]);
  });
});

describe("counterweights", () => {
  it("travel their shafts until a brake parks them at the top", () => {
    const { lifts, switches } = buildLayout(6);
    expect(lifts).toHaveLength(2);
    for (const lift of lifts) {
      expect(switches.some((s) => s.gate === lift.brake)).toBe(true);
      const stops = new Set(Array.from({ length: lift.period }, (_, t) => liftTop(lift, t)));
      expect(stops.has(lift.top) && stops.has(lift.bottom)).toBe(true);
      const parked = { dug: {}, switches: { [lift.brake]: true } };
      expect(liftTop(lift, lift.period / 2, parked)).toBe(lift.top);
    }
  });
});
