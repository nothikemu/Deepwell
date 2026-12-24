/**
 * Counters and baskets. A quote lasts until dawn posts stock or noon turns a shelf; a stale one is
 * refreshed before any money moves, and nothing moves unless the goods can too.
 */
import {
  MARKET_DAYS,
  PEOPLE,
  personSpec,
  seasonDay,
  seasonOf,
  SEASONS,
  type PersonId,
} from "../../content/town";
import type { ItemId } from "../../content/items";
import { countItem, giveItems, takeItems } from "../inventory/inventory";
import type { World, WorldEvent } from "../world";
import { heartsOf, nextMeeting, stopOf } from "./people";
import { buyPrice, sellPrice } from "./prices";

export type Shelf = "daily" | "noon" | "market" | "friend" | "seed" | "parts";

export interface Offer {
  item: ItemId;
  price: number;
  shelf: Shelf;
}

/** Fittings Dax keeps at the tool counter by the crane. */
export const PARTS: readonly ItemId[] = ["I061", "I062", "I063", "I113", "I445"];

/** Seed packets by the season that sells them. */
export const seasonSeeds = (season: (typeof SEASONS)[number]): ItemId[] => {
  const at = SEASONS.indexOf(season);
  return Array.from({ length: at === 3 ? 6 : 8 }, (_, i): ItemId => `I${235 + at * 8 + i}`);
};

export function stampOf(world: World): string {
  const { day, minute } = world.calendar.snapshot();
  return `${day}.${minute < 12 * 60 ? "am" : "pm"}`;
}

/** The market's factor on an item, in hundredths, from 80 to 125. */
export function factorOf(world: World, item: ItemId): number {
  const n = Number(item.slice(1));
  let factor = 100;
  // Food in season is plentiful.
  if (n >= 265 && n <= 294) {
    const season = SEASONS[Math.min(3, Math.floor((n - 265) / 8))];
    if (season === seasonOf(world.calendar.snapshot().day)) factor -= 10;
  }
  // What you flooded the market with yesterday is cheaper today.
  factor -= 2 * (world.town.yesterday[item] ?? 0);
  return Math.max(80, Math.min(125, factor)) / 100;
}

export function offers(world: World, id: PersonId): Offer[] {
  const spec = personSpec(id);
  const { day, minute } = world.calendar.snapshot();
  const list: [ItemId, Shelf][] = [[spec.goods[0], "daily"]];
  if (minute >= 12 * 60) list.push([spec.goods[1], "noon"]);
  if ((MARKET_DAYS as readonly number[]).includes(seasonDay(day)))
    list.push([spec.goods[2], "market"]);
  if (world.town.choices[`${id}.5`]) list.push([spec.goods[3], "friend"]);
  if (id === "luz") for (const seed of seasonSeeds(seasonOf(day))) list.push([seed, "seed"]);
  if (id === "dax") for (const part of PARTS) list.push([part, "parts"]);
  // Reputation counts once, here.
  const friend = heartsOf(world.town, id) >= 5 ? 0.95 : 1;
  return list.map(([item, shelf]) => ({
    item,
    shelf,
    price: buyPrice(item, factorOf(world, item) * friend),
  }));
}

export type TradeRefusal =
  "stale" | "no_money" | "no_room" | "not_here" | "bound" | "missing_parts";
export type Trade = { ok: true; events: WorldEvent[] } | { ok: false; reason: TradeRefusal };

export function buy(world: World, id: PersonId, item: ItemId, stamp: string): Trade {
  if (stamp !== stampOf(world)) return { ok: false, reason: "stale" };
  const offer = offers(world, id).find((o) => o.item === item);
  if (!offer || !stopOf(id, world.calendar.snapshot().minute))
    return { ok: false, reason: "not_here" };
  if (world.town.chits < offer.price) return { ok: false, reason: "no_money" };
  const next = giveItems(world.inventory, item, 1, ["pack"]);
  if (!next) return { ok: false, reason: "no_room" };
  world.inventory = next;
  world.town.chits -= offer.price;
  world.town.today = { ...world.town.today, [item]: (world.town.today[item] ?? 0) - 1 };
  return {
    ok: true,
    events: [{ type: "traded", item, count: 1, chits: offer.price, bought: true }],
  };
}

export function sell(world: World, item: ItemId, count: number, stamp: string): Trade {
  if (stamp !== stampOf(world)) return { ok: false, reason: "stale" };
  const price = sellPrice(item, factorOf(world, item));
  if (!price) return { ok: false, reason: "bound" };
  if (count < 1 || countItem(world.inventory, item, "pack") < count) {
    return { ok: false, reason: "missing_parts" };
  }
  const next = takeItems(world.inventory, [[item, count]], ["pack"]);
  if (!next) return { ok: false, reason: "missing_parts" };
  world.inventory = next;
  world.town.chits += price * count;
  world.town.today = { ...world.town.today, [item]: (world.town.today[item] ?? 0) + count };
  return {
    ok: true,
    events: [{ type: "traded", item, count, chits: price * count, bought: false }],
  };
}

/** The raft market at the landing, once the neighbourhood is moored: the season's seed. */
export function raftOffers(world: World): Offer[] {
  const { day } = world.calendar.snapshot();
  return seasonSeeds(seasonOf(day)).map((item) => ({
    item,
    shelf: "seed",
    price: buyPrice(item, factorOf(world, item)),
  }));
}

export function raftBuy(world: World, item: ItemId, stamp: string): Trade {
  if (stamp !== stampOf(world)) return { ok: false, reason: "stale" };
  const offer = raftOffers(world).find((o) => o.item === item);
  if (!offer) return { ok: false, reason: "not_here" };
  if (world.town.chits < offer.price) return { ok: false, reason: "no_money" };
  const next = giveItems(world.inventory, item, 1, ["pack"]);
  if (!next) return { ok: false, reason: "no_room" };
  world.inventory = next;
  world.town.chits -= offer.price;
  return {
    ok: true,
    events: [{ type: "traded", item, count: 1, chits: offer.price, bought: true }],
  };
}

/** Every counter, with when it's open, so nothing needs finding twice. */
export function services(world: World) {
  const { minute } = world.calendar.snapshot();
  return PEOPLE.map((p) => ({
    person: p.id,
    name: p.name,
    role: p.role,
    here: stopOf(p.id, minute) !== null,
    when: nextMeeting(p.id, minute),
  }));
}
