/**
 * Saves in IndexedDB. Each write is one transaction that keeps the previous copy, so a crash or a
 * full disk leaves the old save as it was.
 */
import type { Envelope } from "../../sim/save/envelope";
import { MemoryBackend } from "../saves/memory";
import { OutOfSpace, type SaveBackend, type SaveRecord } from "../saves/store";

const DATABASE = "rig-bottom";
const STORE = "slots";

interface Row extends SaveRecord {
  slot: string;
}

const request = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error("storage request failed"));
  });

const failure = (error: DOMException | null) =>
  error?.name === "QuotaExceededError" ? new OutOfSpace() : (error ?? new Error("storage failed"));

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DATABASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "slot" });
    r.onsuccess = () => {
      // Another tab wanting a newer database may close this one.
      r.result.onversionchange = () => r.result.close();
      resolve(r.result);
    };
    r.onerror = () => reject(r.error ?? new Error("storage would not open"));
    r.onblocked = () => reject(new Error("another tab holds the old save database"));
  });
}

export class IndexedDbBackend implements SaveBackend {
  private database: Promise<IDBDatabase> | null = null;

  private db(): Promise<IDBDatabase> {
    this.database ??= open();
    return this.database;
  }

  private async row(slot: string): Promise<Row | undefined> {
    const db = await this.db();
    const store = db.transaction(STORE, "readonly").objectStore(STORE);
    return (await request(store.get(slot))) as Row | undefined;
  }

  async read(slot: string): Promise<SaveRecord | null> {
    const row = await this.row(slot);
    return row ? { current: row.current, previous: row.previous } : null;
  }

  async slots(): Promise<string[]> {
    const db = await this.db();
    const store = db.transaction(STORE, "readonly").objectStore(STORE);
    return ((await request(store.getAllKeys())) as string[]).sort();
  }

  async write(slot: string, next: Envelope, expected: number): Promise<"ok" | "stale"> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      const store = transaction.objectStore(STORE);
      let stale = false;
      const read = store.get(slot);
      read.onsuccess = () => {
        const row = read.result as Row | undefined;
        if (row && row.current.revision > expected) {
          stale = true;
          return;
        }
        store.put({ slot, current: next, previous: row?.current ?? null });
      };
      transaction.oncomplete = () => resolve(stale ? "stale" : "ok");
      transaction.onabort = () => reject(failure(transaction.error));
      transaction.onerror = () => reject(failure(transaction.error));
    });
  }

  async remove(slot: string): Promise<void> {
    const db = await this.db();
    const store = db.transaction(STORE, "readwrite").objectStore(STORE);
    await request(store.delete(slot));
  }
}

/** IndexedDB where there is one; otherwise memory, and the player is told. */
export function saveBackend(): { backend: SaveBackend; lasting: boolean } {
  if (typeof indexedDB === "undefined") return { backend: new MemoryBackend(), lasting: false };
  return { backend: new IndexedDbBackend(), lasting: true };
}
