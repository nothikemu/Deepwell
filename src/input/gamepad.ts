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

export function padFromGamepad(gamepad: {
  buttons: ReadonlyArray<{ pressed: boolean }>;
  axes: ReadonlyArray<number>;
}): PadState {
  const [x = 0, y = 0] = gamepad.axes;
  return {
    buttons: new Set(gamepad.buttons.flatMap((b, i) => (b.pressed ? [i] : []))),
    left: x < -STICK_DEAD_ZONE,
    right: x > STICK_DEAD_ZONE,
    up: y < -STICK_VERTICAL_DEAD_ZONE,
    down: y > STICK_VERTICAL_DEAD_ZONE,
  };
}
