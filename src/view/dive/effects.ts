/**
 * The diver's line and gear on the rock, plus moving water: bubbles, drifting motes, current
 * streaks, silt, caches, sounding marks and the cracks of a cut in progress.
 */
import * as THREE from "three";
import { createStream } from "../../core/random";
import { TILE_SUB } from "../../core/units";
import type { DiveState } from "../../sim/dive/dive";
import type { Terrain } from "../../sim/dive/terrain";
import type { Materials } from "../materials";
import { at } from "./features";
import { FRONT } from "./terrainMesh";

const points = (mats: Materials, count: number, colour: number, size: number, opacity: number) => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const mesh = new THREE.Points(
    geometry,
    mats.own(
      new THREE.PointsMaterial({
        color: colour,
        size,
        sizeAttenuation: false,
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    ),
  );
  mesh.frustumCulled = false;
  return mesh;
};

interface Bubble {
  x: number;
  y: number;
  age: number;
}

export interface EffectsFrame {
  dive: DiveState;
  /** Diver centre in world units, or null when not diving. */
  diver: THREE.Vector3 | null;
  camera: THREE.Vector3;
  tick: number;
  time: number;
  dt: number;
  reducedMotion: boolean;
  /** Render pixels per logical pixel, so motes stay the same apparent size. */
  scale: number;
  /** A listener suit rings the living things nearby, rock or no rock. */
  listening: boolean;
}

const BUBBLES = 70;
const SNOW = 260;
const STREAKS = 90;

export class DiveEffects {
  readonly group = new THREE.Group();
  private readonly bubbles: THREE.Points;
  private readonly live: Bubble[] = [];
  private readonly snow: THREE.Points;
  private readonly seeds: [number, number, number][] = [];
  private readonly streaks: THREE.LineSegments;
  private readonly line: THREE.Line;
  private readonly anchors: THREE.Group[] = [];
  private readonly caches: THREE.Group[] = [];
  private readonly marks: THREE.Mesh[] = [];
  private readonly heard: THREE.Mesh[] = [];
  private readonly cracks: THREE.LineSegments;
  private readonly silt: THREE.Mesh;
  private readonly siltMaterial: THREE.MeshBasicMaterial;
  private bubbleIn = 0;
  private random = createStream(6, "bubbles");

  constructor(
    private readonly terrain: Terrain,
    private readonly mats: Materials,
  ) {
    this.bubbles = points(mats, BUBBLES, 0xcfeee8, 3, 0.75);
    this.snow = points(mats, SNOW, 0x9fc4c8, 2, 0.35);
    const stream = createStream(9, "snow");
    for (let i = 0; i < SNOW; i += 1)
      this.seeds.push([stream.next(), stream.next(), stream.next()]);

    const streaks = new THREE.BufferGeometry();
    streaks.setAttribute("position", new THREE.BufferAttribute(new Float32Array(STREAKS * 6), 3));
    this.streaks = new THREE.LineSegments(
      streaks,
      mats.own(new THREE.LineBasicMaterial({ color: 0x8fd8d0, transparent: true, opacity: 0.4 })),
    );
    this.streaks.frustumCulled = false;

    const rope = new THREE.BufferGeometry();
    rope.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * 12 * 8), 3));
    this.line = new THREE.Line(rope, mats.own(new THREE.LineBasicMaterial({ color: 0xf4ebd0 })));
    this.line.frustumCulled = false;

    const cracks = new THREE.BufferGeometry();
    cracks.setAttribute("position", new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
    this.cracks = new THREE.LineSegments(
      cracks,
      mats.own(new THREE.LineBasicMaterial({ color: 0xffe9b0 })),
    );
    this.cracks.frustumCulled = false;

    this.siltMaterial = mats.own(
      new THREE.MeshBasicMaterial({
        color: 0x6a5a3a,
        transparent: true,
        opacity: 0,
        depthTest: false,
      }),
    );
    this.silt = new THREE.Mesh(new THREE.PlaneGeometry(60, 34), this.siltMaterial);
    this.silt.renderOrder = 10;

    this.group.add(this.bubbles, this.snow, this.streaks, this.line, this.cracks, this.silt);
  }

  private anchor(i: number): THREE.Group {
    let group = this.anchors[i];
    if (!group) {
      group = new THREE.Group();
      const spike = new THREE.Mesh(
        new THREE.ConeGeometry(0.1, 0.45, 8),
        this.mats.flat(0xc9a24a, { metalness: 0.7, roughness: 0.3 }),
      );
      spike.rotation.z = Math.PI;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.16, 0.04, 8, 16),
        this.mats.flat(0xf7bf4e, { emissive: 0x6a4a10 }),
      );
      ring.position.y = 0.3;
      group.add(spike, ring);
      this.group.add(group);
      this.anchors[i] = group;
    }
    return group;
  }

  private cache(i: number): THREE.Group {
    let group = this.caches[i];
    if (!group) {
      group = new THREE.Group();
      const sack = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 12, 8),
        this.mats.flat(0x9a7a4a, { roughness: 0.9 }),
      );
      sack.scale.set(1.1, 0.85, 0.9);
      const tie = new THREE.Mesh(
        new THREE.TorusGeometry(0.12, 0.04, 6, 12),
        this.mats.flat(0xc44757),
      );
      tie.position.y = 0.24;
      tie.rotation.x = Math.PI / 2;
      const light = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 8, 6),
        this.mats.own(new THREE.MeshBasicMaterial({ color: 0xffd88d })),
      );
      light.position.y = 0.42;
      group.add(sack, tie, light);
      this.group.add(group);
      this.caches[i] = group;
    }
    return group;
  }

  update(frame: EffectsFrame): void {
    const { dive, diver, camera, time, dt, tick } = frame;
    const still = frame.reducedMotion;
    const d = dive.diver;
    (this.bubbles.material as THREE.PointsMaterial).size = 3 * frame.scale;
    (this.snow.material as THREE.PointsMaterial).size = 1.5 * frame.scale;

    this.bubbleIn -= dt;
    if (diver && this.bubbleIn <= 0) {
      this.bubbleIn = d?.mining ? 0.18 : 0.55;
      for (let i = 0; i < 3; i += 1) {
        this.live.push({ x: diver.x + this.random.next() * 0.2, y: diver.y + 0.5, age: -i * 0.07 });
      }
    }
    const positions = this.bubbles.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = this.live.length - 1; i >= 0; i -= 1) {
      const b = this.live[i]!;
      b.age += dt;
      b.y += dt * 2.1;
      if (b.age > 2.6 || b.y > -0.1 || this.live.length - i > BUBBLES) this.live.splice(i, 1);
    }
    for (let i = 0; i < BUBBLES; i += 1) {
      const b = this.live[i];
      if (b && b.age >= 0) positions.setXYZ(i, b.x + Math.sin(b.age * 7 + i) * 0.09, b.y, 0.4);
      else positions.setXYZ(i, 0, 1000, 0);
    }
    positions.needsUpdate = true;

    // Motes sink slowly and wrap inside the view.
    const snow = this.snow.geometry.getAttribute("position") as THREE.BufferAttribute;
    const wrap = (v: number, size: number) => ((v % size) + size) % size;
    this.seeds.forEach(([sx, sy, sz], i) => {
      const x =
        camera.x - 22 + wrap(sx * 44 - camera.x + (still ? 0 : Math.sin(time * 0.2 + sz * 9)), 44);
      const y =
        camera.y - 13 + wrap(sy * 26 - camera.y - (still ? 0 : time * (0.12 + sz * 0.2)), 26);
      snow.setXYZ(i, x, y > -0.2 ? 1000 : y, sz * 2 - 1);
    });
    snow.needsUpdate = true;

    this.updateStreaks(camera, still ? 0 : time);
    this.updateLine(dive, diver);
    this.updateCaches(dive, camera, time);
    this.updateSounding(dive, tick, time);
    this.updateCracks(dive);
    this.updateHearing(camera, time, frame.listening && diver !== null);

    this.silt.position.set(camera.x, camera.y, 8);
    const fog = d && d.silt > 0 ? Math.min(0.62, d.silt / 400) : 0;
    this.siltMaterial.opacity += (fog - this.siltMaterial.opacity) * Math.min(1, dt * 3);
    this.silt.visible = this.siltMaterial.opacity > 0.01;
  }

  private updateStreaks(camera: THREE.Vector3, time: number): void {
    const streaks = this.streaks.geometry.getAttribute("position") as THREE.BufferAttribute;
    const zones = this.terrain.layout.zones.filter(
      (z) => z.kind === "current" && Math.abs(-z.y0 - camera.y) < 40,
    );
    for (let i = 0; i < STREAKS; i += 1) {
      const zone = zones[i % Math.max(1, zones.length)];
      if (!zone) {
        streaks.setXYZ(i * 2, 0, 1000, 0);
        streaks.setXYZ(i * 2 + 1, 0, 1000, 0);
        continue;
      }
      const width = zone.x1 - zone.x0 + 1;
      const height = zone.y1 - zone.y0 + 1;
      const vx = (zone.vx ?? 0) / 16;
      const vy = -(zone.vy ?? 0) / 16;
      const phase = i * 0.618;
      const x = zone.x0 + ((((phase * width + time * vx) % width) + width) % width);
      const y = -zone.y1 - 1 + ((((phase * 2.7 * height + time * vy) % height) + height) % height);
      const length = Math.hypot(vx, vy) || 1;
      streaks.setXYZ(i * 2, x, y, -0.2);
      streaks.setXYZ(i * 2 + 1, x + (vx / length) * 0.5, y + (vy / length) * 0.5, -0.2);
    }
    streaks.needsUpdate = true;
  }

  private updateLine(dive: DiveState, diver: THREE.Vector3 | null): void {
    const d = dive.diver;
    const knots = d ? [at(0, 0, 0.1), ...d.anchors.map(([x, y]) => at(x, y, 0.1))] : [];
    if (diver) knots.push(diver.clone().setZ(0.1));
    const rope = this.line.geometry.getAttribute("position") as THREE.BufferAttribute;
    let n = 0;
    for (let i = 0; i + 1 < knots.length && n + 12 <= rope.count; i += 1) {
      const a = knots[i]!;
      const b = knots[i + 1]!;
      const sag = Math.min(1.4, a.distanceTo(b) * 0.06);
      for (let k = 0; k < 12; k += 1) {
        const t = k / 11;
        rope.setXYZ(
          n,
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag,
          0.1,
        );
        n += 1;
      }
    }
    this.line.geometry.setDrawRange(0, n);
    rope.needsUpdate = true;

    const set = d?.anchors ?? [];
    set.forEach(([x, y], i) => this.anchor(i).position.copy(at(x, y, 0.15)));
    this.anchors.forEach((g, i) => (g.visible = i < set.length));
  }

  private updateCaches(dive: DiveState, camera: THREE.Vector3, time: number): void {
    const visible = dive.caches.filter(
      (c) => Math.abs(c.x - camera.x) < 26 && Math.abs(-c.y - camera.y) < 18,
    );
    visible.forEach((c, i) => {
      const group = this.cache(i);
      group.position.copy(at(c.x, c.y, 0.3));
      group.children[2]!.visible = time % 1.2 < 0.7;
      group.visible = true;
    });
    for (let i = visible.length; i < this.caches.length; i += 1) this.caches[i]!.visible = false;
  }

  private updateHearing(camera: THREE.Vector3, time: number, listening: boolean): void {
    const near = listening
      ? this.terrain.layout.schools.filter((s) => Math.hypot(s.x - camera.x, -s.y - camera.y) < 20)
      : [];
    for (let i = 0; i < Math.max(near.length, this.heard.length); i += 1) {
      let ring = this.heard[i];
      if (!ring) {
        ring = new THREE.Mesh(
          new THREE.TorusGeometry(1, 0.03, 6, 40),
          this.mats.own(
            new THREE.MeshBasicMaterial({
              color: 0xa6c680,
              transparent: true,
              opacity: 0.5,
              depthTest: false,
            }),
          ),
        );
        ring.renderOrder = 8;
        this.group.add(ring);
        this.heard[i] = ring;
      }
      const school = near[i];
      ring.visible = school !== undefined;
      if (!school) continue;
      ring.position.copy(at(school.x, school.y, 1));
      ring.scale.setScalar(0.8 + ((time * 0.8 + i * 0.3) % 1) * 1.4);
    }
  }

  private updateSounding(dive: DiveState, tick: number, time: number): void {
    const d = dive.diver;
    const cells = d && tick < d.sounded.until ? d.sounded.cells : [];
    for (let i = 0; i < Math.max(cells.length, this.marks.length); i += 1) {
      let mark = this.marks[i];
      const cell = cells[i];
      if (!mark) {
        mark = new THREE.Mesh(
          new THREE.TorusGeometry(0.42, 0.03, 6, 24),
          this.mats.own(
            new THREE.MeshBasicMaterial({ color: 0x73e0d4, transparent: true, depthTest: false }),
          ),
        );
        mark.renderOrder = 8;
        this.group.add(mark);
        this.marks[i] = mark;
      }
      mark.visible = cell !== undefined;
      if (!cell) continue;
      mark.position.copy(at(cell[0], cell[1], FRONT + 0.2));
      mark.scale.setScalar(0.85 + 0.2 * Math.sin(time * 5 + i));
    }
  }

  /** Lines spreading from the middle of the cell show how far a cut has gone. */
  private updateCracks(dive: DiveState): void {
    const job = dive.diver?.mining;
    this.cracks.visible = Boolean(job);
    if (!job) return;
    const centre = at(job.x, job.y, FRONT + 0.25);
    const ratio = job.progress / job.total;
    const spots = this.cracks.geometry.getAttribute("position") as THREE.BufferAttribute;
    const count = 2 + Math.floor(ratio * 10);
    for (let i = 0; i < 12; i += 1) {
      const a = i * 2.399;
      const length = i < count ? 0.18 + ratio * 0.34 : 0;
      spots.setXYZ(i * 2, centre.x, centre.y, centre.z);
      spots.setXYZ(
        i * 2 + 1,
        centre.x + Math.cos(a) * length,
        centre.y + Math.sin(a) * length,
        centre.z,
      );
    }
    spots.needsUpdate = true;
  }
}

/** Sub-pixel positions to world units. */
export const toWorld = (x: number, y: number, z = 0) =>
  new THREE.Vector3(x / TILE_SUB, -y / TILE_SUB, z);
