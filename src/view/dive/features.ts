/**
 * Everything built into the sea: finds in the rock, kelp, painted guides, switches, shelters,
 * landmarks, archive traces, vents, counterweights, fish and the gate under the rig.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { getItem, ICON_PALETTE, type ItemId } from "../../content/items";
import { CHUNK, Rock } from "../../content/sea";
import { hashCell } from "../../core/random";
import { liftTop, type SeaEdits, type Terrain, cellAt, depositAt } from "../../sim/dive/terrain";
import type { Journal } from "../../sim/dive/dive";
import { StaticBatch, weld } from "../geo";
import { Kit } from "../models/kit";
import type { Materials } from "../materials";
import { FRONT } from "./terrainMesh";

/** World position of a cell's centre. */
export const at = (x: number, y: number, z = 0) => new THREE.Vector3(x + 0.5, -y - 0.5, z);

const colours = new Map<ItemId, number>();
/** The most used body colour of an item's icon, so finds match the pack. */
export function itemColour(id: ItemId): number {
  let colour = colours.get(id);
  if (colour === undefined) {
    const counts = new Map<string, number>();
    for (const row of getItem(id).icon) {
      for (const char of row) {
        if (char !== "k" && ICON_PALETTE[char]) counts.set(char, (counts.get(char) ?? 0) + 1);
      }
    }
    const best = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Y";
    colour = new THREE.Color(ICON_PALETTE[best]).getHex();
    colours.set(id, colour);
  }
  return colour;
}

export class SwayMaterials {
  readonly time = { value: 0 };
  readonly kelp: THREE.MeshStandardMaterial;

  constructor(mats: Materials) {
    this.kelp = mats.own(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.8,
        side: THREE.DoubleSide,
      }),
    );
    this.kelp.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader =
        `uniform float uTime;\nattribute float aLift;\n${shader.vertexShader}`.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
         float height = aLift + position.y + 0.5;
         transformed.x += sin(uTime * 1.1 + aLift * 0.55 + instanceMatrix[3].x * 0.8) * 0.055 * height;`,
        );
    };
  }
}

/** Finds, kelp and guides inside one chunk. */
export function chunkDecor(
  terrain: Terrain,
  edits: SeaEdits,
  cx: number,
  cy: number,
  sway: SwayMaterials,
  gem: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const water = (x: number, y: number) => cellAt(edits, terrain, x, y) === Rock.water;
  const gems: { matrix: THREE.Matrix4; colour: number }[] = [];
  const strands: { matrix: THREE.Matrix4; colour: number; lift: number }[] = [];
  const dummy = new THREE.Object3D();
  const kelpZones = terrain.layout.zones.filter((z) => z.kind === "kelp");

  for (let y = Math.max(0, cy * CHUNK); y < (cy + 1) * CHUNK; y += 1) {
    for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x += 1) {
      const item = depositAt(edits, terrain, x, y);
      if (item) {
        const colour = itemColour(item);
        const out: [number, number] = water(x, y - 1)
          ? [0, 0.34]
          : water(x, y + 1)
            ? [0, -0.34]
            : water(x - 1, y)
              ? [-0.34, 0]
              : [0.34, 0];
        for (let k = 0; k < 3; k += 1) {
          const r = (n: number) => hashCell(terrain.seed, x * 4 + k, y * 4 + n, 21);
          dummy.position.set(
            x + 0.5 + out[0] * (0.5 + r(1) * 0.5) + (r(2) - 0.5) * 0.4,
            -y - 0.5 + out[1] * (0.5 + r(3) * 0.5) + (r(4) - 0.5) * 0.4,
            FRONT + 0.04 + r(5) * 0.06,
          );
          dummy.rotation.set(r(6) * 3, r(7) * 3, r(8) * 3);
          const size = k === 0 ? 1.15 : 0.6 + r(9) * 0.35;
          dummy.scale.set(size * 0.8, size * 1.35, size * 0.8);
          dummy.updateMatrix();
          gems.push({ matrix: dummy.matrix.clone(), colour });
        }
      }
      if (!water(x, y) || !kelpZones.some((z) => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1))
        continue;
      const roll = hashCell(terrain.seed, x, y, 31);
      const floor = !water(x, y + 1) && roll < 0.8;
      const roof = !water(x, y - 1) && roll > 0.6;
      if (!floor && !roof) continue;
      const length = floor ? 2 + Math.floor(roll * 6) : 1 + Math.floor((1 - roll) * 6);
      for (let k = 0; k < length; k += 1) {
        const row = floor ? y - k : y + k;
        if (!water(x, row)) break;
        const z = -0.55 + hashCell(terrain.seed, x, y, 33) * 0.35;
        dummy.position.set(x + 0.2 + hashCell(terrain.seed, x, y, 32) * 0.6, -row - 0.5, z);
        dummy.rotation.set(0, (hashCell(terrain.seed, x, row, 34) - 0.5) * 1.2, 0);
        dummy.scale.set(floor ? 1 : 0.7, 1, 1);
        dummy.updateMatrix();
        strands.push({
          matrix: dummy.matrix.clone(),
          colour: hashCell(terrain.seed, x, row, 35) < 0.5 ? 0x6f7f2e : 0x8a8a30,
          lift: floor ? k : length - k,
        });
      }
    }
  }

  if (gems.length) {
    const mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.13), gem, gems.length);
    const colour = new THREE.Color();
    gems.forEach((g, i) => {
      mesh.setMatrixAt(i, g.matrix);
      mesh.setColorAt(i, colour.setHex(g.colour));
    });
    group.add(mesh);
  }
  if (strands.length) {
    const leaf = new THREE.PlaneGeometry(0.24, 1.06, 1, 2);
    const lifts = new Float32Array(strands.map((s) => s.lift));
    leaf.setAttribute("aLift", new THREE.InstancedBufferAttribute(lifts, 1));
    const mesh = new THREE.InstancedMesh(leaf, sway.kelp, strands.length);
    const colour = new THREE.Color();
    strands.forEach((s, i) => {
      mesh.setMatrixAt(i, s.matrix);
      mesh.setColorAt(i, colour.setHex(s.colour));
    });
    group.add(mesh);
  }
  return group;
}

type Builder = (kit: Kit, group: THREE.Group, p: THREE.Vector3) => void;

/** One distinctive shape per landmark, so a field can be recognised at a glance. */
const LANDMARKS: Record<string, Builder> = {
  "The tipped time office": (kit, _g, p) => {
    kit.tile([2.6, 1.8, 0.3], "wood", { x: p.x, y: p.y, z: -0.8, rz: 0.18 });
    kit.card(0.9, 0.9, "clockFace", { x: p.x - 0.3, y: p.y + 0.3, z: -0.6, rz: 0.18 });
    kit.box([0.6, 0.9, 0.1], kit.paint(0x1a1410), {
      x: p.x + 0.8,
      y: p.y - 0.3,
      z: -0.62,
      rz: 0.18,
    });
  },
  "The hanging nursery": (kit, _g, p) => {
    for (const dx of [-1.6, 0, 1.6]) {
      kit.rod([p.x + dx, p.y + 2.2, -0.6], [p.x + dx, p.y + 0.3, -0.6], 0.03, kit.steel());
      kit.box([0.8, 0.45, 0.45], kit.paint(0x9a7a4a), {
        x: p.x + dx,
        y: p.y,
        z: -0.6,
        rz: dx * 0.08,
      });
      kit.box([0.7, 0.12, 0.4], kit.paint(0xd8d2bd), { x: p.x + dx, y: p.y + 0.2, z: -0.55 });
    }
  },
  "The apprentice test wall": (kit, _g, p) => {
    kit.tile([3.4, 2.2, 0.2], "hullPaint", { x: p.x, y: p.y, z: -0.85 });
    for (let i = 0; i < 5; i += 1) {
      kit.box([0.08, 1.7, 0.05], kit.paint(0xe0a060), {
        x: p.x - 1.2 + i * 0.6,
        y: p.y,
        z: -0.72,
        rz: (i - 2) * 0.09,
      });
    }
  },
  "The dead letter desk": (kit, _g, p) => {
    kit.box([2.4, 0.15, 0.7], kit.paint(0x6e4a32), { x: p.x, y: p.y - 0.3, z: -0.6 });
    for (const dx of [-1, 1])
      kit.box([0.14, 0.8, 0.14], kit.paint(0x4a3222), { x: p.x + dx, y: p.y - 0.75, z: -0.6 });
    for (let i = 0; i < 12; i += 1) {
      kit.box([0.34, 0.26, 0.3], kit.paint(0x7a5536), {
        x: p.x - 1 + (i % 6) * 0.4,
        y: p.y + 0.35 + Math.floor(i / 6) * 0.32,
        z: -0.85,
      });
      kit.box([0.2, 0.16, 0.06], kit.paint(0xf4ebd0), {
        x: p.x - 1 + (i % 6) * 0.4,
        y: p.y + 0.34 + Math.floor(i / 6) * 0.32,
        z: -0.68,
        rz: (i % 3) * 0.2 - 0.2,
      });
    }
  },
  "The old bathhouse": (kit, _g, p) => {
    kit.box([2.8, 0.8, 0.8], kit.paint(0xbfd8dc), { x: p.x, y: p.y - 0.6, z: -0.7 });
    kit.box([2.4, 0.2, 0.6], kit.paint(0x6fa8c0), { x: p.x, y: p.y - 0.25, z: -0.65 });
    kit.rod([p.x + 1.1, p.y - 0.2, -0.6], [p.x + 1.1, p.y + 0.8, -0.6], 0.07, kit.paint(0xa9853c));
    kit.rod([p.x + 1.1, p.y + 0.8, -0.6], [p.x + 0.5, p.y + 0.8, -0.6], 0.07, kit.paint(0xa9853c));
  },
  "The wall of spoiled tiles": (kit, _g, p) => {
    const hues = [0xa9523c, 0xd68c40, 0x4f8360, 0x518399, 0x7a5f8e, 0x522e32];
    for (let i = 0; i < 28; i += 1) {
      kit.box([0.42, 0.42, 0.1], kit.paint(hues[(i * 7) % hues.length]!), {
        x: p.x - 1.5 + (i % 7) * 0.5,
        y: p.y - 0.6 + Math.floor(i / 7) * 0.5,
        z: -0.85,
        rz: ((i * 13) % 5) * 0.03 - 0.06,
      });
    }
  },
  "The flooded cheap seats": (kit, _g, p) => {
    for (let row = 0; row < 3; row += 1) {
      for (let seat = 0; seat < 4; seat += 1) {
        const x = p.x - 1.5 + seat * 0.9 + row * 0.2;
        const y = p.y - 0.8 + row * 0.55;
        kit.box([0.6, 0.6, 0.15], kit.paint(0x8e3442), { x, y: y + 0.2, z: -0.95 + row * -0.1 });
        kit.box([0.66, 0.14, 0.4], kit.paint(0x522e32), { x, y: y - 0.12, z: -0.75 });
      }
    }
  },
  "The children's orchard map": (kit, _g, p) => {
    kit.tile([2.8, 2, 0.15], "wood", { x: p.x, y: p.y, z: -0.85 });
    kit.box([0.2, 1, 0.08], kit.paint(0x5d4630), { x: p.x, y: p.y - 0.25, z: -0.74 });
    for (const [dx, dy, r] of [
      [-0.55, 0.4, 0.42],
      [0.5, 0.45, 0.4],
      [0, 0.65, 0.45],
    ] as const) {
      kit.cylinder(r, r, 0.08, kit.paint(0x6d9c5a), {
        x: p.x + dx,
        y: p.y + dy,
        z: -0.72,
        rx: Math.PI / 2,
      });
    }
    for (const [dx, dy] of [
      [-0.6, 0.45],
      [0.4, 0.3],
      [0.1, 0.8],
    ] as const) {
      kit.cylinder(0.11, 0.11, 0.1, kit.paint(0xc44757), {
        x: p.x + dx,
        y: p.y + dy,
        z: -0.66,
        rx: Math.PI / 2,
      });
    }
  },
  "The payroll scales": (kit, _g, p) => {
    const brass = kit.paint(0xc9a24a);
    kit.rod([p.x, p.y - 1.1, -0.7], [p.x, p.y + 0.9, -0.7], 0.1, brass);
    kit.rod([p.x - 1.3, p.y + 1, -0.7], [p.x + 1.3, p.y + 0.6, -0.7], 0.07, brass);
    for (const [dx, dy] of [
      [-1.3, 0.1],
      [1.3, -0.3],
    ] as const) {
      kit.rod([p.x + dx, p.y + 0.8 + dy * 0.5, -0.7], [p.x + dx, p.y + dy, -0.7], 0.02, brass);
      kit.cylinder(0.55, 0.4, 0.12, brass, { x: p.x + dx, y: p.y + dy, z: -0.7 });
    }
  },
  "The lit apartment window": (kit, group, p) => {
    kit.tile([2.2, 2.2, 0.2], "wood", { x: p.x, y: p.y, z: -0.95 });
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({ color: 0xffd88d }),
    );
    // It answers the lamp switch up in the mess.
    glow.name = "lamp-window";
    glow.position.set(p.x, p.y, -0.83);
    group.add(glow);
    for (const dx of [-0.77, 0, 0.77])
      kit.box([0.08, 1.62, 0.06], kit.paint(0x4a3222), { x: p.x + dx, y: p.y, z: -0.8 });
    for (const dy of [-0.77, 0, 0.77])
      kit.box([1.62, 0.08, 0.06], kit.paint(0x4a3222), { x: p.x, y: p.y + dy, z: -0.8 });
  },
};

export interface FeatureFrame {
  edits: SeaEdits;
  /** The rig's lamp switch. */
  lamp: boolean;
  journal: Journal;
  tick: number;
  time: number;
  /** Camera centre in world units, to skip far things. */
  camera: THREE.Vector3;
}

const near = (p: { x: number; y: number }, camera: THREE.Vector3, reach = 26) =>
  Math.abs(p.x - camera.x) < reach && Math.abs(-p.y - camera.y) < reach * 0.75;

export class SeaFeatures {
  readonly group = new THREE.Group();
  private readonly levers = new Map<string, THREE.Object3D[]>();
  private readonly traces = new Map<ItemId, THREE.Group>();
  private readonly lifts: THREE.Group[] = [];
  private readonly ventRings: THREE.Mesh[] = [];
  private readonly schools: { mesh: THREE.InstancedMesh; x: number; y: number; phase: number }[] =
    [];

  constructor(
    private readonly terrain: Terrain,
    mats: Materials,
  ) {
    const { layout } = terrain;
    const batch = new StaticBatch(mats.tinted);
    const kit = new Kit(mats, batch);
    const brass = mats.surface("brass", { roughness: 0.35, metalness: 0.7 });

    for (const s of layout.switches) {
      const p = at(s.x, s.y);
      kit.box([0.5, 0.4, 0.2], kit.paint(0x394a55), { x: p.x, y: p.y - 0.2, z: -0.45 });
      const lever = new THREE.Group();
      lever.position.set(p.x, p.y - 0.1, -0.3);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.6, 0.09), brass);
      arm.position.y = 0.28;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mats.flat(0xc44757));
      knob.position.y = 0.6;
      lever.add(arm, knob);
      this.group.add(lever);
      this.levers.set(s.gate, [...(this.levers.get(s.gate) ?? []), lever]);
    }

    for (const s of layout.shelters) {
      const p = at(s.x, s.y);
      for (const dx of [-0.9, 0.9])
        kit.box([0.16, 1.5, 0.3], kit.paint(0x6e4a32), { x: p.x + dx, y: p.y, z: -0.75 });
      kit.box([2.1, 0.18, 0.4], kit.paint(0x6e4a32), { x: p.x, y: p.y + 0.82, z: -0.75 });
      kit.box(
        [0.22, 0.28, 0.22],
        mats.flat(0xffd88d, { emissive: 0xffa04a, emissiveIntensity: 1.3 }),
        { x: p.x, y: p.y + 0.55, z: -0.55 },
      );
      kit.box([0.3, 0.06, 0.3], brass, { x: p.x, y: p.y + 0.72, z: -0.55 });
    }

    for (const l of layout.landmarks) LANDMARKS[l.name]?.(kit, this.group, at(l.x, l.y));

    for (const m of layout.marks) {
      const p = at(m.x, m.y);
      if (m.kind === "root") {
        kit.rod(
          [p.x - 0.1, p.y + 0.5, -0.45],
          [p.x + 0.15, p.y - 0.5, -0.45],
          0.05,
          kit.paint(0xe8e0c0),
        );
        kit.rod(
          [p.x + 0.05, p.y, -0.45],
          [p.x - 0.3, p.y - 0.25, -0.45],
          0.028,
          kit.paint(0xe8e0c0),
        );
      } else if (m.kind === "rope") {
        kit.rod([p.x, p.y + 1.5, -0.5], [p.x, p.y - 1.5, -0.5], 0.025, kit.paint(0xd8cfa8));
        kit.box([0.22, 0.12, 0.1], kit.paint(0xc44757), { x: p.x, y: p.y, z: -0.5 });
      } else {
        const size = m.kind === "bolt" ? 0.14 : 0.09;
        kit.cylinder(
          size,
          size,
          0.1,
          kit.paint(0xd9c27a),
          { x: p.x, y: p.y, z: -0.35, rx: Math.PI / 2 },
          6,
        );
      }
    }

    for (const t of layout.traces) {
      const group = new THREE.Group();
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.42, 12),
        mats.flat(0x73e0d4, { emissive: 0x2fa89c, emissiveIntensity: 2 }),
      );
      group.add(glass);
      for (const dy of [-0.24, 0.24]) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.09, 12), brass);
        cap.position.y = dy;
        group.add(cap);
      }
      weld(group);
      group.position.copy(at(t.x, t.y, 0.1));
      group.rotation.z = 0.3;
      this.group.add(group);
      this.traces.set(t.item, group);
    }

    for (const v of layout.vents) {
      const p = at(v.x, v.y);
      kit.cylinder(0.3, 0.6, 0.7, kit.paint(0x522e32), { x: p.x, y: p.y - 0.15, z: -0.2 });
      kit.cylinder(0.36, 0.36, 0.14, kit.paint(0x2b2026), { x: p.x, y: p.y + 0.26, z: -0.2 });
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1, 0.045, 6, 48),
        new THREE.MeshBasicMaterial({ color: 0xff8a50, transparent: true, opacity: 0 }),
      );
      ring.position.copy(at(v.x, v.y, 0.2));
      this.group.add(ring);
      this.ventRings.push(ring);
    }

    for (const lift of layout.lifts) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(lift.width, lift.height, 0.9),
        mats.surface("legPaint"),
      );
      group.add(body);
      for (const dx of [-lift.width / 2 + 0.4, lift.width / 2 - 0.4]) {
        const chain = new THREE.Mesh(new THREE.BoxGeometry(0.12, 60, 0.1), mats.flat(0x2b3943));
        chain.position.set(dx, lift.height / 2 + 30, -0.2);
        group.add(chain);
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.3, lift.height + 0.1, 1), brass);
        band.position.x = dx;
        group.add(band);
      }
      this.group.add(group);
      this.lifts.push(group);
    }

    const fishGeometry = () => {
      const body = new THREE.SphereGeometry(0.17, 10, 8).scale(1.5, 0.8, 0.5).toNonIndexed();
      const tail = new THREE.ConeGeometry(0.12, 0.2, 4)
        .rotateZ(-Math.PI / 2)
        .translate(-0.32, 0, 0)
        .toNonIndexed();
      return mergeGeometries([body, tail]);
    };
    layout.schools.forEach((s, i) => {
      const material = new THREE.MeshStandardMaterial({
        color: itemColour(s.item),
        roughness: 0.35,
        metalness: 0.3,
        emissive: itemColour(s.item),
        emissiveIntensity: 0.14,
      });
      const mesh = new THREE.InstancedMesh(fishGeometry(), mats.own(material), 6);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.schools.push({ mesh, x: s.x + 0.5, y: -s.y - 0.5, phase: i * 1.7 });
    });

    // The gate under the landing: a ladder into the water and a lamp that stays lit.
    for (const x of [-0.45, 0.45])
      kit.box([0.1, 3.4, 0.1], kit.steel(), { x: x + 0.5, y: 0.6, z: -0.5 });
    for (let y = -1; y <= 2.2; y += 0.4)
      kit.box([0.9, 0.07, 0.07], kit.steel(), { x: 0.5, y, z: -0.5 });
    kit.tile([20, 0.6, 3], "deckPlate", { x: 11, y: 2.4, z: -1 });
    kit.tile([20, 0.4, 0.3], "hullPaint", { x: 11, y: 2.9, z: 0.4 });
    for (const x of [-37.5, 4.5, 19.5]) kit.tile([2.4, 26, 1.6], "legPaint", { x, y: -6, z: -3 });
    kit.box([0.34, 0.34, 0.34], mats.flat(0xffd88d, { emissive: 0xffb050, emissiveIntensity: 3 }), {
      x: -0.55,
      y: 2.4,
      z: -0.3,
    });

    const still = batch.build();
    for (const child of still.children) child.castShadow = false;
    this.group.add(still);
  }

  update(frame: FeatureFrame): void {
    const { layout } = this.terrain;
    const { camera, tick, time } = frame;
    const window_ = this.group.getObjectByName("lamp-window") as THREE.Mesh | undefined;
    (window_?.material as THREE.MeshBasicMaterial | undefined)?.color.setHex(
      frame.lamp ? 0xffd88d : 0x1c2236,
    );
    for (const [gate, levers] of this.levers) {
      for (const lever of levers) lever.rotation.z = frame.edits.switches[gate] ? -0.8 : 0.8;
    }
    for (const t of layout.traces) {
      const group = this.traces.get(t.item)!;
      group.visible = !frame.journal.traces.includes(t.item) && near(t, camera);
      group.position.y = -t.y - 0.5 + Math.sin(time * 1.4 + t.x) * 0.08;
    }
    layout.lifts.forEach((lift, i) => {
      const top = liftTop(lift, tick, frame.edits);
      this.lifts[i]!.position.set(lift.x + lift.width / 2, -top - lift.height / 2, -0.1);
    });
    layout.vents.forEach((vent, i) => {
      // The ring swells through the last third of the count, then flashes out.
      const phase = ((tick + vent.offset) % vent.period) / vent.period;
      const ring = this.ventRings[i]!;
      const warning = phase > 0.66 ? (phase - 0.66) / 0.34 : 0;
      const burst = phase < 0.08 ? 1 - phase / 0.08 : 0;
      ring.scale.setScalar(burst > 0 ? vent.radius * (1.1 - burst * 0.4) : 0.4 + warning * 1.1);
      (ring.material as THREE.MeshBasicMaterial).opacity = Math.max(warning * 0.8, burst);
    });
    const dummy = new THREE.Object3D();
    for (const school of this.schools) {
      const visible = Math.abs(school.x - camera.x) < 26 && Math.abs(school.y - camera.y) < 18;
      school.mesh.visible = visible;
      if (!visible) continue;
      for (let i = 0; i < 6; i += 1) {
        const a = time * (0.5 + i * 0.03) + school.phase + i * 1.05;
        const x = school.x + Math.cos(a) * (1.5 + (i % 3) * 0.5);
        const y = school.y + Math.sin(a * 1.7) * 0.6 + (i % 2) * 0.4 - 0.2;
        dummy.position.set(x, y, -0.2 + (i % 3) * 0.2);
        dummy.rotation.set(0, Math.sin(a) > 0 ? Math.PI : 0, Math.sin(a * 3 + i) * 0.12);
        dummy.updateMatrix();
        school.mesh.setMatrixAt(i, dummy.matrix);
      }
      school.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
