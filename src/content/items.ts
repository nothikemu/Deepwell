/**
 * Item registry slice for Milestone 1. Stable keys come from the production ledger; names are
 * display strings and never identity. Icons are original 16x16 pixel art authored as text.
 */
export type ItemId = "I001" | "I002" | "I003" | "I121";

export interface ItemDefinition {
  id: ItemId;
  name: string;
  stackLimit: number;
  /** Bound items cannot be sold or discarded. */
  bound: boolean;
  description: string;
  icon: readonly string[];
}

export const ICON_PALETTE: Readonly<Record<string, string>> = {
  k: "#17212B",
  S: "#394A55",
  s: "#73808A",
  l: "#B9C4C9",
  r: "#522E32",
  O: "#A9523C",
  o: "#DA8760",
  b: "#78462C",
  Y: "#D68C40",
  y: "#FFD88D",
  C: "#6A655E",
  c: "#B9B5A1",
  w: "#F4EBD0",
  g: "#4F8360",
  G: "#A6C680",
  t: "#73E0D4",
};

export const ITEMS: readonly ItemDefinition[] = [
  {
    id: "I001",
    name: "Plate Offcut",
    stackLimit: 50,
    bound: false,
    description: "A bent scrap of deck plate from the snagged chute. Still takes a rivet.",
    icon: [
      "................",
      "................",
      "...kkkkkkkk.....",
      "..kllllllllk....",
      "..klsssssssok...",
      "..klskssssoOk...",
      "..klssssssssk...",
      "..klsssssrsssk..",
      "..klssssrOsssk..",
      "..klsssssssssk..",
      "..klskssssskSk..",
      "..kSSSSSSSSSSk..",
      "...kkkSSSSSSk...",
      "......kkkkkk....",
      "................",
      "................",
    ],
  },
  {
    id: "I002",
    name: "Copper Strand",
    stackLimit: 50,
    bound: false,
    description: "Loose green-braided lead from a dead pendant light.",
    icon: [
      "................",
      ".....kkkkk......",
      "...kkoooookk....",
      "..koOkkkkkOok...",
      "..kok.....kok...",
      ".kok..kkk..kok..",
      ".kok.koook.kok..",
      ".kOk.kOkok.kOk..",
      ".kOk..kkOk.kOk..",
      "..kOk...kOkOk...",
      "..kOOkkkkOOOgk..",
      "...kkOOOOOkkgGk.",
      ".....kkkkk...gk.",
      "..............k.",
      "................",
      "................",
    ],
  },
  {
    id: "I003",
    name: "Linen Patch",
    stackLimit: 50,
    bound: false,
    description: "A clean fold of laundry linen, lifted above the slick.",
    icon: [
      "................",
      "................",
      "................",
      "...kkkkkkkkk....",
      "..kwwwwwwwwwk...",
      "..kwcwcwcwcwk...",
      "..kwwwwwwwwck...",
      "..kwwwwwwwcCk...",
      "..kccccccccccCk.",
      "..kwwwwwwwwwCk..",
      "..kcwcwcwcwwCk..",
      "..kwwwwwwwwwCk..",
      "...kCCCCCCCCk...",
      "....kkkkkkkk....",
      "................",
      "................",
    ],
  },
  {
    id: "I121",
    name: "Hand Lamp",
    stackLimit: 1,
    bound: true,
    description: "Issued to the watchkeeper. Lights six cells ahead.",
    icon: [
      "................",
      "......kkkk......",
      ".....kYYYYk.....",
      ".....k....k.....",
      "....kkkkkkkk....",
      "...kYYYyyYYYk...",
      "....ktwwwtk.....",
      "....ktwyytk.....",
      "....ktwyywk.....",
      "....ktwwwtk.....",
      "....kttwttk.....",
      "...kYYYYYYYYk...",
      "...kbbbbbbbbk...",
      "....kkkkkkkk....",
      "................",
      "................",
    ],
  },
];

const BY_ID = new Map(ITEMS.map((item) => [item.id, item]));

export function getItem(id: ItemId): ItemDefinition {
  const item = BY_ID.get(id);
  if (!item) throw new Error(`Unknown item ${id}`);
  return item;
}

export function validateItems(items: readonly ItemDefinition[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) problems.push(`${item.id}: duplicate id`);
    seen.add(item.id);
    if (!Number.isInteger(item.stackLimit) || item.stackLimit < 1) {
      problems.push(`${item.id}: stack limit must be a positive integer`);
    }
    if (item.icon.length !== 16) problems.push(`${item.id}: icon needs 16 rows`);
    item.icon.forEach((row, y) => {
      if (row.length !== 16) problems.push(`${item.id}: icon row ${y} is ${row.length} wide`);
      for (const char of row) {
        if (char !== "." && !(char in ICON_PALETTE)) {
          problems.push(`${item.id}: unknown icon colour "${char}"`);
        }
      }
    });
  }
  return problems;
}
