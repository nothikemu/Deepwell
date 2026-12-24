import { describe, expect, it } from "vitest";
import { captionFor, countOf } from "../../../src/ui/messages";

describe("captions", () => {
  it("pluralises item names the way people say them", () => {
    expect(countOf(2, "Linen Patch")).toBe("2 Linen Patches");
    expect(countOf(3, "Plate Offcut")).toBe("3 Plate Offcuts");
    expect(countOf(1, "Linen Patch")).toBe("1 Linen Patch");
  });

  it("says what moved and where", () => {
    expect(
      captionFor({
        type: "transfer",
        receipt: { item: "I003", moved: 2, partial: false },
        command: { kind: "quickTransfer", from: { container: "crate", slot: 2 }, to: "pack" },
      }),
    ).toBe("Took 2 Linen Patches.");
  });
});
