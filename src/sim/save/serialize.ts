/**
 * The whole world as text and back again. Floors, walls and the sea are rebuilt from content and the
 * seed; everything a person could notice is stored.
 */
import { DECK } from "../../content/deck";
import { GasField } from "../atmosphere/gas";
import { CalendarClock } from "../calendar";
import { rebuildDeck } from "../build/expansion";
import type { StationState } from "../station/state";
import { createWorld, type World } from "../world";

/** Rebuilt on load. */
const DERIVED = new Set(["deck", "grid", "townGrid"]);

const encode = (_key: string, value: unknown) =>
  value instanceof Int32Array ? { $i32: Array.from(value) } : value;

const decode = (_key: string, value: unknown) =>
  value !== null && typeof value === "object" && "$i32" in value
    ? Int32Array.from((value as { $i32: number[] }).$i32)
    : value;

export function capture(world: World): string {
  const kept = Object.fromEntries(Object.entries(world).filter(([key]) => !DERIVED.has(key)));
  return JSON.stringify(kept, encode);
}

export type Saved = Record<string, unknown>;

export const parsePayload = (text: string) => JSON.parse(text, decode) as Saved;

function reviveStation(saved: Record<string, unknown>): StationState {
  const air = saved.air as { count: number; gas: Int32Array; volume: Int32Array };
  const field = new GasField(air.count);
  field.gas.set(air.gas);
  field.volume.set(air.volume);
  return { ...(saved as unknown as StationState), air: field };
}

/** Lay what was saved over a fresh world, then rebuild what's derived. */
export function restore(saved: Saved): World {
  const world = createWorld(DECK, saved.seed as number);
  const { calendar, station, ...rest } = saved;
  Object.assign(world, rest);
  Object.assign(world, {
    calendar: new CalendarClock(calendar as { day: number; minute: number }),
    station: reviveStation(station as Record<string, unknown>),
  });
  rebuildDeck(world);
  return world;
}
