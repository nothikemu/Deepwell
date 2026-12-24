/**
 * Where trouble can start and how hard it hits: hull seams, things that burn, places to shelter,
 * storms, wear and the rival crew. Cells use the deck's coordinates.
 */
import type { Spot } from "./residents";

export interface Seam {
  id: string;
  /** The air cell just inside the wall where water comes in. */
  x: number;
  y: number;
  name: string;
}

export const SEAMS: readonly Seam[] = [
  { id: "seam.works", x: 22, y: 29, name: "the Works port wall" },
  { id: "seam.aft", x: 73, y: 29, name: "the aft wall" },
  { id: "seam.hab", x: 18, y: 22, name: "the Habitation port wall" },
];

/** Water marks a breach lets in each environment step, until the room holds this much. */
export const BREACH_RATE = 10;
export const FLOOD_CEILING = 14_000;
/** Water in a machine's lowest row that stops it, and how dry it must get to start again. */
export const SWAMPED = 150;
export const DRIED = 60;

export interface FuelSpot {
  id: string;
  x: number;
  y: number;
  name: string;
}

export const FUEL: readonly FuelSpot[] = [
  { id: "bunk.port", x: 21, y: 22, name: "the port bunks" },
  { id: "desk", x: 30, y: 22, name: "the chart desk" },
  { id: "hooks", x: 38, y: 22, name: "the coat hooks" },
  { id: "bunk.mid", x: 50, y: 22, name: "the middle bunks" },
  { id: "pantry", x: 64, y: 22, name: "the pantry shelves" },
  { id: "bunk.end", x: 75, y: 22, name: "the end bunks" },
  { id: "bench", x: 45, y: 29, name: "the workbench" },
  { id: "locker", x: 51, y: 29, name: "the Works lockers" },
  { id: "crates.aft", x: 66, y: 29, name: "the aft crates" },
  { id: "sacks.aft", x: 70, y: 29, name: "the aft sacking" },
];

export const FIRE = {
  /** Environment steps a fire can feed before it burns out. */
  fuel: 450,
  /** Oxygen marks turned to smoke each step. */
  oxygenUse: 12,
  /** Per mille of oxygen below which it dies. */
  smother: 130,
  heat: 400,
  spreadEvery: 60,
  spreadChance: 0.35,
  max: 3,
  /** Steps after which nearby cables give way. */
  scorch: 30,
} as const;

/** Cables a power surge can part, all reachable from a floor. */
export const SURGE_POINTS: readonly (readonly [number, number])[] = [
  [30, 27],
  [36, 27],
  [47, 19],
  [52, 19],
];

export interface Refuge {
  id: string;
  spot: Spot;
  name: string;
  indoors: boolean;
}

export const REFUGES: readonly Refuge[] = [
  { id: "mess", spot: { column: 56, floorRow: 23 }, name: "the mess table", indoors: true },
  { id: "bench", spot: { column: 41, floorRow: 30 }, name: "the Works bench", indoors: true },
  { id: "deck", spot: { column: 32, floorRow: 16 }, name: "the weather deck", indoors: false },
];

/** Wear runs from new to stopped; a machine under `worn` gives less and asks for service. */
export const CONDITION = { full: 100_000, worn: 30_000, cloth: 60_000 } as const;
/** What a service takes, best first. */
export const SERVICE_PARTS = ["I113", "I063"] as const;
/** What closes a breach, best first. */
export const PATCH_PARTS = ["I446", "I445"] as const;

/** Rock broken before a pick or drill gives out. The loan pick never does. */
export const TOOL_LIFE = 160;

export const STORM = {
  /** Minutes of warning before it arrives. */
  warning: 90,
  /** Minutes in before something gives. */
  strike: 30,
  minutes: 180,
} as const;

export const RIVAL = {
  crew: "the Tern",
  /** Fields they work, by region number. */
  regions: [1, 2],
  gift: "I445",
} as const;

/** Harbor, Watch and Blackwater. Stories, crafting and discoveries are the same in all three. */
export const ASSIST = {
  harbor: { breach: 6, storm: 0.25, rescueMinutes: 60, keepHaul: true, bite: 0.5 },
  watch: { breach: BREACH_RATE, storm: 0.4, rescueMinutes: 60, keepHaul: false, bite: 1 },
  blackwater: { breach: 14, storm: 0.55, rescueMinutes: 120, keepHaul: false, bite: 1.25 },
} as const;

export type Assist = keyof typeof ASSIST;
export const ASSIST_NAMES: Record<Assist, string> = {
  harbor: "Harbor",
  watch: "Watch",
  blackwater: "Blackwater",
};
