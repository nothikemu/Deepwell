/**
 * One writer for every slot. A save is captured when asked, written in turn, read back before it
 * counts, and never lands on top of something newer than this writer has seen.
 */
import { OutOfSpace, type SaveBackend } from "../platform/saves/store";
import { envelopeOf, openEnvelope, type Envelope, type OpenFailure } from "../sim/save/envelope";
import type { World } from "../sim/world";

export const BUILD = "0.7.0";

export type SaveStatus = "idle" | "saving" | "saved" | "failed";
export type SaveResult =
  { ok: true; revision: number } | { ok: false; reason: "stale" | "full" | "failed" };
export type LoadResult =
  | { ok: true; world: World; envelope: Envelope; recovered: boolean }
  | { ok: false; reason: OpenFailure | "empty" | "failed"; version?: number };
export type ImportResult =
  { ok: true } | { ok: false; reason: OpenFailure | "occupied" | "full" | "failed" };

export interface SlotSummary {
  slot: string;
  station: string;
  day: number;
  minute: number;
  updated: string;
  revision: number;
}

export class SaveManager {
  status: SaveStatus = "idle";
  private readonly seen = new Map<string, number>();
  private queue: Promise<unknown> = Promise.resolve();
  private worldId: string;

  constructor(
    private readonly backend: SaveBackend,
    private readonly now: () => string,
    newWorldId: () => string,
  ) {
    this.worldId = newWorldId();
  }

  private inTurn<T>(job: () => Promise<T>): Promise<T> {
    const next = this.queue.then(job, job);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async write(slot: string, envelope: Envelope): Promise<SaveResult> {
    try {
      const stored = await this.backend.read(slot);
      const latest = stored?.current.revision ?? 0;
      const expected = this.seen.get(slot) ?? latest;
      if (latest > expected) return { ok: false, reason: "stale" };
      const next = { ...envelope, revision: latest + 1 };
      if (stored && stored.current.world === next.world) next.created = stored.current.created;
      if ((await this.backend.write(slot, next, expected)) === "stale") {
        return { ok: false, reason: "stale" };
      }
      this.seen.set(slot, next.revision);
      const back = await this.backend.read(slot);
      if (!back || !openEnvelope(back.current).ok) return { ok: false, reason: "failed" };
      return { ok: true, revision: next.revision };
    } catch (error) {
      return { ok: false, reason: error instanceof OutOfSpace ? "full" : "failed" };
    }
  }

  save(slot: string, world: World): Promise<SaveResult> {
    // Captured now, between ticks; written when the writer is free.
    const time = this.now();
    const envelope = envelopeOf(world, {
      build: BUILD,
      world: this.worldId,
      slot,
      revision: 0,
      created: time,
      updated: time,
    });
    this.status = "saving";
    return this.inTurn(async () => {
      const result = await this.write(slot, envelope);
      this.status = result.ok ? "saved" : "failed";
      return result;
    });
  }

  load(slot: string): Promise<LoadResult> {
    return this.inTurn(async (): Promise<LoadResult> => {
      let record;
      try {
        record = await this.backend.read(slot);
      } catch {
        return { ok: false, reason: "failed" };
      }
      if (!record) return { ok: false, reason: "empty" };
      this.seen.set(slot, record.current.revision);
      let opened = openEnvelope(record.current);
      let recovered = false;
      if (!opened.ok && opened.reason !== "future" && record.previous) {
        const older = openEnvelope(record.previous);
        if (older.ok) {
          opened = older;
          recovered = true;
        }
      }
      if (!opened.ok) return opened;
      this.worldId = opened.envelope.world;
      return { ok: true, world: opened.world, envelope: opened.envelope, recovered };
    });
  }

  list(): Promise<SlotSummary[]> {
    return this.inTurn(async () => {
      const list: SlotSummary[] = [];
      for (const slot of await this.backend.slots()) {
        const record = await this.backend.read(slot);
        if (!record) continue;
        const { station, day, minute, updated, revision } = record.current;
        this.seen.set(slot, revision);
        list.push({ slot, station, day, minute, updated, revision });
      }
      return list;
    });
  }

  async export(slot: string): Promise<string | null> {
    const record = await this.backend.read(slot);
    return record ? JSON.stringify(record.current) : null;
  }

  /** A file from outside goes into an empty slot, only once it opens cleanly. */
  import(text: string, slot: string): Promise<ImportResult> {
    return this.inTurn(async (): Promise<ImportResult> => {
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return { ok: false, reason: "format" };
      }
      const opened = openEnvelope(raw);
      if (!opened.ok) return { ok: false, reason: opened.reason };
      try {
        if (await this.backend.read(slot)) return { ok: false, reason: "occupied" };
        const next = { ...opened.envelope, slot, revision: 1 };
        if ((await this.backend.write(slot, next, 0)) === "stale") {
          return { ok: false, reason: "occupied" };
        }
        this.seen.set(slot, 1);
        return { ok: true };
      } catch (error) {
        return { ok: false, reason: error instanceof OutOfSpace ? "full" : "failed" };
      }
    });
  }

  remove(slot: string): Promise<void> {
    this.seen.delete(slot);
    return this.inTurn(() => this.backend.remove(slot));
  }
}
