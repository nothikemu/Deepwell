import { describe, expect, it } from "vitest";
import { defaultSettings, parseSettings } from "../../../src/platform/settings";
import { DEFAULT_BINDINGS } from "../../../src/input/bindings";

describe("preferences", () => {
  it("falls back to defaults for missing or corrupt data", () => {
    expect(parseSettings(null)).toEqual(defaultSettings());
    expect(parseSettings("{not json")).toEqual(defaultSettings());
    expect(parseSettings("[1]")).toEqual(defaultSettings());
  });

  it("keeps valid fields and ignores invalid ones", () => {
    const parsed = parseSettings(
      JSON.stringify({
        textScale: 1.25,
        reducedMotion: true,
        captions: "no",
        renderMode: "crisp",
        sound: false,
      }),
    );
    expect(parsed).toMatchObject({
      textScale: 1.25,
      reducedMotion: true,
      captions: true,
      renderMode: "crisp",
      sound: false,
    });
    expect(parseSettings(JSON.stringify({ textScale: 9 })).textScale).toBe(1);
  });

  it("restores saved bindings and keeps defaults for unknown or broken actions", () => {
    const parsed = parseSettings(
      JSON.stringify({
        bindings: { interact: { keys: ["KeyF"], buttons: [2] }, hop: { keys: "x" }, nope: {} },
      }),
    );
    expect(parsed.bindings.interact.keys).toEqual(["KeyF"]);
    expect(parsed.bindings.hop).toEqual(DEFAULT_BINDINGS.hop);
    expect(parsed.bindings.back.keys).toContain("Escape");
  });

  it("never loses the escape recovery key", () => {
    const parsed = parseSettings(
      JSON.stringify({ bindings: { back: { keys: ["KeyQ"], buttons: [] } } }),
    );
    expect(parsed.bindings.back.keys).toContain("Escape");
  });
});
