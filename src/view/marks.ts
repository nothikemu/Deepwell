/** Things the interface asks the picture to point out. */
export type Overlay = "off" | "air" | "power" | "water" | "signal";
export const OVERLAYS: readonly Overlay[] = ["off", "air", "power", "water", "signal"];

export interface Mark {
  x: number;
  y: number;
  w: number;
  h: number;
  tone: "good" | "bad" | "queued";
  /** 0 to 1, for queued work. */
  progress?: number;
  /** Port directions to preview a segment. */
  sides?: number;
}

export interface Trace {
  segments: readonly number[];
  faulty: number | null;
}
