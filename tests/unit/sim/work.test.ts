import { describe, expect, it } from "vitest";
import { DECK } from "../../../src/content/deck";
import { environmentStep } from "../../../src/sim/station/step";
import {
  countItem,
  createInventory,
  type InventoryState,
} from "../../../src/sim/inventory/inventory";
import { createStation, device, type StationState } from "../../../src/sim/station/state";
import {
  advanceWork,
  cancelOrder,
  queueBuild,
  queueDismantle,
  queueRepair,
  queueRotate,
  activeWork,
  startCraft,
  stationTargets,
  stopCraft,
  togglePedalling,
  WORK_TICKS,
  type Worker,
} from "../../../src/sim/station/work";

const station = () => createStation(DECK.width * DECK.height);
type Part = { item: "I001" | "I002" | "I062" | "I405" | "I175" | "I445" | "I420"; count: number };
const pack = (contents: Part[], size = 12) =>
  createInventory({
    containers: [{ id: "pack", size }],
    quickSlots: 5,
    contents: { pack: contents },
  });

const atBreak: Worker = { x: 55.5, y: 30, mode: "ground" };
const far: Worker = { x: 30.5, y: 30, mode: "ground" };

function work(state: StationState, inventory: InventoryState, worker: Worker, ticks: number) {
  let held = inventory;
  const events = [];
  for (let i = 0; i < ticks; i += 1) {
    const result = advanceWork(state, held, worker);
    held = result.inventory;
    events.push(...result.events);
  }
  return { inventory: held, events };
}

const broken = (state: StationState) => state.segments.find((s) => s.state === "broken")!;

describe("repair", () => {
  it("consumes the part only when the work is finished", () => {
    const state = station();
    const segment = broken(state);
    const start = pack([{ item: "I062", count: 1 }]);
    expect(queueRepair(state, start, segment.id)).toEqual({ ok: true });
    const half = work(state, start, atBreak, WORK_TICKS.repair - 1);
    expect(countItem(half.inventory, "I062")).toBe(1);
    expect(segment.state).toBe("broken");
    const done = work(state, half.inventory, atBreak, 1);
    expect(segment.state).toBe("intact");
    expect(countItem(done.inventory, "I062")).toBe(0);
    expect(done.events).toContainEqual({ type: "work_done", kind: "repair" });
    expect(state.orders).toEqual([]);
  });

  it("waits while the worker is away and can be cancelled without losing anything", () => {
    const state = station();
    const start = pack([{ item: "I062", count: 1 }]);
    queueRepair(state, start, broken(state).id);
    work(state, start, far, 600);
    expect(state.orders[0]!.progress).toBe(0);
    cancelOrder(state, state.orders[0]!.id);
    expect(state.orders).toEqual([]);
    expect(countItem(start, "I062")).toBe(1);
  });

  it("refuses without the part, and reserves parts between orders", () => {
    const state = station();
    const segment = broken(state);
    expect(queueRepair(state, pack([]), segment.id)).toEqual({
      ok: false,
      reason: "missing_parts",
    });
    const one = pack([{ item: "I062", count: 1 }]);
    expect(queueRepair(state, one, segment.id)).toEqual({ ok: true });
    expect(queueRepair(state, one, segment.id)).toEqual({ ok: false, reason: "busy" });
    const leak = state.segments.find((s) => s.leaking)!;
    expect(queueRepair(state, pack([]), leak.id)).toEqual({ ok: false, reason: "missing_parts" });
    expect(queueRepair(state, one, 1)).toEqual({ ok: false, reason: "not_broken" });
  });
});

describe("laying pipe", () => {
  it("restores the fresh line to the basin when a missing length is put back", () => {
    const state = station();
    const basin = () => state.devices.find((d) => d.id === "basin.aft")!;
    const pipe = state.segments.find((s) => s.medium === "fresh" && s.x === 58)!;
    const inventory = pack([]);
    queueDismantle(state, { segment: pipe.id });
    const taken = work(state, inventory, { x: 58.5, y: 30, mode: "ground" }, WORK_TICKS.dismantle);
    queueBuild(state, taken.inventory, "I420", 58, 29, 0);
    const laid = work(
      state,
      taken.inventory,
      { x: 58.5, y: 30, mode: "ground" },
      WORK_TICKS.segment,
    );
    expect(countItem(laid.inventory, "I420")).toBe(0);
    const before = basin();
    if (before.kind !== "tank") throw new Error("not a tank");
    before.amount = 0;
    for (let i = 0; i < 60; i += 1) {
      environmentStep(
        state,
        { player: { x: 31, y: 16, mode: "ground" }, lampSwitch: false },
        DECK.width,
      );
    }
    expect(before.amount).toBeGreaterThan(0);
  });
});

describe("capping a leak", () => {
  it("stops the drip with a dry patch", () => {
    const state = station();
    const leak = state.segments.find((s) => s.leaking)!;
    const patch = pack([{ item: "I445", count: 1 }]);
    expect(queueRepair(state, patch, leak.id)).toEqual({ ok: true });
    const done = work(state, patch, { x: leak.x + 0.5, y: 30, mode: "ground" }, WORK_TICKS.repair);
    expect(leak.leaking).toBe(false);
    expect(countItem(done.inventory, "I445")).toBe(0);
  });
});

describe("build and dismantle", () => {
  it("lays a cable run from one part and gives it back when taken up", () => {
    const state = station();
    const segment = state.segments.find((s) => s.medium === "bus" && s.x === 50)!;
    const start = pack([]);
    expect(queueDismantle(state, { segment: segment.id })).toEqual({ ok: true });
    const taken = work(state, start, { x: 50.5, y: 30, mode: "ground" }, WORK_TICKS.dismantle);
    expect(countItem(taken.inventory, "I405")).toBe(1);
    expect(state.segments.some((s) => s.id === segment.id)).toBe(false);

    expect(queueBuild(state, taken.inventory, "I405", 50, 27, 0)).toEqual({ ok: true });
    const laid = work(
      state,
      taken.inventory,
      { x: 50.5, y: 30, mode: "ground" },
      WORK_TICKS.segment,
    );
    expect(countItem(laid.inventory, "I405")).toBe(0);
    const rebuilt = state.segments.find((s) => s.medium === "bus" && s.x === 50 && s.y === 27)!;
    expect(rebuilt).toMatchObject({ shape: "run", rotation: 0, state: "intact" });
  });

  it("will not build outside the station or over the same medium", () => {
    const state = station();
    const inventory = pack([{ item: "I405", count: 2 }]);
    expect(queueBuild(state, inventory, "I405", 30, 12, 0)).toEqual({
      ok: false,
      reason: "cannot_build",
    });
    expect(queueBuild(state, inventory, "I405", 50, 27, 0)).toEqual({
      ok: false,
      reason: "occupied",
    });
    expect(queueBuild(state, inventory, "I405", 50, 26, 0)).toEqual({ ok: true });
    expect(queueBuild(state, inventory, "I405", 50, 26, 0)).toEqual({
      ok: false,
      reason: "occupied",
    });
  });

  it("stands a second fan on the floor, away from fittings and ladders", () => {
    const state = station();
    const inventory = pack([{ item: "I175", count: 1 }]);
    expect(queueBuild(state, inventory, "I175", 38, 28, 0)).toEqual({
      ok: false,
      reason: "occupied",
    });
    expect(queueBuild(state, inventory, "I175", 60, 26, 0)).toEqual({
      ok: false,
      reason: "cannot_build",
    });
    expect(queueBuild(state, inventory, "I175", 66, 28, 1)).toEqual({ ok: true });
    work(state, inventory, { x: 67, y: 30, mode: "ground" }, WORK_TICKS.device);
    const built = state.devices.find((d) => d.kind === "fan" && d.x === 66);
    expect(built).toMatchObject({ direction: "east", w: 2, h: 2 });
  });

  it("turns a fan round and a segment a quarter turn", () => {
    const state = station();
    expect(queueRotate(state, { device: "fan.aft" })).toEqual({ ok: true });
    work(state, pack([]), { x: 73, y: 30, mode: "ground" }, WORK_TICKS.rotate);
    expect(device(state, "fan.aft", "fan")!.direction).toBe("east");
    const elbow = state.segments.find((s) => s.medium === "bus" && s.x === 43 && s.y === 18)!;
    queueRotate(state, { segment: elbow.id });
    work(state, pack([]), { x: 43.5, y: 23, mode: "ground" }, WORK_TICKS.rotate);
    expect(elbow.rotation).toBe(2);
    expect(queueRotate(state, { device: "gauge.aft" })).toEqual({
      ok: false,
      reason: "cannot_build",
    });
  });

  it("reports what the worker is doing and how far along", () => {
    const state = station();
    expect(activeWork(state, atBreak)).toBeNull();
    const start = pack([{ item: "I062", count: 1 }]);
    queueRepair(state, start, broken(state).id);
    work(state, start, atBreak, WORK_TICKS.repair / 2);
    expect(activeWork(state, atBreak)).toEqual({ label: "Mending", ratio: 0.5 });
    expect(activeWork(state, far)).toBeNull();
  });

  it("holds a dismantled machine's part back until there is room for it", () => {
    const state = station();
    queueDismantle(state, { device: "fan.aft" });
    const full = pack([{ item: "I001", count: 50 }], 1);
    const result = work(state, full, { x: 73, y: 30, mode: "ground" }, WORK_TICKS.dismantle + 10);
    expect(result.events.filter((e) => e.type === "work_blocked")).toHaveLength(1);
    expect(device(state, "fan.aft", "fan")).toBeDefined();
  });

  it("spills a pipe's contents into the room when it is taken up", () => {
    const state = station();
    const pipe = state.segments.find((s) => s.medium === "fresh" && s.x === 62)!;
    const before = pipe.amount;
    queueDismantle(state, { segment: pipe.id });
    work(state, pack([]), { x: 62.5, y: 30, mode: "ground" }, WORK_TICKS.dismantle);
    expect(state.water[29 * DECK.width + 62]).toBe(before);
  });
});

describe("crafting and pedalling", () => {
  it("works a job only while the worker stands at its station", () => {
    const state = station();
    const start = pack([{ item: "I002", count: 3 }]);
    const begun = startCraft(state, start, "press", "I062");
    expect(begun.ok).toBe(true);
    if (!begun.ok) return;
    expect(countItem(begun.inventory, "I002")).toBe(1);
    work(state, begun.inventory, far, 100);
    expect(state.crafting.press?.progress).toBe(0);
    const done = work(state, begun.inventory, { x: 34.5, y: 30, mode: "ground" }, 240);
    expect(countItem(done.inventory, "I062")).toBe(1);
    expect(state.crafting.press).toBeNull();
    expect(done.events).toContainEqual({ type: "crafted", output: "I062" });
  });

  it("returns the inputs when a job is cancelled and takes one job per station", () => {
    const state = station();
    const start = pack([{ item: "I002", count: 4 }]);
    const begun = startCraft(state, start, "press", "I062");
    if (!begun.ok) throw new Error("no job");
    expect(startCraft(state, begun.inventory, "press", "I062")).toEqual({
      ok: false,
      reason: "busy",
    });
    const back = stopCraft(state, begun.inventory, "press");
    expect(back.ok && countItem(back.inventory, "I002")).toBe(4);
    expect(state.crafting.press).toBeNull();
  });

  it("only cranks while the worker stays at the dynamo", () => {
    const state = station();
    const dynamo = () => device(state, "dynamo.works", "dynamo")!;
    togglePedalling(state, "dynamo.works");
    work(state, pack([]), { x: 29, y: 30, mode: "ground" }, 5);
    expect(dynamo().pedalled).toBe(true);
    work(state, pack([]), { ...far, x: 36 }, 1);
    expect(dynamo().pedalled).toBe(false);
  });
});

describe("targets", () => {
  it("offers the broken cable, the cutoffs and the machines to walk up to", () => {
    const state = station();
    const targets = stationTargets(state);
    const ids = targets.map((t) => t.id);
    expect(ids).toContain(`segment:${broken(state).id}`);
    expect(ids).toEqual(
      expect.arrayContaining(["fan.aft", "gauge.aft", "dynamo.works", "press.works"]),
    );
    // Weather deck, habitation, works and landing: every target stands on a walkable floor.
    expect(targets.every((t) => [16, 23, 30, 36].includes(t.floorRow))).toBe(true);
  });
});
