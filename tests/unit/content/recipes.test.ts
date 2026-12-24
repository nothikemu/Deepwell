import { describe, expect, it } from "vitest";
import { ITEMS, validateItems, type ItemId } from "../../../src/content/items";
import {
  RECIPES,
  recipeSeconds,
  unreachableOutputs,
  validateRecipes,
} from "../../../src/content/recipes";
import { BOOTSTRAP_STOCK } from "../../../src/content/station";

/** Six to a field, I001 to I060. */
const seaGoods: ItemId[] = Array.from(
  { length: 60 },
  (_, i) => `I${String(i + 1).padStart(3, "0")}` as ItemId,
);

describe("recipes", () => {
  it("reference only known items and have positive work times", () => {
    expect(validateRecipes(RECIPES)).toEqual([]);
    expect(validateItems(ITEMS)).toEqual([]);
  });

  it("can all be made from the starting stock, salvage and the ten dive fields", () => {
    expect(unreachableOutputs(RECIPES, [...BOOTSTRAP_STOCK, ...seaGoods])).toEqual([]);
  });

  it("need no diving for the station parts of Milestone 2", () => {
    // Cable, pipe and wire parts and the patches, I405 to I453.
    const early = RECIPES.filter((r) => {
      const n = Number(r.output.slice(1));
      return n >= 405 && n <= 453;
    });
    expect(unreachableOutputs(RECIPES, BOOTSTRAP_STOCK)).not.toContain("I062");
    expect(
      early.every((r) => !unreachableOutputs(RECIPES, BOOTSTRAP_STOCK).includes(r.output)),
    ).toBe(true);
  });

  it("follows the ledger's work times", () => {
    const seconds = (id: string) => recipeSeconds(RECIPES.find((r) => r.output === id)!);
    expect(seconds("I062")).toBe(4); // hand press
    expect(seconds("I080")).toBe(8); // bench
    expect(seconds("I405")).toBe(8); // utilities at the press
    expect(seconds("I175")).toBe(26); // install: 20 plus 2 per ingredient unit
    expect(seconds("I445")).toBe(6); // field supplies
  });
});
