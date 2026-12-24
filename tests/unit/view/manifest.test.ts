import { describe, expect, it } from "vitest";
import { parseManifest } from "../../../src/view/textures/manifest";

describe("texture replacement manifest", () => {
  it("accepts known texture names with relative paths", () => {
    expect(parseManifest({ textures: { crate: "assets/textures/crate.png" } })).toEqual({
      entries: [["crate", "assets/textures/crate.png"]],
      problems: [],
    });
  });

  it("reports unknown names, absolute URLs and malformed files", () => {
    const result = parseManifest({
      textures: { crte: "a.png", boards: "https://example.com/x.png", girder: 3 },
    });
    expect(result.entries).toEqual([]);
    expect(result.problems).toHaveLength(3);
    expect(parseManifest([1, 2]).problems).toHaveLength(1);
    expect(parseManifest(null).problems).toHaveLength(1);
  });

  it("treats an empty manifest as no overrides", () => {
    expect(parseManifest({ textures: {} })).toEqual({ entries: [], problems: [] });
  });
});
