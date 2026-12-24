/**
 * Who lives aboard: shifts, beds, habits and what they say. Names and roles follow the production
 * brief; every line is written for this project.
 */

export type ResidentId = "mara" | "ivo" | "kit" | "sal" | "noor";

/** Work the player can rank. "anchor" is each person's own craft. */
export type JobKind = "cook" | "tend" | "tank" | "repair" | "power" | "anchor";

export const JOBS: readonly { id: JobKind; label: string }[] = [
  { id: "cook", label: "Cooking" },
  { id: "tend", label: "Grow beds" },
  { id: "tank", label: "Brood tank" },
  { id: "repair", label: "Work orders" },
  { id: "power", label: "Pedalling" },
  { id: "anchor", label: "Own work" },
];

export interface Spot {
  /** Cell column, possibly fractional, and the floor row stood on. */
  column: number;
  floorRow: number;
}

export interface Bed {
  id: string;
  spot: Spot;
  /** Bunk level: 0 lower, 1 upper. */
  level: 0 | 1;
}

export const BEDS: readonly Bed[] = [
  { id: "a-low", spot: { column: 19.9, floorRow: 23 }, level: 0 },
  { id: "a-high", spot: { column: 19.9, floorRow: 23 }, level: 1 },
  { id: "b-low", spot: { column: 75.6, floorRow: 23 }, level: 0 },
  { id: "b-high", spot: { column: 75.6, floorRow: 23 }, level: 1 },
  { id: "c-low", spot: { column: 50.6, floorRow: 23 }, level: 0 },
  { id: "c-high", spot: { column: 50.6, floorRow: 23 }, level: 1 },
];

/** Seats along the mess table. */
export const SEATS: readonly Spot[] = [53.2, 54.3, 55.6, 56.7, 57.6].map((column) => ({
  column,
  floorRow: 23,
}));

export type LineContext =
  | "wake"
  | "greet"
  | "work"
  | "meal"
  | "cold"
  | "idle"
  | "power"
  | "wet"
  | "air"
  | "dark"
  | "hungry"
  | "tired"
  | "stuck"
  | "diverOut"
  | "diverHome"
  | "rest"
  | "chat";

export interface Habit {
  /** Minute of the day, and how long. */
  minute: number;
  duration: number;
  label: string;
  spot: Spot;
}

/** The colours that make a figure someone. */
export interface Look {
  coat: number;
  trousers: number;
  hat: number;
  band: number;
  hair: number;
  skin: number;
  scarf: number;
}

export interface ResidentSpec {
  id: ResidentId;
  name: string;
  role: string;
  bed: string;
  /** Work hours and sleep hours as minutes of the day. Sleep may wrap midnight. */
  shift: readonly [number, number];
  sleep: readonly [number, number];
  lunch: number;
  anchor: { label: string; spot: Spot };
  habit: Habit;
  fallback: { label: string; spot: Spot };
  /** The small thing done when there is nothing else to do. */
  quiet: string;
  skill: Partial<Record<JobKind, number>>;
  look: Look;
  lines: Partial<Record<LineContext, readonly string[]>>;
}

const at = (column: number, floorRow: number): Spot => ({ column, floorRow });
const hm = (h: number, m = 0) => h * 60 + m;

export const RESIDENTS: readonly ResidentSpec[] = [
  {
    id: "mara",
    name: "Mara",
    role: "Maintenance chief",
    bed: "c-low",
    shift: [hm(6), hm(14)],
    sleep: [hm(21, 30), hm(5, 30)],
    lunch: hm(12),
    anchor: { label: "Checking stock at the bench", spot: at(46, 30) },
    habit: { minute: hm(16), duration: 60, label: "Drawing at the window", spot: at(32.5, 23) },
    fallback: { label: "Going through isolated stock", spot: at(48, 30) },
    quiet: "Sharpening a chipped pencil",
    skill: { repair: 3, power: 2, anchor: 2 },
    look: {
      coat: 0xa9523c,
      trousers: 0x3a3f46,
      hat: 0x394a55,
      band: 0xd68c40,
      hair: 0x5a4636,
      skin: 0xd9a27a,
      scarf: 0x73808a,
    },
    lines: {
      wake: ["Up. What broke in the night?", "Kettle first. Then the list."],
      greet: [
        "Got a minute? Hold this end.",
        "Good, hands. I need hands.",
        "Morning. Mind the swarf.",
      ],
      work: [
        "Measure it twice. I can wait.",
        "Someone overtightened this. Me, probably.",
        "Good threads. Rare, these days.",
      ],
      meal: ["Sit. The bolts aren't going anywhere.", "Beats eating out of the tin."],
      cold: ["Cold lunch. I've had colder."],
      idle: ["That bracket was crooked before any of us.", "I keep hearing the crane settle."],
      power: ["Bus is dead. Trace from the bank, outward.", "No current. Don't guess, look."],
      wet: ["Water where water shouldn't be."],
      air: ["My head's thick. This room wants air."],
      dark: ["Can't read a rule in this. Lamp, someone."],
      hungry: ["I'd trade a good spanner for lunch."],
      tired: ["If I drop things, that's why."],
      stuck: ["Can't get to it from here. Clear me a way."],
      diverOut: ["Come back with all your clips."],
      diverHome: ["Let's see what you dragged up.", "Dry off. Then show me the iron."],
      rest: ["Tools home. Me next."],
      chat: ["You still owe me a washer.", "I drew the gantry again. Better, this time."],
    },
  },
  {
    id: "ivo",
    name: "Ivo",
    role: "Salvage diver",
    bed: "b-low",
    shift: [hm(7), hm(15)],
    sleep: [hm(22), hm(6)],
    lunch: hm(12),
    anchor: { label: "Charting from the landing", spot: at(76, 36) },
    habit: { minute: hm(17), duration: 60, label: "Working rope", spot: at(73, 36) },
    fallback: { label: "Charting a known route", spot: at(52, 23) },
    quiet: "Knotting a loose cord",
    skill: { tank: 3, repair: 2, anchor: 2 },
    look: {
      coat: 0x2f6f6a,
      trousers: 0x23303a,
      hat: 0x522e32,
      band: 0x73e0d4,
      hair: 0x1f1a18,
      skin: 0xa8714f,
      scarf: 0x214365,
    },
    lines: {
      wake: ["Tide's turned. So have I.", "Slack water at noon, near enough."],
      greet: [
        "Walk out to the landing with me.",
        "You're up. Water's quiet.",
        "Morning from below.",
      ],
      work: ["Left of the leg, then down. You'll see it.", "I'm drawing the bit nobody drew."],
      meal: ["Hot food. Down there I forget it exists.", "Pass it along before it's gone."],
      cold: ["Raw will do. I've had worse with more salt."],
      idle: ["Hear that? The deep leg knocks.", "Weather coming in from the west side."],
      power: ["Lamps out. Stay where you are a moment."],
      wet: ["That's not spray. That's a leak."],
      air: ["Air like a bilge locker in here."],
      dark: ["Dark's fine under water. Not up here."],
      hungry: ["Stomach's louder than the pump."],
      tired: ["I'd dive badly today. So I won't."],
      stuck: ["No way through. I'll chart round it."],
      diverOut: [
        "Watch your line. Count your anchors.",
        "If it looks like a shortcut, look twice.",
      ],
      diverHome: ["Back with your fingers. Good.", "Tell me what it sounded like."],
      rest: ["That's the chart done for today."],
      chat: [
        "Someone named that ledge once. I'll find out who.",
        "Show me where you turned round.",
      ],
    },
  },
  {
    id: "kit",
    name: "Kit",
    role: "Cook and grower",
    bed: "a-low",
    shift: [hm(5), hm(13)],
    sleep: [hm(20, 30), hm(4, 30)],
    lunch: hm(12, 30),
    anchor: { label: "Keeping the range", spot: at(66.5, 23) },
    habit: { minute: hm(15), duration: 45, label: "Setting a tasting tray", spot: at(57.6, 23) },
    fallback: { label: "Planning a cold menu", spot: at(64, 23) },
    quiet: "Peeling the label off a jar",
    skill: { cook: 3, tend: 3, tank: 1 },
    look: {
      coat: 0x4f8360,
      trousers: 0x5a4636,
      hat: 0xf4ebd0,
      band: 0xc44757,
      hair: 0x8a3a24,
      skin: 0xf0c4a0,
      scarf: 0xd68c40,
    },
    lines: {
      wake: ["First one up makes the porridge. Guess who.", "Morning, beds. Did you drink?"],
      greet: [
        "Bowl? There's a bowl with your name on. Roughly.",
        "You look like toast would help.",
        "Careful, the pan's hot.",
      ],
      work: [
        "Radish wants water. Radish always wants water.",
        "Two more minutes. Don't lift the lid.",
      ],
      meal: [
        "Eat it while it's still pretending to be fresh.",
        "Seconds are a rumour, but hope is free.",
      ],
      cold: ["Cold plate today. I'll make it up to you."],
      idle: ["This jar said pickles. It was lying.", "If the basil goes, I go."],
      power: ["Range is dead. Raw night it is."],
      wet: ["That puddle is not soup."],
      air: ["Nothing tastes right in stale air."],
      dark: ["I can't chop what I can't see."],
      hungry: ["I cook all day and forget to eat. Classic."],
      tired: ["I salted the salt. Time to sit."],
      stuck: ["I can't get to my own range. Rude."],
      diverOut: ["Back before the pot cools, please."],
      diverHome: [
        "You smell like the sea. Wash, then eat.",
        "Anything edible in that pack? No? Fine.",
      ],
      rest: ["Lids on. Fires off. Done."],
      chat: ["Who finished the onions?", "I'm writing the menu up. Properly, this time."],
    },
  },
  {
    id: "sal",
    name: "Sal",
    role: "Medic and watch planner",
    bed: "c-high",
    shift: [hm(11), hm(19)],
    sleep: [hm(23), hm(7)],
    lunch: hm(12),
    anchor: { label: "Looking over the bunks", spot: at(30, 23) },
    habit: { minute: hm(9), duration: 60, label: "Sorting odd buttons", spot: at(28.6, 23) },
    fallback: { label: "Checking the occupied rooms", spot: at(45, 23) },
    quiet: "Folding the corner of the rota",
    skill: { tend: 2, cook: 1, anchor: 3 },
    look: {
      coat: 0x7a5f8e,
      trousers: 0x3b3b45,
      hat: 0x522e32,
      band: 0xb9b5a1,
      hair: 0x2b2026,
      skin: 0x8a5a3a,
      scarf: 0xa6c680,
    },
    lines: {
      wake: ["Who slept? Honest answers only."],
      greet: [
        "Sit if you like. No agenda.",
        "How did you sleep, really?",
        "The kettle's warm, if that helps.",
      ],
      work: [
        "I moved your watch. Tell me if that's wrong.",
        "Ten minutes off your feet. Doctor's orders, roughly.",
      ],
      meal: [
        "Everyone at one table. That's the medicine.",
        "Good. Someone cooked and someone came.",
      ],
      cold: ["Cold food, warm company. It counts."],
      idle: [
        "This button has three holes. Who makes three?",
        "Quiet isn't a gap to fill. I'm learning.",
      ],
      power: ["Stay put, feel for the rail."],
      wet: ["Wet floor. Slow feet, please."],
      air: ["Headaches next, if nobody opens that room."],
      dark: ["Lights, before someone meets a ladder wrong."],
      hungry: ["I'm prescribing myself lunch."],
      tired: ["I'd tell you to rest. So I will."],
      stuck: ["I can't reach the far rooms. Someone should."],
      diverOut: ["Come back bored. Bored is good."],
      diverHome: ["Hands out. Any cuts? No? Good.", "Dry clothes first. Stories after."],
      rest: ["My own quiet hour. It's on the board."],
      chat: [
        "You look like you've been carrying something.",
        "Nobody's asked you to rest today, have they?",
      ],
    },
  },
  {
    id: "noor",
    name: "Noor",
    role: "Radio keeper",
    bed: "b-high",
    shift: [hm(14), hm(22)],
    sleep: [hm(23, 30), hm(7, 30)],
    lunch: hm(12, 30),
    anchor: { label: "Listening at the radio", spot: at(41, 23) },
    habit: { minute: hm(12), duration: 30, label: "Writing letters", spot: at(52.5, 23) },
    fallback: { label: "Writing up saved signals", spot: at(40.5, 23) },
    quiet: "Tapping a rhythm on the casing",
    skill: { power: 1, cook: 1, tank: 1, anchor: 3 },
    look: {
      coat: 0x214365,
      trousers: 0x17212b,
      hat: 0x394a55,
      band: 0xf7bf4e,
      hair: 0x1a1410,
      skin: 0xc88a5e,
      scarf: 0xf4ebd0,
    },
    lines: {
      wake: ["Static, then you. A decent start."],
      greet: [
        "Coming through clear. What's up?",
        "News from the coast, such as it is.",
        "You first. I've talked all night.",
      ],
      work: ["Three short, one long. Somebody's polite.", "I'll write it down before it fades."],
      meal: ["Say something worth writing down.", "Pass the bread and a rumour."],
      cold: ["A cold plate has no plot. Still."],
      idle: ["The wind is saying 'gale' in three dialects.", "Someone's humming on the low band."],
      power: ["Radio's gone quiet. I don't like it."],
      wet: ["Keep the water off the dial, please."],
      air: ["I'm yawning between words. Air, please."],
      dark: ["Can't see my own handwriting."],
      hungry: ["I forgot lunch again. Lunch noticed."],
      tired: ["I'm hearing voices that aren't there. Bed."],
      stuck: ["Path's shut. I'll work from the notes."],
      diverOut: ["If you hear knocking, note the count."],
      diverHome: ["Tell it slowly. I'm taking it down.", "You're back on air."],
      rest: ["Signing off. Mostly."],
      chat: ["I got a new word for drizzle today.", "Would you mind if I kept that story?"],
    },
  },
];

export const residentSpec = (id: ResidentId): ResidentSpec => RESIDENTS.find((r) => r.id === id)!;

/** Bean does not talk: these are things you notice. */
export const CAT_MOMENTS: Readonly<
  Record<"nap" | "walk" | "pet" | "wait" | "meal" | "air", readonly string[]>
> = {
  nap: ["Bean folds into a warm corner.", "A paw twitches, chasing something."],
  walk: ["Bean picks a route with no puddles.", "A tail passes by at ankle height."],
  pet: [
    "Bean leans into your hand, then thinks better of it.",
    "A slow blink. You have been noticed.",
    "Bean allows exactly three strokes.",
  ],
  wait: ["Bean sits by the landing, watching the water."],
  meal: ["Bean waits beside the table without looking at anyone."],
  air: ["Bean sneezes and leaves the room."],
};

/** Where the cat likes to sleep, warmest first. */
export const NAP_SPOTS: readonly { label: string; spot: Spot }[] = [
  { label: "by the range", spot: at(68.2, 23) },
  { label: "under the mess lamp", spot: at(44.8, 23) },
  { label: "beside the kiln", spot: at(75, 16) },
  { label: "near the radio", spot: at(42.2, 23) },
  { label: "on a bunk ladder", spot: at(21.9, 23) },
];

/** DOREEN reports only what a sensor could know. */
export const DOREEN_LINES = {
  dawn: "Morning ledger opened. Station Six is occupied.",
  power: "Storage below one fifth. Someone should pedal.",
  air: "Air in one room is poor. Readings logged.",
  dry: "A grow bed has had no water today.",
  hungryTank: "The brood tank feed is running out.",
  fullTank: "The brood tank is at capacity. Breeding paused.",
  noFood: "The counter is empty at a meal time.",
  noRoute: "A route is blocked. One watchkeeper is waiting.",
  spoiled: "Old portions cleared from the counter.",
  born: "New stock recorded in the brood tank.",
  lost: "A tank animal was lost to hunger. Recorded with regret.",
  ripe: "A crop is ready for picking.",
} as const;

export type DoreenNote = keyof typeof DOREEN_LINES;
