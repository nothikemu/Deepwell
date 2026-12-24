/**
 * The people, the cat and what they keep: grow beds, the rain gauge, the brood tank, the galley
 * counter and pantry, the radio and DOREEN's speaker panels.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { cropOfSeed } from "../../content/food";
import { BEDS, RESIDENTS, type ResidentId } from "../../content/residents";
import { subToPx, TILE_PX } from "../../core/units";
import { BARREL, type CrewState, type Resident } from "../../sim/crew/state";
import { BED_COLUMNS } from "../../sim/crew/planner";
import type { StationState } from "../../sim/station/state";
import { itemColour } from "../dive/features";
import { StaticBatch, castsVisibleShadow } from "../geo";
import type { Materials } from "../materials";
import { Cat } from "../models/cat";
import { Kit } from "../models/kit";
import { Watchkeeper, type Pose } from "../models/watchkeeper";

export interface CrewFrame {
  crew: CrewState;
  /** Positions before the latest tick, in subpixels, for interpolation. */
  previous: Record<string, { x: number; y: number }> | null;
  alpha: number;
  station: StationState;
  /** A DOREEN note landed in the last few game minutes. */
  freshNote: boolean;
  time: number;
  dt: number;
  reducedMotion: boolean;
}

const BED_FLOOR = -16;
const HAB = -23;
const WORKS = -30;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Small pieces that tell the five apart at a glance. */
function dresser(mats: Materials, id: ResidentId) {
  return ({ head, torso }: { head: THREE.Group; torso: THREE.Group }) => {
    const add = (
      parent: THREE.Group,
      size: [number, number, number],
      colour: number,
      at: [number, number, number],
      rz = 0,
    ) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mats.flat(colour));
      mesh.position.set(...at);
      mesh.rotation.z = rz;
      mesh.castShadow = castsVisibleShadow(mesh.geometry);
      parent.add(mesh);
    };
    switch (id) {
      case "mara":
        add(head, [0.05, 0.05, 0.32], 0xf7bf4e, [-0.31, 0.3, 0.02], 0.3);
        add(torso, [0.16, 0.18, 0.05], 0x394a55, [-0.16, 0.14, 0.215]);
        break;
      case "ivo": {
        const coil = new THREE.Mesh(
          new THREE.TorusGeometry(0.13, 0.045, 6, 14),
          mats.flat(0xd8cfa8),
        );
        coil.position.set(0.3, 0.06, 0.16);
        coil.castShadow = true;
        torso.add(coil);
        add(torso, [0.58, 0.09, 0.46], 0x17212b, [0, -0.02, 0]);
        break;
      }
      case "kit":
        add(torso, [0.42, 0.52, 0.04], 0xf4ebd0, [0, 0.16, 0.232]);
        add(torso, [0.2, 0.1, 0.02], 0xc44757, [0.06, 0.02, 0.256]);
        break;
      case "sal":
        add(torso, [0.07, 0.7, 0.04], 0x3a2a30, [0.06, 0.22, 0.22], -0.6);
        add(torso, [0.09, 0.09, 0.03], 0x73e0d4, [-0.14, 0.4, 0.22]);
        break;
      case "noor": {
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(0.33, 0.028, 6, 20, Math.PI),
          mats.flat(0x17212b),
        );
        band.position.set(0, 0.34, 0);
        head.add(band);
        for (const x of [-0.31, 0.31]) add(head, [0.09, 0.19, 0.16], 0xf7bf4e, [x, 0.24, 0]);
        break;
      }
    }
  };
}

/** The pose for what they're doing, broken now and then by what the room is doing to them. */
function actionFor(r: Resident, time: number): Pose["action"] {
  if (r.pose === "walk" || r.pose === "climb") return undefined;
  if (r.pose === "sleep") return "sleep";
  if (r.discomfort && time % 6 < 1.4) {
    return r.discomfort === "air" ? "cough" : r.discomfort === "dark" ? "shield" : "wet";
  }
  if (r.pose === "idle") return r.task?.kind === "rest" ? "quiet" : undefined;
  return r.pose;
}

/** What each one fiddles with when there's nothing to do. */
function keepsake(mats: Materials, id: ResidentId): THREE.Object3D {
  const make = (geometry: THREE.BufferGeometry, colour: number) =>
    new THREE.Mesh(geometry, mats.flat(colour));
  switch (id) {
    case "mara":
      return make(new THREE.BoxGeometry(0.05, 0.26, 0.05), 0xf7bf4e);
    case "ivo":
      return make(new THREE.TorusGeometry(0.1, 0.03, 6, 12), 0xd8cfa8);
    case "kit":
      return make(new THREE.CylinderGeometry(0.08, 0.08, 0.18, 10), 0xa9c8c0);
    case "sal":
      return make(new THREE.BoxGeometry(0.2, 0.14, 0.02), 0xf4ebd0);
    case "noor":
      return make(new THREE.BoxGeometry(0.14, 0.18, 0.08), 0x73808a);
  }
}

interface Person {
  id: ResidentId;
  figure: Watchkeeper;
}

export class CrewScene {
  readonly root = new THREE.Group();
  private readonly people: Person[];
  private readonly cat: Cat;
  private readonly leaves: THREE.InstancedMesh;
  private readonly fruit: THREE.InstancedMesh;
  private readonly soil: THREE.InstancedMesh;
  private readonly gauge: THREE.Mesh;
  private readonly tankFish: THREE.InstancedMesh;
  private readonly tankBubbles: THREE.Mesh[] = [];
  private readonly bowls: THREE.InstancedMesh;
  private readonly steam: THREE.Mesh[] = [];
  private readonly rangeGlow: THREE.MeshStandardMaterial;
  private readonly radioLight: THREE.MeshStandardMaterial;
  private readonly doreenLight: THREE.MeshStandardMaterial;
  private bedKey = "";

  constructor(mats: Materials) {
    this.people = RESIDENTS.map((spec) => {
      const figure = new Watchkeeper(mats, {
        look: spec.look,
        dress: dresser(mats, spec.id),
        prop: keepsake(mats, spec.id),
      });
      figure.root.scale.setScalar(1.05);
      this.root.add(figure.root);
      return { id: spec.id, figure };
    });
    this.cat = new Cat(mats);
    this.root.add(this.cat.root);

    const batch = new StaticBatch(mats.tinted);
    const kit = new Kit(mats, batch);
    this.buildFixtures(kit);
    this.root.add(batch.build());

    const green = mats.own(new THREE.MeshStandardMaterial({ roughness: 0.8 }));
    this.leaves = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.14, 0),
      green,
      BED_COLUMNS.length * 6,
    );
    this.fruit = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.09, 8, 6),
      green,
      BED_COLUMNS.length * 5,
    );
    this.soil = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.94, 0.06, 0.66),
      mats.own(new THREE.MeshStandardMaterial({ roughness: 1 })),
      BED_COLUMNS.length,
    );
    this.leaves.castShadow = true;

    this.gauge = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 1, 0.1),
      mats.flat(0x6fb8d8, { emissive: 0x1a3a4a }),
    );
    this.root.add(this.gauge, this.leaves, this.fruit, this.soil);

    const body = new THREE.SphereGeometry(0.14, 10, 8).scale(1.5, 0.8, 0.5).toNonIndexed();
    const tail = new THREE.ConeGeometry(0.1, 0.16, 4)
      .rotateZ(-Math.PI / 2)
      .translate(-0.27, 0, 0)
      .toNonIndexed();
    this.tankFish = new THREE.InstancedMesh(
      mergeGeometries([body, tail]),
      mats.own(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.3 })),
      12,
    );
    this.tankFish.frustumCulled = false;
    this.root.add(this.tankFish);
    for (let i = 0; i < 8; i += 1) {
      const bubble = new THREE.Mesh(
        new THREE.SphereGeometry(0.05, 6, 4),
        mats.own(new THREE.MeshBasicMaterial({ color: 0xcfeee8, transparent: true, opacity: 0.7 })),
      );
      this.tankBubbles.push(bubble);
      this.root.add(bubble);
    }

    this.bowls = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.15, 0.1, 0.12, 10),
      mats.own(new THREE.MeshStandardMaterial({ roughness: 0.5 })),
      12,
    );
    this.root.add(this.bowls);

    this.rangeGlow = mats.own(
      new THREE.MeshStandardMaterial({ color: 0x2a1408, emissive: 0xff7a2a, emissiveIntensity: 0 }),
    );
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.5), this.rangeGlow);
    glow.position.set(66.5, HAB + 1.14, -2.35);
    this.root.add(glow);
    for (let i = 0; i < 6; i += 1) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 6),
        mats.own(
          new THREE.MeshBasicMaterial({
            color: 0xf4ebd0,
            transparent: true,
            opacity: 0.25,
            depthWrite: false,
          }),
        ),
      );
      this.steam.push(puff);
      this.root.add(puff);
    }

    this.radioLight = mats.own(
      new THREE.MeshStandardMaterial({
        color: 0x3a2a10,
        emissive: 0xf7bf4e,
        emissiveIntensity: 0.1,
      }),
    );
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.04), this.radioLight);
    led.position.set(41.9, HAB + 1.66, -2.28);
    this.root.add(led);

    this.doreenLight = mats.own(
      new THREE.MeshStandardMaterial({
        color: 0x102a18,
        emissive: 0x73e0d4,
        emissiveIntensity: 0.3,
      }),
    );
    for (const [x, y] of [
      [58.2, HAB + 3.6],
      [40.6, WORKS + 3.4],
    ] as const) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), this.doreenLight);
      lamp.position.set(x, y + 0.28, -2.72);
      this.root.add(lamp);
    }
  }

  private buildFixtures(kit: Kit): void {
    // Two planters on the weather deck, under the awning.
    for (const [from, to] of [
      [19, 23],
      [24, 28],
    ] as const) {
      const width = to - from;
      const x = from + width / 2;
      kit.tile([width - 0.04, 0.46, 0.8], "wood", { x, y: BED_FLOOR + 0.23, z: -1.55 });
      for (let k = from + 1; k < to; k += 1) {
        kit.box([0.06, 0.52, 0.82], kit.paint(0x4c3428), { x: k, y: BED_FLOOR + 0.26, z: -1.55 });
      }
    }
    // The rain gauge beside the deck barrel.
    kit.box([0.16, 1.2, 0.06], kit.paint(0x17212b), { x: 30.35, y: BED_FLOOR + 0.65, z: -2.05 });

    // Brood tank: a framed glass box in the Works, feed hopper on top.
    const frame = kit.steel(0x394a55);
    for (const x of [30.2, 33.8]) kit.box([0.14, 2.5, 0.9], frame, { x, y: WORKS + 1.35, z: -2.3 });
    for (const y of [0.12, 2.6])
      kit.box([3.74, 0.16, 0.92], frame, { x: 32, y: WORKS + y, z: -2.3 });
    kit.box([3.5, 2.3, 0.05], kit.mats.flat(0x1f4a5a, { roughness: 0.4 }), {
      x: 32,
      y: WORKS + 1.36,
      z: -2.72,
    });
    kit.box([0.55, 0.5, 0.45], kit.paint(0x8a5a3a), { x: 33, y: WORKS + 2.95, z: -2.35 });
    kit.cylinder(0.08, 0.08, 0.3, kit.steel(), { x: 33, y: WORKS + 2.62, z: -2.35 });

    // Mess counter, pantry shelves and the radio shelf.
    kit.tile([2.5, 0.14, 0.75], "wood", { x: 62, y: HAB + 1.0, z: -1.9 });
    for (const dx of [-1.1, 1.1])
      kit.box([0.14, 0.95, 0.6], kit.paint(0x4c3428), { x: 62 + dx, y: HAB + 0.48, z: -1.9 });
    for (const y of [0.7, 1.5, 2.3])
      kit.box([1.5, 0.08, 0.6], kit.paint(0x6e4a32), { x: 64.5, y: HAB + y, z: -2.5 });
    for (const dx of [-0.75, 0.75])
      kit.box([0.08, 2.4, 0.6], kit.paint(0x4c3428), { x: 64.5 + dx, y: HAB + 1.2, z: -2.5 });
    const jars = [0xa9523c, 0x4f8360, 0xd68c40, 0xf4ebd0, 0x518399];
    for (let i = 0; i < 12; i += 1) {
      const y = [0.93, 1.73, 2.53][Math.floor(i / 4)]!;
      kit.cylinder(0.12, 0.12, 0.34, kit.paint(jars[(i * 3) % jars.length]!), {
        x: 63.95 + (i % 4) * 0.37,
        y: HAB + y - 0.02,
        z: -2.45,
      });
    }
    kit.box([1.5, 0.08, 0.55], kit.paint(0x6e4a32), { x: 41.5, y: HAB + 1.3, z: -2.45 });
    kit.box([1.05, 0.62, 0.34], kit.paint(0x2f6f6a), { x: 41.45, y: HAB + 1.66, z: -2.48 });
    kit.cylinder(0.14, 0.14, 0.04, kit.steel(0xc9a24a), {
      x: 41.2,
      y: HAB + 1.68,
      z: -2.29,
      rx: Math.PI / 2,
    });
    kit.rod([41.9, HAB + 1.95, -2.55], [42.3, HAB + 2.9, -2.6], 0.02, kit.steel());

    // DOREEN's grilles.
    for (const [x, y] of [
      [58.2, HAB + 3.6],
      [40.6, WORKS + 3.4],
    ] as const) {
      kit.box([0.6, 0.5, 0.16], kit.steel(0x2b343c), { x, y, z: -2.82 });
      for (let k = -1; k <= 1; k += 1)
        kit.box([0.46, 0.04, 0.02], kit.steel(), { x, y: y + k * 0.1, z: -2.73 });
    }
  }

  private updateBeds(crew: CrewState): void {
    const key = crew.beds
      .map((b) => `${b.seed}:${Math.floor(b.growth / 200)}:${b.ripe}:${b.water > 0}`)
      .join();
    if (key === this.bedKey) return;
    this.bedKey = key;
    const dummy = new THREE.Object3D();
    const colour = new THREE.Color();
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    crew.beds.forEach((cell, i) => {
      const x = BED_COLUMNS[i]! + 0.5;
      dummy.position.set(x, BED_FLOOR + 0.49, -1.55);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      this.soil.setMatrixAt(i, dummy.matrix);
      this.soil.setColorAt(i, colour.setHex(cell.water > 0 ? 0x3a2a1c : 0x8a7458));
      const crop = cell.seed ? cropOfSeed(cell.seed) : undefined;
      const grown = crop ? Math.min(1, cell.growth / (crop.days * 1000)) : 0;
      for (let k = 0; k < 6; k += 1) {
        if (!crop) {
          this.leaves.setMatrixAt(i * 6 + k, hidden);
          continue;
        }
        const size = 0.35 + grown * 0.75;
        dummy.position.set(
          x - 0.26 + (k % 3) * 0.26,
          BED_FLOOR + 0.56 + (k > 2 ? 0.24 : 0.08) * size,
          -1.5 - (k % 2) * 0.16,
        );
        dummy.scale.set(size, size * (k > 2 ? 1.2 : 0.8), size);
        dummy.rotation.set(k, k * 2.3, 0);
        dummy.updateMatrix();
        this.leaves.setMatrixAt(i * 6 + k, dummy.matrix);
        this.leaves.setColorAt(i * 6 + k, colour.setHex(k % 2 ? 0x4f8360 : 0x6d9c4a));
      }
      for (let k = 0; k < 5; k += 1) {
        if (!crop || k >= cell.ripe) {
          this.fruit.setMatrixAt(i * 5 + k, hidden);
          continue;
        }
        dummy.position.set(x - 0.3 + k * 0.15, BED_FLOOR + 0.78 + (k % 2) * 0.14, -1.34);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.fruit.setMatrixAt(i * 5 + k, dummy.matrix);
        this.fruit.setColorAt(i * 5 + k, colour.setHex(itemColour(crop.produce)));
      }
    });
    for (const mesh of [this.leaves, this.fruit, this.soil]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private updatePeople(frame: CrewFrame): void {
    const { crew, alpha, time, dt } = frame;
    for (const { id, figure } of this.people) {
      const r = crew.residents.find((o) => o.id === id)!;
      const before = frame.previous?.[id] ?? r;
      const x = subToPx(lerp(before.x, r.x, alpha)) / TILE_PX;
      const y = -subToPx(lerp(before.y, r.y, alpha)) / TILE_PX;
      const asleep = r.pose === "sleep";
      figure.root.position.set(x, y, asleep && r.hurt === null ? -2.15 : -0.35);
      figure.update({
        mode: r.pose === "climb" ? "ladder" : "ground",
        vx: r.pose === "walk" ? r.facing * 80 : 0,
        vy: 0,
        facing: r.facing,
        walkPx: subToPx(r.walked),
        climbPx: subToPx(r.walked),
        landTicks: 0,
        reach: 0,
        handLamp: false,
        time: time + id.length,
        dt,
        action: actionFor(r, time + id.length * 1.7),
      });
      if (r.hurt !== null) {
        // Down where they fell.
        figure.root.position.set(x + 0.8, y + 0.32, -0.35);
        figure.root.rotation.set(0, 0, Math.PI / 2);
      } else if (asleep) {
        // Lie along the mattress, head on the pillow at the left end.
        const bed = BEDS.find((b) => b.id === RESIDENTS.find((s) => s.id === id)!.bed)!;
        figure.root.position.set(bed.spot.column + 1.55, HAB + (bed.level ? 2.38 : 0.88), -2.15);
        figure.root.rotation.set(0, 0, Math.PI / 2);
      } else figure.root.rotation.x = figure.root.rotation.z = 0;
    }
  }

  update(frame: CrewFrame): void {
    const { crew, time } = frame;
    this.updatePeople(frame);
    const cat = crew.cat;
    const before = frame.previous?.["bean"] ?? cat;
    this.cat.root.position.set(
      subToPx(lerp(before.x, cat.x, frame.alpha)) / TILE_PX,
      -subToPx(lerp(before.y, cat.y, frame.alpha)) / TILE_PX,
      -0.6,
    );
    this.cat.update(cat.pose, cat.facing, subToPx(cat.walked), time);

    this.updateBeds(crew);
    const level = Math.max(0.03, crew.barrel / BARREL.capacity);
    this.gauge.scale.y = level * 1.1;
    this.gauge.position.set(30.35, BED_FLOOR + 0.1 + (level * 1.1) / 2, -2.0);

    const dummy = new THREE.Object3D();
    const colour = new THREE.Color();
    const fish = crew.tank.fish
      .flatMap((f) => Array.from({ length: f.count }, () => f.item))
      .slice(0, 12);
    fish.forEach((item, i) => {
      const a = time * (0.35 + (i % 3) * 0.08) + i * 2.1;
      const x = 32 + Math.sin(a) * 1.35;
      const y = WORKS + 0.55 + ((i * 7) % 12) * 0.15 + Math.sin(a * 2.3) * 0.08;
      dummy.position.set(x, y, -2.25 + (i % 4) * 0.12);
      dummy.rotation.set(0, Math.cos(a) > 0 ? 0 : Math.PI, 0);
      dummy.updateMatrix();
      this.tankFish.setMatrixAt(i, dummy.matrix);
      this.tankFish.setColorAt(i, colour.setHex(itemColour(item)));
    });
    this.tankFish.count = fish.length;
    this.tankFish.instanceMatrix.needsUpdate = true;
    if (this.tankFish.instanceColor) this.tankFish.instanceColor.needsUpdate = true;

    const aerating = frame.station.devices.some((d) => d.kind === "aerator" && d.powered);
    this.tankBubbles.forEach((bubble, i) => {
      bubble.visible = aerating;
      const t = (time * 0.7 + i / 8) % 1;
      bubble.position.set(30.6 + (i % 3) * 0.12, WORKS + 0.3 + t * 2.1, -2.0);
    });

    crew.counter.forEach((portion, i) => {
      dummy.position.set(61.05 + (i % 6) * 0.38, HAB + 1.14 + Math.floor(i / 6) * 0.13, -1.75);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      this.bowls.setMatrixAt(i, dummy.matrix);
      this.bowls.setColorAt(i, colour.setHex(itemColour(portion.item)));
    });
    this.bowls.count = crew.counter.length;
    this.bowls.instanceMatrix.needsUpdate = true;
    if (this.bowls.instanceColor) this.bowls.instanceColor.needsUpdate = true;

    const cooking = frame.station.devices.some((d) => d.kind === "range" && d.powered);
    this.rangeGlow.emissiveIntensity = cooking ? 2.4 : 0;
    this.steam.forEach((puff, i) => {
      puff.visible = cooking && !frame.reducedMotion;
      const t = (time * 0.55 + i / 6) % 1;
      puff.position.set(66.3 + Math.sin(i * 2 + time) * 0.12 * (1 + t), HAB + 1.5 + t * 1.5, -2.3);
      puff.scale.setScalar(0.6 + t * 1.2);
    });

    const onAir = frame.station.devices.some((d) => d.kind === "radio" && d.powered);
    this.radioLight.emissiveIntensity = onAir ? 2.2 + Math.sin(time * 9) : 0.1;
    this.doreenLight.emissiveIntensity = frame.freshNote ? 1.6 + Math.sin(time * 6) * 0.8 : 0.3;
  }
}
