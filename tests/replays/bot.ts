/**
 * A scripted player: walks, climbs, presses interact and sends the same commands a person's panels
 * send. Everything it does is recorded, so a run can be replayed exactly.
 */
import type { GameCommand } from "../../src/app/Commands";
import { Session } from "../../src/app/Session";
import { TILE_PX, subToPx } from "../../src/core/units";
import { IDLE_INPUT, type TickInput } from "../../src/sim/world";

export function createBot(session = new Session({ record: true }), minutes = 2) {
  const limit = 60 * 60 * minutes;
  let guard = 0;
  const step = (input: Partial<TickInput> = {}) => {
    session.step({ ...IDLE_INPUT, ...input });
    guard += 1;
    if (guard > limit) throw new Error("the run did not finish");
  };
  const motion = () => session.world.motion;
  const centre = (column: number) => (column + 0.5) * TILE_PX;

  return {
    session,
    step,
    wait(ticks: number) {
      for (let i = 0; i < ticks; i += 1) step();
    },
    walkTo(column: number) {
      const target = centre(column);
      for (;;) {
        const dx = target - subToPx(motion().x);
        if (Math.abs(dx) <= 5 && motion().vx === 0) return;
        step({ right: dx > 4.5, left: dx < -4.5 });
      }
    },
    climbTo(row: number) {
      const target = row * TILE_PX;
      const direction = target > subToPx(motion().y) ? "down" : "up";
      for (;;) {
        if (motion().mode === "ground" && subToPx(motion().y) === target) return;
        const near = Math.abs(subToPx(motion().y) - target) <= 2;
        step(near ? {} : { [direction]: true });
      }
    },
    dispatch(command: GameCommand) {
      const result = session.dispatch(command, "keyboard");
      if (!result.ok) throw new Error(`command rejected: ${result.reason}`);
    },
  };
}

/** Replay a recorded run through a frame schedule, stopping exactly on its last tick. */
export function replay(
  source: Session,
  frameSeconds: (frame: number) => number,
  setup: (session: Session) => void = () => {},
): Session {
  const copy = new Session();
  setup(copy);
  for (const record of source.log.commands) copy.schedule(record);
  const total = source.world.tick;
  // A single frame runs at most eight steps, so finish the tail one tick at a time.
  for (let frame = 0; total - copy.world.tick > 8; frame += 1) {
    copy.frame(frameSeconds(frame), (tick) => source.inputAt(tick));
    if (frame > 100_000) throw new Error("replay stalled");
  }
  while (copy.world.tick < total) copy.step(source.inputAt(copy.world.tick + 1));
  return copy;
}
