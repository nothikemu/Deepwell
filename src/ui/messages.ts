/** Every player-facing line the UI says about an event. Refusals say what to do next. */
import { getItem, type ItemId } from "../content/items";
import { recipeFor, STATION_NAMES } from "../content/recipes";
import type { RejectKey, WorldEvent } from "../sim/world";

export const REJECTIONS: Record<RejectKey, string> = {
  too_far: "Too far away. Walk up to it first.",
  locked: "Locked. Dive gear isn't issued yet.",
  nothing_here: "Nothing within reach.",
  not_carried: "Your hand lamp isn't in the pack.",
  empty_source: "That slot is empty.",
  destination_full: "No room there. Free a slot first.",
  incompatible: "Those don't stack. Move the whole stack to swap them.",
  invalid_amount: "Choose an amount within the stack.",
  invalid_slot: "There's no slot there.",
  same_slot: "It's already there.",
  nothing_to_take: "Nothing left to take.",
  missing_parts: "You don't have the parts for that.",
  busy: "That's already on your list.",
  not_broken: "Nothing there needs mending.",
  cannot_build: "That can't go there.",
  occupied: "Something is already in the way.",
  no_room: "Your pack is full. Free a slot first.",
};

/** "2 Linen Patches", "1 Plate Offcut". */
export const countOf = (count: number, name: string): string => {
  const ending = /(ch|sh|s|x)$/i.test(name) ? "es" : "s";
  return `${count} ${name}${count === 1 ? "" : ending}`;
};

/** Where a part comes from, so a refusal says what to do next. */
export function howToGet(item: ItemId): string {
  const recipe = recipeFor(item);
  if (!recipe) return "Look in the supply crate or the spares chest.";
  const parts = recipe.inputs.map(([id, n]) => countOf(n, getItem(id).name)).join(" and ");
  return `Make one at the ${STATION_NAMES[recipe.station].toLowerCase()} from ${parts}.`;
}

const OPERATED: Record<string, [string, string]> = {
  door: ["The bay door is latched open.", "The bay door will close behind you."],
  lever: ["The vent is open.", "The vent is shut."],
  segment: ["Cutoff open: flow restored.", "Cutoff shut: everything beyond it is isolated."],
  dynamo: ["You start cranking. Stay put to keep it going.", "You stop cranking."],
};

export function captionFor(event: WorldEvent): string | null {
  switch (event.type) {
    case "device_toggled":
      if (event.device === "lamp")
        return event.on ? "Click. The mess lamp warms." : "Click. The mess lamp goes dark.";
      if (event.device === "beacon")
        return event.on ? "Click. The beacon turns." : "Click. The beacon rests.";
      return event.on ? "Hand lamp lit." : "Hand lamp out.";
    case "rejected":
      if (event.reason === "missing_parts" && event.part) {
        return `You need 1 ${getItem(event.part).name}. ${howToGet(event.part)}`;
      }
      return REJECTIONS[event.reason];
    case "operated": {
      const kind = event.target.startsWith("segment:")
        ? "segment"
        : event.target.startsWith("door.")
          ? "door"
          : event.target.startsWith("lever.")
            ? "lever"
            : "dynamo";
      return OPERATED[kind]![event.on ? 0 : 1];
    }
    case "order_queued":
      return "Job set. Stay close to work on it.";
    case "craft_started":
      return "Stay at the station until it's made.";
    case "crafted":
      return `Made 1 ${getItem(event.output).name}.`;
    case "work_done":
      return {
        repair: "Mended.",
        build: "Fitted.",
        dismantle: "Taken down and packed.",
        rotate: "Turned.",
      }[event.kind];
    case "work_blocked":
      return event.reason === "no_part"
        ? "The part for this job has left your pack."
        : "No room to finish. Free a slot in your pack.";
    case "salvage_caught":
      return `The strainer caught ${getItem(event.item).name}.`;
    case "power_changed":
      if (!event.device.startsWith("fan.")) return null;
      return event.on ? "The bay fan spins up." : "The bay fan winds down.";
    case "transfer": {
      const { item, moved, partial } = event.receipt;
      const command = event.command;
      if (command.kind === "assignQuick") return null;
      if (command.kind === "split") return `Split off ${moved}.`;
      const what = item ? countOf(moved, getItem(item).name) : countOf(moved, "item");
      const to = command.kind === "move" ? command.to.container : command.to;
      const from = command.kind === "takeAll" ? command.from : command.from.container;
      if (partial) return `Only ${what} fit. The rest stayed put.`;
      if (from === to) return null;
      if (to === "pack") return `Took ${what}.`;
      return `Stowed ${what} in the ${to === "locker" ? "locker" : "crate"}.`;
    }
    case "phase_changed":
      return {
        dawn: "First light over the shelf.",
        day: "Morning. The sea is bright.",
        dusk: "The sun is going down.",
        night: "Night. Somewhere a window is lit.",
      }[event.phase];
    case "day_started":
      return `Day ${event.day}.`;
    default:
      return null;
  }
}
