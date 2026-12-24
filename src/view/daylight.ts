/**
 * The colour script of a day. Every value interpolates between keyframes, so nothing pops.
 * Night keeps enough fill light to read floors and hatches.
 */
export interface Daylight {
  skyTop: number;
  skyHorizon: number;
  sea: number;
  haze: number;
  ambientSky: number;
  ambientGround: number;
  ambientIntensity: number;
  keyColor: number;
  keyIntensity: number;
  /** Degrees above the horizon and around from the camera (negative is from the left). */
  keyElevation: number;
  keyAzimuth: number;
  windowGlow: number;
  stars: number;
  exposure: number;
  sunIsMoon: boolean;
}

type Frame = Omit<Daylight, "sunIsMoon"> & { minute: number };

const frame = (
  minute: number,
  colours: [number, number, number, number, number, number, number],
  amounts: [number, number, number, number, number, number, number],
): Frame => {
  const [skyTop, skyHorizon, sea, haze, ambientSky, ambientGround, keyColor] = colours;
  const [ambientIntensity, keyIntensity, keyElevation, keyAzimuth, windowGlow, stars, exposure] =
    amounts;
  return {
    minute,
    skyTop,
    skyHorizon,
    sea,
    haze,
    ambientSky,
    ambientGround,
    keyColor,
    ambientIntensity,
    keyIntensity,
    keyElevation,
    keyAzimuth,
    windowGlow,
    stars,
    exposure,
  };
};

const NIGHT: Frame = frame(
  0,
  [0x050a18, 0x14284a, 0x0b1a33, 0x101c36, 0x6b80bc, 0x1c2234, 0xa9c0ff],
  [0.72, 0.66, 42, 30, 1, 1, 1.05],
);

const FRAMES: readonly Frame[] = [
  NIGHT,
  frame(
    270,
    [0x0a1128, 0x2b3562, 0x141f3c, 0x1a2444, 0x6e7fb8, 0x221f32, 0xa9c0ff],
    [0.72, 0.32, 24, 45, 1, 0.8, 1.05],
  ),
  frame(
    300,
    [0x17204a, 0x6e4a6e, 0x1f2b4e, 0x3a3560, 0x7d7cb0, 0x2a2436, 0xff9e7a],
    [0.72, 0.06, 2, -62, 0.9, 0.5, 1.04],
  ),
  frame(
    345,
    [0x34437a, 0xee9474, 0x3a4a72, 0x8a6e8c, 0xa99cca, 0x46394a, 0xffb08a],
    [0.68, 1.0, 9, -58, 0.55, 0.1, 1.02],
  ),
  frame(
    420,
    [0x5b8fc7, 0xf4d3a6, 0x3f6f90, 0xbcc6cf, 0xc3d6ea, 0x66606a, 0xffe2ba],
    [0.8, 1.9, 20, -45, 0.1, 0, 1],
  ),
  frame(
    720,
    [0x4c8dcf, 0xc2deec, 0x2f6a8e, 0xaecbdc, 0xdbe9f4, 0x716d66, 0xfff4e4],
    [0.95, 2.35, 55, -20, 0.02, 0, 0.98],
  ),
  frame(
    990,
    [0x5686c2, 0xead5ae, 0x3b6a86, 0xc3b9a6, 0xd9dbe2, 0x6e625a, 0xffdfaa],
    [0.88, 1.9, 26, 45, 0.05, 0, 1],
  ),
  frame(
    1080,
    [0x4a4e92, 0xf4894c, 0x5d4d6e, 0xb0606a, 0xc99aa6, 0x4a3442, 0xff8b45],
    [0.75, 1.55, 8, 58, 0.6, 0.05, 1.03],
  ),
  frame(
    1170,
    [0x1e2452, 0x74426a, 0x252b50, 0x3d2e58, 0x837ab4, 0x261f32, 0xff7a5a],
    [0.72, 0.08, 3, 62, 0.95, 0.55, 1.05],
  ),
  frame(
    1260,
    [0x0a1130, 0x22315e, 0x10203e, 0x162448, 0x6a7cb8, 0x1c2036, 0xa9c0ff],
    [0.72, 0.66, 38, 30, 1, 1, 1.05],
  ),
  { ...NIGHT, minute: 1440 },
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function lerpColour(a: number, b: number, t: number): number {
  const channel = (shift: number) =>
    Math.round(lerp((a >> shift) & 0xff, (b >> shift) & 0xff, t)) << shift;
  return channel(16) | channel(8) | channel(0);
}

export function daylight(minute: number): Daylight {
  const m = ((minute % 1440) + 1440) % 1440;
  const next = FRAMES.findIndex((f) => f.minute > m);
  const b = FRAMES[next] ?? NIGHT;
  const a = FRAMES[next - 1] ?? NIGHT;
  const t = (m - a.minute) / (b.minute - a.minute || 1);
  const colour = (
    key: "skyTop" | "skyHorizon" | "sea" | "haze" | "ambientSky" | "ambientGround" | "keyColor",
  ) => lerpColour(a[key], b[key], t);
  const value = (
    key:
      | "ambientIntensity"
      | "keyIntensity"
      | "keyElevation"
      | "keyAzimuth"
      | "windowGlow"
      | "stars"
      | "exposure",
  ) => lerp(a[key], b[key], t);
  return {
    skyTop: colour("skyTop"),
    skyHorizon: colour("skyHorizon"),
    sea: colour("sea"),
    haze: colour("haze"),
    ambientSky: colour("ambientSky"),
    ambientGround: colour("ambientGround"),
    keyColor: colour("keyColor"),
    ambientIntensity: value("ambientIntensity"),
    keyIntensity: value("keyIntensity"),
    keyElevation: value("keyElevation"),
    keyAzimuth: value("keyAzimuth"),
    windowGlow: value("windowGlow"),
    stars: value("stars"),
    exposure: value("exposure"),
    sunIsMoon: m >= 1170 || m < 300,
  };
}

const grey = (colour: number, amount: number) => {
  const r = (colour >> 16) & 255;
  const g = (colour >> 8) & 255;
  const b = colour & 255;
  const level = Math.round((r * 0.3 + g * 0.55 + b * 0.15) * 0.7);
  const mix = (c: number) => Math.round(c + (level - c) * amount);
  return (mix(r) << 16) | (mix(g) << 8) | mix(b);
};

/** The same hour under heavy cloud: flat light, grey sea and no stars. */
export function overcast(light: Daylight, amount: number): Daylight {
  if (amount <= 0.001) return light;
  return {
    ...light,
    skyTop: grey(light.skyTop, amount),
    skyHorizon: grey(light.skyHorizon, amount),
    sea: grey(light.sea, amount),
    haze: grey(light.haze, amount),
    ambientSky: grey(light.ambientSky, amount * 0.8),
    keyColor: grey(light.keyColor, amount * 0.8),
    keyIntensity: light.keyIntensity * (1 - 0.7 * amount),
    windowGlow: Math.max(light.windowGlow, 0.6 * amount),
    stars: light.stars * (1 - amount),
  };
}
