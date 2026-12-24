/**
 * Placeholder foley, synthesised at run time (no recordings, no music). Every cue has a caption so
 * the silent game says the same thing. Replace by editing this manifest.
 */
export type CueId = "switch" | "crate" | "transfer" | "deny" | "step" | "rung" | "land";

export interface Cue {
  caption: string | null;
  /** Peak gain before the master bus. */
  gain: number;
  maxVoices: number;
  /** Seconds before the same cue may sound again. */
  minInterval: number;
  /** Filtered noise burst, or a short tone. */
  shape:
    | { kind: "noise"; frequency: number; q: number; seconds: number }
    | { kind: "tone"; from: number; to: number; seconds: number; wave: OscillatorType };
}

export const CUES: Record<CueId, Cue> = {
  switch: {
    caption: "[click]",
    gain: 0.5,
    maxVoices: 2,
    minInterval: 0.05,
    shape: { kind: "noise", frequency: 2400, q: 4, seconds: 0.05 },
  },
  crate: {
    caption: "[lid creaks]",
    gain: 0.45,
    maxVoices: 1,
    minInterval: 0.2,
    shape: { kind: "noise", frequency: 420, q: 1.2, seconds: 0.18 },
  },
  transfer: {
    caption: null,
    gain: 0.3,
    maxVoices: 3,
    minInterval: 0.04,
    shape: { kind: "tone", from: 620, to: 780, seconds: 0.06, wave: "triangle" },
  },
  deny: {
    caption: null,
    gain: 0.25,
    maxVoices: 1,
    minInterval: 0.2,
    shape: { kind: "tone", from: 220, to: 160, seconds: 0.12, wave: "square" },
  },
  step: {
    caption: null,
    gain: 0.16,
    maxVoices: 2,
    minInterval: 0.12,
    shape: { kind: "noise", frequency: 900, q: 0.8, seconds: 0.06 },
  },
  rung: {
    caption: null,
    gain: 0.14,
    maxVoices: 2,
    minInterval: 0.09,
    shape: { kind: "tone", from: 1150, to: 930, seconds: 0.05, wave: "sine" },
  },
  land: {
    caption: null,
    gain: 0.35,
    maxVoices: 1,
    minInterval: 0.15,
    shape: { kind: "noise", frequency: 240, q: 0.9, seconds: 0.12 },
  },
};
