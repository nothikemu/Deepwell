/**
 * What grows, swims and gets cooked. Ids and numbers follow the production ledger (sections 13.7
 * to 13.10).
 */
import type { ItemId } from "./items";

const id = (n: number): ItemId => `I${n}`;

export interface Crop {
  seed: ItemId;
  produce: ItemId;
  /** Growth days, each needing a full quota of water and light. */
  days: number;
  /** Water units a day per cell. */
  water: number;
  /** Lit hours a day. */
  light: 6 | 8 | 10;
  yields: number;
  /** Days to a further picking, up to twice, or null to replant. */
  again: number | null;
}

/** Days, water, yield and days to repeat for I265 to I294. */
const CROP_ROWS: readonly [number, number, number, number | null][] = [
  [2, 1, 3, 1],
  [2, 2, 2, null],
  [3, 3, 3, null],
  [4, 1, 4, null],
  [3, 2, 2, 1],
  [4, 3, 3, 2],
  [3, 1, 3, 2],
  [5, 2, 3, 1],
  [5, 3, 4, null],
  [2, 1, 2, 1],
  [4, 2, 3, 1],
  [2, 3, 2, 1],
  [2, 1, 3, null],
  [5, 2, 4, 2],
  [6, 3, 3, null],
  [4, 1, 5, null],
  [4, 2, 4, null],
  [3, 3, 3, 1],
  [4, 1, 3, null],
  [6, 2, 3, 3],
  [4, 3, 3, null],
  [3, 1, 3, null],
  [5, 2, 5, null],
  [2, 3, 2, 1],
  [5, 1, 3, 2],
  [3, 2, 3, null],
  [6, 3, 4, null],
  [4, 1, 3, 1],
  [6, 2, 3, 2],
  [7, 3, 4, 3],
];

export const CROPS: readonly Crop[] = CROP_ROWS.map(([days, water, yields, again], i) => ({
  seed: id(235 + i),
  produce: id(265 + i),
  days,
  water,
  // Short, standard and extended light, in turn.
  light: ([6, 8, 10] as const)[i % 3]!,
  yields,
  again,
}));

export const cropOfSeed = (seed: ItemId): Crop | undefined => CROPS.find((c) => c.seed === seed);

export type Temperature = "temperate" | "cool" | "cold" | "warm";
export type Texture = "flaky" | "firm" | "oily" | "delicate";

export interface FishSpec {
  item: ItemId;
  temperature: Temperature;
  texture: Texture;
  /** Tank spaces each, or 0 for a protected, survey only animal. */
  space: number;
  breedDays: number;
}

const FIELD_WATER: readonly Temperature[] = [
  "temperate",
  "cool",
  "temperate",
  "temperate",
  "cold",
  "warm",
  "cool",
  "warm",
  "cold",
  "cold",
];

/** Tank spaces and breeding days for I295 to I334; zero space marks the protected three. */
const FISH_ROWS: readonly [number, number][] = [
  [1, 3],
  [2, 4],
  [3, 5],
  [1, 6],
  [2, 3],
  [3, 4],
  [1, 5],
  [2, 6],
  [3, 3],
  [1, 4],
  [2, 5],
  [3, 6],
  [1, 4],
  [2, 5],
  [0, 0],
  [1, 7],
  [2, 4],
  [3, 5],
  [1, 6],
  [2, 7],
  [3, 4],
  [1, 5],
  [2, 6],
  [3, 7],
  [1, 5],
  [2, 6],
  [3, 7],
  [1, 8],
  [2, 5],
  [3, 6],
  [1, 7],
  [0, 0],
  [3, 5],
  [1, 6],
  [2, 7],
  [3, 8],
  [1, 6],
  [2, 7],
  [3, 8],
  [0, 0],
];

export const FISH_SPECS: readonly FishSpec[] = FISH_ROWS.map(([space, breedDays], i) => ({
  item: id(295 + i),
  temperature: FIELD_WATER[Math.floor(i / 4)]!,
  texture: (["flaky", "firm", "oily", "delicate"] as const)[i % 4]!,
  space,
  breedDays,
}));

export const fishSpec = (item: ItemId): FishSpec | undefined =>
  FISH_SPECS.find((f) => f.item === item);

export interface Dish {
  item: ItemId;
  inputs: readonly [ItemId, ItemId];
  seconds: number;
  /** Satiety restored per portion, out of 100. */
  satiety: number;
}

const DISH_ROWS: readonly [number, number, number][] = [
  [265, 269, 22],
  [266, 267, 25],
  [267, 295, 28],
  [268, 269, 31],
  [269, 296, 34],
  [270, 280, 22],
  [271, 272, 26],
  [272, 275, 29],
  [273, 274, 32],
  [274, 299, 35],
  [275, 278, 23],
  [276, 270, 26],
  [277, 300, 30],
  [278, 280, 33],
  [279, 288, 36],
  [280, 271, 24],
  [281, 305, 27],
  [282, 303, 30],
  [283, 284, 34],
  [284, 280, 37],
  [285, 286, 25],
  [286, 311, 28],
  [287, 312, 31],
  [288, 275, 34],
  [289, 271, 38],
  [290, 274, 26],
  [291, 323, 29],
  [292, 328, 32],
  [293, 280, 35],
  [294, 289, 38],
];

/** Portions from one batch. */
export const PORTIONS = 2;

export const DISHES: readonly Dish[] = DISH_ROWS.map(([a, b, satiety], i) => ({
  item: id(335 + i),
  inputs: [id(a), id(b)],
  // 8, 10, 12, 14 and 16 seconds, in turn.
  seconds: 8 + (i % 5) * 2,
  satiety,
}));

export const dishFor = (item: ItemId): Dish | undefined => DISHES.find((d) => d.item === item);

export const isProduce = (item: ItemId): boolean => {
  const n = Number(item.slice(1));
  return n >= 265 && n <= 294;
};

export const isFish = (item: ItemId): boolean => {
  const n = Number(item.slice(1));
  return n >= 295 && n <= 334;
};

/** A dish takes its named ingredient, or for fish any catch with the same texture. */
export function fills(wanted: ItemId, offered: ItemId): boolean {
  if (wanted === offered) return true;
  const a = fishSpec(wanted);
  const b = fishSpec(offered);
  return !!a && !!b && b.space > 0 && a.texture === b.texture;
}
