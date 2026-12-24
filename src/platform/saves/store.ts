/** Where saves live. Each slot keeps the newest copy and the one before it. */
import type { Envelope } from "../../sim/save/envelope";

export interface SaveRecord {
  current: Envelope;
  previous: Envelope | null;
}

export interface SaveBackend {
  read(slot: string): Promise<SaveRecord | null>;
  slots(): Promise<string[]>;
  /**
   * Replace the current copy, keeping the old one as the backup, in one transaction. Refused as
   * stale when the stored revision is newer than the writer last saw.
   */
  write(slot: string, next: Envelope, expected: number): Promise<"ok" | "stale">;
  remove(slot: string): Promise<void>;
}

export class OutOfSpace extends Error {
  constructor() {
    super("out of space");
  }
}
