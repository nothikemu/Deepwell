/** Every player-facing line the UI says about an event. Refusals say what to do next. */
import { getItem } from "../content/items";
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
};

/** "2 Linen Patches", "1 Plate Offcut". */
export const countOf = (count: number, name: string): string => {
  const ending = /(ch|sh|s|x)$/i.test(name) ? "es" : "s";
  return `${count} ${name}${count === 1 ? "" : ending}`;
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
      return REJECTIONS[event.reason];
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
