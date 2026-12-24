/**
 * The new watchkeeper: a jointed 3D figure in a yellow oilskin. Poses step at pixel-art frame rates
 * (idle 4 frames at 4 fps, walk 8, climb 6 tied to distance, landing 3, reach 4).
 */
import * as THREE from "three";
import type { MoveMode } from "../../sim/motion/motion";
import { weld } from "../geo";
import type { Materials } from "../materials";

export interface Pose {
  mode: MoveMode;
  /** px/s */
  vx: number;
  vy: number;
  facing: 1 | -1;
  walkPx: number;
  climbPx: number;
  landTicks: number;
  /** Seconds left of a reach toward something. */
  reach: number;
  handLamp: boolean;
  time: number;
  dt: number;
  /** What the figure is busy with, for crew poses. */
  action?:
    "sit" | "eat" | "sleep" | "work" | "talk" | "quiet" | "cough" | "shield" | "wet" | undefined;
}

/** A crew member's colours; the watchkeeper keeps the painted yellow oilskin. */
export interface Look {
  coat: number;
  trousers: number;
  hat: number;
  band: number;
  hair: number;
  skin: number;
  scarf: number;
}

export interface FigureOptions {
  look?: Look;
  /** Extra pieces fixed to the head or torso. */
  dress?: (parts: { head: THREE.Group; torso: THREE.Group }) => void;
  /** Something fiddled with in quiet moments. */
  prop?: THREE.Object3D;
}

interface Limb {
  upper: THREE.Group;
  lower: THREE.Group;
}

export const REACH_SECONDS = 0.32;
const WALK_FRAME_PX = 92 / 10;
const CLIMB_FRAME_PX = 6;
const OUTLINE = 0.075;

export class Watchkeeper {
  readonly root = new THREE.Group();
  /** Where the hand lamp's light comes from. */
  readonly lampPoint = new THREE.Object3D();

  private readonly body = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly legs: [Limb, Limb];
  private readonly arms: [Limb, Limb];
  private readonly eyes: THREE.Mesh[] = [];
  private readonly lamp = new THREE.Group();
  private readonly lampGlass: THREE.MeshStandardMaterial;
  private readonly shadow: THREE.Mesh;
  private readonly outline: THREE.MeshBasicMaterial;
  private yaw = 1.15;
  private idleFor = 0;
  private lampArm = 1;

  private readonly lampless: boolean;
  private readonly prop: THREE.Object3D | null;

  constructor(mats: Materials, options: FigureOptions = {}) {
    const look = options.look;
    this.lampless = look !== undefined;
    this.outline = mats.own(new THREE.MeshBasicMaterial({ color: 0x0d1218, side: THREE.BackSide }));
    const tint = (colour: number) => mats.flat(colour, { roughness: 0.7 });
    const coat = look ? tint(look.coat) : mats.surface("coat", { roughness: 0.62 });
    const trousers = look ? tint(look.trousers) : mats.surface("trousers");
    const boots = mats.surface("boot", { roughness: 0.6 });
    const skin = look
      ? mats.flat(look.skin, { roughness: 0.7, emissive: 0x140a06 })
      : mats.surface("skin", { roughness: 0.7, emissive: 0x2a140c });
    const knit = look ? tint(look.hat) : mats.surface("knit");
    const hair = mats.flat(look?.hair ?? 0x3a241c);
    const scarf = look ? tint(look.scarf) : mats.surface("fabricRed", { emissive: 0x1e0608 });
    const leather = mats.flat(0x6e4a32);

    this.root.add(this.body);
    this.torso.position.y = 0.6;
    this.body.add(this.torso);

    this.box(this.torso, [0.56, 0.5, 0.4], coat, 0, 0.27, 0);
    this.box(this.torso, [0.62, 0.2, 0.44], coat, 0, 0.04, 0);
    const collar = look ? tint(look.band) : mats.surface("coat", { colour: 0xd8b070 });
    this.box(this.torso, [0.38, 0.1, 0.34], collar, 0, 0.52, 0.01);
    for (const y of [0.14, 0.28, 0.42])
      this.box(this.torso, [0.06, 0.06, 0.03], leather, 0.08, y, 0.21, false);
    this.box(this.torso, [0.08, 0.62, 0.04], leather, -0.02, 0.24, 0.215, false).rotation.z = 0.7;
    this.box(this.torso, [0.22, 0.24, 0.18], leather, 0.33, 0.04, -0.06);

    this.box(this.torso, [0.5, 0.14, 0.46], scarf, 0, 0.56, 0);
    this.box(this.torso, [0.14, 0.3, 0.06], scarf, -0.16, 0.42, 0.22).rotation.z = -0.12;

    this.head.position.y = 0.62;
    this.torso.add(this.head);
    this.box(this.head, [0.52, 0.46, 0.48], skin, 0, 0.23, 0);
    this.box(this.head, [0.56, 0.36, 0.16], hair, 0, 0.24, -0.2);
    this.box(this.head, [0.08, 0.26, 0.3], hair, -0.26, 0.28, -0.04);
    this.box(this.head, [0.08, 0.26, 0.3], hair, 0.26, 0.28, -0.04);
    this.box(this.head, [0.36, 0.1, 0.05], hair, 0.04, 0.42, 0.24, false);
    const eye = mats.flat(0x1a1410, { roughness: 0.3 });
    for (const x of [-0.12, 0.12])
      this.eyes.push(this.box(this.head, [0.07, 0.11, 0.03], eye, x, 0.23, 0.245, false));
    for (const x of [-0.18, 0.18])
      this.box(this.head, [0.08, 0.05, 0.02], mats.flat(0xd9806a), x, 0.12, 0.243, false);
    this.box(this.head, [0.07, 0.07, 0.05], skin, 0, 0.16, 0.26, false);
    this.box(this.head, [0.6, 0.2, 0.56], knit, 0, 0.52, -0.01);
    const brim = look ? tint(look.band) : mats.surface("knit", { colour: 0x9fd0c8 });
    this.box(this.head, [0.64, 0.09, 0.6], brim, 0, 0.44, -0.01);
    this.box(this.head, [0.17, 0.15, 0.17], scarf, 0, 0.69, -0.04);

    const leg = (side: number): Limb => {
      const upper = new THREE.Group();
      upper.position.set(side * 0.14, 0.6, 0);
      this.body.add(upper);
      this.box(upper, [0.22, 0.28, 0.24], trousers, 0, -0.14, 0);
      const lower = new THREE.Group();
      lower.position.y = -0.28;
      upper.add(lower);
      this.box(lower, [0.2, 0.22, 0.22], trousers, 0, -0.1, 0);
      this.box(lower, [0.25, 0.17, 0.33], boots, 0, -0.235, 0.04);
      return { upper, lower };
    };
    this.legs = [leg(-1), leg(1)];

    const arm = (side: number): Limb => {
      const upper = new THREE.Group();
      upper.position.set(side * 0.36, 0.46, 0);
      this.torso.add(upper);
      this.box(upper, [0.17, 0.3, 0.19], coat, side * 0.01, -0.12, 0);
      const lower = new THREE.Group();
      lower.position.y = -0.27;
      upper.add(lower);
      this.box(lower, [0.16, 0.22, 0.17], coat, side * 0.01, -0.08, 0);
      this.box(lower, [0.18, 0.06, 0.19], leather, side * 0.01, -0.19, 0, false);
      this.box(lower, [0.14, 0.13, 0.15], skin, side * 0.01, -0.28, 0.01);
      return { upper, lower };
    };
    this.arms = [arm(-1), arm(1)];

    // Hand lamp: brass cage around warm glass.
    const brass = mats.surface("brass", { roughness: 0.3, metalness: 0.7 });
    this.lampGlass = mats.own(
      new THREE.MeshStandardMaterial({ color: 0xfff1cc, emissive: 0xffc36a, emissiveIntensity: 0 }),
    );
    this.box(this.lamp, [0.13, 0.15, 0.13], this.lampGlass, 0, 0, 0, false);
    this.box(this.lamp, [0.18, 0.04, 0.18], brass, 0, 0.095, 0);
    this.box(this.lamp, [0.18, 0.04, 0.18], brass, 0, -0.095, 0);
    for (const [x, z] of [
      [-0.07, -0.07],
      [0.07, -0.07],
      [-0.07, 0.07],
      [0.07, 0.07],
    ] as const) {
      this.box(this.lamp, [0.02, 0.2, 0.02], brass, x, 0, z, false);
    }
    this.lamp.add(this.lampPoint);
    this.arms[0].lower.add(this.lamp);
    if (options.prop) this.arms[1].lower.add(options.prop);

    options.dress?.({ head: this.head, torso: this.torso });
    this.prop = options.prop ?? null;

    // Weld each rigid part so the figure costs a few draws, not seventy.
    const keep = new Set<THREE.Object3D>(this.eyes);
    if (this.prop) {
      this.prop.position.set(-0.06, -0.3, 0.14);
      this.prop.visible = false;
    }
    for (const part of [
      this.torso,
      this.head,
      this.lamp,
      ...this.legs.flatMap((l) => [l.upper, l.lower]),
      ...this.arms.flatMap((l) => [l.upper, l.lower]),
    ]) {
      weld(part, keep);
    }

    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 20),
      mats.own(
        new THREE.MeshBasicMaterial({
          color: 0x000000,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
        }),
      ),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.014;
    this.shadow.scale.set(1, 0.8, 1);
    this.root.add(this.shadow);
  }

  private box(
    parent: THREE.Object3D,
    size: [number, number, number],
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    outlined = true,
  ): THREE.Mesh {
    const geometry = new THREE.BoxGeometry(...size);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    if (outlined) {
      const hull = new THREE.Mesh(geometry, this.outline);
      hull.scale.set(1 + OUTLINE / size[0], 1 + OUTLINE / size[1], 1 + OUTLINE / size[2]);
      mesh.add(hull);
    }
    return mesh;
  }

  update(pose: Pose): void {
    const { mode, dt, time } = pose;
    const moving = mode === "ground" && Math.abs(pose.vx) > 4;
    this.idleFor = mode === "ground" && !moving && pose.reach <= 0 ? this.idleFor + dt : 0;

    // Turn: three quarter view while walking, back to camera on a ladder, faces us after idling.
    const side = pose.facing * 1.15;
    const wanted = mode === "ladder" ? Math.PI : this.idleFor > 4 ? pose.facing * 0.4 : side;
    let delta = wanted - this.yaw;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    const turn = 14 * dt;
    this.yaw += Math.abs(delta) <= turn ? delta : Math.sign(delta) * turn;
    this.root.rotation.y = this.yaw;

    // The lamp lives in whichever hand is nearer the camera.
    const near = pose.facing > 0 ? 0 : 1;
    if (mode !== "ladder" && near !== this.lampArm) {
      this.lampArm = near;
      this.arms[near].lower.add(this.lamp);
    }

    let thigh: [number, number] = [0, 0];
    let knee: [number, number] = [0, 0];
    let arm: [number, number] = [0.04, 0.04];
    let elbow: [number, number] = [-0.12, -0.12];
    let spread = 0.07;
    let bob = 0;
    let squash = 1;
    let lean = 0;

    if (mode === "ladder") {
      const frame = Math.floor(pose.climbPx / CLIMB_FRAME_PX) % 6;
      const p = (frame / 6) * Math.PI * 2;
      arm = [-2.55 + 0.45 * Math.sin(p), -2.55 - 0.45 * Math.sin(p)];
      elbow = [-0.35, -0.35];
      thigh = [-0.75 * Math.max(0, Math.sin(p)), -0.75 * Math.max(0, -Math.sin(p))];
      knee = [-thigh[0] * 1.35, -thigh[1] * 1.35];
      spread = 0.02;
    } else if (mode === "air") {
      const rising = pose.vy < 0;
      arm = rising ? [-0.8, -0.5] : [-1.5, -1.3];
      thigh = rising ? [-0.45, 0.2] : [-0.25, 0.1];
      knee = rising ? [0.7, 0.35] : [0.45, 0.3];
      spread = rising ? 0.15 : 0.4;
    } else if (pose.landTicks > 0) {
      const frame = Math.min(2, Math.floor((10 - pose.landTicks) / 3.4));
      squash = [0.86, 0.93, 0.98][frame]!;
      const bend = [0.9, 0.5, 0.2][frame]!;
      thigh = [-bend * 0.55, -bend * 0.55];
      knee = [bend, bend];
      spread = 0.25;
    } else if (moving) {
      const frame = Math.floor(pose.walkPx / WALK_FRAME_PX) % 8;
      const p = (frame / 8) * Math.PI * 2;
      const swing = Math.sin(p);
      thigh = [-0.6 * swing, 0.6 * swing];
      knee = [
        Math.max(0, Math.sin(p + Math.PI / 2)) * 0.75,
        Math.max(0, -Math.sin(p + Math.PI / 2)) * 0.75,
      ];
      arm = [0.55 * swing, -0.55 * swing];
      elbow = [-0.35, -0.35];
      bob = Math.abs(Math.cos(p)) * 0.05;
      lean = 0.07;
    } else {
      const frame = Math.floor(time * 4) % 4;
      bob = [0, 0.008, 0.018, 0.008][frame]!;
    }

    if (pose.handLamp && mode !== "ladder") {
      arm[near] = -0.75;
      elbow[near] = -0.55;
    }
    if (pose.reach > 0 && mode === "ground") {
      const frame = Math.min(3, Math.floor((1 - pose.reach / REACH_SECONDS) * 4));
      const extend = [0.6, 1, 1, 0.45][frame]!;
      arm[near] = -1.45 * extend;
      elbow[near] = -0.2;
      lean = 0.16 * extend;
    }

    let drop = 0;
    let closed = false;
    if (mode === "ground" && !moving && pose.action) {
      const beat = Math.floor(time * 3) % 2;
      switch (pose.action) {
        case "sit":
        case "eat":
          thigh = [-1.45, -1.45];
          knee = [1.45, 1.45];
          drop = 0.18;
          arm = [-0.55, -0.55];
          elbow = [-0.9, -0.9];
          if (pose.action === "eat" && beat === 0) {
            arm[near] = -1.35;
            elbow[near] = -1.55;
          }
          break;
        case "work":
          arm[near] = -1.15 + Math.sin(time * 9) * 0.28;
          elbow[near] = -0.45;
          lean = 0.16;
          break;
        case "talk":
          if (beat === 0) {
            arm[near] = -0.55;
            elbow[near] = -0.9;
          }
          bob += beat * 0.012;
          break;
        case "sleep":
          arm = [0.15, 0.15];
          closed = true;
          break;
        case "quiet":
          arm = [-0.75, -0.75 + Math.sin(time * 5) * 0.08];
          elbow = [-1.15, -1.15];
          spread = -0.05;
          break;
        case "cough":
          arm[near] = -1.9;
          elbow[near] = -2;
          lean = 0.2 + Math.sin(time * 16) * 0.06;
          break;
        case "shield":
          arm[near] = -2.3;
          elbow[near] = -1.5;
          break;
        case "wet":
          thigh = [
            -0.45 * Math.max(0, Math.sin(time * 4)),
            -0.45 * Math.max(0, -Math.sin(time * 4)),
          ];
          knee = [-thigh[0] * 1.6, -thigh[1] * 1.6];
          break;
      }
    }

    for (const [i, leg] of this.legs.entries()) {
      leg.upper.rotation.x = thigh[i as 0 | 1];
      leg.lower.rotation.x = knee[i as 0 | 1];
    }
    for (const [i, limb] of this.arms.entries()) {
      limb.upper.rotation.set(arm[i as 0 | 1], 0, (i === 0 ? -1 : 1) * spread);
      limb.lower.rotation.x = elbow[i as 0 | 1];
    }
    this.torso.position.y = 0.6 + bob;
    this.body.position.y = -drop;
    this.torso.rotation.x = lean;
    this.body.scale.set(2 - squash, squash, 2 - squash);
    this.head.rotation.x = -lean * 0.6;

    const blink = closed || time % 3.7 > 3.58 ? 0.2 : 1;
    for (const e of this.eyes) e.scale.y = blink;

    // The lamp hangs from the hand, upright whatever the arm does.
    this.lamp.position.set(0, -0.42, 0.05);
    this.lamp.rotation.x = -(arm[near] + elbow[near] + lean);
    this.lamp.visible = mode !== "ladder" && !this.lampless;
    if (this.prop) this.prop.visible = pose.action === "quiet";
    this.lampGlass.emissiveIntensity = pose.handLamp ? 2.6 : 0.05;
    this.shadow.visible = mode === "ground" && pose.action !== "sleep";
  }
}
