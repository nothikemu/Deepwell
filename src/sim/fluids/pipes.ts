/**
 * Pipes hold liquid segment by segment. Content steps one segment per pass toward a sink with room;
 * a disconnected line keeps what it holds. Liquids never mix.
 */
import { NEIGHBOURS, OPPOSITE } from "../networks/sides";

export type Liquid = "fresh" | "waste" | "brine";

export const SEGMENT_CAPACITY = 100;
export const PIPE_RATE = 50;

export interface PipeSegment {
  id: number;
  x: number;
  y: number;
  sides: number;
  /** False when broken or shut at a cutoff. */
  intact: boolean;
  liquid: Liquid | null;
  amount: number;
}

export interface PipeSource {
  segment: number;
  liquid: Liquid;
  available: number;
}

export interface PipeSink {
  segment: number;
  liquid: Liquid;
  room: number;
  taken: number;
}

const carries = (segment: PipeSegment, liquid: Liquid) =>
  segment.liquid === null || segment.liquid === liquid;

function drop(segment: PipeSegment, amount: number): void {
  segment.amount -= amount;
  if (segment.amount === 0) segment.liquid = null;
}

export function flowPipes(
  segments: readonly PipeSegment[],
  sources: readonly PipeSource[],
  sinks: readonly PipeSink[],
  rotation: number,
): void {
  const at = new Map(segments.map((s) => [`${s.x},${s.y}`, s]));
  const byId = new Map(segments.map((s) => [s.id, s]));
  const neighbours = (s: PipeSegment): PipeSegment[] =>
    NEIGHBOURS.flatMap(([side, dx, dy]) => {
      const other = at.get(`${s.x + dx},${s.y + dy}`);
      return s.intact && other?.intact && s.sides & side && other.sides & OPPOSITE[side]!
        ? [other]
        : [];
    });

  for (const sink of sinks) {
    const segment = byId.get(sink.segment);
    if (!segment?.intact || segment.liquid !== sink.liquid) continue;
    const take = Math.min(segment.amount, sink.room, PIPE_RATE);
    drop(segment, take);
    sink.taken += take;
    sink.room -= take;
  }

  // Distance to the nearest sink that still has room, per liquid.
  const distance = new Map<number, number>();
  let frontier = sinks.flatMap((sink) => {
    const s = byId.get(sink.segment);
    return s?.intact && sink.room > 0 && carries(s, sink.liquid) ? [s] : [];
  });
  for (const s of frontier) distance.set(s.id, 0);
  for (let d = 1; frontier.length > 0; d += 1) {
    const next: PipeSegment[] = [];
    for (const s of frontier) {
      for (const n of neighbours(s)) {
        if (distance.has(n.id)) continue;
        distance.set(n.id, d);
        next.push(n);
      }
    }
    frontier = next;
  }

  const ordered = [...segments]
    .filter((s) => s.amount > 0 && (distance.get(s.id) ?? 0) > 0)
    .sort((a, b) => distance.get(a.id)! - distance.get(b.id)! || a.id - b.id);
  for (const s of ordered) {
    const downhill = neighbours(s).filter(
      (n) => distance.get(n.id) === distance.get(s.id)! - 1 && carries(n, s.liquid!),
    );
    const target = downhill[rotation % Math.max(1, downhill.length)];
    if (!target) continue;
    const move = Math.min(s.amount, PIPE_RATE, SEGMENT_CAPACITY - target.amount);
    if (move <= 0) continue;
    target.liquid = s.liquid;
    target.amount += move;
    drop(s, move);
  }

  for (const source of sources) {
    const segment = byId.get(source.segment);
    if (!segment?.intact || !carries(segment, source.liquid)) continue;
    const put = Math.min(source.available, PIPE_RATE, SEGMENT_CAPACITY - segment.amount);
    if (put <= 0) continue;
    segment.liquid = source.liquid;
    segment.amount += put;
    source.available -= put;
  }
}
