/**
 * Every texture in the game, painted as pixels. The palette follows the production brief: sea and
 * submerged steel blues, rust reds, galley ambers, living greens, canvas creams and three signal
 * hues kept for things that mean something.
 */
import { PixelCanvas } from "./pixels";
import { ATLAS_SIZE, paintRockAtlas } from "./rocks";

export const PALETTE = {
  waterDark: "#101C30",
  water: "#214365",
  waterLight: "#518399",
  steelDark: "#17212B",
  steel: "#394A55",
  steelLight: "#73808A",
  rustDark: "#522E32",
  rust: "#A9523C",
  rustLight: "#DA8760",
  amberDark: "#78462C",
  amber: "#D68C40",
  amberLight: "#FFD88D",
  greenDark: "#203D3B",
  green: "#4F8360",
  greenLight: "#A6C680",
  canvasDark: "#6A655E",
  canvas: "#B9B5A1",
  canvasLight: "#F4EBD0",
  signalRed: "#C44757",
  signalYellow: "#F7BF4E",
  signalTeal: "#73E0D4",
} as const;

const P = PALETTE;
type Random = () => number;

export interface TextureSpec {
  width: number;
  height: number;
  /** Normal map strength; omitted textures stay flat. */
  normal?: number;
  paint(c: PixelCanvas, random: Random): void;
}

const GLYPHS: Record<string, readonly string[]> = {
  A: ["010", "101", "111", "101", "101"],
  B: ["110", "101", "110", "101", "110"],
  D: ["110", "101", "101", "101", "110"],
  E: ["111", "100", "110", "100", "111"],
  F: ["111", "100", "110", "100", "100"],
  G: ["011", "100", "101", "101", "011"],
  H: ["101", "101", "111", "101", "101"],
  I: ["111", "010", "010", "010", "111"],
  L: ["100", "100", "100", "100", "111"],
  O: ["010", "101", "101", "101", "010"],
  S: ["011", "100", "010", "001", "110"],
  T: ["111", "010", "010", "010", "010"],
  V: ["101", "101", "101", "101", "010"],
  Y: ["101", "101", "010", "010", "010"],
};

export function drawText(c: PixelCanvas, text: string, x: number, y: number, colour: string) {
  [...text].forEach((char, i) => {
    GLYPHS[char]?.forEach((row, dy) => {
      [...row].forEach((bit, dx) => {
        if (bit === "1") c.px(x + i * 4 + dx, y + dy, colour);
      });
    });
  });
}

const speckled =
  (base: string, flecks: [string, number][], extra?: (c: PixelCanvas, r: Random) => void) =>
  (c: PixelCanvas, random: Random) => {
    c.fill(base);
    for (const [colour, count] of flecks) c.speckle(colour, count, random);
    extra?.(c, random);
  };

const weave = (base: string, shade: string, light: string) => (c: PixelCanvas, random: Random) => {
  c.fill(base);
  for (let y = 0; y < c.height; y += 1) {
    for (let x = 0; x < c.width; x += 1) {
      if ((x + y * 2) % 4 === 0) c.px(x, y, shade);
    }
  }
  c.speckle(light, 10, random);
};

export const TEXTURES = {
  deckPlate: {
    width: 32,
    height: 32,
    normal: 1.2,
    paint: speckled(
      P.steel,
      [
        ["#33424C", 70],
        ["#455763", 50],
      ],
      (c, random) => {
        for (const at of [0, 16]) {
          c.rect(at, 0, 1, 32, P.steelDark, -1);
          c.rect(0, at, 32, 1, P.steelDark, -1);
          c.rect(at + 1, 0, 1, 32, "#4E616E", 0.6);
          c.rect(0, at + 1, 32, 1, "#4E616E", 0.6);
        }
        for (const px of [3, 12, 19, 28]) {
          for (const py of [3, 28, 12, 19]) c.rivet(px, py, P.steelLight, P.steelDark);
        }
        for (let i = 0; i < 6; i += 1) {
          const x = Math.floor(random() * 32);
          c.patch(x, 17 + Math.floor(random() * 3), 6, P.rustDark, random);
          c.px(x, 18, P.rust);
        }
      },
    ),
  },
  girder: {
    width: 32,
    height: 16,
    normal: 1.6,
    paint: (c, random) => {
      c.fill("#2B3943", 0);
      c.rect(0, 0, 32, 1, P.steelLight, 2);
      c.rect(0, 1, 32, 3, P.steel, 1.6);
      c.rect(0, 4, 32, 1, P.steelDark, -0.5);
      c.rect(0, 12, 32, 1, P.steelLight, 1.4);
      c.rect(0, 13, 32, 2, P.steel, 1.2);
      c.rect(0, 15, 32, 1, P.steelDark, -1);
      c.rect(7, 5, 2, 7, P.steel, 1.4);
      c.rect(9, 5, 1, 7, P.steelDark, 0);
      for (const x of [2, 13, 18, 29]) c.rivet(x, 6, P.steelLight, P.steelDark);
      for (const x of [13, 29]) c.rivet(x, 9, P.steelLight, P.steelDark);
      for (let i = 0; i < 2; i += 1) {
        const x = Math.floor(random() * 32);
        const length = 2 + Math.floor(random() * 4);
        for (let y = 0; y < length; y += 1) c.px(x, 4 + y, P.rustDark);
      }
      c.speckle(P.rustDark, 8, random);
    },
  },
  hullPaint: {
    width: 32,
    height: 32,
    normal: 1.2,
    paint: (c, random) => {
      c.fill(P.rust);
      c.speckle("#9C4936", 90, random);
      c.speckle(P.rustLight, 14, random);
      c.rect(0, 0, 32, 1, P.rustDark, -1);
      c.rect(0, 1, 32, 1, "#BE6247", 0.8);
      for (let x = 3; x < 32; x += 8) c.rivet(x, 3, P.rustLight, P.rustDark);
      for (let i = 0; i < 5; i += 1) {
        const x = Math.floor(random() * 32);
        const y = Math.floor(random() * 32);
        c.patch(x, y, 9, P.rustDark, random, -0.4);
        c.patch(x, y, 3, P.steel, random);
      }
      for (let x = 3; x < 32; x += 8) {
        const length = 3 + Math.floor(random() * 9);
        for (let y = 0; y < length; y += 1) c.px(x + 1, 5 + y, "#7E3B33");
      }
    },
  },
  legPaint: {
    width: 32,
    height: 32,
    normal: 1.4,
    paint: (c, random) => {
      c.fill("#3A4A56");
      c.speckle("#344350", 100, random);
      c.speckle("#465866", 60, random);
      c.rect(0, 14, 32, 1, P.steelDark, -1);
      c.rect(0, 15, 32, 2, "#4C5F6D", 1.5);
      c.rect(0, 17, 32, 1, P.steelDark, -0.5);
      for (let x = 2; x < 32; x += 6) c.rivet(x, 15, P.steelLight, P.steelDark);
      for (let i = 0; i < 7; i += 1) {
        const x = Math.floor(random() * 32);
        for (let y = 0; y < 4 + Math.floor(random() * 10); y += 1) {
          c.px(x, 18 + y, y < 3 ? P.rust : P.rustDark);
        }
      }
    },
  },
  numeralSix: {
    width: 48,
    height: 64,
    paint: (c, random) => {
      c.clear();
      const white = P.canvasLight;
      c.rect(12, 2, 28, 10, white);
      c.rect(4, 8, 12, 48, white);
      c.rect(12, 28, 28, 10, white);
      c.rect(32, 34, 12, 22, white);
      c.rect(12, 52, 28, 10, white);
      c.rect(8, 4, 4, 4, white);
      c.rect(8, 56, 4, 4, white);
      c.rect(40, 32, 2, 4, white);
      c.rect(40, 54, 2, 4, white);
      c.speckle(P.canvas, 90, random);
      for (let i = 0; i < 24; i += 1) c.erase(random() * 48, random() * 64);
      // Mussels interrupt the strokes.
      for (let i = 0; i < 6; i += 1) {
        const x = 5 + Math.floor(random() * 36);
        const y = 48 + Math.floor(random() * 12);
        c.patch(x, y, 7, P.waterDark, random);
        c.px(x, y, P.water);
        c.px(x + 1, y - 1, P.waterLight);
      }
    },
  },
  boards: {
    width: 32,
    height: 32,
    normal: 0.9,
    paint: (c, random) => {
      const planks = ["#735444", "#6A4D3F", "#795848", "#6E5041"];
      planks.forEach((colour, i) => {
        c.rect(i * 8, 0, 8, 32, colour, 0);
        c.rect(i * 8, 0, 1, 32, "#43281F", -1);
        c.rect(i * 8 + 1, 0, 1, 32, "#876755", 0.3);
        for (let g = 0; g < 5; g += 1) {
          const x = i * 8 + 2 + Math.floor(random() * 5);
          const y = Math.floor(random() * 32);
          c.rect(x, y, 1, 3 + Math.floor(random() * 5), "#63402F");
        }
        const knotY = Math.floor(random() * 30);
        c.patch(i * 8 + 4, knotY, 4, "#4E3125", random);
        c.px(i * 8 + 3, 2 + i * 7, P.canvasDark, 0.8);
        c.px(i * 8 + 3, 18 + i * 3, P.canvasDark, 0.8);
      });
    },
  },
  worksWall: {
    width: 32,
    height: 32,
    normal: 1.3,
    paint: (c, random) => {
      c.fill("#2A3741");
      c.speckle("#25313A", 110, random);
      c.speckle("#32414C", 50, random);
      c.rect(0, 0, 32, 1, P.steelDark, -1);
      c.rect(0, 1, 32, 1, "#3B4C58", 0.6);
      c.rect(0, 0, 1, 32, P.steelDark, -1);
      c.rect(1, 0, 1, 32, "#3B4C58", 0.6);
      for (const [x, y] of [
        [3, 3],
        [27, 3],
        [3, 27],
        [27, 27],
      ] as const) {
        c.rivet(x, y, P.steelLight, P.steelDark);
      }
      for (let i = 0; i < 3; i += 1) {
        const x = 6 + Math.floor(random() * 20);
        for (let y = 0; y < 6; y += 1) c.px(x, 2 + y, "#4B3536");
      }
    },
  },
  corrugated: {
    width: 16,
    height: 16,
    normal: 2,
    paint: (c, random) => {
      const ridge = ["#8E9A9F", "#74838B", "#5B6B73", "#74838B"];
      for (let x = 0; x < 16; x += 1) {
        const lift = [2, 1.2, 0, 1.2][x % 4] ?? 0;
        c.rect(x, 0, 1, 16, ridge[x % 4] ?? "#74838B", lift);
      }
      c.speckle(P.rust, 14, random);
      c.speckle(P.rustDark, 8, random);
    },
  },
  grate: {
    width: 16,
    height: 16,
    paint: (c) => {
      c.clear();
      for (let x = 0; x < 16; x += 4) c.rect(x, 0, 1, 16, P.steelLight, 1);
      for (let x = 1; x < 16; x += 4) c.rect(x, 0, 1, 16, P.steelDark);
      c.rect(0, 0, 16, 2, P.steel, 1);
      c.rect(0, 14, 16, 2, P.steel, 1);
    },
  },
  chainLink: {
    width: 16,
    height: 16,
    paint: (c) => {
      c.clear();
      for (let i = 0; i < 16; i += 1) {
        for (const offset of [0, 8]) {
          c.px(i + offset, i, P.steelLight);
          c.px(15 - i + offset, i, P.steel);
        }
      }
    },
  },
  wood: {
    width: 32,
    height: 16,
    normal: 0.8,
    paint: (c, random) => {
      c.fill("#9A6A45");
      for (let y = 2; y < 16; y += 4) {
        for (let x = 0; x < 32; x += 1)
          if (random() > 0.2) c.px(x, y + (x % 11 === 0 ? 1 : 0), "#7E5436", -0.5);
      }
      c.speckle("#B07E55", 24, random);
      c.rect(0, 0, 32, 1, "#C08A5C", 0.8);
      c.rect(0, 15, 32, 1, P.amberDark, -0.5);
    },
  },
  crate: {
    width: 32,
    height: 32,
    normal: 1.6,
    paint: (c, random) => {
      for (let i = 0; i < 4; i += 1) {
        c.rect(0, i * 8, 32, 8, i % 2 ? "#A6733F" : "#B47F49", 0);
        c.rect(0, i * 8, 32, 1, "#6A4326", -1);
      }
      c.speckle("#8F6235", 60, random);
      for (let i = 0; i < 28; i += 1) {
        c.rect(2 + i, 28 - i - 2, 3, 2, "#8B5C33", 1.2);
      }
      c.rect(0, 0, 32, 3, "#7C5030", 1.6);
      c.rect(0, 29, 32, 3, "#7C5030", 1.6);
      c.rect(0, 0, 3, 32, "#7C5030", 1.6);
      c.rect(29, 0, 3, 32, "#7C5030", 1.6);
      for (const [x, y] of [
        [0, 0],
        [27, 0],
        [0, 27],
        [27, 27],
      ] as const) {
        c.rect(x, y, 5, 5, P.steel, 2);
        c.rivet(x + 1, y + 1, P.steelLight, P.steelDark);
      }
      drawText(c, "VI", 13, 6, P.rustDark);
    },
  },
  lockerDoor: {
    width: 16,
    height: 40,
    normal: 1.4,
    paint: (c, random) => {
      c.fill("#2F6F6A");
      c.speckle("#2A6460", 40, random);
      c.rect(0, 0, 16, 1, "#4C948C", 1);
      c.rect(0, 0, 1, 40, "#4C948C", 1);
      c.rect(15, 0, 1, 40, P.greenDark, -0.5);
      c.rect(0, 39, 16, 1, P.greenDark, -0.5);
      for (const y of [4, 7, 10]) {
        c.rect(4, y, 8, 1, P.greenDark, -1);
        c.rect(4, y + 1, 8, 1, "#4C948C", 0.5);
      }
      c.rect(5, 14, 6, 4, P.canvasLight, 0.6);
      drawText(c, "I", 7, 13, P.steelDark);
      c.rect(12, 20, 2, 6, P.canvas, 2);
      c.patch(6, 33, 12, P.rust, random);
    },
  },
  fabricRed: { width: 16, height: 16, paint: weave("#A8404C", "#8E3442", "#C25A62") },
  fabricBlue: { width: 16, height: 16, paint: weave("#3E6283", "#345373", "#5A7F9F") },
  fabricCream: { width: 16, height: 16, paint: weave("#CFC5AA", "#B9AE93", "#E6DCC2") },
  fabricGreen: { width: 16, height: 16, paint: weave("#4F8360", "#437152", "#6B9C78") },
  fabricAmber: { width: 16, height: 16, paint: weave("#C9853C", "#B07332", "#E0A455") },
  hazard: {
    width: 16,
    height: 16,
    paint: (c) => {
      for (let y = 0; y < 16; y += 1) {
        for (let x = 0; x < 16; x += 1) {
          c.px(x, y, Math.floor((x + y) / 4) % 2 ? P.signalRed : P.canvasLight);
        }
      }
    },
  },
  craneYellow: {
    width: 32,
    height: 32,
    normal: 1,
    paint: (c, random) => {
      c.fill("#C8863C");
      c.speckle("#B87832", 100, random);
      c.speckle(P.signalYellow, 18, random);
      for (let i = 0; i < 6; i += 1) {
        const x = Math.floor(random() * 32);
        const y = Math.floor(random() * 32);
        c.patch(x, y, 7, P.rustDark, random);
        for (let drip = 1; drip < 6; drip += 1) c.px(x, y + drip, P.rust);
      }
    },
  },
  brass: {
    width: 16,
    height: 16,
    normal: 0.8,
    paint: (c, random) => {
      c.fill("#B58440");
      c.speckle("#A27333", 40, random);
      c.speckle(P.signalYellow, 12, random);
      c.rect(0, 0, 16, 1, P.amberLight, 1);
      c.rect(0, 15, 16, 1, P.amberDark, -0.5);
    },
  },
  rope: {
    width: 8,
    height: 16,
    paint: (c) => {
      c.fill("#B39B72");
      for (let y = 0; y < 16; y += 1) {
        c.px((y * 2) % 8, y, "#7F6A49");
        c.px((y * 2 + 1) % 8, y, "#D6C096");
      }
    },
  },
  rock: {
    width: 32,
    height: 32,
    normal: 2.2,
    paint: (c, random) => {
      c.fill("#22303C");
      for (let i = 0; i < 26; i += 1) {
        const x = Math.floor(random() * 32);
        const y = Math.floor(random() * 32);
        const shade = ["#2A3A47", "#1C2833", "#324452"][i % 3] ?? "#2A3A47";
        c.patch(x, y, 16, shade, random, random() * 2);
      }
      c.speckle(P.greenDark, 40, random);
    },
  },
  kelp: {
    width: 16,
    height: 32,
    paint: (c, random) => {
      c.clear();
      for (let y = 0; y < 32; y += 1) {
        const x = 7 + Math.round(Math.sin(y / 3.2) * 2);
        c.rect(x, y, 2, 1, "#2E5A44");
        if (y % 5 === 2) {
          const side = y % 10 === 2 ? -1 : 1;
          for (let i = 1; i <= 5; i += 1) {
            c.px(x + side * i, y - Math.floor(i / 2), P.green);
            if (i < 4) c.px(x + side * i, y - Math.floor(i / 2) + 1, "#3D6B4E");
          }
        }
        if (random() > 0.9) c.px(x + 1, y, P.greenLight);
      }
    },
  },
  boatRed: {
    width: 32,
    height: 16,
    normal: 1,
    paint: (c, random) => {
      c.fill(P.signalRed);
      c.speckle("#AD3D4C", 40, random);
      c.rect(0, 2, 32, 2, P.canvasLight, 1);
      c.rect(0, 11, 32, 1, P.rustDark, -0.5);
      c.rect(0, 12, 32, 4, "#6E2B37", 0);
    },
  },
  chalkArrow: {
    width: 32,
    height: 16,
    paint: (c, random) => {
      c.clear();
      const chalk = "#F4F0DE";
      for (let x = 2; x < 22; x += 1) {
        const y = 3 + Math.floor((x - 2) / 3);
        c.rect(x, y, 1, 2, chalk);
      }
      // A solid arrow head pointing down toward the ladder.
      for (let i = 0; i < 8; i += 1) {
        c.rect(20 + i, 13 - i, 1, 2, chalk);
        c.rect(20 + i, 13 - i, 1, 1, chalk);
      }
      c.rect(19, 13, 9, 2, chalk);
      c.rect(27, 6, 2, 8, chalk);
      for (let i = 0; i < 18; i += 1) c.erase(random() * 32, random() * 16);
    },
  },
  diveSign: {
    width: 40,
    height: 16,
    paint: (c) => {
      c.fill(P.canvasLight);
      c.rect(1, 1, 38, 14, P.signalRed);
      drawText(c, "DIVE", 12, 2, P.canvasLight);
      drawText(c, "GATE", 12, 9, P.canvasLight);
      c.rect(3, 3, 5, 5, P.canvasLight);
      c.rect(4, 4, 3, 3, P.signalRed);
      c.rect(4, 8, 3, 4, P.canvasLight);
    },
  },
  boatSign: {
    width: 40,
    height: 16,
    paint: (c) => {
      c.fill(P.canvasLight);
      c.rect(1, 1, 38, 14, P.signalRed);
      drawText(c, "BOAT", 12, 2, P.canvasLight);
      drawText(c, "GATE", 12, 9, P.canvasLight);
      c.rect(3, 3, 5, 5, P.canvasLight);
      c.rect(4, 4, 3, 3, P.signalRed);
      c.rect(4, 8, 3, 4, P.canvasLight);
    },
  },
  baySign: {
    width: 40,
    height: 9,
    paint: (c) => {
      c.fill(P.steelDark);
      drawText(c, "AFT BAY", 6, 2, P.signalYellow);
    },
  },
  glass: {
    width: 16,
    height: 16,
    paint: (c) => {
      c.fill("#8FB8C466");
      for (let i = 0; i < 16; i += 1) {
        c.px(i, 15 - i, "#DFF1F2AA");
        c.px(i + 3, 15 - i, "#DFF1F266");
      }
    },
  },
  cloud: {
    width: 64,
    height: 24,
    paint: (c, random) => {
      c.clear();
      const blobs = [
        [14, 15, 8],
        [26, 11, 10],
        [39, 13, 9],
        [50, 16, 7],
        [32, 17, 8],
      ] as const;
      for (let y = 0; y < 24; y += 1) {
        for (let x = 0; x < 64; x += 1) {
          const inside = blobs.some(([cx, cy, r]) => Math.hypot(x - cx, (y - cy) * 1.4) < r);
          if (!inside || y > 20) continue;
          const lit = !blobs.some(([cx, cy, r]) => Math.hypot(x - cx + 2, (y - cy - 3) * 1.4) < r);
          c.px(x, y, lit ? "#FFFFFFE6" : y > 16 ? "#C6D2E0CC" : "#E9EEF5DD");
        }
      }
      for (let i = 0; i < 30; i += 1) c.erase(random() * 64, 18 + random() * 4);
    },
  },
  skin: { width: 8, height: 8, paint: speckled("#E3AC86", [["#D89C77", 6]]) },
  coat: {
    width: 16,
    height: 16,
    normal: 0.6,
    paint: (c, random) => {
      c.fill("#E0A540");
      c.speckle("#CF9334", 24, random);
      c.speckle("#F2C15C", 12, random);
      c.rect(0, 0, 16, 1, "#F6CE6E", 0.6);
      c.rect(8, 0, 1, 16, "#B9802E", -0.6);
      c.rect(0, 15, 16, 1, "#A26C27", -0.5);
    },
  },
  trousers: {
    width: 8,
    height: 8,
    paint: speckled("#2F4450", [
      ["#283B46", 10],
      ["#39515E", 6],
    ]),
  },
  knit: {
    width: 8,
    height: 8,
    paint: (c) => {
      for (let x = 0; x < 8; x += 1) c.rect(x, 0, 1, 8, x % 2 ? "#2F7A74" : "#3F968D");
      c.rect(0, 7, 8, 1, "#245F5A");
    },
  },
  boot: {
    width: 8,
    height: 8,
    paint: speckled("#5E3B2B", [
      ["#4C2F22", 10],
      ["#74493A", 5],
    ]),
  },
  books: {
    width: 32,
    height: 16,
    paint: (c, random) => {
      c.clear();
      const spines = [P.rust, P.waterLight, P.green, P.canvas, P.amber, P.rustDark, P.water];
      let x = 0;
      while (x < 31) {
        const w = 2 + Math.floor(random() * 2);
        const h = 10 + Math.floor(random() * 6);
        const colour = spines[Math.floor(random() * spines.length)] ?? P.rust;
        c.rect(x, 16 - h, w, h, colour);
        c.rect(x, 16 - h + 2, w, 1, P.canvasLight);
        x += w;
      }
    },
  },
  rug: {
    width: 32,
    height: 8,
    paint: (c, random) => {
      const bands = ["#8E3442", "#CFC5AA", "#3E6283", "#C9853C"];
      for (let y = 0; y < 8; y += 1) c.rect(0, y, 32, 1, bands[Math.floor(y / 2)] ?? "#8E3442");
      for (let x = 0; x < 32; x += 2) c.px(x, 4, "#8E3442");
      c.speckle("#00000022", 20, random);
    },
  },
  noticeBoard: {
    width: 32,
    height: 24,
    normal: 0.6,
    paint: (c, random) => {
      c.fill("#4A3527");
      for (const [x, y, w, h, colour] of [
        [3, 3, 9, 8, P.canvasLight],
        [15, 2, 12, 10, "#E5D9B8"],
        [6, 14, 8, 7, P.canvas],
        [18, 15, 9, 6, P.canvasLight],
      ] as const) {
        c.rect(x, y, w, h, colour, 0.5);
        c.px(x + Math.floor(w / 2), y, P.signalRed, 1.5);
        for (let line = y + 2; line < y + h - 1; line += 2) {
          c.rect(x + 1, line, 2 + Math.floor(random() * (w - 3)), 1, P.canvasDark);
        }
      }
    },
  },
  clockFace: {
    width: 16,
    height: 16,
    paint: (c) => {
      c.clear();
      for (let y = 0; y < 16; y += 1) {
        for (let x = 0; x < 16; x += 1) {
          const d = Math.hypot(x - 7.5, y - 7.5);
          if (d < 7.6) c.px(x, y, d > 6.4 ? "#B58440" : P.canvasLight);
        }
      }
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2;
        c.px(7.5 + Math.sin(a) * 5, 7.5 - Math.cos(a) * 5, P.steelDark);
      }
    },
  },
  rockAtlas: {
    width: ATLAS_SIZE,
    height: ATLAS_SIZE,
    normal: 1.3,
    paint: paintRockAtlas,
  },
} satisfies Record<string, TextureSpec>;

export type TextureName = keyof typeof TEXTURES;

export const TEXTURE_NAMES = Object.keys(TEXTURES) as TextureName[];
