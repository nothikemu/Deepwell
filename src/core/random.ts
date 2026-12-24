/**
 * Seeded, independent random streams. Derive one stream per (seed, namespace, location, version) so
 * drawing from one never shifts another: camera movement or particle count cannot change a chest.
 */
export interface RandomStream {
  /** Next value in [0, 1). */
  next(): number;
  /** Integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
  /** Current internal state, for persistence. */
  state(): number;
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function createStream(
  seed: number,
  namespace: string,
  x = 0,
  y = 0,
  version = 1,
): RandomStream {
  let state = fnv1a(`${seed}|${namespace}|${x}|${y}|${version}`);
  const next = (): number => {
    // mulberry32
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (maxExclusive) => Math.floor(next() * maxExclusive),
    state: () => state,
  };
}

/**
 * A fast hash of a cell for terrain generation: the same seed, place and salt always give the same
 * value in [0, 1).
 */
export function hashCell(seed: number, x: number, y: number, salt = 0): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ x, 0xc2b2ae35);
  h = Math.imul(h ^ y, 0x27d4eb2f);
  h = Math.imul(h ^ salt, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
