/**
 * Conduction on integer energy. Temperature is energy / capacity; a face moves at most a fraction of
 * what would bring its two sides to equilibrium, so nothing overshoots.
 */
export interface ThermalFace {
  a: number;
  b: number;
  /** Higher means better insulation: 1/conductance of the equalising energy moves per step. */
  conductance: number;
}

export function conduct(
  energy: Int32Array,
  capacity: Int32Array,
  faces: readonly ThermalFace[],
  debt: Int32Array,
): void {
  const delta = new Int32Array(energy.length);
  for (let f = 0; f < faces.length; f += 1) {
    const { a, b, conductance } = faces[f]!;
    const ca = capacity[a]!;
    const cb = capacity[b]!;
    if (ca <= 0 || cb <= 0) continue;
    // Whole units from a to b that would equalise temperature.
    const equalising = Math.trunc((energy[a]! * cb - energy[b]! * ca) / (ca + cb));
    if (equalising === 0 || Math.sign(debt[f]!) * Math.sign(equalising) < 0) debt[f] = 0;
    debt[f]! += Math.trunc((equalising * 64) / conductance);
    const move = Math.trunc(debt[f]! / 64);
    debt[f]! -= move * 64;
    delta[a]! -= move;
    delta[b]! += move;
  }
  for (let i = 0; i < energy.length; i += 1) energy[i]! += delta[i]!;
}
