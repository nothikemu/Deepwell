/**
 * A reader, a threshold with hysteresis, an optional delay, an actuator and a manual override.
 * Readings are sampled at the end of a step and applied on the next. No recursive logic.
 */
export interface ThresholdRule {
  low: number;
  high: number;
  /**
   * "low" (the default) asks for action below `low` and stops above `high`, as for a cask that
   * needs filling. "high" asks for action above `high` and stops below `low`, as for bad air.
   */
  wants?: "low" | "high";
}

export function threshold(rule: ThresholdRule, value: number, previous: boolean): boolean {
  const high = rule.wants === "high";
  if (value < rule.low) return !high;
  if (value > rule.high) return high;
  return previous;
}

export interface Controller {
  delay: number;
  /** What the device does if its reader cannot be heard. */
  failsafe: boolean;
  pending: number;
  target: boolean;
  output: boolean;
  unknown: boolean;
  override: { value: boolean; until: number | null } | null;
  history: readonly boolean[];
}

const HISTORY = 10;

export function newController(options: { delay: number; failsafe: boolean }): Controller {
  return {
    ...options,
    pending: 0,
    target: false,
    output: false,
    unknown: false,
    override: null,
    history: [],
  };
}

export function stepController(c: Controller, input: boolean | null, now: number): Controller {
  let { target, pending } = c;
  if (input === null) {
    pending = 0;
  } else if (input === target) {
    pending = 0;
  } else {
    pending += 1;
    if (pending > c.delay) {
      target = input;
      pending = 0;
    }
  }
  const override =
    c.override && (c.override.until === null || now < c.override.until) ? c.override : null;
  const output = override ? override.value : input === null ? c.failsafe : target;
  return {
    ...c,
    pending,
    target,
    output,
    unknown: input === null,
    override,
    history: [...c.history, output].slice(-HISTORY),
  };
}

/** Frequent reversals mean the thresholds are too close together. */
export function isCycling(c: Controller): boolean {
  let reversals = 0;
  for (let i = 1; i < c.history.length; i += 1) {
    if (c.history[i] !== c.history[i - 1]) reversals += 1;
  }
  return reversals >= 4;
}
