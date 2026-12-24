/**
 * The people and their food chain: one resident's day and reasons, the crew board with priorities
 * and DOREEN's log, the grow beds, the brood tank and the counter.
 */
import { cropOfSeed, fishSpec } from "../content/food";
import { getItem, type ItemId } from "../content/items";
import { JOBS, RESIDENTS, residentSpec, type ResidentId } from "../content/residents";
import type { MemorySource, Resident } from "../sim/crew/state";
import { BARREL, moodOf, residentOf, TANK_SPACES } from "../sim/crew/state";
import { fishCount, tankTakes, usedSpace } from "../sim/crew/tank";
import { countItem } from "../sim/inventory/inventory";
import type { World } from "../sim/world";
import { el } from "./dom";
import { incidentList } from "./hazardPanels";
import type { PanelKit } from "./stationPanels";

export const PRIORITY_NAMES = ["Off", "Low", "Normal", "High"] as const;

const hhmm = (minute: number) =>
  `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

const MEMORY_NAMES: Record<MemorySource, string> = {
  shared_meal: "ate in company",
  hot_meal: "a hot meal",
  cold_meal: "a cold meal",
  missed_meal: "missed a meal",
  talk: "a good talk",
  bad_air: "stale air",
  wet_floor: "a wet floor",
  slept_well: "slept well",
  slept_badly: "slept badly",
  dark: "working in the dark",
};

const NEEDS = [
  ["satiety", "Food"],
  ["energy", "Rest"],
  ["social", "Company"],
  ["comfort", "Comfort"],
] as const;

function needBars(r: Resident): HTMLElement {
  const list = el("dl", "needs-list");
  for (const [key, label] of NEEDS) {
    const value = Math.round(r.needs[key] / 100);
    const bar = el("span", value < 30 ? "need low" : "need");
    bar.style.width = `${value}%`;
    const track = el("span", "track");
    track.append(bar);
    const dd = el("dd", "");
    dd.append(track, el("span", "amount", String(value)));
    list.append(el("dt", "", label), dd);
  }
  return list;
}

const doing = (r: Resident) =>
  r.hurt !== null ? "Down, needs a hand" : (r.task?.label ?? "Standing by");

export function renderResident(
  kit: PanelKit,
  panel: HTMLElement,
  world: World,
  id: ResidentId,
): void {
  panel.classList.add("resident");
  const r = residentOf(world.crew, id);
  const spec = residentSpec(id);
  panel.append(el("h2", "", `${spec.name} · ${spec.role}`));
  if (r.speech) panel.append(el("p", "speech", `“${r.speech.text}”`));
  const busy = el("p", "status", doing(r));
  panel.append(busy, el("p", "reason", r.stuck ?? r.trace.why));
  panel.append(needBars(r));
  const mood = moodOf(r);
  const feeling =
    mood >= 7000 ? "Content" : mood >= 5000 ? "All right" : mood >= 3000 ? "Low" : "Miserable";
  panel.append(el("p", "quiet", `Mood: ${feeling}.`));
  if (r.memories.length) {
    panel.append(
      el(
        "p",
        "quiet",
        `On their mind: ${r.memories.map((m) => MEMORY_NAMES[m.source]).join(", ")}.`,
      ),
    );
  }
  if (r.trace.passed.length) {
    const passed = el("ul", "passed");
    for (const p of r.trace.passed) passed.append(el("li", "", `${p.label}: ${p.why}`));
    panel.append(el("h3", "", "Passed over"), passed);
  }
  panel.append(
    el(
      "p",
      "quiet",
      `Works ${hhmm(spec.shift[0])} to ${hhmm(spec.shift[1])}. Sleeps from ${hhmm(spec.sleep[0])}. ${spec.habit.label} at ${hhmm(spec.habit.minute)}. Trust ${r.trust}.`,
    ),
  );
  const assigned = world.crew.assigned[id];
  panel.append(el("h3", "", "Ask them to"));
  const orders: [string, string][] = JOBS.map((j) => [`w:assign:${id}:${j.id}`, j.label]);
  orders.push([`w:assign:${id}:none`, "Choose freely"]);
  for (let i = 0; i < orders.length; i += 4) {
    const row = kit.buttonRow(orders.slice(i, i + 4));
    for (const button of row.querySelectorAll<HTMLElement>("[data-id]")) {
      const job = button.dataset.id!.split(":")[3];
      button.classList.toggle("chosen", job === (assigned ?? "none"));
    }
    panel.append(row);
  }
  const held = (world.crew.protected[id] ?? 0) > 0;
  panel.append(
    kit.buttonRow([
      [`w:protect:${id}`, held ? "Break protected" : "Protect their break"],
      ["w:crew", "The crew"],
      ["b:close", "Close"],
    ]),
  );
}

export function renderCrew(kit: PanelKit, panel: HTMLElement, world: World): void {
  panel.classList.add("crew");
  panel.append(el("h2", "", "The crew"));
  for (const spec of RESIDENTS) {
    const r = residentOf(world.crew, spec.id);
    const entry = kit.cell(`w:who:${spec.id}`, "entry");
    const low = NEEDS.filter(([key]) => r.needs[key] < 3000).map(([, label]) =>
      label.toLowerCase(),
    );
    entry.append(
      el("strong", "", spec.name),
      el("span", "", ` ${doing(r)}`),
      el("span", "tag", r.stuck ? ` · ${r.stuck}` : low.length ? ` · low ${low.join(", ")}` : ""),
    );
    kit.addRow([`w:who:${spec.id}`]);
    panel.append(entry);
  }

  panel.append(el("h3", "", "Priorities"));
  const rows: [string, string][] = JOBS.map((j) => [
    `w:priority:${j.id}`,
    `${j.label}: ${PRIORITY_NAMES[world.crew.priorities[j.id]]}`,
  ]);
  for (let i = 0; i < rows.length; i += 3) panel.append(kit.buttonRow(rows.slice(i, i + 3)));

  panel.append(
    kit.buttonRow([["w:muster", world.crew.muster ? "Sound the all clear" : "Sound the muster"]]),
  );
  const { counter, barrel, tank } = world.crew;
  panel.append(
    el(
      "p",
      "quiet",
      `Counter ${counter.length} portions. Rain barrel ${Math.round((barrel * 100) / BARREL.capacity)}%. Tank ${fishCount(tank)} fish, feed ${tank.feed}.`,
    ),
  );
  const notes = world.crew.notes.slice(-5).reverse();
  if (notes.length) {
    const log = el("ul", "log");
    for (const note of notes) {
      const day = Math.floor(note.minute / 1440) + 1;
      log.append(el("li", "", `Day ${day} ${hhmm(note.minute % 1440)}  ${note.text}`));
    }
    panel.append(el("h3", "", "DOREEN's log"), log);
  }
  const incidents = incidentList(world);
  if (incidents) panel.append(el("h3", "", "Incidents"), incidents);
  panel.append(kit.buttonRow([["b:close", "Close"]]));
}

export function renderBeds(kit: PanelKit, panel: HTMLElement, world: World, bed: number): void {
  panel.classList.add("beds");
  panel.append(el("h2", "", bed === 0 ? "Grow beds, port side" : "Grow beds, starboard"));
  const seeds = new Set<ItemId>();
  for (const container of ["pantry", "pack"] as const) {
    for (const stack of world.inventory.containers[container] ?? []) {
      if (stack && cropOfSeed(stack.item)) seeds.add(stack.item);
    }
  }
  for (let k = 0; k < 4; k += 1) {
    const i = bed * 4 + k;
    const cell = world.crew.beds[i]!;
    const crop = cell.seed ? cropOfSeed(cell.seed) : undefined;
    const line = crop
      ? cell.ripe
        ? `${getItem(crop.produce).name}, ripe: ${cell.ripe} to pick.`
        : `${getItem(crop.produce).name}, day ${(cell.growth / 1000).toFixed(1)} of ${crop.days}. ${cell.water > 0 ? "Soil damp." : "Soil dry."}`
      : "Empty.";
    panel.append(el("p", "", `Cell ${k + 1}: ${line}`));
    if (!crop) {
      const choices: [string, string][] = [...seeds]
        .sort()
        .slice(0, 4)
        .map((seed) => [`w:plant:${i}:${seed}`, `Sow ${getItem(cropOfSeed(seed)!.produce).name}`]);
      if (choices.length) panel.append(kit.buttonRow(choices));
    } else if (cell.ripe) panel.append(kit.buttonRow([[`w:pick:${i}`, "Pick"]]));
    else panel.append(kit.buttonRow([[`w:water:${i}`, "Water"]]));
  }
  panel.append(el("div", "info"), kit.buttonRow([["b:close", "Close"]]));
}

export function renderTank(kit: PanelKit, panel: HTMLElement, world: World): void {
  panel.classList.add("tank");
  const tank = world.crew.tank;
  panel.append(
    el("h2", "", "Brood tank"),
    el(
      "p",
      "reason",
      `${usedSpace(tank)} of ${TANK_SPACES} spaces used. Feed for ${tank.feed} days of meals.${tank.hungry ? " They are going hungry." : ""}`,
    ),
  );
  for (const group of tank.fish) {
    const spec = fishSpec(group.item)!;
    panel.append(
      el(
        "p",
        "",
        `${getItem(group.item).name} × ${group.count}. ${spec.space} space each, broods every ${spec.breedDays} days.`,
      ),
      kit.buttonRow([[`w:take:${group.item}`, `Net out one ${getItem(group.item).name}`]]),
    );
  }
  const held = (world.inventory.containers.pack ?? []).filter((s) => s && fishSpec(s.item)) as {
    item: ItemId;
  }[];
  const offers = [...new Set(held.map((s) => s.item))];
  for (const item of offers) {
    if (tankTakes(item)) {
      panel.append(
        kit.buttonRow([
          [
            `w:stock:${item}`,
            `Put in a ${getItem(item).name} (${countItem(world.inventory, item, "pack")})`,
          ],
        ]),
      );
    } else {
      const spec = fishSpec(item)!;
      panel.append(
        el(
          "p",
          "quiet",
          spec.space === 0
            ? `${getItem(item).name} is protected and can't be stocked.`
            : `${getItem(item).name} needs ${spec.temperature} water.`,
        ),
      );
    }
  }
  if (!offers.length) panel.append(el("p", "quiet", "Net fish below to add to the tank."));
  panel.append(kit.buttonRow([["b:close", "Close"]]));
}

export function renderCounter(kit: PanelKit, panel: HTMLElement, world: World): void {
  panel.classList.add("counter");
  panel.append(el("h2", "", "Mess counter"));
  const now = (() => {
    const { day, minute } = world.calendar.snapshot();
    return (day - 1) * 1440 + minute;
  })();
  const counts = new Map<ItemId, { n: number; age: number }>();
  for (const p of world.crew.counter) {
    const held = counts.get(p.item) ?? { n: 0, age: 0 };
    counts.set(p.item, { n: held.n + 1, age: Math.max(held.age, now - p.cooked) });
  }
  if (!counts.size)
    panel.append(el("p", "reason", "Nothing waiting. The cook fills it before meals."));
  for (const [item, { n, age }] of counts) {
    const row = el("p", "portion");
    row.append(
      kit.icon(item),
      el("span", "", ` ${n} × ${getItem(item).name}, oldest ${Math.floor(age / 60)}h`),
    );
    panel.append(row);
  }
  panel.append(
    el(
      "p",
      "quiet",
      "Food on the counter keeps a day. The pantry beside it holds what the cook may use.",
    ),
    kit.buttonRow([
      ["w:crew", "The crew"],
      ["b:close", "Close"],
    ]),
  );
}
