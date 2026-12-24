/** Planning a dive at the gate, the chart of what has been seen, and the readout while below. */
import { lampReach, REEL, tierHeld } from "../content/gear";
import { getItem, ICON_PALETTE } from "../content/items";
import {
  BAND_DEPTH,
  REGIONS,
  regionIndexAt,
  Rock,
  ROCKS,
  SEA_DEPTH,
  SEA_HALF_WIDTH,
} from "../content/sea";
import { centreCell, gearOf, isSeen, type DiveState, type Gear } from "../sim/dive/dive";
import { cellAt, depositAt, terrainFor } from "../sim/dive/terrain";
import type { InventoryState } from "../sim/inventory/inventory";
import { el } from "./dom";
import type { PanelKit } from "./stationPanels";

/** Air a plain swim uses each second, for turning reserves into minutes. */
const SWIM_PER_SECOND = 13.3;

export const airMinutes = (air: number): string => {
  const halves = Math.round((air / SWIM_PER_SECOND / 60) * 2);
  return `${Math.floor(halves / 2)}${halves % 2 ? "½" : ""}`;
};

const TIER = ["loan", "tier 1", "tier 2", "tier 3"];

function toolLines(inventory: InventoryState, gear: Gear): [string, string][] {
  const owns = (family: number) => (family > 0 ? TIER[family]! : "none");
  const pickOwned = tierHeld(
    (id) => (inventory.containers.pack ?? []).some((s) => s?.item === id),
    "pick",
  );
  const reel = REEL[gear.reel]!;
  return [
    ["Pick", pickOwned ? TIER[gear.pick]! : "loan pick"],
    ["Line", `${reel.line} m, ${reel.anchors} anchors${gear.reel ? "" : " (loan)"}`],
    [
      "Lamp",
      gear.lamp ? `${TIER[gear.lamp]}, ${lampReach(gear.lamp, gear.suit)} m` : "suit glow only",
    ],
    ["Drill", owns(gear.drill)],
    ["Net wand", owns(gear.net)],
    ["Sounding rod", gear.rod ? owns(gear.rod) : "loan (short)"],
  ];
}

export function renderPlanner(
  kit: PanelKit,
  panel: HTMLElement,
  dive: DiveState,
  squall = false,
): void {
  panel.classList.add("planner");
  const gear = gearOf(kit.inventory);
  const suit = gear.suit;
  panel.append(
    el("h2", "", "The west gate"),
    el(
      "p",
      "reason",
      `${suit.name}: rated to ${BAND_DEPTH[suit.band]} m, about ${airMinutes(suit.air)} minutes of air.`,
    ),
  );
  const list = el("dl", "readings");
  for (const [label, value] of toolLines(kit.inventory, gear)) {
    list.append(el("dt", "", label), el("dd", "", value));
  }
  const pack = kit.inventory.containers.pack ?? [];
  list.append(el("dt", "", "Pack"), el("dd", "", `${pack.filter((s) => !s).length} slots free`));
  if (dive.caches.length) {
    list.append(
      el("dt", "", "Left below"),
      el(
        "dd",
        "",
        dive.caches.map((c) => `${c.y} m in ${REGIONS[regionIndexAt(c.y)]!.name}`).join("; "),
      ),
    );
  }
  panel.append(list);
  if (squall) panel.append(el("p", "status bad", "A squall is on. No diving until it passes."));

  const known = dive.journal.regions;
  const fields = el("div", "fields");
  for (const r of [...known].sort((a, b) => a - b)) {
    const spec = REGIONS[r]!;
    fields.append(el("p", "quiet", `${spec.name}, from ${spec.from} m. ${spec.hazard}`));
  }
  const deeper = REGIONS.findIndex((_, i) => !known.includes(i));
  if (deeper >= 0) {
    const from = REGIONS[deeper]!.from;
    fields.append(
      el(
        "p",
        "quiet",
        known.length ? `Unsurveyed below ${from} m.` : "Nothing below is surveyed yet.",
      ),
    );
  }
  panel.append(
    fields,
    el("p", "action-hint", "A rescue costs an hour and leaves this dive's salvage where you were."),
    kit.buttonRow([
      ["b:dive", "Go down"],
      ["b:chart", "Chart"],
      ["b:close", "Not now"],
    ]),
  );
}

const CELL = 4;

/** Draw what has been seen: open water, rock, finds, caches, anchors and the diver. */
export function drawChart(
  canvas: HTMLCanvasElement,
  dive: DiveState,
): { focusY: number; height: number } {
  const terrain = terrainFor(dive.seed);
  const rows = Math.min(SEA_DEPTH, dive.journal.deepest + 24);
  canvas.width = SEA_HALF_WIDTH * 2 * CELL;
  canvas.height = rows * CELL;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#070b12";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const px = (x: number) => (x + SEA_HALF_WIDTH) * CELL;
  const hex = (colour: number) => `#${colour.toString(16).padStart(6, "0")}`;

  for (let y = 0; y < rows; y += 1) {
    for (let x = -SEA_HALF_WIDTH; x < SEA_HALF_WIDTH; x += 1) {
      if (!isSeen(dive, x, y)) continue;
      const rock = cellAt(dive.edits, terrain, x, y);
      ctx.fillStyle = rock === Rock.water ? "#214365" : hex(ROCKS[rock]!.colour);
      ctx.fillRect(px(x), y * CELL, CELL, CELL);
      const find = rock === Rock.water ? null : depositAt(dive.edits, terrain, x, y);
      if (find) {
        const colour =
          getItem(find)
            .icon.join("")
            .match(/[yYtGolw]/)?.[0] ?? "y";
        ctx.fillStyle = ICON_PALETTE[colour]!;
        ctx.fillRect(px(x) + 1, y * CELL + 1, 2, 2);
      }
    }
  }

  ctx.font = "9px sans-serif";
  for (const spec of REGIONS) {
    if (spec.from >= rows) break;
    ctx.fillStyle = "#73808a55";
    ctx.fillRect(0, spec.from * CELL, canvas.width, 1);
    ctx.fillStyle = "#b9b5a1";
    const known = dive.journal.regions.includes(REGIONS.indexOf(spec));
    ctx.fillText(
      known ? `${spec.from} m ${spec.name}` : `${spec.from} m`,
      3,
      spec.from * CELL + 10,
    );
  }
  for (const l of terrain.layout.landmarks) {
    if (!dive.journal.landmarks.includes(l.name)) continue;
    ctx.fillStyle = "#73e0d4";
    ctx.fillRect(px(l.x), l.y * CELL, CELL, CELL);
    ctx.fillText(l.name, Math.min(px(l.x) + 6, canvas.width - 130), l.y * CELL + 4);
  }
  for (const c of dive.caches) {
    ctx.strokeStyle = "#ffd88d";
    ctx.lineWidth = 2;
    ctx.strokeRect(px(c.x) - 3, c.y * CELL - 3, CELL + 6, CELL + 6);
    ctx.fillStyle = "#ffd88d";
    ctx.fillText("bundle", px(c.x) + 8, c.y * CELL + 6);
  }
  ctx.fillStyle = "#ffd88d";
  ctx.fillRect(px(-1), 0, CELL * 3, 3);
  ctx.fillText("gate", px(2), 9);
  const d = dive.diver;
  let focusY = dive.journal.deepest * CELL;
  if (d) {
    for (const [x, y] of d.anchors) {
      ctx.fillStyle = "#f7bf4e";
      ctx.fillRect(px(x) - 2, y * CELL + 1, CELL + 4, 2);
      ctx.fillRect(px(x) + 1, y * CELL - 2, 2, CELL + 4);
    }
    const [x, y] = centreCell(d);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(px(x) + 2, y * CELL + 2, 4, 0, Math.PI * 2);
    ctx.fill();
    focusY = y * CELL;
  }
  return { focusY, height: canvas.height };
}

export function renderChart(kit: PanelKit, panel: HTMLElement, dive: DiveState): void {
  panel.classList.add("chart");
  panel.append(
    el("h2", "", "The chart"),
    el(
      "p",
      "quiet",
      "Only what you have seen is drawn. Blue is open water; dots in rock are finds. Up and down scroll.",
    ),
  );
  const scroll = el("div", "chart-scroll");
  const canvas = el("canvas", "chart-canvas");
  const { focusY } = drawChart(canvas, dive);
  scroll.append(canvas);
  panel.append(scroll, kit.buttonRow([["b:close", "Close"]]));
  // Centre the view on the diver once the panel is on screen.
  requestAnimationFrame(() => {
    const scale = canvas.clientHeight / canvas.height || 1;
    scroll.scrollTop = focusY * scale - scroll.clientHeight / 2;
  });
}

export interface Readout {
  air: number;
  estimate: number | null;
  depth: number;
  field: string;
  suit: string;
  limit: number;
  anchors: number;
  cargo: number;
  warnings: [string, "warn" | "bad"][];
}

export function readout(dive: DiveState, inventory: InventoryState): Readout | null {
  const d = dive.diver;
  if (!d) return null;
  const gear = gearOf(inventory);
  const [, depth] = centreCell(d);
  const limit = BAND_DEPTH[gear.suit.band];
  const warnings: [string, "warn" | "bad"][] = [];
  if (d.lowAir) warnings.push(["Low air. Turn back now.", "bad"]);
  if (depth > limit) warnings.push(["Below the suit's rating. Go up.", "bad"]);
  if (d.snagged) warnings.push(["Kelp has your cargo.", "warn"]);
  if (d.exposure > 600) warnings.push(["Cold. Find a warm grille.", "warn"]);
  if (d.silt > 0) warnings.push(["Silt is up. Hold still and it settles.", "warn"]);
  const pack = inventory.containers.pack ?? [];
  if (pack.every((s) => s !== null)) warnings.push(["Pack full. Finds will be bundled.", "warn"]);
  return {
    air: d.air / gear.suit.air,
    estimate: d.estimate === null ? null : d.estimate / gear.suit.air,
    depth,
    field: REGIONS[regionIndexAt(depth)]!.name,
    suit: gear.suit.name,
    limit,
    anchors: d.anchorsLeft,
    cargo: d.haul.reduce((n, s) => n + s.count, 0),
    warnings,
  };
}

/** The air bar, the depth line and any warnings, in words as well as colour. */
export function diveReadout(r: Readout): HTMLElement[] {
  const bar = el("div", "airbar");
  const fill = el("span", r.estimate !== null && r.estimate >= r.air ? "fill low" : "fill");
  fill.style.width = `${Math.round(r.air * 100)}%`;
  bar.append(fill);
  if (r.estimate !== null && r.estimate > 0.01) {
    const mark = el("span", "mark");
    mark.style.left = `${Math.min(100, Math.round(r.estimate * 100))}%`;
    bar.append(mark);
  }
  const back =
    r.estimate === null ? "way home unsure" : `way home ${Math.round(r.estimate * 100)}%`;
  const head = el("div", "readout");
  head.append(el("span", "room", `Air ${Math.round(r.air * 100)}%`), el("span", "tag", back));
  const line = el("div", "readout");
  line.append(
    el("span", "", `${r.depth} m`),
    el("span", "", r.field),
    el("span", "tag", `rated ${r.limit} m`),
    el("span", "tag", `anchors ${r.anchors}`),
    el("span", "tag", `salvage ${r.cargo}`),
  );
  return [
    head,
    bar,
    line,
    ...r.warnings.map(([text, tone]) =>
      el("div", `alert ${tone}`, `${tone === "bad" ? "■" : "▲"} ${text}`),
    ),
  ];
}
