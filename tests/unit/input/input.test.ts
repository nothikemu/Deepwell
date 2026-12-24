import { describe, expect, it } from "vitest";
import {
  ACTIONS,
  DEFAULT_BINDINGS,
  bindingLabel,
  conflictsIn,
  restoreDefaults,
  rebind,
} from "../../../src/input/bindings";
import { InputState } from "../../../src/input/InputState";
import { padFromGamepad } from "../../../src/input/gamepad";

const pad = (buttons: number[], axes: number[] = [0, 0]) =>
  padFromGamepad({
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: buttons.includes(i) })),
    axes,
  });

describe("bindings", () => {
  it("binds every action and has no conflicts by default", () => {
    for (const action of ACTIONS) expect(DEFAULT_BINDINGS[action]).toBeDefined();
    expect(conflictsIn(DEFAULT_BINDINGS)).toEqual([]);
  });

  it("follows the brief's defaults", () => {
    expect(DEFAULT_BINDINGS.interact.keys).toContain("KeyE");
    expect(DEFAULT_BINDINGS.hop.keys).toContain("Space");
    expect(DEFAULT_BINDINGS.inventory.keys).toContain("Tab");
    expect(DEFAULT_BINDINGS.interact.buttons).toContain(2);
    expect(DEFAULT_BINDINGS.hop.buttons).toContain(0);
  });

  it("swaps the keys when a new assignment collides", () => {
    const { bindings, swappedWith } = rebind(DEFAULT_BINDINGS, "interact", "Space");
    expect(swappedWith).toBe("hop");
    expect(bindings.interact.keys).toEqual(["Space"]);
    expect(bindings.hop.keys).toEqual(["KeyE"]);
    expect(conflictsIn(bindings)).toEqual([]);
  });

  it("never lets the escape recovery key be taken away", () => {
    const { bindings } = rebind(DEFAULT_BINDINGS, "back", "KeyQ");
    expect(bindings.back.keys).toContain("Escape");
    expect(rebind(DEFAULT_BINDINGS, "hop", "Escape").bindings).toEqual(DEFAULT_BINDINGS);
  });

  it("restores defaults as a fresh copy", () => {
    const restored = restoreDefaults();
    expect(restored).toEqual(DEFAULT_BINDINGS);
    expect(restored.hop).not.toBe(DEFAULT_BINDINGS.hop);
  });

  it("labels the active device", () => {
    expect(bindingLabel(DEFAULT_BINDINGS, "interact", "keyboard")).toBe("E");
    expect(bindingLabel(DEFAULT_BINDINGS, "interact", "gamepad")).toBe("X");
  });
});

describe("input state", () => {
  it("delivers a press once even when held over many ticks", () => {
    const input = new InputState();
    input.keyDown("KeyE");
    expect(input.takePressed("interact")).toBe(true);
    expect(input.takePressed("interact")).toBe(false);
    input.keyDown("KeyE"); // browser auto repeat
    expect(input.takePressed("interact")).toBe(false);
  });

  it("ignores keys held across a context change until they are released", () => {
    const input = new InputState();
    input.keyDown("KeyD");
    input.suppressHeld();
    expect(input.isHeld("right")).toBe(false);
    input.keyUp("KeyD");
    input.keyDown("KeyD");
    expect(input.isHeld("right")).toBe(true);
  });

  it("forgets everything on focus loss", () => {
    const input = new InputState();
    input.keyDown("KeyA");
    input.keyDown("Space");
    input.clear();
    expect(input.isHeld("left")).toBe(false);
    expect(input.takePressed("hop")).toBe(false);
  });

  it("reads the stick past its dead zone and remembers the last device", () => {
    const input = new InputState();
    input.setPad(pad([], [0.2, 0]));
    expect(input.isHeld("right")).toBe(false);
    input.setPad(pad([], [0.8, -0.9]));
    expect(input.isHeld("right")).toBe(true);
    expect(input.isHeld("up")).toBe(true);
    expect(input.source).toBe("gamepad");
    input.keyDown("KeyS");
    expect(input.source).toBe("keyboard");
  });

  it("edges gamepad buttons and survives a reconnect", () => {
    const input = new InputState();
    input.setPad(pad([2]));
    expect(input.takePressed("interact")).toBe(true);
    input.setPad(pad([2]));
    expect(input.takePressed("interact")).toBe(false);
    input.setPad(null);
    expect(input.isHeld("interact")).toBe(false);
    // A button already down when the pad reconnects must not fire anything.
    input.setPad(pad([2]));
    expect(input.takePressed("interact")).toBe(false);
    expect(input.isHeld("interact")).toBe(false);
    input.setPad(pad([]));
    input.setPad(pad([2]));
    expect(input.takePressed("interact")).toBe(true);
  });
});
