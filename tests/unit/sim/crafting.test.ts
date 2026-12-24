import { describe, expect, it } from "vitest";
import { collectJob, cancelJob, startJob, workJob } from "../../../src/sim/crafting/crafting";
import {
  countItem,
  createInventory,
  giveItems,
  takeItems,
} from "../../../src/sim/inventory/inventory";

const pack = (contents: { item: "I001" | "I002" | "I061"; count: number }[], size = 4) =>
  createInventory({
    containers: [
      { id: "pack", size },
      { id: "locker", size: 2 },
    ],
    quickSlots: 5,
    contents: { pack: contents },
  });

describe("taking and giving parts", () => {
  it("takes across containers, all or nothing", () => {
    const state = createInventory({
      containers: [
        { id: "pack", size: 4 },
        { id: "locker", size: 2 },
      ],
      quickSlots: 5,
      contents: { pack: [{ item: "I001", count: 1 }], locker: [{ item: "I001", count: 1 }] },
    });
    const taken = takeItems(state, [["I001", 2]], ["pack", "locker"]);
    expect(taken && countItem(taken, "I001")).toBe(0);
    expect(takeItems(state, [["I001", 3]], ["pack", "locker"])).toBeNull();
    expect(countItem(state, "I001")).toBe(2);
  });

  it("refuses to give what does not fit, without partial moves", () => {
    const state = pack([{ item: "I001", count: 50 }], 1);
    expect(giveItems(state, "I002", 1, ["pack"])).toBeNull();
    const given = giveItems(state, "I002", 1, ["pack", "locker"]);
    expect(given && countItem(given, "I002", "locker")).toBe(1);
  });
});

describe("crafting jobs", () => {
  const start = () => startJob(pack([{ item: "I002", count: 3 }]), "I062", 1, ["pack"]);

  it("escrows inputs when work begins", () => {
    const result = start();
    expect(result).toMatchObject({ ok: true, job: { recipe: "I062", total: 240 } });
    expect(result.ok && countItem(result.inventory, "I002")).toBe(1);
  });

  it("refuses without parts and changes nothing", () => {
    const state = pack([{ item: "I002", count: 1 }]);
    expect(startJob(state, "I062", 1, ["pack"])).toEqual({ ok: false, reason: "missing_parts" });
    expect(countItem(state, "I002")).toBe(1);
  });

  it("returns the escrow on cancel, at the very last tick too", () => {
    const result = start();
    if (!result.ok) throw new Error("no job");
    const job = workJob(result.job, result.job.total - 1);
    const cancelled = cancelJob(result.inventory, job, ["pack"]);
    expect(cancelled && countItem(cancelled, "I002")).toBe(3);
    expect(cancelled && countItem(cancelled, "I062")).toBe(0);
  });

  it("holds finished output until there is room for it", () => {
    const full = pack(
      [
        { item: "I002", count: 2 },
        { item: "I001", count: 50 },
      ],
      2,
    );
    const result = startJob(full, "I062", 1, ["pack"]);
    if (!result.ok) throw new Error("no job");
    const blocked = createInventory({
      containers: [{ id: "pack", size: 1 }],
      quickSlots: 5,
      contents: { pack: [{ item: "I001", count: 50 }] },
    });
    const job = workJob(result.job, 1000);
    expect(job.progress).toBe(job.total);
    expect(collectJob(blocked, job, ["pack"])).toBeNull();
    const delivered = collectJob(result.inventory, job, ["pack"]);
    expect(delivered && countItem(delivered, "I062")).toBe(1);
  });
});
