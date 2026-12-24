/**
 * Crafting jobs: inputs move into escrow when work starts, come back on cancel, and the output is
 * delivered only when there is room. Work time is in motion ticks.
 */
import type { ItemId } from "../../content/items";
import { recipeFor, recipeSeconds, type StationId } from "../../content/recipes";
import { TICK_HZ } from "../../core/units";
import {
  giveItems,
  takeItems,
  type ContainerId,
  type InventoryState,
} from "../inventory/inventory";

export interface Job {
  id: number;
  recipe: ItemId;
  station: StationId;
  progress: number;
  total: number;
  escrow: readonly (readonly [ItemId, number])[];
}

export type StartResult =
  | { ok: true; job: Job; inventory: InventoryState }
  | { ok: false; reason: "unknown_recipe" | "missing_parts" };

export function startJob(
  inventory: InventoryState,
  output: ItemId,
  id: number,
  from: readonly ContainerId[],
): StartResult {
  const recipe = recipeFor(output);
  if (!recipe) return { ok: false, reason: "unknown_recipe" };
  const next = takeItems(inventory, recipe.inputs, from);
  if (!next) return { ok: false, reason: "missing_parts" };
  const job: Job = {
    id,
    recipe: output,
    station: recipe.station,
    progress: 0,
    total: recipeSeconds(recipe) * TICK_HZ,
    escrow: recipe.inputs,
  };
  return { ok: true, job, inventory: next };
}

export const workJob = (job: Job, ticks: number): Job => ({
  ...job,
  progress: Math.min(job.total, job.progress + ticks),
});

/** Return the escrow; null if it cannot fit, in which case the job stays. */
export function cancelJob(
  inventory: InventoryState,
  job: Job,
  to: readonly ContainerId[],
): InventoryState | null {
  let next: InventoryState | null = inventory;
  for (const [item, count] of job.escrow) next = next && giveItems(next, item, count, to);
  return next;
}

/** Deliver a finished job's output, or null when there is no room yet. */
export function collectJob(
  inventory: InventoryState,
  job: Job,
  to: readonly ContainerId[],
): InventoryState | null {
  if (job.progress < job.total) return null;
  return giveItems(inventory, job.recipe, 1, to);
}
