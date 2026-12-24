/**
 * A scripted player for the first lap. It only uses inputs and commands a person has, and records
 * them so the lap can be replayed exactly.
 */
import { Session } from "../../src/app/Session";
import { TILE_PX, subToPx } from "../../src/core/units";
import { IDLE_INPUT, type TickInput } from "../../src/sim/world";
import type { GameCommand } from "../../src/app/Commands";

const centre = (column: number) => (column + 0.5) * TILE_PX;

export function playLap(session = new Session({ record: true })): Session {
  const limit = 60 * 120;
  let guard = 0;
  const step = (input: Partial<TickInput> = {}) => {
    session.step({ ...IDLE_INPUT, ...input });
    guard += 1;
    if (guard > limit) throw new Error("lap did not finish");
  };
  const motion = () => session.world.motion;

  const walkTo = (column: number) => {
    const target = centre(column);
    for (;;) {
      const dx = target - subToPx(motion().x);
      if (Math.abs(dx) <= 5 && motion().vx === 0) return;
      step({ right: dx > 4.5, left: dx < -4.5 });
    }
  };
  const climbTo = (row: number) => {
    const target = row * TILE_PX;
    const direction = target > subToPx(motion().y) ? "down" : "up";
    for (;;) {
      if (motion().mode === "ground" && subToPx(motion().y) === target) return;
      const near = Math.abs(subToPx(motion().y) - target) <= 2;
      step(near ? {} : { [direction]: true });
    }
  };
  const dispatch = (command: GameCommand) => {
    const result = session.dispatch(command, "keyboard");
    if (!result.ok) throw new Error(`lap command rejected: ${result.reason}`);
  };

  walkTo(34);
  step({ interact: true });
  dispatch({ kind: "quickTransfer", from: { container: "crate", slot: 0 }, to: "pack" });
  walkTo(39);
  climbTo(23);
  walkTo(43);
  step({ interact: true });
  walkTo(39);
  climbTo(30);
  walkTo(51);
  step({ interact: true });
  const offcuts =
    session.world.inventory.containers.pack?.findIndex((s) => s?.item === "I001") ?? -1;
  dispatch({
    kind: "move",
    from: { container: "pack", slot: offcuts },
    to: { container: "locker", slot: 0 },
    amount: 3,
  });
  walkTo(69);
  climbTo(36);
  climbTo(16);
  walkTo(34);
  return session;
}
