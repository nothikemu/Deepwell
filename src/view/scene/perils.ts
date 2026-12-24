/**
 * Trouble you can see: fire and smoke, water jetting through a seam, rain on the open decks, a
 * wedged door and the rival's boat standing off the landing.
 */
import * as THREE from "three";
import { DECK } from "../../content/deck";
import { DOORS } from "../../content/station";
import type { HazardState } from "../../sim/hazard/state";
import type { StationState } from "../../sim/station/state";
import { roomAt } from "../../sim/station/layout";
import type { Materials } from "../materials";

export interface PerilsFrame {
  station: StationState;
  hazards: HazardState;
  /** Camera centre in world units, so rain falls where you're looking. */
  focus: THREE.Vector3;
  /** The town boat on its way out or back: 0 at the landing, 1 gone. */
  ferry: number | null;
  time: number;
  reducedMotion: boolean;
}

const RAIN = 320;
const FLAMES = 7;
const PUFFS = 8;
const DROPS = 14;

export class Perils {
  readonly root = new THREE.Group();
  private readonly flames: THREE.InstancedMesh;
  private readonly smoke: THREE.InstancedMesh;
  private readonly glow: THREE.PointLight[] = [];
  private readonly spray: THREE.InstancedMesh;
  private readonly rain: THREE.InstancedMesh;
  private readonly boat = new THREE.Group();
  private readonly ferry = new THREE.Group();
  private readonly bars = new Map<string, THREE.Mesh>();
  private readonly dummy = new THREE.Object3D();

  constructor(mats: Materials) {
    const flame = mats.own(
      new THREE.MeshBasicMaterial({ color: 0xffa53a, transparent: true, opacity: 0.9 }),
    );
    this.flames = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 0.6, 5), flame, 3 * FLAMES);
    const smoke = mats.own(
      new THREE.MeshBasicMaterial({
        color: 0x2a2624,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    this.smoke = new THREE.InstancedMesh(new THREE.SphereGeometry(0.25, 7, 5), smoke, 3 * PUFFS);
    for (let i = 0; i < 3; i += 1) {
      const light = new THREE.PointLight(0xff7a2a, 0, 9, 1.6);
      this.glow.push(light);
      this.root.add(light);
    }
    this.spray = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.14, 0.07, 0.07),
      mats.own(new THREE.MeshBasicMaterial({ color: 0xbfe0ea })),
      3 * DROPS,
    );
    this.rain = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.025, 0.55, 0.025),
      mats.own(new THREE.MeshBasicMaterial({ color: 0xa9c8e0, transparent: true, opacity: 0.55 })),
      RAIN,
    );
    for (const mesh of [this.flames, this.smoke, this.spray, this.rain]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.root.add(mesh);
    }

    // The Tern's skiff: a low hull, a mast and a patched sail.
    const part = (
      geometry: THREE.BufferGeometry,
      colour: number,
      x: number,
      y: number,
      z = 0,
      rz = 0,
    ) => {
      const mesh = new THREE.Mesh(geometry, mats.flat(colour));
      mesh.position.set(x, y, z);
      mesh.rotation.z = rz;
      this.boat.add(mesh);
      return mesh;
    };
    part(new THREE.BoxGeometry(3.4, 0.55, 0.9), 0x522e32, 0, 0);
    part(new THREE.BoxGeometry(0.7, 0.45, 0.7), 0x522e32, 1.9, 0.14, 0, 0.5);
    part(new THREE.BoxGeometry(3.5, 0.12, 0.95), 0xf4ebd0, 0, 0.32);
    part(new THREE.CylinderGeometry(0.06, 0.06, 3, 8), 0x394a55, -0.3, 1.8);
    part(new THREE.BoxGeometry(1.5, 1.8, 0.06), 0xb9b5a1, 0.55, 2.0);
    part(new THREE.BoxGeometry(0.5, 0.45, 0.07), 0xc44757, 0.8, 1.7);
    part(new THREE.BoxGeometry(0.4, 0.4, 0.07), 0x399a8a, 0.3, 2.45);
    this.boat.position.set(90.5, -DECK.seaLevelRow + 0.1, -0.6);
    this.root.add(this.boat);

    // The town ferry: a squat hull, a cabin and a lamp.
    const hull = (size: [number, number, number], colour: number, x: number, y: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mats.flat(colour));
      mesh.position.set(x, y, 0);
      this.ferry.add(mesh);
    };
    hull([3.6, 0.8, 1.1], 0xa9523c, 0, 0);
    hull([1.4, 0.9, 0.8], 0xf4ebd0, -0.4, 0.8);
    hull([0.3, 0.3, 0.3], 0xffd88d, 1.3, 0.7);
    this.ferry.visible = false;
    this.root.add(this.ferry);

    for (const door of DOORS) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 0.2, 0.2),
        mats.flat(0xd68c40, { roughness: 0.7 }),
      );
      bar.position.set(door.column, -door.floorRow + 1.1, 0.35);
      this.bars.set(door.id, bar);
      this.root.add(bar);
    }
  }

  update(frame: PerilsFrame): void {
    const { station, hazards, time } = frame;
    const calm = frame.reducedMotion;
    const t = calm ? time * 0.3 : time;
    this.fire(station, t, calm);
    this.water(station, t);
    this.weather(hazards, frame.focus, t, calm);
    this.boat.visible = hazards.rival !== null;
    this.ferry.visible = frame.ferry !== null;
    if (frame.ferry !== null) {
      this.ferry.position.set(
        87 + frame.ferry * 14,
        -DECK.seaLevelRow + 0.35 + Math.sin(t * 1.3) * 0.08,
        0.2,
      );
    }
    this.boat.position.y = -DECK.seaLevelRow + 0.1 + Math.sin(t * 1.1) * 0.07;
    this.boat.rotation.z = Math.sin(t * 0.8) * 0.03;
    for (const [id, bar] of this.bars) bar.visible = station.sealed[id] ?? false;
  }

  private place(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, s = 1) {
    this.dummy.position.set(x, y, z);
    this.dummy.scale.setScalar(s);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(i, this.dummy.matrix);
  }

  private fire(station: StationState, time: number, calm: boolean): void {
    let flames = 0;
    let puffs = 0;
    this.dummy.rotation.set(0, 0, 0);
    station.fires.slice(0, 3).forEach((fire, k) => {
      const floor = -(fire.y + 1);
      const x = fire.x + 0.5;
      for (let i = 0; i < FLAMES; i += 1) {
        const flicker = 0.7 + Math.abs(Math.sin(time * 9 + i * 2.3 + k)) * 0.6;
        this.place(
          this.flames,
          flames,
          x - 0.55 + i * 0.18,
          floor + 0.3 * flicker + (i % 2) * 0.12,
          -1.2 + (i % 3) * 0.3,
          flicker,
        );
        flames += 1;
      }
      for (let i = 0; i < PUFFS; i += 1) {
        const rise = (time * 0.45 + i / PUFFS) % 1;
        this.place(
          this.smoke,
          puffs,
          x + Math.sin(i * 1.7 + time) * 0.4 * rise,
          floor + 0.8 + rise * 4.5,
          -1.1,
          0.6 + rise * 1.6,
        );
        puffs += 1;
      }
      const light = this.glow[k]!;
      light.position.set(x, floor + 1, 0.4);
      light.intensity = calm ? 10 : 9 + Math.sin(time * 17 + k) * 3;
    });
    for (let k = station.fires.length; k < 3; k += 1) this.glow[k]!.intensity = 0;
    this.flames.count = flames;
    this.smoke.count = puffs;
    this.flames.instanceMatrix.needsUpdate = true;
    this.smoke.instanceMatrix.needsUpdate = true;
  }

  private water(station: StationState, time: number): void {
    let drops = 0;
    for (const breach of station.breaches.slice(0, 3)) {
      // Jet away from whichever wall it came through.
      const inward = breach.x < 48 ? 1 : -1;
      const x = breach.x + (inward > 0 ? 0 : 1);
      for (let i = 0; i < DROPS; i += 1) {
        const u = (time * 1.6 + i / DROPS) % 1;
        this.dummy.rotation.set(0, 0, -inward * u * 1.2);
        this.place(
          this.spray,
          drops,
          x + inward * u * 2.1,
          -(breach.y + 1) + 1.2 - u * u * 1.1 + Math.sin(i * 7) * 0.08,
          -0.6 + Math.sin(i * 3) * 0.2,
        );
        drops += 1;
      }
    }
    this.spray.count = drops;
    this.spray.instanceMatrix.needsUpdate = true;
  }

  private weather(hazards: HazardState, focus: THREE.Vector3, time: number, calm: boolean): void {
    if (!hazards.storm?.blowing) {
      this.rain.count = 0;
      return;
    }
    let n = 0;
    this.dummy.rotation.set(0, 0, 0.28);
    for (let i = 0; i < RAIN; i += 1) {
      const seed = Math.sin(i * 91.7) * 43758.5453;
      const u = seed - Math.floor(seed);
      const fall = (time * (calm ? 0.35 : 1.5) + u * 7) % 1;
      const x = focus.x - 22 + ((i * 0.6180339) % 1) * 44 - fall * 3;
      const y = focus.y + 14 - fall * 28;
      // Rain stays outside the hull.
      if (roomAt(Math.floor(x), Math.floor(-y)) >= 0) continue;
      this.place(this.rain, n, x, y, 0.5 - u * 2);
      n += 1;
    }
    this.rain.count = n;
    this.rain.instanceMatrix.needsUpdate = true;
  }
}
