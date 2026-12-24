/** Saves, ambitions, the voice in the Receiver and the raft market. */
import { SLOTS, slotName, type SavesPort } from "../app/savesPort";
import type { SlotSummary } from "../app/Saves";
import { getItem } from "../content/items";
import { MODULES } from "../content/expansion";
import { PROJECTS, REWARDS } from "../content/projects";
import { moduleProblem, moduleSite, removalBlockers } from "../sim/build/expansion";
import { displayable } from "../sim/build/decor";
import { countItem } from "../sim/inventory/inventory";
import { measures, projectState, proofOf } from "../sim/projects";
import { raftOffers } from "../sim/town/shop";
import type { World } from "../sim/world";
import { el } from "./dom";
import type { PanelKit } from "./stationPanels";

const MEASURE_NAMES: Record<string, string> = {
  stability: "Quiet days",
  reach: "Deepest verified return, m",
  knowledge: "Things known",
  trust: "Favours and hearts",
  hospitality: "Guest nights",
};

const hhmm = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

export function renderSaves(
  kit: PanelKit,
  panel: HTMLElement,
  saves: SavesPort,
  slots: SlotSummary[] | null,
  confirm: string | null,
): void {
  panel.classList.add("saves");
  panel.append(
    el("h2", "", "Save and load"),
    el(
      "p",
      "quiet",
      saves.status === "failed"
        ? "The last save failed. The one before it is safe; export a copy."
        : saves.lastSaved
          ? `Last saved: ${saves.lastSaved}.`
          : "The station is kept at dawn, after trips and every few minutes.",
    ),
  );
  if (!slots) {
    panel.append(el("p", "quiet", "Reading the slots…"), kit.buttonRow([["b:back", "Back"]]));
    return;
  }
  for (const slot of SLOTS) {
    const found = slots.find((s) => s.slot === slot);
    panel.append(
      el(
        "h3",
        "",
        found
          ? `${slotName(slot)} · ${found.station}, day ${found.day} ${hhmm(found.minute)}`
          : `${slotName(slot)} · empty`,
      ),
    );
    const actions: [string, string][] = [];
    if (slot !== "auto") {
      actions.push([
        `v:save:${slot}`,
        confirm === `save:${slot}` ? "Yes, write over it" : "Save here",
      ]);
    }
    if (found) {
      actions.push([`v:load:${slot}`, confirm === `load:${slot}` ? "Yes, load it" : "Load"]);
      actions.push([`v:export:${slot}`, "Export"]);
      if (slot !== "auto") {
        actions.push([`v:delete:${slot}`, confirm === `delete:${slot}` ? "Yes, delete" : "Delete"]);
      }
    } else if (slot !== "auto") actions.push([`v:import:${slot}`, "Import a file"]);
    if (actions.length) panel.append(kit.buttonRow(actions));
  }
  panel.append(kit.buttonRow([["b:back", "Back"]]));
}

export function renderProjects(
  kit: PanelKit,
  panel: HTMLElement,
  world: World,
  nameDraft: string,
): void {
  panel.classList.add("projects");
  panel.append(el("h2", "", world.name), el("h3", "", "Name the station"));
  const input = el("input", "name");
  input.value = nameDraft;
  input.maxLength = 24;
  input.dataset.id = "f:name";
  input.setAttribute("aria-label", "Station name");
  kit.addRow(["f:name"]);
  panel.append(input, kit.buttonRow([["v:rename", "Keep this name"]]));

  for (const spec of PROJECTS) {
    const state = projectState(world, spec.id);
    panel.append(el("h3", "", spec.name), el("p", "", spec.pitch));
    if (state.status === "declined") {
      panel.append(
        el("p", "quiet", "Set aside."),
        kit.buttonRow([[`v:project:${spec.id}:revisit`, "Take it up after all"]]),
      );
      continue;
    }
    if (state.status === "done") {
      panel.append(
        el("p", "status good", state.running ? spec.service : "Closed for now. Nothing is lost."),
        kit.buttonRow([
          [`v:project:${spec.id}:toggle`, state.running ? "Close it with notice" : "Open it again"],
        ]),
      );
      continue;
    }
    const stage = spec.stages[state.stage]!;
    const have = proofOf(world, stage.proof);
    const needs = stage.needs
      .map(
        ([item, n]) =>
          `${getItem(item).name} ${Math.min(n, countItem(world.inventory, item, "pack"))}/${n}`,
      )
      .join(", ");
    panel.append(
      el("p", "", `${stage.name}: ${needs}.`),
      el(
        "p",
        have >= stage.amount ? "status good" : "quiet",
        `${stage.asks} (${Math.min(have, stage.amount)}/${stage.amount}).`,
      ),
      kit.buttonRow([
        [`v:project:${spec.id}:contribute`, "Put it in"],
        [`v:project:${spec.id}:decline`, "Not for us"],
      ]),
    );
  }

  const now = measures(world);
  const list = el("dl", "readings");
  for (const reward of REWARDS) {
    const claimed = world.record.claimed.includes(reward.measure);
    list.append(
      el("dt", "", MEASURE_NAMES[reward.measure]),
      el("dd", "", `${now[reward.measure]}${claimed ? "" : ` · next at ${reward.at}`}`),
    );
  }
  panel.append(el("h3", "", "How the station is doing"), list);

  panel.append(el("h3", "", "Build on"));
  for (const [row, place] of [
    [16, "Weather deck"],
    [9, "Beacon walk"],
  ] as const) {
    for (const [side, way] of [
      [-1, "west"],
      [1, "east"],
    ] as const) {
      const rowButtons: [string, string][] = [];
      for (const spec of MODULES) {
        const column = moduleSite(world.station, row, side, spec.length);
        if (moduleProblem(world.station, spec.kind, row, column)) continue;
        const have = countItem(world.inventory, spec.item, "pack");
        rowButtons.push([
          `v:extend:${spec.kind}:${row}:${column}`,
          `${spec.name}, ${place} ${way} · ${have} kit${have === 1 ? "" : "s"}, ${spec.ticks / 60} s`,
        ]);
      }
      if (rowButtons.length) panel.append(kit.buttonRow(rowButtons));
    }
  }
  for (const m of world.station.modules.filter((m) => m.built)) {
    const blockers = removalBlockers(world, m.id);
    if (blockers.length) {
      panel.append(
        el("p", "quiet", `The ${m.kind} at column ${m.column} stays: ${blockers.join(", ")}.`),
      );
    } else {
      panel.append(
        kit.buttonRow([[`v:remove:${m.id}`, `Take down the ${m.kind} at column ${m.column}`]]),
      );
    }
  }

  const keepsakes = [
    ...new Set(
      (world.inventory.containers.pack ?? []).flatMap((s) =>
        s && displayable(s.item) ? [s.item] : [],
      ),
    ),
  ];
  if (keepsakes.length) {
    panel.append(el("h3", "", "Put up where you're standing"));
    for (let i = 0; i < keepsakes.length; i += 2) {
      panel.append(
        kit.buttonRow(
          keepsakes.slice(i, i + 2).map((item) => [`v:decorate:${item}`, getItem(item).name]),
        ),
      );
    }
  }
  panel.append(kit.buttonRow([["b:close", "Close"]]));
}

export function renderVoice(kit: PanelKit, panel: HTMLElement): void {
  panel.classList.add("voice");
  panel.append(
    el("h2", "", "Underneath the noise, a voice"),
    el("p", "speech", "“…still here. If anyone's on the water, we're still here…”"),
    el("p", "quiet", "It repeats. It may be years old."),
    kit.buttonRow([
      ["v:voice:answered", "Answer it"],
      ["v:voice:kept", "Record it, for us"],
      ["v:voice:left", "Leave it be"],
    ]),
  );
}

export function renderRaft(kit: PanelKit, panel: HTMLElement, world: World): void {
  panel.classList.add("raft");
  panel.append(el("h2", "", "The raft market"), el("p", "reason", `${world.town.chits} chits.`));
  for (const offer of raftOffers(world)) {
    const row = kit.cell(`v:raft:${offer.item}`, "entry");
    row.append(
      kit.icon(offer.item),
      el("strong", "", ` ${getItem(offer.item).name}`),
      el("span", "", ` ${offer.price} chits`),
    );
    kit.addRow([`v:raft:${offer.item}`]);
    panel.append(row);
  }
  panel.append(kit.buttonRow([["b:close", "Close"]]));
}
