/** Utility media, segment shapes and the items that build them (ledger §13.12). */
import type { ItemId } from "./items";

export type Medium = "bus" | "fresh" | "drain" | "signal";
export type Shape = "run" | "elbow" | "junction" | "cutoff";

export const MEDIUM_NAMES: Readonly<Record<Medium, string>> = {
  bus: "Power cable",
  fresh: "Fresh water pipe",
  drain: "Drain pipe",
  signal: "Command wire",
};

/** Which item builds which segment. Signal wire has no cutoff yet. */
export const SEGMENT_ITEMS: Readonly<Record<Medium, Partial<Record<Shape, ItemId>>>> = {
  bus: { run: "I405", elbow: "I406", junction: "I407", cutoff: "I408" },
  fresh: { run: "I420", elbow: "I421", junction: "I422", cutoff: "I423" },
  drain: { run: "I425", elbow: "I426", junction: "I427", cutoff: "I428" },
  signal: { run: "I440", elbow: "I441", junction: "I442" },
};

/** The part a repair consumes, when the repair is finished. */
export const REPAIR_PARTS: Readonly<Record<Medium, ItemId>> = {
  bus: "I062",
  fresh: "I445",
  drain: "I445",
  signal: "I079",
};

export type BuildableDevice = "dynamo" | "bank" | "fan" | "tide";

export const DEVICE_ITEMS: Readonly<Record<BuildableDevice, ItemId>> = {
  dynamo: "I171",
  bank: "I173",
  fan: "I175",
  tide: "I172",
};

export type Placeable =
  { type: "segment"; medium: Medium; shape: Shape } | { type: "device"; kind: BuildableDevice };

export function placeableFor(item: ItemId): Placeable | null {
  for (const medium of Object.keys(SEGMENT_ITEMS) as Medium[]) {
    for (const [shape, id] of Object.entries(SEGMENT_ITEMS[medium]) as [Shape, ItemId][]) {
      if (id === item) return { type: "segment", medium, shape };
    }
  }
  for (const [kind, id] of Object.entries(DEVICE_ITEMS) as [BuildableDevice, ItemId][]) {
    if (id === item) return { type: "device", kind };
  }
  return null;
}
