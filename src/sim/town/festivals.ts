/** One festival a season, and the lights they leave along the far end of the tracks. */
import { FESTIVALS, seasonDay, seasonOf, yearOf, type Festival } from "../../content/town";
import type { ItemId } from "../../content/items";
import { countItem, takeItems } from "../inventory/inventory";
import type { World, WorldEvent } from "../world";
import { addTrust, peopleAt } from "./people";
import { note, type TownState } from "./state";

export const festivalOn = (day: number): Festival | null =>
  FESTIVALS.find((f) => f.season === seasonOf(day) && f.day === seasonDay(day)) ?? null;

export const festivalKey = (day: number) => `${seasonOf(day)}.${yearOf(day)}`;

/** What the festival asks you to bring, if you have it. */
export function festivalGift(world: World, festival: Festival): ItemId | null {
  const fits = (n: number) =>
    festival.gift === "seed" ? n >= 235 && n <= 264 : n >= 265 && n <= 364;
  return (
    (world.inventory.containers.pack ?? []).find((s) => s && fits(Number(s.item.slice(1))))?.item ??
    null
  );
}

export function joinFestival(
  world: World,
):
  | { ok: true; events: WorldEvent[] }
  | { ok: false; reason: "not_here" | "busy" | "missing_parts" } {
  const { day, minute } = world.calendar.snapshot();
  const festival = festivalOn(day);
  if (!festival) return { ok: false, reason: "not_here" };
  const key = festivalKey(day);
  if (world.town.festivals.includes(key)) return { ok: false, reason: "busy" };
  if (festival.gift !== "none") {
    const item = festivalGift(world, festival);
    if (!item || countItem(world.inventory, item, "pack") < 1) {
      return { ok: false, reason: "missing_parts" };
    }
    world.inventory = takeItems(world.inventory, [[item, 1]], ["pack"]) ?? world.inventory;
  }
  world.town.festivals = [...world.town.festivals, key];
  for (const { spec } of peopleAt(minute)) addTrust(world.town, spec.id, 60);
  note(world.town, day, `${festival.name}: ${festival.thanks}`);
  return {
    ok: true,
    events: [{ type: "festival_joined", name: festival.name, text: festival.thanks }],
  };
}

const GOLD = 0xffd88d;
const SEASON_LIGHT = { Thaw: 0xa6c680, Glare: 0xda8760, Drift: 0xf4ebd0, Frost: 0x73e0d4 };

/** The row of lights on the horizon: gold, plus one for every festival you joined. */
export function horizonLights(town: TownState): number[] {
  const extra = town.festivals
    .slice(-12)
    .map((key) => SEASON_LIGHT[key.split(".")[0] as keyof typeof SEASON_LIGHT]);
  return [...Array<number>(9).fill(GOLD), ...extra];
}
