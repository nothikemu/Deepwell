import type { Tick } from "../core/units";
import type { RejectKey, WorldCommand } from "../sim/world";

export type CommandSource = "keyboard" | "pointer" | "gamepad" | "replay" | "debug";

export type GameCommand = WorldCommand;

export interface CommandRecord {
  /** Unique and increasing; an already processed sequence is never applied again. */
  seq: number;
  /** The motion tick this command belongs to; it applies before that tick's motion. */
  tick: Tick;
  source: CommandSource;
  actor: "player";
  command: GameCommand;
}

export type CommandResult = { ok: true; txn: number } | { ok: false; reason: RejectKey };
