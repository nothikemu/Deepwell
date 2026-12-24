/**
 * The physical side of trouble: water through breaches, fire in a room, machines stopped by water
 * or worn out. Every loss and gain lands in a ledger, the same as the rest of the station.
 */
import {
  BREACH_RATE,
  CONDITION,
  DRIED,
  FIRE,
  FLOOD_CEILING,
  FUEL,
  SWAMPED,
} from "../../content/hazards";
import { DECK } from "../../content/deck";
import { hashCell } from "../../core/random";
import { GAS, SPECIES } from "../atmosphere/gas";
import { WATER_CAPACITY } from "../fluids/water";
import { roomAt, ROOMS } from "./layout";
import { footprint, type Device, type Fire, type StationState } from "./state";

export type PerilEvent =
  | { type: "fire_out"; id: string; how: "burnt" | "smothered" | "drowned" }
  | { type: "fire_spread"; id: string }
  | { type: "cable_lost"; segment: number; fire: string }
  | { type: "swamped"; device: string; on: boolean };

const WIDTH = DECK.width;
const at = (x: number, y: number) => y * WIDTH + x;

export function roomWater(state: StationState, room: number): number {
  const r = ROOMS[room]!;
  let total = 0;
  for (let y = r.y0; y <= r.y1; y += 1) {
    for (let x = r.x0; x <= r.x1; x += 1) total += state.water[at(x, y)]!;
  }
  return total;
}

export const conditionOf = (state: StationState, id: string) =>
  state.condition[id] ?? CONDITION.full;

const WEARS = new Set<Device["kind"]>(["fan", "dynamo", "tide", "range", "aerator"]);

/** Machines that can't run: under water, or worn right through. */
export function swamp(state: StationState, events: { push(e: PerilEvent): void }): void {
  const before = new Set(state.disabled);
  const stopped: string[] = [];
  for (const d of state.devices) {
    const cells = footprint(d);
    const low = Math.max(...cells.map(([, y]) => y));
    const depth = Math.max(
      ...cells.filter(([, y]) => y === low).map(([x, y]) => state.water[at(x, y)] ?? 0),
    );
    const wet = depth > (before.has(d.id) ? DRIED : SWAMPED) && d.kind !== "grate";
    if (wet !== before.has(d.id) && conditionOf(state, d.id) > 0) {
      events.push({ type: "swamped", device: d.id, on: wet });
    }
    if (wet || (WEARS.has(d.kind) && conditionOf(state, d.id) <= 0)) stopped.push(d.id);
  }
  state.disabled = stopped;
}

/** Sea water through open seams, and the last puddles drying. */
export function flood(state: StationState, rate: number = BREACH_RATE): void {
  for (const breach of state.breaches) {
    const room = roomAt(breach.x, breach.y);
    const i = at(breach.x, breach.y);
    if (room < 0 || roomWater(state, room) >= FLOOD_CEILING) continue;
    const marks = Math.min(rate, WATER_CAPACITY - state.water[i]!);
    state.water[i]! += marks;
    state.ledger.waterSea += marks;
  }
  // Rooms with no floor grate dry slowly; the aft bay drains instead.
  const drained = new Set(
    state.devices.filter((d) => d.kind === "grate").map((d) => roomAt(d.x, d.y)),
  );
  for (let i = state.step % 5; i < state.water.length; i += 5) {
    const held = state.water[i]!;
    if (held <= 0 || held >= DRIED) continue;
    const room = roomAt(i % WIDTH, Math.floor(i / WIDTH));
    if (room < 0 || drained.has(room)) continue;
    state.water[i] = held - 1;
    state.ledger.waterDried += 1;
  }
}

/** Take water from a cell by hand; what was bailed goes over the side. */
export function bail(state: StationState, x: number, y: number): number {
  const i = at(x, y);
  const held = state.water[i] ?? 0;
  if (held === 0) return 0;
  state.water[i] = 0;
  state.ledger.waterBailed += held;
  return held;
}

/** One step of every fire: it eats oxygen, heats the room, may spread and may give out. */
export function burn(
  state: StationState,
  seed: number,
  events: { push(e: PerilEvent): void },
): void {
  if (state.fires.length === 0) return;
  const survivors: Fire[] = [];
  const caught: Fire[] = [];
  for (const fire of state.fires) {
    const room = roomAt(fire.x, fire.y);
    const out = (how: "burnt" | "smothered" | "drowned") =>
      events.push({ type: "fire_out", id: fire.id, how });
    if (room < 0) continue;
    if ((state.water[at(fire.x, fire.y)] ?? 0) > 200) {
      out("drowned");
      continue;
    }
    const oxygen = state.air.gas[room * SPECIES + GAS.oxygen]!;
    const total = state.air.total(room) || 1;
    if ((oxygen * 1000) / total < FIRE.smother) {
      out("smothered");
      continue;
    }
    const used = Math.min(FIRE.oxygenUse, oxygen);
    state.air.gas[room * SPECIES + GAS.oxygen]! -= used;
    state.air.gas[room * SPECIES + GAS.carrier]! += used;
    state.ledger.burned += used;
    state.heat.energy[room]! += FIRE.heat;
    state.ledger.heatFire += FIRE.heat;
    fire.age += 1;
    fire.fuel -= 1;
    if (fire.age === FIRE.scorch) {
      for (const s of state.segments) {
        if (s.medium !== "bus" || s.state !== "intact") continue;
        if (roomAt(s.x, s.y) !== room || Math.abs(s.x - fire.x) > 1) continue;
        s.state = "broken";
        state.revision += 1;
        events.push({ type: "cable_lost", segment: s.id, fire: fire.id });
      }
      for (const d of state.devices) {
        if (WEARS.has(d.kind) && footprint(d).some(([x, y]) => x === fire.x && y === fire.y)) {
          state.condition[d.id] = Math.max(0, conditionOf(state, d.id) - CONDITION.worn);
        }
      }
    }
    if (fire.fuel <= 0) {
      out("burnt");
      continue;
    }
    survivors.push(fire);
    if (
      fire.age % FIRE.spreadEvery === 0 &&
      hashCell(seed, state.step, fire.x, fire.y) < FIRE.spreadChance &&
      state.fires.length + caught.length < FIRE.max
    ) {
      const next = FUEL.find(
        (f) =>
          f.y === fire.y &&
          Math.abs(f.x - fire.x) <= 6 &&
          roomAt(f.x, f.y) === room &&
          ![...state.fires, ...caught].some((o) => o.id === f.id),
      );
      if (next) {
        caught.push({ id: next.id, x: next.x, y: next.y, fuel: FIRE.fuel, age: 0 });
        events.push({ type: "fire_spread", id: next.id });
      }
    }
  }
  // Spread lands for the next step, never chaining within one.
  state.fires = [...survivors, ...caught];
}

/** Running machines lose a little each step; a storm is hard on the tide wheel. */
export function wear(state: StationState, storm: boolean): void {
  for (const d of state.devices) {
    if (!WEARS.has(d.kind)) continue;
    const running =
      (d.kind === "fan" && d.powered) ||
      (d.kind === "range" && d.powered) ||
      (d.kind === "aerator" && d.powered) ||
      (d.kind === "tide" && d.turning) ||
      (d.kind === "dynamo" && (d.pedalled || d.assisted));
    if (!running) continue;
    const loss = d.kind === "tide" && storm ? 3 : 1;
    state.condition[d.id] = Math.max(0, conditionOf(state, d.id) - loss);
  }
}
