/** Integrity of the content, and a printed count against the ledger. */
import { describe, expect, it } from "vitest";
import { ITEMS, type ItemId } from "../../../src/content/items";
import { RECIPES, validateRecipes } from "../../../src/content/recipes";
import { PEOPLE, REQUESTS, SEASONS } from "../../../src/content/town";
import { buyPrice, sellPrice } from "../../../src/sim/town/prices";
import { PARTS, seasonSeeds } from "../../../src/sim/town/shop";
import { audit, reachableItems } from "./ledger";

describe("content", () => {
  it("has no duplicate keys, dangling references, bad counts or missing icons", () => {
    const ids = ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of ITEMS) {
      expect(item.icon, item.name).toHaveLength(16);
      expect(
        item.icon.every((row) => row.length === 16),
        item.name,
      ).toBe(true);
      expect(item.stackLimit, item.name).toBeGreaterThan(0);
      expect(item.name).not.toBe("");
    }
    expect(validateRecipes(RECIPES)).toEqual([]);
    const known = new Set(ids);
    for (const person of PEOPLE) {
      for (const item of [...person.goods, person.likes]) expect(known.has(item), item).toBe(true);
      expect(person.scenes).toHaveLength(2);
    }
    for (const request of REQUESTS) {
      for (const item of request.need?.items ?? []) expect(known.has(item), item).toBe(true);
    }
  });

  it("can reach everything that opens the way on", () => {
    const got = reachableItems();
    // Deeper suits, the drill, the net, patches, leads and building kits.
    for (const item of ["I152", "I153", "I136", "I139", "I445", "I446", "I062", "I365", "I366"]) {
      expect(got.has(item as "I001"), item).toBe(true);
    }
  });

  it("has no way to print money at the counters or the bench", () => {
    const sold = new Set<ItemId>(PARTS);
    for (const person of PEOPLE) for (const good of person.goods) sold.add(good);
    for (const season of SEASONS) for (const seed of seasonSeeds(season)) sold.add(seed);
    // Cheapest factor the market reaches, with the five heart discount.
    const cost = (item: ItemId) => buyPrice(item, 0.8 * 0.95);
    const best = (item: ItemId) => sellPrice(item, 1.25);
    expect([...sold].filter((i) => best(i) > cost(i))).toEqual([]);
    const loops = RECIPES.filter(
      (r) =>
        r.inputs.every(([i]) => sold.has(i)) &&
        best(r.output) > r.inputs.reduce((n, [i, c]) => n + c * cost(i), 0),
    );
    expect(loops.map((r) => r.output)).toEqual([]);
  });

  it("counts itself against the ledger", () => {
    const { sections } = audit();
    const total = (key: "planned" | "defined" | "missing") =>
      sections.reduce((n, s) => n + s[key], 0);
    console.log(
      [
        "Section | planned | defined | missing | unreachable | no use yet",
        ...sections.map(
          (s) =>
            `${s.section} | ${s.planned} | ${s.defined} | ${s.missing} | ${s.unreachable.join(" ") || "0"} | ${s.unused.length}`,
        ),
        `Total | ${total("planned")} | ${total("defined")} | ${total("missing")} | ${sections.reduce((n, s) => n + s.unreachable.length, 0)} | ${sections.reduce((n, s) => n + s.unused.length, 0)}`,
        `Recipes: ${RECIPES.length} of 364 planned bills`,
      ].join("\n"),
    );
    expect(total("planned")).toBe(600);
  });
});
