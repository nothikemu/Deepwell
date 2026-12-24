/**
 * Owns the world, the command queue, the fixed scheduler and output subscriptions. Changing views
 * never restarts it, and nothing outside it advances time.
 */
import { asTick, type Tick } from "../core/units";
import { audit, totals } from "../sim/station/audit";
import type { MotionState } from "../sim/motion/motion";
import {
  ENV_TICKS,
  IDLE_INPUT,
  applyCommand,
  createWorld,
  stepWorld,
  type TickInput,
  type World,
  type WorldEvent,
} from "../sim/world";
import { FixedScheduler } from "./Clock";
import type { CommandRecord, CommandResult, CommandSource, GameCommand } from "./Commands";

export interface EventRecord {
  id: string;
  tick: Tick;
  origin: "sim" | "command";
  event: WorldEvent;
}

export type PauseReason = "panel" | "menu" | "blur" | "fault";
type Totals = ReturnType<typeof totals>;

/** The first invalid moment, kept with what led to it. */
export interface Fault {
  tick: Tick;
  message: string;
  recent: CommandRecord[];
  /** Totals at the last audit that passed, and at the moment of failure. */
  before: Totals | null;
  after: Totals;
}

export type SessionListener = (events: readonly EventRecord[]) => void;

export class Session {
  readonly world: World;
  readonly scheduler = new FixedScheduler();
  readonly log: { commands: CommandRecord[]; inputs: Map<number, TickInput> } = {
    commands: [],
    inputs: new Map(),
  };
  /** Motion before the latest tick, for render interpolation. */
  previousMotion: MotionState;
  /** The diver's position before the latest tick, or null on the rig. */
  previousDiver: { x: number; y: number } | null = null;
  /** Crew and cat positions before the latest tick, for drawing between ticks. */
  previousCrew: Record<string, { x: number; y: number }> | null = null;
  fault: Fault | null = null;

  private readonly check: boolean;
  private lastGood: Totals | null = null;
  private readonly recent: CommandRecord[] = [];

  private readonly record: boolean;
  private readonly pauses = new Set<PauseReason>();
  private readonly listeners = new Set<SessionListener>();
  private readonly queued: CommandRecord[] = [];
  private readonly processed = new Set<number>();
  private commandSeq = 0;
  private eventSeq = 0;
  private transaction = 0;

  constructor(options: { record?: boolean; world?: World; audit?: boolean } = {}) {
    this.record = options.record ?? false;
    this.check = options.audit ?? false;
    this.world = options.world ?? createWorld();
    this.previousMotion = this.world.motion;
  }

  get paused(): boolean {
    return this.pauses.size > 0;
  }

  get pauseReasons(): ReadonlySet<PauseReason> {
    return this.pauses;
  }

  pause(reason: PauseReason): void {
    this.pauses.add(reason);
  }

  resume(reason: PauseReason): void {
    if (!this.pauses.delete(reason) || this.pauses.size > 0) return;
    this.scheduler.markResumed();
    // Interpolating from before the pause would draw one tick backwards.
    this.previousMotion = this.world.motion;
    this.previousDiver = null;
    this.previousCrew = null;
  }

  subscribe(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Advance by real frame time. `sample` is asked once for every tick that runs. */
  frame(elapsedSeconds: number, sample: (tick: Tick) => TickInput): number {
    return this.scheduler.advance(elapsedSeconds, this.paused ? 0 : 1, () => {
      // A step that opens a panel pauses at once; the rest of the frame keeps its time.
      if (this.paused) return false;
      this.step(sample(asTick(this.world.tick + 1)));
      return !this.paused;
    });
  }

  /** Run exactly one motion tick. */
  step(input: TickInput): EventRecord[] {
    const tick = asTick(this.world.tick + 1);
    const records: EventRecord[] = [];
    for (let i = 0; i < this.queued.length; i += 1) {
      const next = this.queued[i];
      if (next && next.tick <= tick) {
        this.queued.splice(i, 1);
        i -= 1;
        this.execute(next, records);
      }
    }
    this.previousMotion = this.world.motion;
    const diver = this.world.dive.diver;
    this.previousDiver = diver ? { x: diver.x, y: diver.y } : null;
    const { residents, cat } = this.world.crew;
    this.previousCrew = Object.fromEntries([
      ...residents.map((r) => [r.id, { x: r.x, y: r.y }] as const),
      ["bean", { x: cat.x, y: cat.y }] as const,
    ]);
    if (this.record && !isIdle(input)) this.log.inputs.set(tick, { ...input });
    try {
      this.wrap(stepWorld(this.world, input), "sim", records);
      if (this.check && this.world.tick % ENV_TICKS === 0) {
        const problems = audit(this.world.station);
        if (problems.length) this.halt(problems.join("; "));
        else this.lastGood = totals(this.world.station);
      }
    } catch (error) {
      this.halt(error instanceof Error ? error.message : String(error));
    }
    this.emit(records);
    return records;
  }

  /** Stop the world at the first thing that does not add up. */
  private halt(message: string): void {
    this.fault ??= {
      tick: this.world.tick,
      message,
      recent: [...this.recent],
      before: this.lastGood,
      after: totals(this.world.station),
    };
    this.pause("fault");
  }

  inputAt(tick: number): TickInput {
    return this.log.inputs.get(tick) ?? IDLE_INPUT;
  }

  /** Commit a command now; it is recorded against the next tick. */
  dispatch(command: GameCommand, source: CommandSource): CommandResult {
    this.commandSeq += 1;
    const records: EventRecord[] = [];
    const result = this.execute(
      { seq: this.commandSeq, tick: asTick(this.world.tick + 1), source, actor: "player", command },
      records,
    );
    this.emit(records);
    return result ?? { ok: false, reason: "nothing_here" };
  }

  /** Queue a recorded command for its own tick. */
  schedule(record: CommandRecord): void {
    this.queued.push(record);
    this.queued.sort((a, b) => a.tick - b.tick || a.seq - b.seq);
  }

  /** Everything gameplay-relevant, for determinism checks. */
  snapshot() {
    const {
      tick,
      seed,
      place,
      dive,
      calendar,
      motion,
      inventory,
      devices,
      station,
      focusId,
      crew,
      hazards,
      town,
    } = this.world;
    return structuredClone({
      crew,
      hazards,
      town,
      tick,
      seed,
      place,
      dive,
      calendar: calendar.snapshot(),
      motion,
      inventory,
      devices,
      station,
      focusId,
    });
  }

  private execute(record: CommandRecord, out: EventRecord[]): CommandResult | null {
    if (this.processed.has(record.seq)) return null;
    this.processed.add(record.seq);
    this.commandSeq = Math.max(this.commandSeq, record.seq);
    if (this.record) this.log.commands.push(record);
    this.recent.push(record);
    if (this.recent.length > 10) this.recent.shift();
    const applied = applyCommand(this.world, record.command);
    // A teleport must not be drawn as motion.
    if (record.command.kind === "devReset") this.previousMotion = this.world.motion;
    this.wrap(applied.events, "command", out);
    if (!applied.ok) return { ok: false, reason: applied.reason };
    this.transaction += 1;
    return { ok: true, txn: this.transaction };
  }

  private wrap(events: WorldEvent[], origin: "sim" | "command", out: EventRecord[]): void {
    for (const event of events) {
      this.eventSeq += 1;
      out.push({ id: `${this.world.tick}:${this.eventSeq}`, tick: this.world.tick, origin, event });
    }
  }

  private emit(records: EventRecord[]): void {
    if (records.length === 0) return;
    for (const listener of this.listeners) listener(records);
  }
}

const isIdle = (input: TickInput): boolean =>
  !input.left &&
  !input.right &&
  !input.up &&
  !input.down &&
  !input.hop &&
  !input.interact &&
  !input.lamp &&
  !input.anchor &&
  !input.scan;
