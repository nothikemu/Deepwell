/** Who says what, and not too often: one speaker at a time and no line twice in a week. */
import { RESIDENTS, type LineContext } from "../../content/residents";
import { hashCell } from "../../core/random";
import type { World } from "../world";
import { clockOf } from "./planner";
import type { Resident } from "./state";

/** Ticks between one person's remarks, and between anyone's. */
const OWN_GAP = 90 * 60;
const ANY_GAP = 12 * 60;
const WEEK = 7 * 1440;
const SHOWN = 5 * 60;

export type Spoken = { type: "bark"; speaker: string; text: string };
/** Anything that can collect what was said. */
export type Ears = { push(event: Spoken): unknown };

export function speak(
  world: World,
  r: Resident,
  context: LineContext,
  events: Ears,
  direct = false,
): boolean {
  const crew = world.crew;
  const tick = world.tick;
  // Nobody talks to a watchkeeper who is under water, ashore or out on the boat.
  if (world.place !== "rig" && context !== "diverOut") return false;
  if (!direct && (tick - r.saidTick < OWN_GAP || tick - crew.spokeTick < ANY_GAP)) return false;
  const index = RESIDENTS.findIndex((s) => s.id === r.id);
  const lines = RESIDENTS[index]!.lines[context];
  if (!lines?.length) return false;
  const now = clockOf(world).now;
  const first = Math.floor(hashCell(world.seed, index, tick, context.length) * lines.length);
  for (let k = 0; k < lines.length; k += 1) {
    const i = (first + k) % lines.length;
    const key = `${context}:${i}`;
    if (!direct && r.said[key] !== undefined && now - r.said[key] < WEEK) continue;
    const text = lines[i]!;
    r.said = { ...r.said, [key]: now };
    r.saidTick = tick;
    crew.spokeTick = tick;
    r.speech = { text, until: tick + SHOWN };
    events.push({ type: "bark", speaker: RESIDENTS[index]!.name, text });
    return true;
  }
  return false;
}
