import type { ItemId } from "./items";

/**
 * The hand-authored first station. 96 x 48 cells, positive y is down, one cell is 16 px.
 * Spans are inclusive. A floor occupies its own row; you stand on its top edge.
 */
export interface FloorSpan {
  id: "beacon" | "weather" | "habitation" | "works" | "landing" | "roof" | "mezzanine" | "platform";
  name: string;
  row: number;
  from: number;
  to: number;
}

export interface WallColumn {
  column: number;
  fromRow: number;
  toRow: number;
}

export interface LadderSpec {
  id: string;
  column: number;
  /** Floor rows the ladder serves, top to bottom. */
  stations: readonly number[];
}

export type FixtureKind =
  | "crate"
  | "locker"
  | "switch"
  | "gate"
  | "press"
  | "bench"
  | "chest"
  | "door"
  | "lever"
  | "machine"
  | "segment"
  | "kiln"
  | "precision"
  | "mount"
  | "counter"
  | "range"
  | "bed"
  | "brood"
  | "radio"
  | "resident"
  | "cat"
  | "fire"
  | "breach"
  | "bail"
  | "boat"
  | "sign"
  | "shed"
  | "board"
  | "ledger"
  | "festival"
  | "person"
  | "decor"
  | "raft";

export interface FixtureSpec {
  id: string;
  kind: FixtureKind;
  column: number;
  floorRow: number;
  /** Which device a switch or lever controls. */
  device?: string;
  /** The container a chest opens. */
  container?: string;
  /** Extra pull on the interaction focus, in pixels. */
  priority?: number;
  /** Top cell row of something that does not stand on the floor: a machine or a fitting. */
  top?: number;
}

export interface DeckPlan {
  width: number;
  height: number;
  seaLevelRow: number;
  floors: readonly FloorSpan[];
  walls: readonly WallColumn[];
  /** Locked dive gates: solid, visible, opened in a later milestone. */
  gates: readonly WallColumn[];
  ladders: readonly LadderSpec[];
  fixtures: readonly FixtureSpec[];
  spawn: { column: number; floorRow: number };
  crate: readonly { item: ItemId; count: number }[];
}

export const DECK: DeckPlan = {
  width: 96,
  height: 48,
  seaLevelRow: 38,
  floors: [
    { id: "beacon", name: "Beacon walk", row: 9, from: 35, to: 62 },
    { id: "weather", name: "Weather deck", row: 16, from: 12, to: 83 },
    { id: "habitation", name: "Habitation", row: 23, from: 18, to: 77 },
    { id: "works", name: "Works", row: 30, from: 22, to: 73 },
    { id: "landing", name: "Boat landing", row: 36, from: 66, to: 86 },
  ],
  walls: [
    { column: 34, fromRow: 6, toRow: 9 },
    { column: 63, fromRow: 6, toRow: 9 },
    { column: 11, fromRow: 13, toRow: 16 },
    { column: 84, fromRow: 13, toRow: 16 },
    { column: 17, fromRow: 17, toRow: 23 },
    { column: 78, fromRow: 17, toRow: 23 },
    { column: 21, fromRow: 24, toRow: 30 },
    { column: 74, fromRow: 24, toRow: 30 },
  ],
  gates: [
    { column: 65, fromRow: 33, toRow: 36 },
    { column: 87, fromRow: 33, toRow: 36 },
  ],
  ladders: [
    { id: "main", column: 39, stations: [9, 16, 23, 30] },
    { id: "aft", column: 69, stations: [16, 23, 30, 36] },
  ],
  fixtures: [
    { id: "crate.weather", kind: "crate", column: 34, floorRow: 16 },
    { id: "switch.beacon", kind: "switch", column: 48, floorRow: 9, device: "beacon" },
    { id: "switch.habitation", kind: "switch", column: 43, floorRow: 23, device: "lamp" },
    { id: "locker.works", kind: "locker", column: 51, floorRow: 30 },
    { id: "gate.west", kind: "gate", column: 65, floorRow: 36 },
    { id: "gate.east", kind: "gate", column: 87, floorRow: 36 },
  ],
  spawn: { column: 31, floorRow: 16 },
  crate: [
    { item: "I001", count: 6 },
    { item: "I002", count: 3 },
    { item: "I003", count: 2 },
  ],
};

/** The habitation wall lamp hangs one cell right of its switch. */
export const LAMP_COLUMN = 44;
