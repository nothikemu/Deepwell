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
