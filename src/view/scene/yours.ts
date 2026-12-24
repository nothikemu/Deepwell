/**
 * What you've made of the place: new deck and its scaffolding, keepsakes on show, and the outline
 * each finished ambition gives the station.
 */
import * as THREE from "three";
import { moduleSpec } from "../../content/expansion";
import { getItem } from "../../content/items";
import type { World } from "../../sim/world";
import { serviceOpen, projectState } from "../../sim/projects";
import { itemColour } from "../dive/features";
import type { Materials } from "../materials";

export class Yours {
  readonly root = new THREE.Group();
  private key = "";
  private readonly lights: THREE.MeshStandardMaterial;

  constructor(private readonly mats: Materials) {
    this.lights = mats.own(
      new THREE.MeshStandardMaterial({
        color: 0x3a2a10,
        emissive: 0xf7bf4e,
        emissiveIntensity: 0.2,
      }),
    );
  }

  update(world: World, night: number, time: number): void {
    this.lights.emissiveIntensity = 0.2 + night * (1.6 + Math.sin(time * 2) * 0.2);
    const key = [
      world.station.modules.map((m) => `${m.id}${m.built}`).join(),
      world.decor.map((d) => `${d.id}${d.item}`).join(),
      (["refuge", "observatory", "neighbourhood"] as const)
        .map((id) => `${projectState(world, id).stage}${serviceOpen(world, id)}`)
        .join(),
    ].join("|");
    if (key === this.key) return;
    this.key = key;
    this.clear();
    this.deck(world);
    this.keepsakes(world);
    this.projects(world);
  }

  private clear(): void {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
    });
    this.root.clear();
  }

  private box(
    size: [number, number, number],
    colour: number | THREE.Material,
    x: number,
    y: number,
    z = 0,
    rz = 0,
  ): THREE.Mesh {
    const material = typeof colour === "number" ? this.mats.flat(colour) : colour;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(x, y, z);
    mesh.rotation.z = rz;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    return mesh;
  }

  private deck(world: World): void {
    for (const m of world.station.modules) {
      const y = -m.row;
      const x = m.column + m.length / 2;
      if (!m.built) {
        // Scaffolding: poles and a ledger board where it will go.
        for (let i = 0; i <= m.length; i += 1)
          this.box([0.08, 1.2, 0.08], 0x9a8a6a, m.column + i, y - 0.3);
        this.box([m.length, 0.08, 0.3], 0x9a8a6a, x, y - 0.7);
        continue;
      }
      this.box([m.length, 0.32, 2.2], 0x6e4a32, x, y - 0.16, -0.9);
      this.box([m.length, 0.18, 2.24], 0x394a55, x, y - 0.42, -0.9);
      for (let i = 0; i <= m.length; i += 1)
        this.box([0.06, 0.9, 0.06], 0x73808a, m.column + i, y + 0.45, -1.8);
      this.box([m.length, 0.06, 0.06], 0x73808a, x, y + 0.9, -1.8);
      if (moduleSpec(m.kind).kind === "frame") {
        const inward = m.column < 48 ? 1 : -1;
        this.box([0.18, 3.4, 0.18], 0x522e32, x, y - 1.7, -1.4, inward * 0.8);
      }
    }
  }

  private keepsakes(world: World): void {
    for (const d of world.decor) {
      const x = d.column + 0.5;
      const y = -d.row;
      const colour = itemColour(d.item);
      this.box([0.06, 1.1, 0.06], 0x394a55, x, y + 0.55, -1.2);
      // A different shape for each family of goods, so they read apart.
      const family = Math.floor((Number(d.item.slice(1)) - 565) / 4);
      const shape =
        family % 3 === 0
          ? new THREE.ConeGeometry(0.28, 0.45, 6)
          : family % 3 === 1
            ? new THREE.TorusGeometry(0.2, 0.08, 6, 12)
            : new THREE.BoxGeometry(0.42, 0.32, 0.12);
      const mesh = new THREE.Mesh(shape, this.mats.flat(colour, { emissive: 0x141008 }));
      mesh.position.set(x, y + 1.25, -1.2);
      mesh.name = getItem(d.item).name;
      mesh.castShadow = true;
      this.root.add(mesh);
    }
  }

  private projects(world: World): void {
    if (projectState(world, "refuge").status === "done") {
      // A striped awning and two guest bunks under it, on the weather deck's east end.
      for (let i = 0; i < 12; i += 1) {
        this.box(
          [0.55, 0.12, 1.8],
          i % 2 ? 0xc44757 : 0xf4ebd0,
          72.3 + i * 0.55,
          -13.6,
          -1.2,
          0.04,
        );
      }
      for (const x of [72.2, 78.7]) this.box([0.12, 2.3, 0.12], 0x4c3428, x, -14.8, -0.7);
      for (const x of [73.5, 76.8]) {
        this.box([2, 0.3, 0.9], 0x8b4a62, x, -15.7, -1.6);
        this.box([0.5, 0.2, 0.8], 0xf4ebd0, x - 0.7, -15.45, -1.6);
      }
      if (serviceOpen(world, "refuge")) this.box([0.3, 0.3, 0.2], this.lights, 75.5, -13.95, -0.2);
    }
    if (projectState(world, "observatory").status === "done") {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.5, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        this.mats.flat(0xc9a24a, { roughness: 0.35, metalness: 0.7 }),
      );
      dome.position.set(58, -8.1, -1.6);
      this.root.add(dome);
      this.box([3.2, 1.1, 2], 0x394a55, 58, -8.55, -1.6);
      this.box([2.2, 0.28, 0.28], 0x17212b, 58.9, -6.9, -0.9, 0.6);
    }
    if (projectState(world, "neighbourhood").status === "done") {
      // Rafts tied up off the landing, each with a little house and a lamp.
      for (const [x, roof] of [
        [94, 0x4f8360],
        [101, 0xa9523c],
        [108, 0x518399],
      ] as const) {
        this.box([4.2, 0.35, 2.4], 0x6e4a32, x, -37.9, -3);
        this.box([2.2, 1.5, 1.4], 0xb9b5a1, x - 0.5, -37, -3.2);
        this.box([2.6, 0.25, 1.7], roof, x - 0.5, -36.15, -3.2);
        this.box([0.25, 0.25, 0.1], this.lights, x + 0.2, -36.95, -2.45);
      }
      if (serviceOpen(world, "neighbourhood")) {
        this.box([2.2, 0.9, 0.7], 0x6e4a32, 80.5, -35.55, -1.4);
        for (let i = 0; i < 5; i += 1)
          this.box([0.48, 0.1, 1], i % 2 ? 0xd68c40 : 0xf4ebd0, 79.6 + i * 0.48, -33.8, -1.3);
      }
    }
  }
}
