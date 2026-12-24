/**
 * Merges keyboard, pointer and pad into actions. Presses are edges consumed once; anything held
 * through a context change or focus loss is ignored until it is released.
 */
import { ACTIONS, restoreDefaults, type Action, type Bindings, type DeviceKind } from "./bindings";
import type { PadState } from "./gamepad";

const STICK_ACTIONS = ["left", "right", "up", "down"] as const;

export class InputState {
  bindings: Bindings = restoreDefaults();
  source: DeviceKind = "keyboard";

  private readonly keys = new Set<string>();
  private readonly suppressedKeys = new Set<string>();
  private pad: PadState | null = null;
  private suppressedPad = new Set<string>();
  private padNeedsRelease = false;
  private readonly pressed = new Set<Action>();

  keyDown(code: string): void {
    if (this.keys.has(code)) return;
    this.keys.add(code);
    this.source = "keyboard";
    for (const action of ACTIONS) {
      if (this.bindings[action].keys.includes(code)) this.pressed.add(action);
    }
  }

  keyUp(code: string): void {
    this.keys.delete(code);
    this.suppressedKeys.delete(code);
  }

  /** A virtual press, e.g. from a pointer or an on-screen button. */
  press(action: Action): void {
    this.source = "pointer";
    this.pressed.add(action);
  }

  setPad(pad: PadState | null): void {
    if (!pad) {
      if (this.pad) this.padNeedsRelease = true;
      this.pad = null;
      this.suppressedPad.clear();
      return;
    }
    const now = padCodes(pad);
    if (this.padNeedsRelease) {
      this.suppressedPad = new Set(now);
      this.padNeedsRelease = false;
    }
    const before = this.pad ? padCodes(this.pad) : new Set<string>();
    for (const code of [...this.suppressedPad]) if (!now.has(code)) this.suppressedPad.delete(code);
    for (const code of now) {
      if (before.has(code) || this.suppressedPad.has(code)) continue;
      this.source = "gamepad";
      for (const action of ACTIONS) {
        if (this.padMatches(action, code)) this.pressed.add(action);
      }
    }
    this.pad = pad;
  }

  isHeld(action: Action): boolean {
    const byKey = this.bindings[action].keys.some(
      (code) => this.keys.has(code) && !this.suppressedKeys.has(code),
    );
    if (byKey) return true;
    if (!this.pad) return false;
    return [...padCodes(this.pad)].some(
      (code) => !this.suppressedPad.has(code) && this.padMatches(action, code),
    );
  }

  takePressed(action: Action): boolean {
    return this.pressed.delete(action);
  }

  /** Drop unconsumed presses, e.g. after a UI frame has had its chance. */
  clearPressed(): void {
    this.pressed.clear();
  }

  /** Context changed: everything currently down is stale until released. */
  suppressHeld(): void {
    for (const code of this.keys) this.suppressedKeys.add(code);
    if (this.pad) for (const code of padCodes(this.pad)) this.suppressedPad.add(code);
    this.pressed.clear();
  }

  /** Focus was lost: forget everything. */
  clear(): void {
    this.keys.clear();
    this.suppressedKeys.clear();
    this.pad = null;
    this.suppressedPad.clear();
    this.padNeedsRelease = true;
    this.pressed.clear();
  }

  private padMatches(action: Action, code: string): boolean {
    if (code.startsWith("stick:")) {
      return code === `stick:${action}` && (STICK_ACTIONS as readonly string[]).includes(action);
    }
    return this.bindings[action].buttons.includes(Number(code.slice(4)));
  }
}

function padCodes(pad: PadState): Set<string> {
  const codes = new Set([...pad.buttons].map((b) => `btn:${b}`));
  for (const direction of STICK_ACTIONS) if (pad[direction]) codes.add(`stick:${direction}`);
  return codes;
}
