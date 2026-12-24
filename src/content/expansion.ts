/**
 * Deck you can add to the open levels: spans hang a few cells past what holds them; frames carry
 * their own strut and let the deck reach further.
 */
import type { ItemId } from "./items";

export interface ModuleSpec {
  kind: "span" | "frame";
  name: string;
  item: ItemId;
  length: number;
  /** Motion ticks of work to put it up. */
  ticks: number;
}

export const MODULES: readonly ModuleSpec[] = [
  { kind: "span", name: "Weather span", item: "I366", length: 3, ticks: 300 },
  { kind: "frame", name: "Weather frame", item: "I365", length: 3, ticks: 420 },
];

export const moduleSpec = (kind: ModuleSpec["kind"]) => MODULES.find((m) => m.kind === kind)!;

/** Only the open decks can grow; the rooms below are sealed hull. */
export const BUILD_ROWS = [9, 16] as const;
/** How far past the last support a span may reach. */
export const CANTILEVER = 6;
