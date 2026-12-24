import { describe, expect, it } from "vitest";
import { Session } from "../../src/app/Session";
import { IDLE_INPUT } from "../../src/sim/world";
import { replay } from "./bot";

/** A working day with priorities changed, a break protected and a direct order. */
function playDay() {
  const session = new Session({ record: true });
  const wait = (minutes: number) => {
    for (let i = 0; i < minutes * 45; i += 1) session.step(IDLE_INPUT);
  };
  const send = (command: Parameters<Session["dispatch"]>[0]) =>
    expect(session.dispatch(command, "keyboard").ok).toBe(true);
  wait(40);
  send({ kind: "priority", job: "cook", level: 3 });
  send({ kind: "priority", job: "anchor", level: 1 });
  wait(80);
  send({ kind: "protect", resident: "mara" });
  send({ kind: "assign", resident: "kit", job: "tend" });
  wait(300);
  send({ kind: "assign", resident: "kit", job: null });
  send({ kind: "priority", job: "tend", level: 0 });
  wait(400);
  return session;
}

describe("crew replays", () => {
  it("matches at any frame rate", { timeout: 120_000 }, () => {
    const source = playDay();
    const expected = source.snapshot();
    for (const frame of [() => 1 / 144, (i: number) => (i % 7) / 90]) {
      expect(replay(source, frame).snapshot()).toEqual(expected);
    }
  });
});
