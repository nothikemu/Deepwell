/**
 * Port Remnant: the flooded rail terminus, its nine people and what they sell, ask and celebrate.
 * Names, roles and goods follow the production ledger; every spoken line is original.
 */
import type { DeckPlan } from "./deck";
import type { ItemId } from "./items";
import type { Look } from "./residents";

export const SEASONS = ["Thaw", "Glare", "Drift", "Frost"] as const;
export type Season = (typeof SEASONS)[number];
export const SEASON_DAYS = 14;
/** Days of each season when the market day shelf is out. */
export const MARKET_DAYS = [3, 10] as const;

export const seasonOf = (day: number): Season =>
  SEASONS[Math.floor((day - 1) / SEASON_DAYS) % SEASONS.length]!;
export const seasonDay = (day: number) => ((day - 1) % SEASON_DAYS) + 1;
export const yearOf = (day: number) => Math.floor((day - 1) / (SEASON_DAYS * 4)) + 1;

/** One way across, in calm water. */
export const CROSSING_MINUTES = 90;
/** The last boat home, and the morning one if you miss it. */
export const LAST_BOAT = 21 * 60;
export const FIRST_BOAT = 6 * 60;
/** When stalls pack up. */
export const MARKET_CLOSE = 18 * 60;

export type TownFloor = "roof" | "mezzanine" | "platform";

export const TOWN_DECK: DeckPlan = {
  width: 96,
  height: 40,
  seaLevelRow: 34,
  floors: [
    { id: "roof", name: "Seed roof", row: 16, from: 10, to: 32 },
    { id: "mezzanine", name: "Quiet mezzanine", row: 23, from: 34, to: 62 },
    { id: "platform", name: "Platforms", row: 30, from: 2, to: 93 },
  ],
  walls: [
    { column: 1, fromRow: 26, toRow: 30 },
    { column: 94, fromRow: 26, toRow: 30 },
  ],
  gates: [],
  ladders: [
    { id: "roof", column: 20, stations: [16, 30] },
    { id: "stair", column: 40, stations: [23, 30] },
    { id: "far", column: 58, stations: [23, 30] },
  ],
  fixtures: [
    { id: "boat.home", kind: "boat", column: 5, floorRow: 30 },
    { id: "sign.map", kind: "sign", column: 12, floorRow: 30 },
    { id: "shed", kind: "shed", column: 16, floorRow: 30 },
    { id: "board.requests", kind: "board", column: 36, floorRow: 30 },
    { id: "board.ledger", kind: "ledger", column: 38, floorRow: 30 },
    { id: "festival", kind: "festival", column: 52, floorRow: 30 },
  ],
  spawn: { column: 7, floorRow: 30 },
  crate: [],
};

/** Where the watchkeeper steps off the boat, and back onto it at the rig. */
export const RIG_LANDING = { column: 84, floorRow: 36 };

export type PersonId = "tavi" | "luz" | "oona" | "dax" | "pell" | "etta" | "jun" | "vera" | "sol";

export interface Stop {
  from: number;
  to: number;
  column: number;
  floorRow: number;
  doing: string;
}

export interface Scene {
  /** Hearts needed. */
  hearts: 2 | 5;
  lines: string[];
  choice: { prompt: string; options: readonly { id: string; label: string; reply: string }[] };
}

export interface PersonSpec {
  id: PersonId;
  name: string;
  role: string;
  look: Look;
  day: readonly Stop[];
  /** Four goods: always, after noon, market days, after the second scene. */
  goods: readonly [ItemId, ItemId, ItemId, ItemId];
  /** A present they are glad of. */
  likes: ItemId;
  greeting: readonly [morning: string, later: string];
  idle: readonly string[];
  scenes: readonly [Scene, Scene];
  /** What happens between you once eight hearts are reached. */
  bond: string;
}

const stop = (from: number, to: number, column: number, floorRow: number, doing: string): Stop => ({
  from: from * 60,
  to: to * 60,
  column,
  floorRow,
  doing,
});

const look = (
  coat: number,
  trousers: number,
  hat: number,
  band: number,
  hair: number,
  skin: number,
  scarf: number,
): Look => ({ coat, trousers, hat, band, hair, skin, scarf });

export const PEOPLE: readonly PersonSpec[] = [
  {
    id: "tavi",
    name: "Tavi",
    role: "Ferry dispatcher",
    look: look(0x2f5d77, 0x2b343c, 0x394a55, 0xf7bf4e, 0x2a201c, 0xc98a5a, 0xf4ebd0),
    day: [
      stop(5, 12, 9, 30, "At the sailing board"),
      stop(12, 13, 14, 30, "Lunch on the steps"),
      stop(13, 21, 9, 30, "At the sailing board"),
    ],
    goods: ["I569", "I570", "I571", "I572"],
    likes: "I266",
    greeting: ["Morning boat's in. Mind the third board.", "Back again. The sea let you, then."],
    idle: ["That plank creaks in E flat.", "Two sailings, one dog, no complaints."],
    scenes: [
      {
        hearts: 2,
        lines: [
          "One name on the old manifest never stepped off. Pim. No surname.",
          "I asked around. Pim was a dog. Held a ticket, apparently.",
          "If I strike it, the count's right. If I keep it, the count's kind.",
        ],
        choice: {
          prompt: "What goes in the book?",
          options: [
            {
              id: "keep",
              label: "Keep Pim, note it's a dog",
              reply: "A footnote for a good passenger. I like that.",
            },
            {
              id: "annex",
              label: "Give Pim a page of their own",
              reply: "A second ledger, for anyone who rode on trust.",
            },
          ],
        },
      },
      {
        hearts: 5,
        lines: [
          "The old ramp beats half my passengers. Wheels, knees, the lot.",
          "I've chalked a longer way round by the tracks.",
          "Walk it with me and say honestly where it bites.",
        ],
        choice: {
          prompt: "The bend by the pillar is tight.",
          options: [
            {
              id: "widen",
              label: "Widen it, lose a stall",
              reply: "Vera will sulk. Everyone else gets home.",
            },
            {
              id: "rail",
              label: "Fit a rail and a rest spot",
              reply: "A seat halfway. People will use it to gossip.",
            },
          ],
        },
      },
    ],
    bond: "Tavi puts on a quiet afternoon sailing out to Station Six.",
  },
  {
    id: "luz",
    name: "Luz",
    role: "Seed keeper",
    look: look(0x4f8360, 0x394a55, 0xc9ad7a, 0x4f8360, 0x522e32, 0xe0b48c, 0xd68c40),
    day: [stop(7, 12, 24, 16, "Among the roof pots"), stop(12, 18, 48, 30, "At the seed counter")],
    goods: ["I565", "I566", "I567", "I568"],
    likes: "I272",
    greeting: [
      "Watch your feet, those are radishes.",
      "Afternoon. The starts in the shade are cheaper.",
    ],
    idle: ["Everything here was rescued from somebody's windowsill.", "Water early or not at all."],
    scenes: [
      {
        hearts: 2,
        lines: [
          "The big vine everyone bows to? I grew it from a lunch I threw out.",
          "They've been leaving it ribbons for three years.",
          "I don't know whether to laugh or take it down.",
        ],
        choice: {
          prompt: "Who should hear the truth?",
          options: [
            {
              id: "record",
              label: "Write it down plainly",
              reply: "In the seed atlas, then. Accidents count.",
            },
            {
              id: "gardener",
              label: "Let you tell it first",
              reply: "Over tea. With the lunch box as evidence.",
            },
          ],
        },
      },
      {
        hearts: 5,
        lines: [
          "I want a second vine, where someone working nights can see it.",
          "The night crew never get to admire anything in daylight.",
          "There's a spot by the pumps, or one by your boat.",
        ],
        choice: {
          prompt: "Where does it go?",
          options: [
            {
              id: "pumps",
              label: "By the night pumps",
              reply: "They'll argue over who waters it. Good.",
            },
            {
              id: "boat",
              label: "By the landing",
              reply: "Then you carry the first cutting home.",
            },
          ],
        },
      },
    ],
    bond: "Luz and the rig start swapping cuttings by the boat.",
  },
  {
    id: "oona",
    name: "Oona",
    role: "Tailor",
    look: look(0x8b4a62, 0x394a55, 0x8b4a62, 0xf4ebd0, 0x8c8a6e, 0xc98a5a, 0x73e0d4),
    day: [stop(9, 18, 32, 30, "Cutting cloth under the clock")],
    goods: ["I573", "I574", "I575", "I576"],
    likes: "I271",
    greeting: ["Hold still a moment. No, you're fine.", "Your left pocket's working loose."],
    idle: [
      "A good pocket changes what you bother bringing home.",
      "I measure by the old track marks. They don't stretch.",
    ],
    scenes: [
      {
        hearts: 2,
        lines: [
          "Two coats. One borrowed, one a customer's. Near enough twins.",
          "Somebody's going to freeze in the wrong one.",
          "You've a diver's eye. Look at the hems.",
        ],
        choice: {
          prompt: "Which tells them apart?",
          options: [
            {
              id: "salt",
              label: "The salt stain at the cuff",
              reply: "Sea water. That's the borrowed one. Sharp.",
            },
            {
              id: "button",
              label: "The mismatched button",
              reply: "I sewed that. So it's the customer's. Good.",
            },
          ],
        },
      },
      {
        hearts: 5,
        lines: [
          "Someone's grandmother's coat. The elbow's gone clean through.",
          "I can patch it loud and proud, or hide the work in the lining.",
          "I'll ask them, but I want to hear what you'd do.",
        ],
        choice: {
          prompt: "A visible patch, or a quiet one?",
          options: [
            {
              id: "show",
              label: "Let the repair show",
              reply: "Then it has two histories. I'll ask.",
            },
            {
              id: "hide",
              label: "Keep it quiet",
              reply: "Some memories don't want seams on show. I'll ask.",
            },
          ],
        },
      },
    ],
    bond: "Oona makes the crew a shared patch, stitched a little differently for each.",
  },
  {
    id: "dax",
    name: "Dax",
    role: "Crane operator",
    look: look(0xb8862c, 0x2b343c, 0xc44757, 0x17212b, 0x17212b, 0x8a5a3c, 0x394a55),
    day: [
      stop(7, 12, 28, 30, "Mending tackle by the crane"),
      stop(12, 17, 56, 30, "Teaching at the public bench"),
    ],
    goods: ["I577", "I578", "I579", "I580"],
    likes: "I113",
    greeting: ["Mind the slack. It's rarely slack.", "Good, a pair of hands. Don't use them yet."],
    idle: [
      "My first crane could lift an entire argument.",
      "A shackle's only as honest as its pin.",
    ],
    scenes: [
      {
        hearts: 2,
        lines: [
          "My demo failed in front of everyone. Winch never turned.",
          "Because the trainee stopped it. The mount was cracked. She was right.",
          "Now the crowd wants to know why it was late.",
        ],
        choice: {
          prompt: "Who explains the delay?",
          options: [
            {
              id: "her",
              label: "She should, it was her catch",
              reply: "Credit where it belongs. She'll go red.",
            },
            {
              id: "me",
              label: "You should, you set it up",
              reply: "Aye. My crack, my speech. Then her applause.",
            },
          ],
        },
      },
      {
        hearts: 5,
        lines: [
          "I want her running a public load test.",
          "If she fumbles, they'll remember. If I hover, they'll remember that.",
          "Where do I stand?",
        ],
        choice: {
          prompt: "Where should Dax stand?",
          options: [
            {
              id: "side",
              label: "Beside her, silent",
              reply: "Hands in pockets. Hardest job I'll ever do.",
            },
            { id: "crowd", label: "In the crowd", reply: "Clapping like a stranger. Right." },
          ],
        },
      },
    ],
    bond: "Dax visits the rig workshop and leaves a safer way to rig heavy loads.",
  },
  {
    id: "pell",
    name: "Pell",
    role: "Archivist",
    look: look(0x394a55, 0x2b343c, 0x17212b, 0x8c8a6e, 0xb9b5a1, 0xe0b48c, 0x8b4a62),
    day: [stop(12, 22, 50, 23, "Among the files")],
    goods: ["I581", "I582", "I583", "I584"],
    likes: "I485",
    greeting: [
      "We don't open till noon. You're early by being here.",
      "Sit, if you like. The empty chair is for someone else.",
    ],
    idle: [
      "I can find the paper. The truth takes longer.",
      "Half these files disagree with the other half.",
    ],
    scenes: [
      {
        hearts: 2,
        lines: [
          "A correction, unsigned, pencilled into the evacuation list.",
          "It moves one family to a different address.",
          "I can trace the hand. I won't publish where they live.",
        ],
        choice: {
          prompt: "How should the file be marked?",
          options: [
            {
              id: "flag",
              label: "Flag it as disputed",
              reply: "Honest and short. I'll keep the address shut.",
            },
            {
              id: "ask",
              label: "Find the family and ask",
              reply: "Slower. Better. I'll write to them.",
            },
          ],
        },
      },
      {
        hearts: 5,
        lines: [
          "The exhibit goes up next month. The flood, as people tell it.",
          "Some of what they tell never happened that way.",
          "Their memory is still true about something.",
        ],
        choice: {
          prompt: "How should the cards read?",
          options: [
            {
              id: "two",
              label: "Two colours: told and checked",
              reply: "Both on the wall, neither shouting.",
            },
            {
              id: "notes",
              label: "Stories first, notes beneath",
              reply: "Let people speak before the footnote does.",
            },
          ],
        },
      },
    ],
    bond: "Pell's visitor book starts taking accounts from your crew.",
  },
  {
    id: "etta",
    name: "Etta",
    role: "Kitchen steward",
    look: look(0xf4ebd0, 0x522e32, 0xf4ebd0, 0xc44757, 0x78462c, 0x8a5a3c, 0xd68c40),
    day: [
      stop(10, 18, 70, 30, "Over the long pots"),
      stop(18, 20, 6, 30, "Leaving a bowl on the pier"),
    ],
    goods: ["I585", "I586", "I587", "I588"],
    likes: "I269",
    greeting: ["Sit. Eat. Talk after.", "You're thin. That's not a greeting, it's a diagnosis."],
    idle: [
      "The small ladle is for people who plan to come back.",
      "Nobody leaves hungry. Some leave complaining.",
    ],
    scenes: [
      {
        hearts: 2,
        lines: [
          "Found the old station soup. Serves three hundred.",
          "There are not three hundred of us.",
          "Scale it, or ring every bell we've got?",
        ],
        choice: {
          prompt: "What do we do with it?",
          options: [
            {
              id: "scale",
              label: "Cut it down to size",
              reply: "A twelfth of a turnip. Precise. Fine.",
            },
            {
              id: "invite",
              label: "Invite the whole market",
              reply: "Then you're washing three hundred bowls.",
            },
          ],
        },
      },
      {
        hearts: 5,
        lines: [
          "I want one meal with nobody hosting it.",
          "Everyone brings, everyone serves, nobody thanks me.",
          "I don't know if I can stand not being thanked.",
        ],
        choice: {
          prompt: "Will you help serve?",
          options: [
            {
              id: "ladle",
              label: "I'll take the small ladle",
              reply: "Then you're coming back. Noted.",
            },
            { id: "wash", label: "I'll do the washing", reply: "A hero. Unsung, soapy." },
          ],
        },
      },
    ],
    bond: "Etta's kitchen and yours trade a seasonal special.",
  },
  {
    id: "jun",
    name: "Jun",
    role: "Habitat observer",
    look: look(0x6b7a3c, 0x394a55, 0x6b7a3c, 0xc9ad7a, 0x2a201c, 0xc98a5a, 0x518399),
    day: [
      stop(6, 10, 84, 30, "Walking the low tracks"),
      stop(10, 18, 76, 30, "Sketching under the eaves"),
    ],
    goods: ["I589", "I590", "I591", "I592"],
    likes: "I296",
    greeting: ["Shh. Watch the gap between the rails.", "You missed a heron. It didn't miss you."],
    idle: [
      "Stand here long enough and the weeds introduce everybody.",
      "Twelve kinds of moss on one sleeper.",
    ],
    scenes: [
      {
        hearts: 2,
        lines: [
          "I logged a rare reef fish yesterday. Bright orange.",
          "It was a sweet wrapper. On a perfectly ordinary mullet.",
          "Do I strike it, or keep it as a warning?",
        ],
        choice: {
          prompt: "What goes in the survey?",
          options: [
            {
              id: "strike",
              label: "Correct it openly",
              reply: "Ordinary mullet, extraordinary litter.",
            },
            {
              id: "both",
              label: "Keep the wrapper taped in",
              reply: "A lesson page. Students will love it.",
            },
          ],
        },
      },
      {
        hearts: 5,
        lines: [
          "There's a nursery under the east piers. Small fry everywhere.",
          "If I mark it, people will go. If I don't, someone may dredge it.",
          "Tell me how to protect a place nobody should find.",
        ],
        choice: {
          prompt: "How do you guard it?",
          options: [
            {
              id: "zone",
              label: "Close a wide area, no map",
              reply: "Blunt and safe. Vera will grumble.",
            },
            {
              id: "keepers",
              label: "Tell only the ferry crews",
              reply: "People who pass every day. Good keepers.",
            },
          ],
        },
      },
    ],
    bond: "The ferry takes a quiet line past the nursery, for anyone who wants to look.",
  },
  {
    id: "vera",
    name: "Vera",
    role: "Market clerk",
    look: look(0x2b343c, 0x17212b, 0x2b343c, 0xf7bf4e, 0x522e32, 0xc98a5a, 0x399a8a),
    day: [stop(6, 17, 44, 30, "Chalking prices"), stop(17, 20, 56, 23, "Reading in the gallery")],
    goods: ["I593", "I594", "I595", "I596"],
    likes: "I264",
    greeting: [
      "Prices are up on the board. They don't argue.",
      "I can show you who paid. Who carried it is another question.",
    ],
    idle: [
      "Every chit goes somewhere. I like to know where.",
      "A favour is not a debt until somebody writes it down.",
    ],
    scenes: [
      {
        hearts: 2,
        lines: [
          "A shared invoice, four names on it, one crate short.",
          "Someone delivered and never got written down.",
          "Help me find the gap.",
        ],
        choice: {
          prompt: "Who was missed?",
          options: [
            {
              id: "boat",
              label: "Ask the night boat crew",
              reply: "Of course. They carried it in the dark.",
            },
            {
              id: "kids",
              label: "Ask the children on the ramp",
              reply: "Children remember crates. Good thinking.",
            },
          ],
        },
      },
      {
        hearts: 5,
        lines: [
          "Loading time goes unpaid every week.",
          "Put a price on it and helping becomes a bill.",
          "Don't, and the same three backs do all of it.",
        ],
        choice: {
          prompt: "How should it be written?",
          options: [
            {
              id: "credit",
              label: "Note it as thanks, not money",
              reply: "A column with no sum. I can live with that.",
            },
            {
              id: "rota",
              label: "A rota everyone signs",
              reply: "Fair turns. No debts. Very tidy.",
            },
          ],
        },
      },
    ],
    bond: "Vera opens a public ledger for donated labour.",
  },
  {
    id: "sol",
    name: "Sol",
    role: "Scene painter",
    look: look(0xc4604a, 0x394a55, 0x17212b, 0xc4604a, 0x17212b, 0x8a5a3c, 0xf4ebd0),
    day: [
      stop(11, 14, 62, 30, "Painting signs indoors"),
      stop(17, 20, 89, 30, "Squinting from the far dock"),
    ],
    goods: ["I597", "I598", "I599", "I600"],
    likes: "I269",
    greeting: [
      "Don't touch the blue. It's thinking.",
      "Step back another boat length. Now what does it say?",
    ],
    idle: [
      "If they can't read it from the water, it isn't a sign.",
      "The old platform numbers are tide heights now. I repaint them.",
    ],
    scenes: [
      {
        hearts: 2,
        lines: [
          "My new ferry sign is the best thing I've made.",
          "Nobody can read it. Not one person.",
          "Is it worse to be dull or to be lost at sea?",
        ],
        choice: {
          prompt: "Bolder, or prettier?",
          options: [
            {
              id: "bold",
              label: "Make the letters shout",
              reply: "Black on yellow. It hurts. It works.",
            },
            {
              id: "keep",
              label: "Keep it, add a plain board",
              reply: "Art above, instructions below. Compromise.",
            },
          ],
        },
      },
      {
        hearts: 5,
        lines: [
          "A mural on the north wall, with a piece missing.",
          "The missing part only shows in the water below.",
          "What should the reflection finish?",
        ],
        choice: {
          prompt: "What appears in the water?",
          options: [
            { id: "window", label: "A lit window", reply: "Someone home. Yes." },
            { id: "boat", label: "A boat coming in", reply: "Someone nearly home. Better." },
          ],
        },
      },
    ],
    bond: "Sol paints your station into the mural.",
  },
];

export const personSpec = (id: PersonId) => PEOPLE.find((p) => p.id === id)!;

export type RequestKind = "delivery" | "survey" | "visit" | "repair" | "communal";

export interface RequestSpec {
  id: string;
  issuer: PersonId;
  kind: RequestKind;
  title: string;
  reason: string;
  /** Items handed over, for delivery, repair and communal requests. */
  need?: { items: readonly ItemId[]; count: number };
  /** Species that must be in the journal, for a survey. */
  species?: number;
  /** Days after accepting before it lapses; 0 lasts the season. */
  days: number;
  chits: number;
  done: string;
}

/** Any food grown or netted. */
export const PRODUCE_IDS: readonly ItemId[] = Array.from(
  { length: 30 },
  (_, i): ItemId => `I${265 + i}`,
);

export const REQUESTS: readonly RequestSpec[] = [
  {
    id: "supper",
    issuer: "etta",
    kind: "delivery",
    title: "Supper for the night crew",
    reason: "Three lots of window peas, before the stalls close in two days.",
    need: { items: ["I265"], count: 3 },
    days: 2,
    chits: 18,
    done: "The night crew ate well. Etta says so loudly.",
  },
  {
    id: "survey",
    issuer: "jun",
    kind: "survey",
    title: "Who lives under the rig",
    reason: "Note four kinds of fish in your journal, from anywhere below.",
    species: 4,
    days: 0,
    chits: 20,
    done: "Jun copies your notes into the survey, spelling and all.",
  },
  {
    id: "view",
    issuer: "tavi",
    kind: "visit",
    title: "The dry route",
    reason: "Walk to the far observation deck and tell Tavi if a chair could get there dry.",
    days: 0,
    chits: 10,
    done: "Tavi chalks your route on the board.",
  },
  {
    id: "lamp",
    issuer: "dax",
    kind: "repair",
    title: "The pier lamp",
    reason: "The pier lamp's lead has rotted. Bring a braided lead and fit it by the shed.",
    need: { items: ["I062"], count: 1 },
    days: 0,
    chits: 16,
    done: "The pier lamp comes back on. Dax pretends not to be pleased.",
  },
  {
    id: "stores",
    issuer: "vera",
    kind: "communal",
    title: "A shelf for the winter",
    reason: "Five lots of any produce for the public store. Part shares are welcome.",
    need: { items: PRODUCE_IDS, count: 5 },
    days: 0,
    chits: 6,
    done: "Your name goes on the store shelf in chalk.",
  },
];

export interface Festival {
  season: Season;
  day: number;
  name: string;
  ask: string;
  /** What you hand over, if anything. */
  gift: "seed" | "food" | "none";
  thanks: string;
}

export const FESTIVALS: readonly Festival[] = [
  {
    season: "Thaw",
    day: 11,
    name: "Open Windows",
    ask: "Plant something in a public pot.",
    gift: "seed",
    thanks: "Water starts down the old tracks. Someone draws a room they remember.",
  },
  {
    season: "Glare",
    day: 12,
    name: "Long Table",
    ask: "Carry a dish to the floating tables.",
    gift: "food",
    thanks: "The tables drift. Whoever washes up is declared the winner.",
  },
  {
    season: "Drift",
    day: 9,
    name: "Return Mail",
    ask: "Help sort the returned envelopes.",
    gift: "none",
    thanks: "Some letters find their senders. Blank flags go up for the rest.",
  },
  {
    season: "Frost",
    day: 13,
    name: "One Lit Window",
    ask: "Hold the borrowed reflector for the relay.",
    gift: "none",
    thanks: "Light answers light across the water, dark gaps and all.",
  },
];
