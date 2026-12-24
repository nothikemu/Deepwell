/**
 * A dive: swimming, air and pressure, the field hazards, mining and finds, anchors and the line.
 * Everything that happens below the waterline, in fixed ticks and integer subpixels.
 */
import {
  lampReach,
  LOAN_SUIT,
  REEL,
  suitHeld,
  tierHeld,
  toolItem,
  type Suit,
} from "../../content/gear";
import { fishSpec } from "../../content/food";
import { getItem, type ItemId } from "../../content/items";
import { BAND_DEPTH, regionIndexAt, Rock, ROCKS } from "../../content/sea";
import { approach, clamp } from "../../core/math";
import {
  pxPerSecond2ToSubPerTick2,
  pxPerSecondToSubPerTick,
  pxToSub,
  TILE_SUB,
} from "../../core/units";
import { countItem, giveItems, takeItems, type InventoryState } from "../inventory/inventory";
import {
  dig,
  depositAt,
  cellAt,
  chunkKey,
  chunkOf,
  indexInChunk,
  inLift,
  liftTop,
  terrainFor,
  type SeaEdits,
  type Terrain,
} from "./terrain";
import { newCrab, stepCrab, type Crab } from "./creature";
import {
  newBoss,
  REWARDS,
  stepBoss,
  WINDOWS_NEEDED,
  type BossId,
  type BossState,
  type Resolution,
} from "./boss";
import { useTool } from "./tools";

export interface Stock {
  item: ItemId;
  count: number;
}

export interface Cache {
  id: number;
  x: number;
  y: number;
  items: Stock[];
}

export interface Journal {
  /** How each big encounter ended. */
  bosses: Partial<Record<BossId, Resolution>>;
  fish: ItemId[];
  traces: ItemId[];
  landmarks: string[];
  regions: number[];
  deepest: number;
}

export interface Diver {
  /** Centre of the body in subpixels. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  aim: [number, number];
  air: number;
  /** Cold, 0 to 1000. */
  exposure: number;
  anchors: [number, number][];
  anchorsLeft: number;
  mining: { x: number; y: number; progress: number; total: number; find: ItemId | null } | null;
  /** A second press confirms cutting the rock an anchor sits on. */
  confirmCut: string | null;
  snagged: boolean;
  kelpTicks: number;
  /** Ticks of raised silt left. */
  silt: number;
  pressureTicks: number;
  /** What this dive has gathered, so a rescue drops only that. */
  haul: Stock[];
  lastSafe: [number, number];
  /** Air the known way home would take, or null when there is no known way. */
  estimate: number | null;
  lowAir: boolean;
  rested: string[];
  /** Deposits the sounding rod has marked, until the tick given. */
  sounded: { cells: [number, number][]; until: number };
  /** Species netted this dive; each school gives once. */
  netted: ItemId[];
}

export interface DiveState {
  seed: number;
  edits: SeaEdits;
  /** 1,024 bit mask per chunk of what has been seen, as 32 words. */
  discovered: Record<string, number[]>;
  caches: Cache[];
  journal: Journal;
  diver: Diver | null;
  nextCache: number;
  dives: number;
  toolUse: Partial<Record<ItemId, number>>;
  bosses: Partial<Record<BossId, BossState>>;
  crab: Crab | null;
  hoardTaken: boolean;
  /** The rival crew's diver, when they're working this water. */
  visitor: { x: number; y: number; met: boolean } | null;
}

export interface DiveInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  /** A short kick. */
  hop: boolean;
  interact: boolean;
  anchor?: boolean;
  scan?: boolean;
}

export type DiveWarning =
  "low_air" | "pressure" | "cold" | "line" | "anchor_rock" | "full" | "silt";

export type DiveEvent =
  | { type: "dived" }
  | { type: "surfaced" }
  | { type: "rescued"; reason: "air" | "pressure" | "called" }
  | { type: "mined"; item: ItemId | null }
  | { type: "cache_left" }
  | { type: "cache_recovered"; count: number }
  | { type: "trace_found"; item: ItemId }
  | { type: "fish_seen"; item: ItemId }
  | { type: "fish_netted"; item: ItemId }
  | { type: "landmark_seen"; name: string }
  | { type: "region_entered"; region: number }
  | { type: "switch_set"; on: boolean }
  | { type: "anchor_set" }
  | { type: "dive_warning"; kind: DiveWarning }
  | { type: "snagged" }
  | { type: "released" }
  | { type: "scalded" }
  | { type: "boss_telegraph"; boss: BossId }
  | { type: "boss_hit"; boss: BossId }
  | { type: "boss_window"; count: number }
  | { type: "boss_ready" }
  | { type: "boss_flag"; set: number }
  | { type: "boss_resolved"; boss: BossId; how: Resolution }
  | { type: "creature_warning" }
  | { type: "creature_hit" }
  | { type: "bait_dropped" }
  | { type: "hoard_taken" }
  | { type: "rival_hailed" }
  | { type: "tool_broken"; item: ItemId }
  | { type: "sounded"; count: number }
  | { type: "stroke" }
  | {
      type: "dive_refused";
      reason:
        "nothing" | "needs_pick" | "needs_drill" | "needs_tongs" | "unbreakable" | "no_anchor";
    };

export interface DiveStep {
  inventory: InventoryState;
  events: DiveEvent[];
  /** The dive ends this tick: swum back up, or recalled. */
  outcome: "surfaced" | "air" | "pressure" | null;
}

export const createDiveState = (seed: number): DiveState => ({
  seed,
  edits: { dug: {}, switches: {} },
  discovered: {},
  caches: [],
  journal: { bosses: {}, fish: [], traces: [], landmarks: [], regions: [], deepest: 0 },
  diver: null,
  nextCache: 1,
  dives: 0,
  toolUse: {},
  bosses: {},
  crab: null,
  hoardTaken: false,
  visitor: null,
});

const HALF_W = pxToSub(6);
const HALF_H = pxToSub(7);
const ACCEL = pxPerSecond2ToSubPerTick2(420);
const DRAG = pxPerSecond2ToSubPerTick2(300);
const KICK = pxPerSecondToSubPerTick(60);
const REACH = pxToSub(30);
/** How often air, hazards and discovery are worked out. */
const BREATH_TICKS = 9;
const DEPOSIT_HARDNESS = 90;

export const centreCell = (diver: { x: number; y: number }): [number, number] => [
  Math.floor(diver.x / TILE_SUB),
  Math.floor(diver.y / TILE_SUB),
];
const cellCentre = (c: number) => c * TILE_SUB + TILE_SUB / 2;

export const has = (inventory: InventoryState) => (id: ItemId) =>
  countItem(inventory, id, "pack") > 0;

export interface Gear {
  suit: Suit;
  pick: number;
  drill: number;
  reel: number;
  rod: number;
  hook: number;
  tongs: number;
  net: number;
  lamp: number;
  lined: boolean;
}

export function gearOf(inventory: InventoryState): Gear {
  const held = has(inventory);
  return {
    suit: inventory ? suitHeld(held) : LOAN_SUIT,
    // The loan pick and loan reel stand in for tools not owned.
    pick: Math.max(1, tierHeld(held, "pick")),
    drill: tierHeld(held, "drill"),
    reel: tierHeld(held, "reel"),
    rod: tierHeld(held, "rod"),
    hook: tierHeld(held, "hook"),
    tongs: tierHeld(held, "tongs"),
    net: tierHeld(held, "net"),
    lamp: tierHeld(held, "lamp"),
    lined: held("I088"),
  };
}

/** Stacks carried beyond eight (plus the suit's pockets) drag in the water. */
export function cargoDrag(inventory: InventoryState, gear: Gear): boolean {
  const stacks = (inventory.containers.pack ?? []).filter((s) => s !== null).length;
  return stacks > 8 + gear.suit.pockets;
}

export function startDive(dive: DiveState, inventory: InventoryState): Diver {
  const gear = gearOf(inventory);
  dive.dives += 1;
  dive.crab = newCrab(terrainFor(dive.seed).layout.nest);
  dive.bosses = Object.fromEntries(
    terrainFor(dive.seed).layout.arenas.map((a) => [
      a.boss,
      newBoss(a, dive.journal.bosses[a.boss] !== undefined),
    ]),
  );
  dive.diver = {
    x: cellCentre(0),
    y: pxToSub(14),
    vx: 0,
    vy: 0,
    facing: 1,
    aim: [0, 1],
    air: gear.suit.air,
    exposure: 0,
    anchors: [],
    anchorsLeft: REEL[gear.reel]!.anchors,
    mining: null,
    confirmCut: null,
    snagged: false,
    kelpTicks: 0,
    silt: 0,
    pressureTicks: 0,
    haul: [],
    lastSafe: [0, 1],
    estimate: 0,
    lowAir: false,
    rested: [],
    sounded: { cells: [], until: 0 },
    netted: [],
  };
  return dive.diver;
}

function solidAt(dive: DiveState, terrain: Terrain, x: number, y: number, tick: number): boolean {
  return (
    cellAt(dive.edits, terrain, x, y) !== Rock.water || inLift(terrain, x, y, tick, dive.edits)
  );
}

function overlaps(dive: DiveState, terrain: Terrain, x: number, y: number, tick: number): boolean {
  const x0 = Math.floor((x - HALF_W) / TILE_SUB);
  const x1 = Math.floor((x + HALF_W - 1) / TILE_SUB);
  const y0 = Math.floor((y - HALF_H) / TILE_SUB);
  const y1 = Math.floor((y + HALF_H - 1) / TILE_SUB);
  for (let cy = y0; cy <= y1; cy += 1) {
    for (let cx = x0; cx <= x1; cx += 1) if (solidAt(dive, terrain, cx, cy, tick)) return true;
  }
  return false;
}

/** Move one axis in small steps, stopping flush against rock. */
function slide(
  dive: DiveState,
  terrain: Terrain,
  d: Diver,
  axis: "x" | "y",
  by: number,
  tick: number,
) {
  const step = TILE_SUB / 4;
  let left = by;
  while (left !== 0) {
    const part = clamp(left, -step, step);
    const next = { x: d.x, y: d.y, [axis]: d[axis] + part };
    if (overlaps(dive, terrain, next.x, next.y, tick)) {
      if (axis === "x") d.vx = 0;
      else d.vy = 0;
      return;
    }
    d[axis] += part;
    left -= part;
  }
}

/** The fixed end the line runs from: the newest anchor, or the gate. */
export const lineStart = (d: Diver): [number, number] => d.anchors.at(-1) ?? [0, 0];

const zonesAt = (terrain: Terrain, x: number, y: number) =>
  terrain.layout.zones.filter((z) => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1);

function move(
  dive: DiveState,
  terrain: Terrain,
  d: Diver,
  input: DiveInput,
  gear: Gear,
  inventory: InventoryState,
  tick: number,
  events: DiveEvent[],
) {
  let dx = Number(input.right) - Number(input.left);
  const dy = Number(input.down) - Number(input.up);
  if (dx !== 0) d.facing = dx > 0 ? 1 : -1;
  if (dx !== 0 || dy !== 0) d.aim = dy !== 0 && dx === 0 ? [0, dy] : [dx, 0];
  const diagonal = dx !== 0 && dy !== 0;
  const slow = (d.snagged ? 0.15 : 1) * (cargoDrag(inventory, gear) ? 0.75 : 1);
  const scale = (px: number) =>
    Math.round(pxPerSecondToSubPerTick(px) * slow * (diagonal ? 181 / 256 : 1));
  d.vx = approach(d.vx, dx * scale(gear.suit.swim), dx ? ACCEL : DRAG);
  d.vy = approach(d.vy, dy * scale(gear.suit.vertical), dy ? ACCEL : DRAG);
  if (input.hop && !d.snagged) {
    if (dx === 0 && dy === 0) dx = d.facing;
    d.vx += dx * KICK;
    d.vy += dy * KICK;
    events.push({ type: "stroke" });
  }

  const [cx, cy] = centreCell(d);
  let pushX = 0;
  let pushY = 0;
  for (const zone of zonesAt(terrain, cx, cy)) {
    if (zone.kind !== "current") continue;
    const hold = gear.suit.trait === "anchor" ? 0.4 : 1;
    pushX += Math.round(pxPerSecondToSubPerTick(zone.vx ?? 0) * hold);
    pushY += Math.round(pxPerSecondToSubPerTick(zone.vy ?? 0) * hold);
  }

  const before = { x: d.x, y: d.y };
  slide(dive, terrain, d, "x", d.vx + pushX, tick);
  slide(dive, terrain, d, "y", d.vy + pushY, tick);
  d.y = Math.max(HALF_H, d.y);

  // The line runs out: you can turn back or set an anchor.
  const [ax, ay] = lineStart(d);
  const reach = REEL[gear.reel]!.line * TILE_SUB;
  const far = (p: { x: number; y: number }) =>
    Math.hypot(p.x - cellCentre(ax), p.y - cellCentre(ay));
  if (far(d) > reach && far(d) > far(before)) {
    d.x = before.x;
    d.y = before.y;
    d.vx = 0;
    d.vy = 0;
    events.push({ type: "dive_warning", kind: "line" });
  }
}

/** A weight moving into the diver shoves them clear sideways; it never traps. */
function clearOfLifts(dive: DiveState, terrain: Terrain, d: Diver, tick: number) {
  if (!overlaps(dive, terrain, d.x, d.y, tick)) return;
  for (const lift of terrain.layout.lifts) {
    const top = liftTop(lift, tick, dive.edits);
    const [, cy] = centreCell(d);
    if (cy < top - 1 || cy > top + lift.height) continue;
    for (const x of [lift.x - 1, lift.x + lift.width]) {
      if (!solidAt(dive, terrain, x, cy, tick)) {
        d.x = cellCentre(x);
        d.vx = 0;
        d.vy = 0;
        return;
      }
    }
  }
}

/** Mark cells within the lamp's reach as seen. */
function look(dive: DiveState, d: Diver, gear: Gear) {
  const radius = lampReach(gear.lamp, gear.suit) + 3;
  const [cx, cy] = centreCell(d);
  const next = { ...dive.discovered };
  let changed = false;
  for (let y = cy - radius; y <= cy + radius; y += 1) {
    if (y < 0) continue;
    for (let x = cx - radius; x <= cx + radius; x += 1) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > radius * radius) continue;
      const chunk = chunkOf(x, y);
      const key = chunkKey(chunk.cx, chunk.cy);
      const i = indexInChunk(x, y);
      const words = next[key] ?? Array<number>(32).fill(0);
      const bit = 1 << (i % 32);
      if (words[i >> 5]! & bit) continue;
      const copy = [...words];
      copy[i >> 5] = copy[i >> 5]! | bit;
      next[key] = copy;
      changed = true;
    }
  }
  if (changed) dive.discovered = next;
}

export const isSeen = (dive: DiveState, x: number, y: number): boolean => {
  const { cx, cy } = chunkOf(x, y);
  const i = indexInChunk(x, y);
  return ((dive.discovered[chunkKey(cx, cy)]?.[i >> 5] ?? 0) & (1 << (i % 32))) !== 0;
};

/** Cells to swim from a spot back to the gate through water already seen, or null. */
export function wayHome(dive: DiveState, terrain: Terrain, from: [number, number]): number | null {
  const key = (x: number, y: number) => `${x},${y}`;
  const seen = new Set([key(...from)]);
  let frontier: [number, number][] = [from];
  for (let length = 0; frontier.length && seen.size < 30000; length += 1) {
    const next: [number, number][] = [];
    for (const [x, y] of frontier) {
      if (y <= 1 && Math.abs(x) <= 3) return length;
      for (const [dx, dy] of [
        [0, -1],
        [1, 0],
        [-1, 0],
        [0, 1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (ny < 0 || seen.has(key(nx, ny))) continue;
        if (cellAt(dive.edits, terrain, nx, ny) !== Rock.water || !isSeen(dive, nx, ny)) continue;
        seen.add(key(nx, ny));
        next.push([nx, ny]);
      }
    }
    frontier = next;
  }
  return null;
}

/** Air per breath-interval a plain swim costs, with a margin kept back. */
const SWIM_COST = 2;
export function airToReturn(cells: number, gear: Gear, dragged: boolean): number {
  const seconds = (cells * 16) / (gear.suit.swim * (dragged ? 0.75 : 1));
  return Math.ceil(((seconds * 60) / BREATH_TICKS) * (SWIM_COST + (dragged ? 1 : 0)) * 1.25);
}

function breathe(
  dive: DiveState,
  terrain: Terrain,
  d: Diver,
  gear: Gear,
  inventory: InventoryState,
  tick: number,
  events: DiveEvent[],
) {
  const step = Math.floor(tick / BREATH_TICKS);
  const [cx, cy] = centreCell(d);
  const zones = zonesAt(terrain, cx, cy);
  const moving = Math.abs(d.vx) + Math.abs(d.vy) > pxPerSecondToSubPerTick(20);

  // Cold builds in open cold water and eases in a warm niche.
  const warm = zones.some((z) => z.kind === "warm");
  const cold = zones.some((z) => z.kind === "cold") && !warm;
  const before = d.exposure;
  d.exposure = clamp(d.exposure + (cold ? (gear.lined ? 3 : 6) : warm ? -40 : -4), 0, 1000);
  if (before <= 600 && d.exposure > 600) events.push({ type: "dive_warning", kind: "cold" });

  let use = d.mining ? 3 : moving ? SWIM_COST : 1;
  if (cargoDrag(inventory, gear)) use += 1;
  if (d.snagged) use += 1;
  if (d.exposure > 600) use += 2;
  if (gear.suit.trait === "lantern" && step % 2 === 0) use += 1;
  d.air = Math.max(0, d.air - use);

  // Silt rises when something hurries through a startled field and settles when you rest.
  if (
    zones.some((z) => z.kind === "silt") &&
    d.silt === 0 &&
    Math.abs(d.vy) > pxPerSecondToSubPerTick(60)
  ) {
    d.silt = 600;
    events.push({ type: "dive_warning", kind: "silt" });
  }

  const limit = BAND_DEPTH[gear.suit.band];
  if (cy > limit) {
    if (d.pressureTicks === 0) events.push({ type: "dive_warning", kind: "pressure" });
    d.pressureTicks += 1;
  } else d.pressureTicks = Math.max(0, d.pressureTicks - 2);

  look(dive, d, gear);
  if (step % 6 === 0) {
    // In a quiet field the markers stop answering: only your own line shows the way.
    const cells = zones.some((z) => z.kind === "quiet") ? null : wayHome(dive, terrain, [cx, cy]);
    d.estimate = cells === null ? null : airToReturn(cells, gear, cargoDrag(inventory, gear));
    const low = d.estimate === null ? d.air < gear.suit.air / 4 : d.estimate >= d.air;
    if (low && !d.lowAir) events.push({ type: "dive_warning", kind: "low_air" });
    d.lowAir = low;
  }
  if (!overlaps(dive, terrain, d.x, d.y, tick) && d.silt === 0 && d.exposure < 300)
    d.lastSafe = [cx, cy];

  const region = regionIndexAt(cy);
  if (cy > 2 && !dive.journal.regions.includes(region)) {
    dive.journal = { ...dive.journal, regions: [...dive.journal.regions, region] };
    events.push({ type: "region_entered", region });
  }
  if (cy > dive.journal.deepest) dive.journal = { ...dive.journal, deepest: cy };
  for (const landmark of terrain.layout.landmarks) {
    if (dive.journal.landmarks.includes(landmark.name)) continue;
    if (Math.abs(landmark.x - cx) + Math.abs(landmark.y - cy) > 6) continue;
    dive.journal = { ...dive.journal, landmarks: [...dive.journal.landmarks, landmark.name] };
    events.push({ type: "landmark_seen", name: landmark.name });
  }
  // A shelter gives back some air once a dive.
  for (const shelter of terrain.layout.shelters) {
    const id = `${shelter.x},${shelter.y}`;
    if (d.rested.includes(id) || Math.abs(shelter.x - cx) > 2 || Math.abs(shelter.y - cy) > 2)
      continue;
    d.rested = [...d.rested, id];
    d.air = Math.max(d.air, Math.round(gear.suit.air * 0.5));
  }
}

/** A vent fires on its count; rock between you and it takes the blow. */
function vents(dive: DiveState, terrain: Terrain, d: Diver, tick: number, events: DiveEvent[]) {
  const [cx, cy] = centreCell(d);
  for (const vent of terrain.layout.vents) {
    if ((tick + vent.offset) % vent.period !== 0) continue;
    const dx = cx - vent.x;
    const dy = cy - vent.y;
    const distance = Math.hypot(dx, dy);
    if (distance > vent.radius) continue;
    let shielded = false;
    for (let i = 1; i < distance && !shielded; i += 1) {
      const x = Math.round(vent.x + (dx * i) / distance);
      const y = Math.round(vent.y + (dy * i) / distance);
      shielded = cellAt(dive.edits, terrain, x, y) !== Rock.water;
    }
    if (shielded) continue;
    d.air = Math.max(0, d.air - 240);
    d.vx = Math.round((dx / Math.max(1, distance)) * pxPerSecondToSubPerTick(120));
    d.vy = Math.round((dy / Math.max(1, distance)) * pxPerSecondToSubPerTick(120));
    events.push({ type: "scalded" });
  }
}

function snag(terrain: Terrain, d: Diver, events: DiveEvent[]) {
  const [cx, cy] = centreCell(d);
  const moving = Math.abs(d.vx) + Math.abs(d.vy) > pxPerSecondToSubPerTick(20);
  if (
    d.snagged ||
    d.haul.length === 0 ||
    !moving ||
    !zonesAt(terrain, cx, cy).some((z) => z.kind === "kelp")
  ) {
    d.kelpTicks = 0;
    return;
  }
  d.kelpTicks += 1;
  if (d.kelpTicks >= 90) {
    d.snagged = true;
    d.kelpTicks = 0;
    events.push({ type: "snagged" });
  }
}

const adjacent = (d: Diver, x: number, y: number, reach = REACH) =>
  Math.hypot(cellCentre(x) - d.x, cellCentre(y) - d.y) <= reach;

/** Put salvage in the pack, or leave it where it can be fetched. */
function gather(
  dive: DiveState,
  d: Diver,
  inventory: InventoryState,
  item: ItemId,
  at: [number, number],
  events: DiveEvent[],
): InventoryState {
  const next = giveItems(inventory, item, 1, ["pack"]);
  if (!next) {
    leaveCache(dive, at, [{ item, count: 1 }]);
    events.push({ type: "dive_warning", kind: "full" }, { type: "cache_left" });
    return inventory;
  }
  const held = d.haul.find((s) => s.item === item);
  d.haul = held
    ? d.haul.map((s) => (s === held ? { item, count: s.count + 1 } : s))
    : [...d.haul, { item, count: 1 }];
  return next;
}

/** Add to a cache close by, or start one. Nothing is ever duplicated or lost. */
export function leaveCache(dive: DiveState, at: [number, number], items: Stock[]): void {
  if (items.length === 0) return;
  const [x, y] = at;
  const near = dive.caches.find((c) => Math.abs(c.x - x) + Math.abs(c.y - y) <= 4);
  if (near) {
    const merged = [...near.items];
    for (const add of items) {
      const i = merged.findIndex((s) => s.item === add.item);
      if (i >= 0) merged[i] = { item: add.item, count: merged[i]!.count + add.count };
      else merged.push({ ...add });
    }
    dive.caches = dive.caches.map((c) => (c === near ? { ...c, items: merged } : c));
    return;
  }
  dive.caches = [...dive.caches, { id: dive.nextCache, x, y, items: items.map((s) => ({ ...s })) }];
  dive.nextCache += 1;
}

function recover(
  dive: DiveState,
  cache: Cache,
  inventory: InventoryState,
  events: DiveEvent[],
): InventoryState {
  let next = inventory;
  const left: Stock[] = [];
  let count = 0;
  for (const stock of cache.items) {
    let taken = 0;
    while (taken < stock.count) {
      const given = giveItems(next, stock.item, 1, ["pack"]);
      if (!given) break;
      next = given;
      taken += 1;
    }
    count += taken;
    if (taken < stock.count) left.push({ item: stock.item, count: stock.count - taken });
  }
  dive.caches = left.length
    ? dive.caches.map((c) => (c === cache ? { ...c, items: left } : c))
    : dive.caches.filter((c) => c !== cache);
  events.push({ type: "cache_recovered", count });
  if (left.length) events.push({ type: "dive_warning", kind: "full" });
  return next;
}

/** What rock takes to break with the tools in hand, or why it will not. */
function cutting(
  gear: Gear,
  rock: number,
): { power: number; total: number } | "needs_pick" | "needs_drill" | "unbreakable" {
  const spec = ROCKS[rock]!;
  if (spec.needs === "never") return "unbreakable";
  if (spec.needs === "drill") {
    return gear.drill ? { power: 2 + gear.drill, total: spec.hardness } : "needs_drill";
  }
  if (gear.pick < spec.needs) return "needs_pick";
  return { power: gear.pick, total: spec.hardness };
}

/** The nearest find within arm's reach, preferring the way you face. */
export function findNear(dive: DiveState, terrain: Terrain, d: Diver): [number, number] | null {
  const [cx, cy] = centreCell(d);
  let best: { at: [number, number]; score: number } | null = null;
  for (let y = cy - 2; y <= cy + 2; y += 1) {
    for (let x = cx - 2; x <= cx + 2; x += 1) {
      if (!adjacent(d, x, y) || !depositAt(dive.edits, terrain, x, y)) continue;
      const facing = (x - cx) * d.aim[0] + (y - cy) * d.aim[1] > 0 ? 0 : 1;
      const score = facing * 100 + Math.hypot(cellCentre(x) - d.x, cellCentre(y) - d.y) / TILE_SUB;
      if (!best || score < best.score) best = { at: [x, y], score };
    }
  }
  return best?.at ?? null;
}

export type DiveFocus =
  | { kind: "release" }
  | { kind: "surface" }
  | { kind: "switch"; id: string; on: boolean }
  | { kind: "trace"; item: ItemId; x: number; y: number }
  | { kind: "cache"; cache: Cache }
  | { kind: "find"; item: ItemId; x: number; y: number }
  | { kind: "rock"; rock: number; x: number; y: number }
  | { kind: "fish"; item: ItemId }
  | { kind: "net"; item: ItemId; x: number; y: number }
  | { kind: "bait"; item: ItemId }
  | { kind: "redirect" }
  | { kind: "flag"; index: number }
  | { kind: "listen" }
  | { kind: "hoard" }
  | { kind: "rival" };

/** Something in the pack a crab would take: a live fish or a feed cake. */
const baitIn = (inventory: InventoryState): ItemId | null =>
  (inventory.containers.pack ?? []).find(
    (s) => s && (s.item === "I454" || (fishSpec(s.item)?.space ?? 0) > 0),
  )?.item ?? null;

/** What interacting would do right now, for the prompt and for the press. */
export function diveFocus(dive: DiveState, inventory: InventoryState): DiveFocus | null {
  const d = dive.diver;
  if (!d) return null;
  const terrain = terrainFor(dive.seed);
  const gear = gearOf(inventory);
  const [cx, cy] = centreCell(d);
  if (d.snagged) return { kind: "release" };
  const big = bossFocus(dive, terrain, d);
  if (big) return big;
  if (cy <= 1 && Math.abs(cx) <= 3) return { kind: "surface" };
  if (dive.visitor && !dive.visitor.met && adjacent(d, dive.visitor.x, dive.visitor.y, REACH * 2))
    return { kind: "rival" };
  if (!dive.hoardTaken && adjacent(d, terrain.layout.hoard.x, terrain.layout.hoard.y))
    return { kind: "hoard" };
  const crab = dive.crab;
  const bait = crab && crab.mood !== "feed" ? baitIn(inventory) : null;
  if (bait && Math.hypot(crab!.x - d.x, crab!.y - d.y) <= 8 * TILE_SUB)
    return { kind: "bait", item: bait };
  const gateSwitch = terrain.layout.switches.find((s) => adjacent(d, s.x, s.y));
  if (gateSwitch)
    return {
      kind: "switch",
      id: gateSwitch.gate,
      on: Boolean(dive.edits.switches[gateSwitch.gate]),
    };
  const trace = terrain.layout.traces.find(
    (t) => !dive.journal.traces.includes(t.item) && adjacent(d, t.x, t.y),
  );
  if (trace) return { kind: "trace", item: trace.item, x: trace.x, y: trace.y };
  const reach = gear.hook ? REACH * 2 : REACH;
  const cache = dive.caches.find((c) => adjacent(d, c.x, c.y, reach));
  if (cache) return { kind: "cache", cache };
  const find = findNear(dive, terrain, d);
  if (find)
    return { kind: "find", item: depositAt(dive.edits, terrain, ...find)!, x: find[0], y: find[1] };
  const [ax, ay] = [cx + d.aim[0], cy + d.aim[1]];
  const rock = cellAt(dive.edits, terrain, ax, ay);
  if (rock !== Rock.water && adjacent(d, ax, ay)) return { kind: "rock", rock, x: ax, y: ay };
  const school = terrain.layout.schools.find(
    (s) => Math.abs(s.x - cx) <= 3 && Math.abs(s.y - cy) <= 3,
  );
  if (school) {
    // A net takes one live fish from a school each dive; protected animals are only noted.
    if (gear.net && fishSpec(school.item)!.space > 0 && !d.netted.includes(school.item)) {
      return { kind: "net", item: school.item, x: cx, y: cy };
    }
    if (!dive.journal.fish.includes(school.item)) return { kind: "fish", item: school.item };
  }
  return null;
}

/** What the nearest of the three will let you do. */
function bossFocus(dive: DiveState, terrain: Terrain, d: Diver): DiveFocus | null {
  for (const a of terrain.layout.arenas) {
    const boss = dive.bosses[a.boss];
    if (!boss || boss.mood === "done") continue;
    if (a.boss === "porter" && boss.mood === "cool") {
      if (Math.hypot(boss.x - d.x, boss.y - d.y) <= 2.5 * TILE_SUB) return { kind: "redirect" };
    }
    if (a.boss === "bellwether") {
      const i = a.switches.findIndex((s, k) => adjacent(d, s.x, s.y) && !(k < 2 && boss.flags[k]));
      if (i >= 0) return { kind: "flag", index: i };
    }
    if (a.boss === "receiver" && boss.windows >= WINDOWS_NEEDED) {
      if (Math.hypot(boss.x - d.x, boss.y - d.y) <= 8 * TILE_SUB) return { kind: "listen" };
    }
  }
  return null;
}

/** Close an encounter and hand over what it was keeping. */
export function resolveBoss(
  dive: DiveState,
  inventory: InventoryState,
  id: BossId,
  how: Resolution,
  events: DiveEvent[],
): InventoryState {
  const boss = dive.bosses[id];
  const arena = terrainFor(dive.seed).layout.arenas.find((a) => a.boss === id)!;
  if (dive.journal.bosses[id] || !dive.diver) return inventory;
  dive.journal = { ...dive.journal, bosses: { ...dive.journal.bosses, [id]: how } };
  if (boss) boss.mood = "done";
  events.push({ type: "boss_resolved", boss: id, how });
  let held = inventory;
  const at: [number, number] = [arena.cache.x, arena.cache.y];
  for (const [item, count] of REWARDS[id]) {
    for (let i = 0; i < count; i += 1) held = gather(dive, dive.diver, held, item, at, events);
  }
  return held;
}

const HOARD: readonly Stock[] = [
  { item: "I062", count: 2 },
  { item: "I063", count: 2 },
  { item: "I113", count: 1 },
];

function interact(
  dive: DiveState,
  inventory: InventoryState,
  events: DiveEvent[],
  tick: number,
): { inventory: InventoryState; surfaced: boolean } {
  const d = dive.diver!;
  const terrain = terrainFor(dive.seed);
  const gear = gearOf(inventory);
  const focus = diveFocus(dive, inventory);
  const keep = { inventory, surfaced: false };
  if (!focus) {
    events.push({ type: "dive_refused", reason: "nothing" });
    return keep;
  }
  switch (focus.kind) {
    case "release":
      d.snagged = false;
      events.push({ type: "released" });
      return keep;
    case "surface":
      return { inventory, surfaced: true };
    case "switch": {
      const on = !dive.edits.switches[focus.id];
      dive.edits = { ...dive.edits, switches: { ...dive.edits.switches, [focus.id]: on } };
      events.push({ type: "switch_set", on });
      return keep;
    }
    case "trace": {
      dive.journal = { ...dive.journal, traces: [...dive.journal.traces, focus.item] };
      events.push({ type: "trace_found", item: focus.item });
      return {
        inventory: gather(dive, d, inventory, focus.item, [focus.x, focus.y], events),
        surfaced: false,
      };
    }
    case "cache":
      return { inventory: recover(dive, focus.cache, inventory, events), surfaced: false };
    case "find": {
      // Vent crust is too hot to take by hand.
      if (focus.item === "I031" && !gear.tongs) {
        events.push({ type: "dive_refused", reason: "needs_tongs" });
        return keep;
      }
      d.mining = { x: focus.x, y: focus.y, progress: 0, total: DEPOSIT_HARDNESS, find: focus.item };
      return keep;
    }
    case "rock": {
      const tool = cutting(gear, focus.rock);
      if (typeof tool === "string") {
        events.push({ type: "dive_refused", reason: tool });
        return keep;
      }
      const spot = `${focus.x},${focus.y}`;
      const anchored = d.anchors.some(
        ([x, y]) => Math.abs(x - focus.x) + Math.abs(y - focus.y) === 1,
      );
      if (anchored && d.confirmCut !== spot) {
        d.confirmCut = spot;
        events.push({ type: "dive_warning", kind: "anchor_rock" });
        return keep;
      }
      d.mining = { x: focus.x, y: focus.y, progress: 0, total: tool.total, find: null };
      return keep;
    }
    case "net": {
      d.netted = [...d.netted, focus.item];
      if (!dive.journal.fish.includes(focus.item)) {
        dive.journal = { ...dive.journal, fish: [...dive.journal.fish, focus.item] };
      }
      events.push({ type: "fish_netted", item: focus.item });
      const at: [number, number] = [focus.x, focus.y];
      return { inventory: gather(dive, d, inventory, focus.item, at, events), surfaced: false };
    }
    case "redirect":
      return {
        inventory: resolveBoss(dive, inventory, "porter", "redirected", events),
        surfaced: false,
      };
    case "flag": {
      const boss = dive.bosses.bellwether!;
      if (focus.index === 2) {
        return {
          inventory: resolveBoss(dive, inventory, "bellwether", "disabled", events),
          surfaced: false,
        };
      }
      boss.flags[focus.index] = true;
      events.push({ type: "boss_flag", set: boss.flags.filter(Boolean).length });
      if (!boss.flags.every(Boolean)) return keep;
      return {
        inventory: resolveBoss(dive, inventory, "bellwether", "rerouted", events),
        surfaced: false,
      };
    }
    case "listen":
      events.push({ type: "boss_ready" });
      return keep;
    case "bait": {
      const next = takeItems(inventory, [[focus.item, 1]], ["pack"]);
      if (!next) return keep;
      dive.crab!.fedUntil = tick + 1800;
      events.push({ type: "bait_dropped" });
      return { inventory: next, surfaced: false };
    }
    case "hoard": {
      dive.hoardTaken = true;
      events.push({ type: "hoard_taken" });
      const at: [number, number] = [terrain.layout.hoard.x, terrain.layout.hoard.y];
      let held = inventory;
      for (const stock of HOARD) {
        for (let i = 0; i < stock.count; i += 1)
          held = gather(dive, d, held, stock.item, at, events);
      }
      return { inventory: held, surfaced: false };
    }
    case "rival": {
      dive.visitor!.met = true;
      events.push({ type: "rival_hailed" });
      return keep;
    }
    case "fish":
      dive.journal = { ...dive.journal, fish: [...dive.journal.fish, focus.item] };
      events.push({ type: "fish_seen", item: focus.item });
      return keep;
  }
}

function work(dive: DiveState, inventory: InventoryState, events: DiveEvent[]): InventoryState {
  const d = dive.diver!;
  const job = d.mining;
  if (!job) return inventory;
  const terrain = terrainFor(dive.seed);
  const gear = gearOf(inventory);
  const rock = cellAt(dive.edits, terrain, job.x, job.y);
  if (rock === Rock.water || !adjacent(d, job.x, job.y, REACH + TILE_SUB / 4)) {
    d.mining = null;
    return inventory;
  }
  const power = job.find ? gear.pick : (cutting(gear, rock) as { power: number }).power;
  job.progress += power;
  if (job.progress % 30 < power) events.push({ type: "stroke" });
  if (job.progress < job.total) return inventory;
  d.mining = null;
  d.confirmCut = null;
  dig(dive.edits, job.x, job.y);
  events.push({ type: "mined", item: job.find });
  const next = job.find ? gather(dive, d, inventory, job.find, [job.x, job.y], events) : inventory;
  // Whatever tool did the cutting wears.
  const needs = ROCKS[rock]!.needs;
  const tool = needs === "drill" ? toolItem("drill", gear.drill as 1) : null;
  const pick =
    !tool && tierHeld(has(next), "pick")
      ? toolItem("pick", tierHeld(has(next), "pick") as 1)
      : null;
  const worn = tool ?? pick;
  if (!worn) return next;
  const result = useTool(dive, next, worn);
  if (result.broken) events.push({ type: "tool_broken", item: worn });
  return result.inventory;
}

function setAnchor(dive: DiveState, d: Diver, events: DiveEvent[]) {
  const terrain = terrainFor(dive.seed);
  const [cx, cy] = centreCell(d);
  const holds = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ].some(([dx, dy]) => cellAt(dive.edits, terrain, cx + dx!, cy + dy!) !== Rock.water);
  if (d.anchorsLeft === 0 || !holds) {
    events.push({ type: "dive_refused", reason: "no_anchor" });
    return;
  }
  d.anchorsLeft -= 1;
  d.anchors = [...d.anchors, [cx, cy]];
  events.push({ type: "anchor_set" });
}

function sound(dive: DiveState, inventory: InventoryState, tick: number, events: DiveEvent[]) {
  const d = dive.diver!;
  const terrain = terrainFor(dive.seed);
  const [cx, cy] = centreCell(d);
  const quiet = zonesAt(terrain, cx, cy).some((z) => z.kind === "quiet");
  const radius = quiet ? 0 : 4 + gearOf(inventory).rod * 3;
  const cells: [number, number][] = [];
  for (let y = cy - radius; y <= cy + radius; y += 1) {
    for (let x = cx - radius; x <= cx + radius; x += 1) {
      if (
        (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius &&
        depositAt(dive.edits, terrain, x, y)
      ) {
        cells.push([x, y]);
      }
    }
  }
  d.sounded = { cells, until: tick + 600 };
  events.push({ type: "sounded", count: cells.length });
}

/** Rock in the way of a straight line between two points. */
function screened(
  dive: DiveState,
  terrain: Terrain,
  a: { x: number; y: number },
  b: { x: number; y: number },
) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (TILE_SUB / 2));
  for (let i = 1; i < steps; i += 1) {
    const x = Math.floor((a.x + ((b.x - a.x) * i) / steps) / TILE_SUB);
    const y = Math.floor((a.y + ((b.y - a.y) * i) / steps) / TILE_SUB);
    if (cellAt(dive.edits, terrain, x, y) !== Rock.water) return true;
  }
  return false;
}

/** The three below: each acts only near its own chamber, and reaching the cache goes round it. */
function encounters(
  dive: DiveState,
  terrain: Terrain,
  d: Diver,
  inventory: InventoryState,
  env: { lit: boolean; bite?: number },
  events: DiveEvent[],
): InventoryState {
  let held = inventory;
  const [cx, cy] = centreCell(d);
  for (const a of terrain.layout.arenas) {
    const boss = dive.bosses[a.boss];
    if (!boss || boss.mood === "done" || Math.abs(cx - a.x) > 14 || Math.abs(cy - a.y) > 9)
      continue;
    if (Math.abs(cx - a.cache.x) <= 1 && Math.abs(cy - a.cache.y) <= 1) {
      held = resolveBoss(dive, held, a.boss, "bypassed", events);
      continue;
    }
    const result = stepBoss(boss, a, {
      diver: d,
      lit: env.lit,
      covered: a.boss === "receiver" && screened(dive, terrain, boss, d),
    });
    if (result.telegraph) events.push({ type: "boss_telegraph", boss: a.boss });
    if (result.window !== undefined) events.push({ type: "boss_window", count: result.window });
    if (result.hit) {
      d.air = Math.max(0, d.air - Math.round(result.hit.air * (env.bite ?? 1)));
      d.vx = result.hit.vx;
      d.vy = result.hit.vy;
      events.push({ type: "boss_hit", boss: a.boss });
    }
    if (result.waited) held = resolveBoss(dive, held, a.boss, "waited", events);
  }
  return held;
}

/** The warden crab's turn: a warning first, and a bite that takes air, not life. */
function animal(
  dive: DiveState,
  d: Diver,
  env: { slack: boolean; lit: boolean; bite?: number },
  tick: number,
  events: DiveEvent[],
) {
  const crab = dive.crab;
  if (!crab) return;
  const signal = stepCrab(crab, d, env, tick);
  if (signal === "warning") events.push({ type: "creature_warning" });
  if (signal === "hit") {
    d.air = Math.max(0, d.air - Math.round(300 * (env.bite ?? 1)));
    const away = Math.sign(d.x - crab.x) || 1;
    d.vx = away * pxPerSecondToSubPerTick(120);
    d.vy = -pxPerSecondToSubPerTick(40);
    events.push({ type: "creature_hit" });
  }
}

export function stepDive(
  dive: DiveState,
  inventory: InventoryState,
  input: DiveInput,
  tick: number,
  env: { slack: boolean; lit: boolean; bite?: number } = { slack: false, lit: false },
): DiveStep {
  const d = dive.diver!;
  const terrain = terrainFor(dive.seed);
  const gear = gearOf(inventory);
  const events: DiveEvent[] = [];
  let held = inventory;

  move(dive, terrain, d, input, gear, inventory, tick, events);
  clearOfLifts(dive, terrain, d, tick);
  if (d.mining && (input.left || input.right || input.up || input.down)) d.mining = null;
  if (input.interact) {
    const result = interact(dive, held, events, tick);
    held = result.inventory;
    if (result.surfaced) return { inventory: held, events, outcome: "surfaced" };
  }
  if (input.anchor) setAnchor(dive, d, events);
  if (input.scan) sound(dive, held, tick, events);
  held = work(dive, held, events);
  vents(dive, terrain, d, tick, events);
  snag(terrain, d, events);
  animal(dive, d, env, tick, events);
  held = encounters(dive, terrain, d, held, env, events);
  if (d.silt > 0) d.silt = Math.max(0, d.silt - (Math.abs(d.vx) + Math.abs(d.vy) === 0 ? 3 : 1));
  if (tick % BREATH_TICKS === 0) breathe(dive, terrain, d, gear, held, tick, events);

  const [, cy] = centreCell(d);
  if (d.air <= 0) return { inventory: held, events, outcome: "air" };
  if (cy > BAND_DEPTH[gear.suit.band] + 8 || d.pressureTicks > 60) {
    return { inventory: held, events, outcome: "pressure" };
  }
  return { inventory: held, events, outcome: null };
}

/** A rescue leaves this dive's haul where it can be fetched and keeps tools and records. */
export function abandon(dive: DiveState, inventory: InventoryState): InventoryState {
  const d = dive.diver!;
  let next = inventory;
  const dropped: Stock[] = [];
  for (const { item, count } of d.haul) {
    // Archive traces are kept: they are the record, not cargo.
    if (getItem(item).bound) continue;
    const held = Math.min(count, countItem(next, item, "pack"));
    const taken = held > 0 ? takeItems(next, [[item, held]], ["pack"]) : null;
    if (taken) {
      next = taken;
      dropped.push({ item, count: held });
    }
  }
  leaveCache(dive, d.lastSafe, dropped);
  dive.diver = null;
  return next;
}
