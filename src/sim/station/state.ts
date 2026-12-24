/**
 * Everything the station remembers: room air, heat, floor water, machines, pipes and wires, queued
 * work and the ledgers that account for it. Plain data, so it snapshots and replays.
 */
import { DEVICES, ROOMS, SEGMENTS, type DeviceSpec } from "../../content/station";
import type { ItemId } from "../../content/items";
import type { Medium, Shape } from "../../content/utilities";
import { CELL_MARKS, GasField, SPECIES } from "../atmosphere/gas";
import { newController, type Controller, type ThresholdRule } from "../automation/automation";
import type { Job } from "../crafting/crafting";
import type { Liquid } from "../fluids/pipes";
import { totals } from "./audit";
import { cellCount, OUTDOORS } from "./layout";

/** Power is stored in twenty-fifths of a unit, so a small lamp can draw a fifth of one a minute. */
export const PARTS_PER_UNIT = 25;
/** Five environment steps make one calendar minute. */
export const STEPS_PER_MINUTE = 5;
/** Parts per step for a rate given in units a minute. */
const perStep = (unitsPerMinute: number) => (unitsPerMinute * PARTS_PER_UNIT) / STEPS_PER_MINUTE;
export const BANK_CAPACITY = 600 * PARTS_PER_UNIT;
export const BANK_TRANSFER = perStep(6);
export const DYNAMO_OUTPUT = perStep(5);
export const FAN_DEMAND = perStep(2);
export const KILN_DEMAND = perStep(8);
export const PRECISION_DEMAND = perStep(5);
export const TIDE_OUTPUT = perStep(16);
/** The galley range, the tank aerator and the radio draw only while in use. */
export const RANGE_DEMAND = perStep(4);
export const AERATOR_DEMAND = perStep(5);
export const RADIO_DEMAND = perStep(2);
/** Calendar minutes of each running and slack half of the tide. */
export const TIDE_MINUTES = 90;
export const LAMP_DEMAND = perStep(0.2);
/** Marks of air a running fan moves each step. */
export const FAN_FLOW = 300;

export const INDOOR_TEMPERATURE = 290;
export const OUTDOOR_TEMPERATURE = 281;
export const OUTDOOR_CAPACITY = 1_000_000;

export const RULE: ThresholdRule = { low: 5, high: 10, wants: "high" };

export interface Segment {
  id: number;
  medium: Medium;
  shape: Shape;
  rotation: number;
  x: number;
  y: number;
  state: "intact" | "broken" | "closed";
  leaking: boolean;
  liquid: Liquid | null;
  amount: number;
}

interface Base {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Bank extends Base {
  kind: "bank";
  charge: number;
}
export interface Dynamo extends Base {
  kind: "dynamo";
  pedalled: boolean;
  /** Someone else aboard is pedalling it. */
  assisted: boolean;
}
export interface Fan extends Base {
  kind: "fan";
  direction: "west" | "east";
  rank: number;
  powered: boolean;
  /** Steps since it last switched, for minimum on and off times. */
  since: number;
  /** Paused because the room it feeds is full, or the one it drains is starved. */
  blocked: boolean;
  controller: Controller;
}
export interface Lamp extends Base {
  kind: "lamp";
  rank: number;
  powered: boolean;
  since: number;
  wanted: boolean;
}
export interface Readings {
  /** Per mille of the room's air. */
  oxygen: number;
  trace: number;
  /** Pressure index; 100 is normal. */
  pressure: number;
  /** Degrees Celsius. */
  temperature: number;
}
export interface Gauge extends Base {
  kind: "gauge";
  rule: ThresholdRule;
  request: boolean;
  reading: Readings;
  /** Oxygen per mille at recent sample points, oldest first. */
  history: number[];
}
export interface Tank extends Base {
  kind: "tank";
  role: "source" | "sink";
  capacity: number;
  amount: number;
  /** Used water waiting to leave a basin. */
  used: number;
}
export interface Fixed extends Base {
  kind: "grate" | "outfall";
}
export interface Vent extends Base {
  kind: "vent";
  open: boolean;
}
/** A powered bench: draws only while someone works a job on it. */
export interface Bench extends Base {
  kind: "kiln" | "precision" | "range" | "aerator" | "radio";
  rank: number;
  powered: boolean;
  since: number;
}
export interface Tide extends Base {
  kind: "tide";
  /** The tide is running through it just now. */
  turning: boolean;
}

export type Device = Bank | Dynamo | Fan | Lamp | Gauge | Tank | Fixed | Vent | Bench | Tide;
export type CraftStation = "press" | "bench" | "kiln" | "precision";

export interface DeckModule {
  id: number;
  kind: "span" | "frame";
  row: number;
  /** Leftmost cell. */
  column: number;
  length: number;
  built: boolean;
}

export interface Breach {
  /** The seam that gave. */
  id: string;
  x: number;
  y: number;
}

export interface Fire {
  /** The fuel spot that caught. */
  id: string;
  x: number;
  y: number;
  fuel: number;
  age: number;
}

export type Order = {
  id: number;
  /** Top left cell of the job. */
  x: number;
  y: number;
  /** Where to stand, in cells. */
  centre: number;
  floorRow: number;
  progress: number;
  total: number;
  /** Why it is not advancing, when the worker is there but cannot finish. */
  blocked: "no_part" | "no_room" | null;
} & (
  | { kind: "repair"; segment: number }
  | { kind: "build"; item: ItemId; rotation: number }
  | { kind: "douse"; fire: string }
  | { kind: "patch"; breach: string; item: ItemId }
  | { kind: "bail" }
  | { kind: "service"; device: string; item: ItemId }
  | { kind: "deck"; module: number; item: ItemId }
  | { kind: "move"; device: string; to: { x: number; y: number } }
  | { kind: "dismantle" | "rotate"; segment: number | null; device: string | null }
);

export interface Ledger {
  gasIn: number[];
  gasOut: number[];
  /** Trace gas seeping out of the bilge. */
  seeped: number[];
  /** Oxygen turned into carrier by breathing. */
  breathed: number;
  powerGenerated: number;
  powerUsed: number;
  powerCurtailed: number;
  powerCharged: number;
  powerDischarged: number;
  /** Charge thrown away when a bank is taken apart. */
  powerDiscarded: number;
  waterOverboard: number;
  waterUsed: number;
  waterRain: number;
  /** Sea water through breaches, and what was bailed out or dried off. */
  waterSea: number;
  waterBailed: number;
  waterDried: number;
  /** Oxygen turned into carrier by fire. */
  burned: number;
  heatFire: number;
  /** Thermal energy from machines, from outdoors through walls and carried by moving air. */
  heatMachines: number;
  heatAmbient: number;
  heatGas: number;
  /** What there was at the start, so the books can be checked. */
  baseline: { gas: number[]; water: number; charge: number; heat: number };
}

export interface StationState {
  /** Environment steps taken. */
  step: number;
  air: GasField;
  /** Rooms, then the outdoors. */
  heat: { energy: Int32Array; capacity: Int32Array };
  /** Loose water per deck cell. */
  water: Int32Array;
  segments: Segment[];
  devices: Device[];
  doors: Record<string, boolean>;
  /** Which openings were open on the last step, for drawing. */
  openings: { doors: string[]; hatches: string[] };
  debt: { faces: Int32Array; ports: Int32Array; heat: Int32Array };
  ledger: Ledger;
  crafting: Record<CraftStation, Job | null>;
  /** The powered bench someone is working at, if any. */
  attending: "kiln" | "precision" | null;
  /** Galley and radio equipment the crew is using this tick. */
  running: { range: boolean; aerator: boolean; radio: boolean };
  orders: Order[];
  breaches: Breach[];
  fires: Fire[];
  /** Deck spans added to the open decks. */
  modules: DeckModule[];
  /** Wear on running machines; a machine not listed is as new. */
  condition: Record<string, number>;
  /** Doors wedged shut against trouble. */
  sealed: Record<string, boolean>;
  /** Machines stopped by water or wear on the last step. */
  disabled: string[];
  nextId: number;
  /** Bumped whenever anything is laid, removed or switched. */
  revision: number;
}

export function footprint(device: { x: number; y: number; w: number; h: number }) {
  const cells: (readonly [number, number])[] = [];
  for (let dy = 0; dy < device.h; dy += 1) {
    for (let dx = 0; dx < device.w; dx += 1) cells.push([device.x + dx, device.y + dy]);
  }
  return cells;
}

export function createDevice(spec: DeviceSpec): Device {
  const { id, x, y } = spec;
  switch (spec.kind) {
    case "bank":
      return { kind: "bank", id, x, y, w: 2, h: 2, charge: spec.charge * PARTS_PER_UNIT };
    case "dynamo":
      return { kind: "dynamo", id, x, y, w: 2, h: 2, pedalled: false, assisted: false };
    case "fan":
      return {
        kind: "fan",
        id,
        x,
        y,
        w: 2,
        h: 2,
        direction: spec.direction,
        rank: 0,
        powered: false,
        since: 1000,
        blocked: false,
        // A fan that cannot hear its gauge keeps the air moving.
        controller: newController({ delay: 0, failsafe: true }),
      };
    case "lamp":
      return {
        kind: "lamp",
        id,
        x,
        y,
        w: 1,
        h: 1,
        rank: 1,
        powered: false,
        since: 1000,
        wanted: false,
      };
    case "gauge":
      return {
        kind: "gauge",
        id,
        x,
        y,
        w: 1,
        h: 1,
        rule: { ...RULE },
        request: false,
        reading: { oxygen: 0, trace: 0, pressure: 0, temperature: 0 },
        history: [],
      };
    case "tank":
      return {
        kind: "tank",
        id,
        x,
        y,
        w: spec.w,
        h: spec.h,
        role: spec.role,
        capacity: spec.capacity,
        amount: spec.amount,
        used: 0,
      };
    case "grate":
    case "outfall":
      return { kind: spec.kind, id, x, y, w: 1, h: 1 };
    case "vent":
      return { kind: "vent", id, x, y, w: 1, h: 1, open: true };
    case "kiln":
      return { kind: "kiln", id, x, y, w: 3, h: 3, rank: 2, powered: false, since: 1000 };
    case "precision":
      return { kind: "precision", id, x, y, w: 3, h: 2, rank: 2, powered: false, since: 1000 };
    case "tide":
      return { kind: "tide", id, x, y, w: 3, h: 3, turning: false };
    case "range":
      return { kind: "range", id, x, y, w: 3, h: 2, rank: 1, powered: false, since: 1000 };
    case "aerator":
      // Just the pump: a larger footprint would bridge gaps in any cable behind the tank.
      return { kind: "aerator", id, x, y, w: 1, h: 1, rank: 1, powered: false, since: 1000 };
    case "radio":
      return { kind: "radio", id, x, y, w: 1, h: 1, rank: 3, powered: false, since: 1000 };
  }
}

const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);

export function createStation(deckCells: number): StationState {
  const air = new GasField(ROOMS.length);
  const energy = new Int32Array(ROOMS.length + 1);
  const capacity = new Int32Array(ROOMS.length + 1);
  ROOMS.forEach((room, i) => {
    const cells = cellCount(room);
    air.volume[i] = cells * CELL_MARKS;
    air.set(
      i,
      room.air.map((m) => m * cells),
    );
    capacity[i] = air.volume[i] + air.total(i);
    energy[i] = capacity[i] * INDOOR_TEMPERATURE;
  });
  capacity[OUTDOORS] = OUTDOOR_CAPACITY;
  energy[OUTDOORS] = OUTDOOR_CAPACITY * OUTDOOR_TEMPERATURE;

  let nextId = 0;
  const segments: Segment[] = SEGMENTS.map((spec) => {
    nextId += 1;
    return {
      id: nextId,
      medium: spec.medium,
      shape: spec.shape,
      rotation: spec.rotation,
      x: spec.x,
      y: spec.y,
      state: spec.broken ? "broken" : "intact",
      leaking: spec.leaking ?? false,
      liquid: spec.medium === "fresh" ? "fresh" : null,
      amount: spec.medium === "fresh" ? 20 : 0,
    };
  });

  const state: StationState = {
    step: 0,
    air,
    heat: { energy, capacity },
    water: new Int32Array(deckCells),
    segments,
    devices: DEVICES.map(createDevice).sort(byId),
    doors: {},
    openings: { doors: [], hatches: [] },
    debt: { faces: new Int32Array(64), ports: new Int32Array(16), heat: new Int32Array(64) },
    ledger: {
      gasIn: Array<number>(SPECIES).fill(0),
      gasOut: Array<number>(SPECIES).fill(0),
      seeped: Array<number>(SPECIES).fill(0),
      breathed: 0,
      waterSea: 0,
      waterBailed: 0,
      waterDried: 0,
      burned: 0,
      heatFire: 0,
      powerGenerated: 0,
      powerUsed: 0,
      powerCurtailed: 0,
      powerCharged: 0,
      powerDischarged: 0,
      powerDiscarded: 0,
      waterOverboard: 0,
      waterUsed: 0,
      waterRain: 0,
      heatMachines: 0,
      heatAmbient: 0,
      heatGas: 0,
      baseline: { gas: [], water: 0, charge: 0, heat: 0 },
    },
    crafting: { press: null, bench: null, kiln: null, precision: null },
    attending: null,
    running: { range: false, aerator: false, radio: false },
    orders: [],
    breaches: [],
    fires: [],
    modules: [],
    condition: {},
    sealed: {},
    disabled: [],
    nextId,
    revision: 0,
  };
  state.ledger.baseline = totals(state);
  return state;
}

export function device<K extends Device["kind"]>(
  state: StationState,
  id: string,
  kind: K,
): Extract<Device, { kind: K }> | undefined {
  return state.devices.find((d) => d.id === id && d.kind === kind) as
    Extract<Device, { kind: K }> | undefined;
}

export const devicesOf = <K extends Device["kind"]>(state: StationState, kind: K) =>
  state.devices.filter((d): d is Extract<Device, { kind: K }> => d.kind === kind);
