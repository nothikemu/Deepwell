import { describe, expect, it } from "vitest";
import { Session } from "../../src/app/Session";
import { TILE_PX, subToPx } from "../../src/core/units";
import { countItem } from "../../src/sim/inventory/inventory";
import { playLap } from "./lapBot";

const ITEMS = ["I001", "I002", "I003"] as const;

const replay = (source: Session, frameSeconds: (frame: number) => number): Session => {
  const copy = new Session();
  for (const record of source.log.commands) copy.schedule(record);
  const total = source.world.tick;
  for (let frame = 0; copy.world.tick < total; frame += 1) {
    copy.frame(frameSeconds(frame), (tick) => source.inputAt(tick));
    if (frame > 100_000) throw new Error("replay stalled");
  }
  return copy;
};

describe("first lap replay", () => {
  const original = playLap();

  it("ends on the weather deck by the crate with the lamp on", () => {
    expect(subToPx(original.world.motion.y)).toBe(16 * TILE_PX);
    expect(Math.abs(subToPx(original.world.motion.x) - 34.5 * TILE_PX)).toBeLessThanOrEqual(5);
    expect(original.world.devices.lamp).toBe(true);
  });

  it("keeps every item accounted for between pack, locker and crate", () => {
    const inventory = original.world.inventory;
    expect(ITEMS.map((id) => countItem(inventory, id))).toEqual([6, 3, 2]);
    expect(countItem(inventory, "I001", "locker")).toBe(3);
    expect(countItem(inventory, "I001", "pack")).toBe(3);
    expect(countItem(inventory, "I002", "crate")).toBe(3);
  });

  it("orders commands by increasing sequence", () => {
    const sequence = original.log.commands.map((c) => c.seq);
    expect(sequence).toEqual([...sequence].sort((a, b) => a - b));
    expect(new Set(sequence).size).toBe(sequence.length);
  });

  it.each([
    ["144 Hz", () => 1 / 144],
    ["30 Hz", () => 1 / 30],
    ["uneven frames", (frame: number) => [0.004, 0.031, 0.011, 0.05][frame % 4] ?? 0.016],
  ])("replays identically at %s", (_label, schedule) => {
    const copy = replay(original, schedule);
    expect(copy.snapshot()).toEqual(original.snapshot());
  });
});
