/**
 * Which things a cable (or signal wire) actually joins. Segments connect only through facing ports;
 * a device connects to any segment that faces one of its cells.
 */
import { NEIGHBOURS, OPPOSITE } from "./sides";

export interface Conductor {
  id: number;
  x: number;
  y: number;
  sides: number;
  state: "intact" | "broken" | "open";
}

export interface PowerNode {
  id: string;
  cells: readonly (readonly [number, number])[];
}

export interface Network {
  nodes: string[];
  conductors: number[];
}

export type Break = { kind: "segment"; id: number } | { kind: "gap"; x: number; y: number };

type Vertex = string | number;

function adjacency(
  conductors: readonly Conductor[],
  nodes: readonly PowerNode[],
  ideal: boolean,
): Map<Vertex, Vertex[]> {
  const live = conductors.filter((c) => ideal || c.state === "intact");
  const at = new Map(live.map((c) => [`${c.x},${c.y}`, c]));
  const nodeAt = new Map(nodes.flatMap((n) => n.cells.map(([x, y]) => [`${x},${y}`, n.id])));
  const edges = new Map<Vertex, Vertex[]>();
  const append = (from: Vertex, to: Vertex) => {
    const list = edges.get(from);
    if (list) list.push(to);
    else edges.set(from, [to]);
  };
  const link = (a: Vertex, b: Vertex) => {
    append(a, b);
    append(b, a);
  };
  for (const c of live) {
    const own = nodeAt.get(`${c.x},${c.y}`);
    if (own) link(c.id, own);
    for (const [side, dx, dy] of NEIGHBOURS) {
      if (!(c.sides & side)) continue;
      const key = `${c.x + dx},${c.y + dy}`;
      const other = at.get(key);
      // Each segment pair is linked once, from the lower id.
      if (other && other.sides & OPPOSITE[side]! && c.id < other.id) link(c.id, other.id);
      const device = nodeAt.get(key);
      if (device && device !== own) link(c.id, device);
    }
  }
  return edges;
}

function reach(edges: Map<Vertex, Vertex[]>, start: Vertex): Map<Vertex, Vertex | null> {
  const parent = new Map<Vertex, Vertex | null>([[start, null]]);
  const queue: Vertex[] = [start];
  for (let i = 0; i < queue.length; i += 1) {
    const v = queue[i]!;
    for (const next of edges.get(v) ?? []) {
      if (parent.has(next)) continue;
      parent.set(next, v);
      queue.push(next);
    }
  }
  return parent;
}

export function connect(conductors: readonly Conductor[], nodes: readonly PowerNode[]): Network[] {
  const edges = adjacency(conductors, nodes, false);
  const seen = new Set<Vertex>();
  const networks: Network[] = [];
  const starts: Vertex[] = [
    ...nodes.map((n) => n.id),
    ...[...conductors].sort((a, b) => a.id - b.id).map((c) => c.id),
  ];
  for (const start of starts) {
    if (seen.has(start)) continue;
    const members = [...reach(edges, start).keys()];
    for (const member of members) seen.add(member);
    const order = new Map(nodes.map((n, i) => [n.id, i]));
    networks.push({
      nodes: members
        .filter((m): m is string => typeof m === "string")
        .sort((a, b) => order.get(a)! - order.get(b)!),
      conductors: members.filter((m): m is number => typeof m === "number").sort((a, b) => a - b),
    });
  }
  return networks;
}

/** The segments a signal or charge would follow if everything on the way were sound. */
export function route(
  conductors: readonly Conductor[],
  nodes: readonly PowerNode[],
  from: string,
  to: string,
): number[] | null {
  const ideal = reach(adjacency(conductors, nodes, true), from);
  if (!ideal.has(to)) return null;
  const path: number[] = [];
  for (let v: Vertex | null = to; v !== null; v = ideal.get(v)!) {
    if (typeof v === "number") path.unshift(v);
  }
  return path;
}

/** The first thing wrong between a supply and a device, walking from the supply. */
export function firstBreak(
  conductors: readonly Conductor[],
  nodes: readonly PowerNode[],
  from: string,
  to: string,
): Break | null {
  const ideal = reach(adjacency(conductors, nodes, true), from);
  if (ideal.has(to)) {
    const path: Vertex[] = [];
    for (let v: Vertex | null = to; v !== null; v = ideal.get(v)!) path.unshift(v);
    const byId = new Map(conductors.map((c) => [c.id, c]));
    for (const v of path) {
      if (typeof v === "number" && byId.get(v)!.state !== "intact") {
        return { kind: "segment", id: v };
      }
    }
    return null;
  }
  const real = adjacency(conductors, nodes, false);
  const cellsOf = (vertices: Iterable<Vertex>) =>
    [...vertices].flatMap((v) => {
      if (typeof v === "number") {
        const c = conductors.find((s) => s.id === v)!;
        return [[c.x, c.y] as const];
      }
      return nodes.find((n) => n.id === v)?.cells ?? [];
    });
  const supply = cellsOf(reach(real, from).keys());
  const demand = cellsOf(reach(real, to).keys());
  let best: {
    distance: number;
    a: readonly [number, number];
    b: readonly [number, number];
  } | null = null;
  for (const a of supply) {
    for (const b of demand) {
      const distance = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
      if (!best || distance < best.distance) best = { distance, a, b };
    }
  }
  if (!best) return null;
  const [ax, ay] = best.a;
  const [bx, by] = best.b;
  return ax !== bx
    ? { kind: "gap", x: ax + Math.sign(bx - ax), y: ay }
    : { kind: "gap", x: ax, y: ay + Math.sign(by - ay) };
}
