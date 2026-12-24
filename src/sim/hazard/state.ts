/**
 * What has gone wrong and what was done about it: the incident log, the weather on its way, the
 * rival boat and the director's memory. Plain data.
 */
export type Stage = "cause" | "warning" | "decision" | "recovery";

export interface Entry {
  minute: number;
  key: string;
  stage: Stage;
  text: string;
}

export type StormDamage = "seam.works" | "seam.aft" | "seam.hab" | "surge" | "none";

export interface Storm {
  key: string;
  /** Absolute minutes it blows from and to. */
  from: number;
  to: number;
  damage: StormDamage;
  warned: boolean;
  blowing: boolean;
  struck: boolean;
}

export interface Rival {
  key: string;
  region: number;
  leaves: number;
  /** You met their diver. */
  met: boolean;
}

export interface HazardState {
  log: Entry[];
  /** The last stage of each incident still running. */
  open: Record<string, Stage>;
  storm: Storm | null;
  rival: Rival | null;
  /** Cables parted by surges, until mended. */
  surges: { key: string; segment: number }[];
  /** No new trouble of the director's own before this minute. */
  quietUntil: number;
  /** Days already planned for, and when trouble last came. */
  stormPlanned: number;
  rivalPlanned: number;
  lastStorm: number;
  lastRival: number;
  count: number;
}

export const createHazards = (): HazardState => ({
  log: [],
  open: {},
  storm: null,
  rival: null,
  surges: [],
  quietUntil: 0,
  stormPlanned: 0,
  rivalPlanned: 0,
  lastStorm: 0,
  lastRival: 0,
  count: 0,
});
