import { device } from "../../../src/sim/station/state";
import { describe, expect, it } from "vitest";
import { Session } from "../../../src/app/Session";
import { asTick } from "../../../src/core/units";
import { spawnMotion } from "../../../src/sim/motion/motion";
import { countItem } from "../../../src/sim/inventory/inventory";
import { IDLE_INPUT, type TickInput, type WorldEvent } from "../../../src/sim/world";

const press = (keys: Partial<TickInput>): TickInput => ({ ...IDLE_INPUT, ...keys });
const at = (session: Session, column: number, floorRow: number) => {
  session.world.motion = spawnMotion(column, floorRow);
};
const types = (events: readonly { event: WorldEvent }[]) => events.map((e) => e.event.type);

describe("session", () => {
  it("starts at 06:00 on day one with the hand lamp carried and quick-slotted", () => {
    const session = new Session();
    expect(session.world.calendar.snapshot()).toEqual({ day: 1, minute: 360 });
    expect(countItem(session.world.inventory, "I121", "pack")).toBe(1);
    expect(session.world.inventory.quick[0]).not.toBeNull();
    expect(countItem(session.world.inventory, "I001", "crate")).toBe(6);
  });

  it("toggles the habitation lamp only from its switch", () => {
    const session = new Session();
    at(session, 43, 23);
    const events = session.step(press({ interact: true }));
    expect(session.world.devices.lamp).toBe(true);
    expect(types(events)).toContain("device_toggled");
    at(session, 31, 16);
    const rejected = session.step(press({ interact: true, interactTarget: "switch.habitation" }));
    expect(session.world.devices.lamp).toBe(true);
    expect(rejected.map((r) => r.event)).toContainEqual(
      expect.objectContaining({ type: "rejected", reason: "too_far" }),
    );
  });

  it("opens containers, the dive planner at the west gate, and keeps the east gate locked", () => {
    const session = new Session();
    at(session, 34, 16);
    expect(session.step(press({ interact: true })).map((r) => r.event)).toContainEqual({
      type: "container_opened",
      container: "crate",
    });
    at(session, 66, 36);
    expect(session.step(press({ interact: true })).map((r) => r.event)).toContainEqual({
      type: "planner_opened",
    });
    at(session, 86, 36);
    expect(session.step(press({ interact: true })).map((r) => r.event)).toContainEqual(
      expect.objectContaining({ type: "rejected", reason: "locked" }),
    );
  });

  it("rechecks reach when a transfer is committed", () => {
    const session = new Session();
    at(session, 31, 16);
    const result = session.dispatch({ kind: "takeAll", from: "crate", to: "pack" }, "pointer");
    expect(result).toMatchObject({ ok: false, reason: "too_far" });
    expect(countItem(session.world.inventory, "I001", "crate")).toBe(6);
  });

  it("switches the hand lamp off when it leaves the pack", () => {
    const session = new Session();
    at(session, 51, 30);
    session.step(press({ lamp: true }));
    expect(session.world.devices.handLamp).toBe(true);
    session.dispatch(
      { kind: "quickTransfer", from: { container: "pack", slot: 0 }, to: "locker" },
      "keyboard",
    );
    expect(session.world.devices.handLamp).toBe(false);
    const events = session.step(press({ lamp: true }));
    expect(events.map((r) => r.event)).toContainEqual(
      expect.objectContaining({ type: "rejected", reason: "not_carried" }),
    );
  });

  it("stamps events with their tick and a unique id", () => {
    const session = new Session();
    at(session, 43, 23);
    const [first] = session.step(press({ interact: true }));
    expect(first?.tick).toBe(1);
    const [second] = session.step(press({ interact: true }));
    expect(second?.id).not.toBe(first?.id);
  });

  it("applies a scheduled command at the start of its tick, once", () => {
    const session = new Session();
    at(session, 34, 16);
    session.schedule({
      seq: 1,
      tick: asTick(3),
      source: "replay",
      actor: "player",
      command: { kind: "takeAll", from: "crate", to: "pack" },
    });
    session.step(IDLE_INPUT);
    session.step(IDLE_INPUT);
    expect(countItem(session.world.inventory, "I001", "pack")).toBe(0);
    session.step(IDLE_INPUT);
    expect(countItem(session.world.inventory, "I001", "pack")).toBe(6);
    session.step(IDLE_INPUT);
    expect(countItem(session.world.inventory, "I001")).toBe(6);
  });

  it("never applies a processed sequence twice", () => {
    const session = new Session();
    at(session, 34, 16);
    const record = {
      seq: 7,
      tick: asTick(1),
      source: "replay" as const,
      actor: "player" as const,
      command: {
        kind: "split" as const,
        from: { container: "crate" as const, slot: 0 },
        amount: 1,
      },
    };
    session.schedule(record);
    session.schedule(record);
    session.step(IDLE_INPUT);
    expect(countItem(session.world.inventory, "I001")).toBe(6);
    expect(
      session.world.inventory.containers.crate?.filter((s) => s?.item === "I001"),
    ).toHaveLength(2);
  });

  it("stops stepping the moment a step pauses it", () => {
    const session = new Session();
    at(session, 34, 16);
    session.subscribe((events) => {
      if (events.some((e) => e.event.type === "container_opened")) session.pause("panel");
    });
    const ran = session.frame(5 / 60, () => ({ ...IDLE_INPUT, interact: true }));
    expect(ran).toBe(1);
    expect(session.world.tick).toBe(1);
  });

  it("freezes while paused and resumes without a catch-up jump", () => {
    const session = new Session();
    session.frame(1 / 60, () => IDLE_INPUT);
    session.pause("menu");
    expect(session.frame(2, () => IDLE_INPUT)).toBe(0);
    session.resume("menu");
    expect(session.frame(2, () => IDLE_INPUT)).toBe(0);
    expect(session.frame(1 / 60, () => IDLE_INPUT)).toBe(1);
  });

  it("shows the latest position on resume, never one tick behind", () => {
    const session = new Session();
    for (let i = 0; i < 10; i += 1) session.step({ ...IDLE_INPUT, right: true });
    session.pause("menu");
    session.resume("menu");
    expect(session.previousMotion).toEqual(session.world.motion);
  });

  it("stays paused until every reason is cleared", () => {
    const session = new Session();
    session.pause("menu");
    session.pause("blur");
    session.resume("blur");
    expect(session.paused).toBe(true);
    session.resume("menu");
    expect(session.paused).toBe(false);
  });

  it("resets the player to spawn for development, without interpolating there", () => {
    const session = new Session();
    at(session, 60, 30);
    session.dispatch({ kind: "devReset" }, "debug");
    expect(session.world.motion).toEqual(spawnMotion(31, 16));
    expect(session.previousMotion).toEqual(session.world.motion);
  });

  it("carries the inventory across midnight untouched", () => {
    const session = new Session();
    const before = session.world.inventory;
    session.world.calendar.advanceTo(1439);
    for (let tick = 0; tick < 90; tick += 1) session.step(IDLE_INPUT);
    expect(session.world.calendar.snapshot().day).toBe(2);
    expect(session.world.inventory).toEqual(before);
  });

  it("jumps to one minute before dusk only through the development command", () => {
    const session = new Session();
    session.dispatch({ kind: "devAdvanceToDusk" }, "debug");
    expect(session.world.calendar.snapshot()).toEqual({ day: 1, minute: 1049 });
  });
});

describe("the development invariant check", () => {
  it("pauses on the first invalid quantity and keeps what led to it", () => {
    const session = new Session({ audit: true });
    for (let i = 0; i < 18; i += 1) session.step(IDLE_INPUT);
    expect(session.fault).toBeNull();
    session.world.station.air.gas[0]! += 5;
    for (let i = 0; i < 9; i += 1) session.step(IDLE_INPUT);
    expect(session.fault?.message).toBe("oxygen is off by 5");
    // The totals from the last good audit are kept beside the failing ones.
    expect(session.fault?.before).not.toBeNull();
    expect(session.fault?.after.gas).not.toEqual(session.fault?.before?.gas);
    expect(session.paused).toBe(true);
    expect(device(session.world.station, "bank.works", "bank")).toBeDefined();
  });
});
