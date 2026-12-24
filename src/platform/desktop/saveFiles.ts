/**
 * Saves as files in the desktop app's own folder, through the narrow commands in
 * src-tauri/src/saves.rs. One window writes, so the stale check is made here before writing.
 */
import { invoke } from "@tauri-apps/api/core";
import type { Envelope } from "../../sim/save/envelope";
import { OutOfSpace, type SaveBackend, type SaveRecord } from "../saves/store";

export const onDesktop = () => "__TAURI_INTERNALS__" in globalThis;

/** A file that isn't a save at all is treated as damaged, so the backup gets its turn. */
const parse = (text: string): Envelope => {
  try {
    return JSON.parse(text) as Envelope;
  } catch {
    return { payload: "", length: -1 } as unknown as Envelope;
  }
};

export class FileBackend implements SaveBackend {
  async read(slot: string): Promise<SaveRecord | null> {
    const [current, previous] = await invoke<[string | null, string | null]>("save_read", { slot });
    const newest = current ?? previous;
    if (newest === null) return null;
    return { current: parse(newest), previous: current && previous ? parse(previous) : null };
  }

  slots(): Promise<string[]> {
    return invoke("save_slots");
  }

  async write(slot: string, next: Envelope, expected: number): Promise<"ok" | "stale"> {
    const stored = await this.read(slot);
    if (stored && stored.current.revision > expected) return "stale";
    try {
      await invoke("save_write", { slot, text: JSON.stringify(next) });
    } catch (error) {
      throw error === "full" ? new OutOfSpace() : new Error(String(error));
    }
    return "ok";
  }

  remove(slot: string): Promise<void> {
    return invoke("save_remove", { slot });
  }
}

/** Copy a slot into Downloads; returns where it went. */
export const exportFile = (slot: string) => invoke<string>("save_export", { slot });
