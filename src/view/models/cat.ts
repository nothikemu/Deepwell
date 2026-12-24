/** Bean: a small striped cat who walks, sits and curls up asleep. */
import * as THREE from "three";
import { castsVisibleShadow, weld } from "../geo";
import type { Materials } from "../materials";

export type CatPose = "walk" | "climb" | "nap" | "sit";

export class Cat {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly tail = new THREE.Group();
  private readonly legs: THREE.Group[] = [];

  constructor(mats: Materials) {
    const fur = mats.flat(0x4a3a30, { roughness: 0.9 });
    const stripe = mats.flat(0x2a201c, { roughness: 0.9 });
    const cream = mats.flat(0xd8c8a8, { roughness: 0.9 });
    const eye = mats.flat(0xd6c04a, { emissive: 0x5a4a10 });
    const nose = mats.flat(0xc47a70);
    const box = (
      parent: THREE.Object3D,
      size: [number, number, number],
      material: THREE.Material,
      x: number,
      y: number,
      z = 0,
    ) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = castsVisibleShadow(mesh.geometry);
      parent.add(mesh);
      return mesh;
    };

    box(this.body, [0.5, 0.26, 0.26], fur, 0, 0);
    for (const x of [-0.12, 0.06]) box(this.body, [0.07, 0.27, 0.27], stripe, x, 0.005);
    box(this.body, [0.16, 0.1, 0.27], cream, 0.14, -0.09);
    weld(this.body);

    box(this.head, [0.24, 0.22, 0.22], fur, 0, 0);
    box(this.head, [0.12, 0.08, 0.12], cream, 0.08, -0.06);
    for (const z of [-0.07, 0.07]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 4), stripe);
      ear.position.set(-0.01, 0.16, z);
      this.head.add(ear);
      box(this.head, [0.02, 0.04, 0.035], eye, 0.125, 0.02, z * 0.75);
    }
    box(this.head, [0.03, 0.025, 0.04], nose, 0.145, -0.03);
    weld(this.head);

    box(this.tail, [0.07, 0.36, 0.07], fur, -0.02, 0.16).rotation.z = 0.25;
    box(this.tail, [0.07, 0.09, 0.07], stripe, -0.06, 0.33);
    weld(this.tail);

    for (const [x, z] of [
      [0.17, 0.08],
      [0.17, -0.08],
      [-0.17, 0.08],
      [-0.17, -0.08],
    ] as const) {
      const leg = new THREE.Group();
      leg.position.set(x, -0.1, z);
      box(leg, [0.08, 0.18, 0.08], fur, 0, -0.08);
      box(leg, [0.09, 0.05, 0.09], cream, 0.01, -0.17);
      weld(leg);
      this.legs.push(leg);
    }
    this.body.add(...this.legs);
    this.root.add(this.body, this.head, this.tail);
  }

  update(pose: CatPose, facing: 1 | -1, walked: number, time: number): void {
    this.root.rotation.y = facing > 0 ? 0.35 : Math.PI - 0.35;
    const breathe = Math.sin(time * 2.2) * 0.008;
    this.body.rotation.z = 0;
    this.legs.forEach((leg) => (leg.visible = true));
    if (pose === "nap") {
      this.body.position.set(0, 0.14 + breathe, 0);
      this.body.scale.set(1.05, 0.95 + breathe * 2, 1.15);
      this.head.position.set(0.24, 0.13, 0.06);
      this.head.rotation.z = -0.35;
      this.tail.position.set(-0.24, 0.02, 0.14);
      this.tail.rotation.set(0, 0, -1.55);
      this.legs.forEach((leg) => (leg.visible = false));
      return;
    }
    this.body.scale.set(1, 1, 1);
    this.head.rotation.z = 0;
    if (pose === "sit") {
      this.body.position.set(-0.02, 0.24, 0);
      this.body.rotation.z = 0.65;
      this.head.position.set(0.22, 0.5 + breathe, 0);
      this.tail.position.set(-0.26, 0.05, 0.12);
      this.tail.rotation.set(0, 0, -1.3 + Math.sin(time * 1.3) * 0.15);
      return;
    }
    const step = Math.floor(walked / 5) % 4;
    this.body.position.set(0, 0.33 + (step % 2) * 0.015, 0);
    this.legs.forEach((leg, i) => (leg.rotation.z = [0.45, 0, -0.45, 0][(step + i) % 4]!));
    this.head.position.set(0.33, 0.47, 0);
    this.tail.position.set(-0.26, 0.4, 0);
    this.tail.rotation.set(0, 0, 0.35 + Math.sin(time * 3) * 0.12);
  }
}
