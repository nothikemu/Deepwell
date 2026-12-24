/**
 * The diver: a canvas suit, a brass helmet with a lit window, an air bottle and flippers. The body
 * leans into the direction of travel and the legs kick at a pace set by speed.
 */
import * as THREE from "three";
import { castsVisibleShadow, weld } from "../geo";
import type { Materials } from "../materials";

export interface DiverPose {
  /** Cells per second. */
  vx: number;
  vy: number;
  facing: 1 | -1;
  working: boolean;
  snagged: boolean;
  /** Suit colour follows the family. */
  suit: string;
  lampTier: number;
  time: number;
  dt: number;
}

const SUIT_COLOURS: Record<string, number> = {
  none: 0xc9a86a,
  courier: 0xb6603f,
  lantern: 0xd6a33c,
  anchor: 0x56707e,
  petrel: 0x6f8f8a,
  listener: 0x7a5f8e,
};

export class DiverModel {
  readonly root = new THREE.Group();
  /** Where the helmet lamp sits, for the light. */
  readonly lampPoint = new THREE.Object3D();

  private readonly body = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly arms: THREE.Group[] = [];
  private readonly pick = new THREE.Group();
  private readonly suitMaterial: THREE.MeshStandardMaterial;
  private readonly glass: THREE.MeshStandardMaterial;
  private lean = 0;
  private yaw = 0.9;
  private kick = 0;

  constructor(mats: Materials) {
    this.suitMaterial = mats.own(
      new THREE.MeshStandardMaterial({
        color: SUIT_COLOURS.none!,
        roughness: 0.7,
        metalness: 0.05,
      }),
    );
    this.glass = mats.own(
      new THREE.MeshStandardMaterial({
        color: 0xbfe8ff,
        emissive: 0xffd99a,
        emissiveIntensity: 1.6,
        roughness: 0.15,
        metalness: 0.4,
      }),
    );
    const brass = mats.surface("brass", { roughness: 0.3, metalness: 0.75 });
    const dark = mats.flat(0x20262e, { roughness: 0.6 });
    const steel = mats.flat(0x6f7c86, { roughness: 0.35, metalness: 0.7 });
    const outline = mats.own(
      new THREE.MeshBasicMaterial({ color: 0x0a0f14, side: THREE.BackSide }),
    );

    const add = (
      parent: THREE.Object3D,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
      outlined = true,
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = castsVisibleShadow(geometry);
      mesh.receiveShadow = true;
      parent.add(mesh);
      if (outlined) {
        const hull = new THREE.Mesh(geometry, outline);
        hull.scale.setScalar(1.14);
        mesh.add(hull);
      }
      return mesh;
    };

    this.root.add(this.body);
    add(this.body, new THREE.BoxGeometry(0.34, 0.4, 0.28), this.suitMaterial, 0, -0.04, 0);
    add(this.body, new THREE.BoxGeometry(0.38, 0.08, 0.32), dark, 0, -0.22, 0, false);
    for (const x of [-0.1, 0.1]) {
      add(this.body, new THREE.BoxGeometry(0.09, 0.07, 0.06), steel, x, -0.22, 0.18, false);
    }
    add(this.body, new THREE.SphereGeometry(0.21, 14, 10), brass, 0, 0.27, 0);
    add(this.body, new THREE.CylinderGeometry(0.19, 0.22, 0.06, 14), brass, 0, 0.12, 0, false);
    const window_ = add(
      this.body,
      new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14),
      this.glass,
      0,
      0.28,
      0.2,
      false,
    );
    window_.rotation.x = Math.PI / 2;
    const rim = add(
      this.body,
      new THREE.TorusGeometry(0.11, 0.022, 6, 16),
      brass,
      0,
      0.28,
      0.225,
      false,
    );
    rim.castShadow = false;
    add(this.body, new THREE.BoxGeometry(0.06, 0.05, 0.05), this.glass, 0, 0.49, 0.06, false);
    this.lampPoint.position.set(0, 0.34, 0.3);
    this.body.add(this.lampPoint);
    add(this.body, new THREE.CylinderGeometry(0.09, 0.09, 0.4, 10), steel, 0, -0.01, -0.22);
    add(this.body, new THREE.CylinderGeometry(0.03, 0.03, 0.07, 8), brass, 0, 0.22, -0.22, false);

    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.09, -0.24, 0);
      this.body.add(leg);
      add(leg, new THREE.BoxGeometry(0.13, 0.26, 0.15), this.suitMaterial, 0, -0.12, 0);
      add(leg, new THREE.BoxGeometry(0.14, 0.08, 0.2), dark, 0, -0.28, 0.02);
      add(leg, new THREE.BoxGeometry(0.16, 0.16, 0.04), mats.flat(0x2e5c58), 0, -0.39, 0.02);
      weld(leg);
      this.legs.push(leg);

      const arm = new THREE.Group();
      arm.position.set(side * 0.22, 0.1, 0.02);
      this.body.add(arm);
      add(arm, new THREE.BoxGeometry(0.1, 0.26, 0.12), this.suitMaterial, 0, -0.11, 0);
      add(arm, new THREE.BoxGeometry(0.11, 0.09, 0.13), dark, 0, -0.27, 0);
      weld(arm);
      this.arms.push(arm);
    }

    // The pick shows only while working.
    add(this.pick, new THREE.BoxGeometry(0.04, 0.34, 0.04), mats.flat(0x7a5536), 0, 0, 0, false);
    add(this.pick, new THREE.BoxGeometry(0.26, 0.055, 0.05), steel, 0, 0.17, 0, false);
    this.pick.position.set(0, -0.32, 0.08);
    this.arms[1]!.add(this.pick);
    this.root.scale.setScalar(1.28);
  }

  update(pose: DiverPose): void {
    const { dt, time } = pose;
    const speed = Math.hypot(pose.vx, pose.vy);
    const ease = Math.min(1, dt * 8);
    this.suitMaterial.color.setHex(SUIT_COLOURS[pose.suit] ?? SUIT_COLOURS.none!);
    this.glass.emissiveIntensity = 0.55 + pose.lampTier * 0.2;

    this.yaw += (pose.facing * 0.85 - this.yaw) * ease;
    this.root.rotation.y = this.yaw;
    // Lean forward when swimming along, upright when rising, falling or still.
    const forward = Math.min(1, Math.abs(pose.vx) / 4);
    const pitch = speed < 0.3 ? 0 : forward * (1.15 - Math.max(-0.6, Math.min(0.6, -pose.vy / 6)));
    this.lean += (pitch - this.lean) * ease;
    this.body.rotation.x = this.lean;
    this.body.position.y = speed < 0.3 ? Math.sin(time * 1.6) * 0.035 : 0;

    this.kick += dt * (2 + speed * 2.4);
    const amplitude = speed < 0.3 ? 0.12 : 0.55;
    this.legs.forEach((leg, i) => {
      leg.rotation.x =
        Math.sin(this.kick * 2.2 + i * Math.PI) * amplitude + (pose.snagged ? 0.5 : 0);
    });
    this.pick.visible = pose.working;
    this.arms.forEach((arm, i) => {
      const side = i === 0 ? -1 : 1;
      if (pose.working && i === 1) {
        arm.rotation.set(-1.7 + Math.sin(time * 11) * 0.7, 0, 0.1);
      } else {
        const sweep =
          speed < 0.3 ? 0.08 * Math.sin(time * 1.6 + i) : 0.35 * Math.sin(this.kick + i * Math.PI);
        arm.rotation.set(-0.25 + sweep, 0, side * 0.2);
      }
    });
  }
}
