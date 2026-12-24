/**
 * Deciding what to do next. Every option is scored from need, skill, deadline, travel and the
 * player's priorities; the choice and what it beat are kept so the player can read them.
 */
import { DISHES } from "../../content/food";
import { getItem } from "../../content/items";
import {
  BEDS,
  residentSpec,
  SEATS,
  type JobKind,
  type ResidentSpec,
  type Spot,
} from "../../content/residents";
import { TILE_SUB } from "../../core/units";
import { devicesOf, PARTS_PER_UNIT, type Order } from "../station/state";
import { countItem } from "../inventory/inventory";
import type { World } from "../world";
import { chooseDish } from "./kitchen";
import { cropOf, cropToSort, seedToSow, thirsty, waterNeed } from "./garden";
import { blocksOf, dangerAt, refugeFor } from "../hazard/safety";
import { findRoute, onFloor, routeCost, type Leg } from "./nav";
import type { Resident, Task } from "./state";
import { fishCount, feedNeed } from "./tank";

export const BED_COLUMNS = [19, 20, 21, 22, 24, 25, 26, 27];
export const BED_ROW = 16;
export const bedSpot = (cell: number): Spot => ({ column: BED_COLUMNS[cell]!, floorRow: BED_ROW });
export const SPOTS = {
  barrel: { column: 29.6, floorRow: 16 },
  range: { column: 66.5, floorRow: 23 },
  bench: { column: 46, floorRow: 30 },
  counter: { column: 61.5, floorRow: 23 },
  tank: { column: 31.5, floorRow: 30 },
  dynamo: { column: 28.5, floorRow: 30 },
} as const satisfies Record<string, Spot>;

export const SUPPER = [18 * 60, 19 * 60 + 30] as const;

export interface Clock {
  day: number;
  minute: number;
  /** Minutes since the first midnight. */
  now: number;
}

export function clockOf(world: World): Clock {
  const { day, minute } = world.calendar.snapshot();
  return { day, minute, now: (day - 1) * 1440 + minute };
}

export const within = (m: number, [from, to]: readonly [number, number]) =>
  from <= to ? m >= from && m < to : m >= from || m < to;

export const asleepHours = (spec: ResidentSpec, minute: number) => within(minute, spec.sleep);
export const onShift = (spec: ResidentSpec, minute: number) => within(minute, spec.shift);

export function mealWindows(spec: ResidentSpec): readonly (readonly [number, number])[] {
  const wake = spec.sleep[1];
  return [[wake, wake + 90], [spec.lunch, spec.lunch + 75], SUPPER];
}

export function openMeal(spec: ResidentSpec, minute: number): number | null {
  const i = mealWindows(spec).findIndex((w) => within(minute, w));
  return i < 0 ? null : i;
}

export const mealKey = (day: number, window: number) => day * 4 + window;

/** Portions wanted for meals open now or coming within two hours. */
export function demand(world: World, clock: Clock): number {
  let wanted = 0;
  for (const r of world.crew.residents) {
    const next = mealWindows(residentSpec(r.id)).findIndex(([from, to]) =>
      within(clock.minute, [(from + 1320) % 1440, to]),
    );
    if (next >= 0 && !r.ate.includes(mealKey(clock.day, next))) wanted += 1;
  }
  return wanted - world.crew.counter.length;
}

const column = (r: Resident) => r.x / TILE_SUB - 0.5;

/** Where a resident is standing, if on a floor. */
export function whereIs(r: Resident): Spot | null {
  if (r.y % TILE_SUB !== 0) return null;
  const spot = { column: column(r), floorRow: r.y / TILE_SUB };
  return onFloor(spot) ? spot : null;
}

export interface Option {
  task: Task;
  resources: string[];
  why: string;
}

export interface Passed {
  label: string;
  why: string;
  job?: JobKind | null;
}

export interface Plan {
  best: (Option & { route: Leg[] }) | null;
  passed: Passed[];
}

const task = (partial: Partial<Task> & Pick<Task, "kind" | "label" | "spot" | "score">): Task => ({
  job: null,
  progress: 0,
  total: 0,
  until: Number.MAX_SAFE_INTEGER,
  ...partial,
});

/** Stored charge as a share of what the banks hold. */
export function chargeShare(world: World): number {
  const banks = devicesOf(world.station, "bank");
  if (!banks.length) return 0;
  return banks.reduce((n, b) => n + b.charge, 0) / (banks.length * 600 * PARTS_PER_UNIT);
}

const PRIORITY_SCALE = [0, 0.75, 1, 1.25];

const ORDER_NAMES: Record<Order["kind"], string> = {
  repair: "Mending",
  build: "Fitting",
  dismantle: "Taking down",
  rotate: "Turning",
  douse: "Beating out the fire",
  patch: "Patching the seam",
  bail: "Bailing",
  service: "Servicing",
  deck: "Raising the deck",
  move: "Shifting a machine",
};

/** Danger, the muster, a crewmate down, fire and water: none of these wait for a shift. */
function emergencies(
  world: World,
  r: Resident,
  clock: Clock,
  list: Option[],
  passed: Passed[],
): void {
  const from = whereIs(r);
  if (!from) return;
  const blocks = blocksOf(world);
  const danger = dangerAt(world, from.column, from.floorRow);
  const mustering = world.crew.muster;
  if (danger || mustering) {
    const refuge = refugeFor(world, from, blocks, mustering && !danger);
    if (refuge) {
      list.push({
        task: task({
          kind: danger ? "flee" : "muster",
          label: danger ? `Getting clear to ${refuge.name}` : `Sheltering at ${refuge.name}`,
          spot: refuge.spot,
          score: danger ? 3000 : 2500,
          until: clock.now + 20,
        }),
        resources: [],
        why: danger
          ? { fire: "Fire close by.", air: "The air's gone bad.", water: "The water's up." }[danger]
          : "The muster is on.",
      });
    } else passed.push({ label: "Getting clear", why: "Nowhere safe to reach." });
  }

  for (const other of world.crew.residents) {
    if (other === r || other.hurt === null) continue;
    const spot = whereIs(other);
    if (!spot || dangerAt(world, spot.column, spot.floorRow) === "fire") continue;
    const name = residentSpec(other.id).name;
    list.push({
      task: task({
        kind: "rescue",
        label: `Getting ${name} up`,
        spot,
        score: 2600,
        total: 240,
        partner: other.id,
      }),
      resources: [`rescue:${other.id}`],
      why: `${name} is down.`,
    });
  }

  for (const order of world.station.orders) {
    if (order.kind !== "douse" && order.kind !== "bail") continue;
    // Whichever side of the fire can be reached.
    const sides = order.kind === "douse" ? [order.x - 1.2, order.x + 1.2] : [order.x];
    const column =
      sides.find((c) =>
        findRoute(from, { column: c, floorRow: order.floorRow }, blocks.ladders, blocks.spans),
      ) ?? sides[0]!;
    list.push({
      task: task({
        kind: "order",
        label: ORDER_NAMES[order.kind],
        spot: { column, floorRow: order.floorRow },
        score: order.kind === "douse" ? 2200 : 900,
        order: order.id,
      }),
      resources: [`order:${order.id}`],
      why: order.kind === "douse" ? "Something is burning." : "Water on the floor.",
    });
  }
}

/** Every option open to one resident this moment, unscored by travel and not yet reserved. */
function options(world: World, r: Resident, clock: Clock, passed: Passed[]): Option[] {
  const crew = world.crew;
  const spec = residentSpec(r.id);
  const bed = BEDS.find((b) => b.id === spec.bed)!;
  const list: Option[] = [];
  const add = (option: Option) => list.push(option);
  const { satiety, energy, social } = r.needs;
  const protectedBreak = (crew.protected[r.id] ?? 0) > clock.now;

  if (r.hurt !== null) return list;
  emergencies(world, r, clock, list, passed);

  // Sleep, on the clock or when spent. The standby watch stays up while you're away.
  const onWatch = crew.watch === r.id && world.place !== "rig" && energy > 1500;
  const night = !onWatch && asleepHours(spec, clock.minute);
  if (energy < 1000 || (night && energy < 9800)) {
    const wake = spec.sleep[1];
    const until = clock.now + ((wake - clock.minute + 1440) % 1440 || 480);
    add({
      task: task({
        kind: "sleep",
        label: "Sleeping",
        spot: bed.spot,
        score: energy < 1000 ? 1000 : 600,
        until: energy < 1000 ? clock.now + 300 : until,
      }),
      resources: [`bed:${bed.id}`],
      why: energy < 1000 ? "Too tired to go on." : "It's their night.",
    });
  }

  // Meals.
  const window = openMeal(spec, clock.minute);
  // Meals are taken when hunger warrants them, about two a day.
  const due = window !== null && !r.ate.includes(mealKey(clock.day, window)) && satiety < 7000;
  if (satiety < 3500 || due) {
    const score = satiety < 1500 ? 900 : due ? 520 + Math.floor((9000 - satiety) / 100) : 480;
    const seat = SEATS.findIndex(
      (_, i) => !crew.leases.some((l) => l.resource === `seat:${i}` && l.owner !== r.id),
    );
    const end = window === null ? 0 : mealWindows(spec)[window]![1];
    const closing = window !== null && within(clock.minute, [(end + 1420) % 1440, end]);
    const raw = satiety < 3500 || closing;
    if (seat < 0) passed.push({ label: "Eating", why: "No seat free." });
    else if (crew.counter.length || (raw && produceInPantry(world))) {
      add({
        task: task({
          kind: "eat",
          label: crew.counter.length ? "Eating at the table" : "Eating something raw",
          spot: SEATS[seat]!,
          score,
          total: 270,
        }),
        resources: [`seat:${seat}`],
        why: satiety < 3500 ? "Hungry." : "It's mealtime.",
      });
    } else passed.push({ label: "Eating", why: "The counter is empty." });
  }

  // Their own habit, which can be protected.
  const habit = spec.habit;
  if (!night && within(clock.minute, [habit.minute, habit.minute + habit.duration])) {
    add({
      task: task({
        kind: "habit",
        label: habit.label,
        spot: habit.spot,
        score: protectedBreak ? 870 : 450,
        until: clock.now + (habit.minute + habit.duration - clock.minute),
      }),
      resources: [],
      why: protectedBreak ? "Their break is protected." : "Their own time.",
    });
  }

  // Work, when on shift or asked, or when nobody else would.
  const assigned = crew.assigned[r.id];
  const working = onShift(spec, clock.minute);
  const work = (job: JobKind, option: Omit<Option, "task"> & { task: Task }) => {
    const priority = crew.priorities[job];
    if (priority === 0) {
      passed.push({ label: option.task.label, why: "Switched off in priorities.", job });
      return;
    }
    if (protectedBreak) {
      passed.push({ label: option.task.label, why: "Keeping a protected break.", job });
      return;
    }
    if (world.hazards.storm?.blowing && option.task.spot.floorRow === 16) {
      passed.push({ label: option.task.label, why: "A squall is on the open deck.", job });
      return;
    }
    let score = option.task.score + (spec.skill[job] ?? 0) * 30;
    score *= PRIORITY_SCALE[priority]!;
    if (energy < 2500) score -= 200;
    if (assigned === job) score += 600;
    add({ ...option, task: { ...option.task, job, score: Math.round(score) } });
  };
  const free = (job: JobKind) => working || assigned === job;

  const hungryCounter = window !== null && crew.counter.length === 0;
  const short = demand(world, clock) > 0;
  const resume = crew.cooking !== null;
  if ((free("cook") || hungryCounter) && !night && (short || resume)) {
    const dish = crew.cooking
      ? DISHES.find((d) => d.item === crew.cooking!.dish)!
      : chooseDish(world.inventory, crew.lastDish)?.dish;
    if (!dish) passed.push({ label: "Cooking", why: "The pantry can't make a dish.", job: "cook" });
    else {
      work("cook", {
        task: task({
          kind: "cook",
          label: `Cooking ${getItem(dish.item).name}`,
          spot: SPOTS.range,
          score: hungryCounter ? 560 : 430,
        }),
        resources: ["range"],
        why: resume ? "A batch is waiting at the range." : "Portions are needed for the next meal.",
      });
    }
  }

  if (free("tend") && !night) {
    crew.beds.forEach((cell, i) => {
      const crop = cropOf(cell);
      if (cell.ripe > 0 && crop) {
        work("tend", {
          task: task({
            kind: "harvest",
            label: `Picking ${getItem(crop.produce).name}`,
            spot: bedSpot(i),
            score: 370,
            total: 135,
            cell: i,
          }),
          resources: [`cell:${i}`],
          why: "It's ripe.",
        });
      } else if (thirsty(cell) && crop) {
        if (crew.barrel < waterNeed(cell)) {
          passed.push({ label: "Watering", why: "The rain barrel is empty.", job: "tend" });
          return;
        }
        work("tend", {
          task: task({
            kind: "fill",
            label: `Watering the ${getItem(crop.produce).name}`,
            spot: SPOTS.barrel,
            score: cell.dry ? 460 : 340,
            total: 90,
            cell: i,
          }),
          resources: [`cell:${i}`],
          why: cell.dry ? "It went a day without water." : "The soil is drying.",
        });
      } else if (!cell.seed) {
        const seed = seedToSow(crew, world.inventory);
        if (!seed) return;
        work("tend", {
          task: task({
            kind: "plant",
            label: "Sowing an empty cell",
            spot: bedSpot(i),
            score: 290,
            total: 135,
            cell: i,
          }),
          resources: [`cell:${i}`],
          why: "There's seed and an empty cell.",
        });
      }
    });
    const empty = crew.beds.some((cell) => !cell.seed);
    const spare = empty && !seedToSow(crew, world.inventory) && cropToSort(crew, world.inventory);
    if (spare) {
      work("tend", {
        task: task({
          kind: "sort",
          label: `Sorting ${getItem(spare.produce).name} for seed`,
          spot: SPOTS.bench,
          score: 300,
          total: 240,
        }),
        resources: ["sort"],
        why: "Empty cells and no packets left.",
      });
    }
  }

  const tank = crew.tank;
  if (free("tank") && !night && fishCount(tank) > 0 && tank.feed < feedNeed(tank)) {
    if (countItem(world.inventory, "I454", "pantry") || produceInPantry(world)) {
      work("tank", {
        task: task({
          kind: "feed",
          label: "Feeding the brood tank",
          spot: SPOTS.tank,
          score: 340,
          total: 135,
        }),
        resources: ["tank"],
        why: "The hopper is running low.",
      });
    } else passed.push({ label: "Feeding the tank", why: "Nothing spare to feed them." });
  }

  if (free("repair") && !night) {
    for (const order of world.station.orders) {
      if (order.blocked || order.kind === "douse" || order.kind === "bail") continue;
      const player =
        world.place === "rig"
          ? { x: world.motion.x / TILE_SUB, y: world.motion.y / TILE_SUB }
          : null;
      if (
        player &&
        Math.abs(player.x - order.centre) < 4 &&
        Math.round(player.y) === order.floorRow
      ) {
        passed.push({ label: "A work order", why: "You're already there." });
        continue;
      }
      work("repair", {
        task: task({
          kind: "order",
          label: ORDER_NAMES[order.kind],
          spot: { column: order.centre - 0.5, floorRow: order.floorRow },
          score: 420,
          order: order.id,
        }),
        resources: [`order:${order.id}`],
        why: "A job is queued.",
      });
    }
  }

  const share = chargeShare(world);
  const tide = devicesOf(world.station, "tide").some((t) => t.turning);
  const desperate = share < 0.15;
  if ((free("power") || desperate) && !night && share < 0.4 && !tide) {
    work("power", {
      task: task({
        kind: "pedal",
        label: "Pedalling the dynamo",
        spot: SPOTS.dynamo,
        score: desperate ? 560 : 380,
        until: clock.now + 120,
      }),
      resources: ["dynamo"],
      why: "Stored power is low.",
    });
  }

  if (free("anchor") && !night) {
    work("anchor", {
      task: task({
        kind: "anchor",
        label: spec.anchor.label,
        spot: spec.anchor.spot,
        score: 200,
        until: clock.now + 60,
      }),
      resources: [],
      why: "Their own work, when nothing presses.",
    });
  }

  // Company, then quiet.
  if (!working && !night && social < 7000) {
    const partner = crew.residents.find(
      (o) =>
        o.id !== r.id &&
        (o.task === null || o.task.kind === "rest" || o.task.kind === "chat") &&
        !onShift(residentSpec(o.id), clock.minute) &&
        !asleepHours(residentSpec(o.id), clock.minute) &&
        whereIs(o)?.floorRow === 23,
    );
    const where = partner && whereIs(partner);
    if (partner && where) {
      add({
        task: task({
          kind: "chat",
          label: `Talking with ${residentSpec(partner.id).name}`,
          spot: { column: where.column + (where.column < 70 ? 1 : -1), floorRow: 23 },
          score: 180,
          total: 0,
          until: clock.now + 20,
          partner: partner.id,
        }),
        resources: [],
        why: "Some company.",
      });
    }
  }
  if (!night) {
    add({
      task: task({
        kind: "rest",
        label: spec.quiet,
        spot: spec.fallback.spot,
        score: working ? 90 : 120,
        until: clock.now + 30,
      }),
      resources: [],
      why: working ? "Nothing needs them just now." : "Off duty.",
    });
  }
  return list;
}

export const produceInPantry = (world: World) =>
  (world.inventory.containers.pantry ?? []).some(
    (s) => s && Number(s.item.slice(1)) >= 265 && Number(s.item.slice(1)) <= 294,
  );

/** The best option that can be reserved and reached. */
export function plan(world: World, r: Resident, clock: Clock): Plan {
  const passed: Passed[] = [];
  const from = whereIs(r);
  const list = options(world, r, clock, passed);
  if (!from) return { best: null, passed };
  const blocks = blocksOf(world);
  const costed = list.map((option) => {
    const route = findRoute(from, option.task.spot, blocks.ladders, blocks.spans);
    const travel = route ? Math.min(60, routeCost(from, route) / 2) : 0;
    return { option, route, score: option.task.score - travel };
  });
  costed.sort(
    (a, b) => b.score - a.score || a.option.task.label.localeCompare(b.option.task.label),
  );
  let best: Plan["best"] = null;
  for (const { option, route } of costed) {
    const taken = option.resources.some((res) =>
      world.crew.leases.some((l) => l.resource === res && l.owner !== r.id),
    );
    const { label, job } = option.task;
    if (!route) passed.push({ label, why: "No route there.", job });
    else if (taken) passed.push({ label, why: "Someone else has it.", job });
    else if (!best) best = { ...option, route };
    else if (passed.length < 4) passed.push({ label: option.task.label, why: "Less pressing." });
  }
  return { best, passed: passed.slice(0, 4) };
}
