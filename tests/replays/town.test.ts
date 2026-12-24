import { describe, expect, it } from "vitest";
import { createBot, replay } from "./bot";

/** A day trip: down to the boat, across, buy from Tavi, and home again. */
function playTrip() {
  const bot = createBot(undefined, 12);
  const { world } = bot.session;
  bot.walkTo(39);
  bot.climbTo(23);
  bot.walkTo(69);
  bot.climbTo(36);
  bot.walkTo(86);
  bot.dispatch({ kind: "sail" });
  const cross = () => {
    for (let i = 0; i < 2000 && world.place === "boat"; i += 1) {
      bot.step();
      if (world.town.voyage?.held) bot.dispatch({ kind: "voyage", choice: "carry" });
    }
  };
  cross();
  bot.walkTo(9);
  const stamp = `${world.calendar.snapshot().day}.${world.calendar.snapshot().minute < 720 ? "am" : "pm"}`;
  bot.dispatch({ kind: "buy", person: "tavi", item: "I569", stamp });
  bot.walkTo(5);
  bot.dispatch({ kind: "sail" });
  cross();
  bot.wait(120);
  return bot.session;
}

describe("town replays", () => {
  it("matches at any frame rate there and back", { timeout: 120_000 }, () => {
    const source = playTrip();
    expect(source.world.place).toBe("rig");
    const expected = source.snapshot();
    for (const frame of [() => 1 / 144, (i: number) => (i % 7) / 90]) {
      expect(replay(source, frame).snapshot()).toEqual(expected);
    }
  });
});
