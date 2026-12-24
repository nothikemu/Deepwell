import { describe, expect, it } from "vitest";
import { DECK } from "../../../src/content/deck";
import { pxToSub } from "../../../src/core/units";
import { buildDeckGrid } from "../../../src/sim/grid/buildGrid";
import { Grid } from "../../../src/sim/grid/Grid";
import { focusTarget, reachable } from "../../../src/sim/interaction/interaction";
import { spawnMotion } from "../../../src/sim/motion/motion";

const grid = buildDeckGrid(DECK);
const focus = (column: number, floorRow: number) =>
  focusTarget(DECK.fixtures, grid, spawnMotion(column, floorRow))?.id ?? null;

describe("interaction focus", () => {
  it("picks the fixture within reach on the same floor", () => {
    expect(focus(34, 16)).toBe("crate.weather");
    expect(focus(33, 16)).toBe("crate.weather");
    expect(focus(31, 16)).toBeNull();
    expect(focus(43, 23)).toBe("switch.habitation");
    expect(focus(51, 30)).toBe("locker.works");
  });

  it("never reaches across floors", () => {
    expect(focus(34, 23)).toBeNull();
    expect(focus(43, 16)).toBeNull();
    expect(focus(51, 23)).toBeNull();
  });

  it("offers the dive gate from the landing", () => {
    expect(focus(66, 36)).toBe("gate.west");
    expect(focus(86, 36)).toBe("gate.east");
  });

  it("needs feet on the floor", () => {
    const hopping = { ...spawnMotion(34, 16), mode: "air" as const };
    expect(focusTarget(DECK.fixtures, grid, hopping)).toBeNull();
  });

  it("does not reach through a closed wall, even with a long reach", () => {
    const walled = Grid.fromRows(["..#..", "..#..", "#####"]);
    const fixtures = [{ id: "box", kind: "crate" as const, column: 3, floorRow: 2 }];
    const beside = { ...spawnMotion(1, 2), x: pxToSub(27) };
    const open = Grid.fromRows([".....", ".....", "#####"]);
    expect(reachable(fixtures[0]!, open, beside, 40)).toBe(true);
    expect(reachable(fixtures[0]!, walled, beside, 40)).toBe(false);
    expect(focusTarget(fixtures, walled, beside, 40)).toBeNull();
  });

  it("prefers what the player is facing, then the stable id", () => {
    const open = Grid.fromRows([".......", ".......", "#######"]);
    const fixtures = [
      { id: "b.right", kind: "crate" as const, column: 4, floorRow: 2 },
      { id: "a.left", kind: "locker" as const, column: 2, floorRow: 2 },
    ];
    const middle = spawnMotion(3, 2);
    expect(focusTarget(fixtures, open, { ...middle, facing: 1 })?.id).toBe("b.right");
    expect(focusTarget(fixtures, open, { ...middle, facing: -1 })?.id).toBe("a.left");
    const tied = fixtures.map((f) => ({ ...f, column: 3 }));
    expect(focusTarget(tied, open, middle)?.id).toBe("a.left");
  });
});
