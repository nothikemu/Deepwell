/** Reference fixtures from the brief's simulation contracts (§06.3). */
import { describe, expect, it } from "vitest";
import { createStream } from "../../../src/core/random";
import {
  GasField,
  OUTSIDE_AIR,
  transportGas,
  type Face,
  type TransportOptions,
} from "../../../src/sim/atmosphere/gas";

const pair = (a: number[], b: number[]) => {
  const field = new GasField(2);
  field.set(0, a);
  field.set(1, b);
  return field;
};
const joined: Face[] = [{ a: 0, b: 1, vertical: false, open: true }];
const options = (overrides: Partial<TransportOptions> = {}): TransportOptions => ({
  bulk: true,
  swap: true,
  faces: joined,
  debt: new Int32Array(64),
  ...overrides,
});
const run = (field: GasField, opts: TransportOptions, steps: number) => {
  for (let i = 0; i < steps; i += 1) transportGas(field, opts);
};

describe("gas transport reference fixtures", () => {
  it("moves a forced packet with the donor's composition, whatever the face order", () => {
    const results = [false, true].map((reverse) => {
      const field = pair([160, 640], [200, 0]);
      transportGas(
        field,
        options({ bulk: false, swap: false, forced: [{ from: 0, to: 1, amount: 100 }], reverse }),
      );
      return [field.mix(0), field.mix(1)];
    });
    expect(results[0]).toEqual([
      [140, 560, 0, 0, 0],
      [220, 80, 0, 0, 0],
    ]);
    expect(results[1]).toEqual(results[0]);
  });

  it("mixes disjoint species at equal pressure without moving total gas", () => {
    const field = pair([1000], [0, 1000]);
    run(field, options(), 40);
    expect(field.total(0)).toBe(1000);
    expect(field.total(1)).toBe(1000);
    const difference = Math.abs(field.mix(0)[0]! - field.mix(1)[0]!);
    expect(difference).toBeLessThan(100);
  });

  it("exchanges nothing through a sealed face in 6,000 steps", () => {
    const field = pair([220, 780], [1500, 0, 300]);
    const sealed = [{ ...joined[0]!, open: false }];
    run(field, options({ faces: sealed }), 6000);
    expect(field.mix(0)).toEqual([220, 780, 0, 0, 0]);
    expect(field.mix(1)).toEqual([1500, 0, 300, 0, 0]);
  });
});

describe("gas transport behaviour", () => {
  it("equalises pressure", () => {
    const field = pair([400, 1600], [0, 0]);
    run(field, options(), 80);
    expect(Math.abs(field.total(0) - field.total(1))).toBeLessThanOrEqual(2);
    expect(field.total(0) + field.total(1)).toBe(2000);
  });

  it("gives a half flooded cell half the gas at equal pressure", () => {
    const field = pair([220, 780], [220, 780]);
    field.volume[1] = 500;
    run(field, options(), 80);
    expect(field.total(1)).toBeLessThan(field.total(0) * 0.55);
    expect(field.total(0) + field.total(1)).toBe(2000);
  });

  it("conserves every species on a random network and never goes negative", () => {
    const stream = createStream(9, "fuzz");
    const field = new GasField(24);
    for (let i = 0; i < 24; i += 1) {
      field.set(i, [
        stream.int(900),
        stream.int(900),
        stream.int(50),
        stream.int(10),
        stream.int(30),
      ]);
      field.volume[i] = 10 + stream.int(990);
    }
    const faces: Face[] = [];
    for (let i = 0; i < 24; i += 1) {
      for (const j of [i + 1, i + 6]) {
        if (j < 24) faces.push({ a: i, b: j, vertical: j === i + 6, open: stream.next() > 0.2 });
      }
    }
    const before = field.sum();
    const debt = new Int32Array(faces.length);
    run(field, options({ faces, debt }), 600);
    expect(field.sum()).toEqual(before);
    expect(Math.min(...field.gas)).toBeGreaterThanOrEqual(0);
  });

  it("lets a flap only push out, recorded in the boundary ledger", () => {
    const field = pair([160, 640, 200], [220, 780]);
    const ledger = { inflow: [0, 0, 0, 0, 0], outflow: [0, 0, 0, 0, 0] };
    run(field, options({ faces: [], ports: [{ cell: 0, open: true, kind: "flap" }], ledger }), 50);
    expect(field.mix(0)).toEqual([160, 640, 200, 0, 0]);
    field.set(1, [220, 780]);
    field.set(0, [320, 1280, 400]);
    run(field, options({ faces: [], ports: [{ cell: 0, open: true, kind: "flap" }], ledger }), 50);
    expect(field.total(0)).toBeLessThan(1100);
    expect(ledger.inflow).toEqual([0, 0, 0, 0, 0]);
    expect(ledger.outflow[2]).toBeGreaterThan(0);
  });

  it("exchanges with outside air through an open vent, ledgering both directions", () => {
    const field = pair([50, 950], [220, 780]);
    const ledger = { inflow: [0, 0, 0, 0, 0], outflow: [0, 0, 0, 0, 0] };
    const before = field.mix(0);
    run(field, options({ faces: [], ports: [{ cell: 0, open: true, kind: "vent" }], ledger }), 200);
    expect(field.mix(0)[0]).toBeGreaterThan(200);
    const after = field.mix(0);
    for (let s = 0; s < 5; s += 1) {
      expect(before[s]! + ledger.inflow[s]! - ledger.outflow[s]!).toBe(after[s]);
    }
    expect(OUTSIDE_AIR[0]).toBe(220);
  });

  it("drives a fan packet against the pressure gradient", () => {
    const field = pair([220, 780], [220, 780]);
    run(field, options({ bulk: false, swap: false, fans: [{ from: 0, to: 1, amount: 50 }] }), 4);
    expect(field.total(0)).toBe(800);
    expect(field.total(1)).toBe(1200);
  });
});

describe("openings", () => {
  it("limits how much a narrow opening passes per step", () => {
    const field = new GasField(2);
    field.volume.fill(100000);
    field.set(0, [30000, 90000]);
    field.set(1, [22000, 78000]);
    const faces: Face[] = [{ a: 0, b: 1, vertical: false, open: true, bulkCap: 500, swapCap: 100 }];
    const before = field.total(0);
    transportGas(field, options({ faces, swap: false }));
    expect(before - field.total(0)).toBe(500);
    const oxygen = field.mix(0)[0]!;
    transportGas(field, options({ faces, bulk: false }));
    expect(oxygen - field.mix(0)[0]!).toBeLessThanOrEqual(100);
    expect(oxygen - field.mix(0)[0]!).toBeGreaterThan(0);
  });

  it("lets methane drift up and sulfide drift down without moving pressure", () => {
    const field = pair([220, 680, 0, 100], [220, 680, 100, 0]);
    const faces: Face[] = [{ a: 0, b: 1, vertical: true, open: true }];
    for (let i = 0; i < 400; i += 1) transportGas(field, options({ faces, bulk: false }));
    expect(field.total(0)).toBe(1000);
    expect(field.total(1)).toBe(1000);
    expect(field.mix(0)[2]!).toBeGreaterThan(field.mix(1)[2]!);
    expect(field.mix(1)[3]!).toBeGreaterThan(field.mix(0)[3]!);
    expect(field.sum()).toEqual([440, 1360, 100, 100, 0]);
  });
});
