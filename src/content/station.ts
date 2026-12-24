/**
 * The starting station for Milestone 2: three rooms, their openings, machines, pipes and wires, a
 * finite bootstrap grant of spares and the strainer salvage. Cells use the deck's coordinates.
 */
import type { FixtureSpec } from "./deck";
import type { ItemId } from "./items";
import type { Medium, Shape } from "./utilities";

export type RoomId = "habitation" | "works" | "aft";

export interface RoomSpec {
  id: RoomId;
  name: string;
  /** Inclusive air cells. */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** The floor you stand on inside it. */
  floorRow: number;
  /** Starting air per cell: oxygen, carrier, methane, sulfide, vapour. */
  air: readonly [number, number, number, number, number];
}

const FRESH = [220, 780, 0, 0, 0] as const;

export const ROOMS: readonly RoomSpec[] = [
  {
    id: "habitation",
    name: "Habitation",
    x0: 18,
    x1: 77,
    y0: 17,
    y1: 22,
    floorRow: 23,
    air: FRESH,
  },
  { id: "works", name: "Works", x0: 22, x1: 56, y0: 24, y1: 29, floorRow: 30, air: FRESH },
  {
    id: "aft",
    name: "Aft bay",
    x0: 57,
    x1: 73,
    y0: 24,
    y1: 29,
    floorRow: 30,
    // Shut for a season: thin on oxygen, with a little bilge gas.
    air: [150, 780, 20, 10, 40],
  },
];

/** A bulkhead door between two rooms. It opens as you walk up and seals behind you. */
export interface DoorSpec {
  id: string;
  /** The door stands on the boundary at the left edge of this column. */
  column: number;
  floorRow: number;
  rooms: readonly [RoomId, RoomId];
}

export const DOORS: readonly DoorSpec[] = [
  { id: "door.aft", column: 57, floorRow: 30, rooms: ["works", "aft"] },
];

export interface SegmentSpec {
  medium: Medium;
  shape: Shape;
  rotation: number;
  x: number;
  y: number;
  broken?: boolean;
  leaking?: boolean;
}

const part = (
  medium: Medium,
  shape: Shape,
  rotation: number,
  x: number,
  y: number,
): SegmentSpec => ({ medium, shape, rotation, x, y });
const across = (medium: Medium, from: number, to: number, y: number): SegmentSpec[] =>
  Array.from({ length: to - from + 1 }, (_, i) => part(medium, "run", 0, from + i, y));
const down = (medium: Medium, x: number, from: number, to: number): SegmentSpec[] =>
  Array.from({ length: to - from + 1 }, (_, i) => part(medium, "run", 1, x, from + i));
const at = (list: SegmentSpec[], x: number, extra: Partial<SegmentSpec>): SegmentSpec[] =>
  list.map((s) => (s.x === x ? { ...s, ...extra } : s));

/** Rotations turn clockwise from a run (W E), elbow (N E) or junction (W N E). */
export const SEGMENTS: readonly SegmentSpec[] = [
  // Power: bank and dynamo along the Works wall, through the bulkhead to the aft fan.
  part("bus", "elbow", 1, 25, 27),
  ...across("bus", 26, 27, 27),
  part("bus", "junction", 2, 28, 27),
  ...across("bus", 29, 42, 27),
  part("bus", "junction", 0, 43, 27),
  // The training fault: one broken length just short of the bulkhead.
  ...at(across("bus", 44, 58, 27), 55, { broken: true }),
  ...across("bus", 59, 60, 27),
  part("bus", "cutoff", 0, 61, 27),
  ...across("bus", 62, 67, 27),
  part("bus", "junction", 2, 68, 27),
  part("bus", "run", 0, 69, 27),
  part("bus", "junction", 0, 70, 27),
  part("bus", "run", 0, 71, 27),
  part("bus", "elbow", 2, 72, 27),
  // Up through the habitation floor to the wall lamp, with a tap for the precision table.
  part("bus", "junction", 1, 43, 19),
  part("bus", "run", 1, 43, 20),
  ...across("bus", 44, 65, 19),
  part("bus", "elbow", 2, 66, 19),
  part("bus", "run", 1, 66, 20),
  part("bus", "junction", 3, 43, 21),
  ...down("bus", 43, 22, 26),
  part("bus", "elbow", 1, 43, 18),
  ...across("bus", 37, 42, 21),

  // Aft of the fan: up to the weather deck kiln, and down to the tide wheel mount.
  ...down("bus", 70, 17, 26),
  part("bus", "elbow", 1, 70, 16),
  ...across("bus", 71, 72, 16),
  part("bus", "elbow", 3, 73, 16),
  ...down("bus", 68, 28, 34),
  part("bus", "elbow", 0, 68, 35),
  ...across("bus", 69, 81, 35),

  // Command wire: the aft gauge tells the fan when to run.
  ...across("signal", 64, 71, 26),
  part("signal", "elbow", 2, 72, 26),
  ...down("signal", 72, 27, 27),

  // Fresh water: the Works cask feeds a basin in the aft bay, past a weeping pinhole.
  ...at(across("fresh", 55, 63, 29), 60, { leaking: true }),

  // Used water: the floor grate and the basin drain overboard through the aft wall.
  part("drain", "elbow", 0, 61, 30),
  ...across("drain", 62, 63, 30),
  part("drain", "junction", 0, 64, 30),
  ...across("drain", 65, 69, 30),
  part("drain", "cutoff", 0, 70, 30),
  ...across("drain", 71, 73, 30),
];

export type DeviceSpec =
  | { kind: "bank"; id: string; x: number; y: number; charge: number }
  | { kind: "dynamo"; id: string; x: number; y: number }
  | { kind: "fan"; id: string; x: number; y: number; direction: "west" | "east" }
  | { kind: "lamp"; id: string; x: number; y: number }
  | { kind: "gauge"; id: string; x: number; y: number }
  | {
      kind: "tank";
      id: string;
      x: number;
      y: number;
      w: number;
      h: number;
      capacity: number;
      amount: number;
      role: "source" | "sink";
    }
  | { kind: "kiln"; id: string; x: number; y: number }
  | { kind: "precision"; id: string; x: number; y: number }
  | { kind: "tide"; id: string; x: number; y: number }
  | { kind: "range"; id: string; x: number; y: number }
  | { kind: "aerator"; id: string; x: number; y: number }
  | { kind: "radio"; id: string; x: number; y: number }
  | { kind: "grate"; id: string; x: number; y: number }
  | { kind: "outfall"; id: string; x: number; y: number }
  | { kind: "vent"; id: string; x: number; y: number };

/** Charge is in power units: the bank holds 600 and starts four fifths full. */
export const DEVICES: readonly DeviceSpec[] = [
  { kind: "bank", id: "bank.works", x: 24, y: 28, charge: 480 },
  { kind: "dynamo", id: "dynamo.works", x: 28, y: 28 },
  { kind: "lamp", id: "lamp.habitation", x: 44, y: 18 },
  {
    kind: "tank",
    id: "cask.works",
    x: 53,
    y: 27,
    w: 2,
    h: 3,
    capacity: 4000,
    amount: 3000,
    role: "source",
  },
  { kind: "grate", id: "grate.aft", x: 61, y: 29 },
  { kind: "gauge", id: "gauge.aft", x: 63, y: 26 },
  {
    kind: "tank",
    id: "basin.aft",
    x: 64,
    y: 28,
    w: 2,
    h: 2,
    capacity: 200,
    amount: 40,
    role: "sink",
  },
  { kind: "fan", id: "fan.aft", x: 72, y: 28, direction: "west" },
  { kind: "vent", id: "vent.aft", x: 58, y: 29 },
  // The public kiln and precision table the refined stock needs.
  { kind: "kiln", id: "kiln.deck", x: 72, y: 13 },
  { kind: "precision", id: "precision.hab", x: 34, y: 21 },
  // The galley, the radio and the brood tank.
  { kind: "range", id: "range.hab", x: 65, y: 21 },
  { kind: "radio", id: "radio.hab", x: 41, y: 21 },
  { kind: "aerator", id: "tank.works", x: 32, y: 27 },
  { kind: "outfall", id: "outfall.aft", x: 74, y: 30 },
];

/** The only spot a tide wheel can hang. */
export const TIDE_MOUNT = { x: 82, y: 33 };

/** A fan can only draw outside air where the outer wall has a duct behind it. */
export const DUCTS: readonly { x: number; y: number }[] = [
  { x: 74, y: 28 },
  { x: 74, y: 29 },
];

/** Things on a floor you can walk up to, beyond the Milestone 1 fixtures. */
export const STATION_FIXTURES: readonly FixtureSpec[] = [
  { id: "press.works", kind: "press", column: 34, floorRow: 30 },
  { id: "bench.works", kind: "bench", column: 45, floorRow: 30 },
  { id: "chest.spares", kind: "chest", column: 48, floorRow: 30, container: "spares" },
  { id: "door.aft", kind: "door", column: 57, floorRow: 30 },
  { id: "lever.vent", kind: "lever", column: 59, floorRow: 30, device: "vent.aft" },
  { id: "strainer.landing", kind: "chest", column: 77, floorRow: 36, container: "strainer" },
  { id: "kiln.works", kind: "kiln", column: 73, floorRow: 16 },
  // The galley, the grow beds, the brood tank and the radio.
  { id: "pantry.galley", kind: "chest", column: 64, floorRow: 23, container: "pantry" },
  { id: "counter.mess", kind: "counter", column: 61, floorRow: 23 },
  { id: "range.galley", kind: "range", column: 67, floorRow: 23 },
  { id: "bed.a", kind: "bed", column: 20.5, floorRow: 16 },
  { id: "bed.b", kind: "bed", column: 25.5, floorRow: 16 },
  { id: "tank.brood", kind: "brood", column: 31.5, floorRow: 30 },
  { id: "radio.shelf", kind: "radio", column: 41, floorRow: 23 },
  { id: "precision.works", kind: "precision", column: 35, floorRow: 23 },
  { id: "mount.tide", kind: "mount", column: 81, floorRow: 36 },
];

/** The Works spares chest: mid depth parts and a few ready kits. Finite. */
export const SPARES: readonly { item: ItemId; count: number }[] = [
  { item: "I004", count: 6 },
  { item: "I005", count: 6 },
  { item: "I006", count: 4 },
  { item: "I007", count: 8 },
  { item: "I011", count: 4 },
  { item: "I017", count: 4 },
  { item: "I018", count: 4 },
  { item: "I019", count: 4 },
  { item: "I020", count: 3 },
  { item: "I022", count: 4 },
  { item: "I023", count: 3 },
  { item: "I405", count: 6 },
  { item: "I406", count: 2 },
  { item: "I420", count: 4 },
  { item: "I425", count: 4 },
  { item: "I440", count: 8 },
  { item: "I175", count: 1 },
  { item: "I080", count: 1 },
  { item: "I445", count: 1 },
];

/** The landing strainer catches one of these each dawn, in turn. */
export const STRAINER_CYCLE: readonly ItemId[] = ["I001", "I002", "I003", "I004", "I005", "I006"];
export const STRAINER_BUNDLE = 2;

/** Everything reachable without diving: crate, spares and strainer salvage. */
/** The galley pantry on the first morning: a few days of food and seed to keep growing it. */
export const PANTRY_STOCK: readonly { item: ItemId; count: number }[] = [
  { item: "I265", count: 8 },
  { item: "I266", count: 6 },
  { item: "I267", count: 5 },
  { item: "I268", count: 4 },
  { item: "I269", count: 8 },
  { item: "I270", count: 4 },
  { item: "I271", count: 4 },
  { item: "I272", count: 3 },
  { item: "I280", count: 6 },
  { item: "I235", count: 4 },
  { item: "I236", count: 3 },
  { item: "I237", count: 2 },
  { item: "I239", count: 3 },
  { item: "I241", count: 3 },
  { item: "I250", count: 2 },
];

export const BOOTSTRAP_STOCK: readonly ItemId[] = [
  ...PANTRY_STOCK.map((s) => s.item),
  "I001",
  "I002",
  "I003",
  ...SPARES.map((s) => s.item),
  ...STRAINER_CYCLE,
];
