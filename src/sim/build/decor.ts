/** A name for the station and keepsakes put up where you stand. Nothing here is ever consumed. */
import type { ItemId } from "../../content/items";
import { TILE_SUB } from "../../core/units";
import { giveItems, takeItems } from "../inventory/inventory";
import type { World } from "../world";

export type DecorRefusal = "cannot_build" | "occupied" | "no_room" | "missing_parts";
type Result = { ok: true } | { ok: false; reason: DecorRefusal };

export const NAME_LIMIT = 24;

export function rename(world: World, raw: string): Result {
  const name = raw.trim().replace(/\s+/g, " ");
  // Letters, marks and punctuation only: no control or formatting characters.
  if (!name || name.length > NAME_LIMIT || /[\p{Cc}\p{Cf}]/u.test(name)) {
    return { ok: false, reason: "cannot_build" };
  }
  world.name = name;
  return { ok: true };
}

/** Port Remnant keepsakes are what you can put up. */
export const displayable = (item: ItemId) => {
  const n = Number(item.slice(1));
  return n >= 565 && n <= 600;
};

export function decorate(world: World, item: ItemId): Result {
  if (!displayable(item)) return { ok: false, reason: "cannot_build" };
  if (world.place !== "rig" || world.motion.mode !== "ground") {
    return { ok: false, reason: "cannot_build" };
  }
  const column = Math.floor(world.motion.x / TILE_SUB);
  const row = Math.floor(world.motion.y / TILE_SUB);
  if (world.decor.some((d) => d.row === row && d.column === column)) {
    return { ok: false, reason: "occupied" };
  }
  const next = takeItems(world.inventory, [[item, 1]], ["pack"]);
  if (!next) return { ok: false, reason: "missing_parts" };
  world.inventory = next;
  const id = world.decor.reduce((max, d) => Math.max(max, d.id), 0) + 1;
  world.decor = [...world.decor, { id, item, column, row }];
  return { ok: true };
}

export function takeDown(world: World, id: number): Result {
  const found = world.decor.find((d) => d.id === id);
  if (!found) return { ok: false, reason: "cannot_build" };
  const next = giveItems(world.inventory, found.item, 1, ["pack"]);
  if (!next) return { ok: false, reason: "no_room" };
  world.inventory = next;
  world.decor = world.decor.filter((d) => d !== found);
  return { ok: true };
}
