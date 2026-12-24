/** Snapshot of a standard-mapping pad, with stick directions past their dead zones. */
export interface PadState {
  buttons: ReadonlySet<number>;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

export const STICK_DEAD_ZONE = 0.35;
/** Vertical needs a firmer push so walking with the stick does not grab ladders. */
export const STICK_VERTICAL_DEAD_ZONE = 0.55;

export function padFromGamepad(
  gamepad: {
    buttons: ReadonlyArray<{ pressed: boolean }>;
    axes: ReadonlyArray<number>;
  },
  deadZone = STICK_DEAD_ZONE,
): PadState {
  const [x = 0, y = 0] = gamepad.axes;
  return {
    buttons: new Set(gamepad.buttons.flatMap((b, i) => (b.pressed ? [i] : []))),
    left: x < -deadZone,
    right: x > deadZone,
    // Vertical keeps the same margin over horizontal as the default.
    up: y < -(deadZone + STICK_VERTICAL_DEAD_ZONE - STICK_DEAD_ZONE),
    down: y > deadZone + STICK_VERTICAL_DEAD_ZONE - STICK_DEAD_ZONE,
  };
}
