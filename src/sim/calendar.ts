import { asMinute, type CalendarMinute, type Tick } from "../core/units";

/** A calendar minute passes every 45 motion ticks at normal speed: an 18 minute day. */
export const TICKS_PER_MINUTE = 45;
export const MINUTES_PER_DAY = 1440;
export const START_MINUTE = 360;

export type Phase = "night" | "dawn" | "day" | "dusk";

export const DAWN_MINUTE = 300;
export const DAY_MINUTE = 420;
export const DUSK_MINUTE = 1050;
export const NIGHT_MINUTE = 1170;

export function phaseOfMinute(minute: number): Phase {
  if (minute < DAWN_MINUTE) return "night";
  if (minute < DAY_MINUTE) return "dawn";
  if (minute < DUSK_MINUTE) return "day";
  if (minute < NIGHT_MINUTE) return "dusk";
  return "night";
}

export interface CalendarState {
  day: number;
  minute: CalendarMinute;
}

export type CalendarEvent =
  { type: "day_started"; day: number } | { type: "phase_changed"; phase: Phase };

export class CalendarClock {
  private day: number;
  private minute: number;

  constructor(start: { day: number; minute: number } = { day: 1, minute: START_MINUTE }) {
    this.day = start.day;
    this.minute = start.minute;
  }

  onTick(tick: Tick): CalendarEvent[] {
    if (tick % TICKS_PER_MINUTE !== 0) return [];
    return this.stepMinute();
  }

  /** One calendar minute on its own, for time that passes away from the deck. */
  advanceMinute(): CalendarEvent[] {
    return this.stepMinute();
  }

  /** Development clock check: walk forward to a minute, firing each boundary once. */
  advanceTo(minute: number): CalendarEvent[] {
    const events: CalendarEvent[] = [];
    while (this.minute !== minute) events.push(...this.stepMinute());
    return events;
  }

  snapshot(): CalendarState {
    return { day: this.day, minute: asMinute(this.minute) };
  }

  private stepMinute(): CalendarEvent[] {
    const events: CalendarEvent[] = [];
    const before = phaseOfMinute(this.minute);
    this.minute += 1;
    if (this.minute === MINUTES_PER_DAY) {
      this.minute = 0;
      this.day += 1;
      events.push({ type: "day_started", day: this.day });
    }
    const after = phaseOfMinute(this.minute);
    if (after !== before) events.push({ type: "phase_changed", phase: after });
    return events;
  }
}
