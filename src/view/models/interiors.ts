/** Habitation and Works: walls with real openings, furniture and the fixtures you can touch. */
import * as THREE from "three";
import { BACK_Z } from "./structure";
import type { Kit } from "./kit";

export interface Hole {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Cut rectangular openings (not overlapping in x) out of a wall panel. */
export function wallPieces(x0: number, x1: number, y0: number, y1: number, holes: Hole[]): Hole[] {
  const pieces: Hole[] = [];
  let cursor = x0;
  for (const hole of [...holes].sort((a, b) => a.x0 - b.x0)) {
    if (hole.x0 > cursor) pieces.push({ x0: cursor, x1: hole.x0, y0, y1 });
    if (hole.y0 > y0) pieces.push({ x0: hole.x0, x1: hole.x1, y0, y1: hole.y0 });
    if (hole.y1 < y1) pieces.push({ x0: hole.x0, x1: hole.x1, y0: hole.y1, y1 });
    cursor = hole.x1;
  }
  if (cursor < x1) pieces.push({ x0: cursor, x1, y0, y1 });
  return pieces;
}

const WALL_Z = BACK_Z - 0.15;
/** Interior walls glow faintly with daylight, standing in for light bouncing through windows. */
export const INTERIOR_WALL = {
  roughness: 0.9,
  emissive: 0xffffff,
  emissiveIntensity: 0.1,
} as const;

function wall(kit: Kit, pieces: Hole[], texture: "boards" | "worksWall"): void {
  for (const p of pieces) {
    kit.tile(
      [p.x1 - p.x0, p.y1 - p.y0, 0.3],
      texture,
      { x: (p.x0 + p.x1) / 2, y: (p.y0 + p.y1) / 2, z: WALL_Z },
      INTERIOR_WALL,
    );
  }
}

function windowFrame(kit: Kit, hole: Hole, glass: THREE.Material, curtain: boolean): void {
  const cx = (hole.x0 + hole.x1) / 2;
  const cy = (hole.y0 + hole.y1) / 2;
  const w = hole.x1 - hole.x0;
  const h = hole.y1 - hole.y0;
  const trim = kit.paint(0x9a6a45);
  kit.box([w + 0.28, 0.16, 0.42], trim, { x: cx, y: hole.y1 + 0.06, z: BACK_Z - 0.04 });
  kit.box([w + 0.4, 0.14, 0.56], trim, { x: cx, y: hole.y0 - 0.06, z: BACK_Z + 0.03 });
  kit.box([0.14, h, 0.42], trim, { x: hole.x0 - 0.05, y: cy, z: BACK_Z - 0.04 });
  kit.box([0.14, h, 0.42], trim, { x: hole.x1 + 0.05, y: cy, z: BACK_Z - 0.04 });
  kit.box([0.07, h, 0.08], trim, { x: cx, y: cy, z: BACK_Z - 0.1 });
  kit.box([w, 0.07, 0.08], trim, { x: cx, y: cy + 0.15, z: BACK_Z - 0.1 });
  kit.batch.add(new THREE.PlaneGeometry(w, h), glass, { x: cx, y: cy, z: BACK_Z - 0.2 });
  if (curtain) {
    kit.tile([w + 0.5, 0.1, 0.1], "brass", { x: cx, y: hole.y1 + 0.24, z: BACK_Z + 0.18 });
    for (const [x, side] of [
      [hole.x0 + 0.14, 1],
      [hole.x1 - 0.14, -1],
    ] as const) {
      kit.tile([0.42, h + 0.2, 0.08], "fabricRed", { x, y: cy + 0.05, z: BACK_Z + 0.16 });
      kit.tile([0.2, 0.14, 0.1], "fabricAmber", {
        x: x + side * 0.08,
        y: cy - 0.3,
        z: BACK_Z + 0.2,
      });
    }
  }
}

function bunk(kit: Kit, x: number, floor: number, blanket: "fabricRed" | "fabricBlue"): void {
  const frame = kit.paint(0x4c3428);
  for (const dx of [0, 2.7]) {
    kit.box([0.16, 3, 0.16], frame, { x: x + dx, y: floor + 1.5, z: -1.55 });
    kit.box([0.16, 3, 0.16], frame, { x: x + dx, y: floor + 1.5, z: -2.75 });
  }
  for (const [level, cover] of [
    [0.45, blanket],
    [1.95, blanket === "fabricRed" ? "fabricBlue" : "fabricGreen"],
  ] as const) {
    kit.box([2.86, 0.16, 1.36], frame, { x: x + 1.35, y: floor + level - 0.14, z: -2.15 });
    kit.tile([2.6, 0.24, 1.2], "fabricCream", { x: x + 1.35, y: floor + level + 0.06, z: -2.15 });
    kit.tile([1.7, 0.16, 1.26], cover, { x: x + 1.8, y: floor + level + 0.22, z: -2.14 });
    kit.tile([0.55, 0.2, 0.8], "fabricCream", { x: x + 0.42, y: floor + level + 0.26, z: -2.2 });
  }
  kit.box([0.08, 1.7, 0.08], frame, { x: x + 2.4, y: floor + 1.2, z: -1.5 });
}

function stool(kit: Kit, x: number, floor: number): void {
  const wood = kit.paint(0x8a5a3a);
  kit.box([0.55, 0.12, 0.5], wood, { x, y: floor + 0.58, z: -1.15 });
  for (const dx of [-0.2, 0.2])
    kit.box([0.08, 0.52, 0.08], wood, { x: x + dx, y: floor + 0.26, z: -1.15 });
}

function mug(kit: Kit, x: number, y: number, z: number, colour: number): void {
  kit.cylinder(0.11, 0.1, 0.22, kit.paint(colour), { x, y: y + 0.11, z });
  kit.batch.add(new THREE.TorusGeometry(0.07, 0.02, 5, 10), kit.paint(colour), {
    x: x + 0.13,
    y: y + 0.11,
    z,
  });
}

function messTable(kit: Kit, x: number, floor: number): void {
  kit.tile([3.2, 0.18, 1.25], "wood", { x, y: floor + 0.92, z: -1.55 });
  const leg = kit.paint(0x4c3428);
  for (const dx of [-1.4, 1.4])
    kit.box([0.18, 0.84, 0.9], leg, { x: x + dx, y: floor + 0.42, z: -1.55 });
  mug(kit, x - 1, floor + 1.01, -1.3, 0xc44757);
  mug(kit, x + 0.3, floor + 1.01, -1.8, 0x73808a);
  mug(kit, x + 1.15, floor + 1.01, -1.25, 0xf4ebd0);
  kit.cylinder(0.34, 0.3, 0.34, kit.steel(0x9aa3a8), { x: x - 0.25, y: floor + 1.18, z: -1.6 }, 14);
  kit.cylinder(
    0.36,
    0.36,
    0.05,
    kit.steel(0x73808a),
    { x: x - 0.25, y: floor + 1.38, z: -1.6 },
    14,
  );
  kit.box([0.6, 0.04, 0.4], kit.paint(0xf4ebd0), {
    x: x + 0.75,
    y: floor + 1.03,
    z: -1.55,
    ry: 0.2,
  });
  stool(kit, x - 2.15, floor);
  stool(kit, x + 2.15, floor);
  kit.card(3.4, 0.9, "rug", { x, y: floor + 0.02, z: -1.2, rx: -Math.PI / 2 });
}

function bench(kit: Kit, x: number, floor: number): void {
  kit.tile([2.6, 0.16, 0.8], "wood", { x, y: floor + 0.55, z: -1.9 });
  kit.tile([2.6, 0.6, 0.12], "wood", { x, y: floor + 1.15, z: -2.32 });
  const leg = kit.paint(0x4c3428);
  for (const dx of [-1.15, 1.15])
    kit.box([0.14, 0.5, 0.7], leg, { x: x + dx, y: floor + 0.25, z: -1.9 });
  kit.tile([0.95, 0.14, 0.72], "fabricGreen", { x: x - 0.55, y: floor + 0.69, z: -1.9 });
}

function shelf(kit: Kit, x: number, y: number): void {
  kit.tile([2.2, 0.12, 0.5], "wood", { x, y, z: -2.75 });
  kit.card(1.4, 0.7, "books", { x: x - 0.35, y: y + 0.4, z: -2.6 });
  kit.box([0.5, 0.45, 0.3], kit.paint(0x6a655e), { x: x + 0.7, y: y + 0.28, z: -2.7 });
  kit.box([0.3, 0.12, 0.02], kit.steel(0xb9b5a1), { x: x + 0.7, y: y + 0.36, z: -2.54 });
  kit.rod([x + 0.9, y + 0.5, -2.7], [x + 1.2, y + 1.05, -2.7], 0.02, kit.steel());
}

function plant(kit: Kit, x: number, y: number, z: number): void {
  kit.cylinder(0.22, 0.16, 0.3, kit.paint(0xa9523c), { x, y: y + 0.15, z });
  const leaf = kit.paint(0x4f8360);
  const light = kit.paint(0xa6c680);
  for (const [dx, dy, size, colour] of [
    [0, 0.45, 0.24, leaf],
    [-0.14, 0.34, 0.18, light],
    [0.15, 0.36, 0.17, leaf],
    [0.03, 0.62, 0.14, light],
  ] as const) {
    kit.batch.add(new THREE.IcosahedronGeometry(size, 0), colour, { x: x + dx, y: y + dy, z });
  }
}

function stove(kit: Kit, x: number, floor: number): void {
  const iron = kit.steel(0x2b343c);
  kit.box([1, 1, 0.9], iron, { x, y: floor + 0.62, z: -2.4 });
  kit.box([0.9, 0.1, 0.8], iron, { x, y: floor + 0.06, z: -2.4 });
  kit.box(
    [0.5, 0.34, 0.04],
    kit.mats.flat(0x2a1a14, { emissive: 0x7a2f12, emissiveIntensity: 0.6 }),
    {
      x,
      y: floor + 0.55,
      z: -1.93,
    },
  );
  kit.cylinder(0.16, 0.16, 4.4, iron, { x: x + 0.2, y: floor + 3.3, z: -2.6 });
  kit.cylinder(0.3, 0.26, 0.24, kit.steel(0x9aa3a8), { x: x - 0.2, y: floor + 1.24, z: -2.35 });
}

export interface HabitationResult {
  lever: THREE.Object3D;
  bulb: THREE.MeshStandardMaterial;
  clockHands: { hour: THREE.Object3D; minute: THREE.Object3D };
  coat: THREE.Object3D;
}

export function buildHabitation(
  kit: Kit,
  moving: THREE.Object3D,
  glass: THREE.Material,
): HabitationResult {
  const floor = -23;
  const ceiling = -16.6;
  const holes: Hole[] = [
    { x0: 24, x1: 26.5, y0: -20.9, y1: -18.9 },
    { x0: 31.5, x1: 34, y0: -20.9, y1: -18.9 },
    { x0: 46, x1: 49.5, y0: -21.1, y1: -18.8 },
    { x0: 62, x1: 64.5, y0: -20.9, y1: -18.9 },
    { x0: 72, x1: 74, y0: -20.9, y1: -18.9 },
  ];
  wall(kit, wallPieces(18, 78, floor, ceiling, holes), "boards");
  for (const [i, hole] of holes.entries()) windowFrame(kit, hole, glass, i === 2 || i === 0);

  // Wainscot and ceiling beams keep the long wall from reading as one flat sheet.
  const wainscot = kit.paint(0x553326);
  for (const p of wallPieces(18, 78, floor, floor + 1.05, [])) {
    kit.box([p.x1 - p.x0, p.y1 - p.y0, 0.08], wainscot, {
      x: (p.x0 + p.x1) / 2,
      y: (p.y0 + p.y1) / 2,
      z: BACK_Z + 0.04,
    });
  }
  kit.box([60, 0.09, 0.14], kit.paint(0x9a6a45), { x: 48, y: floor + 1.08, z: BACK_Z + 0.07 });
  for (let x = 20.5; x < 78; x += 7.5) {
    kit.box([0.3, ceiling - floor, 0.16], kit.paint(0x4c2e22), {
      x,
      y: (floor + ceiling) / 2,
      z: BACK_Z + 0.08,
    });
    kit.box([0.3, 0.3, 2.4], kit.paint(0x4c2e22), { x, y: -17.1, z: BACK_Z + 1.2 });
  }

  bunk(kit, 19, floor, "fabricRed");
  bunk(kit, 74.6, floor, "fabricBlue");
  bench(kit, 29, floor);
  shelf(kit, 28.6, floor + 2.6);
  messTable(kit, 55, floor);
  stove(kit, 66.5, floor);
  plant(kit, 25, floor + 2.04, -2.8);
  plant(kit, 47, floor + 1.92, -2.75);
  plant(kit, 63.2, floor + 2.04, -2.8);
  kit.card(2, 1.5, "noticeBoard", { x: 59.5, y: floor + 2.6, z: BACK_Z + 0.06 });
  kit.card(
    2.2,
    1.6,
    "noticeBoard",
    { x: 40.8, y: floor + 2.7, z: BACK_Z + 0.06 },
    { colour: 0xd9c8a8 },
  );

  // Coat hook by the main ladder.
  const hook = kit.steel(0x9aa3a8);
  kit.box([1.2, 0.1, 0.1], hook, { x: 36.6, y: floor + 2.9, z: BACK_Z + 0.1 });
  const coat = new THREE.Group();
  coat.position.set(36.4, floor + 2.85, BACK_Z + 0.28);
  const coatMaterial = kit.mats.surface("fabricBlue");
  kit.part(new THREE.BoxGeometry(0.7, 1.1, 0.24), coatMaterial, coat, 0, -0.62, 0);
  kit.part(new THREE.BoxGeometry(0.2, 0.9, 0.2), coatMaterial, coat, -0.4, -0.6, 0);
  kit.part(new THREE.BoxGeometry(0.2, 0.9, 0.2), coatMaterial, coat, 0.4, -0.6, 0);
  moving.add(coat);

  // Pendant lamp over column 44.
  const bulb = kit.mats.own(
    new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffb35e, emissiveIntensity: 0 }),
  );
  kit.rod([44.5, ceiling + 0.2, -1], [44.5, -19.05, -1], 0.025, kit.paint(0x17212b));
  kit.batch.add(
    new THREE.CylinderGeometry(0.16, 0.66, 0.46, 14, 1, true),
    kit.mats.surface("brass", {
      roughness: 0.3,
      metalness: 0.75,
      side: THREE.DoubleSide,
    }),
    { x: 44.5, y: -19.3, z: -1 },
  );
  kit.batch.add(new THREE.SphereGeometry(0.18, 12, 8), bulb, { x: 44.5, y: -19.5, z: -1 });

  // The switch at column 43.
  kit.box([0.55, 0.75, 0.12], kit.steel(0x73808a), { x: 43.5, y: floor + 1.35, z: BACK_Z + 0.08 });
  kit.box([0.45, 0.62, 0.05], kit.paint(0xf4ebd0), { x: 43.5, y: floor + 1.35, z: BACK_Z + 0.16 });
  kit.rod(
    [43.5, floor + 1.72, BACK_Z + 0.1],
    [44.5, ceiling + 0.2, BACK_Z + 0.1],
    0.035,
    kit.paint(0x17212b),
  );
  const lever = new THREE.Group();
  lever.position.set(43.5, floor + 1.35, BACK_Z + 0.2);
  kit.part(new THREE.BoxGeometry(0.14, 0.42, 0.12), kit.paint(0xc44757), lever, 0, 0.16, 0.04);
  kit.part(new THREE.SphereGeometry(0.11, 8, 6), kit.paint(0xc44757), lever, 0, 0.38, 0.06);
  moving.add(lever);

  // A wall clock that tells the truth.
  const face = new THREE.Vector3(37.5, floor + 3.9, BACK_Z + 0.08);
  kit.card(1, 1, "clockFace", { x: face.x, y: face.y, z: face.z });
  const hand = (length: number, width: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(face.x, face.y, face.z + 0.05);
    kit.part(
      new THREE.BoxGeometry(width, length, 0.02),
      kit.paint(0x17212b),
      pivot,
      0,
      length / 2 - 0.04,
      0,
    );
    moving.add(pivot);
    return pivot;
  };

  return { lever, bulb, clockHands: { hour: hand(0.26, 0.07), minute: hand(0.38, 0.045) }, coat };
}

function workbench(kit: Kit, x: number, floor: number): void {
  kit.tile([3.4, 0.24, 1.2], "wood", { x, y: floor + 1.02, z: -2.1 });
  const leg = kit.steel(0x394a55);
  for (const dx of [-1.5, 1.5])
    kit.box([0.16, 0.9, 1], leg, { x: x + dx, y: floor + 0.45, z: -2.1 });
  kit.box([3.1, 0.12, 0.9], leg, { x, y: floor + 0.3, z: -2.1 });
  // Vise.
  const iron = kit.steel(0x73808a);
  kit.box([0.5, 0.2, 0.3], iron, { x: x - 1.25, y: floor + 1.24, z: -1.65 });
  kit.box([0.14, 0.36, 0.36], iron, { x: x - 1.45, y: floor + 1.45, z: -1.65 });
  kit.box([0.14, 0.36, 0.36], iron, { x: x - 1.12, y: floor + 1.45, z: -1.65 });
  kit.rod([x - 1.45, floor + 1.45, -1.45], [x - 1.8, floor + 1.45, -1.45], 0.04, iron);
  // Toolbox, hammer, odds and ends.
  kit.box([0.8, 0.36, 0.42], kit.paint(0xa9523c), { x: x + 0.9, y: floor + 1.32, z: -2.15 });
  kit.box([0.5, 0.05, 0.06], iron, { x: x + 0.9, y: floor + 1.56, z: -2.15 });
  kit.box([0.6, 0.08, 0.08], kit.paint(0x8a5a3a), {
    x: x + 0.05,
    y: floor + 1.18,
    z: -1.75,
    ry: 0.4,
  });
  kit.box([0.14, 0.14, 0.3], iron, { x: x + 0.33, y: floor + 1.2, z: -1.86, ry: 0.4 });
  kit.cylinder(0.16, 0.16, 0.18, kit.steel(0xb9b5a1), { x: x - 0.45, y: floor + 1.23, z: -2.3 });
}

function pegboard(kit: Kit, x: number, y: number): void {
  kit.tile([3.6, 1.5, 0.1], "wood", { x, y, z: BACK_Z + 0.06 }, { colour: 0x8a6a50 });
  const tool = kit.steel(0x9aa3a8);
  const grip = kit.paint(0xc44757);
  for (const [dx, h] of [
    [-1.45, 0.9],
    [-0.9, 0.7],
    [-0.35, 0.8],
    [0.95, 0.6],
    [1.45, 0.85],
  ] as const) {
    kit.box([0.1, h, 0.08], tool, { x: x + dx, y: y + 0.05, z: BACK_Z + 0.16 });
    kit.box([0.14, 0.26, 0.1], grip, { x: x + dx, y: y - h / 2 + 0.1, z: BACK_Z + 0.17 });
  }
  kit.batch.add(new THREE.TorusGeometry(0.24, 0.06, 5, 14, Math.PI * 1.6), tool, {
    x: x + 0.3,
    y: y + 0.3,
    z: BACK_Z + 0.16,
    rz: 2.2,
  });
}

function handPress(kit: Kit, x: number, floor: number): void {
  const iron = kit.steel(0x394a55);
  kit.box([1.4, 0.3, 1], iron, { x, y: floor + 0.75, z: -2.1 });
  kit.box([0.3, 0.6, 0.8], iron, { x, y: floor + 0.3, z: -2.1 });
  for (const dx of [-0.55, 0.55])
    kit.box([0.12, 1.3, 0.12], iron, { x: x + dx, y: floor + 1.5, z: -2.3 });
  kit.box([1.3, 0.18, 0.2], iron, { x, y: floor + 2.2, z: -2.3 });
  kit.cylinder(0.09, 0.09, 0.8, kit.steel(0xb9b5a1), { x, y: floor + 1.8, z: -2.2 });
  kit.box([0.8, 0.16, 0.6], kit.steel(0x73808a), { x, y: floor + 1.33, z: -2.2 });
  kit.rod([x, floor + 2.3, -2.2], [x + 0.9, floor + 2.6, -1.9], 0.05, kit.paint(0xc8863c));
  kit.batch.add(new THREE.SphereGeometry(0.11, 8, 6), kit.paint(0xc44757), {
    x: x + 0.9,
    y: floor + 2.6,
    z: -1.9,
  });
}

function impeller(kit: Kit, x: number, y: number): void {
  kit.batch.add(new THREE.CylinderGeometry(1.25, 1.25, 0.9, 20), kit.steel(0x394a55), {
    x,
    y,
    z: -2.55,
    rx: Math.PI / 2,
  });
  kit.batch.add(new THREE.TorusGeometry(1.2, 0.12, 6, 24), kit.steel(0x9aa3a8), { x, y, z: -2.05 });
  kit.batch.add(new THREE.CircleGeometry(1.1, 24), kit.mats.flat(0x101820), { x, y, z: -2.09 });
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    kit.box([0.24, 0.85, 0.08], kit.steel(0x73808a), {
      x: x + Math.cos(a) * 0.48,
      y: y + Math.sin(a) * 0.48,
      z: -2.02,
      rz: a - Math.PI / 2 + 0.35,
    });
  }
  kit.cylinder(0.22, 0.22, 0.2, kit.steel(0xb9b5a1), { x, y, z: -1.95 });
}

function shutter(kit: Kit, x0: number, x1: number, floor: number): void {
  const cx = (x0 + x1) / 2;
  kit.tile(
    [x1 - x0, 3.9, 0.14],
    "corrugated",
    { x: cx, y: floor + 1.95, z: BACK_Z + 0.08, rz: 0 },
    { metalness: 0.45, roughness: 0.5 },
  );
  for (let y = 0.2; y < 3.9; y += 0.34) {
    kit.box([x1 - x0, 0.05, 0.05], kit.steel(0x2b343c), { x: cx, y: floor + y, z: BACK_Z + 0.18 });
  }
  kit.tile([x1 - x0 + 0.5, 0.36, 0.3], "hazard", { x: cx, y: floor + 4.1, z: BACK_Z + 0.15 });
  for (const x of [x0 - 0.18, x1 + 0.18]) {
    kit.box([0.3, 3.95, 0.34], kit.steel(0x394a55), { x, y: floor + 1.97, z: BACK_Z + 0.16 });
  }
  kit.card(
    2.5,
    0.56,
    "baySign",
    { x: cx, y: floor + 4.66, z: BACK_Z + 0.08 },
    { emissive: 0x222222 },
  );
  kit.box([0.24, 0.14, 0.14], kit.steel(), { x: cx, y: floor + 0.4, z: BACK_Z + 0.24 });
}

function barrel(kit: Kit, x: number, floor: number, z: number, colour: number): void {
  kit.cylinder(0.46, 0.46, 1.15, kit.paint(colour), { x, y: floor + 0.575, z }, 14);
  for (const y of [0.2, 0.6, 1]) {
    kit.cylinder(0.49, 0.49, 0.07, kit.steel(0x394a55), { x, y: floor + y, z }, 14);
  }
}

function looseCrate(kit: Kit, x: number, y: number, z: number, size: number, ry = 0): void {
  kit.tile([size, size * 0.85, size * 0.8], "crate", { x, y: y + (size * 0.85) / 2, z, ry });
}

function coil(kit: Kit, x: number, floor: number, z: number): void {
  const rope = kit.mats.surface("rope");
  for (let i = 0; i < 3; i += 1) {
    kit.batch.add(new THREE.TorusGeometry(0.34 - i * 0.02, 0.08, 6, 18), rope, {
      x,
      y: floor + 0.09 + i * 0.13,
      z,
      rx: Math.PI / 2,
    });
  }
}

export interface WorksResult {
  lockerDoor: THREE.Object3D;
}

export function buildWorks(kit: Kit, moving: THREE.Object3D, glass: THREE.Material): WorksResult {
  const floor = -30;
  const ceiling = -23.55;
  const holes: Hole[] = [
    { x0: 25, x1: 26.4, y0: -27.6, y1: -26.2 },
    { x0: 72.2, x1: 73.6, y0: -27.6, y1: -26.2 },
  ];
  wall(kit, wallPieces(22, 74, floor, ceiling, holes), "worksWall");
  for (const hole of holes) windowFrame(kit, hole, glass, false);

  // Pipe runs and their brackets.
  const pipeA = kit.steel(0x73808a);
  const pipeB = kit.paint(0xa9523c);
  kit.rod([22, -24.5, -2.75], [74, -24.5, -2.75], 0.16, pipeA, 8);
  kit.rod([22, -25.05, -2.85], [56, -25.05, -2.85], 0.1, pipeB, 8);
  kit.rod([56, -25.05, -2.85], [56, -30, -2.85], 0.1, pipeB, 8);
  kit.rod([40.6, -24.5, -2.75], [40.6, -28.4, -2.75], 0.12, pipeA, 8);
  for (let x = 24; x < 74; x += 4)
    kit.box([0.16, 0.5, 0.2], kit.steel(0x2b343c), { x, y: -24.55, z: -2.9 });
  for (const x of [32.5, 48.5, 56]) {
    kit.batch.add(new THREE.TorusGeometry(0.22, 0.05, 6, 14), kit.paint(0xc44757), {
      x,
      y: -24.5,
      z: -2.52,
    });
    kit.cylinder(0.05, 0.05, 0.24, pipeA, { x, y: -24.5, z: -2.66, rx: Math.PI / 2 });
  }
  // A dead gauge: no readings until there is something real to read.
  kit.card(0.8, 0.8, "clockFace", { x: 33.4, y: -25.8, z: BACK_Z + 0.08 }, { colour: 0x9aa3a8 });

  impeller(kit, 29, floor + 1.6);
  handPress(kit, 34.4, floor);
  workbench(kit, 45.6, floor);
  pegboard(kit, 45.6, floor + 3);
  shutter(kit, 57.4, 62.6, floor);
  barrel(kit, 64.6, floor, -2.3, 0x2f6f6a);
  barrel(kit, 65.6, floor, -2.45, 0xa9523c);
  looseCrate(kit, 71.4, floor, -2.2, 1.2);
  looseCrate(kit, 72.7, floor, -2.35, 0.95, 0.2);
  looseCrate(kit, 71.8, floor + 1.02, -2.25, 0.8, -0.15);
  coil(kit, 23.4, floor, -1.9);
  kit.box([0.6, 0.06, 0.5], kit.steel(0x394a55), { x: 37.2, y: floor + 0.03, z: -1.6 });

  // Work lamp on its arm: always on, dim, so the deck stays readable.
  const lampGlow = kit.mats.flat(0xffd88d, { emissive: 0xd68c40, emissiveIntensity: 1.4 });
  kit.rod([40.6, -26.6, -2.85], [41.3, -26.3, -2.4], 0.05, kit.steel());
  kit.box([0.44, 0.22, 0.3], kit.paint(0x2f6f6a), { x: 41.35, y: -26.32, z: -2.35 });
  kit.box([0.34, 0.1, 0.22], lampGlow, { x: 41.35, y: -26.47, z: -2.35 });

  // The personal locker at column 51.
  const body = kit.paint(0x214f4c);
  kit.box([1.7, 2.8, 0.1], body, { x: 51.5, y: floor + 1.4, z: -2.55 });
  for (const dx of [-0.82, 0.82])
    kit.box([0.1, 2.8, 0.9], body, { x: 51.5 + dx, y: floor + 1.4, z: -2.1 });
  kit.box([1.74, 0.12, 0.94], body, { x: 51.5, y: floor + 2.8, z: -2.1 });
  kit.box([1.74, 0.12, 0.94], body, { x: 51.5, y: floor + 0.06, z: -2.1 });
  for (const y of [1, 1.9]) kit.box([1.56, 0.08, 0.8], body, { x: 51.5, y: floor + y, z: -2.12 });
  kit.box([0.4, 0.3, 0.3], kit.paint(0xf4ebd0), { x: 51.1, y: floor + 1.2, z: -2.2 });
  kit.box([0.5, 0.5, 0.3], kit.paint(0x8a5a3a), { x: 51.85, y: floor + 2.2, z: -2.2 });
  kit.box([0.55, 0.18, 0.4], kit.paint(0xc8863c), { x: 51.4, y: floor + 0.21, z: -2.1 });

  const lockerDoor = new THREE.Group();
  lockerDoor.position.set(50.72, floor + 0.12, -1.62);
  const door = kit.mats.surface("lockerDoor", { roughness: 0.5, metalness: 0.4 });
  // The door art spans the whole panel once.
  kit.part(new THREE.BoxGeometry(1.56, 2.64, 0.08), door, lockerDoor, 0.78, 1.32, 0);
  moving.add(lockerDoor);

  return { lockerDoor };
}
