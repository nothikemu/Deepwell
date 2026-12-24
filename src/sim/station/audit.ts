/**
 * The development invariant check of §06: every quantity must equal where it started plus every
 * named gain and loss. An empty list means the books balance.
 */
import { GAS, GAS_NAMES, SPECIES } from "../atmosphere/gas";
import { OUTDOORS } from "./layout";
import { devicesOf, type StationState } from "./state";

export function totals(state: StationState) {
  return {
    gas: state.air.sum(),
    water:
      state.water.reduce((a, b) => a + b, 0) +
      state.segments.reduce((a, s) => a + s.amount, 0) +
      devicesOf(state, "tank").reduce((a, t) => a + t.amount + t.used, 0),
    charge: devicesOf(state, "bank").reduce((a, b) => a + b.charge, 0),
    heat: state.heat.energy.subarray(0, OUTDOORS).reduce((a, b) => a + b, 0),
  };
}

export function audit(state: StationState): string[] {
  const problems: string[] = [];
  const l = state.ledger;
  const now = totals(state);
  const check = (name: string, actual: number, expected: number) => {
    if (actual !== expected) problems.push(`${name} is off by ${actual - expected}`);
  };

  if (state.air.gas.some((x) => x < 0)) problems.push("a gas quantity is negative");
  if (state.water.some((x) => x < 0)) problems.push("a water quantity is negative");
  for (let s = 0; s < SPECIES; s += 1) {
    const used = l.breathed + l.burned;
    const converted = s === GAS.oxygen ? -used : s === GAS.carrier ? used : 0;
    const expected = l.baseline.gas[s]! + l.gasIn[s]! - l.gasOut[s]! + l.seeped[s]! + converted;
    check(GAS_NAMES[s]!, now.gas[s]!, expected);
  }
  check(
    "water",
    now.water,
    l.baseline.water +
      l.waterRain +
      l.waterSea -
      l.waterOverboard -
      l.waterUsed -
      l.waterBailed -
      l.waterDried,
  );
  check(
    "stored charge",
    now.charge,
    l.baseline.charge + l.powerCharged - l.powerDischarged - l.powerDiscarded,
  );
  check(
    "power",
    l.powerGenerated + l.powerDischarged,
    l.powerUsed + l.powerCharged + l.powerCurtailed,
  );
  check(
    "heat",
    now.heat,
    l.baseline.heat + l.heatMachines + l.heatAmbient + l.heatGas + l.heatFire,
  );
  return problems;
}
