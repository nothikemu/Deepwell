/**
 * Plain language about the station: why a machine is or isn't working, the route that feeds it with
 * its first fault, and the few things worth warning about.
 */
import { getItem } from "../../content/items";
import { DECK } from "../../content/deck";
import { MEDIUM_NAMES, REPAIR_PARTS, SEGMENT_ITEMS } from "../../content/utilities";
import { GAS, OUTSIDE, SPECIES } from "../atmosphere/gas";
import { isCycling } from "../automation/automation";
import { firstBreak, route } from "../networks/conductors";
import { ROOMS, roomAt, roomIndex } from "./layout";
import {
  BANK_CAPACITY,
  devicesOf,
  FAN_DEMAND,
  PARTS_PER_UNIT,
  STEPS_PER_MINUTE,
  type Bank,
  type Device,
  type Fan,
  type Gauge,
  type Lamp,
  type Segment,
  type StationState,
  type Tank,
  type Bench,
} from "./state";
import { conductorsOf, fanPorts, nodeOf, powerNodes, signalNodes, supplyFor, DEMAND } from "./step";

export interface Trace {
  segments: number[];
  faulty: number | null;
}

export interface Inspection {
  title: string;
  status: string;
  tone: "good" | "warn" | "bad";
  reason: string;
  action: string;
  readings: [string, string][];
  trace: Trace | null;
}

export const RANK_NAMES = ["Emergency", "Habitation", "Production", "Optional"] as const;

const DEVICE_TITLES: Record<Device["kind"], string> = {
  bank: "Storage bank",
  dynamo: "Pedal dynamo",
  fan: "Room fan",
  lamp: "Wall lamp",
  gauge: "Air gauge",
  tank: "Water tank",
  grate: "Floor drain",
  outfall: "Outfall",
  vent: "Floor vent",
  kiln: "Glaze kiln",
  precision: "Precision table",
  tide: "Tide wheel",
  range: "Galley range",
  aerator: "Brood tank aerator",
  radio: "Radio shelf",
};

/** What a machine is called, telling the two kinds of tank apart. */
export function deviceName(device: Device): string {
  if (device.kind === "tank") return device.role === "source" ? "Water cask" : "Wash basin";
  return DEVICE_TITLES[device.kind];
}

const report = (partial: Partial<Inspection> & { title: string; status: string }): Inspection => ({
  tone: "good",
  reason: "",
  action: "",
  readings: [],
  trace: null,
  ...partial,
});

const units = (parts: number) => Math.floor(parts / PARTS_PER_UNIT);
const perMinute = (parts: number) => (parts * STEPS_PER_MINUTE) / PARTS_PER_UNIT;
const percent = (perMille: number) => `${(perMille / 10).toFixed(1)}%`;

/** Where the fault on the way from a source lies, and what to do about it. */
interface Supply {
  source: Bank | Device | null;
  connected: boolean;
  trace: Trace | null;
  reason: string;
  action: string;
}

function supplyOf(state: StationState, id: string): Supply {
  const conductors = conductorsOf(state, "bus");
  const nodes = powerNodes(state);
  const sources = state.devices.filter(
    (d) => d.kind === "bank" || d.kind === "dynamo" || d.kind === "tide",
  );
  // The first source that is actually joined wins; else the first that was meant to be.
  const joined = sources.find((s) => {
    const path = route(conductors, nodes, s.id, id);
    return path !== null && firstBreak(conductors, nodes, s.id, id) === null;
  });
  const source =
    joined ?? sources.find((s) => route(conductors, nodes, s.id, id)) ?? sources[0] ?? null;
  if (!source) {
    return {
      source: null,
      connected: false,
      trace: null,
      reason: "There is no power source.",
      action: "Set up a storage bank or dynamo.",
    };
  }
  const path = route(conductors, nodes, source.id, id);
  const first = firstBreak(conductors, nodes, source.id, id);
  if (!first)
    return {
      source,
      connected: true,
      trace: { segments: path ?? [], faulty: null },
      reason: "",
      action: "",
    };
  if (first.kind === "gap") {
    return {
      source,
      connected: false,
      trace: null,
      reason: `No cable reaches it: nothing is laid at column ${first.x}, row ${first.y}.`,
      action: "Lay a cable across the gap.",
    };
  }
  const segment = state.segments.find((s) => s.id === first.id)!;
  const trace = { segments: path ?? [], faulty: first.id };
  if (segment.state === "closed") {
    return {
      source,
      connected: false,
      trace,
      reason: "A cutoff is shut on the way here.",
      action: "Open the cutoff.",
    };
  }
  const part = getItem(REPAIR_PARTS[segment.medium]).name;
  return {
    source,
    connected: false,
    trace,
    reason: `The cable to it is broken at column ${segment.x}.`,
    action: `Mend it with 1 ${part}. Stand under the break.`,
  };
}

/** Environment steps run every nine ticks. */
export const delaySeconds = (steps: number) => Math.round((steps * 9) / 60);

const clock = (steps: number) => {
  const minutes = Math.ceil(steps / STEPS_PER_MINUTE);
  return `${minutes} more minute${minutes === 1 ? "" : "s"}`;
};

function inspectFan(state: StationState, fan: Fan): Inspection {
  const supply = supplyOf(state, fan.id);
  const ports = fanPorts(fan);
  const override = fan.controller.override;
  const readings: [string, string][] = [
    ["Draws", `${perMinute(FAN_DEMAND)} units a minute`],
    ["Priority", RANK_NAMES[fan.rank] ?? String(fan.rank)],
    ["Delay", `${delaySeconds(fan.controller.delay)} s`],
    ["Control", override ? (override.value ? "Forced on" : "Forced off") : "Automatic"],
    ["Arrow", fan.direction === "west" ? "← west" : "→ east"],
  ];
  if (isCycling(fan.controller)) {
    readings.push(["Warning", "Switching on and off often: the gauge thresholds are close."]);
  }
  const base = { title: DEVICE_TITLES.fan, readings, trace: supply.trace };
  if (fan.powered && fan.controller.unknown) {
    const gauge = devicesOf(state, "gauge")[0];
    const wire = gauge
      ? lineBetween(state, "signal", signalNodes(state), gauge.id, fan.id)
      : { trace: null, reason: "It has no gauge to listen to." };
    return report({
      ...base,
      status: "Running",
      tone: "warn",
      reason: `${wire.reason.replace(/\.$/, "") || "It hears no gauge"}, so it runs to be safe.`,
      action: "Mend the command wire.",
      trace: wire.trace,
    });
  }
  if (fan.powered) {
    const air = !ports
      ? "There is no duct behind it, so it only stirs the room."
      : ports.from < 0
        ? "Drawing outside air in through the wall duct."
        : "Pushing room air out through the wall duct. Outside air only returns through open ways.";
    return report({
      ...base,
      status: "Running",
      tone: ports && ports.from < 0 ? "good" : "warn",
      reason: air,
    });
  }
  if (!fan.controller.output) {
    const gauge = devicesOf(state, "gauge")[0];
    const reason = override
      ? `Switched off by hand for ${clock(override.until === null ? 0 : override.until - state.step)}.`
      : `The air is clean enough: trace gas ${gauge ? percent(gauge.reading.trace) : "unknown"}. It starts above ${gauge ? percent(gauge.rule.high) : "1%"}.`;
    return report({
      ...base,
      status: "Stopped",
      tone: override ? "warn" : "good",
      reason,
      action: "Choose Run to override.",
    });
  }
  if (fan.blocked) {
    const full = ports?.from === OUTSIDE;
    return report({
      ...base,
      status: "Paused",
      tone: "warn",
      reason: full ? "The bay is over pressured." : "The bay is starved of air.",
      action: full
        ? "Open the floor vent so old air can leave."
        : "Let air back in: open the door, or turn the fan round.",
    });
  }
  if (!supply.connected) {
    return report({
      ...base,
      status: "Stopped",
      tone: "bad",
      reason: supply.reason,
      action: supply.action,
    });
  }
  const bank = devicesOf(state, "bank").reduce((sum, b) => sum + b.charge, 0);
  const cranking = devicesOf(state, "dynamo").some((d) => d.pedalled || d.assisted);
  if (bank < FAN_DEMAND && !cranking) {
    return report({
      ...base,
      status: "Stopped",
      tone: "bad",
      reason: "No stored power.",
      action: "Crank the pedal dynamo.",
    });
  }
  return report({
    ...base,
    status: "Waiting",
    tone: "warn",
    reason: "Power is going to more urgent loads, or it has just been shed.",
    action: "Raise its priority or add supply.",
  });
}

function inspectSegment(segment: Segment): Inspection {
  const title = MEDIUM_NAMES[segment.medium];
  const part = SEGMENT_ITEMS[segment.medium][segment.shape];
  const readings: [string, string][] = [
    ["Shape", segment.shape],
    ["Part", part ? getItem(part).name : "Fixed"],
  ];
  if (segment.liquid)
    readings.push([
      "Holds",
      `${segment.amount} marks ${segment.liquid === "fresh" ? "fresh" : "used"} water`,
    ]);
  const repair = `Mend it with 1 ${getItem(REPAIR_PARTS[segment.medium]).name}.`;
  if (segment.state === "broken") {
    return report({
      title,
      status: "Broken",
      tone: "bad",
      reason: "A length has parted.",
      action: repair,
      readings,
    });
  }
  if (segment.leaking) {
    return report({
      title,
      status: "Leaking",
      tone: "warn",
      reason: "A pinhole weeps into the room.",
      action: repair,
      readings,
    });
  }
  if (segment.state === "closed") {
    return report({
      title,
      status: "Shut",
      tone: "warn",
      reason: "Nothing passes this cutoff.",
      action: "Open it.",
      readings,
    });
  }
  return report({ title, status: "Sound", reason: "Passing what it should.", readings });
}

function inspectBank(state: StationState, bank: Bank): Inspection {
  const loads = state.devices.filter(
    (d) => (d.kind === "fan" || d.kind === "lamp") && d.powered,
  ).length;
  const low = bank.charge < BANK_CAPACITY / 10;
  return report({
    title: DEVICE_TITLES.bank,
    status: loads > 0 ? "Supplying" : "Holding",
    tone: low ? "warn" : "good",
    reason: low ? "Nearly empty." : "Stores what nothing else is using.",
    action: low ? "Crank the pedal dynamo." : "",
    readings: [
      ["Charge", `${units(bank.charge)} of ${units(BANK_CAPACITY)}`],
      ["Running now", `${loads} load${loads === 1 ? "" : "s"}`],
    ],
  });
}

function inspectGauge(gauge: Gauge): Inspection {
  const room = ROOMS[roomAt(gauge.x, gauge.y)];
  const r = gauge.reading;
  const poor = r.oxygen < 190 || r.trace > 10;
  return report({
    title: `${DEVICE_TITLES.gauge}${room ? `, ${room.name}` : ""}`,
    status: poor ? "Stale" : "Fresh",
    tone: poor ? "warn" : "good",
    reason: gauge.request ? "Asking connected fans to run." : "Asking for nothing.",
    action: "",
    readings: [
      ["Fans run above", `${percent(gauge.rule.high)} trace gas`],
      ["Fans rest below", percent(gauge.rule.low)],
      ["Oxygen", percent(r.oxygen)],
      ["Trace gas", percent(r.trace)],
      ["Pressure", String(r.pressure)],
      ["Temperature", `${r.temperature} °C`],
      [
        "Oxygen lately",
        gauge.history
          .slice(-6)
          .map((v) => percent(v))
          .join(" ") || "no samples yet",
      ],
    ],
  });
}

/** A pipe or wire between two things: its route and whatever stops it. */
function lineBetween(
  state: StationState,
  medium: "signal" | "fresh" | "drain",
  nodes: ReturnType<typeof powerNodes>,
  from: string,
  to: string,
): { trace: Trace | null; reason: string } {
  const noun = { signal: "command wire", fresh: "fresh water pipe", drain: "drain pipe" }[medium];
  const conductors = conductorsOf(state, medium);
  const path = route(conductors, nodes, from, to);
  const first = firstBreak(conductors, nodes, from, to);
  if (!first) return { trace: path ? { segments: path, faulty: null } : null, reason: "" };
  if (first.kind === "gap") {
    return { trace: null, reason: `No ${noun} reaches it: nothing is laid at column ${first.x}.` };
  }
  const segment = state.segments.find((s) => s.id === first.id)!;
  return {
    trace: { segments: path ?? [], faulty: first.id },
    reason:
      segment.state === "closed"
        ? `A cutoff is shut on the ${noun}.`
        : `The ${noun} is ${medium === "signal" ? "cut" : "broken"} at column ${segment.x}.`,
  };
}

function freshRoute(state: StationState, basin: Tank): { trace: Trace | null; reason: string } {
  const tanks = devicesOf(state, "tank");
  const cask = tanks.find((t) => t.role === "source");
  if (!cask) return { trace: null, reason: "There is no cask to feed it." };
  return lineBetween(state, "fresh", tanks.map(nodeOf), cask.id, basin.id);
}

function inspectGrate(state: StationState, grate: Device): Inspection {
  const outfall = state.devices.find((d) => d.kind === "outfall");
  const line = outfall
    ? lineBetween(state, "drain", [grate, outfall].map(nodeOf), grate.id, outfall.id)
    : { trace: null, reason: "There is nowhere for it to drain to." };
  const blocked = line.reason !== "";
  return report({
    title: DEVICE_TITLES.grate,
    status: blocked ? "Blocked" : "Draining",
    tone: blocked ? "warn" : "good",
    reason: line.reason || "Floor water leaves overboard through the drain.",
    action: blocked ? "Open or mend the drain line." : "",
    trace: line.trace,
  });
}

function inspectTank(state: StationState, tank: Tank): Inspection {
  const source = tank.role === "source";
  const line = source ? null : freshRoute(state, tank);
  const dry = !source && tank.amount === 0;
  const stopped = Boolean(line?.reason);
  return report({
    title: deviceName(tank),
    status: source ? (tank.amount > 0 ? "Holding" : "Dry") : dry ? "Dry" : "Filled",
    tone: tank.amount === 0 || stopped ? "warn" : "good",
    reason: source
      ? "Feeds the fresh water line. Rain refills it at dawn."
      : (line?.reason ?? "") || "Fed by the fresh line; used water runs to the drain.",
    action: stopped ? "Mend or open the line." : dry ? "Check the cask and its line." : "",
    readings: [["Water", `${tank.amount} of ${tank.capacity}`]],
    trace: line?.trace ?? null,
  });
}

function inspectLamp(state: StationState, lamp: Lamp): Inspection {
  const supply = supplyOf(state, lamp.id);
  const base = { title: DEVICE_TITLES.lamp, trace: supply.trace };
  if (lamp.powered) return report({ ...base, status: "Lit", reason: "Drawing a little power." });
  if (!lamp.wanted) {
    return report({ ...base, status: "Dark", reason: "The switch is off." });
  }
  if (!supply.connected) {
    return report({
      ...base,
      status: "Dark",
      tone: "bad",
      reason: supply.reason,
      action: supply.action,
    });
  }
  return report({
    ...base,
    status: "Dark",
    tone: "warn",
    reason: "No stored power.",
    action: "Crank the pedal dynamo.",
  });
}

/** The powered benches draw only while worked, and say when the supply is too small for them. */
function inspectBench(state: StationState, d: Bench): Inspection {
  const supply = supplyOf(state, d.id);
  const title = DEVICE_TITLES[d.kind];
  const trace = supply.trace;
  if (!supply.connected) {
    const { reason, action } = supply;
    return report({ title, status: "No power", tone: "warn", reason, action, trace });
  }
  const demand = perMinute(DEMAND[d.kind]);
  const offered = supplyFor(state, d.id);
  if (!d.powered && offered < demand) {
    return report({
      title,
      status: "Short of supply",
      tone: "warn",
      reason: `It draws ${demand} units a minute; what is joined to it gives ${Math.floor(offered)}.`,
      action: "Add a storage bank, or hang the tide wheel at the landing.",
      trace,
    });
  }
  const craft = d.kind === "kiln" || d.kind === "precision";
  const working = craft && state.crafting[d.kind as "kiln" | "precision"] !== null;
  const use = {
    kiln: "only while someone works a job at it",
    precision: "only while someone works a job at it",
    range: "only while someone cooks",
    aerator: "ten minutes in every two hours while there is stock",
    radio: "only while the radio is being worked",
  }[d.kind];
  return report({
    title,
    status: d.powered ? "Working" : working ? "Waiting for you" : "Ready",
    reason: `Draws ${demand} units a minute, ${use}.`,
    trace,
  });
}

export function inspect(state: StationState, target: string): Inspection | null {
  if (target.startsWith("segment:")) {
    const segment = state.segments.find((s) => `segment:${s.id}` === target);
    return segment ? inspectSegment(segment) : null;
  }
  const d = state.devices.find((device) => device.id === target);
  if (!d) return null;
  if (d.kind === "fan") return inspectFan(state, d);
  if (d.kind === "bank") return inspectBank(state, d);
  if (d.kind === "gauge") return inspectGauge(d);
  if (d.kind === "tank") return inspectTank(state, d);
  if (d.kind === "lamp") return inspectLamp(state, d);
  if (d.kind === "grate") return inspectGrate(state, d);
  if (d.kind === "tide") {
    return report({
      title: DEVICE_TITLES.tide,
      status: d.turning ? "Turning" : "Slack water",
      tone: "good",
      reason: d.turning
        ? "Sixteen units a minute while the tide runs."
        : "The tide is slack. It turns again within ninety minutes.",
    });
  }
  if (
    d.kind === "kiln" ||
    d.kind === "precision" ||
    d.kind === "range" ||
    d.kind === "aerator" ||
    d.kind === "radio"
  ) {
    return inspectBench(state, d);
  }
  if (d.kind === "dynamo") {
    return report({
      title: DEVICE_TITLES.dynamo,
      status: d.pedalled || d.assisted ? "Cranking" : "Idle",
      reason: "Five units a minute while someone works it.",
      action: d.pedalled
        ? "Walk away to stop."
        : d.assisted
          ? "Someone else has it."
          : "Use it to crank.",
    });
  }
  return report({ title: DEVICE_TITLES[d.kind], status: "In place" });
}

export interface Alert {
  id: string;
  tone: "warn" | "bad";
  text: string;
}

const mixOf = (state: StationState, room: number) => {
  const total = state.air.total(room) || 1;
  const share = (species: number) => (state.air.gas[room * SPECIES + species]! * 1000) / total;
  return {
    oxygen: share(GAS.oxygen),
    trace: share(GAS.methane) + share(GAS.sulfide),
  };
};

/** The air where someone is standing, or null outdoors. */
export function roomReadout(state: StationState, x: number, feet: number) {
  const room = roomAt(Math.floor(x), Math.floor(feet - 1));
  if (room < 0) return null;
  const { oxygen, trace } = mixOf(state, room);
  return {
    name: ROOMS[room]!.name,
    oxygen: Math.round(oxygen),
    trace: Math.round(trace),
    poor: oxygen < 190 || trace > 10,
  };
}

export function alerts(state: StationState): Alert[] {
  const list: Alert[] = [];
  ROOMS.forEach((room, i) => {
    const { oxygen, trace } = mixOf(state, i);
    if (oxygen >= 190 && trace <= 10) return;
    const bad = oxygen < 160 || trace > 40;
    const fans = devicesOf(state, "fan").filter((f) => roomAt(f.x, f.y) === i);
    const hint =
      fans.length === 0
        ? "Open a way to fresher air."
        : fans.some((f) => f.powered)
          ? "The fan is working on it."
          : "Check the room fan.";
    list.push({
      id: `air.${room.id}`,
      tone: bad ? "bad" : "warn",
      text: `${room.name}: ${bad ? "bad" : "stale"} air. ${hint}`,
    });
  });
  const banks = devicesOf(state, "bank");
  if (banks.length && banks.every((b) => b.charge < BANK_CAPACITY / 10)) {
    list.push({ id: "power.low", tone: "warn", text: "Storage nearly empty. Crank the dynamo." });
  }
  ROOMS.forEach((room) => {
    let flooded = 0;
    for (let y = room.y0; y <= room.y1; y += 1) {
      for (let x = room.x0; x <= room.x1; x += 1) flooded += state.water[y * DECK.width + x]!;
    }
    if (flooded > 400) {
      const drained = state.devices.some(
        (d) => d.kind === "grate" && roomAt(d.x, d.y) === roomIndex(room.id),
      );
      list.push({
        id: `water.${room.id}`,
        tone: "warn",
        text: `Water is pooling in ${room.name === "Aft bay" ? "the aft bay" : room.name}. ${drained ? "Check the drain." : "Bail it out."}`,
      });
    }
  });
  return list;
}
