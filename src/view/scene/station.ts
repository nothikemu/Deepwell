/** Builds the whole rig from the deck plan and animates its moving parts. */
import * as THREE from "three";
import { StaticBatch, weld } from "../geo";
import type { Materials } from "../materials";
import { Kit } from "../models/kit";
import { buildExterior, type ExteriorResult } from "../models/exterior";
import {
  buildHabitation,
  buildWorks,
  type HabitationResult,
  type WorksResult,
} from "../models/interiors";
import { buildSeabed } from "../models/seabed";
import { buildStructure, type StructureResult } from "../models/structure";
import type { MotionState } from "../../sim/motion/motion";
import { TILE_PX, subToPx } from "../../core/units";
import { type FixtureKind, type FixtureSpec } from "../../content/deck";
import { INTERIOR_WALL } from "../models/interiors";

const MARKER_HEIGHT: Record<FixtureKind, number> = {
  crate: 1.55,
  switch: 2.35,
  locker: 3.3,
  gate: 2.6,
  press: 3.2,
  bench: 2.3,
  chest: 2.1,
  door: 2.9,
  lever: 2.6,
  machine: 2.5,
  segment: 2.5,
  kiln: 3.5,
  precision: 2.6,
  mount: 2.8,
  counter: 2.4,
  range: 2.9,
  bed: 1.9,
  brood: 3.6,
  radio: 2.6,
  resident: 2.5,
  fire: 2.2,
  boat: 2.6,
  sign: 2.4,
  shed: 2.6,
  board: 2.4,
  ledger: 2.4,
  festival: 2.8,
  person: 2.5,
  decor: 2,
  raft: 2.6,
  breach: 1.8,
  bail: 1.2,
  cat: 1.3,
};

export interface StationFrame {
  motion: MotionState;
  focus: FixtureSpec | null;
  lamp: boolean;
  /** The switch is on and the lamp is getting power. */
  lampLit: boolean;
  beacon: boolean;
  openContainer: string | null;
  minute: number;
  night: number;
  time: number;
  dt: number;
}

const approach = (current: number, goal: number, rate: number, dt: number) =>
  current + (goal - current) * Math.min(1, rate * dt);

export class Station {
  readonly root = new THREE.Group();
  private readonly structure: StructureResult;
  private readonly habitation: HabitationResult;
  private readonly works: WorksResult;
  private readonly exterior: ExteriorResult;
  private readonly kelpTime: THREE.IUniform<number>;
  private readonly glass: THREE.MeshStandardMaterial;
  private readonly interiorWalls: THREE.MeshStandardMaterial[];
  private readonly marker: THREE.Mesh;

  constructor(mats: Materials) {
    const batch = new StaticBatch(mats.tinted);
    const kit = new Kit(mats, batch);
    const moving = new THREE.Group();
    this.glass = mats.own(
      new THREE.MeshStandardMaterial({
        map: mats.textures.get("glass").map,
        transparent: true,
        opacity: 0.28,
        roughness: 0.08,
        metalness: 0.6,
        emissive: 0xffb35e,
        emissiveIntensity: 0,
        depthWrite: false,
      }),
    );

    this.structure = buildStructure(kit, moving);
    this.habitation = buildHabitation(kit, moving, this.glass);
    this.works = buildWorks(kit, moving, this.glass);
    this.exterior = buildExterior(kit, moving);
    this.kelpTime = buildSeabed(kit, moving);
    this.root.add(batch.build(), moving);
    for (const prop of [...this.exterior.cloths, this.exterior.hook, this.habitation.coat])
      weld(prop);

    // Bounce light off interior walls, cheaper than extra lamps.
    this.interiorWalls = ["boards", "worksWall"].map((name) =>
      mats.surface(name as "boards" | "worksWall", INTERIOR_WALL),
    );

    this.marker = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.26, 4),
      mats.own(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.15, 0.45) })),
    );
    this.marker.rotation.x = Math.PI;
    this.marker.visible = false;
    this.root.add(this.marker);
  }

  update(frame: StationFrame): void {
    const { motion, time, dt } = frame;
    const feet = subToPx(motion.y);
    const x = subToPx(motion.x);

    for (const hatch of this.structure.hatches) {
      const near =
        motion.mode === "ladder" &&
        Math.abs(x - (hatch.column + 0.5) * TILE_PX) < 10 &&
        feet > hatch.row * TILE_PX - 8 &&
        feet < hatch.row * TILE_PX + 30;
      hatch.open = approach(hatch.open, near ? 1 : 0, 10, dt);
      hatch.pivot.rotation.x = -hatch.open * 1.75;
    }

    for (const material of this.interiorWalls) {
      material.emissiveIntensity = 0.035 + (1 - frame.night) * 0.09;
    }
    const fixture = frame.focus;
    this.marker.visible = Boolean(fixture);
    if (fixture) {
      const height =
        fixture.top === undefined
          ? -fixture.floorRow + MARKER_HEIGHT[fixture.kind]
          : -fixture.top + 0.4;
      this.marker.position.set(fixture.column + 0.5, height + Math.sin(time * 5) * 0.07, 1.2);
      this.marker.rotation.y = time * 2;
    }

    const ex = this.exterior;
    ex.crateLid.rotation.x = approach(
      ex.crateLid.rotation.x,
      frame.openContainer === "crate" ? -1.9 : 0,
      9,
      dt,
    );
    const door = this.works.lockerDoor;
    door.rotation.y = approach(
      door.rotation.y,
      frame.openContainer === "locker" ? -1.95 : 0,
      9,
      dt,
    );

    const lever = this.habitation.lever;
    lever.rotation.z = approach(lever.rotation.z, frame.lamp ? Math.PI : 0, 16, dt);
    ex.beaconLever.rotation.z = approach(
      ex.beaconLever.rotation.z,
      frame.beacon ? Math.PI : 0,
      16,
      dt,
    );

    this.habitation.bulb.emissiveIntensity = approach(
      this.habitation.bulb.emissiveIntensity,
      frame.lampLit ? 3.2 : 0,
      12,
      dt,
    );
    this.glass.emissiveIntensity = frame.lampLit ? 0.02 + frame.night * 0.05 : 0;
    ex.beaconBulb.emissiveIntensity = frame.beacon ? 0.7 + frame.night * 2.6 : 0.03;
    this.structure.signalGlow.emissiveIntensity = 0.5 + frame.night * 2.2;

    const { hour, minute } = this.habitation.clockHands;
    hour.rotation.z = -((frame.minute % 720) / 720) * Math.PI * 2;
    minute.rotation.z = -((frame.minute % 60) / 60) * Math.PI * 2;

    ex.hook.rotation.z = Math.sin(time * 0.7) * 0.035;
    ex.anemometer.rotation.y = time * 2.6;
    ex.vane.rotation.y = Math.sin(time * 0.21) * 0.5;
    ex.cloths.forEach((cloth, i) => {
      cloth.rotation.x = Math.sin(time * 1.6 + i * 1.3) * 0.11;
      cloth.rotation.z = Math.sin(time * 1.1 + i * 2) * 0.04;
    });
    this.habitation.coat.rotation.z = Math.sin(time * 0.5) * 0.01;
    this.kelpTime.value = time;
  }
}
