/**
 * The authored shape of the sea for one world seed: the guaranteed route from the gate to the
 * bottom, and each field's rooms, gates, hazards and landmarks placed around it. Deterministic.
 */
import { REGIONS, Rock, SEA_DEPTH, tracesOf, fishOf } from "../../content/sea";
import type { ItemId } from "../../content/items";
import { hashCell } from "../../core/random";
import type { Arena, BossId } from "./boss";

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type ZoneKind = "current" | "kelp" | "cold" | "warm" | "silt" | "quiet";

export interface Zone extends Rect {
  kind: ZoneKind;
  region: number;
  /** Current push in pixels per second. */
  vx?: number;
  vy?: number;
}

export interface Vent {
  x: number;
  y: number;
  radius: number;
  /** Ticks per pulse and when in that cycle it fires. */
  period: number;
  offset: number;
}

export interface Lift {
  /** The switch that parks this car at the top. */
  brake: string;
  x: number;
  width: number;
  height: number;
  top: number;
  bottom: number;
  period: number;
  offset: number;
}

export interface Gate {
  id: string;
  /** Cells that are solid until the switch is set. */
  cells: Rect;
  rock: number;
}

export interface Switch {
  id: string;
  gate: string;
  x: number;
  y: number;
}

export interface Point {
  x: number;
  y: number;
  region: number;
}

export interface SeaLayout {
  seed: number;
  route: [number, number][];
  fills: (Rect & { rock: number })[];
  carves: Rect[];
  zones: Zone[];
  vents: Vent[];
  lifts: Lift[];
  gates: Gate[];
  switches: Switch[];
  shelters: Point[];
  traces: (Point & { item: ItemId })[];
  schools: (Point & { item: ItemId })[];
  landmarks: (Point & { name: string })[];
  /** Where the three big things live. */
  arenas: Arena[];
  /** The warden crab's patch, and what it sits beside. */
  nest: { x: number; y: number };
  hoard: { x: number; y: number };
  /** Painted guides: pale roots, bolts and rivets that mark real ways. */
  marks: (Point & { kind: "root" | "bolt" | "rivet" | "rope" })[];
}

const rect = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x0, y0, x1, y1 });

export function buildLayout(seed: number): SeaLayout {
  const layout: SeaLayout = {
    seed,
    route: [
      [0, 0],
      [0, 14],
    ],
    fills: [],
    carves: [],
    zones: [],
    vents: [],
    lifts: [],
    gates: [],
    switches: [],
    shelters: [],
    traces: [],
    schools: [],
    landmarks: [],
    arenas: [],
    nest: { x: 0, y: 0 },
    hoard: { x: 0, y: 0 },
    marks: [],
  };
  const spread = (r: number, salt: number, width: number) =>
    Math.floor(hashCell(seed, r, salt, 91) * (width * 2 + 1)) - width;

  REGIONS.forEach((spec, r) => {
    const mx = spread(r, 1, 18);
    const my = Math.floor((spec.from + spec.to) / 2);
    // The last field ends above the bedrock floor.
    layout.route.push([mx, my], [spread(r, 2, 14), Math.min(spec.to, SEA_DEPTH - 8)]);
    build(layout, r, mx, my);
  });
  layout.route.push([0, SEA_DEPTH - 8]);
  for (const [region, boss] of [
    [5, "porter"],
    [8, "bellwether"],
    [9, "receiver"],
  ] as const) {
    arena(layout, region, boss);
  }
  return layout;
}

/** A chamber off the lane, on the side the route doesn't pass, joined by a short tunnel. */
function arena(l: SeaLayout, r: number, boss: BossId): void {
  const [mx, my] = l.route[2 + r * 2]!;
  const before = l.route[1 + r * 2]![0];
  const after = l.route[3 + r * 2]![0];
  const side = (before + after) / 2 > mx ? -1 : 1;
  const x = mx + side * 22;
  const y = my;
  const carve = (x0: number, y0: number, x1: number, y1: number) =>
    l.carves.push(rect(x0, y0, x1, y1));
  const pillar = boss === "receiver" ? 4 : 0;
  if (pillar) {
    // Two stubs of masonry to shelter behind.
    carve(x - 7, y - 6, x - 5, y + 4);
    carve(x - 3, y - 6, x + 3, y + 4);
    carve(x + 5, y - 6, x + 7, y + 4);
    for (const dx of [-pillar, pillar]) {
      carve(x + dx, y - 6, x + dx, y - 3);
      carve(x + dx, y + 3, x + dx, y + 4);
      l.fills.push({ ...rect(x + dx, y - 2, x + dx, y + 2), rock: Rock.masonry });
    }
  } else carve(x - 7, y - 6, x + 7, y + 4);
  carve(Math.min(mx, x - side * 7), y, Math.max(mx, x - side * 7), y + 1);
  l.arenas.push({
    boss,
    x,
    y,
    cache: { x: x + side * 6, y: y + 3 },
    switches: [
      { x: x - 6, y: y + 2 },
      { x: x + 6, y: y + 2 },
      { x, y: y - 5 },
    ],
    cover: { x: x - 5, y },
  });
}

function build(l: SeaLayout, r: number, mx: number, my: number): void {
  const spec = REGIONS[r]!;
  const { from, to } = spec;
  const carve = (x0: number, y0: number, x1: number, y1: number) =>
    l.carves.push(rect(x0, y0, x1, y1));
  const fill = (x0: number, y0: number, x1: number, y1: number, rock: number) =>
    l.fills.push({ ...rect(x0, y0, x1, y1), rock });
  const zone = (
    kind: ZoneKind,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    v?: [number, number],
  ) =>
    l.zones.push({
      kind,
      ...rect(x0, y0, x1, y1),
      region: r,
      ...(v ? { vx: v[0], vy: v[1] } : {}),
    });
  const shelter = (x: number, y: number) => l.shelters.push({ x, y, region: r });
  const landmark = (x: number, y: number) =>
    l.landmarks.push({ x, y, region: r, name: spec.landmark });
  const traces = (spots: [number, number][]) =>
    tracesOf(r).forEach((item, i) => {
      const [x, y] = spots[i]!;
      l.traces.push({ x, y, region: r, item });
    });
  const schools = (spots: [number, number][]) =>
    fishOf(r).forEach((item, i) => {
      const [x, y] = spots[i]!;
      l.schools.push({ x, y, region: r, item });
    });
  const mark = (kind: "root" | "bolt" | "rivet" | "rope", x: number, y: number) =>
    l.marks.push({ x, y, region: r, kind });

  switch (spec.challenge) {
    case "drift": {
      // A shallow salvage pocket off the lane, with a soft cut into its floor.
      carve(mx - 22, my - 4, mx - 11, my + 3);
      carve(mx - 11, my - 1, mx, my + 1);
      fill(mx - 20, my + 4, mx - 16, my + 6, Rock.silt);
      carve(mx - 22, my + 7, mx - 2, my + 8);
      // A crab's pocket beyond the salvage, with a few things it has gathered.
      carve(mx - 29, my - 1, mx - 22, my + 1);
      l.nest = { x: mx - 25, y: my };
      l.hoard = { x: mx - 28, y: my };
      // The time office, hung sideways from a truss.
      fill(mx + 9, my - 10, mx + 18, my - 4, Rock.timber);
      carve(mx + 10, my - 9, mx + 17, my - 5);
      carve(mx, my - 7, mx + 10, my - 6);
      for (let y = 2; y < my; y += 3) mark("rope", 6, y);
      zone("current", -9, 0, 9, 18, [0, -16]);
      shelter(mx + 16, my - 7);
      landmark(mx + 13, my - 7);
      traces([
        [mx + 12, my - 6],
        [mx - 20, my - 3],
        [mx - 20, my + 7],
        [mx + 16, my - 9],
      ]);
      schools([
        [4, 8],
        [mx - 16, my],
        [mx + 8, my + 6],
        [mx - 8, my + 8],
      ]);
      break;
    }
    case "kelp": {
      const bendAt = (y: number) => Math.round(Math.sin((y - from) / 6) * 4);
      for (let y = from + 4; y <= to - 4; y += 1) {
        const bend = bendAt(y);
        carve(mx - 17 + bend, y, mx - 14 + bend, y);
        carve(mx - 2 - bend, y, mx + 2 - bend, y);
        carve(mx + 13 + bend, y, mx + 16 + bend, y);
        if (y % 4 === 0) mark("root", mx - bend, y);
      }
      for (const y of [from + 10, my, to - 10]) carve(mx - 14, y, mx + 14, y + 1);
      zone("kelp", mx - 22, from + 6, mx - 9, to - 6);
      zone("kelp", mx + 9, from + 14, mx + 21, to - 12);
      fill(mx - 6, from + 2, mx + 6, from + 3, Rock.timber);
      shelter(mx - 15, my);
      landmark(mx, from + 6);
      const lane = (y: number, side: -1 | 1): [number, number] => [mx + side * 15 + bendAt(y), y];
      traces([
        lane(from + 6, -1),
        lane(my - 4, 1),
        lane(to - 6, -1),
        [mx + 1 - bendAt(from + 5), from + 5],
      ]);
      schools([
        [mx, my - 8],
        [mx - 15, my + 6],
        [mx + 15, my + 2],
        [mx + 4, to - 10],
      ]);
      break;
    }
    case "silt": {
      carve(mx - 3, from + 6, mx + 3, to - 6);
      for (let k = 0; k < 5; k += 1) {
        const y = from + 8 + k * 8;
        carve(mx - 16, y, mx - 3, y + 3);
        carve(mx + 3, y + 4, mx + 16, y + 7);
        carve(mx - 8, y + 4, mx - 6, y + 7);
        carve(mx + 6, y, mx + 8, y + 3);
        fill(mx - 16, y + 4, mx - 9, y + 4, Rock.chalk);
      }
      // One soft cut on the eastern stair, with the first iron beside it.
      fill(mx + 6, from + 24, mx + 8, from + 27, Rock.silt);
      fill(mx + 9, from + 24, mx + 11, from + 25, Rock.oxide);
      zone("silt", mx - 3, from + 16, mx + 3, to - 12);
      shelter(mx - 14, my);
      landmark(mx - 12, from + 9);
      traces([
        [mx - 15, from + 10],
        [mx + 15, from + 14],
        [mx - 15, to - 14],
        [mx + 15, to - 10],
      ]);
      schools([
        [mx - 10, from + 10],
        [mx + 10, my],
        [mx, to - 20],
        [mx - 8, to - 8],
      ]);
      break;
    }
    case "barrier": {
      fill(mx - 14, my - 10, mx + 14, my + 10, Rock.masonry);
      carve(mx - 12, my - 8, mx + 12, my + 8);
      fill(mx + 14, my - 5, mx + 28, my + 5, Rock.masonry);
      carve(mx + 15, my - 3, mx + 26, my + 3);
      // The shutter across the delivery wing, and the narrow way over the lockers.
      carve(mx + 12, my - 1, mx + 14, my + 1);
      l.gates.push({
        id: "shutter",
        cells: rect(mx + 13, my - 1, mx + 13, my + 1),
        rock: Rock.masonry,
      });
      l.switches.push({ id: "circuit.atrium", gate: "shutter", x: mx + 11, y: my - 3 });
      l.switches.push({ id: "circuit.wing", gate: "shutter", x: mx + 16, y: my + 2 });
      carve(mx + 8, my - 7, mx + 18, my - 6);
      carve(mx + 17, my - 7, mx + 18, my - 3);
      for (let x = mx - 10; x <= mx + 11; x += 3) mark("rivet", x, my - 8);
      shelter(mx - 10, my - 6);
      landmark(mx - 8, my + 7);
      traces([
        [mx - 11, my + 7],
        [mx + 24, my],
        [mx + 16, my - 6],
        [mx + 10, my + 7],
      ]);
      schools([
        [mx - 6, my - 4],
        [mx + 20, my - 2],
        [mx + 2, my + 4],
        [mx + 24, my + 2],
      ]);
      break;
    }
    case "cold": {
      carve(mx - 20, from + 6, mx - 8, from + 13);
      carve(mx - 10, from + 13, mx + 10, from + 21);
      carve(mx + 8, from + 21, mx + 22, from + 28);
      carve(mx - 10, from + 28, mx + 10, from + 35);
      carve(mx - 20, from + 35, mx - 6, from + 43);
      carve(mx + 4, from + 40, mx + 14, from + 46);
      zone("cold", mx - 12, from + 12, mx + 12, from + 22);
      zone("cold", mx - 12, from + 27, mx + 12, from + 36);
      for (const [x, y] of [
        [mx - 18, from + 11],
        [mx + 20, from + 26],
        [mx - 18, from + 41],
      ] as const) {
        zone("warm", x - 3, y - 3, x + 3, y + 3);
        shelter(x, y);
      }
      landmark(mx + 9, from + 43);
      traces([
        [mx - 19, from + 7],
        [mx + 21, from + 22],
        [mx + 13, from + 45],
        [mx - 8, from + 42],
      ]);
      schools([
        [mx - 14, from + 10],
        [mx, from + 17],
        [mx + 14, from + 24],
        [mx - 12, from + 38],
      ]);
      break;
    }
    case "pulse": {
      carve(mx - 22, from + 12, mx + 22, to - 12);
      for (const [x, y] of [
        [-14, 20],
        [-4, 30],
        [6, 22],
        [14, 34],
        [-12, 40],
        [2, 44],
      ] as const) {
        fill(mx + x - 1, from + y, mx + x + 1, from + y + 2, Rock.basalt);
      }
      [
        [-9, 26],
        [2, 36],
        [11, 28],
      ].forEach(([x, y], i) =>
        l.vents.push({ x: mx + x!, y: from + y!, radius: 6, period: 300, offset: i * 100 }),
      );
      // A surveyed side tunnel past the fastest crossing.
      carve(mx + 24, from + 8, mx + 26, to - 8);
      carve(mx + 22, from + 12, mx + 26, from + 14);
      carve(mx + 22, to - 14, mx + 26, to - 12);
      shelter(mx - 20, from + 14);
      landmark(mx - 18, to - 14);
      traces([
        [mx - 21, from + 13],
        [mx + 25, my],
        [mx + 20, to - 13],
        [mx - 20, to - 13],
      ]);
      schools([
        [mx - 14, from + 16],
        [mx + 12, from + 18],
        [mx - 6, to - 16],
        [mx + 18, to - 18],
      ]);
      break;
    }
    case "mirror": {
      carve(mx - 22, from + 6, mx - 17, to - 8);
      carve(mx + 17, from + 6, mx + 22, to - 8);
      carve(mx - 8, my - 4, mx + 8, my + 4);
      carve(mx - 17, my, mx - 8, my + 1);
      carve(mx + 8, my, mx + 17, my + 1);
      // Reflections: glass dead ends that look like lanes.
      carve(mx - 17, from + 14, mx - 12, from + 15);
      fill(mx - 11, from + 14, mx - 11, from + 15, Rock.glass);
      carve(mx + 12, to - 20, mx + 17, to - 19);
      fill(mx + 11, to - 20, mx + 11, to - 19, Rock.glass);
      // The mirror turns to uncover a niche.
      carve(mx + 10, my - 4, mx + 12, my - 2);
      l.gates.push({ id: "mirror", cells: rect(mx + 9, my - 4, mx + 9, my - 2), rock: Rock.glass });
      l.switches.push({ id: "mirror.stage", gate: "mirror", x: mx, y: my - 3 });
      for (let y = from + 8; y < to - 8; y += 5) {
        mark("bolt", mx - 22, y);
        mark("bolt", mx + 22, y);
      }
      shelter(mx - 6, my + 3);
      landmark(mx, my + 4);
      traces([
        [mx + 11, my - 3],
        [mx - 14, from + 15],
        [mx + 21, to - 9],
        [mx - 21, to - 9],
      ]);
      schools([
        [mx - 19, from + 10],
        [mx + 19, from + 20],
        [mx, my],
        [mx - 19, to - 14],
      ]);
      break;
    }
    case "root": {
      fill(mx + 5, from + 4, mx + 6, to - 4, Rock.root);
      for (let k = 0; k < 4; k += 1) {
        const y = from + 10 + k * 16;
        carve(mx - 18, y, mx + 4, y + 2);
        carve(mx + 7, y + 8, mx + 22, y + 10);
        carve(mx + 4, y + 8, mx + 7, y + 10);
      }
      carve(mx - 20, from + 10, mx - 16, to - 10);
      // Root screens across short cuts; the trellis walks round them.
      carve(mx - 8, from + 12, mx - 6, from + 26);
      fill(mx - 8, from + 18, mx - 6, from + 19, Rock.root);
      carve(mx + 14, from + 20, mx + 16, from + 34);
      fill(mx + 14, from + 26, mx + 16, from + 27, Rock.root);
      l.gates.push({
        id: "trellis",
        cells: rect(mx + 5, from + 42, mx + 6, from + 44),
        rock: Rock.timber,
      });
      carve(mx - 2, from + 42, mx + 4, from + 44);
      l.switches.push({ id: "trellis.hinge", gate: "trellis", x: mx + 3, y: from + 42 });
      shelter(mx - 18, my);
      landmark(mx + 18, from + 20);
      traces([
        [mx - 17, from + 11],
        [mx + 21, from + 19],
        [mx - 19, to - 12],
        [mx + 21, from + 67],
      ]);
      schools([
        [mx - 10, from + 11],
        [mx + 14, from + 18],
        [mx - 12, to - 20],
        [mx + 16, my],
      ]);
      break;
    }
    case "lift": {
      for (const x of [mx - 12, mx + 8]) carve(x, from + 6, x + 3, to - 6);
      for (const y of [from + 20, my, to - 20]) carve(mx - 12, y, mx + 11, y + 2);
      carve(mx - 20, from + 8, mx - 18, to - 8);
      carve(mx - 20, from + 8, mx - 12, from + 10);
      carve(mx - 20, to - 10, mx - 12, to - 8);
      l.switches.push({ id: "brake.west", gate: "lift.west", x: mx - 14, y: from + 9 });
      l.switches.push({ id: "brake.east", gate: "lift.east", x: mx + 12, y: from + 21 });
      l.lifts.push(
        {
          brake: "lift.west",
          x: mx - 12,
          width: 4,
          height: 3,
          top: from + 8,
          bottom: to - 12,
          period: 900,
          offset: 0,
        },
        {
          brake: "lift.east",
          x: mx + 8,
          width: 4,
          height: 3,
          top: from + 8,
          bottom: to - 12,
          period: 720,
          offset: 240,
        },
      );
      shelter(mx - 19, my);
      landmark(mx + 14, from + 22);
      carve(mx + 11, from + 20, mx + 16, from + 22);
      traces([
        [mx + 15, from + 21],
        [mx - 19, from + 9],
        [mx + 10, to - 8],
        [mx - 19, to - 9],
      ]);
      schools([
        [mx - 10, from + 30],
        [mx + 10, my - 10],
        [mx, my + 1],
        [mx - 19, to - 16],
      ]);
      break;
    }
    case "dark": {
      const cy = from + 48;
      for (let a = 0; a < 360; a += 4) {
        const x = Math.round(mx + Math.cos((a * Math.PI) / 180) * 22);
        const y = Math.round(cy + Math.sin((a * Math.PI) / 180) * 26);
        carve(x - 1, y - 1, x + 2, y + 1);
      }
      carve(mx - 9, cy - 8, mx + 9, cy + 8);
      // The short way through the silent chamber.
      carve(mx - 22, cy, mx - 9, cy + 2);
      carve(mx + 9, cy, mx + 22, cy + 2);
      zone("quiet", mx - 22, cy - 9, mx + 22, cy + 9);
      carve(mx - 1, from + 8, mx + 1, cy - 26);
      for (let a = 0; a < 360; a += 30) {
        mark(
          "bolt",
          Math.round(mx + Math.cos((a * Math.PI) / 180) * 21),
          Math.round(cy + Math.sin((a * Math.PI) / 180) * 25),
        );
      }
      shelter(mx - 7, cy + 7);
      landmark(mx + 6, cy - 7);
      traces([
        [mx + 8, cy - 7],
        [mx - 8, cy - 7],
        [mx + 21, cy - 2],
        [mx - 21, cy + 2],
      ]);
      schools([
        [mx - 16, cy - 16],
        [mx + 16, cy + 16],
        [mx, cy - 24],
        [mx, cy + 2],
      ]);
      break;
    }
  }
}
