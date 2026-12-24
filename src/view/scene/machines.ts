/**
 * The parts of the station that change: machines, the bulkhead door, cables and pipes, loose water,
 * stale air haze and build marks. It reads the station and never writes to it.
 */
import * as THREE from "three";
import { DECK } from "../../content/deck";
import { DOORS, DUCTS, ROOMS, TIDE_MOUNT } from "../../content/station";
import type { Medium } from "../../content/utilities";
import { GAS, SPECIES } from "../../sim/atmosphere/gas";
import { NEIGHBOURS, OPPOSITE, shapeSides, SIDE } from "../../sim/networks/sides";
import {
  BANK_CAPACITY,
  footprint,
  type Device,
  type Segment,
  type StationState,
} from "../../sim/station/state";
import { disposeGeometries, StaticBatch, weld } from "../geo";
import type { Materials } from "../materials";
import { Kit } from "../models/kit";
import type { Mark, Overlay, Trace } from "../marks";
import { BACK_Z, FRONT_Z } from "../models/structure";

const OVERLAY_MEDIA: Record<Overlay, readonly Medium[]> = {
  off: [],
  air: [],
  power: ["bus"],
  water: ["fresh", "drain"],
  signal: ["signal"],
};

export interface MachinesFrame {
  station: StationState;
  overlay: Overlay;
  marks: readonly Mark[];
  trace: Trace | null;
  dt: number;
  time: number;
  reducedMotion: boolean;
}

const MEDIUM_STYLE: Record<Medium, { colour: number; size: number; z: number; glow: number }> = {
  bus: { colour: 0xc8863c, size: 0.1, z: BACK_Z + 0.14, glow: 0xffb24a },
  signal: { colour: 0x4f8360, size: 0.07, z: BACK_Z + 0.22, glow: 0x8ce06a },
  fresh: { colour: 0x3f8c96, size: 0.18, z: BACK_Z + 0.34, glow: 0x73e0d4 },
  drain: { colour: 0x6a655e, size: 0.2, z: BACK_Z + 0.46, glow: 0xb9b5a1 },
};
/** Pipes and cables in a floor run across the face of the beam. */
const FLOOR_Z = FRONT_Z + 0.06;
const FLOOR_ROWS = new Set(ROOMS.flatMap((r) => [r.floorRow, r.y0 - 1]));

const DARK = new THREE.Color(0x2b343c);
const GOOD = new THREE.Color(0x8ce06a);
const LOW = new THREE.Color(0xff6b7a);
/** Murk the colour of bilge gas. */
const HAZE = 0x858c42;
const approach = (current: number, goal: number, rate: number, dt: number) =>
  current + (goal - current) * Math.min(1, rate * dt);

/** How a built machine keeps up with its device. */
type Update = (device: Device, frame: MachinesFrame) => void;

const centreOf = (s: { x: number; y: number }) => ({ x: s.x + 0.5, y: -(s.y + 0.5) });

export class Machines {
  readonly root = new THREE.Group();
  private readonly updates = new Map<string, Update>();
  private deviceGroup = new THREE.Group();
  private deviceKey = "";
  private segmentGroup = new THREE.Group();
  private overlayGroup = new THREE.Group();
  private segmentKey = "";
  private overlayKey = "";
  private readonly water: THREE.InstancedMesh;
  private readonly doors = new Map<string, { slab: THREE.Group; open: number }>();
  private readonly haze: { material: THREE.ShaderMaterial; density: number }[] = [];
  private readonly lever = new THREE.Group();
  private readonly drips: THREE.Mesh[] = [];
  private readonly sparks: THREE.Mesh[] = [];
  private readonly markGroup = new THREE.Group();
  private readonly shared: {
    lit: THREE.Material;
    dim: THREE.Material;
    /** Unlit, coloured per instance. */
    indicator: THREE.Material;
    bad: THREE.Material;
    spark: THREE.Material;
    drip: THREE.Material;
    marks: Record<Mark["tone"], THREE.Material>;
    overlay: Record<Medium, THREE.Material>;
    fault: THREE.Material;
    path: THREE.Material;
  };

  constructor(private readonly mats: Materials) {
    const unlit = (colour: number, opacity = 1) =>
      mats.own(
        new THREE.MeshBasicMaterial({
          color: colour,
          transparent: opacity < 1,
          opacity,
          depthTest: false,
          depthWrite: false,
        }),
      );
    this.shared = {
      lit: mats.own(
        new THREE.MeshStandardMaterial({
          color: 0xd8f0c8,
          emissive: 0x6fcf6a,
          emissiveIntensity: 1.6,
        }),
      ),
      dim: mats.flat(0x2b343c),
      indicator: mats.own(new THREE.MeshBasicMaterial({ toneMapped: false })),
      bad: mats.own(
        new THREE.MeshStandardMaterial({
          color: 0xf0b0a8,
          emissive: 0xc44757,
          emissiveIntensity: 1.4,
        }),
      ),
      spark: unlit(0xffd36a),
      drip: mats.own(
        new THREE.MeshStandardMaterial({
          color: 0x9fd8ea,
          transparent: true,
          opacity: 0.85,
          roughness: 0.1,
        }),
      ),
      marks: {
        good: unlit(0x73e0d4, 0.45),
        bad: unlit(0xc44757, 0.55),
        queued: unlit(0xf7bf4e, 0.3),
      },
      overlay: {
        bus: unlit(MEDIUM_STYLE.bus.glow),
        signal: unlit(MEDIUM_STYLE.signal.glow),
        fresh: unlit(MEDIUM_STYLE.fresh.glow),
        drain: unlit(MEDIUM_STYLE.drain.glow),
      },
      fault: unlit(0xff5a5a),
      path: unlit(0xffe08a, 0.85),
    };

    this.water = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      mats.own(
        new THREE.MeshStandardMaterial({
          color: 0x3b7fa0,
          transparent: true,
          opacity: 0.62,
          roughness: 0.08,
          metalness: 0.4,
          depthWrite: false,
        }),
      ),
      ROOMS.reduce((n, r) => n + (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1), 0),
    );
    this.water.frustumCulled = false;
    this.water.count = 0;

    this.root.add(this.segmentGroup, this.overlayGroup, this.water, this.markGroup, this.lever);
    this.buildBulkhead();
    this.buildHaze();
    this.buildLever();
    this.buildMount();
  }

  /** The empty bracket at the landing's end where a tide wheel can hang. */
  private buildMount(): void {
    const steel = this.mats.flat(0x394a55, { roughness: 0.5, metalness: 0.6 });
    const centre = { x: TIDE_MOUNT.x + 1.5, y: -(TIDE_MOUNT.y + 1.5) };
    const bar = (w: number, h: number, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.18), steel);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      this.root.add(mesh);
    };
    bar(3.4, 0.18, centre.x - 0.2, centre.y, -1.9);
    bar(0.18, 1.7, centre.x - 1.9, centre.y - 0.75, -1.9);
    bar(0.6, 0.6, centre.x, centre.y, -1.85);
  }

  private buildBulkhead(): void {
    const batch = new StaticBatch(this.mats.tinted);
    const kit = new Kit(this.mats, batch);
    for (const door of DOORS) {
      const x = door.column;
      const floor = -door.floorRow;
      const top = floor + 2;
      // The wall above the door, seen nearly edge on, with a hazard lintel.
      kit.tile(
        [0.42, 4.45, 3.1],
        "corrugated",
        { x, y: top + 2.22, z: (BACK_Z + 0.1) / 2 },
        {
          metalness: 0.45,
          roughness: 0.55,
        },
      );
      kit.tile([0.56, 0.3, 3.2], "hazard", { x, y: top + 0.15, z: (BACK_Z + 0.1) / 2 });
      for (const z of [BACK_Z + 0.15, 0.2]) {
        kit.box([0.5, 2, 0.18], kit.steel(0x394a55), { x, y: floor + 1, z });
      }
      kit.card(
        2.5,
        0.56,
        "baySign",
        { x: x + 2.4, y: floor + 4.3, z: BACK_Z + 0.08 },
        { emissive: 0x222222 },
      );

      const slab = new THREE.Group();
      slab.position.set(x, floor, 0);
      const paint = this.mats.surface("lockerDoor", { roughness: 0.5, metalness: 0.4 });
      kit.part(new THREE.BoxGeometry(0.3, 1.96, 1.5), paint, slab, 0, 0.98, -0.7);
      kit.part(
        new THREE.CylinderGeometry(0.22, 0.22, 0.34, 14),
        kit.steel(0x9aa3a8),
        slab,
        0,
        1.35,
        -0.2,
      ).rotation.z = Math.PI / 2;
      this.doors.set(door.id, { slab, open: 0 });
      this.root.add(slab);
    }
    this.root.add(batch.build());
  }

  private buildHaze(): void {
    for (const room of ROOMS) {
      const material = this.mats.own(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: {
            density: { value: 0 },
            time: { value: 0 },
            tint: { value: new THREE.Color(HAZE) },
          },
          vertexShader: `varying vec2 vPos; void main() { vPos = (modelMatrix * vec4(position, 1.0)).xy; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
          fragmentShader: `uniform float density; uniform float time; uniform vec3 tint; varying vec2 vPos;
            float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
            float noise(vec2 p) {
              vec2 i = floor(p), f = fract(p);
              f = f * f * (3.0 - 2.0 * f);
              return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                         mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
            }
            void main() {
              vec2 p = vPos * 0.55 + vec2(time * 0.12, time * 0.03);
              float n = noise(p) * 0.65 + noise(p * 2.3 - time * 0.1) * 0.35;
              gl_FragColor = vec4(tint, density * (0.45 + n * 0.75));
            }`,
        }),
      );
      const width = room.x1 - room.x0 + 1;
      const height = room.y1 - room.y0 + 1;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
      plane.position.set(room.x0 + width / 2, -(room.y0 + height / 2), 0.45);
      plane.renderOrder = 4;
      this.root.add(plane);
      this.haze.push({ material, density: 0 });
    }
  }

  private buildLever(): void {
    const batch = new StaticBatch(this.mats.tinted);
    const kit = new Kit(this.mats, batch);
    const floor = -30;
    kit.box([0.6, 0.8, 0.1], kit.steel(0x73808a), { x: 59.5, y: floor + 1.3, z: BACK_Z + 0.08 });
    kit.card(0.9, 0.45, "hazard", { x: 59.5, y: floor + 1.95, z: BACK_Z + 0.09 });
    this.root.add(batch.build());
    this.lever.position.set(59.5, floor + 1.3, BACK_Z + 0.22);
    kit.part(
      new THREE.BoxGeometry(0.12, 0.55, 0.1),
      kit.paint(0x73e0d4),
      this.lever,
      0,
      0.22,
      0.04,
    );
    kit.part(new THREE.SphereGeometry(0.12, 8, 6), kit.paint(0x73e0d4), this.lever, 0, 0.5, 0.05);
  }

  // ---------------------------------------------------------------- devices

  /** Static parts go into the shared batch; moving parts into the group. */
  private build(device: Device, kit: Kit, group: THREE.Group): Update {
    const cx = device.x + device.w / 2;
    const base = -(device.y + device.h);

    if (device.kind === "bank") {
      kit.tile(
        [1.85, 1.85, 0.9],
        "corrugated",
        { x: cx, y: base + 0.92, z: -2.45 },
        { colour: 0x6f8f80 },
      );
      kit.box([1.6, 1.5, 0.08], kit.paint(0x203d3b), { x: cx, y: base + 0.9, z: -1.96 });
      kit.box([0.5, 0.14, 0.3], kit.steel(0xc8863c), { x: cx - 0.4, y: base + 1.9, z: -2.4 });
      kit.box([0.5, 0.14, 0.3], kit.steel(0xc8863c), { x: cx + 0.4, y: base + 1.9, z: -2.4 });
      const lamps = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.2, 0.28, 0.08),
        this.shared.indicator,
        5,
      );
      const place = new THREE.Matrix4();
      for (let i = 0; i < 5; i += 1) {
        lamps.setMatrixAt(i, place.makeTranslation(cx - 0.52 + i * 0.26, base + 1.35, -1.9));
        lamps.setColorAt(i, DARK);
      }
      group.add(lamps);
      return (d) => {
        if (d.kind !== "bank") return;
        const filled = Math.ceil((d.charge / BANK_CAPACITY) * 5);
        const colour = filled <= 1 ? LOW : GOOD;
        for (let i = 0; i < 5; i += 1) lamps.setColorAt(i, i < filled ? colour : DARK);
        lamps.instanceColor!.needsUpdate = true;
      };
    }
    if (device.kind === "dynamo") {
      const frame = kit.steel(0x394a55);
      kit.box([1.8, 0.14, 0.9], frame, { x: cx, y: base + 0.08, z: -2.1 });
      kit.rod([cx - 0.7, base + 0.1, -2.1], [cx + 0.25, base + 1.05, -2.1], 0.07, frame);
      kit.rod([cx + 0.25, base + 0.1, -2.1], [cx + 0.25, base + 1.05, -2.1], 0.07, frame);
      kit.box([0.5, 0.1, 0.34], kit.paint(0x8a5a3a), { x: cx - 0.55, y: base + 0.95, z: -2.1 });
      kit.box([0.55, 0.45, 0.6], kit.paint(0x2f6f6a), { x: cx + 0.6, y: base + 0.4, z: -2.2 });
      const wheel = new THREE.Group();
      wheel.position.set(cx + 0.25, base + 1.05, -1.75);
      kit.part(new THREE.TorusGeometry(0.62, 0.07, 6, 22), kit.steel(0x9aa3a8), wheel);
      for (let i = 0; i < 4; i += 1) {
        const spoke = kit.part(new THREE.BoxGeometry(1.2, 0.06, 0.05), kit.steel(), wheel);
        spoke.rotation.z = (i / 4) * Math.PI;
      }
      kit.part(new THREE.BoxGeometry(0.16, 0.08, 0.3), kit.paint(0xc44757), wheel, 0.32, 0, 0.14);
      weld(wheel);
      group.add(wheel);
      return (d, frame) => {
        if (d.kind === "dynamo" && (d.pedalled || d.assisted)) wheel.rotation.z -= frame.dt * 7;
      };
    }
    if (device.kind === "fan") {
      kit.tile(
        [1.95, 1.95, 0.55],
        "corrugated",
        { x: cx, y: base + 0.98, z: -2.62 },
        { colour: 0x7a8a93 },
      );
      kit.cylinder(
        0.86,
        0.86,
        0.5,
        kit.paint(0x17212b),
        { x: cx, y: base + 1, z: -2.35, rx: Math.PI / 2 },
        20,
      );
      const ring = kit.part(
        new THREE.TorusGeometry(0.86, 0.09, 8, 24),
        kit.steel(0x9aa3a8),
        group,
        cx,
        base + 1,
        -2.06,
      );
      // The duct to the louvre in the outer wall.
      const out = ductSide(device);
      kit.cylinder(0.3, 0.3, 0.7, kit.steel(0x73808a), {
        x: cx + out * 1.15,
        y: base + 0.9,
        z: -2.5,
        rz: Math.PI / 2,
      });
      const rotor = new THREE.Group();
      rotor.position.set(cx, base + 1, -2.04);
      for (let i = 0; i < 5; i += 1) {
        const angle = (i / 5) * Math.PI * 2;
        const blade = kit.part(
          new THREE.BoxGeometry(0.62, 0.3, 0.05),
          kit.steel(0xb9b5a1),
          rotor,
          Math.cos(angle) * 0.42,
          Math.sin(angle) * 0.42,
          0,
        );
        blade.rotation.set(0.45, 0, angle, "ZYX");
      }
      kit.part(new THREE.SphereGeometry(0.17, 10, 8), kit.paint(0xc8863c), rotor, 0, 0, 0.08);
      weld(rotor);
      group.add(rotor);
      // The arrow says which way the air goes.
      const arrow = kit.part(
        new THREE.ConeGeometry(0.2, 0.42, 3),
        kit.paint(0xf7bf4e),
        group,
        cx,
        base + 2.22,
        -2.3,
      );
      const lamp = kit.part(
        new THREE.SphereGeometry(0.11, 8, 6),
        this.shared.dim,
        group,
        cx + 0.72,
        base + 1.78,
        -2.02,
      );
      const flow = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.22, 0.035, 0.02),
        this.shared.drip,
        10,
      );
      flow.frustumCulled = false;
      group.add(flow);
      const streak = new THREE.Matrix4();
      let spin = 0;
      return (d, frame) => {
        if (d.kind !== "fan") return;
        spin = approach(spin, d.powered ? 14 : 0, 3, frame.dt);
        rotor.rotation.z -= frame.dt * spin;
        const east = d.direction === "east" ? 1 : -1;
        arrow.rotation.z = east > 0 ? -Math.PI / 2 : Math.PI / 2;
        lamp.material = d.powered ? this.shared.lit : this.shared.bad;
        ring.material = d.powered ? this.mats.flat(0x73e0d4) : kit.steel(0x9aa3a8);
        flow.visible = d.powered && !frame.reducedMotion;
        for (let i = 0; i < 10; i += 1) {
          const along = (frame.time * 1.4 + i * 0.37) % 1;
          const x = cx + east * (1.1 + along * 3.2);
          flow.setMatrixAt(i, streak.makeTranslation(x, base + 0.35 + (i % 5) * 0.34, -1.4));
        }
        flow.instanceMatrix.needsUpdate = true;
      };
    }
    if (device.kind === "lamp") return () => {};
    if (device.kind === "gauge") {
      const y = -(device.y + 0.5);
      kit.box([1.05, 1.05, 0.14], kit.steel(0x394a55), { x: cx, y, z: BACK_Z + 0.1 });
      kit.card(0.92, 0.92, "clockFace", { x: cx, y, z: BACK_Z + 0.19 }, { emissive: 0x333333 });
      const needle = new THREE.Group();
      needle.position.set(cx, y, BACK_Z + 0.24);
      kit.part(new THREE.BoxGeometry(0.06, 0.38, 0.02), kit.paint(0xc44757), needle, 0, 0.16, 0);
      group.add(needle);
      const lamp = kit.part(
        new THREE.SphereGeometry(0.1, 8, 6),
        this.shared.lit,
        group,
        cx + 0.68,
        y + 0.3,
        BACK_Z + 0.2,
      );
      return (d, frame) => {
        if (d.kind !== "gauge") return;
        // The dial runs from no oxygen at the left to a quarter at the right.
        const turn = 2.3 - Math.min(1, d.reading.oxygen / 250) * 4.6;
        needle.rotation.z = approach(needle.rotation.z, turn, 4, frame.dt);
        const poor = d.reading.oxygen < 190 || d.reading.trace > 10;
        lamp.material = poor ? this.shared.bad : this.shared.lit;
      };
    }
    if (device.kind === "tank" && device.role === "source") {
      const y = base + device.h / 2;
      kit.cylinder(0.82, 0.82, device.h - 0.3, kit.paint(0x2f6f6a), { x: cx, y, z: -2.2 }, 18);
      for (const dy of [-0.9, 0, 0.9]) {
        kit.cylinder(0.86, 0.86, 0.08, kit.steel(0x394a55), { x: cx, y: y + dy, z: -2.2 }, 18);
      }
      kit.box([0.26, 2.1, 0.06], kit.paint(0x17212b), { x: cx, y, z: -1.36 });
      const level = kit.part(
        new THREE.BoxGeometry(0.16, 2, 0.05),
        this.shared.drip,
        group,
        cx,
        y,
        -1.31,
      );
      return (d) => {
        if (d.kind !== "tank") return;
        const full = Math.max(0.02, d.amount / d.capacity);
        level.scale.y = full;
        level.position.y = y - 1 + full;
      };
    }
    if (device.kind === "tank") {
      const porcelain = kit.paint(0xf4ebd0);
      for (const dx of [-0.75, 0.75])
        kit.box([0.12, 0.95, 0.12], kit.steel(), { x: cx + dx, y: base + 0.48, z: -2.1 });
      kit.box([1.8, 0.14, 0.9], porcelain, { x: cx, y: base + 0.96, z: -2.15 });
      kit.box([1.8, 0.5, 0.1], porcelain, { x: cx, y: base + 1.22, z: -1.72 });
      kit.box([0.1, 0.5, 0.9], porcelain, { x: cx - 0.85, y: base + 1.22, z: -2.15 });
      kit.box([0.1, 0.5, 0.9], porcelain, { x: cx + 0.85, y: base + 1.22, z: -2.15 });
      kit.rod(
        [cx - 0.5, base + 1.3, -2.5],
        [cx - 0.5, base + 1.85, -2.5],
        0.05,
        kit.steel(0xb9b5a1),
      );
      kit.rod(
        [cx - 0.5, base + 1.85, -2.5],
        [cx - 0.1, base + 1.85, -2.2],
        0.05,
        kit.steel(0xb9b5a1),
      );
      const fill = kit.part(
        new THREE.BoxGeometry(1.6, 0.36, 0.7),
        this.shared.drip,
        group,
        cx,
        base + 1.2,
        -2.12,
      );
      return (d) => {
        if (d.kind !== "tank") return;
        const full = d.amount / d.capacity;
        fill.visible = full > 0.02;
        fill.scale.y = Math.max(0.05, full);
        fill.position.y = base + 1.03 + 0.18 * full;
      };
    }
    if (device.kind === "grate") {
      kit.tile([0.9, 0.08, 1.2], "grate", { x: cx, y: base + 0.05, z: -1.5 }, { alphaTest: 0.5 });
      kit.box([1.0, 0.05, 1.3], kit.paint(0x0d141c), { x: cx, y: base + 0.02, z: -1.5 });
      return () => {};
    }
    if (device.kind === "outfall") {
      const y = -(device.y + 0.5);
      kit.cylinder(0.16, 0.16, 1.1, kit.steel(0x394a55), {
        x: cx - 0.1,
        y,
        z: 0.4,
        rz: Math.PI / 2,
      });
      kit.cylinder(0.2, 0.2, 0.12, kit.steel(0x73808a), {
        x: cx + 0.45,
        y,
        z: 0.4,
        rz: Math.PI / 2,
      });
      return () => {};
    }
    if (device.kind === "kiln") {
      const brick = kit.paint(0x8a4a38);
      kit.box([2.6, 1.7, 1.1], brick, { x: cx, y: base + 0.86, z: -2.1 });
      for (let row = 0; row < 5; row += 1) {
        kit.box([2.64, 0.05, 1.14], kit.paint(0x522e32), {
          x: cx,
          y: base + 0.25 + row * 0.33,
          z: -2.1,
        });
      }
      kit.cylinder(1.1, 1.3, 0.55, brick, { x: cx, y: base + 1.98, z: -2.1 });
      kit.cylinder(0.24, 0.3, 1.1, kit.steel(0x394a55), { x: cx + 0.7, y: base + 2.7, z: -2.3 });
      kit.cylinder(0.34, 0.34, 0.12, kit.steel(0x73808a), { x: cx + 0.7, y: base + 3.28, z: -2.3 });
      kit.box([1.04, 0.86, 0.06], kit.steel(0x2b343c), { x: cx - 0.2, y: base + 0.72, z: -1.54 });
      const mouth = this.mats.own(
        new THREE.MeshStandardMaterial({
          color: 0x1a0c08,
          emissive: 0xff7a2a,
          emissiveIntensity: 0,
        }),
      );
      const fire = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.62, 0.04), mouth);
      fire.position.set(cx - 0.2, base + 0.72, -1.49);
      group.add(fire);
      return (d, frame) => {
        if (d.kind !== "kiln") return;
        const flicker = frame.reducedMotion ? 0 : Math.sin(frame.time * 13) * 0.25;
        mouth.emissiveIntensity = approach(
          mouth.emissiveIntensity,
          d.powered ? 2.6 + flicker : 0,
          6,
          frame.dt,
        );
      };
    }
    if (device.kind === "precision") {
      const wood = kit.paint(0x6e4a32);
      kit.box([2.85, 0.12, 0.8], wood, { x: cx, y: base + 0.95, z: -2.1 });
      for (const dx of [-1.3, 0, 1.3])
        kit.box([0.12, 0.9, 0.6], wood, { x: cx + dx, y: base + 0.46, z: -2.15 });
      kit.box([0.34, 0.26, 0.3], kit.steel(0x394a55), { x: cx - 0.6, y: base + 1.14, z: -2 });
      kit.rod([cx + 0.6, base + 1, -2.3], [cx + 0.55, base + 1.75, -2.2], 0.04, kit.steel());
      kit.rod([cx + 0.55, base + 1.75, -2.2], [cx + 0.1, base + 1.65, -2], 0.04, kit.steel());
      kit.cylinder(0.22, 0.22, 0.05, kit.steel(0xc9a24a), {
        x: cx + 0.08,
        y: base + 1.55,
        z: -1.98,
      });
      for (let i = 0; i < 4; i += 1) {
        kit.box([0.07, 0.3, 0.05], kit.steel(0x9aa3a8), {
          x: cx - 0.2 + i * 0.16,
          y: base + 1.55,
          z: -2.4,
          rz: (i - 1.5) * 0.12,
        });
      }
      const lens = this.mats.own(
        new THREE.MeshStandardMaterial({
          color: 0xbfe8ff,
          emissive: 0xfff1cc,
          emissiveIntensity: 0,
        }),
      );
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 20), lens);
      glass.position.set(cx + 0.08, base + 1.52, -1.98);
      group.add(glass);
      return (d, frame) => {
        if (d.kind === "precision") {
          lens.emissiveIntensity = approach(lens.emissiveIntensity, d.powered ? 2 : 0, 8, frame.dt);
        }
      };
    }
    if (device.kind === "tide") {
      const hub: [number, number] = [cx, base + 1.5];
      const wheel = new THREE.Group();
      wheel.position.set(hub[0], hub[1], -1.3);
      kit.part(new THREE.TorusGeometry(1.35, 0.09, 8, 36), kit.steel(0x6f8f80), wheel);
      kit.part(new THREE.TorusGeometry(0.5, 0.06, 8, 24), kit.steel(0x73808a), wheel);
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        const spoke = kit.part(new THREE.BoxGeometry(2.6, 0.07, 0.06), kit.steel(0x394a55), wheel);
        spoke.rotation.z = a;
        const paddle = kit.part(
          new THREE.BoxGeometry(0.3, 0.46, 0.5),
          kit.paint(0xa9523c),
          wheel,
          Math.cos(a) * 1.42,
          Math.sin(a) * 1.42,
          0,
        );
        paddle.rotation.z = a;
      }
      weld(wheel);
      group.add(wheel);
      kit.cylinder(0.2, 0.2, 0.6, kit.steel(0xc8863c), {
        x: hub[0],
        y: hub[1],
        z: -1.6,
        rx: Math.PI / 2,
      });
      return (d, frame) => {
        if (d.kind === "tide" && d.turning && !frame.reducedMotion)
          wheel.rotation.z -= frame.dt * 0.9;
      };
    }
    // The vent: louvres in the floor that lift when it is open.
    kit.box([1.0, 0.04, 1.2], kit.paint(0x0d141c), { x: cx, y: base + 0.02, z: -1.5 });
    const louvres = Array.from({ length: 4 }, (_, i) => {
      const pivot = new THREE.Group();
      pivot.position.set(cx - 0.36 + i * 0.24, base + 0.07, -1.5);
      kit.part(new THREE.BoxGeometry(0.2, 0.04, 1.1), kit.steel(0x9aa3a8), pivot, 0.05, 0, 0);
      group.add(pivot);
      return pivot;
    });
    return (d, frame) => {
      if (d.kind !== "vent") return;
      for (const louvre of louvres) {
        louvre.rotation.z = approach(louvre.rotation.z, d.open ? 0.9 : 0, 10, frame.dt);
      }
      this.lever.rotation.z = approach(this.lever.rotation.z, d.open ? 0 : 2.4, 12, frame.dt);
    };
  }

  private syncDevices(frame: MachinesFrame): void {
    const { devices } = frame.station;
    const key = devices.map((d) => d.id).join();
    if (key !== this.deviceKey) {
      this.deviceKey = key;
      this.deviceGroup.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose();
      });
      disposeGeometries(this.deviceGroup);
      this.root.remove(this.deviceGroup);
      this.updates.clear();
      this.deviceGroup = new THREE.Group();
      const batch = new StaticBatch(this.mats.tinted);
      const kit = new Kit(this.mats, batch);
      for (const device of devices) {
        this.updates.set(device.id, this.build(device, kit, this.deviceGroup));
      }
      this.deviceGroup.add(batch.build());
      this.root.add(this.deviceGroup);
    }
    for (const device of devices) this.updates.get(device.id)!(device, frame);
  }

  // ---------------------------------------------------------------- utilities

  /** Boxes from the middle of a cell out to each socket. */
  private addSegment(
    batch: StaticBatch,
    s: Segment,
    material: THREE.Material,
    size: number,
    z: number,
    broken: boolean,
  ): void {
    const { x, y } = centreOf(s);
    const sides = shapeSides(s.shape, s.rotation);
    const inner = broken ? 0.2 : 0;
    const reach = 0.5 - inner;
    const at = inner + reach / 2;
    for (const [side, dx, dy] of [
      [SIDE.N, 0, 1],
      [SIDE.E, 1, 0],
      [SIDE.S, 0, -1],
      [SIDE.W, -1, 0],
    ] as const) {
      if (!(sides & side)) continue;
      batch.add(new THREE.BoxGeometry(dx ? reach : size, dy ? reach : size, size), material, {
        x: x + dx * at,
        y: y + dy * at,
        z,
      });
    }
    if (!broken)
      batch.add(new THREE.BoxGeometry(size * 1.5, size * 1.5, size * 1.2), material, { x, y, z });
    if (s.shape === "cutoff") {
      batch.add(
        new THREE.TorusGeometry(0.2, 0.045, 6, 14),
        s.state === "closed" ? this.shared.bad : this.mats.flat(0xf4ebd0),
        { x, y: y + 0.02, z: z + 0.14 },
      );
      batch.add(new THREE.BoxGeometry(0.34, 0.05, 0.05), this.mats.flat(0x17212b), {
        x,
        y: y + 0.02,
        z: z + 0.14,
        rz: s.state === "closed" ? Math.PI / 2 : 0,
      });
    }
  }

  private zFor(s: Segment): number {
    return FLOOR_ROWS.has(s.y)
      ? FLOOR_Z + MEDIUM_STYLE[s.medium].z * 0.02
      : MEDIUM_STYLE[s.medium].z;
  }

  /** A small red cap on every socket that leads nowhere. */
  private addCaps(batch: StaticBatch, station: StationState): void {
    const cap = this.mats.flat(0xc44757, { roughness: 0.6 });
    const at = new Map(station.segments.map((s) => [`${s.medium}:${s.x},${s.y}`, s]));
    const machines = new Set(
      station.devices.flatMap((d) => footprint(d).map(([x, y]) => `${x},${y}`)),
    );
    for (const s of station.segments) {
      if (machines.has(`${s.x},${s.y}`)) continue;
      const { x, y } = centreOf(s);
      for (const [side, dx, dy] of NEIGHBOURS) {
        if (!(shapeSides(s.shape, s.rotation) & side)) continue;
        const next = at.get(`${s.medium}:${s.x + dx},${s.y + dy}`);
        const meets = next && shapeSides(next.shape, next.rotation) & OPPOSITE[side]!;
        if (meets || machines.has(`${s.x + dx},${s.y + dy}`)) continue;
        batch.add(new THREE.BoxGeometry(dx ? 0.09 : 0.24, dy ? 0.09 : 0.24, 0.24), cap, {
          x: x + dx * 0.46,
          y: y - dy * 0.46,
          z: this.zFor(s),
        });
      }
    }
  }

  private syncSegments(frame: MachinesFrame): void {
    const { station } = frame;
    const key = `${station.revision}:${station.segments.length}`;
    if (key !== this.segmentKey) {
      this.segmentKey = key;
      disposeGeometries(this.segmentGroup);
      this.root.remove(this.segmentGroup);
      const batch = new StaticBatch(this.mats.tinted);
      for (const s of station.segments) {
        const style = MEDIUM_STYLE[s.medium];
        const material = this.mats.flat(style.colour, { roughness: 0.5, metalness: 0.45 });
        this.addSegment(batch, s, material, style.size, this.zFor(s), s.state === "broken");
      }
      this.addCaps(batch, station);
      this.segmentGroup = batch.build({ cast: false });
      this.root.add(this.segmentGroup);
      this.syncFaults(station);
    }

    const trace = frame.trace ? `${frame.trace.segments.join()}!${frame.trace.faulty}` : "";
    const overlayKey = `${key}:${frame.overlay}:${trace}`;
    if (overlayKey !== this.overlayKey) {
      this.overlayKey = overlayKey;
      disposeGeometries(this.overlayGroup);
      this.root.remove(this.overlayGroup);
      const batch = new StaticBatch();
      const media = OVERLAY_MEDIA[frame.overlay];
      const onPath = new Set(frame.trace?.segments);
      for (const s of station.segments) {
        const faulty = s.state !== "intact" || s.leaking;
        if (media.includes(s.medium)) {
          const material = faulty ? this.shared.fault : this.shared.overlay[s.medium];
          this.addSegment(
            batch,
            s,
            material,
            MEDIUM_STYLE[s.medium].size * 0.8,
            this.zFor(s) + 0.05,
            s.state === "broken",
          );
        }
        if (onPath.has(s.id)) {
          const material = s.id === frame.trace!.faulty ? this.shared.fault : this.shared.path;
          this.addSegment(batch, s, material, 0.16, this.zFor(s) + 0.06, s.state === "broken");
        }
      }
      this.overlayGroup = batch.build({ cast: false, receive: false });
      this.overlayGroup.traverse((o) => (o.renderOrder = 20));
      this.root.add(this.overlayGroup);
    }
  }

  /** A spark at every break and a falling drop under every pinhole. */
  private syncFaults(station: StationState): void {
    for (const mesh of [...this.sparks, ...this.drips]) {
      mesh.geometry.dispose();
      this.root.remove(mesh);
    }
    this.sparks.length = 0;
    this.drips.length = 0;
    for (const s of station.segments) {
      const { x, y } = centreOf(s);
      if (s.state === "broken") {
        const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), this.shared.spark);
        spark.position.set(x, y, this.zFor(s) + 0.1);
        spark.renderOrder = 21;
        this.sparks.push(spark);
        this.root.add(spark);
      }
      if (s.leaking) {
        const drop = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), this.shared.drip);
        drop.position.set(x, y, this.zFor(s) + 0.05);
        drop.userData.from = y;
        drop.userData.to = -(s.y + 1);
        this.drips.push(drop);
        this.root.add(drop);
      }
    }
  }

  private updateWater(station: StationState): void {
    const matrix = new THREE.Matrix4();
    const width = DECK.width;
    let count = 0;
    for (const room of ROOMS) {
      for (let y = room.y0; y <= room.y1; y += 1) {
        for (let x = room.x0; x <= room.x1; x += 1) {
          const amount = station.water[y * width + x]!;
          if (amount < 4) continue;
          const height = Math.max(0.05, amount / 1000);
          matrix.makeScale(1, height, 1.7).setPosition(x + 0.5, -(y + 1) + height / 2, -1.35);
          this.water.setMatrixAt(count, matrix);
          count += 1;
        }
      }
    }
    this.water.count = count;
    this.water.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- marks

  private syncMarks(marks: readonly Mark[]): void {
    disposeGeometries(this.markGroup);
    this.markGroup.clear();
    for (const mark of marks) {
      const material = this.shared.marks[mark.tone];
      const cx = mark.x + mark.w / 2;
      const cy = -(mark.y + mark.h / 2);
      const add = (geometry: THREE.BufferGeometry, x: number, y: number, use = material) => {
        const mesh = new THREE.Mesh(geometry, use);
        mesh.position.set(x, y, BACK_Z + 0.5);
        mesh.renderOrder = 25;
        this.markGroup.add(mesh);
      };
      // A frame around the cells.
      add(new THREE.PlaneGeometry(mark.w, 0.08), cx, -mark.y - 0.04);
      add(new THREE.PlaneGeometry(mark.w, 0.08), cx, -(mark.y + mark.h) + 0.04);
      add(new THREE.PlaneGeometry(0.08, mark.h), mark.x + 0.04, cy);
      add(new THREE.PlaneGeometry(0.08, mark.h), mark.x + mark.w - 0.04, cy);
      if (mark.sides !== undefined) {
        for (const [side, dx, dy] of [
          [SIDE.N, 0, 1],
          [SIDE.E, 1, 0],
          [SIDE.S, 0, -1],
          [SIDE.W, -1, 0],
        ] as const) {
          if (mark.sides & side) {
            add(
              new THREE.PlaneGeometry(dx ? 0.5 : 0.18, dy ? 0.5 : 0.18),
              cx + dx * 0.25,
              cy + dy * 0.25,
            );
          }
        }
      }
      if (mark.progress !== undefined && mark.progress > 0) {
        const width = Math.max(0.05, mark.w * mark.progress);
        add(
          new THREE.PlaneGeometry(width, 0.16),
          mark.x + width / 2,
          -mark.y + 0.18,
          this.shared.marks.good,
        );
      }
    }
  }

  update(frame: MachinesFrame): void {
    this.syncDevices(frame);
    this.syncSegments(frame);
    this.updateWater(frame.station);
    this.syncMarks(frame.marks);

    for (const [id, door] of this.doors) {
      door.open = approach(
        door.open,
        frame.station.openings.doors.includes(id) ? 1 : 0,
        10,
        frame.dt,
      );
      door.slab.position.y = -30 + door.open * 1.92;
    }

    // Stale air hangs in a room until it is cleared.
    ROOMS.forEach((_, i) => {
      const haze = this.haze[i]!;
      const total = frame.station.air.total(i) || 1;
      const air = (species: number) => frame.station.air.gas[i * SPECIES + species]! / total;
      const oxygen = air(GAS.oxygen) * 1000;
      const trace = (air(GAS.methane) + air(GAS.sulfide)) * 1000;
      const stale = Math.min(1, Math.max(0, (210 - oxygen) / 80) + trace / 60);
      const survey = frame.overlay === "air";
      haze.density = approach(
        haze.density,
        survey ? 0.28 + stale * 0.22 : stale * 0.2,
        4,
        frame.dt,
      );
      // Surveying: a fit room reads teal, a poor one amber or red. Otherwise it is bilge murk.
      const poor = oxygen < 190 || trace > 10;
      const grade = oxygen < 160 ? 0xc44757 : poor ? 0xd68c40 : 0x3fbfb0;
      (haze.material.uniforms.tint!.value as THREE.Color).set(survey ? grade : HAZE);
      haze.material.uniforms.density!.value = haze.density;
      haze.material.uniforms.time!.value = frame.reducedMotion ? 0 : frame.time;
    });

    const calm = frame.reducedMotion;
    for (const spark of this.sparks) {
      spark.rotation.y = calm ? 0.6 : frame.time * 4;
      spark.scale.setScalar(calm ? 1 : 0.75 + Math.abs(Math.sin(frame.time * 9)) * 0.6);
    }
    this.drips.forEach((drop, i) => {
      const { from, to } = drop.userData as { from: number; to: number };
      const t = calm ? 0.3 : (frame.time * 0.8 + i * 0.4) % 1;
      drop.position.y = from + (to - from) * t * t;
    });
  }
}

/** Which way the fan's duct leaves: toward the wall it draws through, if any. */
function ductSide(device: Device): number {
  return DUCTS.some((d) => d.x === device.x + device.w) ? 1 : -1;
}
