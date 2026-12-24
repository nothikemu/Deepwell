/** Ambitions, the measures that show how the station is doing, and the nightly services. */
import { PROJECTS, REWARDS, type Measure, type ProjectId, type Proof } from "../content/projects";
import { countItem, giveItems, takeItems } from "./inventory/inventory";
import { audit } from "./station/audit";
import { alerts } from "./station/inspect";
import type { World, WorldEvent } from "./world";

export interface ProjectState {
  stage: number;
  status: "open" | "declined" | "done";
  /** A finished project's service is open. */
  running: boolean;
}

export interface Record {
  quietDays: number;
  guestNights: number;
  claimed: string[];
}

export const createRecord = (): Record => ({ quietDays: 0, guestNights: 0, claimed: [] });

export const projectState = (world: World, id: ProjectId): ProjectState =>
  world.projects[id] ?? { stage: 0, status: "open", running: true };

export const serviceOpen = (world: World, id: ProjectId) => {
  const state = projectState(world, id);
  return state.status === "done" && state.running;
};

const favours = (world: World) =>
  Object.values(world.town.requests).filter((r) => r.status === "done").length;

/** How far the station has got on each proof. */
export function proofOf(world: World, proof: Proof): number {
  const journal = world.dive.journal;
  switch (proof) {
    case "favours":
      return favours(world);
    case "species":
      return journal.fish.length;
    case "fields":
      return journal.regions.length;
    case "festivals":
      return world.town.festivals.length;
    case "trust":
      return Math.floor(Object.values(world.town.trust).reduce((a, b) => a + b, 0) / 100);
  }
}

/** Each measure points at something that happened. They are never added into one score. */
export function measures(world: World): { [K in Measure]: number } {
  const journal = world.dive.journal;
  return {
    stability: world.record.quietDays,
    reach: journal.deepest,
    knowledge: journal.fish.length + journal.traces.length + journal.landmarks.length,
    trust: favours(world) + proofOf(world, "trust"),
    hospitality: world.record.guestNights,
  };
}

export type ProjectRefusal = "unproven" | "missing_parts" | "closed_project";
export type ProjectAction = "contribute" | "decline" | "revisit" | "toggle";

export function projectAction(
  world: World,
  id: ProjectId,
  action: ProjectAction,
): { ok: true; events: WorldEvent[] } | { ok: false; reason: ProjectRefusal } {
  const spec = PROJECTS.find((p) => p.id === id)!;
  const state = projectState(world, id);
  const set = (next: ProjectState) => {
    world.projects = { ...world.projects, [id]: next };
  };
  if (action === "decline" || action === "revisit") {
    const from = action === "decline" ? "open" : "declined";
    if (state.status !== from) return { ok: false, reason: "closed_project" };
    set({ ...state, status: action === "decline" ? "declined" : "open" });
    return { ok: true, events: [] };
  }
  if (action === "toggle") {
    if (state.status !== "done") return { ok: false, reason: "closed_project" };
    set({ ...state, running: !state.running });
    return { ok: true, events: [] };
  }
  if (state.status !== "open") return { ok: false, reason: "closed_project" };
  const stage = spec.stages[state.stage]!;
  if (proofOf(world, stage.proof) < stage.amount) return { ok: false, reason: "unproven" };
  if (stage.needs.some(([item, n]) => countItem(world.inventory, item, "pack") < n)) {
    return { ok: false, reason: "missing_parts" };
  }
  world.inventory = takeItems(world.inventory, stage.needs, ["pack"]) ?? world.inventory;
  const next = state.stage + 1;
  const done = next >= spec.stages.length;
  set({ ...state, stage: next, status: done ? "done" : "open" });
  return { ok: true, events: [{ type: "project", name: spec.name, stage: stage.name, done }] };
}

/** At dawn: a quiet day or not, whoever stayed the night, and anything newly earned. */
export function projectDawn(world: World): WorldEvent[] {
  const events: WorldEvent[] = [];
  const troubled =
    world.station.fires.length > 0 ||
    world.station.breaches.length > 0 ||
    alerts(world.station).some((a) => a.tone === "bad") ||
    audit(world.station).length > 0;
  world.record = {
    ...world.record,
    quietDays: troubled ? 0 : world.record.quietDays + 1,
  };
  if (serviceOpen(world, "refuge") && !world.station.fires.length) {
    world.record.guestNights += 1;
    world.town.chits += 3;
  }
  if (serviceOpen(world, "neighbourhood")) world.town.chits += 2;
  const now = measures(world);
  for (const reward of REWARDS) {
    if (world.record.claimed.includes(reward.measure) || now[reward.measure] < reward.at) continue;
    const next = giveItems(world.inventory, reward.item, 1, ["locker", "pack"]);
    if (!next) continue;
    world.inventory = next;
    world.record = { ...world.record, claimed: [...world.record.claimed, reward.measure] };
    events.push({ type: "reward", item: reward.item, name: reward.name });
  }
  return events;
}
