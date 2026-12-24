import { describe, expect, it } from "vitest";
import { ITEMS, validateItems } from "../../../src/content/items";
import {
  RECIPES,
  recipeSeconds,
  unreachableOutputs,
  validateRecipes,
} from "../../../src/content/recipes";
import { BOOTSTRAP_STOCK } from "../../../src/content/station";

describe("recipes", () => {
  it("reference only known items and have positive work times", () => {
    expect(validateRecipes(RECIPES)).toEqual([]);
    expect(validateItems(ITEMS)).toEqual([]);
  });

  it("can all be made from the starting stock and strainer salvage", () => {
    expect(unreachableOutputs(RECIPES, BOOTSTRAP_STOCK)).toEqual([]);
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
