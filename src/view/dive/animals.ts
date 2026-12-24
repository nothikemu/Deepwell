/** The warden crab, the rival's diver and the crab's little hoard. */
import * as THREE from "three";
import type { DiveState } from "../../sim/dive/dive";
import { terrainFor } from "../../sim/dive/terrain";
import { TILE_SUB } from "../../core/units";
import type { Materials } from "../materials";

export class Animals {
  readonly group = new THREE.Group();
  private readonly crab = new THREE.Group();
  private readonly claws: THREE.Group[] = [];
  private readonly legs: THREE.Mesh[] = [];
  private readonly rival = new THREE.Group();
  private readonly hoard = new THREE.Group();

  constructor(mats: Materials) {
    const add = (
      parent: THREE.Object3D,
      geometry: THREE.BufferGeometry,
      colour: number,
      x: number,
      y: number,
      z = 0,
      emissive = 0,
    ) => {
      const mesh = new THREE.Mesh(geometry, mats.flat(colour, { roughness: 0.6, emissive }));
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };

    add(this.crab, new THREE.SphereGeometry(0.62, 12, 8).scale(1.2, 0.65, 0.8), 0x9a4c36, 0, 0);
    add(this.crab, new THREE.SphereGeometry(0.4, 10, 6).scale(1.1, 0.6, 0.9), 0xc9ad7a, 0, 0.3);
    for (const x of [-0.16, 0.16]) {
      add(this.crab, new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), 0x9a4c36, x, 0.45, 0.35);
      add(this.crab, new THREE.SphereGeometry(0.08, 8, 6), 0xf7bf4e, x, 0.62, 0.35, 0x6a4a10);
    }
    for (const side of [-1, 1]) {
      const claw = new THREE.Group();
      claw.position.set(side * 0.7, 0.1, 0.2);
      add(claw, new THREE.BoxGeometry(0.35, 0.16, 0.16), 0x9a4c36, side * 0.15, 0.05);
      add(
        claw,
        new THREE.SphereGeometry(0.24, 8, 6).scale(1.1, 0.8, 0.7),
        0xc4604a,
        side * 0.45,
        0.12,
      );
      this.claws.push(claw);
      this.crab.add(claw);
      for (let i = 0; i < 3; i += 1) {
        const leg = add(
          this.crab,
          new THREE.BoxGeometry(0.5, 0.08, 0.08),
          0x78462c,
          side * (0.65 + i * 0.05),
          -0.3 - i * 0.04,
          -0.2 + i * 0.18,
        );
        leg.rotation.z = -side * 0.5;
        this.legs.push(leg);
      }
    }

    // A diver in the Tern's ochre, smaller lamp, hovering.
    add(this.rival, new THREE.BoxGeometry(0.55, 0.75, 0.45), 0xb8862c, 0, 0);
    add(this.rival, new THREE.BoxGeometry(0.5, 0.45, 0.45), 0x78462c, 0, 0.62);
    add(this.rival, new THREE.SphereGeometry(0.1, 8, 6), 0x73e0d4, 0.2, 0.66, 0.28, 0x2a6a60);
    add(this.rival, new THREE.BoxGeometry(0.22, 0.6, 0.25), 0x394a55, -0.4, 0.05);
    for (const x of [-0.14, 0.14])
      add(this.rival, new THREE.BoxGeometry(0.2, 0.55, 0.24), 0x522e32, x, -0.6);

    for (let i = 0; i < 6; i += 1) {
      const piece = add(
        this.hoard,
        i % 2 ? new THREE.TorusGeometry(0.16, 0.05, 6, 10) : new THREE.BoxGeometry(0.28, 0.14, 0.2),
        [0xd68c40, 0x73808a, 0xf4ebd0][i % 3]!,
        -0.4 + i * 0.16,
        -0.35 + (i % 3) * 0.08,
        -0.1,
        i % 3 === 0 ? 0x3a2208 : 0,
      );
      piece.rotation.z = i * 1.3;
    }
    this.group.add(this.crab, this.rival, this.hoard);
  }

  update(dive: DiveState, time: number): void {
    const world = (x: number, y: number) => [x / TILE_SUB, -y / TILE_SUB] as const;
    const crab = dive.crab;
    this.crab.visible = crab !== null;
    if (crab) {
      const [x, y] = world(crab.x, crab.y);
      this.crab.position.set(x, y - 0.1, 0);
      const asleep = crab.mood === "den";
      // Claws up is the warning you get.
      const raise = crab.mood === "warn" || crab.mood === "lunge" ? 1.1 : asleep ? -0.3 : 0.2;
      this.claws.forEach((claw, i) => {
        claw.rotation.z = (i ? 1 : -1) * raise;
      });
      const busy = crab.mood === "lunge" || crab.mood === "feed" ? 14 : asleep ? 0 : 4;
      this.legs.forEach(
        (leg, i) => (leg.position.y = -0.3 - (i % 3) * 0.04 + Math.sin(time * busy + i) * 0.04),
      );
      this.crab.scale.set(1, asleep ? 0.8 : 1, 1);
    }
    const visitor = dive.visitor;
    this.rival.visible = visitor !== null;
    if (visitor)
      this.rival.position.set(visitor.x + 0.5, -visitor.y - 0.5 + Math.sin(time * 1.4) * 0.12, 0);
    const spot = terrainFor(dive.seed).layout.hoard;
    this.hoard.visible = !dive.hoardTaken;
    this.hoard.position.set(spot.x + 0.5, -spot.y - 0.5, 0);
  }
}
