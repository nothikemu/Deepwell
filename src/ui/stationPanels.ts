/** The station's panels: crafting, inspection, the overview and the build bar. */
import { getItem, type ItemId } from "../content/items";
import { recipeFor, recipeSeconds, STATION_NAMES } from "../content/recipes";
import { placeableFor } from "../content/utilities";
import { countItem, type InventoryState } from "../sim/inventory/inventory";
import { alerts, delaySeconds, inspect, RANK_NAMES } from "../sim/station/inspect";
import { ROOMS } from "../sim/station/layout";
import { devicesOf, type StationState } from "../sim/station/state";
import { REMOVABLE, type CraftStation } from "../sim/station/work";
import { countOf } from "./messages";
import { searchRecipes, type Tool } from "./planning";
import { CONDITION } from "../content/hazards";
import { conditionOf } from "../sim/station/perils";
import { el } from "./dom";

/** What a panel needs from the interface that owns it. */
export interface PanelKit {
  readonly station: StationState;
  readonly inventory: InventoryState;
  cell(id: string, className: string): HTMLButtonElement;
  button(id: string, label: string): HTMLButtonElement;
  buttonRow(entries: [string, string][]): HTMLDivElement;
  addRow(ids: string[]): void;
  icon(item: ItemId): HTMLImageElement;
}

const TONE_MARKS = { good: "●", warn: "▲", bad: "■" } as const;

const title = (text: string, tone?: keyof typeof TONE_MARKS) => {
  const heading = el("h2", "", text);
  if (tone) heading.prepend(el("span", `tone ${tone}`, TONE_MARKS[tone]));
  return heading;
};

export function renderRecipes(
  kit: PanelKit,
  list: HTMLElement,
  station: CraftStation,
  query: string,
): void {
  const recipes = searchRecipes(station, query);
  const rows = recipes.map((recipe) => {
    const button = kit.cell(`r:${recipe.output}`, "recipe");
    const needs = el("span", "needs");
    let short = false;
    for (const [id, count] of recipe.inputs) {
      const have = countItem(kit.inventory, id, "pack");
      short ||= have < count;
      needs.append(el("span", have < count ? "short" : "", `${getItem(id).name} ${have}/${count}`));
    }
    button.classList.toggle("unavailable", short);
    button.append(kit.icon(recipe.output), el("span", "name", getItem(recipe.output).name), needs);
    kit.addRow([`r:${recipe.output}`]);
    return button;
  });
  list.replaceChildren(...rows);
  if (rows.length === 0) list.append(el("p", "quiet", `Nothing here matches "${query}".`));
}

export function craftDetail(station: StationState, id: string): string {
  if (!id.startsWith("r:")) return "";
  const item = getItem(id.slice(2) as ItemId);
  const recipe = recipeFor(item.id);
  if (!recipe) return "";
  const busy = station.crafting[recipe.station === "install" ? "bench" : recipe.station];
  return `${item.description} ${recipeSeconds(recipe)} seconds of work at the ${STATION_NAMES[recipe.station].toLowerCase()}.${busy ? " Finish or cancel the current job first." : ""}`;
}

export function renderCraft(
  kit: PanelKit,
  panel: HTMLElement,
  station: CraftStation,
  query: string,
  onSearch: (query: string, list: HTMLElement) => void,
): void {
  panel.classList.add("craft");
  panel.append(el("h2", "", STATION_NAMES[station]));
  const job = kit.station.crafting[station];
  if (job) {
    const done = Math.floor((job.progress * 100) / job.total);
    const waiting = job.progress >= job.total;
    panel.append(
      el(
        "p",
        "job",
        waiting
          ? `${getItem(job.recipe).name} is made. Free a pack slot to take it.`
          : `Making ${getItem(job.recipe).name}: ${done}%. Stand here to finish it.`,
      ),
      kit.buttonRow([["b:cancelJob", "Cancel and take the parts back"]]),
    );
  }
  const search = el("input", "search");
  search.type = "search";
  search.value = query;
  search.placeholder = "Search by product or part";
  search.setAttribute("aria-label", "Search recipes");
  search.dataset.id = "f:search";
  kit.addRow(["f:search"]);
  const list = el("div", "recipes");
  search.addEventListener("input", () => onSearch(search.value, list));
  panel.append(search, list);
  renderRecipes(kit, list, station, query);
  panel.append(el("div", "info"), kit.buttonRow([["b:close", "Close"]]));
}

export function renderInspect(
  kit: PanelKit,
  panel: HTMLElement,
  target: string,
  options: { inReach: boolean; confirm: boolean },
): void {
  panel.classList.add("inspect");
  const report = inspect(kit.station, target);
  if (!report) {
    panel.append(el("h2", "", "Gone"), kit.buttonRow([["b:close", "Close"]]));
    return;
  }
  panel.append(title(report.title, report.tone));
  panel.append(el("p", `status ${report.tone}`, report.status));
  if (report.trace && report.trace.faulty !== null) {
    const cause = kit.cell("i:cause", "reason cause");
    cause.textContent = `${report.reason} ›`;
    kit.addRow(["i:cause"]);
    panel.append(cause);
  } else if (report.reason) panel.append(el("p", "reason", report.reason));
  if (report.action) panel.append(el("p", "action-hint", report.action));
  if (report.readings.length) {
    const list = el("dl", "readings");
    for (const [label, value] of report.readings)
      list.append(el("dt", "", label), el("dd", "", value));
    panel.append(list);
  }

  const device = kit.station.devices.find((d) => d.id === target);
  const segment = kit.station.segments.find((s) => `segment:${s.id}` === target);
  if (device && kit.station.disabled.includes(device.id)) {
    const worn = conditionOf(kit.station, device.id) <= 0;
    panel.append(el("p", "status bad", worn ? "Stopped: worn out." : "Stopped: under water."));
  }
  const condition = device ? conditionOf(kit.station, device.id) : CONDITION.full;
  if (device && condition < CONDITION.full - 1000) {
    const percent = Math.round((condition * 100) / CONDITION.full);
    panel.append(
      el("p", condition < CONDITION.worn ? "status warn" : "quiet", `Condition ${percent}%.`),
      kit.buttonRow([["i:service", "Service it (cloth or grease)"]]),
    );
  }
  if (device?.kind === "fan") {
    const override = device.controller.override;
    const mode = override ? (override.value ? "i:run" : "i:stop") : "i:auto";
    const row = kit.buttonRow([
      ["i:auto", "Automatic"],
      ["i:run", "Run an hour"],
      ["i:stop", "Stop an hour"],
    ]);
    row.querySelector(`[data-id="${mode}"]`)?.classList.add("chosen");
    panel.append(row);
    panel.append(
      kit.buttonRow([
        ["i:rank", `Priority: ${RANK_NAMES[device.rank]}`],
        ["i:delay", `Delay: ${delaySeconds(device.controller.delay)} s`],
        ["i:rotate", "Turn it round"],
      ]),
    );
  }
  if (device?.kind === "gauge") {
    panel.append(
      kit.buttonRow([
        ["i:high-down", "Run sooner"],
        ["i:high-up", "Run later"],
        ["i:low-down", "Rest later"],
        ["i:low-up", "Rest sooner"],
      ]),
    );
  }
  if (segment) {
    const row: [string, string][] = [];
    if (segment.state === "broken" || segment.leaking) row.push(["i:repair", "Mend it"]);
    else if (segment.shape === "cutoff")
      row.push(["i:toggle", segment.state === "closed" ? "Open it" : "Shut it"]);
    row.push(["i:rotate", "Turn it"]);
    row.push(["i:dismantle", "Take it up"]);
    panel.append(kit.buttonRow(row));
    if (segment.amount > 0) panel.append(el("p", "quiet", "Taking it up spills what it holds."));
  }
  if (device && (device.kind === "bank" || device.kind === "dynamo" || device.kind === "fan")) {
    panel.append(
      kit.buttonRow([
        ["i:move-left", "Move it left"],
        ["i:move-right", "Move it right"],
      ]),
    );
  }
  if (device && REMOVABLE.includes(device.kind)) {
    const label = options.confirm ? "Yes, take it down" : "Take it down";
    panel.append(kit.buttonRow([["i:dismantle", label]]));
    if (options.confirm && device.kind === "bank" && device.charge > 0) {
      panel.append(el("p", "quiet", "Its stored charge will be lost."));
    }
  }
  const adjustable = device?.kind === "fan" || device?.kind === "gauge";
  if (!options.inReach && (adjustable || segment?.shape === "cutoff")) {
    panel.append(el("p", "quiet", "Stand next to it to change its settings."));
  }
  panel.append(
    kit.buttonRow([
      ["i:minute", "Run a minute"],
      ["i:overview", "All rooms"],
      ["b:close", "Close"],
    ]),
  );
}

export function renderOverview(kit: PanelKit, panel: HTMLElement): void {
  panel.classList.add("overview");
  panel.append(el("h2", "", "Station"));
  const list = alerts(kit.station);
  if (list.length === 0) panel.append(el("p", "quiet", "Every room is breathing easy."));
  for (const alert of list) {
    panel.append(el("p", `status ${alert.tone}`, `${TONE_MARKS[alert.tone]} ${alert.text}`));
  }
  const table = el("dl", "readings");
  ROOMS.forEach((room, i) => {
    const total = kit.station.air.total(i) || 1;
    const oxygen = (kit.station.air.gas[i * 5]! * 100) / total;
    table.append(el("dt", "", room.name), el("dd", "", `${oxygen.toFixed(1)}% oxygen`));
  });
  panel.append(table);
  const machines = [
    ...devicesOf(kit.station, "fan"),
    ...devicesOf(kit.station, "bank"),
    ...devicesOf(kit.station, "gauge"),
    ...devicesOf(kit.station, "tank"),
    ...devicesOf(kit.station, "lamp"),
    ...devicesOf(kit.station, "grate"),
  ];
  const faults = kit.station.segments.filter((s) => s.state === "broken" || s.leaking);
  const entries: [string, string][] = [
    ...machines.map((d): [string, string] => {
      const report = inspect(kit.station, d.id)!;
      return [d.id, `${TONE_MARKS[report.tone]} ${report.title}: ${report.status.toLowerCase()}`];
    }),
    ...faults.map((s): [string, string] => {
      const report = inspect(kit.station, `segment:${s.id}`)!;
      return [
        `segment:${s.id}`,
        `${TONE_MARKS[report.tone]} ${report.title}: ${report.status.toLowerCase()}`,
      ];
    }),
  ];
  for (const [id, label] of entries) {
    const button = kit.cell(`o:${id}`, "entry");
    button.textContent = label;
    kit.addRow([`o:${id}`]);
    panel.append(button);
  }
  panel.append(kit.buttonRow([["b:close", "Close"]]));
}

export function toolName(tool: Tool): string {
  if (tool.kind === "remove") return "Take down";
  if (tool.kind === "cancel") return "Cancel a job";
  return getItem(tool.item).name;
}

export function buildDetail(tool: Tool, queued: number): string {
  if (tool.kind === "remove")
    return "Marks a machine or line to be taken down. You get its part back.";
  if (tool.kind === "cancel") return "Removes a waiting job. Nothing is lost.";
  const part = placeableFor(tool.item)!;
  const size =
    part.type === "device" ? "Stands on the floor, two cells square." : "Lays in a single cell.";
  return `${countOf(tool.count, getItem(tool.item).name)} in your pack. ${size}${queued ? ` ${queued} job${queued === 1 ? "" : "s"} waiting.` : ""}`;
}

export function renderBuild(
  kit: PanelKit,
  panel: HTMLElement,
  tools: Tool[],
  chosen: number,
  hints: string,
): void {
  panel.classList.add("build");
  const bar = el("div", "toolbar");
  const ids = tools.map((_, i) => `t:${i}`);
  tools.forEach((tool, i) => {
    const button = kit.cell(`t:${i}`, "tool");
    button.classList.toggle("chosen", i === chosen);
    if (tool.kind === "place") {
      button.append(kit.icon(tool.item), el("span", "count", String(tool.count)));
    } else {
      button.textContent = tool.kind === "remove" ? "✖" : "↶";
    }
    button.setAttribute("aria-label", toolName(tool));
    bar.append(button);
  });
  kit.addRow(ids);
  const tool = tools[chosen]!;
  panel.append(
    el("h3", "", `Build: ${toolName(tool)}`),
    bar,
    el("div", "info", buildDetail(tool, kit.station.orders.length)),
    el("div", "prediction"),
    kit.buttonRow([
      ["i:turn", "Turn"],
      ["b:done", "Done"],
    ]),
    el("div", "keys", hints),
  );
}
