/**
 * Open water: a downward pass, then a leveling pass where competing donors share the room
 * proportionally. A cell keeps a little headroom so gas is never divided by zero.
 */
export const WATER_CAPACITY = 990;

/** Accept requests up to capacity, proportionally; leftover marks rotate. */
export function shareCapacity(
  capacity: number,
  requests: readonly number[],
  rotation: number,
): number[] {
  const total = requests.reduce((a, b) => a + b, 0);
  if (total <= capacity) return [...requests];
  const shares = requests.map((r) => Math.floor((capacity * r) / total));
  let left = capacity - shares.reduce((a, b) => a + b, 0);
  for (let k = 0; left > 0; k += 1) {
    const i = (rotation + k) % requests.length;
    if (shares[i]! < requests[i]!) {
      shares[i]! += 1;
      left -= 1;
    }
  }
  return shares;
}

/** Cell indexes of neighbours that water may reach, or -1. */
export interface WaterNeighbours {
  below: Int32Array;
  left: Int32Array;
  right: Int32Array;
}

export function waterStep(water: Int32Array, n: WaterNeighbours, rotation: number): void {
  const falling = water.slice();
  for (let i = 0; i < water.length; i += 1) {
    const j = n.below[i]!;
    if (j < 0 || falling[i] === 0) continue;
    const move = Math.min(falling[i]!, WATER_CAPACITY - falling[j]!);
    water[i]! -= move;
    water[j]! += move;
  }

  const level = water.slice();
  for (let j = 0; j < water.length; j += 1) {
    const donors: number[] = [];
    const requests: number[] = [];
    for (const d of [n.left[j]!, n.right[j]!]) {
      if (d < 0 || level[d]! <= level[j]!) continue;
      const request = Math.floor((level[d]! - level[j]! + 1) / 3);
      if (request > 0) {
        donors.push(d);
        requests.push(request);
      }
    }
    if (donors.length === 0) continue;
    const shares = shareCapacity(WATER_CAPACITY - level[j]!, requests, rotation + j);
    donors.forEach((d, i) => {
      water[d]! -= shares[i]!;
      water[j]! += shares[i]!;
    });
  }
}
