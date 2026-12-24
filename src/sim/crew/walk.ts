/** Move a figure along its route, one tick. */
import { cellSub, rowSub } from "./state";
import type { Leg } from "./nav";

export interface Walker {
  x: number;
  y: number;
  facing: 1 | -1;
  walked: number;
  route: Leg[];
}

export function walkRoute(w: Walker, walk: number, climb: number): void {
  const leg = w.route[0];
  if (!leg) return;
  if (leg.kind === "walk") {
    const goal = cellSub(leg.column);
    const step = Math.max(-walk, Math.min(walk, goal - w.x));
    if (step !== 0) w.facing = step > 0 ? 1 : -1;
    w.x += step;
    w.walked += Math.abs(step);
    if (w.x === goal) w.route = w.route.slice(1);
    return;
  }
  const goal = rowSub(leg.to);
  const step = Math.max(-climb, Math.min(climb, goal - w.y));
  w.x = cellSub(leg.column);
  w.y += step;
  w.walked += Math.abs(step);
  if (w.y === goal) w.route = w.route.slice(1);
}
