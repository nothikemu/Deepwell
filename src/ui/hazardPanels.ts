/** Trouble as the interface tells it: alerts, the forecast line and the incident record. */
import { FUEL, SEAMS } from "../content/hazards";
import { residentSpec } from "../content/residents";
import { clockOf } from "../sim/crew/planner";
import { roomAt, ROOMS } from "../sim/station/layout";
import type { Alert } from "../sim/station/inspect";
import type { World } from "../sim/world";
import { el } from "./dom";

const hhmm = (minute: number) =>
  `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

const room = (x: number, y: number) => ROOMS[roomAt(x, y)]?.name ?? "the deck";

export function hazardAlerts(world: World): Alert[] {
  const list: Alert[] = [];
  for (const fire of world.station.fires) {
    const name = FUEL.find((f) => f.id === fire.id)?.name ?? "something";
    list.push({
      id: `fire.${fire.id}`,
      tone: "bad",
      text: `Fire in ${room(fire.x, fire.y)}, at ${name}. Beat it out or shut the door on it.`,
    });
  }
  for (const r of world.crew.residents) {
    if (r.hurt === null) continue;
    list.push({
      id: `down.${r.id}`,
      tone: "bad",
      text: `${residentSpec(r.id).name} is down. Help them up.`,
    });
  }
  for (const breach of world.station.breaches) {
    const seam = SEAMS.find((s) => s.id === breach.id)!;
    list.push({
      id: `breach.${breach.id}`,
      tone: "bad",
      text: `Water coming in at ${seam.name}. Patch it.`,
    });
  }
  const storm = world.hazards.storm;
  if (storm?.blowing) {
    list.push({ id: "storm", tone: "warn", text: "Squall blowing. No diving until it passes." });
  }
  if (world.crew.muster) list.push({ id: "muster", tone: "warn", text: "Muster on. Sheltering." });
  return list;
}

/** A short line for the corner: what the weather will do. */
export function forecast(world: World): string | null {
  const storm = world.hazards.storm;
  if (!storm) return null;
  const now = clockOf(world).now;
  const minute = (at: number) => hhmm(at % 1440);
  if (storm.blowing) return `Squall until ${minute(storm.to)}`;
  const day = Math.floor(storm.from / 1440) > Math.floor(now / 1440) ? "tomorrow " : "";
  return `Squall due ${day}${minute(storm.from)}`;
}

/** The last few lines of the incident record, newest first. */
export function incidentList(world: World): HTMLElement | null {
  const entries = world.hazards.log.slice(-8).reverse();
  if (!entries.length) return null;
  const list = el("ul", "log");
  for (const entry of entries) {
    const day = Math.floor(entry.minute / 1440) + 1;
    list.append(el("li", entry.stage, `Day ${day} ${hhmm(entry.minute % 1440)}  ${entry.text}`));
  }
  return list;
}
