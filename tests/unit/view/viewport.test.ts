import { describe, expect, it } from "vitest";
import { fitViewport, toLogical } from "../../../src/view/viewport";

describe("viewport fitting", () => {
  it("fills a 1080p window at 3x", () => {
    expect(fitViewport(1920, 1080, 1, "smooth")).toMatchObject({
      left: 0,
      top: 0,
      cssWidth: 1920,
      cssHeight: 1080,
      renderWidth: 1920,
      renderHeight: 1080,
      integer: true,
    });
  });

  it("letterboxes to whole multiples and keeps pixel mode at the logical size", () => {
    expect(fitViewport(1300, 800, 1, "crisp")).toMatchObject({
      cssWidth: 1280,
      cssHeight: 720,
      left: 10,
      top: 40,
      renderWidth: 640,
      renderHeight: 360,
    });
  });

  it("counts device pixels on a high density screen", () => {
    expect(fitViewport(1440, 900, 2, "smooth")).toMatchObject({
      cssWidth: 1280,
      cssHeight: 720,
      renderWidth: 1280,
      renderHeight: 720,
    });
  });

  it("caps the smooth render size on very large screens without breaking whole pixels", () => {
    const vp = fitViewport(3840, 2160, 1, "smooth");
    expect(vp.cssWidth).toBe(3840);
    expect(vp.renderWidth).toBe(1920);
  });

  it("falls back to a fractional fit below the logical size", () => {
    const vp = fitViewport(500, 300, 1, "smooth");
    expect(vp.integer).toBe(false);
    expect(vp.cssWidth).toBe(500);
    expect(vp.cssHeight).toBeCloseTo(281.25);
  });

  it("maps pointers inside the picture and rejects the bars", () => {
    const vp = fitViewport(1300, 800, 1, "crisp");
    expect(toLogical(10, 40, vp)).toEqual({ x: 0, y: 0 });
    const corner = toLogical(10 + 1279.9, 40 + 719.9, vp);
    expect(corner?.x).toBeGreaterThan(639.9);
    expect(corner?.y).toBeGreaterThan(359.9);
    expect(toLogical(9, 40, vp)).toBeNull();
    expect(toLogical(10 + 1280, 40, vp)).toBeNull();
    expect(toLogical(600, 39, vp)).toBeNull();
  });
});
