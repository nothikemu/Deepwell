import { describe, expect, it } from "vitest";
import {
  followCamera,
  snapCamera,
  type CameraState,
  type FollowTarget,
} from "../../../src/view/follow";

const at = (x: number, y: number, vx = 0, mode: FollowTarget["mode"] = "ground"): FollowTarget => ({
  x,
  y,
  vx,
  mode,
});
const settle = (cam: CameraState, target: FollowTarget, seconds = 2, reduced = false) => {
  let current = cam;
  for (let i = 0; i < seconds * 60; i += 1)
    current = followCamera(current, target, 1 / 60, reduced);
  return current;
};

describe("follow camera", () => {
  it("shows more headroom than floor", () => {
    const cam = snapCamera(at(600, 368));
    expect(cam.y).toBeLessThan(368);
    expect(368 - cam.y).toBeGreaterThan(40);
  });

  it("holds still inside the horizontal dead zone", () => {
    const cam = snapCamera(at(600, 368));
    expect(settle(cam, at(620, 368)).x).toBeCloseTo(cam.x, 3);
  });

  it("follows past the dead zone and keeps the player on screen", () => {
    const cam = settle(snapCamera(at(600, 368)), at(900, 368));
    expect(Math.abs(900 - cam.x)).toBeLessThanOrEqual(33);
  });

  it("stops softly at the authored bounds", () => {
    expect(snapCamera(at(5, 16)).x).toBe(320);
    expect(snapCamera(at(5, 16)).y).toBe(180);
    expect(snapCamera(at(1530, 760)).x).toBe(1536 - 320);
    expect(snapCamera(at(1530, 760)).y).toBe(768 - 180);
  });

  it("never loses the player through rapid reversals", () => {
    let cam = snapCamera(at(600, 368));
    let x = 600;
    for (let i = 0; i < 600; i += 1) {
      const direction = Math.floor(i / 25) % 2 === 0 ? 1 : -1;
      x += direction * (92 / 60);
      cam = followCamera(cam, at(x, 368, direction * 92), 1 / 60, false);
      expect(Math.abs(x - cam.x)).toBeLessThan(200);
    }
  });

  it("looks ahead when moving, but not with reduced motion", () => {
    const running = at(900, 368, 92);
    const eager = settle(snapCamera(at(900, 368)), running);
    const calm = settle(snapCamera(at(900, 368)), running, 2, true);
    expect(eager.x).toBeGreaterThan(calm.x + 8);
    expect(calm.x).toBeCloseTo(snapCamera(at(900, 368)).x, 3);
  });

  it("glides between floors instead of jumping with every rung", () => {
    let cam = snapCamera(at(632, 256));
    let previous = cam.y;
    let largest = 0;
    for (let y = 256; y <= 368; y += 64 / 60) {
      cam = followCamera(cam, at(632, y, 0, "ladder"), 1 / 60, false);
      largest = Math.max(largest, Math.abs(cam.y - previous));
      previous = cam.y;
    }
    expect(largest).toBeLessThan(2.5);
    expect(cam.y).toBeGreaterThan(200);
  });
});
