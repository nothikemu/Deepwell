/** Bean keeps their own hours: warm places, and the landing while you are below. */
import { CAT_MOMENTS, NAP_SPOTS, type Spot } from "../../content/residents";
import { pxPerSecondToSubPerTick, TILE_SUB } from "../../core/units";
import { hashCell } from "../../core/random";
import { roomAt } from "../station/layout";
import type { World } from "../world";
import { clockOf } from "./planner";
import { blocksOf } from "../hazard/safety";
import { findRoute, onFloor } from "./nav";
import type { Ears } from "./talk";
import { walkRoute } from "./walk";

const SPEED = pxPerSecondToSubPerTick(40);
const CLIMB = pxPerSecondToSubPerTick(48);
const LANDING: Spot = { column: 71, floorRow: 36 };

export function catStep(world: World): void {
  const cat = world.crew.cat;
  if (cat.route.length) {
    cat.pose = cat.route[0]!.kind === "climb" ? "climb" : "walk";
    walkRoute(cat, SPEED, CLIMB);
    if (!cat.route.length) cat.pose = cat.place === "at the landing" ? "sit" : "nap";
  }
}

const whereCat = (world: World): Spot | null => {
  const cat = world.crew.cat;
  if (cat.y % TILE_SUB !== 0) return null;
  const spot = { column: cat.x / TILE_SUB - 0.5, floorRow: cat.y / TILE_SUB };
  return onFloor(spot) ? spot : null;
};

const staleRoom = (world: World, spot: Spot) => {
  const room = roomAt(Math.floor(spot.column), spot.floorRow - 1);
  if (room < 0) return false;
  const total = world.station.air.total(room) || 1;
  return (world.station.air.gas[room * 5]! * 1000) / total < 190;
};

/** Choose the next warm place when the nap is over. */
export function catMinute(world: World, events: Ears): void {
  const cat = world.crew.cat;
  const { now } = clockOf(world);
  const from = whereCat(world);
  if (!from || cat.route.length) return;
  const away = world.place === "sea";
  if (away && cat.place !== "at the landing") {
    const route = findRoute(from, LANDING, blocksOf(world).ladders, blocksOf(world).spans);
    if (route) {
      cat.route = route;
      cat.place = "at the landing";
      events.push({ type: "bark", speaker: "Bean", text: CAT_MOMENTS.wait[0]! });
    }
    return;
  }
  if (away || (now < cat.until && !staleRoom(world, from))) return;
  const choices = NAP_SPOTS.filter((s) => !staleRoom(world, s.spot));
  if (!choices.length) return;
  const pick = choices[Math.floor(hashCell(world.seed, now, 5, 3) * choices.length)]!;
  const route = findRoute(from, pick.spot, blocksOf(world).ladders, blocksOf(world).spans);
  if (!route) return;
  cat.route = route;
  cat.place = pick.label;
  cat.until = now + 60 + Math.floor(hashCell(world.seed, now, 6, 3) * 180);
}
