import { describe, expect, it } from "vitest";
import { daylight } from "../../../src/view/daylight";

describe("daylight", () => {
  it("keeps enough fill light to read the floors at the darkest hour", () => {
    for (let minute = 0; minute < 1440; minute += 1) {
      expect(daylight(minute).ambientIntensity).toBeGreaterThanOrEqual(0.55);
    }
  });

  it("has a sun by day and a moon by night", () => {
    expect(daylight(720).sunIsMoon).toBe(false);
    expect(daylight(720).keyIntensity).toBeGreaterThan(daylight(0).keyIntensity);
    expect(daylight(0).sunIsMoon).toBe(true);
    expect(daylight(0).stars).toBe(1);
    expect(daylight(720).stars).toBe(0);
  });

  it("changes smoothly, including across midnight", () => {
    for (let minute = 0; minute < 1440; minute += 1) {
      const a = daylight(minute);
      const b = daylight((minute + 1) % 1440);
      expect(Math.abs(a.ambientIntensity - b.ambientIntensity)).toBeLessThan(0.02);
      expect(Math.abs(a.windowGlow - b.windowGlow)).toBeLessThan(0.02);
    }
  });

  it("lights the windows after dusk", () => {
    expect(daylight(1200).windowGlow).toBeGreaterThan(0.8);
    expect(daylight(720).windowGlow).toBeLessThan(0.1);
  });
});
