/** The load bearing station: legs, decks, walls, ladders, hatches and dive gates. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { DECK, type FloorSpan, type WallColumn } from "../../content/deck";
import { texturedBox } from "../geo";
import type { Kit } from "./kit";

/** Depth of the built volume behind and just in front of the play plane. */
export const BACK_Z = -3;
export const FRONT_Z = 0.75;
const DEPTH = FRONT_Z - BACK_Z;
const MID_Z = (FRONT_Z + BACK_Z) / 2;
/** Where the hatch opening begins and ends in depth. */
const HATCH_BACK = -1.05;
const HATCH_FRONT = 0.45;

export interface Hatch {
  column: number;
  row: number;
  pivot: THREE.Object3D;
  open: number;
}

const covers = (floor: FloorSpan, column: number) => column >= floor.from && column <= floor.to;

function hatchColumns(floor: FloorSpan): number[] {
  return DECK.ladders
    .filter((l) => l.stations.slice(0, -1).includes(floor.row) && covers(floor, l.column))
    .map((l) => l.column);
}

/** Split [x0, x1] around unit-wide holes. */
function segments(x0: number, x1: number, holes: number[]): [number, number][] {
  const result: [number, number][] = [];
  let cursor = x0;
  for (const hole of [...holes].sort((a, b) => a - b)) {
    if (hole > cursor) result.push([cursor, hole]);
    cursor = hole + 1;
  }
  if (x1 > cursor) result.push([cursor, x1]);
  return result;
}

function deck(kit: Kit, floor: FloorSpan): void {
  const x0 = floor.from;
  const x1 = floor.to + 1;
  const top = -floor.row;
  const holes = hatchColumns(floor);
  const beacon = floor.id === "beacon";
  const landing = floor.id === "landing";
  const surface = beacon ? "grate" : landing ? "wood" : "deckPlate";
  const surfaceOptions = beacon
    ? { alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }
    : landing
      ? {}
      : { roughness: 0.55, metalness: 0.35 };
  const lip = kit.mats.flat(0xc9c3ab, {
    emissive: 0x2e2b22,
    roughness: 0.6,
    metalness: 0.2,
  });

  for (const [a, b] of segments(x0, x1, holes)) {
    kit.tile(
      [b - a, 0.14, DEPTH],
      surface,
      { x: (a + b) / 2, y: top - 0.07, z: MID_Z },
      surfaceOptions,
    );
  }
  // Around each hatch opening the plate continues in front and behind.
  for (const column of holes) {
    const front = FRONT_Z - HATCH_FRONT;
    const back = HATCH_BACK - BACK_Z;
    kit.tile(
      [1, 0.14, front],
      surface,
      { x: column + 0.5, y: top - 0.07, z: HATCH_FRONT + front / 2 },
      surfaceOptions,
    );
    kit.tile(
      [1, 0.14, back],
      surface,
      { x: column + 0.5, y: top - 0.07, z: BACK_Z + back / 2 },
      surfaceOptions,
    );
    const trim = kit.paint(0xc8863c);
    for (const edge of [column + 0.04, column + 0.96]) {
      kit.box([0.08, 0.05, HATCH_FRONT - HATCH_BACK], trim, {
        x: edge,
        y: top + 0.01,
        z: (HATCH_FRONT + HATCH_BACK) / 2,
      });
    }
  }

  const girderHeight = beacon ? 0.32 : 0.62;
  for (const [a, b] of segments(x0, x1, holes)) {
    kit.tile(
      [b - a, girderHeight, 0.16],
      "girder",
      { x: (a + b) / 2, y: top - 0.14 - girderHeight / 2, z: 0.64 },
      { roughness: 0.6, metalness: 0.35 },
    );
    kit.tile([b - a, girderHeight, 0.2], "girder", {
      x: (a + b) / 2,
      y: top - 0.14 - girderHeight / 2,
      z: BACK_Z + 0.1,
    });
  }
  // The walkable edge: a two pixel lip on every platform, unbroken.
  kit.box([x1 - x0, 0.125, 0.14], lip, { x: (x0 + x1) / 2, y: top - 0.0625, z: FRONT_Z });
}

function bulkhead(kit: Kit, wall: WallColumn): void {
  const x = wall.column + 0.5;
  const height = wall.toRow - wall.fromRow;
  const y = -(wall.toRow + wall.fromRow) / 2;
  kit.tile([1, height, DEPTH], "hullPaint", { x, y, z: MID_Z });
  // Porthole on the cut face.
  const ring = new THREE.TorusGeometry(0.24, 0.07, 6, 16);
  kit.batch.add(ring, kit.steel(0x9aa3a8), { x, y: -wall.toRow + 3.2, z: FRONT_Z + 0.02 });
  kit.batch.add(
    new THREE.CircleGeometry(0.21, 16),
    kit.mats.flat(0x101c30, { roughness: 0.2, metalness: 0.6 }),
    {
      x,
      y: -wall.toRow + 3.2,
      z: FRONT_Z + 0.01,
    },
  );
}

/** Open deck ends: a solid kick plate, mesh and a post, readable as impassable. */
function bulwark(kit: Kit, wall: WallColumn, lifebuoy: boolean): void {
  const x = wall.column + 0.5;
  const floor = -wall.toRow;
  kit.tile([1, 0.9, 0.3], "hullPaint", { x, y: floor + 0.45, z: 0.35 });
  kit.card(1, 1.9, "chainLink", { x, y: floor + 1.85, z: 0.4 }, { side: THREE.DoubleSide });
  const steel = kit.steel();
  kit.box([0.12, 3, 0.12], steel, { x: wall.column + 0.08, y: floor + 1.5, z: 0.42 });
  kit.box([0.12, 3, 0.12], steel, { x: wall.column + 0.92, y: floor + 1.5, z: 0.42 });
  kit.box([1, 0.12, 0.14], steel, { x, y: floor + 2.86, z: 0.42 });
  kit.box([1, 3, 0.2], kit.paint(0x394a55), { x, y: floor + 1.5, z: BACK_Z + 0.1 });
  if (lifebuoy) {
    const buoy = new THREE.TorusGeometry(0.33, 0.11, 8, 20);
    kit.batch.add(buoy, kit.paint(0xd66a4b), { x, y: floor + 1.9, z: 0.55 });
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      kit.box([0.12, 0.24, 0.13], kit.paint(0xf4ebd0), {
        x: x + Math.cos(a) * 0.33,
        y: floor + 1.9 + Math.sin(a) * 0.33,
        z: 0.56,
        rz: a + Math.PI / 2,
      });
    }
  }
}

function beaconPost(kit: Kit, wall: WallColumn, lampGlow: THREE.Material): void {
  const x = wall.column + 0.5;
  const floor = -wall.toRow;
  kit.box([0.22, 2.6, 0.22], kit.paint(0x394a55), { x, y: floor + 1.3, z: 0.3 });
  kit.card(1, 1.1, "chainLink", { x, y: floor + 0.55, z: 0.35 }, { side: THREE.DoubleSide });
  kit.box([1, 0.1, 0.12], kit.steel(), { x, y: floor + 1.12, z: 0.35 });
  kit.box([0.34, 0.3, 0.34], lampGlow, { x, y: floor + 2.72, z: 0.3 });
  kit.box([0.44, 0.08, 0.44], kit.paint(0x17212b), { x, y: floor + 2.9, z: 0.3 });
}

function diveGate(kit: Kit, gate: WallColumn, lamp: THREE.Material): void {
  const x = gate.column + 0.5;
  const floor = -gate.toRow;
  const inward = gate.column < DECK.width / 2 ? 1 : -1;
  const frame = kit.steel(0x8a969c);
  kit.card(1, 3, "chainLink", { x, y: floor + 1.5, z: 0.38 }, { side: THREE.DoubleSide });
  for (const edge of [gate.column + 0.07, gate.column + 0.93]) {
    kit.box([0.14, 3.2, 0.14], frame, { x: edge, y: floor + 1.6, z: 0.42 });
  }
  kit.box([1, 0.14, 0.14], frame, { x, y: floor + 3.1, z: 0.42 });
  kit.tile([1.1, 0.3, 0.12], "hazard", { x, y: floor + 1.15, z: 0.5 });
  // Padlock facing the landing.
  kit.box([0.22, 0.2, 0.1], kit.mats.surface("brass", { roughness: 0.35, metalness: 0.7 }), {
    x: x + inward * 0.3,
    y: floor + 0.95,
    z: 0.56,
  });
  kit.batch.add(new THREE.TorusGeometry(0.08, 0.025, 6, 12, Math.PI), kit.steel(), {
    x: x + inward * 0.3,
    y: floor + 1.06,
    z: 0.56,
  });
  kit.box([0.18, 0.18, 0.18], lamp, { x, y: floor + 3.35, z: 0.42 });
  kit.card(
    2.5,
    1,
    // The west gate goes down; the east one waits for the town boat.
    DECK.fixtures.some((f) => f.id === "gate.west" && f.column === gate.column)
      ? "diveSign"
      : "boatSign",
    { x: x + inward * 0.75, y: floor + 4.1, z: BACK_Z + 1.6 },
    { emissive: 0x333333 },
  );
  // The mesh closes the space behind, down to the deck.
  kit.box([0.1, 3, DEPTH - 1], kit.paint(0x243038), {
    x: gate.column < DECK.width / 2 ? gate.column + 0.1 : gate.column + 0.9,
    y: floor + 1.5,
    z: MID_Z - 0.6,
  });
}

function legs(kit: Kit): void {
  const sea = -DECK.seaLevelRow;
  for (const [from, to] of [
    [26, 28],
    [68, 70],
  ] as const) {
    const width = to - from + 1;
    const x = from + width / 2;
    const top = -30.6;
    const bottom = -48;
    kit.tile(
      [width, top - bottom, 1.4],
      "legPaint",
      { x, y: (top + bottom) / 2, z: -1.6 },
      { roughness: 0.6, metalness: 0.35 },
    );
    for (let y = top - 3.6; y > bottom; y -= 4) {
      kit.box([width + 0.35, 0.3, 1.7], kit.steel(0x4c5f6d), { x, y, z: -1.6 });
    }
    // The enormous numeral, interrupted by mussels.
    kit.card(3, 4, "numeralSix", { x, y: -33.6, z: -0.85 }, { emissive: 0x2c2c28 });
    // Barnacles and weed at the waterline.
    kit.tile([width + 0.2, 1.2, 1.55], "rock", { x, y: sea + 0.1, z: -1.6 });
  }
  const brace = kit.steel(0x3a4a56);
  kit.rod([29, -31, -2.2], [68, -37.6, -2.2], 0.2, brace);
  kit.rod([29, -37.6, -2.2], [68, -31, -2.2], 0.2, brace);
  kit.rod([29, -37.2, -2], [68, -37.2, -2], 0.16, brace);
  kit.rod([29, -44, -2], [68, -44, -2], 0.16, brace);
  // Landing piles.
  for (const x of [75.5, 81.5, 85.6]) {
    kit.cylinder(0.32, 0.36, 12, kit.paint(0x4a3a30), { x, y: -42.4, z: -1.4 });
    kit.cylinder(0.4, 0.4, 0.25, kit.steel(0x394a55), { x, y: -37.2, z: -1.4 });
  }
}

function ladders(kit: Kit): void {
  const rail = kit.steel(0x9aa3a8);
  const rung = kit.steel(0x73808a);
  for (const ladder of DECK.ladders) {
    const top = -(ladder.stations[0] ?? 0);
    const bottom = -(ladder.stations.at(-1) ?? 0);
    const height = top - bottom + 1.15;
    for (const x of [ladder.column + 0.18, ladder.column + 0.82]) {
      kit.box([0.1, height, 0.1], rail, { x, y: bottom + height / 2, z: -0.55 });
      kit.box([0.16, 0.1, 0.16], rail, { x, y: top + 1.15, z: -0.55 });
    }
    for (let y = bottom + 0.35; y < top + 0.95; y += 0.42) {
      kit.box([0.64, 0.07, 0.07], rung, { x: ladder.column + 0.5, y, z: -0.55 });
    }
  }
}

/** Hinged grate lids over every hatch; they swing open while someone climbs through. */
function hatches(kit: Kit, parent: THREE.Object3D): Hatch[] {
  const result: Hatch[] = [];
  const grate = kit.mats.surface("grate", {
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.5,
    metalness: 0.5,
  });
  const frame = kit.paint(0xc8863c);
  const depth = HATCH_FRONT - HATCH_BACK - 0.06;
  for (const floor of DECK.floors) {
    for (const column of hatchColumns(floor)) {
      const pivot = new THREE.Group();
      pivot.position.set(column + 0.5, -floor.row + 0.03, HATCH_BACK + 0.03);
      const info = kit.mats.textures.get("grate");
      kit.part(texturedBox(0.86, 0.04, depth, info), grate, pivot, 0, 0, depth / 2);
      const rim = mergeGeometries([
        new THREE.BoxGeometry(0.92, 0.07, 0.09).translate(0, 0, depth - 0.05),
        new THREE.BoxGeometry(0.09, 0.07, depth).translate(-0.43, 0, depth / 2),
        new THREE.BoxGeometry(0.09, 0.07, depth).translate(0.43, 0, depth / 2),
      ]);
      kit.part(rim, frame, pivot);
      parent.add(pivot);
      result.push({ column, row: floor.row, pivot, open: 0 });
    }
  }
  return result;
}

/** Decorative rails behind the walk plane. They never collide. */
function railings(kit: Kit): void {
  const material = kit.paint(0x2e3b45);
  for (const [floorRow, from, to, z] of [
    [16, 12, 84, -2.85],
    [9, 35, 63, -1.9],
    [36, 66, 87, -2.85],
  ] as const) {
    const y = -floorRow;
    for (let x = from + 0.2; x < to; x += 2.5) {
      kit.box([0.1, 1.15, 0.1], material, { x, y: y + 0.55, z });
    }
    kit.box([to - from, 0.08, 0.08], material, { x: (from + to) / 2, y: y + 1.15, z });
    kit.box([to - from, 0.05, 0.05], material, { x: (from + to) / 2, y: y + 0.65, z });
  }
  // Struts carrying the beacon walk down to the weather deck.
  for (const x of [36.5, 44.5, 53.5, 61.5]) {
    kit.rod([x, -9.4, -2.3], [x, -16, -2.3], 0.12, kit.steel(0x394a55));
    kit.rod([x, -11.5, -2.3], [x + 1.6, -9.4, -2.3], 0.07, kit.steel(0x394a55));
  }
}

export interface StructureResult {
  hatches: Hatch[];
  /** Small lamps on posts and gates; brighter at night. */
  signalGlow: THREE.MeshStandardMaterial;
}

export function buildStructure(kit: Kit, moving: THREE.Object3D): StructureResult {
  const signalGlow = kit.mats.own(
    new THREE.MeshStandardMaterial({ color: 0x5c2430, emissive: 0xc44757, emissiveIntensity: 1.5 }),
  );
  const amber = kit.mats.flat(0xffd88d, { emissive: 0xd68c40, emissiveIntensity: 1.2 });

  for (const floor of DECK.floors) deck(kit, floor);
  for (const wall of DECK.walls) {
    if (wall.toRow === 16) bulwark(kit, wall, wall.column < DECK.width / 2);
    else if (wall.toRow === 9) beaconPost(kit, wall, amber);
    else bulkhead(kit, wall);
  }
  for (const gate of DECK.gates) diveGate(kit, gate, signalGlow);
  legs(kit);
  ladders(kit);
  railings(kit);
  return { hatches: hatches(kit, moving), signalGlow };
}
