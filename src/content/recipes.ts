/**
 * Bills of materials from the production ledger (§13). Stations: the free hand press, the starter
 * bench, and installation at the bench for kits.
 */
import { ITEMS, type ItemId } from "./items";

export type StationId = "press" | "bench" | "install" | "kiln" | "precision";

export const STATION_NAMES: Readonly<Record<StationId, string>> = {
  press: "Hand press",
  bench: "Workbench",
  install: "Installation bench",
  kiln: "Glaze kiln",
  precision: "Precision table",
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
const kiln = (output: ItemId, inputs: Recipe["inputs"]): Recipe => ({
  output,
  station: "kiln",
  inputs,
});
const precise = (output: ItemId, inputs: Recipe["inputs"]): Recipe => ({
  output,
  station: "precision",
  inputs,
});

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
  bench("I446", [one("I065"), one("I067")], 6),
  bench("I365", [one("I065"), one("I061")]),
  bench("I366", [one("I065"), two("I061")]),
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

  // Refined stock gathered from the sea (I066 to I120).
  press("I066", [one("I006"), one("I005")]),
  press("I068", [two("I008")]),
  press("I069", [one("I009"), one("I003")]),
  bench("I070", [one("I010"), one("I006")]),
  press("I072", [one("I012"), one("I008")]),
  kiln("I073", [two("I013")]),
  bench("I074", [one("I014"), one("I002")]),
  kiln("I075", [one("I015"), one("I004")]),
  kiln("I076", [one("I016"), one("I004")]),
  press("I081", [one("I021"), one("I003")]),
  precise("I084", [one("I024"), one("I004")]),
  bench("I085", [one("I025"), one("I022")]),
  bench("I086", [one("I026"), one("I008")]),
  press("I087", [one("I027"), one("I009")]),
  press("I088", [one("I028"), one("I003")]),
  bench("I089", [one("I029"), one("I001")]),
  bench("I090", [one("I030"), one("I013")]),
  kiln("I091", [one("I031"), one("I015")]),
  kiln("I092", [one("I032"), one("I015")]),
  kiln("I093", [one("I033"), one("I013")]),
  kiln("I094", [one("I034"), one("I015")]),
  precise("I095", [one("I035"), one("I023")]),
  bench("I096", [one("I036"), one("I017")]),
  precise("I097", [one("I037"), one("I004")]),
  bench("I098", [one("I038"), one("I002")]),
  precise("I099", [one("I039"), one("I008")]),
  precise("I100", [one("I040"), one("I019")]),
  kiln("I101", [one("I041"), one("I015")]),
  bench("I102", [one("I042"), one("I021")]),
  bench("I103", [one("I043"), one("I029")]),
  press("I104", [one("I044"), one("I012")]),
  bench("I105", [one("I045"), one("I005")]),
  press("I106", [one("I046"), one("I008")]),
  precise("I107", [one("I047"), one("I016")]),
  precise("I108", [one("I048"), one("I004")]),
  kiln("I109", [one("I049"), one("I001")]),
  bench("I110", [one("I050"), one("I020")]),
  kiln("I111", [one("I051"), one("I013")]),
  precise("I112", [one("I052"), one("I019")]),
  press("I113", [one("I053"), one("I005")]),
  bench("I114", [one("I054"), one("I002")]),
  press("I115", [one("I055"), one("I003")]),
  precise("I116", [one("I056"), one("I022")]),
  bench("I117", [one("I057"), one("I008")]),
  kiln("I118", [one("I058"), one("I049")]),
  precise("I119", [one("I059"), one("I023")]),
  precise("I120", [one("I060"), one("I024")]),

  // Hand tools; the second and third tiers use up the one before. The socket key and signal paddle
  // wait for the systems that give them a job.
  bench("I121", [one("I062"), one("I064")], 8),
  bench("I122", [one("I121"), one("I083")], 16),
  bench("I123", [one("I122"), one("I120")], 24),
  bench("I127", [one("I061"), one("I063")], 8),
  bench("I128", [one("I127"), one("I090")], 16),
  bench("I129", [one("I128"), one("I118")], 24),
  bench("I130", [one("I068"), one("I066")], 8),
  bench("I131", [one("I130"), one("I085")], 16),
  bench("I132", [one("I131"), one("I117")], 24),
  bench("I133", [one("I061"), one("I067")], 8),
  bench("I134", [one("I133"), one("I084")], 16),
  bench("I135", [one("I134"), one("I100")], 24),
  bench("I136", [one("I073"), one("I080")], 8),
  bench("I137", [one("I136"), one("I096")], 16),
  bench("I138", [one("I137"), one("I111")], 24),
  bench("I139", [one("I068"), one("I072")], 8),
  bench("I140", [one("I139"), one("I086")], 16),
  bench("I141", [one("I140"), one("I107")], 24),
  bench("I142", [one("I077"), one("I062")], 8),
  bench("I143", [one("I142"), one("I093")], 16),
  bench("I144", [one("I143"), one("I116")], 24),
  bench("I148", [one("I068"), one("I061")], 8),
  bench("I149", [one("I148"), one("I088")], 16),
  bench("I150", [one("I149"), one("I119")], 24),

  // Suit frames: five patterns, three pressure grades.
  ...(["I066", "I064", "I067", "I068", "I071"] as const).flatMap((special, kind) =>
    (["I061", "I073", "I096"] as const).map((frame, grade) =>
      bench(`I${151 + kind * 3 + grade}`, [two(frame), one("I063"), one(special)], 16 + grade * 8),
    ),
  ),

  install("I172", [one("I073"), one("I080"), one("I082")]),
  // Tank feed.
  bench("I454", [one("I069"), one("I265")], 6),
];

export function recipeSeconds(recipe: Recipe): number {
  if (recipe.seconds) return recipe.seconds;
  if (recipe.station === "press") return 4;
  if (recipe.station === "bench") return 8;
  if (recipe.station === "kiln" || recipe.station === "precision") return 12;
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
