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

  it("gives up a new action's default key when an older preference already uses it", () => {
    const stored = JSON.stringify({ bindings: { interact: { keys: ["KeyQ"], buttons: [11] } } });
    const { bindings } = parseSettings(stored);
    expect(bindings.interact).toEqual({ keys: ["KeyQ"], buttons: [11] });
    expect(bindings.inspect.keys).toEqual([]);
    expect(bindings.build.buttons).toEqual([]);
    expect(bindings.overlay.keys).toEqual(["KeyO"]);
  });
});

describe("access settings", () => {
  it("keeps volume, contrast, colour preview and dead zone, ignoring nonsense", () => {
    expect(defaultSettings()).toMatchObject({
      volume: 1,
      contrast: false,
      vision: "off",
      deadZone: 0.35,
    });
    const parsed = parseSettings(
      JSON.stringify({ volume: 0.5, contrast: true, vision: "deutan", deadZone: 0.5 }),
    );
    expect(parsed).toMatchObject({ volume: 0.5, contrast: true, vision: "deutan", deadZone: 0.5 });
    const bad = parseSettings(JSON.stringify({ volume: 7, vision: "x", deadZone: 0 }));
    expect(bad).toMatchObject({ volume: 1, vision: "off", deadZone: 0.35 });
  });
});

describe("audio buses", () => {
  it("keeps separate effects and warning levels", () => {
    expect(defaultSettings()).toMatchObject({ effects: 1, warnings: 1 });
    expect(parseSettings(JSON.stringify({ effects: 0.25, warnings: 3 }))).toMatchObject({
      effects: 0.25,
      warnings: 1,
    });
  });
});
