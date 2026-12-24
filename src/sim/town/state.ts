/** What Port Remnant remembers about you, and the boat between. Plain data. */
import { PEOPLE, type PersonId } from "../../content/town";

export interface Voyage {
  to: "town" | "rig";
  left: number;
  total: number;
  /** News that stopped the boat until you decide. */
  held: string | null;
}

export interface SceneState {
  who: PersonId;
  scene: 0 | 1;
  /** Lines shown so far; past the last one the choice waits. */
  line: number;
}

export interface RequestState {
  status: "open" | "done" | "expired";
  given: number;
  /** Absolute minute it lapses, or null for the whole season. */
  by: number | null;
  /** Which season it was taken up in; a new season offers it again. */
  season: number;
}

export interface TownState {
  chits: number;
  visited: boolean;
  trust: Record<PersonId, number>;
  talked: Record<PersonId, number>;
  gifted: Record<PersonId, number>;
  scene: SceneState | null;
  /** Choices made in scenes, keyed like "tavi.2". */
  choices: Record<string, string>;
  requests: Record<string, RequestState>;
  ledger: { day: number; text: string }[];
  /** Units sold less units bought, today and yesterday. Yesterday's moves today's prices. */
  today: Record<string, number>;
  yesterday: Record<string, number>;
  festivals: string[];
  voyage: Voyage | null;
  /** You walked out to the observation deck since taking up the dry route. */
  seenDeck: boolean;
}

const perPerson = () =>
  Object.fromEntries(PEOPLE.map((p) => [p.id, 0])) as Record<PersonId, number>;

export const createTown = (): TownState => ({
  chits: 12,
  visited: false,
  trust: perPerson(),
  talked: perPerson(),
  gifted: perPerson(),
  scene: null,
  choices: {},
  requests: {},
  ledger: [],
  today: {},
  yesterday: {},
  festivals: [],
  voyage: null,
  seenDeck: false,
});

export function note(town: TownState, day: number, text: string): void {
  town.ledger = [...town.ledger, { day, text }].slice(-40);
}
