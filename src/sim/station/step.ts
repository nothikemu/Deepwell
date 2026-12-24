/**
 * One environment step, in the order of §06.2: openings, automation, power, water, gas, explicit
 * sources, heat, then sensors. Every loss and gain lands in a named ledger.
 */
import {
  CELL_MARKS,
  GAS,
  OUTSIDE,
  SPECIES,
  transportGas,
  type Face,
  type Packet,
  type Port,
} from "../atmosphere/gas";
import { stepController, threshold } from "../automation/automation";
import {
  flowPipes,
  type Liquid,
  type PipeSegment,
  type PipeSink,
  type PipeSource,
} from "../fluids/pipes";
import { waterStep, WATER_CAPACITY, type WaterNeighbours } from "../fluids/water";
import { CONDITION } from "../../content/hazards";
import { connect, type Conductor, type PowerNode } from "../networks/conductors";
import { allocatePower, type Load, type Store } from "../networks/power";
import { NEIGHBOURS, shapeSides } from "../networks/sides";
import { conduct, type ThermalFace } from "../thermal/thermal";
import {
  cellCount,
  doorRooms,
  DOORS,
  hatches,
  hasDuct,
  OUTDOORS,
  roomAt,
  roomIndex,
  ROOMS,
} from "./layout";
import { burn, conditionOf, flood, swamp, wear, type PerilEvent } from "./perils";
import {
  BANK_CAPACITY,
  BANK_TRANSFER,
  devicesOf,
  DYNAMO_OUTPUT,
  FAN_DEMAND,
  FAN_FLOW,
  footprint,
  LAMP_DEMAND,
  OUTDOOR_CAPACITY,
  OUTDOOR_TEMPERATURE,
  type Device,
  type Fan,
  type Lamp,
  type Segment,
  type StationState,
  KILN_DEMAND,
  PRECISION_DEMAND,
  STEPS_PER_MINUTE,
  TIDE_MINUTES,
  TIDE_OUTPUT,
  type Bench,
  PARTS_PER_UNIT,
  AERATOR_DEMAND,
  RADIO_DEMAND,
  RANGE_DEMAND,
} from "./state";

/** Feet position in cells. */
export interface Actor {
  x: number;
  y: number;
  mode: "ground" | "air" | "ladder";
}

export interface StepContext {
  player: Actor;
  /** Everyone else aboard: they open doors and breathe too. */
  others?: readonly Actor[];
  lampSwitch: boolean;
  /** Seeds what spreads by chance. */
  seed?: number;
  /** A squall is blowing outside. */
  storm?: boolean;
  /** Sea water a breach lets in each step. */
  breach?: number;
}

export type StationEvent = { type: "power_changed"; device: string; on: boolean } | PerilEvent;

/** Minimum steps a shed load waits before it may take power again: one calendar minute. */
const MIN_OFF = 5;
/** Equal priority loads take turns every few calendar minutes. */
const ROTATION = 25;
/** One entry per window: five along Habitation, two on the Works wall. */
const WINDOWS = [
  "habitation",
  "habitation",
  "habitation",
  "habitation",
  "habitation",
  "works",
  "works",
] as const;
const DOOR = { bulkCap: 4000, swapCap: 600 };
const HATCH = { bulkCap: 2000, swapCap: 300 };
const CONDUCTANCE = { bulkhead: 256, floor: 384, wall: 1024 };
const MACHINE_HEAT = { fan: 200, lamp: 60, dynamo: 150 };
/** Pressure index where a fan pauses, and where it is content to start again. */
const PRESSURE = { full: 125, eased: 118, starved: 75, recovered: 82 };

export function toConductor(s: Segment): Conductor {
  return {
    id: s.id,
    x: s.x,
    y: s.y,
    sides: shapeSides(s.shape, s.rotation),
    state: s.state === "closed" ? "open" : s.state,
  };
}

export const conductorsOf = (state: StationState, medium: Segment["medium"]) =>
  state.segments.filter((s) => s.medium === medium).map(toConductor);

export const nodeOf = (d: Device): PowerNode => ({ id: d.id, cells: footprint(d) });

const POWERED = new Set<Device["kind"]>([
  "bank",
  "dynamo",
  "tide",
  "fan",
  "lamp",
  "kiln",
  "precision",
  "range",
  "aerator",
  "radio",
]);

export const powerNodes = (state: StationState) =>
  state.devices.filter((d) => POWERED.has(d.kind)).map(nodeOf);

/** Units a minute that everything joined to a machine could give it this step. */
export function supplyFor(state: StationState, id: string): number {
  const network = connect(conductorsOf(state, "bus"), powerNodes(state)).find((n) =>
    n.nodes.includes(id),
  );
  if (!network) return 0;
  let parts = 0;
  for (const d of state.devices) {
    if (!network.nodes.includes(d.id) || state.disabled.includes(d.id)) continue;
    if (d.kind === "bank") parts += Math.min(BANK_TRANSFER, d.charge);
    if (d.kind === "dynamo" && (d.pedalled || d.assisted)) parts += DYNAMO_OUTPUT;
    if (d.kind === "tide" && d.turning) parts += TIDE_OUTPUT;
  }
  return (parts * STEPS_PER_MINUTE) / PARTS_PER_UNIT;
}

/** The tide runs and slackens by turns. */
export const tideRunning = (step: number) =>
  Math.floor(step / (TIDE_MINUTES * STEPS_PER_MINUTE)) % 2 === 0;

export const signalNodes = (state: StationState) =>
  state.devices.filter((d) => d.kind === "gauge" || d.kind === "fan").map(nodeOf);

export function openings(state: StationState, ctx: StepContext) {
  const actors = [ctx.player, ...(ctx.others ?? [])];
  const doors = DOORS.filter(
    (d) =>
      !state.sealed[d.id] &&
      (state.doors[d.id] ||
        actors.some(
          (a) => a.mode !== "ladder" && a.y === d.floorRow && Math.abs(a.x - d.column) < 1.25,
        )),
  ).map((d) => d.id);
  const open = hatches()
    .filter((h) =>
      actors.some(
        (a) =>
          a.mode === "ladder" &&
          Math.abs(a.x - (h.column + 0.5)) < 0.75 &&
          a.y > h.row &&
          a.y < h.row + 2.5,
      ),
    )
    .map((h) => `${h.column},${h.row}`);
  return { doors, hatches: open };
}

/** What a fan is told this step: a gauge on its command wire, or nothing at all. */
export function fanSignal(
  state: StationState,
  fan: Fan,
  networks: ReturnType<typeof connect>,
): boolean | null {
  const network = networks.find((n) => n.nodes.includes(fan.id));
  const gauges = devicesOf(state, "gauge").filter((g) => network?.nodes.includes(g.id));
  return gauges.length === 0 ? null : gauges.some((g) => g.request);
}

function automate(state: StationState): void {
  const fans = devicesOf(state, "fan");
  if (fans.length === 0) return;
  const networks = connect(conductorsOf(state, "signal"), signalNodes(state));
  for (const fan of fans) {
    fan.controller = stepController(fan.controller, fanSignal(state, fan, networks), state.step);
  }
}

/** Gas over free volume, scaled by temperature; 100 is normal. */
export function pressureIndex(state: StationState, room: number): number {
  const kelvin = state.heat.energy[room]! / state.heat.capacity[room]!;
  return (state.air.total(room) * 100 * kelvin) / (state.air.volume[room]! * 300);
}

function isBlocked(state: StationState, fan: Fan): boolean {
  const ports = fanPorts(fan);
  if (!ports) return false;
  if (ports.from === OUTSIDE) {
    const pressure = pressureIndex(state, ports.to);
    return fan.blocked ? pressure > PRESSURE.eased : pressure >= PRESSURE.full;
  }
  const pressure = pressureIndex(state, ports.from);
  return fan.blocked ? pressure < PRESSURE.recovered : pressure <= PRESSURE.starved;
}

type Consumer = Fan | Lamp | Bench;

export const DEMAND: Record<Consumer["kind"], number> = {
  fan: FAN_DEMAND,
  lamp: LAMP_DEMAND,
  kiln: KILN_DEMAND,
  precision: PRECISION_DEMAND,
  range: RANGE_DEMAND,
  aerator: AERATOR_DEMAND,
  radio: RADIO_DEMAND,
};
const BENCHES = new Set<Device["kind"]>(["kiln", "precision", "range", "aerator", "radio"]);

function power(state: StationState, ctx: StepContext, events: StationEvent[]): void {
  const fans = devicesOf(state, "fan");
  const stopped = new Set(state.disabled);
  // Decided before allocation, so a jammed fan never claims supply it cannot use.
  for (const fan of fans) fan.blocked = isBlocked(state, fan);
  const lamps = devicesOf(state, "lamp");
  for (const lamp of lamps) lamp.wanted = ctx.lampSwitch;
  for (const tide of devicesOf(state, "tide")) tide.turning = tideRunning(state.step);
  const benches = state.devices.filter((d): d is Bench => BENCHES.has(d.kind));
  const consumers: Consumer[] = [...fans, ...lamps, ...benches];
  const asking = (d: Consumer) => {
    if (stopped.has(d.id)) return false;
    if (d.kind === "fan") return d.controller.output && !d.blocked;
    if (d.kind === "lamp") return d.wanted;
    if (d.kind === "range" || d.kind === "aerator" || d.kind === "radio") {
      return state.running[d.kind];
    }
    const job = state.crafting[d.kind];
    return state.attending === d.kind && job !== null && job.progress < job.total;
  };
  const granted = new Set<string>();
  const networks = connect(conductorsOf(state, "bus"), powerNodes(state));
  for (const network of networks) {
    const loads: Load[] = consumers
      .filter((d) => network.nodes.includes(d.id) && asking(d))
      .map((d) => ({
        id: d.id,
        demand: DEMAND[d.kind],
        rank: d.rank,
        on: d.powered,
        since: d.since,
      }));
    const stores: Store[] = devicesOf(state, "bank")
      .filter((d) => network.nodes.includes(d.id) && !stopped.has(d.id))
      .map((d) => ({
        id: d.id,
        charge: d.charge,
        capacity: BANK_CAPACITY,
        transfer: BANK_TRANSFER,
      }));
    const cranked = devicesOf(state, "dynamo").filter(
      (d) => (d.pedalled || d.assisted) && network.nodes.includes(d.id) && !stopped.has(d.id),
    );
    const turning = devicesOf(state, "tide").filter(
      (d) => d.turning && network.nodes.includes(d.id) && !stopped.has(d.id),
    );
    // Worn machines give three quarters.
    const output = (d: Device, full: number) =>
      conditionOf(state, d.id) < CONDITION.worn ? Math.floor((full * 3) / 4) : full;
    const generation =
      cranked.reduce((sum, d) => sum + output(d, DYNAMO_OUTPUT), 0) +
      turning.reduce((sum, d) => sum + output(d, TIDE_OUTPUT), 0);
    const result = allocatePower({
      generation,
      loads,
      stores,
      rotation: Math.floor(state.step / ROTATION),
      minOff: MIN_OFF,
    });
    for (const id of result.granted) granted.add(id);
    for (const bank of devicesOf(state, "bank")) {
      bank.charge = result.charges.get(bank.id) ?? bank.charge;
    }
    const used = loads
      .filter((l) => result.granted.has(l.id))
      .reduce((sum, l) => sum + l.demand, 0);
    state.ledger.powerGenerated += generation;
    state.ledger.powerUsed += used;
    state.ledger.powerCurtailed += result.curtailed;
    state.ledger.powerCharged += result.charged;
    state.ledger.powerDischarged += result.discharged;
  }
  for (const d of consumers) {
    const on = granted.has(d.id);
    // Only a load shed for lack of power has to rest; a switch may be flipped freely.
    d.since = asking(d) && !on && d.powered ? 0 : d.since + 1;
    if (on !== d.powered) events.push({ type: "power_changed", device: d.id, on });
    d.powered = on;
  }
}

/** The segment a tank, grate or outfall draws through: one in its cells or facing them. */
export function attachment(
  state: StationState,
  d: Device,
  medium: "fresh" | "drain",
): Segment | undefined {
  const cells = new Set(footprint(d).map(([x, y]) => `${x},${y}`));
  return state.segments.find(
    (s) =>
      s.medium === medium &&
      (cells.has(`${s.x},${s.y}`) ||
        NEIGHBOURS.some(
          ([side, dx, dy]) =>
            shapeSides(s.shape, s.rotation) & side && cells.has(`${s.x + dx},${s.y + dy}`),
        )),
  );
}

function runPipes(
  state: StationState,
  medium: "fresh" | "drain",
  sources: PipeSource[],
  sinks: PipeSink[],
): void {
  const segments = state.segments.filter((s) => s.medium === medium);
  const views: PipeSegment[] = segments.map((s) => ({
    id: s.id,
    x: s.x,
    y: s.y,
    sides: shapeSides(s.shape, s.rotation),
    intact: s.state === "intact",
    liquid: s.liquid,
    amount: s.amount,
  }));
  flowPipes(views, sources, sinks, state.step);
  segments.forEach((s, i) => {
    s.liquid = views[i]!.liquid;
    s.amount = views[i]!.amount;
  });
}

const cellIndex = (x: number, y: number, width: number) => y * width + x;

const neighbourCache = new Map<string, WaterNeighbours>();

/** Which cells water can reach from which; only an open door changes it. */
function waterNeighbours(state: StationState, width: number, height: number): WaterNeighbours {
  const key = `${width}x${height}:${state.openings.doors.join()}`;
  const cached = neighbourCache.get(key);
  if (cached) return cached;
  const below = new Int32Array(width * height).fill(-1);
  const left = new Int32Array(width * height).fill(-1);
  const right = new Int32Array(width * height).fill(-1);
  ROOMS.forEach((room) => {
    for (let y = room.y0; y <= room.y1; y += 1) {
      for (let x = room.x0; x <= room.x1; x += 1) {
        const i = cellIndex(x, y, width);
        if (y < room.y1) below[i] = cellIndex(x, y + 1, width);
        if (x > room.x0) left[i] = cellIndex(x - 1, y, width);
        if (x < room.x1) right[i] = cellIndex(x + 1, y, width);
      }
    }
  });
  for (const door of DOORS) {
    if (!state.openings.doors.includes(door.id)) continue;
    for (const y of [door.floorRow - 2, door.floorRow - 1]) {
      right[cellIndex(door.column - 1, y, width)] = cellIndex(door.column, y, width);
      left[cellIndex(door.column, y, width)] = cellIndex(door.column - 1, y, width);
    }
  }
  const neighbours = { below, left, right };
  neighbourCache.set(key, neighbours);
  return neighbours;
}

/** Where a leak from a segment lands: its own cell, or the one above for a floor row. */
export function leakCell(s: { x: number; y: number }): [number, number] | null {
  if (roomAt(s.x, s.y) >= 0) return [s.x, s.y];
  return roomAt(s.x, s.y - 1) >= 0 ? [s.x, s.y - 1] : null;
}

function water(state: StationState, width: number, rate?: number): void {
  const height = state.water.length / width;
  const tanks = devicesOf(state, "tank");
  const fixed = state.devices.filter((d) => d.kind === "grate" || d.kind === "outfall");

  // A pinhole takes a mark a step from the line, pulling more water toward itself.
  const leaks = state.segments.flatMap((segment) => {
    const cell = segment.leaking && segment.state !== "broken" ? leakCell(segment) : null;
    if (!cell) return [];
    const i = cellIndex(cell[0], cell[1], width);
    const liquid: Liquid = segment.medium === "fresh" ? "fresh" : "waste";
    const room = state.water[i]! < WATER_CAPACITY ? 1 : 0;
    return [{ i, medium: segment.medium, sink: { segment: segment.id, liquid, room, taken: 0 } }];
  });
  const leaksIn = (medium: "fresh" | "drain") =>
    leaks.filter((l) => l.medium === medium).map((l) => l.sink);

  // Fresh: casks feed, basins fill.
  const freshSources: { tank: (typeof tanks)[number]; source: PipeSource }[] = [];
  const freshSinks: { tank: (typeof tanks)[number]; sink: PipeSink }[] = [];
  for (const tank of tanks) {
    const segment = attachment(state, tank, "fresh");
    if (!segment) continue;
    if (tank.role === "source") {
      freshSources.push({
        tank,
        source: { segment: segment.id, liquid: "fresh", available: tank.amount },
      });
    } else {
      freshSinks.push({
        tank,
        sink: { segment: segment.id, liquid: "fresh", room: tank.capacity - tank.amount, taken: 0 },
      });
    }
  }
  runPipes(
    state,
    "fresh",
    freshSources.map((f) => f.source),
    [...leaksIn("fresh"), ...freshSinks.map((f) => f.sink)],
  );
  for (const { tank, source } of freshSources) tank.amount = source.available;
  for (const { tank, sink } of freshSinks) tank.amount += sink.taken;

  // A basin in use turns clean water into used water.
  for (const tank of tanks) {
    if (tank.role === "sink" && state.step % MIN_OFF === 0 && tank.amount > 0) {
      tank.amount -= 1;
      tank.used += 1;
    }
  }

  // Drain: floor grates and used water leave overboard.
  const drainSources: { apply: () => void; source: PipeSource }[] = [];
  const drainSinks: PipeSink[] = [];
  for (const d of fixed) {
    const segment = attachment(state, d, "drain");
    if (!segment) continue;
    if (d.kind === "grate") {
      const i = cellIndex(d.x, d.y, width);
      const available = Math.min(state.water[i]!, 10);
      const source: PipeSource = { segment: segment.id, liquid: "waste", available };
      drainSources.push({ source, apply: () => (state.water[i]! -= available - source.available) });
    } else {
      drainSinks.push({ segment: segment.id, liquid: "waste", room: 1_000_000, taken: 0 });
    }
  }
  for (const tank of tanks) {
    const segment = tank.used > 0 ? attachment(state, tank, "drain") : undefined;
    if (!segment) continue;
    const source: PipeSource = { segment: segment.id, liquid: "waste", available: tank.used };
    drainSources.push({ source, apply: () => (tank.used = source.available) });
  }
  runPipes(
    state,
    "drain",
    drainSources.map((d) => d.source),
    [...leaksIn("drain"), ...drainSinks],
  );
  for (const d of drainSources) d.apply();
  for (const sink of drainSinks) state.ledger.waterOverboard += sink.taken;
  for (const leak of leaks) state.water[leak.i]! += leak.sink.taken;

  flood(state, rate);
  waterStep(state.water, waterNeighbours(state, width, height), state.step);

  // Water takes room that air would have had.
  ROOMS.forEach((room, r) => {
    let flooded = 0;
    for (let y = room.y0; y <= room.y1; y += 1) {
      for (let x = room.x0; x <= room.x1; x += 1) flooded += state.water[cellIndex(x, y, width)]!;
    }
    state.air.volume[r] = cellCount(room) * CELL_MARKS - flooded;
  });
}

/** The openings air can pass through, in a fixed order so their rounding debt stays put. */
function airFaces(state: StationState): Face[] {
  const faces: Face[] = DOORS.map((d) => {
    const [a, b] = doorRooms(d);
    return { a, b, vertical: false, open: state.openings.doors.includes(d.id), ...DOOR };
  });
  for (const h of hatches()) {
    faces.push({
      a: h.above >= 0 ? h.above : OUTSIDE,
      b: h.below >= 0 ? h.below : OUTSIDE,
      vertical: true,
      open: state.openings.hatches.includes(`${h.column},${h.row}`),
      ...HATCH,
    });
  }
  return faces;
}

/** Where a fan takes air from and sends it, or null when it only stirs its own room. */
export function fanPorts(fan: Fan, amount = FAN_FLOW): Packet | null {
  const room = roomAt(fan.x, fan.y);
  if (room < 0) return null;
  const behind = fan.direction === "west" ? fan.x + fan.w : fan.x - 1;
  const ahead = fan.direction === "west" ? fan.x - 1 : fan.x + fan.w;
  for (let dy = 0; dy < fan.h; dy += 1) {
    if (hasDuct(behind, fan.y + dy)) return { from: OUTSIDE, to: room, amount };
    if (hasDuct(ahead, fan.y + dy)) return { from: room, to: OUTSIDE, amount };
  }
  return null;
}

function temperatures(state: StationState): Int32Array {
  return Int32Array.from(ROOMS, (_, i) =>
    Math.trunc((state.heat.energy[i]! * 10) / state.heat.capacity[i]!),
  );
}

const sumRooms = (energy: Int32Array) => ROOMS.reduce((sum, _, i) => sum + energy[i]!, 0);

function gas(state: StationState, ctx: StepContext): void {
  const flaps: Port[] = devicesOf(state, "vent").map((v) => ({
    cell: roomAt(v.x, v.y),
    open: v.open,
    kind: "flap",
  }));
  // Whoever is in Habitation or Works keeps a window cracked.
  const occupied = new Set(
    (ctx.others ?? []).map((a) => roomAt(Math.floor(a.x), Math.floor(a.y - 1))),
  );
  const windows: Port[] = WINDOWS.map((id) => {
    const room = roomIndex(id);
    return { cell: room, open: occupied.has(room), kind: "vent" };
  });
  const ports: Port[] = [...flaps, ...windows];
  const fans = devicesOf(state, "fan")
    .filter((f) => f.powered)
    .flatMap(
      (f) => fanPorts(f, conditionOf(state, f.id) < CONDITION.worn ? FAN_FLOW / 2 : FAN_FLOW) ?? [],
    );
  const before = sumRooms(state.heat.energy);
  transportGas(state.air, {
    faces: airFaces(state),
    debt: state.debt.faces,
    ports,
    portDebt: state.debt.ports,
    fans,
    bulk: true,
    swap: true,
    ledger: { inflow: state.ledger.gasIn, outflow: state.ledger.gasOut },
    temperature: temperatures(state),
    heat: {
      energy: state.heat.energy,
      capacity: state.heat.capacity,
      outside: OUTDOOR_TEMPERATURE,
    },
  });
  state.ledger.heatGas += sumRooms(state.heat.energy) - before;
}

/** Breathing and the bilge: explicit conversions and sources. */
function reactions(state: StationState, ctx: StepContext): void {
  for (const actor of [ctx.player, ...(ctx.others ?? [])]) {
    const room = roomAt(Math.floor(actor.x), Math.floor(actor.y - 1));
    if (room < 0 || state.air.gas[room * SPECIES + GAS.oxygen]! <= 0) continue;
    state.air.gas[room * SPECIES + GAS.oxygen]! -= 1;
    state.air.gas[room * SPECIES + GAS.carrier]! += 1;
    state.ledger.breathed += 1;
  }
  const aft = roomIndex("aft");
  for (const [species, every] of [
    [GAS.methane, 2],
    [GAS.sulfide, 8],
  ] as const) {
    if (state.step % every !== 0) continue;
    state.air.gas[aft * SPECIES + species]! += 1;
    state.ledger.seeped[species]! += 1;
  }
}

function heatFaces(): ThermalFace[] {
  const [works, aft, habitation] = [roomIndex("works"), roomIndex("aft"), roomIndex("habitation")];
  return [
    { a: works, b: aft, conductance: CONDUCTANCE.bulkhead },
    { a: habitation, b: works, conductance: CONDUCTANCE.floor },
    { a: habitation, b: aft, conductance: CONDUCTANCE.floor },
    ...ROOMS.map((_, i) => ({ a: i, b: OUTDOORS, conductance: CONDUCTANCE.wall })),
  ];
}

function heat(state: StationState): void {
  const { energy, capacity } = state.heat;
  ROOMS.forEach((room, i) => {
    capacity[i] = cellCount(room) * CELL_MARKS + state.air.total(i);
  });
  const add = (x: number, y: number, amount: number) => {
    const room = roomAt(x, y);
    if (room < 0) return;
    energy[room]! += amount;
    state.ledger.heatMachines += amount;
  };
  for (const d of state.devices) {
    if (d.kind === "fan" && d.powered) add(d.x, d.y, MACHINE_HEAT.fan);
    if (d.kind === "lamp" && d.powered) add(d.x, d.y, MACHINE_HEAT.lamp);
    if (d.kind === "dynamo" && (d.pedalled || d.assisted)) add(d.x, d.y, MACHINE_HEAT.dynamo);
  }
  const outdoors = OUTDOOR_CAPACITY * OUTDOOR_TEMPERATURE;
  conduct(energy, capacity, heatFaces(), state.debt.heat);
  state.ledger.heatAmbient += outdoors - energy[OUTDOORS]!;
  energy[OUTDOORS] = outdoors;
}

function sense(state: StationState): void {
  for (const gauge of devicesOf(state, "gauge")) {
    const room = roomAt(gauge.x, gauge.y);
    if (room < 0) continue;
    const mix = state.air.mix(room);
    const total = state.air.total(room) || 1;
    const kelvin = state.heat.energy[room]! / state.heat.capacity[room]!;
    gauge.reading = {
      oxygen: Math.round((mix[GAS.oxygen]! * 1000) / total),
      trace: Math.round(((mix[GAS.methane]! + mix[GAS.sulfide]!) * 1000) / total),
      pressure: Math.round((total * 100 * kelvin) / (state.air.volume[room]! * 300)),
      temperature: Math.round(kelvin - 273),
    };
    if (state.step % MIN_OFF === 0)
      gauge.history = [...gauge.history, gauge.reading.oxygen].slice(-30);
    gauge.request = threshold(gauge.rule, gauge.reading.trace, gauge.request);
  }
}

export function environmentStep(
  state: StationState,
  ctx: StepContext,
  width: number,
): StationEvent[] {
  const events: StationEvent[] = [];
  state.step += 1;
  state.openings = openings(state, ctx);
  automate(state);
  swamp(state, events);
  power(state, ctx, events);
  water(state, width, ctx.breach);
  gas(state, ctx);
  reactions(state, ctx);
  burn(state, ctx.seed ?? 0, events);
  heat(state);
  sense(state);
  wear(state, ctx.storm ?? false);
  return events;
}
