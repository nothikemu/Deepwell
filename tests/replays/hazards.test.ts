import { describe, expect, it } from "vitest";
import { Session } from "../../src/app/Session";
import { ignite, scheduleStorm } from "../../src/sim/hazard/events";
import { IDLE_INPUT } from "../../src/sim/world";
import { replay } from "./bot";

/** A squall that opens a seam, with a fire in the works and the muster sounded. */
const trouble = (session: Session) => {
  scheduleStorm(session.world, { inMinutes: 100, minutes: 90, damage: "seam.works" });
  ignite(session.world, "bench");
};

function playTrouble() {
  const session = new Session({ record: true });
  trouble(session);
  const wait = (minutes: number) => {
    for (let i = 0; i < minutes * 45; i += 1) session.step(IDLE_INPUT);
  };
  const send = (command: Parameters<Session["dispatch"]>[0]) =>
    expect(session.dispatch(command, "keyboard").ok).toBe(true);
  wait(10);
  send({ kind: "muster", on: true });
  wait(30);
  send({ kind: "muster", on: false });
  wait(360);
  return session;
}

describe("hazard replays", () => {
  it("matches at any frame rate through a storm and a fire", { timeout: 120_000 }, () => {
    const source = playTrouble();
    const expected = source.snapshot();
    expect(source.world.station.breaches.length).toBeGreaterThan(0);
    for (const frame of [() => 1 / 144, (i: number) => (i % 7) / 90]) {
      const copy = replay(source, frame, trouble);
      expect(copy.snapshot()).toEqual(expected);
      expect(copy.world.hazards).toEqual(source.world.hazards);
    }
  });
});
