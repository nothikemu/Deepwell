import { describe, expect, it } from "vitest";
import { DECK } from "../../../src/content/deck";
import { createInventory } from "../../../src/sim/inventory/inventory";
import { createStation } from "../../../src/sim/station/state";
import { queueRepair, queueBuild } from "../../../src/sim/station/work";
import {
  buildTools,
  cursorMark,
  orderAt,
  orderMarks,
  predictBuild,
  removableAt,
  searchRecipes,
} from "../../../src/ui/planning";

const station = () => createStation(DECK.width * DECK.height);
const pack = createInventory({
  containers: [{ id: "pack", size: 12 }],
  quickSlots: 5,
  contents: {
    pack: [
      { item: "I001", count: 4 },
      { item: "I405", count: 2 },
      { item: "I175", count: 1 },
      { item: "I405", count: 1 },
      { item: "I062", count: 1 },
    ],
  },
});

describe("build mode", () => {
  it("offers each placeable part once with its total, then the tools", () => {
    expect(buildTools(pack)).toEqual([
      { kind: "place", item: "I405", count: 3 },
      { kind: "place", item: "I175", count: 1 },
      { kind: "remove" },
      { kind: "cancel" },
    ]);
  });

  it("previews where a part would go and whether it can", () => {
    const state = station();
    const tool = { kind: "place" as const, item: "I405" as const, count: 3 };
    expect(cursorMark(state, pack, tool, 50, 26, 1)).toEqual({
      x: 50,
      y: 26,
      w: 1,
      h: 1,
      tone: "good",
      sides: 5,
    });
    expect(cursorMark(state, pack, tool, 50, 27, 0).tone).toBe("bad");
    const fan = { kind: "place" as const, item: "I175" as const, count: 1 };
    expect(cursorMark(state, pack, fan, 66, 28, 0)).toMatchObject({ w: 2, h: 2, tone: "good" });
  });

  it("predicts what a new length would connect", () => {
    const state = station();
    const run = { kind: "place" as const, item: "I405" as const, count: 3 };
    for (const s of state.segments) if (s.state === "broken") s.state = "intact";
    state.segments = state.segments.filter((s) => !(s.medium === "bus" && s.x === 50));
    expect(predictBuild(state, run, 50, 27, 0)).toBe("Will power: Room fan, Glaze kiln.");
    expect(predictBuild(state, run, 50, 24, 0)).toBe("Connects nothing yet.");
  });

  it("finds what can be taken down, machines before wires", () => {
    const state = station();
    expect(removableAt(state, 73, 29)).toEqual({ device: "fan.aft" });
    const cable = state.segments.find((s) => s.medium === "bus" && s.x === 50)!;
    expect(removableAt(state, 50, 27)).toEqual({ segment: cable.id });
    expect(removableAt(state, 63, 26)).not.toEqual({ device: "gauge.aft" });
    expect(removableAt(state, 45, 10)).toBeNull();
  });

  it("marks queued jobs with their progress and finds them again", () => {
    const state = station();
    const broken = state.segments.find((s) => s.state === "broken")!;
    queueRepair(state, pack, broken.id);
    queueBuild(state, pack, "I405", 50, 26, 0);
    state.orders[0]!.progress = state.orders[0]!.total / 2;
    expect(orderMarks(state)).toEqual([
      { x: 55, y: 27, w: 1, h: 1, tone: "queued", progress: 0.5 },
      { x: 50, y: 26, w: 1, h: 1, tone: "queued", progress: 0 },
    ]);
    expect(orderAt(state, 55, 27)?.kind).toBe("repair");
    expect(orderAt(state, 1, 1)).toBeUndefined();
  });
});

describe("recipe search", () => {
  it("lists a station's recipes and filters by product or part", () => {
    const press = searchRecipes("press", "");
    expect(press.map((r) => r.output)).toContain("I062");
    expect(press.some((r) => r.station !== "press")).toBe(false);
    expect(searchRecipes("press", "copper").map((r) => r.output)).toEqual(["I062"]);
    expect(searchRecipes("bench", "fan").map((r) => r.output)).toContain("I175");
    expect(searchRecipes("bench", "zzz")).toEqual([]);
  });
});
