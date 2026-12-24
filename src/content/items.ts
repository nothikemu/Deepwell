/**
 * Item registry. Stable keys and names come from the production ledger; names are display strings
 * and never identity. Descriptions and 16x16 icons are original.
 */
/** A production ledger key such as "I001". The content check verifies each one exists. */
export type ItemId = `I${number}`;

import { CROPS } from "./food";
import { paintIcon, type ShapeName } from "./icons";

export interface ItemDefinition {
  id: ItemId;
  name: string;
  stackLimit: number;
  /** Bound items cannot be sold or discarded. */
  bound: boolean;
  /** Reference value in chits, for source goods. Made goods are priced from their bill. */
  value?: number;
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
    value: 3,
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
    value: 4,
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
    value: 2,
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

const SOURCE_VALUES: Partial<Record<ItemId, number>> = {
  I004: 3,
  I005: 3,
  I006: 2,
  I007: 4,
  I011: 5,
  I017: 5,
  I018: 4,
  I019: 8,
  I020: 7,
  I022: 5,
  I023: 9,
};

const entries = (stackLimit: number, list: Entry[]): ItemDefinition[] =>
  list.map(([id, name, shape, colours, description]) => ({
    ...(SOURCE_VALUES[id] ? { value: SOURCE_VALUES[id] } : {}),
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
  ["I446", "Wet Patch", "patch", ["t", "S", "w"], "Holds a submerged leak until you dock."],
]);

const BUILDING = entries(5, [
  ["I365", "Weather Frame", "box", ["s", "S", "l"], "A braced piece of deck that carries itself."],
  ["I366", "Weather Span", "run", ["b", "r", "Y"], "Planks for a short reach past the old deck."],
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

type Ware = [ItemId, string, number, ShapeName, [string, string, string], string];

/** Salvage and growth gathered from the ten fields, six to a region. */
const wares = (list: Ware[]): ItemDefinition[] =>
  list.map(([id, name, value, shape, colours, description]) => ({
    id,
    name,
    stackLimit: 50,
    bound: false,
    value,
    description,
    icon: paintIcon(shape, colours),
  }));

const SOURCE = wares([
  ["I008", "Kelp Cord", 3, "fiber", ["g", "g", "G"], "A tough strip clipped from a tall frond."],
  ["I009", "Salt Crystal", 3, "crystal", ["w", "c", "w"], "Sharp white growth off a shelf."],
  ["I010", "Bladder Pearl", 6, "bead", ["c", "C", "w"], "A soft bead freed from a split pod."],
  ["I012", "Root Felt", 4, "tuft", ["b", "r", "Y"], "A mat of fine roots, rolled up."],
  ["I013", "Iron Bloom", 6, "lump", ["O", "r", "o"], "A rusty knuckle of ore that rings."],
  ["I014", "Graphite Flake", 5, "chips", ["S", "k", "s"], "Greasy black flakes along the grain."],
  ["I015", "Clay Clod", 4, "lump", ["C", "b", "c"], "Heavy grey clay that takes a glaze."],
  ["I016", "Quartz Tooth", 7, "crystal", ["l", "s", "w"], "A small clear point from dark rock."],
  ["I021", "Filter Wool", 5, "tuft", ["w", "c", "w"], "The sealed inner roll of a locker mesh."],
  ["I024", "Lens Blank", 8, "bead", ["t", "s", "w"], "Unground glass from a projector case."],
  ["I025", "Cold Wax", 7, "brick", ["l", "s", "w"], "Wax that never softened down there."],
  ["I026", "Ice Lace", 8, "crystal", ["t", "l", "w"], "A brittle fringe from an overhang."],
  ["I027", "Blue Salt", 7, "crystal", ["t", "S", "l"], "Crust skimmed from a cold pool."],
  ["I028", "Seal Hair", 6, "fiber", ["b", "r", "c"], "A tuft left on an empty haulout."],
  ["I029", "Drift Pine", 6, "ingot", ["b", "r", "Y"], "A sound length of trapped timber."],
  ["I030", "Cloud Flint", 9, "lump", ["c", "s", "w"], "Milky stone that sparks."],
  ["I031", "Sulfur Tile", 8, "brick", ["y", "Y", "w"], "Yellow crust from a vent's skirt."],
  ["I032", "Cinder Ball", 8, "bead", ["C", "k", "O"], "A light black sphere, still warm."],
  ["I033", "Black Sand", 7, "chips", ["S", "k", "C"], "Heavy grains that follow a magnet."],
  ["I034", "Pumice Block", 6, "brick", ["c", "C", "w"], "A detached brick that floats badly."],
  ["I035", "Amber Shard", 10, "gem", ["Y", "b", "y"], "Something tiny is caught inside."],
  ["I036", "Heat Foil", 11, "sheet", ["l", "s", "w"], "The cool outer skin of a shield."],
  ["I037", "Mirror Chip", 10, "chips", ["l", "t", "w"], "A glint that answers the lamp."],
  ["I038", "Tin Flower", 9, "tuft", ["l", "s", "w"], "Petals of tin from a roof gutter."],
  ["I039", "Prism Thread", 12, "fiber", ["t", "g", "w"], "Grass-fine glass that splits light."],
  ["I040", "Chime Rod", 11, "shaft", ["y", "Y", "w"], "The silent fork from a resonator."],
  ["I041", "Pearl Dust", 8, "lump", ["w", "c", "w"], "A pinch of lustre from a cabinet."],
  ["I042", "Silver Sponge", 10, "tuft", ["l", "s", "w"], "Cut at the speckled margin."],
  ["I043", "Bog Iron", 9, "lump", ["b", "r", "g"], "Raked from knotted roots."],
  ["I044", "Peat Brick", 8, "brick", ["b", "r", "Y"], "A loose brown course from a wall."],
  ["I045", "Seed Resin", 12, "bead", ["Y", "O", "y"], "A slow drop from a hollow trunk."],
  ["I046", "Reed Bundle", 8, "fiber", ["G", "g", "y"], "Two stems were left standing."],
  ["I047", "Green Glass", 11, "pane", ["g", "g", "G"], "A rounded pane from the conservatory."],
  ["I048", "Fossil Pollen", 13, "chips", ["y", "Y", "c"], "Lot-stamped dust from a seed vault."],
  ["I049", "Dense Ore", 14, "lump", ["S", "k", "s"], "Moored in a sack before cutting."],
  ["I050", "Spring Wire", 12, "spring", ["l", "s", "w"], "A slack spool from a tensioner."],
  ["I051", "Hull Ceramic", 12, "brick", ["w", "c", "w"], "Armour tile with its backing intact."],
  ["I052", "Memory Tile", 16, "brick", ["t", "g", "w"], "A tile with matching index marks."],
  ["I053", "Clock Oil", 13, "bead", ["b", "r", "Y"], "A tiny etched bottle, sealed."],
  ["I054", "Brass Shell", 11, "shell", ["y", "Y", "w"], "A meter case with a blue collar."],
  ["I055", "Star Chalk", 14, "lump", ["w", "c", "w"], "Writes clearly below the light."],
  ["I056", "Quiet Stone", 15, "lump", ["S", "k", "S"], "Swallows a knock entirely."],
  ["I057", "Night Fiber", 16, "fiber", ["S", "k", "s"], "A strand the reef had already shed."],
  ["I058", "Core Slag", 14, "brick", ["r", "k", "O"], "Cooled hexagons from a lost foundry."],
  ["I059", "Beacon Heart", 20, "gem", ["o", "O", "y"], "The core of a retired buoy."],
  ["I060", "Dawn Opal", 18, "gem", ["t", "o", "w"], "Colour moves through it like morning."],
]);

/** Refined stock (I061 to I120) not already listed above. */
const REFINED = entries(50, [
  ["I066", "Float Disc", "ring", ["c", "C", "w"], "Recovery gear with a pale centre."],
  ["I068", "Twisted Rope", "fiber", ["c", "C", "g"], "A climbable braid with a dark tracer."],
  ["I069", "Mineral Packet", "box", ["c", "C", "g"], "A measured supplement for empty beds."],
  ["I070", "Air Bladder", "bead", ["o", "O", "w"], "An inflatable pocket for marking cargo."],
  ["I072", "Grow Mat", "sheet", ["g", "g", "G"], "Root support with watering slots."],
  ["I073", "Iron Bar", "ingot", ["s", "S", "l"], "Straight stock for heavy frames."],
  ["I074", "Carbon Brush", "brick", ["S", "k", "s"], "A dark replaceable motor contact."],
  ["I075", "Glazed Cup", "box", ["g", "g", "w"], "An insulated socket for heating coils."],
  ["I076", "Clear Disc", "ring", ["t", "s", "w"], "A scratch resistant viewport centre."],
  ["I081", "Filter Sock", "roll", ["c", "C", "w"], "Catches a visible layer of sediment."],
  ["I084", "Ground Lens", "bead", ["t", "g", "w"], "Focuses a thin inspection beam."],
  ["I085", "Cold Seal", "ring", ["t", "S", "l"], "Stays flexible in winter rooms."],
  ["I086", "Frost Wick", "fiber", ["l", "s", "w"], "Draws cooling through cabinets."],
  ["I087", "Brine Pellet", "chips", ["t", "S", "w"], "Cold storage consumable, blue flecked."],
  ["I088", "Warm Lining", "roll", ["o", "O", "y"], "A detachable collar for cold dives."],
  ["I089", "Pine Slat", "ingot", ["Y", "b", "y"], "A warm surface for cabin furniture."],
  ["I090", "Strike Stone", "lump", ["s", "S", "w"], "An impact tip for hard seams."],
  ["I091", "Vent Glaze", "bead", ["y", "b", "w"], "A protective skin for hot parts."],
  ["I092", "Cinder Core", "bead", ["O", "r", "y"], "Holds a pulse of useful heat."],
  ["I093", "Magnetic Foot", "brick", ["S", "k", "s"], "Holds equipment to painted hulls."],
  ["I094", "Porous Brick", "brick", ["c", "C", "w"], "Light wall stock above the tide."],
  ["I095", "Amber Dial", "dial", ["Y", "b", "y"], "A backlit ring for machine states."],
  ["I096", "Heat Shroud", "sheet", ["C", "k", "c"], "A folded cover for exposed gear."],
  ["I097", "Mirror Pair", "pane", ["l", "s", "w"], "Redirects a narrow survey beam."],
  ["I098", "Solder Reel", "reel", ["l", "s", "w"], "Joins damaged instruments."],
  ["I099", "Prism Loom", "gem", ["t", "g", "w"], "Routes light round a sharp corner."],
  ["I100", "Tuning Fork", "prongs", ["l", "s", "w"], "Separates overlapping returns."],
  ["I101", "Pearl Enamel", "bead", ["w", "c", "w"], "A glossy finish for personal things."],
  ["I102", "Silver Filter", "sheet", ["l", "s", "w"], "A fine layer that strips odours."],
  ["I103", "Garden Stake", "shaft", ["G", "g", "y"], "A tall marker for crowded beds."],
  ["I104", "Peat Pot", "box", ["b", "r", "Y"], "A portable nursery for delicate starts."],
  ["I105", "Bonding Gum", "lump", ["y", "Y", "w"], "Fixes loose tiles underwater."],
  ["I106", "Reed Panel", "sheet", ["G", "g", "y"], "A soft divider for shared rooms."],
  ["I107", "Green Prism", "gem", ["g", "g", "G"], "Sees plant health through glare."],
  ["I108", "Archive Slide", "pane", ["y", "b", "w"], "Preserves a sample for appraisal."],
  ["I109", "Ballast Shoe", "ingot", ["S", "k", "s"], "Cuts drift on steep currents."],
  ["I110", "Return Spring", "spring", ["y", "Y", "w"], "Recentres a moving arm."],
  ["I111", "Pressure Ring", "ring", ["s", "S", "l"], "Strengthens deep sockets."],
  ["I112", "Recall Chip", "box", ["t", "S", "w"], "Keeps one pattern through a blackout."],
  ["I113", "Bearing Grease", "lump", ["Y", "b", "y"], "Extends a service interval."],
  ["I114", "Brass Ferrule", "ring", ["y", "Y", "w"], "Terminates cable in salt air."],
  ["I115", "Marking Block", "brick", ["w", "c", "w"], "High contrast signs below the light."],
  ["I116", "Hush Mount", "box", ["S", "k", "s"], "Keeps motor shake off the beds."],
  ["I117", "Dark Webbing", "fiber", ["C", "k", "S"], "Low glare straps for watching."],
  ["I118", "Core Rib", "shaft", ["r", "k", "O"], "Final bracing for deep frames."],
  ["I119", "Pulse Beacon", "lantern", ["o", "O", "y"], "Guides a return through murk."],
  ["I120", "Sun Disc", "ring", ["y", "Y", "w"], "A soft halo at depth."],
]);

type Family = [string, ShapeName, [string, string, string], string];

/** Ten hand tool families of three tiers each, I121 upward. The plain hand lamp is I121. */
const FAMILIES: readonly Family[] = [
  ["Hand Lamp", "lantern", ["y", "Y", "y"], "Lights the way ahead"],
  ["Socket Key", "shaft", ["s", "S", "l"], "Services deck fittings"],
  ["Salvage Pick", "pick", ["s", "S", "o"], "Opens loose salvage and soft ground"],
  ["Survey Reel", "reel", ["c", "C", "o"], "Lays a return thread"],
  ["Sounding Rod", "shaft", ["t", "g", "w"], "Reads deposits nearby"],
  ["Field Drill", "drill", ["o", "O", "l"], "Opens iron seams and dark rock"],
  ["Net Wand", "net", ["c", "C", "w"], "Collects drifting stock unharmed"],
  ["Arc Tongs", "prongs", ["y", "Y", "w"], "Moves hot salvage from range"],
  ["Signal Paddle", "sheet", ["o", "O", "y"], "Calls and redirects machines"],
  ["Rescue Hook", "shaft", ["o", "O", "w"], "Draws a floating cache closer"],
];
const TIERS = ["", "Watch ", "Abyss "] as const;
const TOOLS: ItemDefinition[] = FAMILIES.flatMap(([name, shape, colours, job], family) =>
  TIERS.map((tier, t): ItemDefinition => ({
    id: `I${121 + family * 3 + t}`,
    name: `${tier}${name}`,
    stackLimit: 1,
    bound: false,
    description: `${job}. Tier ${t + 1}.`,
    icon: paintIcon(shape, colours),
  })),
).filter((tool) => tool.id !== "I121");

const SUIT_KINDS: readonly [string, [string, string, string], string][] = [
  ["Courier", ["o", "O", "y"], "Two padded cargo slots; slower turns."],
  ["Lantern", ["y", "Y", "y"], "Side lights that draw a little more."],
  ["Anchor", ["s", "S", "l"], "Holds against current; swims slower."],
  ["Petrel", ["t", "g", "w"], "Quick ascent with less pocket room."],
  ["Listener", ["g", "g", "G"], "Marks living things; narrower beam."],
];
const SUIT_GRADES = ["Shelf", "Reinforced", "Trench"] as const;
const SUITS: ItemDefinition[] = SUIT_KINDS.flatMap(([kind, colours, trait], k) =>
  SUIT_GRADES.map((grade, g): ItemDefinition => ({
    id: `I${151 + k * 3 + g}`,
    name: `${grade} ${kind} Suit`,
    stackLimit: 1,
    bound: false,
    description: `Rated for pressure band ${g + 1}. ${trait}`,
    icon: paintIcon("suit", colours),
  })),
);

/** Fish of the ten fields, four to a region, I295 upward. */
export const FISH_NAMES = [
  "Button Sprat",
  "Post Perch",
  "Stripe Dace",
  "Pocket Sole",
  "Ribbon Mullet",
  "Pearl Goby",
  "Bladder Bream",
  "Knot Eel",
  "Chalk Cod",
  "Shale Skate",
  "Rust Smelt",
  "Lamp Loach",
  "Letter Hake",
  "Dial Bass",
  "Paper Ray",
  "Gasket Carp",
  "Mitten Char",
  "Fog Pike",
  "Rime Minnow",
  "Lantern Grayling",
  "Soot Snapper",
  "Kettle Gar",
  "Coal Guppy",
  "Cinder Sole",
  "Prism Wrasse",
  "Twin Dory",
  "Bell Sardine",
  "Ghost Mackerel",
  "Garden Carp",
  "Pollen Dace",
  "Window Grouper",
  "Reed Pipefish",
  "Spring Tuna",
  "Ballast Cod",
  "Copper Grenadier",
  "Tile Turbot",
  "Opal Herring",
  "Dusk Flounder",
  "Beacon Scad",
  "Crown Coelacanth",
] as const;
const FISH_COLOURS: readonly [string, string, string][] = [
  ["s", "S", "l"],
  ["g", "g", "G"],
  ["O", "r", "o"],
  ["c", "C", "w"],
  ["t", "S", "w"],
  ["C", "k", "O"],
  ["t", "g", "w"],
  ["b", "r", "Y"],
  ["y", "Y", "w"],
  ["S", "k", "t"],
];
const FISH: ItemDefinition[] = FISH_NAMES.map((name, i): ItemDefinition => ({
  id: `I${295 + i}`,
  name,
  stackLimit: 20,
  bound: false,
  value: 6 + Math.floor(i / 4) * 2,
  description: "Live stock from the survey net.",
  icon: paintIcon("fish", FISH_COLOURS[Math.floor(i / 4)]!),
}));

/** Archive traces, four to a region, I485 upward. */
export const TRACE_NAMES = [
  "Punch Card",
  "Child's Ruler",
  "Red Ticket",
  "Gull Stamp",
  "Kelp Comb",
  "Ceramic Nest",
  "Braided Ring",
  "Borrowed Cup",
  "Paint Ledger",
  "Hand Bell",
  "Survey Nail",
  "Stone Menu",
  "Station Directory",
  "Folded Passport",
  "Empty Frame",
  "Spool Label",
  "Knitted Flag",
  "Window Scraper",
  "Snow Globe",
  "Blue Voucher",
  "Baked Tile",
  "Kiln Roster",
  "Clay Bird",
  "Cooling Receipt",
  "Opera Lens",
  "Velvet Number",
  "Brass Program",
  "Silver Cue",
  "Garden Key",
  "Root Portrait",
  "Sap Calendar",
  "Mud Slipper",
  "Balance Book",
  "Spare Minute",
  "Bell Rope",
  "Ticket Press",
  "Dark Postcard",
  "Chalk Crown",
  "Window Latch",
  "Last Address",
] as const;
const TRACES: ItemDefinition[] = TRACE_NAMES.map((name, i): ItemDefinition => ({
  id: `I${485 + i}`,
  name,
  stackLimit: 1,
  bound: true,
  description: "A trace of the people who were here. Kept for the record.",
  icon: paintIcon("note", ["w", "C", "c"]),
}));

/** Machines built from Milestone 3 on. */
const MACHINES = entries(5, [
  ["I172", "Tide Wheel", "rotor", ["t", "S", "l"], "Turns with the tide at the landing."],
]);

/** The thirty crops, seed packet and produce, I235 and I265 upward. */
export const CROP_NAMES = [
  "Window Pea",
  "Bucket Radish",
  "Fold Lettuce",
  "Copper Carrot",
  "Deck Onion",
  "Tin Tomato",
  "Cloud Bean",
  "Pepper Curl",
  "Rail Squash",
  "Sea Dill",
  "Yellow Lantern",
  "Broad Basil",
  "Sun Cress",
  "Sugar Reed",
  "Rope Melon",
  "Braid Wheat",
  "Blue Potato",
  "Bell Leek",
  "Sail Cabbage",
  "Rust Apple",
  "Salt Beet",
  "Dock Garlic",
  "Pearl Rice",
  "Night Mint",
  "Frost Berry",
  "Glass Turnip",
  "Anchor Root",
  "Storm Kale",
  "Quiet Plum",
  "Dawn Pear",
] as const;
const CROP_COLOURS: readonly [string, string, string][] = [
  ["g", "g", "G"],
  ["O", "r", "o"],
  ["G", "g", "w"],
  ["Y", "b", "y"],
  ["c", "C", "w"],
  ["O", "r", "Y"],
  ["c", "g", "w"],
  ["o", "O", "y"],
  ["y", "Y", "w"],
  ["g", "g", "t"],
];
const cropColours = (i: number) => CROP_COLOURS[i % CROP_COLOURS.length]!;
/** Counter price of each packet, I235 upward. */
const SEED_PRICES = [
  6, 6, 9, 12, 9, 12, 9, 15, 17, 8, 14, 8, 8, 17, 20, 14, 16, 13, 16, 22, 16, 13, 19, 10, 21, 15,
  24, 18, 24, 27,
];

const SEEDS: ItemDefinition[] = CROP_NAMES.map((name, i): ItemDefinition => ({
  id: `I${235 + i}`,
  name: `${name} Seed`,
  stackLimit: 20,
  bound: false,
  value: SEED_PRICES[i]!,
  description: "A packet for one bed cell.",
  icon: paintIcon("packet", cropColours(i)),
}));

const PRODUCE: ItemDefinition[] = CROP_NAMES.map((name, i): ItemDefinition => ({
  id: `I${265 + i}`,
  name,
  stackLimit: 20,
  bound: false,
  // Three plus twice the growth days.
  value: 3 + 2 * CROPS[i]!.days,
  description: "Grown aboard. Good raw, better cooked.",
  icon: paintIcon(i % 3 === 0 ? "bead" : i % 3 === 1 ? "lump" : "leaf", cropColours(i)),
}));

/** The galley book, I335 to I364. */
export const DISH_NAMES = [
  "First Watch Cup",
  "Pink Crunch",
  "Mess Wrap",
  "Pan Carrots",
  "Three Bell Stock",
  "Red Window Toast",
  "Cloud Pot",
  "Green Wake Relish",
  "Golden Bowl",
  "Dill Packet",
  "Lamp Jam",
  "Basil Fold",
  "Cress Platter",
  "Sugar Tiles",
  "Rope Ice",
  "Crust End",
  "Blue Mash",
  "Leek Steam",
  "Shore Slaw",
  "Apple Pocket",
  "Ruby Roast",
  "Garlic Crisp",
  "White Tide Rice",
  "Night Garden Cup",
  "Berry Cloud",
  "Glass Pickles",
  "Deep Dumplings",
  "Storm Pot",
  "Purple Turnover",
  "First Light Pear",
] as const;
const DISH_ITEMS: ItemDefinition[] = DISH_NAMES.map((name, i): ItemDefinition => ({
  id: `I${335 + i}`,
  name,
  stackLimit: 10,
  bound: false,
  description: "A portion from the galley.",
  icon: paintIcon("bowl", cropColours(i + 3)),
}));

const SUPPLIES = entries(10, [
  ["I454", "Feed Cake", "brick", ["g", "b", "G"], "Two feedings for a brood tank."],
]);

/** Port Remnant goods, four to a person, I565 upward; the number is the counter price. */
const PORT: readonly [ItemId, string, ShapeName, number, [string, string, string], string][] = [
  [
    "I565",
    "Seed Atlas",
    "note",
    6,
    ["g", "g", "G"],
    "A port keepsake that names an unfamiliar start.",
  ],
  [
    "I566",
    "Green Ribbon",
    "braid",
    11,
    ["g", "g", "G"],
    "A port keepsake that marks a favourite bed.",
  ],
  [
    "I567",
    "Pollen Print",
    "sheet",
    19,
    ["g", "g", "G"],
    "A port keepsake that sets this season's yields beside the last.",
  ],
  [
    "I568",
    "Roof Cutting",
    "leaf",
    24,
    ["g", "g", "G"],
    "A port keepsake that starts a vine of your own.",
  ],
  [
    "I569",
    "Ferry Pennant",
    "patch",
    6,
    ["O", "r", "o"],
    "A port keepsake that flags the dock you like.",
  ],
  [
    "I570",
    "Tide Card",
    "note",
    11,
    ["O", "r", "o"],
    "A port keepsake that pins down a sailing window.",
  ],
  [
    "I571",
    "Harbor Model",
    "box",
    19,
    ["O", "r", "o"],
    "A port keepsake that lets you plan a mooring.",
  ],
  [
    "I572",
    "Punched Transfer",
    "note",
    24,
    ["O", "r", "o"],
    "A port keepsake that buys a friend a crossing.",
  ],
  [
    "I573",
    "Room Sketch",
    "sheet",
    6,
    ["c", "C", "w"],
    "A port keepsake that shows a cabin before you change it.",
  ],
  [
    "I574",
    "Curtain Tie",
    "braid",
    11,
    ["c", "C", "w"],
    "A port keepsake that picks a pattern for a bit of privacy.",
  ],
  [
    "I575",
    "Patch Quilt",
    "patch",
    19,
    ["c", "C", "w"],
    "A port keepsake that keeps one shared memory on show.",
  ],
  [
    "I576",
    "Empty Pattern",
    "sheet",
    24,
    ["c", "C", "w"],
    "A port keepsake that waits for a new colour to be named.",
  ],
  [
    "I577",
    "Bolt Tray",
    "box",
    6,
    ["Y", "b", "y"],
    "A port keepsake that sorts a job list by metal.",
  ],
  [
    "I578",
    "Test Weight",
    "brick",
    11,
    ["Y", "b", "y"],
    "A port keepsake that steadies a gauge dial.",
  ],
  [
    "I579",
    "Crane Miniature",
    "prongs",
    19,
    ["Y", "b", "y"],
    "A port keepsake that walks a lift before you try it.",
  ],
  [
    "I580",
    "Handmade Grip",
    "roll",
    24,
    ["Y", "b", "y"],
    "A port keepsake that makes a favourite tool yours.",
  ],
  ["I581", "Index Leaf", "leaf", 6, ["S", "k", "t"], "A port keepsake that marks a public record."],
  [
    "I582",
    "Carbon Copy",
    "sheet",
    11,
    ["S", "k", "t"],
    "A port keepsake that copies a discovery note.",
  ],
  [
    "I583",
    "Shelf Label",
    "note",
    19,
    ["S", "k", "t"],
    "A port keepsake that names a shelf of the archive.",
  ],
  [
    "I584",
    "Visitors Book",
    "box",
    24,
    ["S", "k", "t"],
    "A port keepsake that collects the signatures of guests.",
  ],
  [
    "I585",
    "Market Spoon",
    "shaft",
    6,
    ["o", "O", "y"],
    "A port keepsake that measures two sizes of helping.",
  ],
  [
    "I586",
    "Spice Cone",
    "tuft",
    11,
    ["o", "O", "y"],
    "A port keepsake that renames the day's special.",
  ],
  [
    "I587",
    "Soup Tureen",
    "bowl",
    19,
    ["o", "O", "y"],
    "A port keepsake that serves a tasting for everyone.",
  ],
  [
    "I588",
    "Family Mold",
    "bowl",
    24,
    ["o", "O", "y"],
    "A port keepsake that presses a crest into a pie.",
  ],
  [
    "I589",
    "Field Glasses",
    "ring",
    6,
    ["y", "Y", "w"],
    "A port keepsake that watches a known migration.",
  ],
  [
    "I590",
    "Bird Guide",
    "note",
    11,
    ["y", "Y", "w"],
    "A port keepsake that tags a bird on the coast.",
  ],
  [
    "I591",
    "Reef Sketch",
    "sheet",
    19,
    ["y", "Y", "w"],
    "A port keepsake that marks a nursery to leave alone.",
  ],
  [
    "I592",
    "Counting Frame",
    "prongs",
    24,
    ["y", "Y", "w"],
    "A port keepsake that hosts a public count.",
  ],
  [
    "I593",
    "Receipt Pin",
    "prongs",
    6,
    ["c", "g", "w"],
    "A port keepsake that holds a standing order.",
  ],
  [
    "I594",
    "Price Wheel",
    "dial",
    11,
    ["c", "g", "w"],
    "A port keepsake that compares a season's prices.",
  ],
  [
    "I595",
    "Union Badge",
    "gem",
    19,
    ["c", "g", "w"],
    "A port keepsake that gets you into a public hearing.",
  ],
  ["I596", "Open Ledger", "box", 24, ["c", "g", "w"], "A port keepsake that shows what was given."],
  [
    "I597",
    "Paint Swatch",
    "chips",
    6,
    ["s", "S", "l"],
    "A port keepsake that tries a hull colour.",
  ],
  ["I598", "Stencil Pack", "sheet", 11, ["s", "S", "l"], "A port keepsake that numbers new bunks."],
  ["I599", "Mini Marquee", "patch", 19, ["s", "S", "l"], "A port keepsake that announces a play."],
  [
    "I600",
    "Lantern Frame",
    "lantern",
    24,
    ["s", "S", "l"],
    "A port keepsake that hangs a festival memory.",
  ],
];
const PORT_GOODS: ItemDefinition[] = PORT.map(([id, name, shape, value, colours, description]) => ({
  id,
  name,
  stackLimit: 5,
  bound: false,
  value,
  description,
  icon: paintIcon(shape, colours),
}));

export const ITEMS: readonly ItemDefinition[] = [
  ...HAND_MADE,
  ...MATERIALS,
  ...KITS,
  ...BUILDING,
  ...UTILITIES,
  ...SOURCE,
  ...REFINED,
  ...TOOLS,
  ...SUITS,
  ...FISH,
  ...TRACES,
  ...MACHINES,
  ...SEEDS,
  ...PRODUCE,
  ...DISH_ITEMS,
  ...SUPPLIES,
  ...PORT_GOODS,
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
