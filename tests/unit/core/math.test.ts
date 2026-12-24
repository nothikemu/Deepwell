import { describe, expect, it } from "vitest";
import { approach, floorDiv, positiveMod } from "../../../src/core/math";
import { pxPerSecond2ToSubPerTick2, pxPerSecondToSubPerTick } from "../../../src/core/units";
import { createStream } from "../../../src/core/random";
import { chunkOfCell } from "../../../src/sim/grid/chunks";

describe("negative coordinate conversion", () => {
  it("puts cell -1 in chunk -1 at local index 31", () => {
    expect(chunkOfCell(-1, -1)).toEqual({ cx: -1, cy: -1, lx: 31, ly: 31 });
  });

  it("keeps the chunk boundary consistent on both sides of zero", () => {
    expect(chunkOfCell(0, 31)).toEqual({ cx: 0, cy: 0, lx: 0, ly: 31 });
    expect(chunkOfCell(32, -32)).toEqual({ cx: 1, cy: -1, lx: 0, ly: 0 });
    expect(chunkOfCell(-33, 64)).toEqual({ cx: -2, cy: 2, lx: 31, ly: 0 });
  });

  it("uses floor division with a positive remainder", () => {
    expect(floorDiv(-7, 16)).toBe(-1);
    expect(positiveMod(-7, 16)).toBe(9);
  });
});

describe("units", () => {
  it("turns every documented movement constant into an exact integer per tick", () => {
    for (const speed of [92, 64, 230, 140]) {
      expect(Number.isInteger(pxPerSecondToSubPerTick(speed))).toBe(true);
    }
    for (const accel of [780, 950, 680]) {
      expect(Number.isInteger(pxPerSecond2ToSubPerTick2(accel))).toBe(true);
    }
  });

  it("approaches a target without overshooting", () => {
    expect(approach(0, 10, 3)).toBe(3);
    expect(approach(9, 10, 3)).toBe(10);
    expect(approach(5, -5, 4)).toBe(1);
  });
});

describe("seeded streams", () => {
  it("repeat for the same seed and namespace and differ across namespaces", () => {
    const a = createStream(42, "loot", 3, 4);
    const b = createStream(42, "loot", 3, 4);
    const c = createStream(42, "weather", 3, 4);
    const first = [a.next(), a.next(), a.next()];
    expect([b.next(), b.next(), b.next()]).toEqual(first);
    expect([c.next(), c.next(), c.next()]).not.toEqual(first);
    for (const value of first) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
