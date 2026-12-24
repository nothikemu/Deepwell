import { describe, expect, it } from "vitest";
import { DECK } from "../../../src/content/deck";
import { pickFixture } from "../../../src/view/pick";

const camera = { x: 552, y: 200 };
/** Logical picture position of a point in station pixels. */
const screen = (x: number, y: number) => ({ x: x - camera.x + 320, y: y - camera.y + 180 });

describe("pointer picking", () => {
  it("finds the fixture drawn under the pointer", () => {
    expect(pickFixture(DECK.fixtures, camera, screen(552, 248))).toBe("crate.weather");
    expect(pickFixture(DECK.fixtures, camera, screen(696, 345))).toBe("switch.habitation");
  });

  it("returns nothing for empty space", () => {
    expect(pickFixture(DECK.fixtures, camera, screen(600, 200))).toBeNull();
    expect(pickFixture(DECK.fixtures, camera, screen(552, 290))).toBeNull();
  });
});
