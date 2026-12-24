/** Every player-facing line the UI says about an event. Refusals say what to do next. */
import { getItem, type ItemId } from "../content/items";
import { recipeFor, STATION_NAMES } from "../content/recipes";
import { REGIONS } from "../content/sea";
import type { DiveWarning } from "../sim/dive/dive";
import type { RejectKey, WorldEvent } from "../sim/world";

const RESOLVED: Record<string, Partial<Record<string, string>>> = {
  porter: {
    redirected: "The shell slides into its cradle. The Porter settles beside the warmth.",
    waited: "The Porter gathers itself and walks on to other vents.",
    bypassed: "You slip past the Porter to its cache.",
  },
  bellwether: {
    rerouted: "The weights swing off toward empty receivers.",
    disabled: "The inspection cone goes dark.",
    bypassed: "You take the long way past the Bellwether.",
  },
  receiver: {
    answered: "You answer. Somewhere a light stops blinking, then blinks twice.",
    kept: "You keep the recording to yourself.",
    left: "You leave the voice to go on calling.",
    bypassed: "You pass beneath the waves without listening.",
  },
};

export const REJECTIONS: Record<RejectKey, string> = {
  too_far: "Too far away. Walk up to it first.",
  locked: "Locked. The town boat hasn't called yet.",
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
  storm: "No boats and no diving while the squall is on. Wait it out.",
  closed: "The stalls have packed up. Try again in the morning.",
  not_here: "Not here, not now.",
  stale: "Prices moved. Check the counter again.",
  no_money: "Not enough chits.",
  bound: "They won't buy that.",
  too_late: "The last boat's gone. The shed by the pier is free.",
  unsupported: "Nothing would hold it up. A frame reaches further than a span.",
  unproven: "It needs proof first. The project board says what.",
  closed_project: "That project isn't open for that.",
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

const RESCUES = {
  air: "Air gone. The line hauled you home. An hour lost.",
  pressure: "Too deep for this suit. The line hauled you up. An hour lost.",
  called: "You signalled the line and it brought you home. An hour lost.",
};

const DIVE_WARNINGS: Record<DiveWarning, string> = {
  low_air: "Air is down to what the way home needs. Turn back.",
  pressure: "The suit creaks. You are below its rating.",
  cold: "The cold is getting in. Find a warm grille.",
  line: "The line is at its end. Set an anchor on rock or turn back.",
  anchor_rock: "That rock holds your anchor. Strike again to cut it anyway.",
  full: "Your pack is full.",
  silt: "Silt rises. Hold still and it settles.",
};

const DIVE_REFUSALS = {
  nothing: "Nothing to do here.",
  needs_pick: "This rock wants a better pick.",
  needs_drill: "Too hard for a pick. It wants a drill.",
  needs_tongs: "Too hot to take by hand. It wants vent tongs.",
  unbreakable: "That will never break.",
  no_anchor: "No rock here to hold an anchor, or none left.",
};

export function captionFor(event: WorldEvent): string | null {
  switch (event.type) {
    case "dived":
      return "Over the side. The line pays out behind you.";
    case "surfaced":
      return "Up through the gate, streaming water.";
    case "rescued":
      return RESCUES[event.reason];
    case "mined":
      return event.item ? `Cut loose: ${getItem(event.item).name}.` : null;
    case "cache_left":
      return "Left in a marked bundle where you can fetch it.";
    case "cache_recovered":
      return event.count > 0 ? `Recovered ${countOf(event.count, "find")} from your bundle.` : null;
    case "trace_found":
      return `Archive trace: ${getItem(event.item).name}.`;
    case "alarm":
      return event.text;
    case "project":
      return event.done ? `${event.name} is finished.` : `${event.stage}: done. ${event.name}.`;
    case "reward":
      return `For ${event.name}: a ${getItem(event.item).name} in your locker.`;
    case "renamed":
      return `The station is ${event.name} now.`;
    case "voyage_started":
      return event.to === "town" ? "Casting off for Port Remnant." : "Casting off for home.";
    case "arrived":
      return event.place === "town" ? "Port Remnant." : "Station Six.";
    case "slept":
      return "You slept on a bench. The morning boat is up.";
    case "traded":
      return `${event.bought ? "Bought" : "Sold"} ${event.count} ${getItem(event.item).name} for ${event.chits} chits.`;
    case "request_done":
      return `${event.title}: done. ${event.chits} chits.`;
    case "festival_joined":
      return event.text;
    case "tool_broken":
      return `Your ${getItem(event.item).name} gave out. The loan pick still works.`;
    case "boss_telegraph":
      return event.boss === "porter"
        ? "The Ash Porter raises a forelimb. Swim high."
        : "The Bellwether's cone finds you. Move aside.";
    case "boss_hit":
      return "A blow of pressure. Air lost.";
    case "boss_window":
      return `A quiet window: ${event.count} of 3. Something is speaking underneath.`;
    case "boss_flag":
      return event.set < 2 ? "One flag set. One to go." : null;
    case "boss_resolved":
      return RESOLVED[event.boss]?.[event.how] ?? "It lets you be.";
    case "creature_warning":
      return "The warden crab raises its claws.";
    case "creature_hit":
      return "It caught you. Air lost.";
    case "bait_dropped":
      return "The crab goes for the bait.";
    case "hoard_taken":
      return "You take what the crab had gathered.";
    case "rival_hailed":
      return "Their diver nods and passes you a Dry Patch.";
    case "bark":
      return event.speaker === "Bean" ? event.text : `${event.speaker}: “${event.text}”`;
    case "cooked":
      return `The galley has ${getItem(event.item).name} ready.`;
    case "fish_netted":
      return `Netted a ${getItem(event.item).name}, alive.`;
    case "fish_seen":
      return `Noted in the log: ${getItem(event.item).name}.`;
    case "landmark_seen":
      return `${event.name}.`;
    case "region_entered":
      return `${REGIONS[event.region]!.name}.`;
    case "switch_set":
      return event.on ? "Something heavy shifts in the dark." : "It grinds back into place.";
    case "anchor_set":
      return "Anchor set. The line runs from here now.";
    case "dive_warning":
      return DIVE_WARNINGS[event.kind];
    case "snagged":
      return "Kelp has your cargo. Work it free.";
    case "released":
      return "Free.";
    case "scalded":
      return "A vent fires and knocks the air out of you.";
    case "sounded":
      return event.count
        ? `The rod rings. ${countOf(event.count, "find")} marked.`
        : "The rod hears only rock.";
    case "dive_refused":
      return DIVE_REFUSALS[event.reason];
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
        douse: "Out.",
        patch: "The seam holds.",
        bail: "Bailed.",
        service: "Running sweetly again.",
        deck: "The new deck holds.",
        move: "Set down in its new place.",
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
