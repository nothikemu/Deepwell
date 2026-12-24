/**
 * One chunk of the sea in cross section: rock faces toward the camera, lit rims where rock meets
 * water, side faces for depth and a dim back wall inside caves. World y is minus the row.
 */
import * as THREE from "three";
import { CHUNK, REGIONS, regionIndexAt, Rock } from "../../content/sea";
import { positiveMod } from "../../core/math";
import { hashCell } from "../../core/random";
import { cellAt, type SeaEdits, type Terrain } from "../../sim/dive/terrain";
import { TILES_PER_ROW } from "../textures/rocks";

export const FRONT = 0.5;
const BACK = -0.7;
const WALL = -1.9;
/** Cells per atlas tile edge; one cell covers a sixteenth of the atlas. */
const CELL_UV = 1 / (TILES_PER_ROW * 4);
const RIM = 0.09;

type Vec = [number, number, number];
type Uv = [number, number, number, number];

function uvFor(rock: number, x: number, y: number): Uv {
  const tile = rock - 1;
  const u0 = (tile % TILES_PER_ROW) / TILES_PER_ROW + positiveMod(x, 4) * CELL_UV;
  const top = Math.floor(tile / TILES_PER_ROW) / TILES_PER_ROW + positiveMod(y, 4) * CELL_UV;
  return [u0, 1 - top - CELL_UV, u0 + CELL_UV, 1 - top];
}

class Faces {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colours: number[] = [];

  /** Corners run counter clockwise seen from the side the normal points to. */
  quad(corners: [Vec, Vec, Vec, Vec], normal: Vec, uv: Uv, light: number): void {
    const [u0, v0, u1, v1] = uv;
    const tex: [number, number][] = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.positions.push(...corners[i]!);
      this.normals.push(...normal);
      this.uvs.push(...tex[i]!);
      this.colours.push(light, light, light);
    }
  }

  geometry(): THREE.BufferGeometry | null {
    if (this.positions.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export interface ChunkGeometry {
  rock: THREE.BufferGeometry | null;
  wall: THREE.BufferGeometry | null;
}

export function buildChunk(
  terrain: Terrain,
  edits: SeaEdits,
  cx: number,
  cy: number,
): ChunkGeometry {
  const water = (x: number, y: number) => cellAt(edits, terrain, x, y) === Rock.water;
  const rock = new Faces();
  const wall = new Faces();

  for (let y = Math.max(0, cy * CHUNK); y < (cy + 1) * CHUNK; y += 1) {
    for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x += 1) {
      const id = cellAt(edits, terrain, x, y);
      const top = -y;
      const bottom = -y - 1;
      if (id === Rock.water) {
        // Caves keep a dim wall behind them so they read as rooms, not holes in the sea.
        let solid = 0;
        for (let dy = -2; dy <= 2; dy += 1) {
          for (let dx = -2; dx <= 2; dx += 1) if (!water(x + dx, y + dy)) solid += 1;
        }
        if (solid >= 6) {
          const spec = REGIONS[regionIndexAt(y)]!;
          wall.quad(
            [
              [x, bottom, WALL],
              [x + 1, bottom, WALL],
              [x + 1, top, WALL],
              [x, top, WALL],
            ],
            [0, 0, 1],
            uvFor(spec.rock, x + 2, y + 1),
            0.1 + Math.min(solid, 14) * 0.006,
          );
        }
        continue;
      }

      const openUp = water(x, y - 1);
      const openDown = water(x, y + 1);
      const openLeft = water(x - 1, y);
      const openRight = water(x + 1, y);
      const exposed = openUp || openDown || openLeft || openRight;
      const near =
        exposed ||
        water(x - 1, y - 1) ||
        water(x + 1, y - 1) ||
        water(x - 1, y + 1) ||
        water(x + 1, y + 1) ||
        water(x, y - 2) ||
        water(x, y + 2) ||
        water(x - 2, y) ||
        water(x + 2, y);
      const tone =
        (exposed ? 1 : near ? 0.55 : 0.3) * (0.9 + hashCell(terrain.seed, x, y, 11) * 0.2);
      const uv = uvFor(id, x, y);

      rock.quad(
        [
          [x, bottom, FRONT],
          [x + 1, bottom, FRONT],
          [x + 1, top, FRONT],
          [x, top, FRONT],
        ],
        [0, 0, 1],
        uv,
        tone,
      );
      const rim = (x0: number, y0: number, x1: number, y1: number, light: number) =>
        rock.quad(
          [
            [x0, y0, FRONT + 0.004],
            [x1, y0, FRONT + 0.004],
            [x1, y1, FRONT + 0.004],
            [x0, y1, FRONT + 0.004],
          ],
          [0, 0, 1],
          uv,
          light,
        );
      if (openUp) {
        rock.quad(
          [
            [x, top, FRONT],
            [x + 1, top, FRONT],
            [x + 1, top, BACK],
            [x, top, BACK],
          ],
          [0, 1, 0],
          uv,
          1.25,
        );
        rim(x, top - RIM, x + 1, top, 1.9);
      }
      if (openDown) {
        rock.quad(
          [
            [x, bottom, BACK],
            [x + 1, bottom, BACK],
            [x + 1, bottom, FRONT],
            [x, bottom, FRONT],
          ],
          [0, -1, 0],
          uv,
          0.4,
        );
        rim(x, bottom, x + 1, bottom + RIM, 0.3);
      }
      if (openLeft) {
        rock.quad(
          [
            [x, bottom, BACK],
            [x, bottom, FRONT],
            [x, top, FRONT],
            [x, top, BACK],
          ],
          [-1, 0, 0],
          uv,
          0.7,
        );
        rim(x, bottom, x + RIM, top, 1.35);
      }
      if (openRight) {
        rock.quad(
          [
            [x + 1, bottom, FRONT],
            [x + 1, bottom, BACK],
            [x + 1, top, BACK],
            [x + 1, top, FRONT],
          ],
          [1, 0, 0],
          uv,
          0.7,
        );
        rim(x + 1 - RIM, bottom, x + 1, top, 0.55);
      }
    }
  }
  return { rock: rock.geometry(), wall: wall.geometry() };
}
