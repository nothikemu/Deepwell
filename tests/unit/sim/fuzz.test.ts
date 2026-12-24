/**
 * A seeded storm of builds, removals, breaks, switches and hand work. The books must balance after
 * every environment step and no stack may break its limit. A failing seed reproduces exactly.
 */
import { describe, expect, it } from "vitest";
import { DECK } from "../../../src/content/deck";
import { getItem, type ItemId } from "../../../src/content/items";
import { createStream } from "../../../src/core/random";
import { createInventory, type InventoryState } from "../../../src/sim/inventory/inventory";
import { audit } from "../../../src/sim/station/audit";
import { createStation, type StationState } from "../../../src/sim/station/state";
import { environmentStep } from "../../../src/sim/station/step";
import {
  advanceWork,
  cancelOrder,
  queueBuild,
  queueDismantle,
  queueRepair,
  queueRotate,
  startCraft,
  stopCraft,
  togglePedalling,
  type Worker,
} from "../../../src/sim/station/work";

const PARTS: ItemId[] = ["I405", "I406", "I407", "I408", "I420", "I423", "I425", "I428", "I440"];
const stocked = () =>
  createInventory({
    containers: [{ id: "pack", size: 24 }],
    quickSlots: 5,
    contents: {
      pack: [
        ...PARTS.map((item) => ({ item, count: 30 })),
        { item: "I062", count: 40 },
        { item: "I445", count: 40 },
        { item: "I079", count: 20 },
        { item: "I002", count: 40 },
        { item: "I171", count: 2 },
        { item: "I173", count: 2 },
        { item: "I175", count: 2 },
      ],
    },
  });

function expectSound(state: StationState, inventory: InventoryState, at: string) {
  expect(audit(state), at).toEqual([]);
  for (const stack of inventory.containers.pack ?? []) {
    if (!stack) continue;
    expect(stack.count, at).toBeGreaterThan(0);
    expect(stack.count, at).toBeLessThanOrEqual(getItem(stack.item).stackLimit);
  }
}

function storm(seed: number, rounds: number) {
  const random = createStream(seed, "storm");
  const state = createStation(DECK.width * DECK.height);
  let inventory = stocked();
  let worker: Worker = { x: 55.5, y: 30, mode: "ground" };
  const pick = <T>(list: readonly T[]): T | undefined => list[random.int(list.length)];
  const cell = () => ({ x: 18 + random.int(60), y: 16 + random.int(15) });

  for (let round = 0; round < rounds; round += 1) {
    const choice = random.int(12);
    if (choice === 0) {
      const { x, y } = cell();
      queueBuild(state, inventory, pick([...PARTS, "I171", "I173", "I175"])!, x, y, random.int(4));
    } else if (choice === 1) {
      const segment = pick(state.segments);
      const machine = pick(state.devices);
      queueDismantle(
        state,
        random.int(4) === 0 ? { device: machine?.id } : { segment: segment?.id },
      );
    } else if (choice === 2) queueRotate(state, { segment: pick(state.segments)?.id });
    else if (choice === 3) {
      const segment = pick(state.segments);
      if (segment) {
        if (random.int(2)) segment.state = "broken";
        else segment.leaking = true;
        queueRepair(state, inventory, segment.id);
      }
    } else if (choice === 4) {
      const cutoff = pick(
        state.segments.filter((s) => s.shape === "cutoff" && s.state !== "broken"),
      );
      if (cutoff) cutoff.state = cutoff.state === "closed" ? "intact" : "closed";
    } else if (choice === 5) state.doors = { "door.aft": random.int(2) === 1 };
    else if (choice === 6) {
      for (const d of state.devices) {
        if (d.kind === "vent" && random.int(2)) d.open = !d.open;
        if (d.kind === "dynamo" && random.int(2)) togglePedalling(state, d.id);
      }
    } else if (choice === 7) {
      const order = pick(state.orders);
      if (order) {
        if (random.int(5) === 0) cancelOrder(state, order.id);
        else worker = { x: order.centre, y: order.floorRow, mode: "ground" };
      }
    } else if (choice === 8) {
      const result = startCraft(state, inventory, "press", "I062");
      if (result.ok) inventory = result.inventory;
      else {
        const stopped = stopCraft(state, inventory, "press");
        if (stopped.ok) inventory = stopped.inventory;
      }
    } else if (choice === 9) worker = { x: 34.5, y: 30, mode: "ground" };
    // Most fresh orders get someone standing by them.
    const fresh = state.orders.at(-1);
    if (fresh && choice <= 3 && random.int(3) > 0) {
      worker = { x: fresh.centre, y: fresh.floorRow, mode: "ground" };
    }

    for (let i = 0; i < 1 + random.int(200); i += 1) {
      inventory = advanceWork(state, inventory, worker).inventory;
    }
    for (let i = 0; i < random.int(12); i += 1) {
      const player = { x: 20 + random.int(55), y: pick([16, 23, 30])!, mode: "ground" as const };
      environmentStep(state, { player, lampSwitch: random.int(2) === 1 }, DECK.width);
      expectSound(state, inventory, `seed ${seed}, round ${round}`);
    }
  }
  return state;
}

describe("random edits", () => {
  it.each([1, 2, 3])("keeps every ledger balanced through seed %i", { timeout: 60_000 }, (seed) => {
    const state = storm(seed, 1500);
    expect(state.step).toBeGreaterThan(1000);
    // The storm really did change the station.
    expect(state.revision).toBeGreaterThan(10);
  });
});
