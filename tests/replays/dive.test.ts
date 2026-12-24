import { describe, expect, it } from "vitest";
import { countItem } from "../../src/sim/inventory/inventory";
import { createBot, replay } from "./bot";

/** Walk to the west gate, dive, swim, anchor, sound, mine what is in reach and come back up. */
function playDive() {
  const bot = createBot(undefined, 5);
  bot.walkTo(69);
  bot.climbTo(36);
  bot.walkTo(66);
  bot.dispatch({ kind: "dive" });
  const hold = (input: Parameters<typeof bot.step>[0], ticks: number) => {
    for (let i = 0; i < ticks; i += 1) bot.step(input);
  };
  hold({ down: true }, 150);
  hold({ right: true }, 40);
  bot.step({ anchor: true });
  bot.step({ scan: true });
  hold({ down: true, left: true }, 60);
  bot.step({ interact: true });
  hold({}, 120);
  hold({ left: true }, 40);
  hold({ up: true }, 260);
  bot.step({ interact: true });
  return bot.session;
}

/** And a dive ended by calling for rescue. */
function playRescue() {
  const bot = createBot(undefined, 5);
  bot.walkTo(69);
  bot.climbTo(36);
  bot.walkTo(66);
  bot.dispatch({ kind: "dive" });
  for (let i = 0; i < 200; i += 1) bot.step({ down: true });
  bot.dispatch({ kind: "rescue" });
  bot.wait(30);
  return bot.session;
}

describe("diving replays", () => {
  it.each([
    ["a full dive", playDive],
    ["a rescue", playRescue],
  ])("matches %s at any frame rate", { timeout: 60_000 }, (_, play) => {
    const source = play();
    const expected = source.snapshot();
    expect(expected.dive.dives).toBe(1);
    for (const frame of [() => 1 / 144, () => 1 / 30, (i: number) => (i % 7) / 90]) {
      expect(replay(source, frame).snapshot()).toEqual(expected);
    }
  });

  it("brings the figure home with the hand lamp still in the pack", () => {
    const session = playDive();
    expect(session.world.place).toBe("rig");
    expect(countItem(session.world.inventory, "I121", "pack")).toBe(1);
  });
});
