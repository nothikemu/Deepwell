/** The Ash Porter, the Bellwether and the Long Receiver, with the warnings each one gives. */
import * as THREE from "three";
import type { DiveState } from "../../sim/dive/dive";
import type { BossId } from "../../sim/dive/boss";
import { terrainFor } from "../../sim/dive/terrain";
import { TILE_SUB } from "../../core/units";
import type { Materials } from "../materials";

export class Giants {
  readonly group = new THREE.Group();
  private readonly porter = new THREE.Group();
  private readonly limb = new THREE.Group();
  private readonly shell: THREE.MeshStandardMaterial;
  private readonly bands: THREE.Mesh;
  private readonly bell = new THREE.Group();
  private readonly cone: THREE.Mesh;
  private readonly weight: THREE.Mesh;
  private readonly flags: THREE.Mesh[] = [];
  private readonly receiver = new THREE.Group();
  private readonly rings: THREE.Mesh[] = [];

  constructor(mats: Materials) {
    const part = (
      parent: THREE.Object3D,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x = 0,
      y = 0,
      z = 0,
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    const clay = mats.flat(0x78462c, { roughness: 0.9 });
    const brass = mats.flat(0xa9853c, { roughness: 0.4, metalness: 0.6 });
    const dark = mats.flat(0x17212b, { roughness: 0.6 });
    this.shell = mats.own(
      new THREE.MeshStandardMaterial({
        color: 0x3b3b45,
        emissive: 0xff5a1a,
        emissiveIntensity: 0.4,
      }),
    );
    part(this.porter, new THREE.SphereGeometry(1.5, 14, 10).scale(1.2, 0.8, 0.9), clay);
    part(this.porter, new THREE.DodecahedronGeometry(1.1), this.shell, -0.2, 1.1);
    for (const x of [-1.2, -0.4, 0.4, 1.2])
      part(this.porter, new THREE.BoxGeometry(0.3, 1, 0.4), clay, x, -1.2);
    part(this.limb, new THREE.BoxGeometry(1.5, 0.34, 0.34), clay, 0.75, 0);
    part(this.limb, new THREE.SphereGeometry(0.34, 8, 6), dark, 1.6, 0);
    this.limb.position.set(1.4, -0.1, 0.4);
    this.porter.add(this.limb);
    this.bands = part(
      this.group,
      new THREE.PlaneGeometry(8, 0.12),
      mats.own(new THREE.MeshBasicMaterial({ color: 0xf4ebd0, transparent: true, opacity: 0.8 })),
    );

    part(this.bell, new THREE.CylinderGeometry(0.55, 1.2, 1.6, 14), brass);
    part(this.bell, new THREE.SphereGeometry(0.28, 10, 8), dark, 0, -1);
    part(this.bell, new THREE.BoxGeometry(0.1, 3, 0.1), dark, 0, 2.2);
    this.cone = part(
      this.group,
      new THREE.ConeGeometry(3.5, 5, 3, 1, true),
      mats.own(
        new THREE.MeshBasicMaterial({
          color: 0xf7bf4e,
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      ),
    );
    this.weight = part(this.group, new THREE.BoxGeometry(0.9, 0.9, 0.9), dark);
    for (let i = 0; i < 3; i += 1) {
      const flag = part(
        this.group,
        new THREE.BoxGeometry(0.5, 0.35, 0.08),
        mats.flat(i === 2 ? 0x73e0d4 : 0xc44757),
      );
      this.flags.push(flag);
    }

    part(
      this.receiver,
      new THREE.SphereGeometry(1.3, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      dark,
      0,
      0,
    ).rotation.z = Math.PI / 2;
    part(this.receiver, new THREE.CylinderGeometry(0.08, 0.08, 2.2, 8), brass, -0.6, 0).rotation.z =
      Math.PI / 2;
    part(
      this.receiver,
      new THREE.SphereGeometry(0.22, 10, 8),
      mats.flat(0x73e0d4, { emissive: 0x3a8a80 }),
      -1.7,
      0,
    );
    for (let i = 0; i < 3; i += 1) {
      const ring = part(
        this.receiver,
        new THREE.TorusGeometry(1, 0.04, 6, 40),
        mats.own(new THREE.MeshBasicMaterial({ color: 0x73e0d4, transparent: true, opacity: 0.6 })),
      );
      this.rings.push(ring);
    }
    this.group.add(this.porter, this.bell, this.receiver);
  }

  update(dive: DiveState, time: number): void {
    const arenas = terrainFor(dive.seed).layout.arenas;
    const at = (id: BossId) => {
      const boss = dive.bosses[id];
      return { boss, arena: arenas.find((a) => a.boss === id)! };
    };
    const world = (sub: number) => sub / TILE_SUB;

    const porter = at("porter");
    this.porter.visible = !!porter.boss;
    this.bands.visible = false;
    if (porter.boss) {
      const b = porter.boss;
      const calm = b.mood === "done";
      this.porter.position.set(world(b.x), -world(b.y) + Math.sin(time * 1.5) * 0.05, -0.2);
      this.limb.rotation.z = b.mood === "telegraph" ? 1.1 : b.mood === "sweep" ? -0.5 : 0.1;
      this.shell.emissiveIntensity =
        calm || b.mood === "cool" ? 0.08 : 0.45 + Math.sin(time * 4) * 0.15;
      // White bands mark the safe water above before a sweep.
      this.bands.visible = b.mood === "telegraph" || b.mood === "sweep";
      this.bands.position.set(world(b.x), -(porter.arena.y - 1), 0.3);
    }

    const bell = at("bellwether");
    this.bell.visible = !!bell.boss;
    this.cone.visible = false;
    this.weight.visible = false;
    this.flags.forEach((flag) => (flag.visible = !!bell.boss));
    if (bell.boss) {
      const b = bell.boss;
      this.bell.position.set(world(b.x), -world(b.y), -0.2);
      this.bell.rotation.z = Math.sin(time * 1.2) * 0.08;
      if (b.mood !== "done") {
        const side = (b.count + 1) % 2 ? -1 : 1;
        this.cone.visible = true;
        this.cone.position.set(world(b.x) + side * 3, -world(b.y) - 2.8, -0.6);
        this.cone.rotation.z = side * 0.55;
      }
      if (b.mood === "drop") {
        this.weight.visible = true;
        this.weight.position.set(world(b.dropX), -world(b.y) - 4 + (b.timer / 60) * 3.5, 0);
      }
      this.flags.forEach((flag, i) => {
        const spot = bell.arena.switches[i]!;
        flag.position.set(spot.x + 0.5, -spot.y - 0.5, -0.2);
        flag.rotation.z = i < 2 && b.flags[i] ? 1.3 : 0;
      });
    }

    const receiver = at("receiver");
    this.receiver.visible = !!receiver.boss;
    if (receiver.boss) {
      const b = receiver.boss;
      this.receiver.position.set(world(b.x), -world(b.y), -0.4);
      this.rings.forEach((ring, i) => {
        const phase = b.mood === "done" ? 0 : ((240 - b.timer) / 240 + i / 3) % 1;
        ring.visible = b.mood !== "done";
        ring.scale.setScalar(0.5 + phase * 9);
        (ring.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - phase);
      });
    }
  }
}
