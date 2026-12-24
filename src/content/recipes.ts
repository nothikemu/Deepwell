/**
 * Bills of materials from the production ledger (§13). Stations: the free hand press, the starter
 * bench, and installation at the bench for kits.
 */
import { ITEMS, type ItemId } from "./items";

export type StationId = "press" | "bench" | "install";

export const STATION_NAMES: Readonly<Record<StationId, string>> = {
  press: "Hand press",
  bench: "Workbench",
  install: "Installation bench",
};

export interface Recipe {
  output: ItemId;
  station: StationId;
  inputs: readonly (readonly [ItemId, number])[];
  /** Hand press utilities take eight seconds, field supplies six; others follow their station. */
  seconds?: number;
}

const press = (output: ItemId, inputs: Recipe["inputs"], seconds?: number): Recipe => ({
  output,
  station: "press",
  inputs,
  ...(seconds ? { seconds } : {}),
});
const bench = (output: ItemId, inputs: Recipe["inputs"], seconds?: number): Recipe => ({
  output,
  station: "bench",
  inputs,
  ...(seconds ? { seconds } : {}),
});
const install = (output: ItemId, inputs: Recipe["inputs"]): Recipe => ({
  output,
  station: "install",
  inputs,
});
const utility = (output: ItemId, inputs: Recipe["inputs"]) => press(output, inputs, 8);

const one = (id: ItemId) => [id, 1] as const;
const two = (id: ItemId) => [id, 2] as const;

export const RECIPES: readonly Recipe[] = [
  press("I061", [two("I001")]),
  press("I062", [two("I002")]),
  press("I063", [two("I003")]),
  bench("I064", [one("I004"), one("I005")]),
  press("I065", [one("I005"), one("I003")]),
  press("I067", [one("I007"), one("I001")]),
  press("I071", [one("I011"), one("I003")]),
  bench("I077", [one("I017"), one("I003")]),
  press("I078", [one("I018"), one("I005")]),
  bench("I079", [one("I019"), one("I002")]),
  bench("I080", [one("I020"), one("I001")]),
  press("I082", [one("I022"), one("I005")]),
  bench("I083", [one("I023"), one("I002")]),
  bench("I445", [one("I065"), one("I063")], 6),
  install("I171", [one("I061"), one("I062"), one("I067")]),
  install("I173", [one("I061"), one("I062"), one("I077")]),
  install("I175", [one("I080"), one("I061"), one("I062")]),
  utility("I405", [one("I062"), one("I061")]),
  utility("I406", [one("I062"), one("I061"), one("I067")]),
  utility("I407", [two("I062"), one("I061")]),
  utility("I408", [one("I062"), one("I061"), one("I078")]),
  utility("I420", [one("I064"), one("I061")]),
  utility("I421", [one("I064"), one("I061"), one("I067")]),
  utility("I422", [one("I064"), one("I061"), one("I062")]),
  utility("I423", [one("I064"), one("I061"), one("I078")]),
  utility("I425", [one("I065"), one("I061")]),
  utility("I426", [one("I065"), one("I061"), one("I067")]),
  utility("I427", [one("I065"), one("I061"), one("I062")]),
  utility("I428", [one("I065"), one("I061"), one("I078")]),
  utility("I440", [one("I079"), one("I061")]),
  utility("I441", [one("I079"), one("I061"), one("I067")]),
  utility("I442", [one("I079"), one("I061"), one("I062")]),
];

export function recipeSeconds(recipe: Recipe): number {
  if (recipe.seconds) return recipe.seconds;
  if (recipe.station === "press") return 4;
  if (recipe.station === "bench") return 8;
  const units = recipe.inputs.reduce((sum, [, count]) => sum + count, 0);
  return 20 + 2 * units;
}

export function recipeFor(output: ItemId): Recipe | undefined {
  return RECIPES.find((r) => r.output === output);
}

export function validateRecipes(recipes: readonly Recipe[]): string[] {
  const known = new Set(ITEMS.map((i) => i.id));
  const problems: string[] = [];
  const outputs = new Set<ItemId>();
  for (const recipe of recipes) {
    if (outputs.has(recipe.output)) problems.push(`${recipe.output}: two recipes`);
    outputs.add(recipe.output);
    for (const [id, count] of [[recipe.output, 1] as const, ...recipe.inputs]) {
      if (!known.has(id)) problems.push(`${recipe.output}: unknown item ${id}`);
      if (!Number.isInteger(count) || count < 1) problems.push(`${recipe.output}: bad quantity`);
    }
    if (recipeSeconds(recipe) <= 0) problems.push(`${recipe.output}: no work time`);
  }
  return problems;
}

/** Outputs that could never be made from the given starting items, walking the recipe graph. */
export function unreachableOutputs(recipes: readonly Recipe[], stock: Iterable<ItemId>): ItemId[] {
  const reachable = new Set<ItemId>(stock);
  let grew = true;
  while (grew) {
    grew = false;
    for (const recipe of recipes) {
      if (!reachable.has(recipe.output) && recipe.inputs.every(([id]) => reachable.has(id))) {
        reachable.add(recipe.output);
        grew = true;
      }
    }
  }
  return recipes.map((r) => r.output).filter((id) => !reachable.has(id));
}
