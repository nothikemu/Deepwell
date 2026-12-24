/** Reference fixtures from the brief's simulation contracts (§06.5), plus wiring and automation. */
import { describe, expect, it } from "vitest";
import {
  newController,
  stepController,
  threshold,
  isCycling,
} from "../../../src/sim/automation/automation";
import {
  connect,
  firstBreak,
  route,
  type Conductor,
  type PowerNode,
} from "../../../src/sim/networks/conductors";
import { allocatePower, type Load, type Store } from "../../../src/sim/networks/power";
import { SIDE, shapeSides } from "../../../src/sim/networks/sides";

const load = (id: string, demand: number, rank: number): Load => ({
  id,
  demand,
  rank,
  on: false,
  since: 1000,
});
const battery = (charge: number, transfer = 6): Store => ({
  id: "bank",
  charge,
  capacity: 600,
  transfer,
});
const three = [load("a", 8, 0), load("b", 5, 1), load("c", 3, 2)];

describe("power allocation reference fixtures", () => {
  it("serves 8 and 3 from a supply of 12, defers 5 and curtails 1", () => {
    const result = allocatePower({ generation: 12, loads: three, stores: [], rotation: 0 });
    expect([...result.granted].sort()).toEqual(["a", "c"]);
    expect(result.curtailed).toBe(1);
  });

  it("takes four from storage to serve all three", () => {
    const result = allocatePower({
      generation: 12,
      loads: three,
      stores: [battery(4)],
      rotation: 0,
    });
    expect([...result.granted].sort()).toEqual(["a", "b", "c"]);
    expect(result.discharged).toBe(4);
    expect(result.charges.get("bank")).toBe(0);
  });

  it("charges six from an idle twelve and curtails six", () => {
    const result = allocatePower({ generation: 12, loads: [], stores: [battery(0)], rotation: 0 });
    expect(result.charged).toBe(6);
    expect(result.curtailed).toBe(6);
    expect(result.charges.get("bank")).toBe(6);
  });

  it("balances every time", () => {
    for (const generation of [0, 3, 12, 40]) {
      for (const charge of [0, 2, 600]) {
        const r = allocatePower({
          generation,
          loads: three,
          stores: [battery(charge)],
          rotation: 1,
        });
        const served = three.filter((l) => r.granted.has(l.id)).reduce((a, l) => a + l.demand, 0);
        expect(generation + r.discharged).toBe(served + r.charged + r.curtailed);
        expect(r.discharged > 0 && r.charged > 0).toBe(false);
      }
    }
  });

  it("does not starve equal requests forever", () => {
    const loads = [load("x", 5, 1), load("y", 5, 1)];
    const first = allocatePower({ generation: 5, loads, stores: [], rotation: 0 });
    const second = allocatePower({ generation: 5, loads, stores: [], rotation: 1 });
    expect([...first.granted]).toEqual(["x"]);
    expect([...second.granted]).toEqual(["y"]);
  });

  it("holds a load that only just switched off, unless it is an emergency", () => {
    const fresh = { ...load("lamp", 1, 2), since: 2 };
    const urgent = { ...load("fan", 1, 0), since: 2 };
    const result = allocatePower({
      generation: 10,
      loads: [fresh, urgent],
      stores: [],
      rotation: 0,
      minOff: 10,
    });
    expect([...result.granted]).toEqual(["fan"]);
  });
});

const wire = (
  id: number,
  x: number,
  y: number,
  sides: number,
  state: Conductor["state"] = "intact",
): Conductor => ({
  id,
  x,
  y,
  sides,
  state,
});
const flat = SIDE.W | SIDE.E;
const node = (id: string, x: number, y: number): PowerNode => ({ id, cells: [[x, y]] });

describe("wiring", () => {
  const source = node("bank", 0, 0);
  const sink = node("fan", 4, 0);

  it("connects only compatible facing ports", () => {
    const line = [wire(1, 1, 0, flat), wire(2, 2, 0, flat), wire(3, 3, 0, flat)];
    expect(connect(line, [source, sink])).toEqual([
      { nodes: ["bank", "fan"], conductors: [1, 2, 3] },
    ]);
    const crossed = [wire(1, 1, 0, flat), wire(2, 2, 0, SIDE.N | SIDE.S), wire(3, 3, 0, flat)];
    expect(connect(crossed, [source, sink]).map((c) => c.nodes)).toEqual([["bank"], ["fan"], []]);
  });

  it("names the first broken segment from the supply side", () => {
    const line = [
      wire(1, 1, 0, flat),
      wire(2, 2, 0, flat, "broken"),
      wire(3, 3, 0, flat, "broken"),
    ];
    expect(firstBreak(line, [source, sink], "bank", "fan")).toEqual({ kind: "segment", id: 2 });
  });

  it("points at the gap when nothing was ever laid there", () => {
    const line = [wire(1, 1, 0, flat), wire(3, 3, 0, flat)];
    expect(firstBreak(line, [source, sink], "bank", "fan")).toEqual({ kind: "gap", x: 2, y: 0 });
  });

  it("traces the whole route through a break, but none where nothing was laid", () => {
    const line = [wire(1, 1, 0, flat), wire(2, 2, 0, flat, "broken"), wire(3, 3, 0, flat)];
    expect(route(line, [source, sink], "bank", "fan")).toEqual([1, 2, 3]);
    expect(route([line[0]!, line[2]!], [source, sink], "bank", "fan")).toBeNull();
  });

  it("rotates shapes clockwise", () => {
    expect(shapeSides("run", 0)).toBe(SIDE.W | SIDE.E);
    expect(shapeSides("run", 1)).toBe(SIDE.N | SIDE.S);
    expect(shapeSides("elbow", 0)).toBe(SIDE.N | SIDE.E);
    expect(shapeSides("elbow", 1)).toBe(SIDE.E | SIDE.S);
    expect(shapeSides("junction", 2)).toBe(SIDE.E | SIDE.S | SIDE.W);
  });
});

describe("automation", () => {
  it("starts below 300, stops above 700 and holds in between", () => {
    const rule = { low: 300, high: 700 };
    const readings = [500, 299, 500, 700, 701, 500];
    let on = false;
    const outputs = readings.map((r) => (on = threshold(rule, r, on)));
    expect(outputs).toEqual([false, true, true, true, false, false]);
  });

  it("can ask for action when a reading is too high instead", () => {
    const rule = { low: 5, high: 10, wants: "high" as const };
    let on = false;
    const outputs = [8, 11, 8, 5, 4, 8].map((r) => (on = threshold(rule, r, on)));
    expect(outputs).toEqual([false, true, true, true, false, false]);
  });

  it("waits out a delay, honours a timed override and fails safe when blind", () => {
    let controller = newController({ delay: 2, failsafe: true });
    controller = stepController(controller, true, 0);
    expect(controller.output).toBe(false);
    controller = stepController(controller, true, 1);
    controller = stepController(controller, true, 2);
    expect(controller.output).toBe(true);
    controller = { ...controller, override: { value: false, until: 5 } };
    controller = stepController(controller, true, 3);
    expect(controller.output).toBe(false);
    controller = stepController(controller, true, 5);
    expect(controller.output).toBe(true);
    controller = stepController(controller, null, 6);
    expect(controller).toMatchObject({ output: true, unknown: true });
  });

  it("notices rapid cycling", () => {
    let controller = newController({ delay: 0, failsafe: false });
    for (let i = 0; i < 10; i += 1) controller = stepController(controller, i % 2 === 0, i);
    expect(isCycling(controller)).toBe(true);
  });
});
