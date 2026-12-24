/**
 * Inventory reducer. A command is planned against an immutable state and either commits as a whole
 * new state or is rejected with a reason; nothing is ever half applied.
 */
import { getItem, type ItemId } from "../../content/items";

export type ContainerId = "pack" | "locker" | "crate" | "spares" | "strainer" | "pantry";

export interface Stack {
  id: number;
  item: ItemId;
  count: number;
}

export type Slot = Stack | null;

export interface InventoryState {
  containers: Readonly<Partial<Record<ContainerId, readonly Slot[]>>>;
  /** References to pack stacks. Never storage of its own. */
  quick: readonly (number | null)[];
  nextStackId: number;
}

export interface SlotRef {
  container: ContainerId;
  slot: number;
}

export type InventoryCommand =
  | { kind: "move"; from: SlotRef; to: SlotRef; amount?: number }
  | { kind: "quickTransfer"; from: SlotRef; to: ContainerId; amount?: number }
  | { kind: "takeAll"; from: ContainerId; to: ContainerId }
  | { kind: "split"; from: SlotRef; amount: number }
  | { kind: "assignQuick"; quick: number; slot: number | null };

export type RejectReason =
  | "empty_source"
  | "destination_full"
  | "incompatible"
  | "invalid_amount"
  | "invalid_slot"
  | "same_slot"
  | "nothing_to_take";

export interface Receipt {
  item: ItemId | null;
  moved: number;
  partial: boolean;
}

export type TransactResult =
  { ok: true; next: InventoryState; receipt: Receipt } | { ok: false; reason: RejectReason };

export interface InventorySetup {
  containers: readonly { id: ContainerId; size: number }[];
  quickSlots: number;
  contents?: Partial<Record<ContainerId, readonly { item: ItemId; count: number }[]>>;
}

export function createInventory(setup: InventorySetup): InventoryState {
  let nextStackId = 1;
  const containers: Partial<Record<ContainerId, Slot[]>> = {};
  for (const { id, size } of setup.containers) {
    const slots: Slot[] = Array<Slot>(size).fill(null);
    (setup.contents?.[id] ?? []).forEach((entry, index) => {
      if (index < size) {
        slots[index] = { id: nextStackId, item: entry.item, count: entry.count };
        nextStackId += 1;
      }
    });
    containers[id] = slots;
  }
  return { containers, quick: Array<number | null>(setup.quickSlots).fill(null), nextStackId };
}

export function countItem(state: InventoryState, item: ItemId, container?: ContainerId): number {
  const ids = container ? [container] : (Object.keys(state.containers) as ContainerId[]);
  return ids
    .flatMap((id) => state.containers[id] ?? [])
    .reduce((total, stack) => total + (stack?.item === item ? stack.count : 0), 0);
}

/** Mutable working copy used while planning one command. */
interface Draft {
  containers: Partial<Record<ContainerId, Slot[]>>;
  nextStackId: number;
  /** Consumed stack id to the stack that absorbed it. */
  merged: Map<number, number>;
}

const draftOf = (state: InventoryState): Draft => ({
  containers: Object.fromEntries(
    Object.entries(state.containers).map(([id, slots]) => [id, [...slots]]),
  ),
  nextStackId: state.nextStackId,
  merged: new Map(),
});

const slotsOf = (draft: Draft, ref: SlotRef): Slot[] | null => {
  const slots = draft.containers[ref.container];
  if (!slots || !Number.isInteger(ref.slot) || ref.slot < 0 || ref.slot >= slots.length)
    return null;
  return slots;
};

const newStack = (draft: Draft, item: ItemId, count: number): Stack => {
  const id = draft.nextStackId;
  draft.nextStackId += 1;
  return { id, item, count };
};

const validAmount = (amount: number, count: number) =>
  Number.isInteger(amount) && amount >= 1 && amount <= count;

/** Spread `amount` of the stack at `from` into another container. Returns how much moved. */
function distribute(draft: Draft, from: SlotRef, to: ContainerId, amount: number): number {
  const source = slotsOf(draft, from);
  const target = draft.containers[to];
  const stack = source?.[from.slot];
  if (!source || !target || !stack) return 0;
  const limit = getItem(stack.item).stackLimit;
  let left = amount;
  for (let i = 0; i < target.length && left > 0; i += 1) {
    const other = target[i];
    if (!other || other.item !== stack.item || other.count >= limit) continue;
    const put = Math.min(left, limit - other.count);
    target[i] = { ...other, count: other.count + put };
    left -= put;
    if (put === stack.count) draft.merged.set(stack.id, other.id);
  }
  for (let i = 0; i < target.length && left > 0; i += 1) {
    if (target[i]) continue;
    const put = Math.min(left, limit);
    target[i] = put === stack.count ? stack : newStack(draft, stack.item, put);
    left -= put;
  }
  const moved = amount - left;
  source[from.slot] = moved === stack.count ? null : { ...stack, count: stack.count - moved };
  return moved;
}

function finish(state: InventoryState, draft: Draft, receipt: Receipt): TransactResult {
  const pack = draft.containers.pack ?? [];
  const inPack = (id: number) => pack.some((stack) => stack?.id === id);
  const quick = state.quick.map((ref) => {
    if (ref === null || inPack(ref)) return ref;
    const survivor = draft.merged.get(ref);
    return survivor !== undefined && inPack(survivor) ? survivor : null;
  });
  return {
    ok: true,
    next: { containers: draft.containers, quick, nextStackId: draft.nextStackId },
    receipt,
  };
}

const reject = (reason: RejectReason): TransactResult => ({ ok: false, reason });

/**
 * Remove parts from containers, in order, all or nothing. Used for escrow and repairs; returns
 * null when the parts are not all there.
 */
export function takeItems(
  state: InventoryState,
  parts: readonly (readonly [ItemId, number])[],
  from: readonly ContainerId[],
): InventoryState | null {
  const draft = draftOf(state);
  for (const [item, count] of parts) {
    let need = count;
    for (const id of from) {
      const slots = draft.containers[id];
      if (!slots) continue;
      // Take from the end so the first stacks, often quick slotted, stay put.
      for (let i = slots.length - 1; i >= 0 && need > 0; i -= 1) {
        const stack = slots[i];
        if (!stack || stack.item !== item) continue;
        const take = Math.min(need, stack.count);
        need -= take;
        slots[i] = take === stack.count ? null : { ...stack, count: stack.count - take };
      }
    }
    if (need > 0) return null;
  }
  const done = finish(state, draft, { item: null, moved: 0, partial: false });
  return done.ok ? done.next : null;
}

/** Add items to containers, in order, all or nothing; null when they do not all fit. */
export function giveItems(
  state: InventoryState,
  item: ItemId,
  count: number,
  to: readonly ContainerId[],
): InventoryState | null {
  const draft = draftOf(state);
  const limit = getItem(item).stackLimit;
  let left = count;
  for (const id of to) {
    const slots = draft.containers[id];
    if (!slots) continue;
    for (let i = 0; i < slots.length && left > 0; i += 1) {
      const stack = slots[i];
      if (!stack || stack.item !== item || stack.count >= limit) continue;
      const put = Math.min(left, limit - stack.count);
      slots[i] = { ...stack, count: stack.count + put };
      left -= put;
    }
  }
  for (const id of to) {
    const slots = draft.containers[id];
    if (!slots) continue;
    for (let i = 0; i < slots.length && left > 0; i += 1) {
      if (slots[i]) continue;
      const put = Math.min(left, limit);
      slots[i] = newStack(draft, item, put);
      left -= put;
    }
  }
  if (left > 0) return null;
  const done = finish(state, draft, { item, moved: count, partial: false });
  return done.ok ? done.next : null;
}

export function transact(state: InventoryState, command: InventoryCommand): TransactResult {
  const draft = draftOf(state);

  switch (command.kind) {
    case "move": {
      const fromSlots = slotsOf(draft, command.from);
      const toSlots = slotsOf(draft, command.to);
      if (!fromSlots || !toSlots) return reject("invalid_slot");
      const stack = fromSlots[command.from.slot];
      if (!stack) return reject("empty_source");
      if (
        command.from.container === command.to.container &&
        command.from.slot === command.to.slot
      ) {
        return reject("same_slot");
      }
      const amount = command.amount ?? stack.count;
      if (!validAmount(amount, stack.count)) return reject("invalid_amount");
      const other = toSlots[command.to.slot] ?? null;
      const limit = getItem(stack.item).stackLimit;

      if (!other) {
        const moving = amount === stack.count ? stack : newStack(draft, stack.item, amount);
        toSlots[command.to.slot] = moving;
        fromSlots[command.from.slot] =
          amount === stack.count ? null : { ...stack, count: stack.count - amount };
        return finish(state, draft, { item: stack.item, moved: amount, partial: false });
      }
      if (other.item === stack.item && limit > 1) {
        const put = Math.min(amount, limit - other.count);
        if (put === 0) return reject("destination_full");
        toSlots[command.to.slot] = { ...other, count: other.count + put };
        const left = stack.count - put;
        fromSlots[command.from.slot] = left === 0 ? null : { ...stack, count: left };
        if (left === 0) draft.merged.set(stack.id, other.id);
        return finish(state, draft, { item: stack.item, moved: put, partial: put < amount });
      }
      if (amount !== stack.count) return reject("incompatible");
      toSlots[command.to.slot] = stack;
      fromSlots[command.from.slot] = other;
      return finish(state, draft, { item: stack.item, moved: amount, partial: false });
    }

    case "quickTransfer": {
      const fromSlots = slotsOf(draft, command.from);
      if (!fromSlots || !draft.containers[command.to]) return reject("invalid_slot");
      if (command.from.container === command.to) return reject("same_slot");
      const stack = fromSlots[command.from.slot];
      if (!stack) return reject("empty_source");
      const amount = command.amount ?? stack.count;
      if (!validAmount(amount, stack.count)) return reject("invalid_amount");
      const moved = distribute(draft, command.from, command.to, amount);
      if (moved === 0) return reject("destination_full");
      return finish(state, draft, { item: stack.item, moved, partial: moved < amount });
    }

    case "takeAll": {
      const source = draft.containers[command.from];
      if (!source || !draft.containers[command.to]) return reject("invalid_slot");
      if (command.from === command.to) return reject("same_slot");
      const wanted = source.reduce((total, stack) => total + (stack?.count ?? 0), 0);
      if (wanted === 0) return reject("nothing_to_take");
      let moved = 0;
      for (let slot = 0; slot < source.length; slot += 1) {
        const stack = source[slot];
        if (!stack) continue;
        moved += distribute(draft, { container: command.from, slot }, command.to, stack.count);
      }
      if (moved === 0) return reject("destination_full");
      return finish(state, draft, { item: null, moved, partial: moved < wanted });
    }

    case "split": {
      const slots = slotsOf(draft, command.from);
      if (!slots) return reject("invalid_slot");
      const stack = slots[command.from.slot];
      if (!stack) return reject("empty_source");
      if (!validAmount(command.amount, stack.count - 1)) return reject("invalid_amount");
      const empty = slots.indexOf(null);
      if (empty < 0) return reject("destination_full");
      slots[empty] = newStack(draft, stack.item, command.amount);
      slots[command.from.slot] = { ...stack, count: stack.count - command.amount };
      return finish(state, draft, { item: stack.item, moved: command.amount, partial: false });
    }

    case "assignQuick": {
      if (
        !Number.isInteger(command.quick) ||
        command.quick < 0 ||
        command.quick >= state.quick.length
      ) {
        return reject("invalid_slot");
      }
      const quick = [...state.quick];
      if (command.slot === null) {
        quick[command.quick] = null;
      } else {
        const slots = slotsOf(draft, { container: "pack", slot: command.slot });
        if (!slots) return reject("invalid_slot");
        const stack = slots[command.slot];
        if (!stack) return reject("empty_source");
        // One reference per stack: reassigning moves it.
        for (let i = 0; i < quick.length; i += 1) if (quick[i] === stack.id) quick[i] = null;
        quick[command.quick] = stack.id;
      }
      return {
        ok: true,
        next: { ...state, quick },
        receipt: { item: null, moved: 0, partial: false },
      };
    }
  }
}
