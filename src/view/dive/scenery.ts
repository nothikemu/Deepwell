/**
 * What stands far back in each field: girders, shelving, ice, chimneys, panes, roots, chains and
 * lit windows. It never collides; it tells the fields apart at a glance.
 */
import * as THREE from "three";
import { CHUNK, regionIndexAt, SEA_HALF_WIDTH, SEA_DEPTH } from "../../content/sea";
import { hashCell } from "../../core/random";
import { StaticBatch } from "../geo";
import type { Materials } from "../materials";
import { Kit } from "../models/kit";

/** Spots tried per chunk. */
const SPOTS = 14;

type Draw = (kit: Kit, x: number, y: number, roll: (n: number) => number) => void;

const Z = -2.7;

const rod = (kit: Kit, colour: number, from: [number, number], to: [number, number], r: number) =>
  kit.rod([from[0], from[1], Z], [to[0], to[1], Z], r, kit.paint(colour), 5);

/** One draw per field, in order B01 to B10. */
const SCENERY: readonly Draw[] = [
  // Truss and drums under the legs.
  (kit, x, y, roll) => {
    const w = 2 + roll(1) * 3;
    rod(kit, 0x25424a, [x, y], [x + w, y], 0.14);
    rod(kit, 0x25424a, [x, y - 2], [x + w, y - 2], 0.14);
    for (let k = 0; k < w - 0.5; k += 1.4)
      rod(kit, 0x25424a, [x + k, y], [x + k + 0.9, y - 2], 0.08);
    if (roll(2) > 0.6)
      kit.cylinder(0.6, 0.6, 1.3, kit.paint(0x5a3c34), { x: x + 1, y: y - 3.4, z: Z, rz: 1.4 });
  },
  // Deep kelp stands.
  (kit, x, y, roll) => {
    for (let s = 0; s < 3; s += 1) {
      let px = x + s * 0.8;
      const length = 5 + Math.floor(roll(3 + s) * 7);
      for (let k = 0; k < length; k += 1) {
        const next = x + s * 0.8 + Math.sin(k * 0.8 + s + roll(1) * 6) * 0.5;
        rod(kit, s === 1 ? 0x4d5a1e : 0x3a4a1c, [px, y + k], [next, y + k + 1], 0.09);
        if (k % 3 === 2)
          kit.box([0.55, 0.14, 0.05], kit.paint(0x5c6a22), {
            x: next + 0.3,
            y: y + k + 1,
            z: Z,
            rz: 0.5,
          });
        px = next;
      }
    }
  },
  // Rusted beams and broken stair flights.
  (kit, x, y, roll) => {
    for (let k = 0; k < 5; k += 1) {
      kit.box([1.1, 0.28, 0.5], kit.paint(0x6a3a2a), { x: x + k * 0.9, y: y - k * 0.6, z: Z });
    }
    if (roll(2) > 0.5)
      kit.box([0.34, 6, 0.34], kit.paint(0x54302a), { x, y: y - 2, z: Z - 0.3, rz: 0.08 });
  },
  // Shelving stacked with undelivered parcels.
  (kit, x, y, roll) => {
    for (const dx of [0, 3.4])
      kit.box([0.14, 4.2, 0.3], kit.paint(0x34404e), { x: x + dx, y, z: Z });
    for (let shelf = 0; shelf < 4; shelf += 1) {
      const sy = y - 1.8 + shelf * 1.2;
      kit.box([3.5, 0.1, 0.5], kit.paint(0x34404e), { x: x + 1.7, y: sy, z: Z });
      for (let p = 0; p < 4; p += 1) {
        if (roll(shelf * 4 + p) > 0.55) continue;
        kit.box([0.55, 0.5, 0.4], kit.paint(0x6e5a44), {
          x: x + 0.5 + p * 0.8,
          y: sy + 0.32,
          z: Z,
          rz: (roll(p + 9) - 0.5) * 0.2,
        });
      }
    }
  },
  // Ice pillars and icicles.
  (kit, x, y, roll) => {
    const ice = kit.mats.flat(0x6f9fc0, { roughness: 0.2, metalness: 0.3 });
    for (let k = 0; k < 5; k += 1) {
      const h = 0.8 + roll(k) * 2.4;
      kit.cylinder(0.22, 0.01, h, ice, { x: x + k * 0.55, y: y - h / 2, z: Z }, 6);
    }
    kit.box([3, 0.35, 0.8], ice, { x: x + 1.1, y: y + 0.1, z: Z });
  },
  // Chimney stacks with a dull glow in the mouth.
  (kit, x, y, roll) => {
    const h = 4 + roll(1) * 4;
    kit.box([1.3, h, 1], kit.paint(0x4a2a2a), { x, y, z: Z });
    for (let k = -h / 2 + 0.4; k < h / 2; k += 0.8) {
      kit.box([1.36, 0.06, 1.04], kit.paint(0x2a1a1c), { x, y: y + k, z: Z });
    }
    kit.box(
      [0.6, 0.5, 0.1],
      kit.mats.flat(0x3a1408, { emissive: 0xc4501a, emissiveIntensity: 0.45 }),
      { x, y: y - h / 2 + 0.7, z: Z + 0.52 },
    );
  },
  // Tall panes in thin frames.
  (kit, x, y, roll) => {
    const pane = kit.mats.flat(0x5fa898, { roughness: 0.05, metalness: 0.7, transparent: false });
    const h = 3 + roll(1) * 3;
    for (let k = 0; k < 3; k += 1) {
      kit.box([0.7, h - k * 0.5, 0.06], pane, {
        x: x + k * 0.95,
        y,
        z: Z - k * 0.2,
        rz: (roll(k + 2) - 0.5) * 0.12,
      });
      kit.box([0.06, h - k * 0.5 + 0.2, 0.1], kit.paint(0x1d3b36), {
        x: x + k * 0.95 - 0.4,
        y,
        z: Z - k * 0.2 + 0.05,
      });
    }
  },
  // Hanging root clusters.
  (kit, x, y, roll) => {
    for (let k = 0; k < 6; k += 1) {
      const length = 2 + roll(k) * 4;
      const tip = x + k * 0.45 + (roll(k + 6) - 0.5) * 1.6;
      rod(kit, 0x4a3826, [x + k * 0.45, y], [tip, y - length], 0.07);
      rod(
        kit,
        0x4a3826,
        [(x + k * 0.45 + tip) / 2, y - length / 2],
        [tip + 0.7, y - length * 0.8],
        0.04,
      );
    }
    if (roll(12) > 0.5)
      kit.cylinder(0.3, 0.3, 0.3, kit.paint(0x8a3a3a), { x: x + 1.2, y: y - 3, z: Z + 0.2 });
  },
  // Chains and idle counterweights.
  (kit, x, y, roll) => {
    const length = 4 + roll(1) * 6;
    for (let k = 0; k < length; k += 0.45) {
      kit.box([k % 0.9 < 0.45 ? 0.22 : 0.08, 0.36, 0.14], kit.paint(0x5a5040), {
        x,
        y: y + k,
        z: Z,
      });
    }
    kit.box([1.3, 1.5, 0.9], kit.paint(0x4a4434), { x, y: y - 0.7, z: Z });
    kit.box([1.4, 0.16, 1], kit.paint(0xa9853c), { x, y: y - 0.2, z: Z });
  },
  // Far windows, a few of them still lit.
  (kit, x, y, roll) => {
    kit.box([3.6, 3, 0.4], kit.paint(0x141826), { x: x + 1.2, y, z: Z - 0.3 });
    for (let k = 0; k < 6; k += 1) {
      const lit = roll(k) > 0.78;
      const glass = lit
        ? kit.mats.flat(0x4a3a18, { emissive: 0xffc870, emissiveIntensity: 0.55 })
        : kit.paint(0x252c44);
      kit.box([0.44, 0.58, 0.1], glass, {
        x: x + (k % 3) * 1.1,
        y: y - 0.6 + Math.floor(k / 3) * 1.25,
        z: Z,
      });
    }
  },
];

export function chunkScenery(seed: number, cx: number, cy: number, mats: Materials): THREE.Group {
  const batch = new StaticBatch(mats.tinted);
  const kit = new Kit(mats, batch);
  for (let i = 0; i < SPOTS; i += 1) {
    const roll = (n: number) => hashCell(seed, cx * 64 + i, cy * 64 + n, 41);
    const x = cx * CHUNK + Math.floor(roll(20) * CHUNK);
    const row = cy * CHUNK + Math.floor(roll(21) * CHUNK);
    if (row < 6 || row >= SEA_DEPTH || x < -SEA_HALF_WIDTH || x >= SEA_HALF_WIDTH) continue;
    SCENERY[regionIndexAt(row)]!(kit, x + 0.5, -row - 0.5, roll);
  }
  const group = batch.build({ cast: false, receive: false });
  return group;
}
