/** The game is composed on a 640x360 logical picture and shown at whole multiples. */
export const LOGICAL_WIDTH = 640;
export const LOGICAL_HEIGHT = 360;
/** Largest internal render multiple in smooth mode. */
export const MAX_SMOOTH_SCALE = 3;

export type RenderMode = "smooth" | "crisp";

export interface Viewport {
  left: number;
  top: number;
  cssWidth: number;
  cssHeight: number;
  renderWidth: number;
  renderHeight: number;
  /** False when the window is smaller than the logical picture and a fractional fit is used. */
  integer: boolean;
}

function smoothMultiple(deviceScale: number): number {
  if (deviceScale <= MAX_SMOOTH_SCALE) return deviceScale;
  if (deviceScale % MAX_SMOOTH_SCALE === 0) return MAX_SMOOTH_SCALE;
  return deviceScale % 2 === 0 ? 2 : MAX_SMOOTH_SCALE;
}

export function fitViewport(
  windowWidth: number,
  windowHeight: number,
  devicePixelRatio: number,
  mode: RenderMode,
): Viewport {
  const deviceFit = Math.min(
    (windowWidth * devicePixelRatio) / LOGICAL_WIDTH,
    (windowHeight * devicePixelRatio) / LOGICAL_HEIGHT,
  );
  const deviceScale = Math.floor(deviceFit + 1e-6);
  const integer = deviceScale >= 1;
  const cssScale = integer
    ? deviceScale / devicePixelRatio
    : Math.min(windowWidth / LOGICAL_WIDTH, windowHeight / LOGICAL_HEIGHT);
  const cssWidth = LOGICAL_WIDTH * cssScale;
  const cssHeight = LOGICAL_HEIGHT * cssScale;
  const multiple = mode === "smooth" && integer ? smoothMultiple(deviceScale) : 1;
  return {
    left: Math.floor((windowWidth - cssWidth) / 2),
    top: Math.floor((windowHeight - cssHeight) / 2),
    cssWidth,
    cssHeight,
    renderWidth: LOGICAL_WIDTH * multiple,
    renderHeight: LOGICAL_HEIGHT * multiple,
    integer,
  };
}

/** Client coordinates to logical picture coordinates; null on the letterbox bars. */
export function toLogical(
  clientX: number,
  clientY: number,
  viewport: Viewport,
): { x: number; y: number } | null {
  const x = ((clientX - viewport.left) / viewport.cssWidth) * LOGICAL_WIDTH;
  const y = ((clientY - viewport.top) / viewport.cssHeight) * LOGICAL_HEIGHT;
  if (x < 0 || y < 0 || x >= LOGICAL_WIDTH || y >= LOGICAL_HEIGHT) return null;
  return { x, y };
}
