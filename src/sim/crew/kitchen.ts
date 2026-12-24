/** Cooking from what the pantry holds, and the counter the portions wait on. */
import { DISHES, fills, PORTIONS, type Dish } from "../../content/food";
import type { ItemId } from "../../content/items";
import { countItem, giveItems, takeItems, type InventoryState } from "../inventory/inventory";
import { COUNTER_SIZE, type CrewState, type Portion } from "./state";

/** A portion left this long is cleared. */
export const PORTION_KEEPS = 24 * 60;

export function pantryItems(inventory: InventoryState): ItemId[] {
  const seen: ItemId[] = [];
  for (const stack of inventory.containers.pantry ?? []) {
    if (stack && !seen.includes(stack.item)) seen.push(stack.item);
  }
  return seen.sort();
}

/** Which pantry items would make a dish, or null when something is missing. */
export function ingredientsFor(inventory: InventoryState, dish: Dish): ItemId[] | null {
  const stock = pantryItems(inventory);
  const used: ItemId[] = [];
  for (const wanted of dish.inputs) {
    const left = (item: ItemId) =>
      countItem(inventory, item, "pantry") - used.filter((u) => u === item).length > 0;
    const match = left(wanted) ? wanted : stock.find((s) => fills(wanted, s) && left(s));
    if (!match) return null;
    used.push(match);
  }
  return used;
}

/** The dish the pantry is fullest for, preferring not to repeat the last one. */
export function chooseDish(
  inventory: InventoryState,
  last: ItemId | null,
): { dish: Dish; inputs: ItemId[] } | null {
  const ready = DISHES.flatMap((dish) => {
    const inputs = ingredientsFor(inventory, dish);
    return inputs ? [{ dish, inputs }] : [];
  });
  const plenty = (inputs: ItemId[]) =>
    Math.min(...inputs.map((item) => countItem(inventory, item, "pantry")));
  ready.sort(
    (a, b) =>
      Number(a.dish.item === last) - Number(b.dish.item === last) ||
      plenty(b.inputs) - plenty(a.inputs) ||
      b.dish.satiety - a.dish.satiety ||
      a.dish.item.localeCompare(b.dish.item),
  );
  return ready[0] ?? null;
}

/** Take the ingredients into escrow and open the job. */
export function startCooking(crew: CrewState, inventory: InventoryState): InventoryState | null {
  if (crew.cooking) return inventory;
  const pick = chooseDish(inventory, crew.lastDish);
  if (!pick) return null;
  const next = takeItems(
    inventory,
    pick.inputs.map((item) => [item, 1] as const),
    ["pantry"],
  );
  if (!next) return null;
  crew.cooking = {
    dish: pick.dish.item,
    inputs: pick.inputs,
    progress: 0,
    total: pick.dish.seconds * 60,
  };
  return next;
}

/** An untouched job goes back on the shelf; a started one waits for another cook. */
export function abandonCooking(crew: CrewState, inventory: InventoryState): InventoryState {
  const job = crew.cooking;
  if (!job || job.progress > 0) return inventory;
  let next = inventory;
  for (const item of job.inputs) next = giveItems(next, item, 1, ["pantry", "pack"]) ?? next;
  crew.cooking = null;
  return next;
}

/** A finished batch goes to the counter if there is room; otherwise it waits in the pan. */
export function plateUp(crew: CrewState, now: number): boolean {
  const job = crew.cooking;
  if (!job || job.progress < job.total) return false;
  if (crew.counter.length + PORTIONS > COUNTER_SIZE) return false;
  for (let i = 0; i < PORTIONS; i += 1) crew.counter.push({ item: job.dish, cooked: now });
  crew.lastDish = job.dish;
  crew.cooking = null;
  return true;
}

export function spoil(crew: CrewState, now: number): number {
  const before = crew.counter.length;
  crew.counter = crew.counter.filter((p) => now - p.cooked < PORTION_KEEPS);
  return before - crew.counter.length;
}

export const takePortion = (crew: CrewState): Portion | null => crew.counter.shift() ?? null;
