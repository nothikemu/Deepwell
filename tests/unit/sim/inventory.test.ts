import { describe, expect, it } from "vitest";
import {
  countItem,
  createInventory,
  transact,
  type InventoryState,
  type InventoryCommand,
} from "../../../src/sim/inventory/inventory";

const fresh = () =>
  createInventory({
    containers: [
      { id: "pack", size: 12 },
      { id: "locker", size: 8 },
      { id: "crate", size: 6 },
    ],
    quickSlots: 5,
    contents: {
      crate: [
        { item: "I001", count: 6 },
        { item: "I002", count: 3 },
        { item: "I003", count: 2 },
      ],
      pack: [{ item: "I121", count: 1 }],
    },
  });

const must = (state: InventoryState, command: InventoryCommand): InventoryState => {
  const result = transact(state, command);
  if (!result.ok) throw new Error(`rejected: ${result.reason}`);
  return result.next;
};
const at = (state: InventoryState, container: "pack" | "locker" | "crate", slot: number) =>
  state.containers[container]?.[slot] ?? null;

describe("transfers", () => {
  it("moves a whole stack into an empty slot without copying it", () => {
    const next = must(fresh(), {
      kind: "move",
      from: { container: "crate", slot: 0 },
      to: { container: "pack", slot: 3 },
    });
    expect(at(next, "pack", 3)).toMatchObject({ item: "I001", count: 6 });
    expect(at(next, "crate", 0)).toBeNull();
    expect(countItem(next, "I001")).toBe(6);
  });

  it("rejects an empty source and an unknown slot", () => {
    expect(
      transact(fresh(), {
        kind: "move",
        from: { container: "locker", slot: 0 },
        to: { container: "pack", slot: 1 },
      }),
    ).toMatchObject({ ok: false, reason: "empty_source" });
    expect(
      transact(fresh(), {
        kind: "move",
        from: { container: "crate", slot: 0 },
        to: { container: "pack", slot: 12 },
      }),
    ).toMatchObject({ ok: false, reason: "invalid_slot" });
  });

  it("splits a stack and merges it back", () => {
    let state = must(fresh(), { kind: "split", from: { container: "crate", slot: 0 }, amount: 2 });
    expect(at(state, "crate", 0)).toMatchObject({ count: 4 });
    expect(at(state, "crate", 3)).toMatchObject({ item: "I001", count: 2 });
    state = must(state, {
      kind: "move",
      from: { container: "crate", slot: 3 },
      to: { container: "crate", slot: 0 },
    });
    expect(at(state, "crate", 0)).toMatchObject({ count: 6 });
    expect(at(state, "crate", 3)).toBeNull();
  });

  it("merges up to the limit and keeps the remainder at the source", () => {
    const start = createInventory({
      containers: [{ id: "pack", size: 2 }],
      quickSlots: 5,
      contents: {
        pack: [
          { item: "I001", count: 45 },
          { item: "I001", count: 20 },
        ],
      },
    });
    const next = must(start, {
      kind: "move",
      from: { container: "pack", slot: 1 },
      to: { container: "pack", slot: 0 },
    });
    expect(at(next, "pack", 0)).toMatchObject({ count: 50 });
    expect(at(next, "pack", 1)).toMatchObject({ count: 15 });
    expect(countItem(next, "I001")).toBe(65);
  });

  it("swaps different items only when the whole stack moves", () => {
    const state = must(fresh(), {
      kind: "move",
      from: { container: "crate", slot: 1 },
      to: { container: "crate", slot: 2 },
    });
    expect(at(state, "crate", 2)).toMatchObject({ item: "I002" });
    expect(at(state, "crate", 1)).toMatchObject({ item: "I003" });
    expect(
      transact(state, {
        kind: "move",
        from: { container: "crate", slot: 0 },
        to: { container: "crate", slot: 1 },
        amount: 2,
      }),
    ).toMatchObject({ ok: false, reason: "incompatible" });
  });

  it("rejects an amount larger than the stack or below one", () => {
    for (const amount of [0, 7, -1, 1.5]) {
      expect(
        transact(fresh(), {
          kind: "move",
          from: { container: "crate", slot: 0 },
          to: { container: "pack", slot: 1 },
          amount,
        }),
      ).toMatchObject({ ok: false, reason: "invalid_amount" });
    }
  });

  it("quick transfer fills matching stacks first, then empty slots", () => {
    let state = must(fresh(), {
      kind: "move",
      from: { container: "crate", slot: 0 },
      to: { container: "locker", slot: 5 },
      amount: 2,
    });
    state = must(state, {
      kind: "quickTransfer",
      from: { container: "crate", slot: 0 },
      to: "locker",
    });
    expect(at(state, "locker", 5)).toMatchObject({ count: 6 });
    expect(at(state, "crate", 0)).toBeNull();
  });

  it("refuses a quick transfer into a full container and changes nothing", () => {
    const start = createInventory({
      containers: [
        { id: "pack", size: 1 },
        { id: "crate", size: 1 },
      ],
      quickSlots: 5,
      contents: { pack: [{ item: "I002", count: 1 }], crate: [{ item: "I001", count: 6 }] },
    });
    const result = transact(start, {
      kind: "quickTransfer",
      from: { container: "crate", slot: 0 },
      to: "pack",
    });
    expect(result).toMatchObject({ ok: false, reason: "destination_full" });
    expect(countItem(start, "I001")).toBe(6);
  });

  it("reports a partial quick transfer and keeps the rest where it was", () => {
    const start = createInventory({
      containers: [
        { id: "pack", size: 1 },
        { id: "crate", size: 1 },
      ],
      quickSlots: 5,
      contents: { pack: [{ item: "I001", count: 48 }], crate: [{ item: "I001", count: 6 }] },
    });
    const result = transact(start, {
      kind: "quickTransfer",
      from: { container: "crate", slot: 0 },
      to: "pack",
    });
    expect(result).toMatchObject({ ok: true, receipt: { moved: 2, partial: true } });
  });

  it("takes everything that fits from a container", () => {
    const next = must(fresh(), { kind: "takeAll", from: "crate", to: "pack" });
    expect(countItem(next, "I001", "pack")).toBe(6);
    expect(countItem(next, "I002", "pack")).toBe(3);
    expect(countItem(next, "I003", "pack")).toBe(2);
    expect(next.containers.crate?.every((s) => s === null)).toBe(true);
  });

  it("never stacks two tools together", () => {
    const start = createInventory({
      containers: [{ id: "pack", size: 3 }],
      quickSlots: 5,
      contents: {
        pack: [
          { item: "I121", count: 1 },
          { item: "I121", count: 1 },
        ],
      },
    });
    const next = must(start, {
      kind: "move",
      from: { container: "pack", slot: 0 },
      to: { container: "pack", slot: 1 },
    });
    expect(at(next, "pack", 0)).toMatchObject({ count: 1 });
    expect(at(next, "pack", 1)).toMatchObject({ count: 1 });
  });
});

describe("quick slots", () => {
  const taken = () => must(fresh(), { kind: "takeAll", from: "crate", to: "pack" });

  it("reference pack stacks without holding anything", () => {
    const state = must(taken(), { kind: "assignQuick", quick: 0, slot: 1 });
    expect(state.quick[0]).toBe(at(state, "pack", 1)?.id);
    expect(countItem(state, "I001")).toBe(6);
  });

  it("follow a merge to the surviving stack", () => {
    let state = must(taken(), { kind: "split", from: { container: "pack", slot: 1 }, amount: 1 });
    const splitSlot =
      state.containers.pack?.findIndex((s) => s?.item === "I001" && s.count === 1) ?? -1;
    state = must(state, { kind: "assignQuick", quick: 2, slot: splitSlot });
    state = must(state, {
      kind: "move",
      from: { container: "pack", slot: splitSlot },
      to: { container: "pack", slot: 1 },
    });
    expect(state.quick[2]).toBe(at(state, "pack", 1)?.id);
  });

  it("clear visibly when the stack leaves the pack", () => {
    let state = must(taken(), { kind: "assignQuick", quick: 4, slot: 1 });
    state = must(state, {
      kind: "quickTransfer",
      from: { container: "pack", slot: 1 },
      to: "locker",
    });
    expect(state.quick[4]).toBeNull();
  });

  it("rejects assigning an empty slot", () => {
    expect(transact(fresh(), { kind: "assignQuick", quick: 1, slot: 7 })).toMatchObject({
      ok: false,
      reason: "empty_source",
    });
  });
});
