/**
 * Three ambitions that can stand side by side. Each asks for proof before materials, changes the
 * station's outline when done, and can be closed again without losing what was made.
 */
import type { ItemId } from "./items";

export type ProjectId = "refuge" | "observatory" | "neighbourhood";
export type Proof = "favours" | "species" | "fields" | "festivals" | "trust";

export interface Stage {
  name: string;
  needs: readonly (readonly [ItemId, number])[];
  proof: Proof;
  /** How much of it. */
  amount: number;
  asks: string;
}

export interface ProjectSpec {
  id: ProjectId;
  name: string;
  pitch: string;
  stages: readonly Stage[];
  service: string;
}

export const PROJECTS: readonly ProjectSpec[] = [
  {
    id: "refuge",
    name: "A public refuge",
    pitch: "Somewhere dry for whoever the sea leaves on the landing.",
    stages: [
      {
        name: "Guest bunks",
        needs: [
          ["I061", 3],
          ["I063", 2],
        ],
        proof: "favours",
        amount: 1,
        asks: "One favour done for Port Remnant",
      },
      {
        name: "A standing pot",
        needs: [
          ["I061", 2],
          ["I063", 2],
        ],
        proof: "favours",
        amount: 1,
        asks: "One favour done for Port Remnant",
      },
    ],
    service: "A guest stays most nights and leaves a few chits.",
  },
  {
    id: "observatory",
    name: "A survey observatory",
    pitch: "A brass eye on the beacon walk, watching weather and water.",
    stages: [
      {
        name: "A drawn survey",
        needs: [
          ["I004", 4],
          ["I002", 4],
        ],
        proof: "species",
        amount: 4,
        asks: "Four species in the journal",
      },
      {
        name: "The long glass",
        needs: [["I064", 2]],
        proof: "fields",
        amount: 3,
        asks: "Three fields reached below",
      },
    ],
    service: "Squalls are seen a day sooner.",
  },
  {
    id: "neighbourhood",
    name: "A floating neighbourhood",
    pitch: "Rafts tied up alongside, with a market you don't need a boat for.",
    stages: [
      {
        name: "Moorings",
        needs: [
          ["I061", 4],
          ["I062", 2],
        ],
        proof: "festivals",
        amount: 1,
        asks: "One festival joined ashore",
      },
      {
        name: "Gangways",
        needs: [["I366", 2]],
        proof: "trust",
        amount: 6,
        asks: "Six hearts' worth of trust in town",
      },
    ],
    service: "A raft market sells the season's seed at the landing.",
  },
];

/** Milestone keepsakes: one each, when a measure first gets there. */
export const REWARDS = [
  { measure: "stability", at: 7, item: "I575", name: "seven quiet days" },
  { measure: "reach", at: 150, item: "I579", name: "a verified return from 150 m" },
  { measure: "knowledge", at: 12, item: "I583", name: "twelve things known" },
  { measure: "trust", at: 10, item: "I596", name: "ten favours and hearts" },
  { measure: "hospitality", at: 5, item: "I587", name: "five guest nights" },
] as const;

export type Measure = (typeof REWARDS)[number]["measure"];
