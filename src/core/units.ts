/**
 * Units. Real frame time, motion ticks and calendar minutes are different things and must not be
 * mixed, so ticks and minutes are branded.
 */
export type Tick = number & { readonly __brand: "Tick" };
export type CalendarMinute = number & { readonly __brand: "CalendarMinute" };

export const asTick = (value: number): Tick => value as Tick;
export const asMinute = (value: number): CalendarMinute => value as CalendarMinute;

export const TILE_PX = 16;
export const TICK_HZ = 60;

/**
 * Simulation positions are integers in subpixels. 3600 per pixel makes every documented px/s and
 * px/s² movement constant an exact integer per tick at 60 Hz.
 */
export const SUB_PER_PX = 3600;
export const TILE_SUB = TILE_PX * SUB_PER_PX;

export const pxToSub = (px: number): number => Math.round(px * SUB_PER_PX);
export const subToPx = (sub: number): number => sub / SUB_PER_PX;
export const pxPerSecondToSubPerTick = (speed: number): number => (speed * SUB_PER_PX) / TICK_HZ;
export const pxPerSecond2ToSubPerTick2 = (accel: number): number =>
  (accel * SUB_PER_PX) / (TICK_HZ * TICK_HZ);
