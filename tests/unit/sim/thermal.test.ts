/** Reference fixtures from the brief's simulation contracts (§06.6). */
import { describe, expect, it } from "vitest";
import { conduct, type ThermalFace } from "../../../src/sim/thermal/thermal";

const pair = (capacities: [number, number], temperatures: [number, number]) => ({
  energy: Int32Array.from(temperatures.map((t, i) => t * capacities[i]!)),
  capacity: Int32Array.from(capacities),
});
const face = (conductance = 8): ThermalFace[] => [{ a: 0, b: 1, conductance }];
const temperature = (s: ReturnType<typeof pair>, i: number) => s.energy[i]! / s.capacity[i]!;
const run = (s: ReturnType<typeof pair>, faces: ThermalFace[], steps: number) => {
  const debt = new Int32Array(faces.length);
  for (let i = 0; i < steps; i += 1) conduct(s.energy, s.capacity, faces, debt);
};

describe("conduction", () => {
  it("brings 300 and 340 to 320 monotonically with total energy fixed", () => {
    const system = pair([2000, 2000], [300, 340]);
    const total = system.energy[0]! + system.energy[1]!;
    const debt = new Int32Array(1);
    let previous = temperature(system, 0);
    for (let i = 0; i < 200; i += 1) {
      conduct(system.energy, system.capacity, face(), debt);
      const current = temperature(system, 0);
      expect(current).toBeGreaterThanOrEqual(previous);
      expect(current).toBeLessThanOrEqual(320);
      previous = current;
      expect(system.energy[0]! + system.energy[1]!).toBe(total);
    }
    expect(temperature(system, 0)).toBeCloseTo(320, 1);
    expect(temperature(system, 1)).toBeCloseTo(320, 1);
  });

  it("settles at the capacity weighted temperature", () => {
    const system = pair([4000, 2000], [300, 340]);
    run(system, face(), 400);
    expect(temperature(system, 0)).toBeCloseTo(313.33, 1);
    expect(temperature(system, 1)).toBeCloseTo(313.33, 1);
  });

  it("moves heat more slowly through insulation", () => {
    const bare = pair([2000, 2000], [300, 340]);
    const lagged = pair([2000, 2000], [300, 340]);
    run(bare, face(8), 4);
    run(lagged, face(64), 4);
    expect(temperature(lagged, 0)).toBeLessThan(temperature(bare, 0));
    expect(temperature(lagged, 0)).toBeGreaterThan(300);
  });
});
