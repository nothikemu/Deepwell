/** Weather deck, beacon walk and boat landing: the silhouette and the signs of daily life. */
import * as THREE from "three";
import type { Kit } from "./kit";

export interface ExteriorResult {
  crateLid: THREE.Object3D;
  beaconLever: THREE.Object3D;
  beaconBulb: THREE.MeshStandardMaterial;
  hook: THREE.Object3D;
  anemometer: THREE.Object3D;
  vane: THREE.Object3D;
  cloths: THREE.Object3D[];
}

/** A lattice girder between two points: two chords with zigzag bracing. */
function lattice(
  kit: Kit,
  from: [number, number],
  to: [number, number],
  width: number,
  z: number,
  material: THREE.Material,
): void {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy);
  const nx = (-dy / length) * (width / 2);
  const ny = (dx / length) * (width / 2);
  const chord = (side: number): [[number, number, number], [number, number, number]] => [
    [from[0] + nx * side, from[1] + ny * side, z],
    [to[0] + nx * side, to[1] + ny * side, z],
  ];
  for (const side of [1, -1]) {
    const [a, b] = chord(side);
    kit.rod(a, b, 0.09, material);
  }
  const steps = Math.max(2, Math.round(length / width));
  for (let i = 0; i < steps; i += 1) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const side = i % 2 === 0 ? 1 : -1;
    kit.rod(
      [from[0] + dx * t0 + nx * side, from[1] + dy * t0 + ny * side, z],
      [from[0] + dx * t1 - nx * side, from[1] + dy * t1 - ny * side, z],
      0.045,
      material,
    );
  }
}

function supplyCrate(kit: Kit, moving: THREE.Object3D): THREE.Object3D {
  const x = 34.5;
  const floor = -16;
  kit.tile([1.3, 0.8, 0.9], "crate", { x, y: floor + 0.4, z: -0.85 });
  // Dark interior seen when the lid lifts, with salvage poking out.
  kit.box([1.16, 0.04, 0.78], kit.mats.flat(0x1c120c), { x, y: floor + 0.79, z: -0.85 });
  kit.box([0.5, 0.14, 0.3], kit.steel(0x9aa3a8), {
    x: x - 0.25,
    y: floor + 0.84,
    z: -0.85,
    rz: 0.2,
  });
  kit.batch.add(new THREE.TorusGeometry(0.17, 0.05, 5, 12), kit.paint(0xda8760), {
    x: x + 0.25,
    y: floor + 0.86,
    z: -0.8,
    rx: Math.PI / 2.4,
  });
  kit.box([0.4, 0.1, 0.36], kit.paint(0xf4ebd0), {
    x: x + 0.05,
    y: floor + 0.86,
    z: -0.98,
    ry: 0.4,
  });

  const lid = new THREE.Group();
  lid.position.set(x, floor + 0.82, -1.3);
  kit.part(new THREE.BoxGeometry(1.36, 0.14, 0.94), kit.mats.surface("crate"), lid, 0, 0.05, 0.45);
  moving.add(lid);
  return lid;
}

function chalkPost(kit: Kit): void {
  // A low bulkhead beside the ladder with a chalk arrow pointing down to it.
  kit.tile([2.2, 1.6, 0.3], "worksWall", { x: 37, y: -15.2, z: -2.65 });
  kit.box([2.4, 0.14, 0.4], kit.steel(), { x: 37, y: -14.36, z: -2.65 });
  kit.card(1.9, 0.95, "chalkArrow", { x: 37.1, y: -15.1, z: -2.46 }, { emissive: 0x555248 });
}

function crane(kit: Kit, moving: THREE.Object3D): THREE.Object3D {
  const yellow = kit.mats.surface("craneYellow", { roughness: 0.55, metalness: 0.45 });
  const floor = -16;
  const z = -2.55;
  kit.tile([2.4, 1.3, 1], "craneYellow", { x: 66, y: floor + 0.65, z }, { metalness: 0.45 });
  kit.card(1.2, 1.6, "numeralSix", { x: 66, y: floor + 0.7, z: z + 0.52 });
  lattice(kit, [66, floor + 1.3], [66, floor + 8], 1.1, z, yellow);
  kit.tile([1.8, 1.5, 1], "craneYellow", { x: 66.2, y: floor + 8.6, z });
  kit.box([0.9, 0.7, 0.05], kit.mats.flat(0x101c30, { roughness: 0.15, metalness: 0.7 }), {
    x: 65.8,
    y: floor + 8.75,
    z: z + 0.53,
  });
  // The broad diagonal jib.
  const tip: [number, number] = [46.5, floor + 13.4];
  lattice(kit, [65.4, floor + 8.9], tip, 1.0, z, yellow);
  // Counter jib and weights.
  lattice(kit, [66.8, floor + 8.9], [71.2, floor + 9.8], 0.8, z, yellow);
  kit.box([1.4, 1.2, 0.9], kit.paint(0x394a55), { x: 71.4, y: floor + 9.2, z });
  kit.box([1.4, 0.25, 0.95], kit.paint(0x2b343c), { x: 71.4, y: floor + 9.2, z });
  // Stays and winch.
  const cable = kit.steel(0x2b343c);
  kit.rod([66, floor + 12, z], [tip[0], tip[1], z], 0.03, cable);
  kit.rod([66, floor + 12, z], [71.4, floor + 9.8, z], 0.03, cable);
  kit.rod([66, floor + 9, z], [66, floor + 12, z], 0.1, yellow);
  kit.cylinder(
    0.55,
    0.55,
    0.7,
    kit.steel(0x73808a),
    { x: 67.3, y: floor + 2, z: -2, rx: Math.PI / 2 },
    16,
  );
  kit.cylinder(
    0.3,
    0.3,
    0.9,
    kit.paint(0xa9523c),
    { x: 67.3, y: floor + 2, z: -2, rx: Math.PI / 2 },
    12,
  );
  kit.rod([67.3, floor + 2.5, -2], [65.6, floor + 8.6, z], 0.025, cable);

  // Hook hanging from the tip, gently swaying.
  const hook = new THREE.Group();
  hook.position.set(tip[0], tip[1], z);
  const length = 5.6;
  kit.part(new THREE.CylinderGeometry(0.025, 0.025, length, 5), cable, hook, 0, -length / 2, 0);
  kit.part(
    new THREE.BoxGeometry(0.34, 0.4, 0.3),
    kit.mats.surface("hazard"),
    hook,
    0,
    -length - 0.2,
    0,
  );
  kit.part(
    new THREE.TorusGeometry(0.2, 0.06, 6, 14, Math.PI * 1.5),
    kit.steel(0x9aa3a8),
    hook,
    0,
    -length - 0.6,
    0,
  );
  moving.add(hook);
  return hook;
}

function mast(kit: Kit, moving: THREE.Object3D): THREE.Object3D {
  const x = 15.5;
  const floor = -16;
  const steel = kit.steel(0x9aa3a8);
  lattice(kit, [x, floor], [x, floor + 8.4], 0.7, -2.4, steel);
  kit.rod([x, floor + 8.4, -2.4], [x, floor + 10.2, -2.4], 0.05, steel);
  kit.rod([x - 0.8, floor + 7.6, -2.4], [x + 0.8, floor + 7.6, -2.4], 0.04, steel);
  kit.box([0.1, 0.7, 0.1], steel, { x: x - 0.8, y: floor + 7.9, z: -2.4 });
  kit.box([0.1, 0.7, 0.1], steel, { x: x + 0.8, y: floor + 7.9, z: -2.4 });
  for (const end of [12.4, 18.8])
    kit.rod([x, floor + 8, -2.4], [end, floor, -2.7], 0.015, kit.steel(0x394a55));
  // Manual rack at the base.
  kit.box([0.9, 0.8, 0.4], kit.paint(0x2f6f6a), { x: x + 0.1, y: floor + 0.9, z: -1.9 });
  kit.box([0.4, 0.24, 0.05], kit.paint(0xf4ebd0), { x: x + 0.1, y: floor + 1, z: -1.68 });

  const cups = new THREE.Group();
  cups.position.set(x, floor + 10.25, -2.4);
  for (let i = 0; i < 3; i += 1) {
    const arm = new THREE.Group();
    arm.rotation.y = (i * Math.PI * 2) / 3;
    kit.part(new THREE.BoxGeometry(0.7, 0.04, 0.04), steel, arm, 0.35, 0, 0);
    kit.part(
      new THREE.SphereGeometry(0.14, 8, 6, 0, Math.PI),
      kit.paint(0xc44757),
      arm,
      0.72,
      0,
      0,
    );
    cups.add(arm);
  }
  moving.add(cups);
  return cups;
}

function awning(kit: Kit, moving: THREE.Object3D): THREE.Object3D[] {
  const floor = -16;
  const post = kit.steel(0x73808a);
  for (const x of [19.3, 27.7]) kit.box([0.18, 3.6, 0.18], post, { x, y: floor + 1.8, z: -1.6 });
  kit.tile(
    [9.6, 0.18, 2.2],
    "corrugated",
    { x: 23.5, y: floor + 3.7, z: -1.7, rz: -0.03 },
    { metalness: 0.5, roughness: 0.45 },
  );
  kit.box([9.8, 0.14, 0.14], kit.steel(0x394a55), {
    x: 23.5,
    y: floor + 3.55,
    z: -0.62,
    rz: -0.03,
  });
  kit.rod([19.4, floor + 2.85, -1], [27.6, floor + 2.7, -1], 0.025, kit.mats.surface("rope"));

  const cloths: THREE.Object3D[] = [];
  const items: [
    number,
    number,
    number,
    "fabricCream" | "fabricBlue" | "fabricRed" | "fabricAmber",
  ][] = [
    [20.6, 1.0, 1.1, "fabricCream"],
    [22.2, 0.7, 0.8, "fabricBlue"],
    [23.6, 1.3, 1.2, "fabricRed"],
    [25.3, 0.6, 0.6, "fabricAmber"],
    [26.5, 0.9, 1.0, "fabricCream"],
  ];
  for (const [x, w, h, texture] of items) {
    const sag = floor + 2.85 - ((x - 19.4) / 8.2) * 0.15;
    const hang = new THREE.Group();
    hang.position.set(x, sag, -1);
    kit.part(new THREE.BoxGeometry(w, h, 0.05), kit.mats.surface(texture), hang, 0, -h / 2, 0);
    for (const dx of [-w / 2 + 0.1, w / 2 - 0.1]) {
      kit.part(new THREE.BoxGeometry(0.09, 0.18, 0.12), kit.paint(0x9a6a45), hang, dx, 0.02, 0);
    }
    moving.add(hang);
    cloths.push(hang);
  }
  return cloths;
}

function deckFittings(kit: Kit): void {
  const floor = -16;
  for (const x of [13.4, 42.6, 80.4]) {
    kit.cylinder(0.18, 0.24, 0.55, kit.steel(0x394a55), { x, y: floor + 0.28, z: -1.6 });
    kit.cylinder(0.28, 0.28, 0.12, kit.steel(0x394a55), { x, y: floor + 0.6, z: -1.6 });
  }
  for (const x of [46.8, 75.4]) {
    kit.cylinder(0.22, 0.22, 1, kit.steel(0x73808a), { x, y: floor + 0.5, z: -2.2 });
    kit.cylinder(0.48, 0.34, 0.3, kit.steel(0x9aa3a8), { x, y: floor + 1.08, z: -2.2 }, 14);
  }
  // Hose reel and a barrel of rainwater.
  kit.batch.add(new THREE.TorusGeometry(0.46, 0.14, 8, 18), kit.paint(0x203d3b), {
    x: 48.6,
    y: floor + 0.95,
    z: -2.55,
  });
  kit.batch.add(new THREE.TorusGeometry(0.24, 0.1, 8, 14), kit.paint(0x203d3b), {
    x: 48.6,
    y: floor + 0.95,
    z: -2.52,
  });
  kit.cylinder(0.55, 0.55, 1.3, kit.paint(0x2f6f6a), { x: 29.6, y: floor + 0.65, z: -2.2 }, 14);
  kit.cylinder(0.58, 0.58, 0.08, kit.steel(0x394a55), { x: 29.6, y: floor + 1.3, z: -2.2 }, 14);
  // A planter of salt greens.
  kit.tile([2.2, 0.5, 0.7], "wood", { x: 25.4, y: floor + 0.25, z: -2.35 });
  const greens = [kit.paint(0x4f8360), kit.paint(0xa6c680), kit.paint(0x3d6b4e)];
  for (let i = 0; i < 14; i += 1) {
    kit.batch.add(new THREE.IcosahedronGeometry(0.17 + (i % 3) * 0.05, 0), greens[i % 3]!, {
      x: 24.5 + i * 0.14,
      y: floor + 0.6 + (i % 2) * 0.1,
      z: -2.35 + ((i * 7) % 5) * 0.08 - 0.16,
    });
  }
  // Scattered salvage, so the deck looks used.
  kit.tile([0.9, 0.75, 0.7], "crate", { x: 76.4, y: floor + 0.37, z: -2 });
  kit.box([1.1, 0.12, 0.5], kit.steel(0x73808a), { x: 77.6, y: floor + 0.06, z: -1.7, ry: 0.3 });
  kit.batch.add(new THREE.TorusGeometry(0.3, 0.09, 6, 14), kit.mats.surface("rope"), {
    x: 79,
    y: floor + 0.09,
    z: -1.6,
    rx: Math.PI / 2,
  });
}

function beaconWalk(kit: Kit, moving: THREE.Object3D) {
  const floor = -9;
  // A bench and a spyglass toward the coast.
  kit.tile([1.8, 0.14, 0.6], "wood", { x: 37.3, y: floor + 0.5, z: -1.35 });
  for (const dx of [-0.75, 0.75])
    kit.box([0.1, 0.45, 0.5], kit.steel(0x394a55), { x: 37.3 + dx, y: floor + 0.22, z: -1.35 });
  const brass = kit.mats.surface("brass", { roughness: 0.3, metalness: 0.75 });
  for (const [dx, tilt] of [
    [-0.25, 0.35],
    [0.25, -0.35],
    [0, 0],
  ] as const) {
    kit.rod([40.4, floor + 1.2, -1.2], [40.4 + dx, floor, -1.2 + tilt], 0.035, kit.steel(0x2b343c));
  }
  kit.cylinder(0.13, 0.18, 0.9, brass, {
    x: 40.55,
    y: floor + 1.32,
    z: -1.2,
    rz: -Math.PI / 2 + 0.14,
  });
  kit.cylinder(0.09, 0.09, 0.3, brass, {
    x: 39.98,
    y: floor + 1.24,
    z: -1.2,
    rz: -Math.PI / 2 + 0.14,
  });

  // Beacon switch at column 48.
  kit.box([0.14, 1.3, 0.14], kit.steel(0x394a55), { x: 48.5, y: floor + 0.65, z: -1.35 });
  kit.box([0.6, 0.55, 0.3], kit.paint(0x2f6f6a), { x: 48.5, y: floor + 1.45, z: -1.3 });
  kit.box([0.34, 0.2, 0.04], kit.paint(0xf4ebd0), { x: 48.5, y: floor + 1.3, z: -1.13 });
  const lever = new THREE.Group();
  lever.position.set(48.5, floor + 1.55, -1.12);
  kit.part(new THREE.BoxGeometry(0.1, 0.34, 0.08), kit.paint(0xc44757), lever, 0, 0.14, 0.02);
  kit.part(new THREE.SphereGeometry(0.09, 8, 6), kit.paint(0xc44757), lever, 0, 0.32, 0.02);
  moving.add(lever);

  // The beacon lantern.
  const x = 58;
  kit.box([1.3, 1.5, 1], kit.paint(0x394a55), { x, y: floor + 0.75, z: -1.7 });
  kit.box([1.5, 0.16, 1.2], brass, { x, y: floor + 1.56, z: -1.7 });
  const bulb = kit.mats.own(
    new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xffd88d, emissiveIntensity: 1.5 }),
  );
  kit.batch.add(new THREE.CylinderGeometry(0.26, 0.26, 0.7, 10), bulb, {
    x,
    y: floor + 2.05,
    z: -1.7,
  });
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    kit.box([0.07, 1, 0.07], brass, {
      x: x + Math.cos(a) * 0.55,
      y: floor + 2.12,
      z: -1.7 + Math.sin(a) * 0.45,
    });
  }
  kit.cylinder(0.1, 0.78, 0.55, kit.paint(0x522e32), { x, y: floor + 2.9, z: -1.7 }, 12);
  kit.cylinder(0.04, 0.04, 0.6, kit.steel(), { x, y: floor + 3.4, z: -1.7 });

  // Weathervane.
  kit.box([0.08, 2, 0.08], kit.steel(0x73808a), { x: 61.5, y: floor + 1, z: -1.8 });
  const vane = new THREE.Group();
  vane.position.set(61.5, floor + 2.1, -1.8);
  kit.part(new THREE.BoxGeometry(0.9, 0.05, 0.05), kit.steel(), vane, 0, 0, 0);
  kit.part(new THREE.BoxGeometry(0.28, 0.24, 0.03), kit.paint(0xc44757), vane, -0.45, 0, 0);
  kit.part(new THREE.ConeGeometry(0.1, 0.24, 6), kit.steel(), vane, 0.5, 0, 0).rotation.z =
    -Math.PI / 2;
  moving.add(vane);

  return { lever, bulb, vane };
}

function landing(kit: Kit): void {
  const floor = -36;
  for (const x of [72.5, 83.5]) {
    kit.cylinder(0.2, 0.26, 0.6, kit.steel(0x2b343c), { x, y: floor + 0.3, z: -1.7 });
    kit.cylinder(0.32, 0.32, 0.12, kit.steel(0x2b343c), { x, y: floor + 0.66, z: -1.7 });
  }
  for (const x of [74, 79, 84]) {
    kit.batch.add(new THREE.TorusGeometry(0.55, 0.22, 8, 18), kit.paint(0x1c2126), {
      x,
      y: floor - 0.95,
      z: 0.55,
    });
    kit.rod([x, floor - 0.1, 0.55], [x, floor - 0.45, 0.55], 0.03, kit.mats.surface("rope"));
  }
  kit.batch.add(new THREE.TorusGeometry(0.4, 0.1, 6, 16), kit.mats.surface("rope"), {
    x: 77,
    y: floor + 0.11,
    z: -1.5,
    rx: Math.PI / 2,
  });
  kit.batch.add(new THREE.TorusGeometry(0.34, 0.1, 6, 16), kit.mats.surface("rope"), {
    x: 77,
    y: floor + 0.28,
    z: -1.5,
    rx: Math.PI / 2,
  });
  // Signal post by the water.
  kit.box([0.14, 2.6, 0.14], kit.steel(0x394a55), { x: 85.2, y: floor + 1.3, z: -1.8 });
  kit.box([0.5, 0.4, 0.3], kit.paint(0x2f6f6a), { x: 85.2, y: floor + 2.7, z: -1.8 });
  kit.box(
    [0.3, 0.2, 0.05],
    kit.mats.flat(0xffd88d, { emissive: 0xd68c40, emissiveIntensity: 1.2 }),
    {
      x: 85.2,
      y: floor + 2.7,
      z: -1.62,
    },
  );
  // Oars leaning against the wall.
  for (const dx of [0, 0.3]) {
    kit.rod([73.2 + dx, floor, -2.4], [73.9 + dx, floor + 2.6, -2.8], 0.05, kit.paint(0xb99b72));
    kit.box([0.22, 0.7, 0.06], kit.paint(0xb99b72), {
      x: 73.3 + dx,
      y: floor + 0.35,
      z: -2.42,
      rz: -0.26,
    });
  }
}

export function buildExterior(kit: Kit, moving: THREE.Object3D): ExteriorResult {
  const crateLid = supplyCrate(kit, moving);
  chalkPost(kit);
  const hook = crane(kit, moving);
  const anemometer = mast(kit, moving);
  const cloths = awning(kit, moving);
  deckFittings(kit);
  const beacon = beaconWalk(kit, moving);
  landing(kit);
  return {
    crateLid,
    hook,
    anemometer,
    cloths,
    beaconLever: beacon.lever,
    beaconBulb: beacon.bulb,
    vane: beacon.vane,
  };
}
