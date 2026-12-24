/** Where the nine are, what they say, and how far they trust you. */
import { PEOPLE, personSpec, type PersonId, type Stop } from "../../content/town";
import type { ItemId } from "../../content/items";
import { countItem, takeItems } from "../inventory/inventory";
import { hashCell } from "../../core/random";
import type { World, WorldEvent } from "../world";
import type { TownState } from "./state";

export const MAX_TRUST = 800;

export const stopOf = (id: PersonId, minute: number): Stop | null =>
  personSpec(id).day.find((s) => minute >= s.from && minute < s.to) ?? null;

export const peopleAt = (minute: number) =>
  PEOPLE.flatMap((spec) => {
    const stop = stopOf(spec.id, minute);
    return stop ? [{ spec, stop }] : [];
  });

export const heartsOf = (town: TownState, id: PersonId) => Math.floor(town.trust[id] / 100);

export function addTrust(town: TownState, id: PersonId, amount: number): void {
  town.trust = { ...town.trust, [id]: Math.min(MAX_TRUST, town.trust[id] + amount) };
}

const clockText = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** Where someone can next be found. */
export function nextMeeting(id: PersonId, minute: number): string {
  const now = stopOf(id, minute);
  if (now) return `Now: ${now.doing.toLowerCase()}, till ${clockText(now.to)}`;
  const day = personSpec(id).day;
  const later = day.find((s) => s.from > minute);
  const next = later ?? day[0]!;
  const when = later ? "" : "tomorrow ";
  return `Next: ${when}${clockText(next.from)}, ${next.doing.toLowerCase()}`;
}

const bark = (speaker: string, text: string): WorldEvent => ({ type: "bark", speaker, text });

/** What each of the three below sets people talking about, said once. */
const NEWS = [
  {
    boss: "porter",
    who: "dax",
    line: "That walking furnace of yours. Warmth like that could heat half the sheds, if we share the pipe.",
  },
  {
    boss: "bellwether",
    who: "vera",
    line: "Somebody's been routing freight down there for years. So whose is it? Asking for a ledger.",
  },
  {
    boss: "receiver",
    who: "pell",
    line: "Your recording. Before anyone replays it, we find who it was for. That's the rule here.",
  },
] as const;

/** The scene that's ready, if any: the first not yet settled whose hearts are reached. */
function dueScene(town: TownState, id: PersonId): 0 | 1 | null {
  const spec = personSpec(id);
  for (const k of [0, 1] as const) {
    const scene = spec.scenes[k];
    if (town.choices[`${id}.${scene.hearts}`]) continue;
    return heartsOf(town, id) >= scene.hearts ? k : null;
  }
  return null;
}

export function talk(world: World, id: PersonId): WorldEvent[] {
  const town = world.town;
  const spec = personSpec(id);
  const { day, minute } = world.calendar.snapshot();
  if (town.talked[id] !== day) {
    town.talked = { ...town.talked, [id]: day };
    addTrust(town, id, 20);
  }
  const news = NEWS.find((n) => n.who === id && world.dive.journal.bosses[n.boss]);
  if (news && !town.choices[`told.${news.boss}`]) {
    town.choices = { ...town.choices, [`told.${news.boss}`]: "yes" };
    return [bark(spec.name, news.line)];
  }
  const due = dueScene(town, id);
  // An unfinished conversation picks up where it left off.
  if (town.scene?.who === id) return [{ type: "scene_opened", who: id }];
  if (due !== null) {
    town.scene = { who: id, scene: due, line: 0 };
    return [{ type: "scene_opened", who: id }];
  }
  const pool = [spec.greeting[minute < 12 * 60 ? 0 : 1], ...spec.idle];
  const pick = Math.floor(hashCell(world.seed, day, id.charCodeAt(0), 41) * pool.length);
  return [bark(spec.name, pool[pick]!)];
}

export function gift(
  world: World,
  id: PersonId,
  item: ItemId,
): { ok: true; events: WorldEvent[] } | { ok: false; reason: "missing_parts" | "busy" } {
  const town = world.town;
  const { day } = world.calendar.snapshot();
  if (town.gifted[id] === day) return { ok: false, reason: "busy" };
  if (countItem(world.inventory, item, "pack") < 1) return { ok: false, reason: "missing_parts" };
  const next = takeItems(world.inventory, [[item, 1]], ["pack"]);
  if (!next) return { ok: false, reason: "missing_parts" };
  world.inventory = next;
  const spec = personSpec(id);
  town.gifted = { ...town.gifted, [id]: day };
  const liked = item === spec.likes;
  addTrust(town, id, liked ? 60 : 15);
  return {
    ok: true,
    events: [bark(spec.name, liked ? "Oh, you remembered. Thank you." : "That's kind. Thank you.")],
  };
}

export function sceneNext(world: World): boolean {
  const scene = world.town.scene;
  if (!scene) return false;
  const lines = personSpec(scene.who).scenes[scene.scene].lines.length;
  if (scene.line >= lines) return false;
  world.town.scene = { ...scene, line: scene.line + 1 };
  return true;
}

export function sceneChoose(world: World, option: string): WorldEvent[] | null {
  const scene = world.town.scene;
  if (!scene) return null;
  const spec = personSpec(scene.who);
  const told = spec.scenes[scene.scene];
  const picked = told.choice.options.find((o) => o.id === option);
  if (!picked || scene.line < told.lines.length) return null;
  world.town.choices = { ...world.town.choices, [`${scene.who}.${told.hearts}`]: option };
  world.town.scene = null;
  addTrust(world.town, scene.who, 40);
  return [bark(spec.name, picked.reply)];
}
