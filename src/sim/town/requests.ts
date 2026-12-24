/** Favours asked at the board: deliveries, surveys, visits, repairs and shares for the store. */
import { MARKET_CLOSE, REQUESTS, SEASON_DAYS, type RequestSpec } from "../../content/town";
import { countItem, takeItems } from "../inventory/inventory";
import { clockOf } from "../crew/planner";
import type { World, WorldEvent } from "../world";
import { addTrust } from "./people";
import { note, type RequestState } from "./state";

export const requestSpec = (id: string) => REQUESTS.find((r) => r.id === id);
const seasonIndex = (day: number) => Math.floor((day - 1) / SEASON_DAYS);

/** The state of a request this season, or null if it's on offer. */
export function requestState(world: World, id: string): RequestState | null {
  const state = world.town.requests[id];
  return state && state.season === seasonIndex(world.calendar.snapshot().day) ? state : null;
}

export type RequestRefusal = "busy" | "not_here" | "closed" | "missing_parts";
export type Outcome = { ok: true; events: WorldEvent[] } | { ok: false; reason: RequestRefusal };

export function accept(world: World, id: string): Outcome {
  const spec = requestSpec(id);
  if (!spec) return { ok: false, reason: "not_here" };
  if (requestState(world, id)) return { ok: false, reason: "busy" };
  const { day } = world.calendar.snapshot();
  const by = spec.days ? (day - 1 + spec.days) * 1440 + MARKET_CLOSE : null;
  world.town.requests = {
    ...world.town.requests,
    [id]: { status: "open", given: 0, by, season: seasonIndex(day) },
  };
  if (spec.kind === "visit") world.town.seenDeck = false;
  return { ok: true, events: [] };
}

/** Let a request go. Nothing is held against you. */
export function cancel(world: World, id: string): Outcome {
  if (requestState(world, id)?.status !== "open") return { ok: false, reason: "not_here" };
  const rest = { ...world.town.requests };
  delete rest[id];
  world.town.requests = rest;
  return { ok: true, events: [] };
}

function complete(world: World, spec: RequestSpec, state: RequestState): WorldEvent[] {
  world.town.requests = { ...world.town.requests, [spec.id]: { ...state, status: "done" } };
  world.town.chits += spec.chits;
  addTrust(world.town, spec.issuer, 120);
  note(world.town, world.calendar.snapshot().day, spec.done);
  return [{ type: "request_done", title: spec.title, chits: spec.chits, text: spec.done }];
}

/** Hand in whatever can be handed in; part shares are kept. */
export function deliver(world: World, id: string): Outcome {
  const spec = requestSpec(id);
  const state = spec ? requestState(world, id) : null;
  if (!spec || state?.status !== "open") return { ok: false, reason: "not_here" };
  const { now, minute } = clockOf(world);
  if (state.by !== null && now > state.by) return { ok: false, reason: "closed" };
  if (minute >= MARKET_CLOSE || minute < 6 * 60) return { ok: false, reason: "closed" };
  if (spec.kind === "survey") {
    if (world.dive.journal.fish.length < spec.species!)
      return { ok: false, reason: "missing_parts" };
    return { ok: true, events: complete(world, spec, state) };
  }
  if (spec.kind === "visit") {
    if (!world.town.seenDeck) return { ok: false, reason: "missing_parts" };
    return { ok: true, events: complete(world, spec, state) };
  }
  const need = spec.need!;
  let given = state.given;
  let inventory = world.inventory;
  for (const item of need.items) {
    const take = Math.min(need.count - given, countItem(inventory, item, "pack"));
    if (take <= 0) continue;
    inventory = takeItems(inventory, [[item, take]], ["pack"]) ?? inventory;
    given += take;
  }
  if (given === state.given) return { ok: false, reason: "missing_parts" };
  world.inventory = inventory;
  const next = { ...state, given };
  world.town.requests = { ...world.town.requests, [id]: next };
  if (given < need.count) return { ok: true, events: [] };
  return { ok: true, events: complete(world, spec, next) };
}

/** At dawn, anything past its time lapses. */
export function expire(world: World): void {
  const { now } = clockOf(world);
  for (const [id, state] of Object.entries(world.town.requests)) {
    if (state.status === "open" && state.by !== null && now > state.by) {
      world.town.requests = { ...world.town.requests, [id]: { ...state, status: "expired" } };
    }
  }
}
