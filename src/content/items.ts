/**
 * Item registry slice for Milestone 1. Stable keys come from the production ledger; names are
 * display strings and never identity. Icons are original 16x16 pixel art authored as text.
 */
export type ItemId =
  | "I001"
  | "I002"
  | "I003"
  | "I004"
  | "I005"
  | "I006"
  | "I007"
  | "I011"
  | "I017"
  | "I018"
  | "I019"
  | "I020"
  | "I022"
  | "I023"
  | "I061"
  | "I062"
  | "I063"
  | "I064"
  | "I065"
  | "I067"
  | "I071"
  | "I077"
  | "I078"
  | "I079"
  | "I080"
  | "I082"
  | "I083"
  | "I121"
  | "I171"
  | "I173"
  | "I175"
  | "I405"
  | "I406"
  | "I407"
  | "I408"
  | "I420"
  | "I421"
  | "I422"
  | "I423"
  | "I425"
  | "I426"
  | "I427"
  | "I428"
  | "I440"
  | "I441"
  | "I442"
  | "I445";

import { paintIcon, type ShapeName } from "./icons";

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

const HAND_MADE: readonly ItemDefinition[] = [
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

type Entry = [ItemId, string, ShapeName, [string, string, string], string];

const entries = (stackLimit: number, list: Entry[]): ItemDefinition[] =>
  list.map(([id, name, shape, colours, description]) => ({
    id,
    name,
    stackLimit,
    bound: false,
    description,
    icon: paintIcon(shape, colours),
  }));

/** Source goods, refined stock, supplies and utility parts stack to 50; empty kits to 5. */
const MATERIALS = entries(50, [
  ["I004", "Bottle Glass", "chips", ["g", "g", "t"], "Square glints from a tide crate."],
  ["I005", "Pitch Lump", "lump", ["k", "k", "C"], "Glossy seam scraped from a sealed mooring."],
  ["I006", "Cork Chip", "chips", ["Y", "b", "y"], "Bobbed up from a spent float."],
  ["I007", "Shell Scale", "shell", ["w", "c", "l"], "From a vacant rosette; the brood stays."],
  ["I011", "Sponge Tuft", "tuft", ["Y", "b", "y"], "One dark tip per cluster."],
  ["I017", "Mica Leaf", "chips", ["l", "s", "w"], "Split along the silver line."],
  ["I018", "Ochre Stone", "lump", ["O", "r", "Y"], "Sifted from rusty gravel."],
  ["I019", "Relay Pin", "prongs", ["y", "Y", "w"], "From an intact rack in a signal closet."],
  ["I020", "Rotor Scrap", "rotor", ["S", "k", "l"], "A painted blade from an open fan."],
  ["I022", "Rubber Loop", "ring", ["k", "k", "S"], "Under a faded liferaft stencil."],
  ["I023", "Gauge Face", "dial", ["s", "S", "w"], "Lifted by the milled rim."],
  ["I061", "Braced Sheet", "sheet", ["s", "S", "l"], "Stiff backing for outdoor equipment."],
  ["I062", "Braided Lead", "braid", ["o", "O", "y"], "Flexible conductor with a copper fringe."],
  ["I063", "Cloth Roll", "roll", ["w", "c", "w"], "A clean band for worn handles."],
  ["I064", "Sight Pane", "pane", ["t", "g", "w"], "Green edged glass for inspection hatches."],
  ["I065", "Seam Putty", "lump", ["c", "C", "w"], "Soft filler for low tier patching."],
  ["I067", "Shell Washer", "ring", ["w", "c", "w"], "A broad seat under a rotating fitting."],
  ["I071", "Scrub Pad", "patch", ["Y", "b", "y"], "Catches loose grit while servicing."],
  ["I077", "Insulation Leaf", "sheet", ["c", "C", "w"], "Separates adjacent terminal strips."],
  ["I078", "Warning Paint", "box", ["O", "r", "y"], "Striped trim for dangerous edges."],
  ["I079", "Signal Fork", "prongs", ["t", "g", "w"], "Two prongs for controller sockets."],
  ["I080", "Fan Shaft", "shaft", ["s", "S", "l"], "The balanced core of a turning machine."],
  ["I082", "Door Gasket", "ring", ["C", "k", "c"], "A soft ring for cycling hatches."],
  ["I083", "Meter Head", "dial", ["Y", "b", "w"], "A needle you can read from another deck."],
  ["I445", "Dry Patch", "patch", ["c", "C", "w"], "Closes an ordinary pinhole."],
]);

const KITS = entries(5, [
  ["I171", "Pedal Dynamo", "box", ["S", "k", "y"], "A short manual shift becomes emergency power."],
  ["I173", "Storage Bank", "box", ["g", "G", "y"], "Holds 600 units; moves six a step."],
  ["I175", "Room Fan", "rotor", ["s", "S", "l"], "Moves a bounded packet along its arrow."],
]);

/** Lengths of cable, pipe and wire are ordinary parts, not kits. */
const UTILITIES = entries(50, [
  ["I405", "Bus Run", "run", ["o", "O", "y"], "Carries charge straight across a cell."],
  ["I406", "Bus Elbow", "elbow", ["o", "O", "y"], "Turns a cable through a right angle."],
  ["I407", "Bus Junction", "junction", ["o", "O", "y"], "Shares a cable three ways."],
  ["I408", "Bus Cutoff", "valve", ["o", "O", "y"], "Isolates everything downstream."],
  ["I420", "Fresh Run", "run", ["t", "g", "w"], "Clean water, straight."],
  ["I421", "Fresh Elbow", "elbow", ["t", "g", "w"], "Clean water, round a corner."],
  ["I422", "Fresh Junction", "junction", ["t", "g", "w"], "Clean water, three ways."],
  ["I423", "Fresh Cutoff", "valve", ["t", "g", "w"], "Shuts a clean water line by hand."],
  ["I425", "Drain Run", "run", ["C", "k", "c"], "Used water, straight."],
  ["I426", "Drain Elbow", "elbow", ["C", "k", "c"], "Used water, round a corner."],
  ["I427", "Drain Junction", "junction", ["C", "k", "c"], "Used water, three ways."],
  ["I428", "Drain Cutoff", "valve", ["C", "k", "c"], "Shuts a drain line by hand."],
  ["I440", "Command Run", "run", ["G", "g", "y"], "Carries a signal, not power."],
  ["I441", "Command Elbow", "elbow", ["G", "g", "y"], "A signal round a corner."],
  ["I442", "Command Junction", "junction", ["G", "g", "y"], "A signal three ways."],
]);

export const ITEMS: readonly ItemDefinition[] = [...HAND_MADE, ...MATERIALS, ...KITS, ...UTILITIES];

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
