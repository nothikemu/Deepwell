/**
 * Chits. Source goods and counter goods carry a value; made goods are priced from their bill plus
 * labour. Buying costs more than selling brings back, at every factor the market can reach.
 */
import { getItem, type ItemId } from "../../content/items";
import { recipeFor, recipeSeconds } from "../../content/recipes";

/** Seed packets and port goods carry the price on the counter. */
export const listed = (id: ItemId) => {
  const n = Number(id.slice(1));
  return (n >= 235 && n <= 264) || (n >= 565 && n <= 600);
};

const memo = new Map<ItemId, number>();

export function referenceValue(id: ItemId, seen = new Set<ItemId>()): number {
  const item = getItem(id);
  if (item.value !== undefined) return item.value;
  const known = memo.get(id);
  if (known !== undefined) return known;
  const recipe = recipeFor(id);
  if (!recipe || seen.has(id)) return 0;
  seen.add(id);
  const inputs = recipe.inputs.reduce(
    (sum, [input, n]) => sum + referenceValue(input, seen) * n,
    0,
  );
  seen.delete(id);
  const value = inputs + 2 * Math.ceil(recipeSeconds(recipe) / 10);
  memo.set(id, value);
  return value;
}

export function buyPrice(id: ItemId, factor: number): number {
  const margin = listed(id) ? 1 : 1.25;
  return Math.max(1, Math.ceil(referenceValue(id) * margin * factor));
}

export function sellPrice(id: ItemId, factor: number): number {
  const value = referenceValue(id);
  if (getItem(id).bound || value <= 0) return 0;
  return Math.max(1, Math.floor(value * (listed(id) ? 0.44 : 0.55) * factor));
}
