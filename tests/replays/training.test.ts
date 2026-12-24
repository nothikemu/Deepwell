import { describe, expect, it } from "vitest";
import type { Session } from "../../src/app/Session";
import { countItem } from "../../src/sim/inventory/inventory";
import { device } from "../../src/sim/station/state";
import { createBot, replay } from "./bot";

/** Fetch copper, make a lead, find the broken cable, mend it and watch the gauge. */
function playTraining(): { session: Session; before: number; after: number } {
  const bot = createBot();
  const session = bot.session;
  const step: typeof bot.step = (input) => bot.step(input);
  const walkTo = (column: number) => bot.walkTo(column);
  const climbTo = (row: number) => bot.climbTo(row);
  const dispatch: typeof bot.dispatch = (command) => bot.dispatch(command);
  const wait = (ticks: number) => bot.wait(ticks);
  const gauge = () => device(session.world.station, "gauge.aft", "gauge")!.reading;

  walkTo(34);
  step({ interact: true });
  dispatch({ kind: "takeAll", from: "crate", to: "pack" });
  walkTo(39);
  climbTo(30);
  walkTo(34);
  step({ interact: true });
  dispatch({ kind: "craft", station: "press", output: "I062" });
  wait(250);
  walkTo(55);
  const before = gauge().oxygen;
  step({ interact: true });
  wait(200);
  wait(60 * 45);
  return { session, before, after: gauge().oxygen };
}

describe("training scenario", () => {
  const run = playTraining();

  it("mends the cable with a lead made from the starting stock", () => {
    const { world } = run.session;
    expect(world.station.segments.some((s) => s.state === "broken")).toBe(false);
    expect(countItem(world.inventory, "I002")).toBe(1);
    expect(countItem(world.inventory, "I062")).toBe(0);
  });

  it("starts the fan and visibly improves the aft bay air", () => {
    expect(run.before).toBeLessThan(160);
    expect(run.after).toBeGreaterThan(190);
  });

  it.each([
    ["144 Hz", () => 1 / 144],
    ["uneven frames", (frame: number) => [0.004, 0.031, 0.011, 0.05][frame % 4]!],
  ])("replays identically at %s", (_label, schedule) => {
    expect(replay(run.session, schedule).snapshot()).toEqual(run.session.snapshot());
  });
});
