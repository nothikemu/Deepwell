import { describe, expect, it } from "vitest";
import { moveFocus } from "../../../src/ui/gridNav";

const rows = [
  ["c0", "c1", "c2"],
  ["p0", "p1", "p2", "p3", "p4", "p5"],
  ["q0", "q1", "q2", "q3", "q4"],
];

describe("panel focus movement", () => {
  it("wraps within a row", () => {
    expect(moveFocus(rows, "c2", "right")).toBe("c0");
    expect(moveFocus(rows, "p0", "left")).toBe("p5");
  });

  it("keeps the column when changing rows, clamped to the shorter row", () => {
    expect(moveFocus(rows, "p4", "up")).toBe("c2");
    expect(moveFocus(rows, "c1", "down")).toBe("p1");
    expect(moveFocus(rows, "p5", "down")).toBe("q4");
  });

  it("stops at the first and last rows", () => {
    expect(moveFocus(rows, "c1", "up")).toBe("c1");
    expect(moveFocus(rows, "q1", "down")).toBe("q1");
  });

  it("recovers to the first cell from an unknown focus", () => {
    expect(moveFocus(rows, "gone", "right")).toBe("c0");
  });
});
