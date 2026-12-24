/**
 * Salt separator rule: each cycle splits 10 marks into 7 fresh and 3 brine. It never runs more
 * cycles than the smallest output can hold. The machine itself arrives with sea water intake.
 */
export const SEPARATOR = { input: 10, fresh: 7, brine: 3 } as const;

export function separatorCycles(stock: { input: number; freshRoom: number; brineRoom: number }) {
  const cycles = Math.min(
    Math.floor(stock.input / SEPARATOR.input),
    Math.floor(stock.freshRoom / SEPARATOR.fresh),
    Math.floor(stock.brineRoom / SEPARATOR.brine),
  );
  return {
    cycles,
    used: cycles * SEPARATOR.input,
    fresh: cycles * SEPARATOR.fresh,
    brine: cycles * SEPARATOR.brine,
  };
}
