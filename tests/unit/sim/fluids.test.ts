/** Reference fixtures from the brief's simulation contracts (§06.4). */
import { describe, expect, it } from "vitest";
import { flowPipes, type PipeSegment } from "../../../src/sim/fluids/pipes";
import { separatorCycles } from "../../../src/sim/fluids/separator";
import { WATER_CAPACITY, shareCapacity, waterStep } from "../../../src/sim/fluids/water";
import { SIDE } from "../../../src/sim/networks/sides";

describe("competing water donors", () => {
  it("shares 70 free marks between requests of 80 and 60 as 40 and 30, in either order", () => {
    expect(shareCapacity(70, [80, 60], 0)).toEqual([40, 30]);
    expect(shareCapacity(70, [60, 80], 0)).toEqual([30, 40]);
  });

  it("gives nothing to a blocked recipient and rotates leftover marks", () => {
    expect(shareCapacity(0, [80, 60], 0)).toEqual([0, 0]);
    expect(shareCapacity(1, [5, 5], 0)).toEqual([1, 0]);
    expect(shareCapacity(1, [5, 5], 1)).toEqual([0, 1]);
  });
});

describe("open water", () => {
  // A 4 wide, 3 tall basin: cell index = y * 4 + x.
  const neighbours = () => {
    const below = Int32Array.from({ length: 12 }, (_, i) => (i + 4 < 12 ? i + 4 : -1));
    const left = Int32Array.from({ length: 12 }, (_, i) => (i % 4 ? i - 1 : -1));
    const right = Int32Array.from({ length: 12 }, (_, i) => (i % 4 < 3 ? i + 1 : -1));
    return { below, left, right };
  };

  it("falls, levels and keeps every mark", () => {
    const water = new Int32Array(12);
    water[0] = 990;
    water[1] = 600;
    const cells = neighbours();
    for (let step = 0; step < 60; step += 1) waterStep(water, cells, step);
    expect(water.reduce((a, b) => a + b, 0)).toBe(1590);
    for (let i = 0; i < 8; i += 1) expect(water[i]).toBe(0);
    for (let i = 8; i < 12; i += 1) expect(Math.abs(water[i]! - 397)).toBeLessThanOrEqual(3);
    expect(Math.max(...water)).toBeLessThanOrEqual(WATER_CAPACITY);
  });
});

const run = (cell: number, amount = 0): PipeSegment => ({
  id: cell,
  x: cell,
  y: 0,
  sides: SIDE.W | SIDE.E,
  intact: true,
  liquid: amount > 0 ? "fresh" : null,
  amount,
});

describe("pipes", () => {
  it("accounts for all 37 marks across a split, reconnect and drain", () => {
    const line = [run(0), run(1, 37), run(2), run(3), run(4)];
    const tank = { segment: 4, liquid: "fresh" as const, room: 1000, taken: 0 };
    const split = line.filter((s) => s.id !== 3);
    for (let step = 0; step < 20; step += 1) flowPipes(split, [], [tank], step);
    expect(tank.taken).toBe(0);
    expect(split.reduce((a, s) => a + s.amount, 0)).toBe(37);
    for (let step = 0; step < 20; step += 1) flowPipes(line, [], [tank], step);
    expect(tank.taken).toBe(37);
    expect(line.every((s) => s.amount === 0)).toBe(true);
  });

  it("never mixes liquids in a segment", () => {
    const line = [run(0, 40), run(1)];
    line[1]!.liquid = "waste";
    line[1]!.amount = 10;
    for (let step = 0; step < 5; step += 1)
      flowPipes(line, [], [{ segment: 1, liquid: "fresh", room: 100, taken: 0 }], step);
    expect(line[0]!.amount).toBe(40);
    expect(line[1]!.amount).toBe(10);
  });

  it("fills from a source and hands over to a sink", () => {
    const line = [run(0), run(1), run(2)];
    const source = { segment: 0, liquid: "fresh" as const, available: 120 };
    const sink = { segment: 2, liquid: "fresh" as const, room: 1000, taken: 0 };
    for (let step = 0; step < 30; step += 1) flowPipes(line, [source], [sink], step);
    expect(source.available).toBe(0);
    expect(sink.taken).toBe(120);
  });
});

describe("salt separator", () => {
  it("runs only as many cycles as its smallest output can hold", () => {
    expect(separatorCycles({ input: 120, freshRoom: 1000, brineRoom: 15 })).toEqual({
      cycles: 5,
      used: 50,
      fresh: 35,
      brine: 15,
    });
  });
});
