import { describe, expect, it } from "vitest";
import { DECK } from "../../../src/content/deck";
import { alerts, inspect, roomReadout } from "../../../src/sim/station/inspect";
import { createStation, device, type StationState } from "../../../src/sim/station/state";
import { environmentStep, type StepContext } from "../../../src/sim/station/step";

const away: StepContext = { player: { x: 31.5, y: 16, mode: "ground" }, lampSwitch: false };
const station = (steps = 3) => {
  const state = createStation(DECK.width * DECK.height);
  run(state, steps);
  return state;
};
const run = (state: StationState, steps: number) => {
  for (let i = 0; i < steps; i += 1) environmentStep(state, away, DECK.width);
};
const broken = (state: StationState) => state.segments.find((s) => s.state === "broken")!;

describe("why the fan is stopped", () => {
  it("traces the whole supply route and names the first broken length", () => {
    const state = station();
    const report = inspect(state, "fan.aft")!;
    expect(report.status).toBe("Stopped");
    expect(report.reason).toMatch(/broken/i);
    expect(report.action).toMatch(/Braided Lead/);
    expect(report.trace?.faulty).toBe(broken(state).id);
    expect(report.trace?.segments.length).toBeGreaterThan(20);
  });

  it("points at a shut cutoff and at an empty bank", () => {
    const state = station();
    broken(state).state = "intact";
    const cutoff = state.segments.find((s) => s.medium === "bus" && s.shape === "cutoff")!;
    cutoff.state = "closed";
    run(state, 2);
    expect(inspect(state, "fan.aft")!.reason).toMatch(/cutoff is shut/);
    cutoff.state = "intact";
    device(state, "bank.works", "bank")!.charge = 0;
    run(state, 2);
    expect(inspect(state, "fan.aft")!.reason).toMatch(/no stored power/i);
    expect(inspect(state, "fan.aft")!.action).toMatch(/dynamo/i);
  });

  it("says when it is running, resting on clean air or switched off by hand", () => {
    const state = station();
    broken(state).state = "intact";
    run(state, 3);
    expect(inspect(state, "fan.aft")!.status).toBe("Running");
    run(state, 1200);
    expect(inspect(state, "fan.aft")!.reason).toMatch(/clean enough/);
    const fan = device(state, "fan.aft", "fan")!;
    fan.controller = { ...fan.controller, override: { value: false, until: state.step + 100 } };
    run(state, 1);
    expect(inspect(state, "fan.aft")!.reason).toMatch(/by hand/);
  });

  it("flags a lost command wire and traces it to the break", () => {
    const state = station();
    const wire = state.segments.find((s) => s.medium === "signal" && s.x === 68)!;
    wire.state = "broken";
    broken(state).state = "intact";
    run(state, 3);
    const report = inspect(state, "fan.aft")!;
    expect(report.reason).toMatch(/command wire is cut at column 68/);
    expect(report.tone).toBe("warn");
    expect(report.trace?.faulty).toBe(wire.id);
  });

  it("says when the fan is holding back because the bay is pressured", () => {
    const state = station();
    broken(state).state = "intact";
    device(state, "vent.aft", "vent")!.open = false;
    run(state, 600);
    expect(inspect(state, "fan.aft")!.status).toBe("Paused");
    expect(inspect(state, "fan.aft")!.reason).toMatch(/over pressured/);
    expect(inspect(state, "fan.aft")!.action).toMatch(/vent/);
  });
});

describe("other reports", () => {
  it("reads the gauge, the bank, the tanks and a segment", () => {
    const state = station();
    expect(inspect(state, "gauge.aft")!.readings.map(([label]) => label)).toContain("Oxygen");
    expect(inspect(state, "bank.works")!.readings[0]).toEqual(["Charge", "480 of 600"]);
    expect(inspect(state, "cask.works")!.title).toBe("Water cask");
    expect(inspect(state, `segment:${broken(state).id}`)!.action).toMatch(/Braided Lead/);
    expect(inspect(state, "nothing")).toBeNull();
  });
});

describe("supply to the lamp and the basin", () => {
  it("shows the fresh line to the basin and where it stops", () => {
    const state = station();
    const report = inspect(state, "basin.aft")!;
    expect(report.trace?.segments.length).toBeGreaterThan(5);
    expect(report.trace?.faulty).toBeNull();
    const pipe = state.segments.find((s) => s.medium === "fresh" && s.x === 58)!;
    pipe.state = "broken";
    expect(inspect(state, "basin.aft")!.reason).toMatch(/pipe is broken at column 58/);
    expect(inspect(state, "basin.aft")!.trace?.faulty).toBe(pipe.id);
  });

  it("shows the drain line from the floor grate and where it is shut", () => {
    const state = station();
    expect(inspect(state, "grate.aft")!.status).toBe("Draining");
    const cutoff = state.segments.find((s) => s.medium === "drain" && s.shape === "cutoff")!;
    cutoff.state = "closed";
    const report = inspect(state, "grate.aft")!;
    expect(report.status).toBe("Blocked");
    expect(report.reason).toMatch(/cutoff is shut/);
    expect(report.trace?.faulty).toBe(cutoff.id);
  });

  it("says why the lamp is dark", () => {
    const state = station();
    expect(inspect(state, "lamp.habitation")!.reason).toMatch(/switch is off/i);
    environmentStep(state, { ...away, lampSwitch: true }, DECK.width);
    expect(inspect(state, "lamp.habitation")!.status).toBe("Lit");
  });

  it("warns when a fan keeps switching on and off", () => {
    const state = station();
    const fan = device(state, "fan.aft", "fan")!;
    fan.controller = { ...fan.controller, history: [true, false, true, false, true, false] };
    expect(
      inspect(state, "fan.aft")!
        .readings.map(([, value]) => value)
        .join(),
    ).toMatch(/on and off/);
  });
});

describe("alerts", () => {
  it("warns about the stale bay until it is cleared", () => {
    const state = station();
    expect(alerts(state).map((a) => a.id)).toContain("air.aft");
    broken(state).state = "intact";
    run(state, 800);
    expect(alerts(state).map((a) => a.id)).not.toContain("air.aft");
  });

  it("reads the room you stand in", () => {
    const state = station();
    expect(roomReadout(state, 60.5, 30)).toMatchObject({ name: "Aft bay" });
    expect(roomReadout(state, 31.5, 16)).toBeNull();
  });
});
