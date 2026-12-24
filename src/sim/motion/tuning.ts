/** Movement defaults in logical pixels per second (and per second squared). */
export const WALK_SPEED = 92;
/** Pushing through deep water. */
export const WADE_SPEED = 55.2;
export const CLIMB_SPEED = 64;
export const GROUND_ACCEL = 780;
export const BRAKING = 950;
export const GRAVITY = 680;
export const TERMINAL_FALL = 230;
export const HOP_SPEED = 140;

export const HITBOX_HALF_WIDTH_PX = 5;
export const HITBOX_HEIGHT_PX = 23;

export const COYOTE_TICKS = 6;
export const HOP_BUFFER_TICKS = 6;

/** How far off a ladder's centre line the player may be and still grab it. */
export const LADDER_ACQUIRE_PX = 8;
/** Releasing within this distance of a floor steps onto it. */
export const STATION_SNAP_PX = 5;
export const LADDER_CENTERING_PX_PER_TICK = 2;
/** A short pause at each floor passed on a ladder, so stopping there does not need pixel timing. */
export const STATION_HOLD_TICKS = 14;

export const FOOTSTEP_PX = 18;
export const RUNG_PX = 8;
export const LANDING_TICKS = 10;
