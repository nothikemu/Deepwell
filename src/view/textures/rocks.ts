/**
 * The rock atlas: fourteen 64 px tiles, one per rock, each covering 4x4 cells so the pattern does
 * not repeat from cell to cell. Tile n holds rock id n + 1. Heights give lamp-lit relief.
 */
import { ROCKS } from "../../content/sea";
import type { PixelCanvas } from "./pixels";

export const ATLAS_SIZE = 256;
export const TILE = 64;
export const TILES_PER_ROW = 4;

type Random = () => number;
type Put = (x: number, y: number, colour: string, lift?: number) => void;

const hex = (value: number) => `#${value.toString(16).padStart(6, "0")}`;

/** Shift a colour toward white (positive) or black (negative). */
export function shade(colour: number, amount: number): string {
  const target = amount > 0 ? 255 : 0;
  const t = Math.abs(amount);
  const channel = (shift: number) => {
    const v = (colour >> shift) & 255;
    return Math.round(v + (target - v) * t);
  };
  return hex((channel(16) << 16) | (channel(8) << 8) | channel(0));
}

const wrap = (v: number) => ((Math.floor(v) % TILE) + TILE) % TILE;

function speckle(put: Put, colour: string, count: number, random: Random, lift?: number) {
  for (let i = 0; i < count; i += 1) put(random() * TILE, random() * TILE, colour, lift);
}

/** A wandering line: cracks, veins, roots. */
function wander(
  put: Put,
  random: Random,
  x: number,
  y: number,
  length: number,
  colour: string,
  drift: [number, number],
  lift?: number,
) {
  let cx = x;
  let cy = y;
  for (let i = 0; i < length; i += 1) {
    put(cx, cy, colour, lift);
    cx += drift[0] + (random() - 0.5) * 1.4;
    cy += drift[1] + (random() - 0.5) * 1.4;
  }
}

function blot(put: Put, x: number, y: number, r: number, colour: string, lift?: number) {
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      if (dx * dx + dy * dy <= r * r) put(x + dx, y + dy, colour, lift);
    }
  }
}

type Painter = (put: Put, random: Random, base: number) => void;

const PAINTERS: readonly Painter[] = [
  // Sand: ripples and pebbles.
  (put, random, base) => {
    speckle(put, shade(base, -0.18), 420, random);
    speckle(put, shade(base, 0.22), 260, random);
    for (let row = 6; row < TILE; row += 11) {
      for (let x = 0; x < TILE; x += 1) {
        const y = row + Math.sin((x / TILE) * Math.PI * 4 + row) * 1.6;
        put(x, y, shade(base, -0.24), -0.6);
        put(x, y + 1, shade(base, 0.2), 0.6);
      }
    }
    for (let i = 0; i < 9; i += 1) {
      const x = random() * TILE;
      const y = random() * TILE;
      blot(put, x, y, 1, shade(base, -0.3), 1.2);
      put(x, y - 1, shade(base, 0.3), 1.6);
    }
  },
  // Silt: soft blotches.
  (put, random, base) => {
    for (let i = 0; i < 26; i += 1) {
      blot(
        put,
        random() * TILE,
        random() * TILE,
        2 + random() * 3,
        shade(base, random() - 0.5 > 0 ? 0.1 : -0.14),
        -0.2,
      );
    }
    speckle(put, shade(base, -0.28), 180, random);
    speckle(put, shade(base, 0.24), 90, random, 0.5);
  },
  // Chalk: bedding lines and shells.
  (put, random, base) => {
    speckle(put, shade(base, -0.12), 300, random);
    speckle(put, shade(base, 0.3), 200, random);
    for (const row of [9, 25, 38, 55]) {
      for (let x = 0; x < TILE; x += 1) {
        const y = row + Math.sin(x / 9 + row) * 1.2;
        put(x, y, shade(base, -0.3), -0.8);
        put(x, y - 1, shade(base, 0.25), 0.8);
      }
    }
    for (let i = 0; i < 5; i += 1) {
      const x = random() * TILE;
      const y = random() * TILE;
      for (let a = 0; a <= Math.PI; a += 0.5) {
        put(x + Math.cos(a) * 3, y - Math.sin(a) * 3, shade(base, -0.34), 0.8);
      }
      put(x, y - 1, shade(base, -0.34));
    }
  },
  // Iron seam: rust with orange veins.
  (put, random, base) => {
    speckle(put, shade(base, -0.35), 600, random, -0.4);
    speckle(put, shade(base, 0.14), 200, random);
    for (let i = 0; i < 9; i += 1) {
      wander(put, random, random() * TILE, random() * TILE, 26, "#e0803c", [0.9, 0.45], 1.4);
      wander(put, random, random() * TILE, random() * TILE, 14, "#f2b266", [0.8, -0.5], 1.8);
    }
    speckle(put, "#ffd9a0", 26, random, 2);
  },
  // Clay: wavy bands.
  (put, random, base) => {
    for (let y = 0; y < TILE; y += 1) {
      for (let x = 0; x < TILE; x += 1) {
        const band = Math.floor((y + Math.sin((x / TILE) * Math.PI * 2) * 3) / 8) % 3;
        put(x, y, shade(base, [0, -0.16, 0.1][(band + 3) % 3]!), [0, -0.5, 0.5][(band + 3) % 3]);
      }
    }
    speckle(put, shade(base, -0.3), 160, random);
    speckle(put, shade(base, 0.2), 90, random);
  },
  // Ice: pale faces and white cracks.
  (put, random, base) => {
    for (let i = 0; i < 14; i += 1) {
      blot(
        put,
        random() * TILE,
        random() * TILE,
        3 + random() * 4,
        shade(base, random() > 0.5 ? 0.18 : -0.12),
        0.3,
      );
    }
    for (let i = 0; i < 7; i += 1) {
      wander(put, random, random() * TILE, random() * TILE, 22, "#f4fdff", [0.55, 0.75], -0.8);
    }
    for (let i = 0; i < 5; i += 1) {
      wander(put, random, random() * TILE, random() * TILE, 16, shade(base, -0.3), [-0.7, 0.6], -1);
    }
    speckle(put, "#ffffff", 46, random, 1);
  },
  // Basalt: columns.
  (put, random, base) => {
    speckle(put, shade(base, 0.12), 380, random);
    speckle(put, shade(base, -0.3), 380, random);
    for (let column = 0; column < TILE; column += 13) {
      let jitter = 0;
      for (let y = 0; y < TILE; y += 1) {
        if (y % 9 === 0) jitter = Math.floor(random() * 3) - 1;
        put(column + jitter, y, shade(base, -0.55), -1.6);
        put(column + jitter + 1, y, shade(base, 0.2), 1.2);
      }
      const cut = Math.floor(random() * TILE);
      for (let x = 0; x < 12; x += 1) put(column + x, cut, shade(base, -0.5), -1.4);
    }
  },
  // Old glass: green panes behind dark leading.
  (put, random, base) => {
    for (let y = 0; y < TILE; y += 1) {
      for (let x = 0; x < TILE; x += 1) {
        const streak = (x + y) % 23;
        const tone = streak < 3 ? 0.34 : streak < 6 ? 0.14 : (x - y + 64) % 31 < 6 ? -0.12 : 0;
        put(x, y, shade(base, tone), 0.2);
      }
    }
    for (let i = 0; i < TILE; i += 16) {
      for (let j = 0; j < TILE; j += 1) {
        put(i, j, "#1d3b36", 1.4);
        if (i % 32 === 0) put(j, i, "#1d3b36", 1.4);
      }
    }
    speckle(put, "#d8fff0", 30, random, 0.8);
  },
  // Root: twisting strands.
  (put, random, base) => {
    speckle(put, shade(base, -0.45), 700, random, -1);
    for (let i = 0; i < 11; i += 1) {
      const x0 = random() * TILE;
      const phase = random() * 6;
      for (let y = 0; y < TILE; y += 1) {
        const x = x0 + Math.sin((y / TILE) * Math.PI * 4 + phase) * 5;
        put(x, y, shade(base, 0.12), 1.2);
        put(x + 1, y, shade(base, 0.32), 1.8);
        put(x + 2, y, shade(base, -0.2), 0.4);
      }
    }
    speckle(put, "#9fb36a", 50, random, 1.6);
  },
  // Brass plate: riveted sheets with verdigris.
  (put, random, base) => {
    speckle(put, shade(base, -0.16), 340, random);
    speckle(put, shade(base, 0.2), 220, random);
    for (const at of [0, 32]) {
      for (let j = 0; j < TILE; j += 1) {
        put(at, j, shade(base, -0.5), -1.4);
        put(j, at, shade(base, -0.5), -1.4);
        put(at + 1, j, shade(base, 0.34), 0.8);
        put(j, at + 1, shade(base, 0.34), 0.8);
      }
    }
    for (const x of [4, 27, 36, 59]) {
      for (const y of [4, 27, 36, 59]) {
        put(x, y, "#fbe3a0", 2.4);
        put(x + 1, y + 1, shade(base, -0.4), 1.4);
      }
    }
    for (let i = 0; i < 7; i += 1) {
      blot(put, random() * TILE, random() * TILE, 1 + random() * 2, "#5f9c86", 0.2);
    }
  },
  // Black rock: faint violet veins.
  (put, random, base) => {
    speckle(put, shade(base, 0.1), 520, random);
    speckle(put, shade(base, -0.4), 420, random);
    for (let i = 0; i < 6; i += 1) {
      wander(put, random, random() * TILE, random() * TILE, 30, "#4a3a66", [0.7, 0.6], -0.6);
    }
    speckle(put, "#9a8cc8", 18, random, 1.8);
  },
  // Bedrock: heavy cracks.
  (put, random, base) => {
    speckle(put, shade(base, 0.14), 420, random);
    speckle(put, shade(base, -0.4), 420, random);
    for (let i = 0; i < 9; i += 1) {
      wander(put, random, random() * TILE, random() * TILE, 30, "#05080c", [0.8, 0.5], -2);
    }
  },
  // Timber: planks and nails.
  (put, random, base) => {
    for (let y = 0; y < TILE; y += 1) {
      for (let x = 0; x < TILE; x += 1) {
        put(x, y, shade(base, Math.sin(x / 5 + Math.floor(y / 16) * 2 + Math.sin(y)) * 0.1), 0);
      }
    }
    for (let y = 0; y < TILE; y += 16) {
      for (let x = 0; x < TILE; x += 1) {
        put(x, y, shade(base, -0.55), -1.8);
        put(x, y + 1, shade(base, 0.26), 0.9);
      }
      const joint = Math.floor(random() * TILE);
      for (let k = 2; k < 16; k += 1) put(joint, y + k, shade(base, -0.45), -1.2);
      put(joint + 3, y + 5, "#c9c4b4", 2);
      put(joint + 3, y + 11, "#c9c4b4", 2);
    }
    speckle(put, shade(base, -0.3), 160, random);
  },
  // Masonry: brick courses.
  (put, random, base) => {
    for (let y = 0; y < TILE; y += 1) {
      for (let x = 0; x < TILE; x += 1) {
        const course = Math.floor(y / 8);
        const brick = Math.floor((x + (course % 2) * 8) / 16);
        const tone = (((course * 7 + brick * 13) % 5) - 2) * 0.07;
        put(x, y, shade(base, tone), 0.4);
      }
    }
    for (let y = 0; y < TILE; y += 8) {
      const course = y / 8;
      for (let x = 0; x < TILE; x += 1) {
        put(x, y, shade(base, -0.45), -1.6);
        put(x, y + 1, shade(base, 0.22), 1);
      }
      for (let x = (course % 2) * 8; x < TILE; x += 16) {
        for (let k = 1; k < 8; k += 1) put(x, y + k, shade(base, -0.45), -1.4);
      }
    }
    speckle(put, shade(base, -0.3), 220, random);
  },
];

export function paintRockAtlas(c: PixelCanvas, random: Random): void {
  PAINTERS.forEach((painter, index) => {
    const ox = (index % TILES_PER_ROW) * TILE;
    const oy = Math.floor(index / TILES_PER_ROW) * TILE;
    const put: Put = (x, y, colour, lift) => c.px(ox + wrap(x), oy + wrap(y), colour, lift);
    const base = ROCKS[index + 1]!.colour;
    for (let y = 0; y < TILE; y += 1) {
      for (let x = 0; x < TILE; x += 1) put(x, y, hex(base), 0);
    }
    painter(put, random, base);
  });
}
