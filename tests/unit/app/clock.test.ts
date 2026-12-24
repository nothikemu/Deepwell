import { describe, expect, it } from "vitest";
import { FixedScheduler } from "../../../src/app/Clock";
import { asTick } from "../../../src/core/units";
import {
  CalendarClock,
  MINUTES_PER_DAY,
  TICKS_PER_MINUTE,
  phaseOfMinute,
} from "../../../src/sim/calendar";

const run = (frames: readonly number[], speed = 1) => {
  const scheduler = new FixedScheduler();
  let ticks = 0;
  for (const elapsed of frames) scheduler.advance(elapsed, speed, () => (ticks += 1));
  return { ticks, scheduler };
};

describe("fixed scheduler", () => {
  it("advances 60 ticks per second regardless of the frame rate", () => {
    const sixty = run(Array<number>(60).fill(1 / 60));
    const onefortyfour = run(Array<number>(144).fill(1 / 144));
    const thirty = run(Array<number>(30).fill(1 / 30));
    expect(sixty.ticks).toBe(60);
    expect(onefortyfour.ticks).toBeGreaterThanOrEqual(59);
    expect(onefortyfour.ticks).toBeLessThanOrEqual(60);
    expect(thirty.ticks).toBeGreaterThanOrEqual(59);
    expect(thirty.ticks).toBeLessThanOrEqual(60);
  });

  it("limits catch-up to eight steps per frame and records discarded time", () => {
    const { ticks, scheduler } = run([3]);
    expect(ticks).toBe(8);
    expect(scheduler.droppedSeconds).toBeGreaterThan(2.7);
  });

  it("ignores the elapsed time of the first frame after a resume", () => {
    const scheduler = new FixedScheduler();
    let ticks = 0;
    scheduler.markResumed();
    scheduler.advance(5, 1, () => (ticks += 1));
    expect(ticks).toBe(0);
    scheduler.advance(1 / 60, 1, () => (ticks += 1));
    expect(ticks).toBe(1);
  });

  it("exposes an interpolation factor between zero and one", () => {
    const { scheduler } = run([1 / 120]);
    expect(scheduler.alpha).toBeGreaterThan(0.45);
    expect(scheduler.alpha).toBeLessThan(0.55);
  });
});

describe("calendar", () => {
  it("advances one minute every 45 motion ticks from 06:00", () => {
    const clock = new CalendarClock();
    expect(clock.snapshot()).toEqual({ day: 1, minute: 360 });
    for (let tick = 1; tick <= TICKS_PER_MINUTE * 2; tick += 1) clock.onTick(asTick(tick));
    expect(clock.snapshot()).toEqual({ day: 1, minute: 362 });
  });

  it("handles midnight exactly once", () => {
    const clock = new CalendarClock({ day: 1, minute: MINUTES_PER_DAY - 1 });
    const events: string[] = [];
    for (let tick = 1; tick <= TICKS_PER_MINUTE * 3; tick += 1) {
      for (const event of clock.onTick(asTick(tick))) events.push(event.type);
    }
    expect(clock.snapshot()).toEqual({ day: 2, minute: 2 });
    expect(events.filter((type) => type === "day_started")).toHaveLength(1);
  });

  it("names the four light phases at their boundaries", () => {
    expect(phaseOfMinute(299)).toBe("night");
    expect(phaseOfMinute(300)).toBe("dawn");
    expect(phaseOfMinute(420)).toBe("day");
    expect(phaseOfMinute(1049)).toBe("day");
    expect(phaseOfMinute(1050)).toBe("dusk");
    expect(phaseOfMinute(1170)).toBe("night");
  });

  it("can jump forward for a development clock check, crossing midnight once", () => {
    const clock = new CalendarClock({ day: 1, minute: 1200 });
    clock.advanceTo(1049);
    expect(clock.snapshot()).toEqual({ day: 2, minute: 1049 });
  });
});
