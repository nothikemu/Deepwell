/** The brood tank: compatible fish, feed and patience. Settled once a day at dawn. */
import { FISH_SPECS, fishSpec } from "../../content/food";
import type { ItemId } from "../../content/items";
import { TANK_SPACES, type CrewState, type Tank } from "./state";

/** The public tank sits in the aft bay at room heat, which suits temperate and cool fish. */
export const tankTakes = (item: ItemId): boolean => {
  const spec = fishSpec(item);
  return (
    !!spec && spec.space > 0 && (spec.temperature === "temperate" || spec.temperature === "cool")
  );
};

export const fishCount = (tank: Tank) => tank.fish.reduce((n, f) => n + f.count, 0);

export const usedSpace = (tank: Tank) =>
  tank.fish.reduce((n, f) => n + f.count * fishSpec(f.item)!.space, 0);

export const feedNeed = (tank: Tank) => Math.ceil(fishCount(tank) / 2);

export function addFish(tank: Tank, item: ItemId): boolean {
  if (!tankTakes(item)) return false;
  if (usedSpace(tank) + fishSpec(item)!.space > TANK_SPACES) return false;
  const held = tank.fish.find((f) => f.item === item);
  if (held) held.count += 1;
  else tank.fish.push({ item, count: 1, progress: 0 });
  tank.fish.sort((a, b) => a.item.localeCompare(b.item));
  return true;
}

export function removeFish(tank: Tank, item: ItemId): boolean {
  const held = tank.fish.find((f) => f.item === item);
  if (!held) return false;
  held.count -= 1;
  tank.fish = tank.fish.filter((f) => f.count > 0);
  return true;
}

export type TankNote = "born" | "lost" | "fullTank" | "hungryTank";

/** Feed, breed and, after long hunger, lose one. Space is taken before a young fish exists. */
export function tankDay(crew: CrewState): TankNote[] {
  const tank = crew.tank;
  const notes: TankNote[] = [];
  if (fishCount(tank) === 0) return notes;
  const need = feedNeed(tank);
  const fed = Math.min(tank.feed, need);
  tank.feed -= fed;
  tank.hungry = fed < need ? tank.hungry + 1 : 0;
  if (tank.feed < need) notes.push("hungryTank");
  if (tank.hungry >= 3) {
    const crowd = [...tank.fish].sort((a, b) => b.count - a.count)[0]!;
    removeFish(tank, crowd.item);
    notes.push("lost");
  }
  // Without feed or air the young come half as fast.
  const pace = tank.hungry > 0 || !tank.aired ? 500 : 1000;
  for (const group of [...tank.fish]) {
    if (group.count < 2) continue;
    const spec = FISH_SPECS.find((f) => f.item === group.item)!;
    group.progress = Math.min(1000, group.progress + Math.floor(pace / spec.breedDays));
    if (group.progress < 1000) continue;
    if (addFish(tank, group.item)) {
      group.progress = 0;
      notes.push("born");
    } else notes.push("fullTank");
  }
  tank.aired = false;
  return notes;
}
