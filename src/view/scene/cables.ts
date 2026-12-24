/**
 * The nearest layer: a few slack cables in front of the play plane. They drift with a little more
 * parallax than the deck and fade whenever they would cover the player.
 */
import * as THREE from "three";
import type { Materials } from "../materials";

/** [from x, from y, to x, to y, sag] in cells. Outdoors only: across a cutaway they read as cracks. */
const RUNS: readonly (readonly [number, number, number, number, number])[] = [
  [5, -7.5, 19.2, -12.4, 1.2],
  [29, -31, 68, -31, 2.4],
  [74.9, -24.4, 99, -34, 1.8],
  [66.4, -4, 92, -9, 1.2],
];

export class NearCables {
  readonly group = new THREE.Group();
  private readonly cables: { material: THREE.MeshBasicMaterial; points: THREE.Vector3[] }[] = [];

  constructor(mats: Materials) {
    for (const [x0, y0, x1, y1, sag] of RUNS) {
      const points = Array.from({ length: 13 }, (_, i) => {
        const t = i / 12;
        return new THREE.Vector3(
          x0 + (x1 - x0) * t,
          y0 + (y1 - y0) * t - sag * 4 * t * (1 - t),
          2.2,
        );
      });
      const material = mats.own(
        new THREE.MeshBasicMaterial({ color: 0x0b111a, transparent: true, opacity: 0.85 }),
      );
      const curve = new THREE.CatmullRomCurve3(points);
      this.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.055, 4), material));
      this.cables.push({ material, points });
    }
  }

  update(cameraX: number, player: THREE.Vector3, reducedMotion: boolean): void {
    this.group.position.x = reducedMotion ? 0 : -(cameraX - 48) * 0.08;
    for (const { material, points } of this.cables) {
      let nearest = Infinity;
      for (const point of points) {
        const dx = point.x + this.group.position.x - player.x;
        const dy = point.y - (player.y + 0.9);
        nearest = Math.min(nearest, Math.hypot(dx, dy));
      }
      material.opacity = THREE.MathUtils.clamp((nearest - 1) / 1.8, 0.08, 0.85);
    }
  }
}
