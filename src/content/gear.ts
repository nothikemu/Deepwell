/**
 * What a diver carries. The best item of each family in the pack is used; loan gear stands in for
 * anything missing, so a first dive never needs a shopping trip.
 */
import type { ItemId } from "./items";

export interface Suit {
  item: ItemId | null;
  name: string;
  band: 1 | 2 | 3;
  /** Reserve units; a swimmer uses about thirteen a second. */
  air: number;
  swim: number;
  vertical: number;
  /** Extra stacks carried before cargo drags. */
  pockets: number;
  trait: "none" | "lantern" | "anchor" | "petrel" | "courier" | "listener";
}

export const LOAN_SUIT: Suit = {
  item: null,
  name: "Loan suit",
  band: 1,
  air: 3600,
  swim: 80,
  vertical: 80,
  pockets: 0,
  trait: "none",
};

const TRAITS = ["courier", "lantern", "anchor", "petrel", "listener"] as const;

export const SUIT_LIST: readonly Suit[] = TRAITS.flatMap((trait, k) =>
  ([1, 2, 3] as const).map((band) => ({
    item: `I${151 + k * 3 + band - 1}`,
    name: `${["Shelf", "Reinforced", "Trench"][band - 1]} ${trait[0]!.toUpperCase()}${trait.slice(1)} Suit`,
    band,
    air: 3600 + band * 600,
    swim: trait === "anchor" ? 68 : 80,
    vertical: trait === "courier" ? 66 : trait === "petrel" ? 104 : trait === "anchor" ? 68 : 80,
    pockets: trait === "courier" ? 2 : trait === "petrel" ? -2 : 0,
    trait,
  })),
);

export type ToolFamily =
  "lamp" | "key" | "pick" | "reel" | "rod" | "drill" | "net" | "tongs" | "paddle" | "hook";

const FAMILY_ORDER: readonly ToolFamily[] = [
  "lamp",
  "key",
  "pick",
  "reel",
  "rod",
  "drill",
  "net",
  "tongs",
  "paddle",
  "hook",
];

export const toolItem = (family: ToolFamily, tier: 1 | 2 | 3): ItemId =>
  `I${121 + FAMILY_ORDER.indexOf(family) * 3 + tier - 1}`;

/** Best tier of a family held, or 0. */
export function tierHeld(has: (id: ItemId) => boolean, family: ToolFamily): 0 | 1 | 2 | 3 {
  for (const tier of [3, 2, 1] as const) if (has(toolItem(family, tier))) return tier;
  return 0;
}

export function suitHeld(has: (id: ItemId) => boolean): Suit {
  // Prefer the deepest rating, then the pocketed pattern.
  const owned = SUIT_LIST.filter((s) => has(s.item!));
  return owned.sort((a, b) => b.band - a.band || b.pockets - a.pockets)[0] ?? LOAN_SUIT;
}

/** Cells of line per anchored segment and anchors carried, by reel tier (0 is the loan reel). */
export const REEL = [
  { line: 48, anchors: 2 },
  { line: 64, anchors: 3 },
  { line: 90, anchors: 4 },
  { line: 128, anchors: 6 },
] as const;

/** Cells of clear light ahead by lamp tier; no lamp at all still gives a glimmer. */
export const LAMP_REACH = [3, 6, 8, 10] as const;

/** Cells of clear light: the lamp, plus the lantern pattern's side lights. */
export const lampReach = (tier: number, suit: Suit): number =>
  LAMP_REACH[tier]! + (suit.trait === "lantern" ? 3 : 0);
