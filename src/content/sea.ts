/**
 * The water under the rig: rock, the ten fields and what grows in them. Depth is in cells below the
 * waterline. Names of fields, finds and fish follow the field sheets; the rest is original.
 */
import type { ItemId } from "./items";

export const SEA_HALF_WIDTH = 48;
export const SEA_DEPTH = 660;
export const CHUNK = 32;

/** 0 is water; every other value is a solid. */
export const Rock = {
  water: 0,
  sand: 1,
  silt: 2,
  chalk: 3,
  oxide: 4,
  clay: 5,
  ice: 6,
  basalt: 7,
  glass: 8,
  root: 9,
  brass: 10,
  black: 11,
  bedrock: 12,
  timber: 13,
  masonry: 14,
} as const;

export interface RockSpec {
  name: string;
  /** Pick tier needed, or "drill" for dark seams and iron; bedrock never breaks. */
  needs: 1 | 2 | 3 | "drill" | "never";
  /** Work units to break at tier one. */
  hardness: number;
  colour: number;
}

export const ROCKS: readonly RockSpec[] = [
  { name: "water", needs: "never", hardness: 0, colour: 0 },
  { name: "Sand", needs: 1, hardness: 90, colour: 0xc9ad7a },
  { name: "Silt", needs: 1, hardness: 60, colour: 0x8c8a6e },
  { name: "Chalk", needs: 1, hardness: 150, colour: 0xd8d2bd },
  { name: "Iron seam", needs: "drill", hardness: 240, colour: 0x9a4c36 },
  { name: "Clay", needs: 2, hardness: 210, colour: 0x86705c },
  { name: "Ice", needs: 1, hardness: 150, colour: 0xa9d6e6 },
  { name: "Basalt", needs: "drill", hardness: 300, colour: 0x3b3b45 },
  { name: "Old glass", needs: 2, hardness: 200, colour: 0x4f8a74 },
  { name: "Root", needs: 1, hardness: 80, colour: 0x5d4630 },
  { name: "Brass plate", needs: 3, hardness: 260, colour: 0xa9853c },
  { name: "Black rock", needs: "drill", hardness: 340, colour: 0x20222c },
  { name: "Bedrock", needs: "never", hardness: 0, colour: 0x1a222c },
  { name: "Timber", needs: 1, hardness: 120, colour: 0x7a5536 },
  { name: "Masonry", needs: 3, hardness: 300, colour: 0x6f7a86 },
];

export type Challenge =
  "drift" | "kelp" | "silt" | "barrier" | "cold" | "pulse" | "mirror" | "root" | "lift" | "dark";

export interface RegionSpec {
  id: string;
  name: string;
  /** Pressure band a suit must be rated for. */
  band: 1 | 2 | 3;
  from: number;
  to: number;
  rock: number;
  seam: number;
  /** Share of the field that is solid before lanes are cut. */
  density: number;
  challenge: Challenge;
  water: number;
  landmark: string;
  /** What a diver is told at the gate once the field is known. */
  hazard: string;
}

const region = (
  id: string,
  name: string,
  band: 1 | 2 | 3,
  from: number,
  to: number,
  rock: number,
  seam: number,
  density: number,
  challenge: Challenge,
  water: number,
  landmark: string,
  hazard: string,
): RegionSpec => ({
  id,
  name,
  band,
  from,
  to,
  rock,
  seam,
  density,
  challenge,
  water,
  landmark,
  hazard,
});

export const REGIONS: readonly RegionSpec[] = [
  region(
    "B01",
    "The Apron",
    1,
    0,
    40,
    Rock.sand,
    Rock.silt,
    0.34,
    "drift",
    0x2f6f73,
    "The tipped time office",
    "A gentle drift under the legs carries loose things back up.",
  ),
  region(
    "B02",
    "Bell Kelp",
    1,
    41,
    90,
    Rock.clay,
    Rock.silt,
    0.36,
    "kelp",
    0x6a6a2e,
    "The hanging nursery",
    "Kelp snags cargo. Pale roots mark the lane that never does.",
  ),
  region(
    "B03",
    "Rust Steps",
    1,
    91,
    140,
    Rock.chalk,
    Rock.oxide,
    0.4,
    "silt",
    0x5a4636,
    "The apprentice test wall",
    "Startled grazers raise silt. Wait on a ledge and it settles.",
  ),
  region(
    "B04",
    "The Sorting House",
    2,
    141,
    200,
    Rock.masonry,
    Rock.clay,
    0.42,
    "barrier",
    0x22405e,
    "The dead letter desk",
    "A shutter needs its circuit; a narrow way runs above it.",
  ),
  region(
    "B05",
    "Blue Attic",
    2,
    201,
    255,
    Rock.ice,
    Rock.chalk,
    0.4,
    "cold",
    0x35587a,
    "The old bathhouse",
    "Cold builds in open water. Round grilles are warm.",
  ),
  region(
    "B06",
    "The Kiln Yards",
    2,
    256,
    320,
    Rock.basalt,
    Rock.clay,
    0.4,
    "pulse",
    0x3a2a30,
    "The wall of spoiled tiles",
    "Vents pulse on a count. Stone islands shield you.",
  ),
  region(
    "B07",
    "Glass Arcade",
    2,
    321,
    385,
    Rock.glass,
    Rock.chalk,
    0.38,
    "mirror",
    0x1f4a48,
    "The flooded cheap seats",
    "Reflections look like lanes. Real ways have bolts.",
  ),
  region(
    "B08",
    "Orchard Under Glass",
    3,
    386,
    460,
    Rock.root,
    Rock.clay,
    0.42,
    "root",
    0x274430,
    "The children's orchard map",
    "Root screens can be cut, or walked round by the trellis.",
  ),
  region(
    "B09",
    "Counterweight City",
    3,
    461,
    550,
    Rock.brass,
    Rock.masonry,
    0.42,
    "lift",
    0x3a3424,
    "The payroll scales",
    "Lift weights travel their shafts. Cross when they rest.",
  ),
  region(
    "B10",
    "The Unlit Exchange",
    3,
    551,
    SEA_DEPTH,
    Rock.black,
    Rock.basalt,
    0.4,
    "dark",
    0x0b1020,
    "The lit apartment window",
    "Markers go quiet on the short way. Keep the thread.",
  ),
];

/** Six finds to a field, in order: I001 to I060. */
export const lootOf = (region: number): ItemId[] =>
  Array.from({ length: 6 }, (_, i) => `I${String(region * 6 + i + 1).padStart(3, "0")}` as ItemId);

/** Four fish to a field, I295 upward. */
export const fishOf = (region: number): ItemId[] =>
  Array.from({ length: 4 }, (_, i): ItemId => `I${295 + region * 4 + i}`);

/** Four archive traces to a field, I485 upward. */
export const tracesOf = (region: number): ItemId[] =>
  Array.from({ length: 4 }, (_, i): ItemId => `I${485 + region * 4 + i}`);

export function regionIndexAt(depth: number): number {
  const i = REGIONS.findIndex((r) => depth <= r.to);
  return i < 0 ? REGIONS.length - 1 : i;
}

/** Deepest row each pressure band may work at. */
export const BAND_DEPTH: Readonly<Record<1 | 2 | 3, number>> = { 1: 150, 2: 395, 3: SEA_DEPTH };
