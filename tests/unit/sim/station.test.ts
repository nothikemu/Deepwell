import { describe, expect, it } from "vitest";
import { DECK } from "../../../src/content/deck";
import { SPECIES, GAS } from "../../../src/sim/atmosphere/gas";
import { firstBreak } from "../../../src/sim/networks/conductors";
import {
  createStation,
  device,
  devicesOf,
  FAN_DEMAND,
  PARTS_PER_UNIT,
  type StationState,
} from "../../../src/sim/station/state";
import {
  conductorsOf,
  environmentStep,
  powerNodes,
  type StepContext,
} from "../../../src/sim/station/step";
import { audit } from "../../../src/sim/station/audit";
import { roomIndex } from "../../../src/sim/station/layout";

const AFT = roomIndex("aft");
const away: StepContext = { player: { x: 31.5, y: 16, mode: "ground" }, lampSwitch: false };

const run = (state: StationState, steps: number, ctx: StepContext = away) => {
  for (let i = 0; i < steps; i += 1) environmentStep(state, ctx, DECK.width);
};
const station = () => createStation(DECK.width * DECK.height);
const repairCable = (state: StationState) => {
  for (const s of state.segments) if (s.state === "broken") s.state = "intact";
};
const fan = (state: StationState) => device(state, "fan.aft", "fan")!;
const gauge = (state: StationState) => device(state, "gauge.aft", "gauge")!;
const bank = (state: StationState) => device(state, "bank.works", "bank")!;

/** Initial totals plus every named gain and loss must equal what is there now. */
function expectBalanced(state: StationState) {
  const start = station();
  const now = state.air.sum();
  const l = state.ledger;
  for (let s = 0; s < SPECIES; s += 1) {
    const converted = s === GAS.oxygen ? -l.breathed : s === GAS.carrier ? l.breathed : 0;
    expect(now[s], `species ${s}`).toBe(
      start.air.sum()[s]! + l.gasIn[s]! - l.gasOut[s]! + l.seeped[s]! + converted,
    );
  }
  const water = (st: StationState) =>
    st.water.reduce((a, b) => a + b, 0) +
    st.segments.reduce((a, b) => a + b.amount, 0) +
    devicesOf(st, "tank").reduce((a, t) => a + t.amount + t.used, 0);
  expect(water(state)).toBe(water(start) + l.waterRain - l.waterOverboard - l.waterUsed);
  const charge = (st: StationState) => devicesOf(st, "bank").reduce((a, b) => a + b.charge, 0);
  expect(charge(state)).toBe(charge(start) + l.powerCharged - l.powerDischarged - l.powerDiscarded);
  expect(l.powerGenerated + l.powerDischarged).toBe(
    l.powerUsed + l.powerCharged + l.powerCurtailed,
  );
  const thermal = (st: StationState) => st.heat.energy.slice(0, -1).reduce((a, b) => a + b, 0);
  expect(thermal(state)).toBe(thermal(start) + l.heatMachines + l.heatAmbient + l.heatGas);
}

describe("the training fault", () => {
  it("leaves the aft fan stopped because one cable length is broken", () => {
    const state = station();
    run(state, 10);
    expect(fan(state).powered).toBe(false);
    expect(fan(state).controller.output).toBe(true);
    const broken = state.segments.find((s) => s.state === "broken")!;
    expect(broken).toMatchObject({ medium: "bus", x: 55, y: 27 });
    expect(
      firstBreak(conductorsOf(state, "bus"), powerNodes(state), "bank.works", "fan.aft"),
    ).toEqual({
      kind: "segment",
      id: broken.id,
    });
    expect(gauge(state).reading.oxygen).toBeLessThan(160);
    expectBalanced(state);
  });

  it("clears the air once the cable is mended, then rests the fan", () => {
    const state = station();
    run(state, 10);
    repairCable(state);
    run(state, 5);
    expect(fan(state).powered).toBe(true);
    const before = gauge(state).reading;
    run(state, 340);
    expect(gauge(state).reading.oxygen).toBeGreaterThan(190);
    expect(gauge(state).reading.trace).toBeLessThan(before.trace / 2);
    run(state, 600);
    expect(gauge(state).reading.oxygen).toBeGreaterThan(205);
    expect(fan(state).powered).toBe(false);
    expect(fan(state).controller.output).toBe(false);
    expect(gauge(state).reading.pressure).toBeLessThan(110);
    expectBalanced(state);
  });

  it("lights the habitation lamp from the bank when the switch is on", () => {
    const state = station();
    run(state, 2, { ...away, lampSwitch: true });
    expect(device(state, "lamp.habitation", "lamp")!.powered).toBe(true);
    run(state, 2);
    expect(device(state, "lamp.habitation", "lamp")!.powered).toBe(false);
  });
});

describe("faults and recovery", () => {
  it("runs the fan in its safe state when the command wire is cut", () => {
    const state = station();
    repairCable(state);
    run(state, 1000);
    expect(fan(state).powered).toBe(false);
    state.segments.find((s) => s.medium === "signal" && s.x === 68)!.state = "broken";
    run(state, 3);
    expect(fan(state).controller.unknown).toBe(true);
    expect(fan(state).powered).toBe(true);
  });

  it("isolates the aft branch at the cutoff", () => {
    const state = station();
    repairCable(state);
    run(state, 5);
    state.segments.find((s) => s.medium === "bus" && s.shape === "cutoff")!.state = "closed";
    run(state, 2);
    expect(fan(state).powered).toBe(false);
    run(state, 2, { ...away, lampSwitch: true });
    expect(device(state, "lamp.habitation", "lamp")!.powered).toBe(true);
  });

  it("stops when storage is drained and restarts on a hand cranked dynamo", () => {
    const state = station();
    repairCable(state);
    // Two steps of fan left in the bank.
    bank(state).charge = 2 * FAN_DEMAND;
    state.ledger.powerDiscarded = 480 * PARTS_PER_UNIT - 2 * FAN_DEMAND;
    run(state, 10);
    expect(bank(state).charge).toBe(0);
    expect(fan(state).powered).toBe(false);
    device(state, "dynamo.works", "dynamo")!.pedalled = true;
    run(state, 10);
    expect(fan(state).powered).toBe(true);
    expect(bank(state).charge).toBeGreaterThan(0);
    expectBalanced(state);
  });

  it("gives the fan power before the lamp when there is only enough for one", () => {
    const state = station();
    repairCable(state);
    bank(state).charge = 0;
    state.ledger.powerDiscarded = 480 * PARTS_PER_UNIT;
    device(state, "dynamo.works", "dynamo")!.pedalled = true;
    fan(state).rank = 0;
    device(state, "lamp.habitation", "lamp")!.rank = 1;
    run(state, 3, { ...away, lampSwitch: true });
    expect(fan(state).powered).toBe(true);
    expect(device(state, "lamp.habitation", "lamp")!.powered).toBe(true);
    expectBalanced(state);
  });
});

describe("severing", () => {
  it("cuts the fan off when a length is taken out, and names the gap", () => {
    const state = station();
    repairCable(state);
    state.segments = state.segments.filter((s) => !(s.medium === "bus" && s.x === 66));
    run(state, 3);
    expect(fan(state).powered).toBe(false);
    expect(
      firstBreak(conductorsOf(state, "bus"), powerNodes(state), "bank.works", "fan.aft"),
    ).toEqual({ kind: "gap", x: 66, y: 27 });
  });
});

describe("the books", () => {
  it("notice a mark that came from nowhere", () => {
    const state = station();
    run(state, 5);
    expect(audit(state)).toEqual([]);
    state.air.gas[AFT * SPECIES + GAS.oxygen]! += 1;
    expect(audit(state).join()).toMatch(/oxygen/);
  });
});

describe("a fan with nowhere to send its air", () => {
  it("pauses, and stops drawing power, before a sealed bay is over pressured", () => {
    const state = station();
    repairCable(state);
    device(state, "vent.aft", "vent")!.open = false;
    run(state, 3000);
    expect(gauge(state).reading.pressure).toBeLessThan(130);
    expect(fan(state).blocked).toBe(true);
    const charge = bank(state).charge;
    run(state, 100);
    expect(bank(state).charge).toBe(charge);
    expectBalanced(state);
  });

  it("pauses before it pumps a sealed bay empty", () => {
    const state = station();
    repairCable(state);
    fan(state).direction = "east";
    run(state, 3000);
    expect(gauge(state).reading.pressure).toBeGreaterThan(70);
    expect(fan(state).blocked).toBe(true);
    expectBalanced(state);
  });

  it("starts again once the way is open", () => {
    const state = station();
    repairCable(state);
    const vent = device(state, "vent.aft", "vent")!;
    vent.open = false;
    run(state, 600);
    vent.open = true;
    run(state, 600);
    expect(fan(state).blocked).toBe(false);
  });
});

describe("water", () => {
  const floorWater = (state: StationState) => state.water.reduce((a, b) => a + b, 0);

  it("drips from the pinhole and drains overboard through the floor", () => {
    const state = station();
    run(state, 600);
    expect(state.ledger.waterOverboard).toBeGreaterThan(50);
    expect(floorWater(state)).toBeLessThan(120);
    expectBalanced(state);
  });

  it("pools when the drain is shut, and drains again when it opens", () => {
    const state = station();
    const cutoff = state.segments.find((s) => s.medium === "drain" && s.shape === "cutoff")!;
    cutoff.state = "closed";
    run(state, 900);
    const pooled = floorWater(state);
    expect(pooled).toBeGreaterThan(300);
    cutoff.state = "intact";
    for (const s of state.segments) s.leaking = false;
    run(state, 900);
    expect(floorWater(state)).toBeLessThan(pooled / 4);
    expectBalanced(state);
  });

  it("shares the free air volume with floor water", () => {
    const state = station();
    const before = state.air.volume[AFT]!;
    state.segments.find((s) => s.medium === "drain" && s.shape === "cutoff")!.state = "closed";
    run(state, 900);
    expect(state.air.volume[AFT]).toBeLessThan(before);
  });
});

describe("the closed room", () => {
  it("keeps every ledger balanced over twenty thousand steps", { timeout: 30_000 }, () => {
    const state = station();
    repairCable(state);
    device(state, "vent.aft", "vent")!.open = false;
    state.segments.find((s) => s.medium === "bus" && s.shape === "cutoff")!.state = "closed";
    run(state, 20000);
    expect(state.ledger.gasIn).toEqual([0, 0, 0, 0, 0]);
    expect(state.ledger.gasOut).toEqual([0, 0, 0, 0, 0]);
    expect(gauge(state).reading.trace).toBeGreaterThan(30);
    expect(Math.min(...state.air.gas)).toBeGreaterThanOrEqual(0);
    expectBalanced(state);
  });

  it("repeats exactly", () => {
    const play = () => {
      const state = station();
      run(state, 500, { player: { x: 57.2, y: 30, mode: "ground" }, lampSwitch: true });
      repairCable(state);
      run(state, 500);
      return state;
    };
    expect(play()).toEqual(play());
  });
});

describe("openings", () => {
  it("opens the aft door only while someone stands at it, unless latched", () => {
    const state = station();
    run(state, 1, { ...away, player: { x: 57.3, y: 30, mode: "ground" } });
    expect(state.openings.doors).toEqual(["door.aft"]);
    run(state, 1);
    expect(state.openings.doors).toEqual([]);
    state.doors["door.aft"] = true;
    run(state, 1);
    expect(state.openings.doors).toEqual(["door.aft"]);
  });

  it("opens a floor hatch only while someone climbs through it", () => {
    const state = station();
    run(state, 1, { ...away, player: { x: 39.5, y: 24, mode: "ladder" } });
    expect(state.openings.hatches).toEqual(["39,23"]);
    run(state, 1, { ...away, player: { x: 39.5, y: 30, mode: "ground" } });
    expect(state.openings.hatches).toEqual([]);
  });
});
