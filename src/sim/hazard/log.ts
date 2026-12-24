/** Each incident is told in order: cause, warning, decision, recovery. */
import type { HazardState, Stage } from "./state";

const KEPT = 120;

function note(h: HazardState, key: string, stage: Stage, minute: number, text: string): void {
  h.log = [...h.log, { minute, key, stage, text }].slice(-KEPT);
  h.open = { ...h.open, [key]: stage };
}

export function cause(h: HazardState, key: string, minute: number, text: string): void {
  if (!h.open[key]) note(h, key, "cause", minute, text);
}

export function warn(h: HazardState, key: string, minute: number, text: string): void {
  if (h.open[key] === "cause") note(h, key, "warning", minute, text);
}

export function decide(h: HazardState, key: string, minute: number, text: string): void {
  if (h.open[key]) note(h, key, "decision", minute, text);
}

export function recover(h: HazardState, key: string, minute: number, text: string): void {
  if (!h.open[key]) return;
  warn(h, key, minute, "Noted.");
  if (h.open[key] !== "decision") note(h, key, "decision", minute, "Left it to run its course.");
  note(h, key, "recovery", minute, text);
  const open = { ...h.open };
  delete open[key];
  h.open = open;
}

export const stagesOf = (h: HazardState, key: string): Stage[] =>
  h.log.filter((e) => e.key === key).map((e) => e.stage);
