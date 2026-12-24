/**
 * Everyone aboard, what they are doing and holding, and the food chain they keep going. Plain data,
 * so it replays and, later, saves.
 */
import type { ItemId } from "../../content/items";
import {
  BEDS,
  JOBS,
  residentSpec,
  RESIDENTS,
  type JobKind,
  type ResidentId,
  type Spot,
} from "../../content/residents";
import { TILE_SUB } from "../../core/units";
import type { Leg } from "./nav";

export type Pose = "walk" | "climb" | "idle" | "work" | "eat" | "sleep" | "sit" | "talk";

export type TaskKind =
  | "sleep"
  | "eat"
  | "cook"
  | "fill"
  | "water"
  | "harvest"
  | "plant"
  | "sort"
  | "feed"
  | "order"
  | "pedal"
  | "anchor"
  | "habit"
  | "chat"
  | "rest"
  | "flee"
  | "muster"
  | "rescue";

export interface Task {
  kind: TaskKind;
  job: JobKind | null;
  label: string;
  spot: Spot;
  /** Ticks worked once there, and how many finish it; 0 means until told otherwise. */
  progress: number;
  total: number;
  score: number;
  /** Absolute minute an open ended task stops. */
  until: number;
  cell?: number;
  order?: number;
  partner?: ResidentId;
  portion?: ItemId;
  /** Water in the can, in cell marks. */
  carry?: number;
}

/** 0 to 10,000; higher is better. */
export interface Needs {
  satiety: number;
  energy: number;
  social: number;
  comfort: number;
}

export type MemorySource =
  | "shared_meal"
  | "hot_meal"
  | "cold_meal"
  | "missed_meal"
  | "talk"
  | "bad_air"
  | "wet_floor"
  | "slept_well"
  | "slept_badly"
  | "dark";

export interface Memory {
  source: MemorySource;
  value: number;
  until: number;
  count: number;
}

export interface Trace {
  chosen: string;
  why: string;
  passed: { label: string; why: string }[];
  minute: number;
}

export interface Resident {
  id: ResidentId;
  x: number;
  y: number;
  facing: 1 | -1;
  walked: number;
  pose: Pose;
  route: Leg[];
  task: Task | null;
  needs: Needs;
  memories: Memory[];
  trust: number;
  talkedDay: number;
  trace: Trace;
  /** Why they cannot get where they want. */
  stuck: string | null;
  /** Tick they started waiting for a ladder, so turns stay fair. */
  queued: number | null;
  /** Absolute minute they last hailed you. */
  greeted: number;
  /** What about the room is bothering them. */
  discomfort: "air" | "wet" | "dark" | null;
  /** Why the last direct order couldn't be followed. */
  refused: string | null;
  /** Minute they went down, until someone gets to them. */
  hurt: number | null;
  /** Minutes spent somewhere dangerous; too many and they go down. */
  exposure: number;
  /** Resting up after a rescue until this minute. */
  mendingUntil: number;
  /** The meal windows already eaten, as day times four plus window. */
  ate: number[];
  saidTick: number;
  /** Line keys and the minute each was last used. */
  said: Record<string, number>;
  speech: { text: string; until: number } | null;
}

export interface Lease {
  resource: string;
  owner: ResidentId;
  until: number;
}

export interface Portion {
  item: ItemId;
  cooked: number;
}

export interface CookJob {
  dish: ItemId;
  inputs: ItemId[];
  progress: number;
  total: number;
}

export interface BedCell {
  seed: ItemId | null;
  /** Thousandths of a growth day. */
  growth: number;
  /** Stored water in cell marks; one ledger unit is 50. */
  water: number;
  /** Environment steps of light today. */
  lit: number;
  ripe: number;
  picked: number;
  /** Dawns in a row with no water at all. */
  dry: number;
}

export interface Tank {
  fish: { item: ItemId; count: number; progress: number }[];
  feed: number;
  hungry: number;
  /** Whether the aerator ran today. */
  aired: boolean;
}

export interface Cat {
  x: number;
  y: number;
  facing: 1 | -1;
  walked: number;
  route: Leg[];
  pose: "walk" | "climb" | "nap" | "sit";
  place: string;
  until: number;
  affinity: number;
  petDay: number;
}

export interface Note {
  minute: number;
  key: string;
  text: string;
}

export interface CrewState {
  residents: Resident[];
  leases: Lease[];
  /** 0 off, 1 low, 2 normal, 3 high. */
  priorities: Record<JobKind, number>;
  assigned: Partial<Record<ResidentId, JobKind>>;
  /** Absolute minute until which a break may not be interrupted. */
  protected: Partial<Record<ResidentId, number>>;
  blockedLadders: string[];
  /** Everyone to shelter until the all clear. */
  muster: boolean;
  /** Who keeps the standby watch while you're away. */
  watch: ResidentId | null;
  counter: Portion[];
  cooking: CookJob | null;
  lastDish: ItemId | null;
  beds: BedCell[];
  /** Water in the rain barrel, in cell marks. */
  barrel: number;
  tank: Tank;
  cat: Cat;
  notes: Note[];
  /** Day each kind of note was last raised. */
  noted: Record<string, number>;
  /** Tick anyone last spoke. */
  spokeTick: number;
  /** You were below on the last minute, so a return can be noticed. */
  away: boolean;
}

export const COUNTER_SIZE = 12;
/** Two planters of four cells each. */
export const BED_CELLS = 8;
export const TANK_SPACES = 12;
export const WATER_UNIT = 50;
/** The rain barrel on the weather deck waters the beds; it is not the drinking cask. */
export const BARREL = { capacity: 3000, rain: 900, start: 1500 };

export const cellSub = (column: number) => Math.round((column + 0.5) * TILE_SUB);
export const rowSub = (row: number) => row * TILE_SUB;

const cell = (seed: ItemId | null, growth = 0, water = 0): BedCell => ({
  seed,
  growth,
  water,
  lit: 0,
  ripe: 0,
  picked: 0,
  dry: 0,
});

function createResident(id: ResidentId): Resident {
  const spec = residentSpec(id);
  const bed = BEDS.find((b) => b.id === spec.bed)!;
  return {
    id,
    x: cellSub(bed.spot.column),
    y: rowSub(bed.spot.floorRow),
    facing: 1,
    walked: 0,
    pose: "sleep",
    route: [],
    task: null,
    needs: { satiety: 6500, energy: 8000, social: 6000, comfort: 7000 },
    memories: [],
    trust: 0,
    talkedDay: 0,
    trace: { chosen: "Sleeping", why: "Not up yet.", passed: [], minute: 0 },
    stuck: null,
    queued: null,
    greeted: -10_000,
    discomfort: null,
    refused: null,
    hurt: null,
    exposure: 0,
    mendingUntil: 0,
    ate: [],
    saidTick: -100_000,
    said: {},
    speech: null,
  };
}

export function createCrew(): CrewState {
  return {
    residents: RESIDENTS.map((r) => createResident(r.id)),
    leases: [],
    priorities: Object.fromEntries(JOBS.map((j) => [j.id, 2])) as Record<JobKind, number>,
    assigned: {},
    protected: {},
    blockedLadders: [],
    muster: false,
    watch: null,
    counter: [],
    cooking: null,
    lastDish: null,
    // Three cells already growing; five waiting for seed.
    beds: [
      cell("I235", 1200, 100),
      cell("I236", 800, 200),
      cell("I239", 1500, 200),
      cell(null),
      cell(null),
      cell(null),
      cell(null),
      cell(null),
    ],
    barrel: BARREL.start,
    tank: { fish: [{ item: "I295", count: 2, progress: 0 }], feed: 4, hungry: 0, aired: false },
    cat: {
      x: cellSub(44.8),
      y: rowSub(23),
      facing: 1,
      walked: 0,
      route: [],
      pose: "nap",
      place: "under the mess lamp",
      until: 0,
      affinity: 0,
      petDay: 0,
    },
    notes: [],
    noted: {},
    spokeTick: -100_000,
    away: false,
  };
}

/** How someone feels: their needs on average, nudged by what's on their mind. */
export function moodOf(r: Resident): number {
  const { satiety, energy, social, comfort } = r.needs;
  const felt = r.memories.reduce((n, m) => n + m.value, 0);
  return Math.max(
    0,
    Math.min(10_000, Math.round((satiety + energy + social + comfort) / 4) + felt),
  );
}

export const residentOf = (crew: CrewState, id: ResidentId): Resident =>
  crew.residents.find((r) => r.id === id)!;
