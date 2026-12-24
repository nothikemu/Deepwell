/**
 * The content audit of §17: what the ledger plans, what is defined, what a player can actually get
 * hold of, and what exists but does nothing yet.
 */
import { DECK } from "../../../src/content/deck";
import { CROPS, DISHES, FISH_SPECS } from "../../../src/content/food";
import { PATCH_PARTS, SERVICE_PARTS } from "../../../src/content/hazards";
import { ITEMS, type ItemId } from "../../../src/content/items";
import { MODULES } from "../../../src/content/expansion";
import { REWARDS } from "../../../src/content/projects";
import { RECIPES } from "../../../src/content/recipes";
import { lootOf, tracesOf, fishOf, REGIONS } from "../../../src/content/sea";
import { PANTRY_STOCK, SPARES, STRAINER_CYCLE } from "../../../src/content/station";
import { PEOPLE } from "../../../src/content/town";
import { placeableFor, REPAIR_PARTS } from "../../../src/content/utilities";
import { REWARDS as BOSS_REWARDS } from "../../../src/sim/dive/boss";
import { PARTS, seasonSeeds } from "../../../src/sim/town/shop";

export const LEDGER: readonly { section: string; from: number; to: number }[] = [
  { section: "Source goods", from: 1, to: 60 },
  { section: "Refined stock", from: 61, to: 120 },
  { section: "Hand tools", from: 121, to: 150 },
  { section: "Suit frames", from: 151, to: 165 },
  { section: "Placeable machines", from: 166, to: 204 },
  { section: "Lived-in details", from: 205, to: 234 },
  { section: "Seed packets", from: 235, to: 264 },
  { section: "Produce", from: 265, to: 294 },
  { section: "Fish register", from: 295, to: 334 },
  { section: "Galley book", from: 335, to: 364 },
  { section: "Building kits", from: 365, to: 404 },
  { section: "Utilities", from: 405, to: 444 },
  { section: "Field supplies", from: 445, to: 484 },
  { section: "Recoverable traces", from: 485, to: 524 },
  { section: "Mountable upgrades", from: 525, to: 564 },
  { section: "Port goods", from: 565, to: 600 },
];

const number = (id: ItemId) => Number(id.slice(1));

/** Everything a player can come to hold, grown outward from what the world hands out. */
export function reachableItems(): Set<ItemId> {
  const got = new Set<ItemId>(["I121"]);
  const add = (items: readonly (ItemId | { item: ItemId })[]) => {
    for (const entry of items) got.add(typeof entry === "string" ? entry : entry.item);
  };
  add(DECK.crate);
  add(SPARES);
  add(PANTRY_STOCK);
  add(STRAINER_CYCLE);
  REGIONS.forEach((_, r) => {
    add(lootOf(r));
    add(tracesOf(r));
  });
  for (const person of PEOPLE) add(person.goods);
  add(PARTS);
  for (const season of ["Thaw", "Glare", "Drift", "Frost"] as const) add(seasonSeeds(season));
  add(REWARDS.map((r) => r.item as ItemId));
  add(Object.values(BOSS_REWARDS).flatMap((list) => list.map(([item]) => item)));
  add(["I062", "I063", "I113"]);
  for (;;) {
    const before = got.size;
    for (const crop of CROPS) if (got.has(crop.seed)) got.add(crop.produce);
    // Sorting produce returns seed.
    for (const crop of CROPS) if (got.has(crop.produce)) got.add(crop.seed);
    if (got.has("I139")) {
      REGIONS.forEach((_, r) => {
        for (const fish of fishOf(r)) {
          if (FISH_SPECS.find((f) => f.item === fish)!.space > 0) got.add(fish);
        }
      });
    }
    for (const recipe of RECIPES) {
      if (recipe.inputs.every(([item]) => got.has(item))) got.add(recipe.output);
    }
    for (const dish of DISHES) if (dish.inputs.every((i) => got.has(i))) got.add(dish.item);
    if (got.size === before) return got;
  }
}

/** Whether an item does something once held, beyond being carried, sold or shelved. */
export function hasUse(id: ItemId, used: ReadonlySet<ItemId>): boolean {
  const n = number(id);
  const family = (from: number, to: number) => n >= from && n <= to;
  if (used.has(id) || placeableFor(id)) return true;
  // Tools and suits that change a dive: lamp, pick, reel, rod, drill, net, tongs, hook, suits.
  if (family(121, 123) || family(127, 144) || family(148, 165)) return true;
  if (family(235, 364)) return true;
  if (family(485, 524) || family(565, 600)) return true;
  if (MODULES.some((m) => m.item === id)) return true;
  return (
    (PATCH_PARTS as readonly ItemId[]).includes(id) ||
    (SERVICE_PARTS as readonly ItemId[]).includes(id) ||
    Object.values(REPAIR_PARTS).includes(id) ||
    id === "I454"
  );
}

export function audit() {
  const defined = new Set(ITEMS.map((i) => i.id));
  const reachable = reachableItems();
  const used = new Set(RECIPES.flatMap((r) => r.inputs.map(([item]) => item)));
  const sections = LEDGER.map(({ section, from, to }) => {
    const ids = Array.from(
      { length: to - from + 1 },
      (_, i) => `I${String(from + i).padStart(3, "0")}` as ItemId,
    );
    const have = ids.filter((id) => defined.has(id));
    return {
      section,
      planned: ids.length,
      defined: have.length,
      missing: ids.length - have.length,
      unreachable: have.filter((id) => !reachable.has(id)),
      unused: have.filter((id) => reachable.has(id) && !hasUse(id, used)),
    };
  });
  return { sections, defined, reachable };
}
