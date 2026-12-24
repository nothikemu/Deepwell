/** Grow beds: water, light and patience. Growth is settled once a day at dawn. */
import { cropOfSeed, CROPS } from "../../content/food";
import type { ItemId } from "../../content/items";
import { countItem, giveItems, takeItems, type InventoryState } from "../inventory/inventory";
import { WATER_UNIT, type BedCell, type CrewState } from "./state";

/** Environment steps in a lit hour. */
const STEPS_PER_HOUR = 300;
export const DAYLIGHT = { from: 6 * 60, to: 18 * 60 };

export const cropOf = (cell: BedCell) => (cell.seed ? cropOfSeed(cell.seed) : undefined);

export function waterNeed(cell: BedCell): number {
  return (cropOf(cell)?.water ?? 0) * WATER_UNIT;
}

/** Room left in the soil, which holds two days. */
export const waterRoom = (cell: BedCell) => Math.max(0, waterNeed(cell) * 2 - cell.water);

/** A cell wants the can when it holds less than a day. */
export const thirsty = (cell: BedCell) =>
  cell.seed !== null && cell.ripe === 0 && cell.water < waterNeed(cell);

/** The packet to sow next: whichever crop the pantry and beds have least of. */
export function seedToSow(crew: CrewState, inventory: InventoryState): ItemId | null {
  const supply = (c: (typeof CROPS)[number]) =>
    countItem(inventory, c.produce, "pantry") +
    4 * crew.beds.filter((b) => b.seed === c.seed).length;
  const stocked = CROPS.filter((c) => countItem(inventory, c.seed, "pantry") > 0);
  stocked.sort((a, b) => supply(a) - supply(b) || a.seed.localeCompare(b.seed));
  return stocked[0]?.seed ?? null;
}

/** With no packet left, one picked unit can be sorted back into seed. */
export function cropToSort(crew: CrewState, inventory: InventoryState) {
  const planted = (seed: ItemId) => crew.beds.filter((b) => b.seed === seed).length;
  const spare = CROPS.filter((c) => countItem(inventory, c.produce, "pantry") >= 2);
  spare.sort((a, b) => planted(a.seed) - planted(b.seed) || a.seed.localeCompare(b.seed));
  return spare[0] ?? null;
}

export function sortSeed(crew: CrewState, inventory: InventoryState): InventoryState | null {
  const crop = cropToSort(crew, inventory);
  if (!crop) return null;
  const taken = takeItems(inventory, [[crop.produce, 1]], ["pantry"]);
  return taken ? giveItems(taken, crop.seed, 1, ["pantry"]) : null;
}

export function plant(crew: CrewState, inventory: InventoryState, index: number, seed: ItemId) {
  const cell = crew.beds[index]!;
  if (cell.seed) return null;
  const next =
    takeItems(inventory, [[seed, 1]], ["pantry"]) ?? takeItems(inventory, [[seed, 1]], ["pack"]);
  if (!next) return null;
  crew.beds[index] = { ...cell, seed, growth: 0, lit: 0, ripe: 0, picked: 0, dry: 0 };
  return next;
}

/** Pick a ripe cell into the pantry; some crops go on fruiting twice more. */
export function harvest(crew: CrewState, inventory: InventoryState, index: number) {
  const cell = crew.beds[index]!;
  const crop = cropOf(cell);
  if (!crop || cell.ripe === 0) return null;
  const next = giveItems(inventory, crop.produce, cell.ripe, ["pantry", "pack"]);
  if (!next) return null;
  if (crop.again !== null && cell.picked < 2) {
    crew.beds[index] = {
      ...cell,
      ripe: 0,
      picked: cell.picked + 1,
      growth: (crop.days - crop.again) * 1000,
    };
  } else {
    crew.beds[index] = { ...cell, seed: null, growth: 0, ripe: 0, picked: 0, dry: 0 };
  }
  return next;
}

export type GardenNote = "ripe" | "dry";

/** Settle a day's growth. A missed day stalls; long neglect costs yield, then the plant. */
export function growOneDay(crew: CrewState): GardenNote[] {
  const notes: GardenNote[] = [];
  crew.beds = crew.beds.map((cell) => {
    const crop = cropOf(cell);
    if (!crop || cell.ripe > 0) return { ...cell, lit: 0 };
    const need = waterNeed(cell);
    const used = Math.min(cell.water, need);
    const light = Math.min(1, cell.lit / (crop.light * STEPS_PER_HOUR));
    const growth = cell.growth + Math.floor(1000 * Math.min(used / need, light));
    const dry = used === 0 ? cell.dry + 1 : 0;
    if (dry === 1) notes.push("dry");
    if (dry >= 6) return { ...cell, seed: null, growth: 0, water: 0, lit: 0, dry: 0, picked: 0 };
    let ripe = 0;
    if (growth >= crop.days * 1000) {
      ripe = Math.max(1, crop.yields - (cell.dry >= 3 ? 1 : 0));
      notes.push("ripe");
    }
    return { ...cell, growth, water: cell.water - used, lit: 0, ripe, dry };
  });
  return notes;
}

/** Daylight falls on every planted cell. */
export function shine(crew: CrewState, minute: number): void {
  if (minute < DAYLIGHT.from || minute >= DAYLIGHT.to) return;
  for (const cell of crew.beds) if (cell.seed) cell.lit += 1;
}
