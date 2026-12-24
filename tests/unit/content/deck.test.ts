import { describe, expect, it } from "vitest";
import { DECK } from "../../../src/content/deck";
import { getItem, ITEMS, validateItems } from "../../../src/content/items";
import { SPARES } from "../../../src/content/station";
import { validateDeck } from "../../../src/sim/grid/deckValidation";
import { buildDeckGrid } from "../../../src/sim/grid/buildGrid";
import { CellFlag } from "../../../src/sim/grid/Grid";

describe("authored deck plan", () => {
  it("passes every structural rule", () => {
    expect(validateDeck(DECK)).toEqual([]);
  });

  it("matches the baseline surfaces", () => {
    const spans = DECK.floors.map((f) => [f.id, f.row, f.from, f.to]);
    expect(spans).toEqual([
      ["beacon", 9, 35, 62],
      ["weather", 16, 12, 83],
      ["habitation", 23, 18, 77],
      ["works", 30, 22, 73],
      ["landing", 36, 66, 86],
    ]);
    expect(DECK.seaLevelRow).toBe(38);
    expect(DECK.spawn).toEqual({ column: 31, floorRow: 16 });
  });

  it("puts a hatch wherever a ladder passes through a floor", () => {
    const grid = buildDeckGrid(DECK);
    for (const row of [9, 16, 23]) expect(grid.get(39, row) & CellFlag.HATCH).toBeTruthy();
    for (const row of [16, 23, 30]) expect(grid.get(69, row) & CellFlag.HATCH).toBeTruthy();
    expect(grid.get(39, 30) & CellFlag.HATCH).toBeFalsy();
    expect(grid.get(69, 36) & CellFlag.HATCH).toBeFalsy();
  });

  it("reports a broken plan instead of accepting it", () => {
    const broken = { ...DECK, spawn: { column: 31, floorRow: 15 } };
    expect(validateDeck(broken).join(" ")).toMatch(/spawn/i);
  });
});

describe("item registry", () => {
  it("has unique ids, positive stack limits and a 16x16 icon for every item", () => {
    expect(validateItems(ITEMS)).toEqual([]);
    expect(ITEMS.map((item) => item.id)).toEqual(
      expect.arrayContaining(["I001", "I002", "I003", "I121"]),
    );
  });

  it("fills no container past a stack limit", () => {
    for (const { item, count } of [...DECK.crate, ...SPARES]) {
      expect(count, item).toBeLessThanOrEqual(getItem(item).stackLimit);
    }
  });

  it("stacks cable and pipe parts like other parts, and machine kits to five", () => {
    expect(getItem("I405").stackLimit).toBe(50);
    expect(getItem("I175").stackLimit).toBe(5);
  });

  it("keeps tools to a single unit", () => {
    expect(ITEMS.find((item) => item.id === "I121")?.stackLimit).toBe(1);
    expect(ITEMS.find((item) => item.id === "I001")?.stackLimit).toBe(50);
  });
});
