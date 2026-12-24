/**
 * Gas transport in integer marks (§06 of the brief). One pass reads a snapshot, proposes bulk flow
 * toward lower pressure plus symmetric composition swaps, scales each donor so it never goes
 * negative, splits packets by the donor's composition and commits everything at once.
 */
export const SPECIES = 5;
export const GAS = { oxygen: 0, carrier: 1, methane: 2, sulfide: 3, vapor: 4 } as const;
export const GAS_NAMES = ["oxygen", "carrier", "methane", "sulfide", "vapor"] as const;

/** A full dry cell of fresh air holds 1,000 marks. */
export const CELL_MARKS = 1000;
export const OUTSIDE_AIR: readonly number[] = [220, 780, 0, 0, 0];
/** Index meaning "outside the station" in moves. */
export const OUTSIDE = -1;

const DEFAULT_TEMPERATURE = 3000;

export class GasField {
  readonly gas: Int32Array;
  /** Free volume in marks; water takes some away. Never below the headspace. */
  readonly volume: Int32Array;

  constructor(readonly count: number) {
    this.gas = new Int32Array(count * SPECIES);
    this.volume = new Int32Array(count).fill(CELL_MARKS);
  }

  set(cell: number, mix: readonly number[]): void {
    for (let s = 0; s < SPECIES; s += 1) this.gas[cell * SPECIES + s] = mix[s] ?? 0;
  }

  mix(cell: number): number[] {
    return Array.from(this.gas.subarray(cell * SPECIES, cell * SPECIES + SPECIES));
  }

  total(cell: number): number {
    let sum = 0;
    for (let s = 0; s < SPECIES; s += 1) sum += this.gas[cell * SPECIES + s]!;
    return sum;
  }

  /** Station-wide totals per species. */
  sum(): number[] {
    const totals = Array<number>(SPECIES).fill(0);
    for (let i = 0; i < this.gas.length; i += 1) totals[i % SPECIES]! += this.gas[i]!;
    return totals;
  }
}

export interface Face {
  a: number;
  b: number;
  /** When true, `a` is directly above `b`. */
  vertical: boolean;
  open: boolean;
  /** Most marks a pressure difference may push through per step. A door passes less than a wall. */
  bulkCap?: number;
  /** Most marks traded each way per step by mixing. */
  swapCap?: number;
}

/** Share of a species the vertical preference moves per step: methane up, sulfide down. */
const DRIFT = 64;

/** An opening to outside air. A flap only lets pressure out. */
export interface Port {
  cell: number;
  open: boolean;
  kind: "vent" | "flap";
}

export interface Packet {
  from: number;
  to: number;
  amount: number;
}

export interface Ledger {
  inflow: number[];
  outflow: number[];
}

export interface TransportOptions {
  faces: readonly Face[];
  /** Quantisation debt per face. */
  debt: Int32Array;
  ports?: readonly Port[];
  portDebt?: Int32Array;
  fans?: readonly Packet[];
  forced?: readonly Packet[];
  bulk: boolean;
  swap: boolean;
  /** Test hook: propose in the opposite order. Results must not change. */
  reverse?: boolean;
  ledger?: Ledger;
  /** Absolute temperature per cell in deci-degrees. */
  temperature?: Int32Array;
  /** Thermal energy travels with the gas. */
  heat?: { energy: Int32Array; capacity: Int32Array; outside: number };
}

interface Move {
  from: number;
  to: number;
  amount: number;
  /** Canonical order, independent of proposal order. */
  key: number;
  /** Both halves of a swap share a pair id and move the same amount. */
  pair: number;
}

/**
 * Whole marks a face should carry this pass: a quarter of what would equalise pressure, with the
 * remainder kept on the face.
 */
function bulkAmount(debt: Int32Array, face: number, equalising: number): number {
  if (equalising === 0 || Math.sign(debt[face]!) * Math.sign(equalising) < 0) debt[face] = 0;
  debt[face]! += equalising * 64;
  const amount = Math.trunc(debt[face]! / 256);
  debt[face]! -= amount * 256;
  return amount;
}

/** Split `total` across weights exactly, giving leftovers to the largest fractions. */
export function largestRemainder(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return weights.map(() => 0);
  const shares = weights.map((w) => Math.floor((total * w) / sum));
  let left = total - shares.reduce((a, b) => a + b, 0);
  const order = weights
    .map((w, i) => ({ i, fraction: (total * w) % sum }))
    .sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  for (let k = 0; left > 0; k += 1, left -= 1) shares[order[k]!.i]! += 1;
  return shares;
}

export function transportGas(field: GasField, o: TransportOptions): void {
  const totals = new Int32Array(field.count);
  for (let i = 0; i < field.count; i += 1) totals[i] = field.total(i);

  const outsideT = o.heat ? o.heat.outside * 10 : DEFAULT_TEMPERATURE;
  const temperature = (i: number) =>
    i === OUTSIDE ? outsideT : (o.temperature?.[i] ?? DEFAULT_TEMPERATURE);
  const marks = (i: number) => (i === OUTSIDE ? CELL_MARKS : totals[i]!);
  const volume = (i: number) => (i === OUTSIDE ? CELL_MARKS : field.volume[i]!);

  const moves: Move[] = [];
  let pairs = 0;
  // Outdoors is a reservoir: only the inside moves to meet it.
  const excess = (i: number) => marks(i) - Math.trunc((volume(i) * outsideT) / temperature(i));
  const equalising = (a: number, b: number) => {
    if (b === OUTSIDE) return excess(a);
    if (a === OUTSIDE) return -excess(b);
    const va = volume(a) * temperature(b);
    const vb = volume(b) * temperature(a);
    // Amount from a to b that would level pressure at the current temperatures.
    return Math.trunc(
      (marks(a) * temperature(a) * volume(b) - marks(b) * temperature(b) * volume(a)) / (va + vb),
    );
  };
  const bulk = (
    a: number,
    b: number,
    debt: Int32Array,
    face: number,
    key: number,
    cap = Infinity,
  ) => {
    const wanted = bulkAmount(debt, face, equalising(a, b));
    const amount = Math.min(Math.abs(wanted), cap);
    if (amount === 0) return;
    moves.push(
      wanted > 0
        ? { from: a, to: b, amount, key, pair: -1 }
        : { from: b, to: a, amount, key, pair: -1 },
    );
  };
  const species = (i: number, s: number) =>
    i === OUTSIDE ? OUTSIDE_AIR[s]! : field.gas[i * SPECIES + s]!;
  const alike = (a: number, b: number) => {
    for (let s = 0; s < SPECIES; s += 1) {
      if (species(a, s) * marks(b) !== species(b, s) * marks(a)) return false;
    }
    return true;
  };
  const swap = (a: number, b: number, key: number, cap = Infinity) => {
    const amount = Math.min(Math.floor(Math.min(marks(a), marks(b)) / 16), cap);
    // Trading identical mixtures changes nothing.
    if (amount === 0 || alike(a, b)) return;
    moves.push({ from: a, to: b, amount, key, pair: pairs });
    moves.push({ from: b, to: a, amount, key: key + 1, pair: pairs });
    pairs += 1;
  };

  const faceOrder = [...o.faces.keys()];
  if (o.reverse) faceOrder.reverse();
  for (const f of faceOrder) {
    const face = o.faces[f]!;
    if (!face.open) {
      o.debt[f] = 0;
      continue;
    }
    if (o.bulk) bulk(face.a, face.b, o.debt, f, f * 4, face.bulkCap);
    if (o.swap) swap(face.a, face.b, f * 4 + 1, face.swapCap);
  }
  const portBase = o.faces.length * 4;
  (o.ports ?? []).forEach((port, p) => {
    if (!port.open) return;
    const key = portBase + p * 4;
    const debt = o.portDebt ?? new Int32Array((o.ports ?? []).length);
    if (port.kind === "flap") {
      if (equalising(port.cell, OUTSIDE) > 0) bulk(port.cell, OUTSIDE, debt, p, key);
      return;
    }
    if (o.bulk) bulk(port.cell, OUTSIDE, debt, p, key);
    if (o.swap) swap(port.cell, OUTSIDE, key + 1);
  });
  const directedBase = portBase + (o.ports?.length ?? 0) * 4;
  [...(o.fans ?? []), ...(o.forced ?? [])].forEach((packet, k) => {
    const limit = packet.from === OUTSIDE ? packet.amount : Math.floor(totals[packet.from]! / 2);
    const amount = Math.min(packet.amount, limit);
    if (amount > 0) moves.push({ ...packet, amount, key: directedBase + k, pair: -1 });
  });
  moves.sort((a, b) => a.key - b.key);

  // Scale every donor so its outgoing proposals fit its stock.
  const outgoing = new Int32Array(field.count);
  for (const move of moves) if (move.from !== OUTSIDE) outgoing[move.from]! += move.amount;
  for (const move of moves) {
    if (move.from !== OUTSIDE && outgoing[move.from]! > totals[move.from]!) {
      move.amount = Math.floor((move.amount * totals[move.from]!) / outgoing[move.from]!);
    }
  }
  const smallest = new Map<number, number>();
  for (const move of moves) {
    if (move.pair >= 0)
      smallest.set(move.pair, Math.min(move.amount, smallest.get(move.pair) ?? move.amount));
  }
  for (const move of moves) if (move.pair >= 0) move.amount = smallest.get(move.pair)!;

  // Allocate each donor's combined packet by composition, then partition it in canonical order.
  const pools = new Map<number, number[]>();
  const sent = new Int32Array(field.count);
  for (const move of moves) if (move.from !== OUTSIDE) sent[move.from]! += move.amount;
  const pool = (donor: number): number[] => {
    let existing = pools.get(donor);
    if (!existing) {
      existing = largestRemainder(sent[donor]!, field.mix(donor));
      pools.set(donor, existing);
    }
    return existing;
  };

  const delta = new Int32Array(field.gas.length);
  const heatDelta = o.heat ? new Int32Array(field.count) : null;
  for (const move of moves) {
    if (move.amount === 0) continue;
    let share: number[];
    if (move.from === OUTSIDE) {
      share = largestRemainder(move.amount, OUTSIDE_AIR);
    } else {
      const remaining = pool(move.from);
      share = largestRemainder(move.amount, remaining);
      for (let s = 0; s < SPECIES; s += 1) remaining[s]! -= share[s]!;
    }
    for (let s = 0; s < SPECIES; s += 1) {
      const x = share[s]!;
      if (move.from !== OUTSIDE) delta[move.from * SPECIES + s]! -= x;
      else if (o.ledger) o.ledger.inflow[s]! += x;
      if (move.to !== OUTSIDE) delta[move.to * SPECIES + s]! += x;
      else if (o.ledger) o.ledger.outflow[s]! += x;
    }
    if (o.heat && heatDelta) {
      const { energy, capacity, outside } = o.heat;
      const carried =
        move.from === OUTSIDE
          ? move.amount * outside
          : Math.floor((energy[move.from]! * move.amount) / Math.max(1, capacity[move.from]!));
      if (move.from !== OUTSIDE) heatDelta[move.from]! -= carried;
      if (move.to !== OUTSIDE) heatDelta[move.to]! += carried;
    }
  }

  for (let i = 0; i < field.gas.length; i += 1) {
    field.gas[i]! += delta[i]!;
    if (field.gas[i]! < 0) throw new Error(`negative gas in cell ${Math.floor(i / SPECIES)}`);
  }
  if (o.swap) drift(field, o.faces);
  if (o.heat && heatDelta)
    for (let i = 0; i < field.count; i += 1) o.heat.energy[i]! += heatDelta[i]!;
}

/**
 * The weak vertical preference of §06.3: through open floor hatches methane drifts up and sulfide
 * drifts down, each traded for carrier so no pressure is made.
 */
function drift(field: GasField, faces: readonly Face[]): void {
  const snapshot = field.gas.slice();
  for (const face of faces) {
    if (!face.open || !face.vertical || face.a === OUTSIDE || face.b === OUTSIDE) continue;
    for (const [s, from, to] of [
      [GAS.methane, face.b, face.a],
      [GAS.sulfide, face.a, face.b],
    ] as const) {
      const amount = Math.min(
        Math.ceil(snapshot[from * SPECIES + s]! / DRIFT),
        field.gas[from * SPECIES + s]!,
        field.gas[to * SPECIES + GAS.carrier]!,
      );
      field.gas[from * SPECIES + s]! -= amount;
      field.gas[to * SPECIES + s]! += amount;
      field.gas[to * SPECIES + GAS.carrier]! -= amount;
      field.gas[from * SPECIES + GAS.carrier]! += amount;
    }
  }
}
