/**
 * What the save panel can ask for: slots, saving, loading, deleting, and files in and out. Loading
 * rebuilds the whole game around the saved world, so nothing stale can linger.
 */
import { exportFile, FileBackend, onDesktop } from "../platform/desktop/saveFiles";
import { saveBackend } from "../platform/web/saveDb";
import type { World } from "../sim/world";
import { SaveManager, type SaveStatus, type SlotSummary } from "./Saves";

export const SLOTS = ["auto", "slot.1", "slot.2", "slot.3"] as const;
export type Slot = (typeof SLOTS)[number];

export const slotName = (slot: string) =>
  slot === "auto" ? "Autosave" : `Slot ${slot.slice("slot.".length)}`;

const WHY: Record<string, string> = {
  empty: "That slot is empty.",
  stale: "A newer save is there, from another window. Use a different slot.",
  full: "No room to save. Export a copy, then free some space.",
  failed: "The save didn't take. The old one is untouched.",
  future: "That save is from a newer version. It's left as it was.",
  corrupt: "That file is damaged.",
  invalid: "That save doesn't hold together.",
  format: "That isn't a Rig Bottom save.",
  occupied: "Choose an empty slot to import into.",
};

export class SavesPort {
  private readonly manager: SaveManager;
  readonly lasting: boolean;
  lastSaved: string | null = null;

  constructor() {
    const { backend, lasting } = onDesktop()
      ? { backend: new FileBackend(), lasting: true }
      : saveBackend();
    this.lasting = lasting;
    this.manager = new SaveManager(
      backend,
      () => new Date().toISOString(),
      () => crypto.randomUUID(),
    );
  }

  get status(): SaveStatus {
    return this.manager.status;
  }

  list(): Promise<SlotSummary[]> {
    return this.manager.list();
  }

  async save(slot: string, world: World): Promise<string> {
    const result = await this.manager.save(slot, world);
    if (!result.ok) return WHY[result.reason]!;
    this.lastSaved = `${slotName(slot)}, day ${world.calendar.snapshot().day}`;
    return `Saved to ${slotName(slot).toLowerCase()}.`;
  }

  async load(slot: string): Promise<{ world: World; note: string } | string> {
    const result = await this.manager.load(slot);
    if (!result.ok) return WHY[result.reason]!;
    const note = result.recovered
      ? "The newest copy was damaged. Loaded the one before it."
      : `Loaded ${slotName(slot).toLowerCase()}.`;
    return { world: result.world, note };
  }

  remove(slot: string): Promise<void> {
    return this.manager.remove(slot);
  }

  /** Hand the save to the browser as a download. */
  async export(slot: string): Promise<string> {
    if (onDesktop()) {
      return exportFile(slot).then(
        (path) => `Exported to ${path}.`,
        () => "The export didn't work. The save itself is untouched.",
      );
    }
    const text = await this.manager.export(slot);
    if (!text) return WHY.empty!;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    link.download = `rig-bottom-${slot}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 0);
    return "Exported.";
  }

  /** Ask for a file and bring it into an empty slot. */
  import(slot: string): Promise<string> {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.addEventListener("change", () => {
        const file = input.files?.[0];
        if (!file) return resolve("Nothing chosen.");
        // A save is a few hundred kilobytes; anything far larger is not one.
        if (file.size > 8_000_000) return resolve(WHY.format!);
        void file
          .text()
          .then((text) => this.manager.import(text, slot))
          .then((result) => resolve(result.ok ? "Imported." : WHY[result.reason]!));
      });
      input.addEventListener("cancel", () => resolve("Nothing chosen."));
      input.click();
    });
  }
}
