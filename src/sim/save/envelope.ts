/**
 * The save envelope: format, schema, identity, revision and an integrity check around the world.
 * Anything read from outside is treated as untrusted until it opens and validates.
 */
import { getItem } from "../../content/items";
import { MINUTES_PER_DAY } from "../calendar";
import { createTown } from "../town/state";
import { audit } from "../station/audit";
import type { World } from "../world";
import { capture, parsePayload, restore, type Saved } from "./serialize";

export const FORMAT = "rig-bottom-save";
/**
 * Version 2 replaced quick slot indices with stack references and added the town and station.
 * Version 3 added the first watch guide.
 */
export const SCHEMA = 3;
export const SEA_GENERATOR = 1;

export interface Meta {
  build: string;
  /** Which station this is, across slots and exports. */
  world: string;
  slot: string;
  revision: number;
  created: string;
  updated: string;
}

export interface Envelope extends Meta {
  format: typeof FORMAT;
  schema: number;
  seed: number;
  generator: { sea: number };
  tick: number;
  day: number;
  minute: number;
  station: string;
  length: number;
  checksum: string;
  payload: string;
}

/** FNV-1a: enough to catch damage. It is no defence against tampering. */
export function checksum(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function envelopeOf(world: World, meta: Meta): Envelope {
  const payload = capture(world);
  const { day, minute } = world.calendar.snapshot();
  // Only the identity fields are taken: a loaded envelope can be passed back without its old data.
  const { build, world: station, slot, revision, created, updated } = meta;
  return {
    format: FORMAT,
    schema: SCHEMA,
    build,
    world: station,
    slot,
    revision,
    created,
    updated,
    seed: world.seed,
    generator: { sea: SEA_GENERATOR },
    tick: world.tick,
    day,
    minute,
    station: world.name,
    length: payload.length,
    checksum: checksum(payload),
    payload,
  };
}

/** One step per version, each a pure change to the stored data. */
const MIGRATIONS: Record<number, (saved: Saved) => Saved> = {
  // Anyone with a save has had their first watch.
  2: (saved) => ({ ...saved, guide: { step: 3, done: true } }),
  1: (saved) => {
    const inventory = saved.inventory as {
      containers: { pack: ({ id: number } | null)[] };
      quick: (number | null)[];
    };
    const quick = inventory.quick.map((slot) =>
      slot === null ? null : (inventory.containers.pack[slot]?.id ?? null),
    );
    return {
      ...saved,
      inventory: { ...inventory, quick },
      town: createTown(),
      name: "Station Six",
      decor: [],
      station: { ...(saved.station as object), modules: [] },
    };
  },
};

export type OpenFailure = "format" | "future" | "corrupt" | "invalid";
export type Opened =
  | { ok: true; world: World; envelope: Envelope }
  | { ok: false; reason: OpenFailure; version?: number };

/** Things that must hold before a loaded world is let in. */
export function validate(world: World): string[] {
  const problems: string[] = [];
  const { day, minute } = world.calendar.snapshot();
  if (!(day >= 1) || !(minute >= 0 && minute < MINUTES_PER_DAY)) problems.push("calendar");
  const ids = new Set<number>();
  for (const slots of Object.values(world.inventory.containers)) {
    for (const stack of slots) {
      if (!stack) continue;
      const limit = getItem(stack.item).stackLimit;
      if (!Number.isInteger(stack.count) || stack.count < 1 || stack.count > limit) {
        problems.push(`stack of ${stack.item}`);
      }
      if (ids.has(stack.id)) problems.push("two stacks share an id");
      ids.add(stack.id);
    }
  }
  if (world.inventory.quick.some((ref) => ref !== null && !ids.has(ref)))
    problems.push("quick slot");
  if (![world.motion.x, world.motion.y].every(Number.isFinite)) problems.push("position");
  if (!Number.isInteger(world.town.chits) || world.town.chits < 0) problems.push("chits");
  if (world.place === "sea" && !world.dive.diver) problems.push("no diver at sea");
  if (world.place === "boat" && !world.town.voyage) problems.push("no boat");
  problems.push(...audit(world.station));
  return problems;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function openEnvelope(raw: unknown): Opened {
  if (!isRecord(raw) || raw.format !== FORMAT || typeof raw.schema !== "number") {
    return { ok: false, reason: "format" };
  }
  if (raw.schema > SCHEMA) return { ok: false, reason: "future", version: raw.schema };
  const { payload, length, checksum: sum } = raw;
  if (typeof payload !== "string" || payload.length !== length || checksum(payload) !== sum) {
    return { ok: false, reason: "corrupt" };
  }
  let saved: Saved;
  try {
    saved = parsePayload(payload);
  } catch {
    return { ok: false, reason: "corrupt" };
  }
  if (saved.tick !== raw.tick || saved.seed !== raw.seed) return { ok: false, reason: "corrupt" };
  try {
    for (let v = raw.schema; v < SCHEMA; v += 1) saved = MIGRATIONS[v]!(saved);
    const world = restore(saved);
    if (validate(world).length) return { ok: false, reason: "invalid" };
    return { ok: true, world, envelope: raw as unknown as Envelope };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}
