import { describe, expect, it } from "vitest";
import { Session } from "../../src/app/Session";
import { TICK_HZ, subToPx } from "../../src/core/units";
import { followCamera, snapCamera, type CameraState } from "../../src/view/follow";
import { playLap } from "./lapBot";

describe("camera over the first lap", () => {
  const original = playLap();

  it.each([30, 60, 144, 240])("keeps the player well on screen at %i Hz", (hz) => {
    const session = new Session();
    for (const record of original.log.commands) session.schedule(record);
    let camera: CameraState | null = null;
    let worstX = 0;
    let worstY = 0;
    while (session.world.tick < original.world.tick) {
      session.frame(1 / hz, (tick) => original.inputAt(tick));
      const { motion } = session.world;
      const previous = session.previousMotion;
      const alpha = session.scheduler.alpha;
      const x = subToPx(previous.x + (motion.x - previous.x) * alpha);
      const y = subToPx(previous.y + (motion.y - previous.y) * alpha);
      const target = { x, y, vx: subToPx(motion.vx) * TICK_HZ, mode: motion.mode };
      camera = camera ? followCamera(camera, target, 1 / hz, false) : snapCamera(target);
      worstX = Math.max(worstX, Math.abs(x - camera.x));
      // The figure spans 32 px above its feet; keep head and feet inside the 360 px picture.
      worstY = Math.max(worstY, y - camera.y, camera.y - (y - 32));
    }
    expect(worstX).toBeLessThan(120);
    expect(worstY).toBeLessThan(150);
  });
});
