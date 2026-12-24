/**
 * The first watch: three things to do on a new station, each noticed when it happens. Nothing waits
 * on it and it never comes back once done.
 */
import { countItem, type ContainerId } from "./inventory/inventory";
import type { World } from "./world";

export interface Guide {
  step: number;
  done: boolean;
}

export const GUIDE_STEPS = 3;

const metal = (world: World, container: ContainerId) =>
  countItem(world.inventory, "I001", container) + countItem(world.inventory, "I002", container);

const DONE: ((world: World) => boolean)[] = [
  (world) => metal(world, "pack") >= 3 || metal(world, "locker") >= 3,
  (world) => metal(world, "locker") >= 3,
  (world) => world.devices.lamp,
];

export function followGuide(world: World): void {
  const guide = world.guide;
  if (guide.done) return;
  let step = guide.step;
  while (step < GUIDE_STEPS && DONE[step]!(world)) step += 1;
  if (step !== guide.step) world.guide = { step, done: step >= GUIDE_STEPS };
}
