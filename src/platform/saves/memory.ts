/**
 * Saves held in memory: the fallback when the browser keeps nothing, and the test double that can
 * fail at any stage of a write.
 */
import type { Envelope } from "../../sim/save/envelope";
import { OutOfSpace, type SaveBackend, type SaveRecord } from "./store";

export class MemoryBackend implements SaveBackend {
  readonly records = new Map<string, SaveRecord>();
  /** Fault injection for the tests. */
  failAt: "read" | "write" | "verify" | null = null;
  quota = Number.POSITIVE_INFINITY;

  read(slot: string): Promise<SaveRecord | null> {
    if (this.failAt === "read") return Promise.reject(new Error("read interrupted"));
    const record = this.records.get(slot);
    return Promise.resolve(record ? structuredClone(record) : null);
  }

  slots(): Promise<string[]> {
    return Promise.resolve([...this.records.keys()].sort());
  }

  write(slot: string, next: Envelope, expected: number): Promise<"ok" | "stale"> {
    if (this.failAt === "write") return Promise.reject(new Error("write interrupted"));
    if (next.payload.length > this.quota) return Promise.reject(new OutOfSpace());
    const stored = this.records.get(slot);
    if (stored && stored.current.revision > expected) return Promise.resolve("stale");
    const copy = structuredClone(next);
    // A torn write: the bytes land damaged.
    if (this.failAt === "verify") copy.payload = copy.payload.slice(1);
    this.records.set(slot, { current: copy, previous: stored?.current ?? null });
    return Promise.resolve("ok");
  }

  remove(slot: string): Promise<void> {
    this.records.delete(slot);
    return Promise.resolve();
  }
}
