/**
 * The three repeatable captures of §17, simulation only: two minutes of play each (7,200 ticks)
 * after a warm up, timed per tick. Rendering is measured on real hardware, not here.
 */
import { performance } from "node:perf_hooks";
import { it } from "vitest";
import { BUILD_ROWS, moduleSpec } from "../../src/content/expansion";
import { moduleProblem, moduleSite, rebuildDeck } from "../../src/sim/build/expansion";
import { TILE_SUB } from "../../src/core/units";
import { scheduleStorm } from "../../src/sim/hazard/events";
import { giveItems } from "../../src/sim/inventory/inventory";
import { spawnMotion } from "../../src/sim/motion/motion";
import {
  applyCommand,
  createWorld,
  IDLE_INPUT,
  stepWorld,
  type TickInput,
  type World,
} from "../../src/sim/world";

const TICKS = 7200;

function capture(
  name: string,
  setup: (world: World) => void,
  input: (i: number) => Partial<TickInput>,
) {
  const world = createWorld();
  for (let i = 0; i < 600; i += 1) stepWorld(world, IDLE_INPUT);
  setup(world);
  const times: number[] = [];
  for (let i = 0; i < TICKS; i += 1) {
    const next = { ...IDLE_INPUT, ...input(i) };
    const start = performance.now();
    stepWorld(world, next);
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const at = (q: number) => times[Math.floor(q * (times.length - 1))]!.toFixed(2);
  const long = times.filter((t) => t > 3).length;
  console.log(
    `${name}: median ${at(0.5)} ms, p95 ${at(0.95)}, p99 ${at(0.99)}, max ${at(1)}, over 3 ms: ${long}/${TICKS}`,
  );
}

it("Harbor Dawn: the first lap from a cold start", () => {
  capture(
    "Harbor Dawn",
    () => {},
    (i) => ({ right: i % 600 < 300, left: i % 600 >= 300 }),
  );
});

it("Full House: five at work, a squall and a fire over a shift change", () => {
  capture(
    "Full House",
    (world) => {
      scheduleStorm(world, { inMinutes: 20, minutes: 200, damage: "seam.works" });
      world.station.fires = [{ id: "bench", x: 45, y: 29, fuel: 450, age: 0 }];
      world.devices = { ...world.devices, lamp: true };
    },
    () => ({}),
  );
});

it("Deep Return: swimming across chunk edges with a full pack while the rig runs", () => {
  capture(
    "Deep Return",
    (world) => {
      world.motion = spawnMotion(66, 36);
      world.inventory = giveItems(world.inventory, "I154", 1, ["pack"])!;
      for (let k = 0; k < 8; k += 1) {
        world.inventory = giveItems(world.inventory, "I001", 1, ["pack"]) ?? world.inventory;
      }
      applyCommand(world, { kind: "dive" });
      const d = world.dive.diver!;
      d.y = 60 * TILE_SUB;
      d.air = 1_000_000;
    },
    (i) => ({ down: i % 400 < 200, left: i % 800 < 400, right: i % 800 >= 400 }),
  );
});

it("Late save: every deck extension, all projects, keepsakes, a squall and two fires", () => {
  capture(
    "Late save",
    (world) => {
      let id = 1000;
      for (const row of BUILD_ROWS) {
        for (const side of [-1, 1] as const) {
          for (;;) {
            const kind = id % 3 === 0 ? "frame" : "span";
            const column = moduleSite(world.station, row, side, moduleSpec(kind).length);
            const use = moduleProblem(world.station, kind, row, column) === null ? kind : "frame";
            if (moduleProblem(world.station, use, row, column) !== null) break;
            const length = moduleSpec(use).length;
            world.station.modules.push({ id: id++, kind: use, row, column, length, built: true });
          }
        }
      }
      rebuildDeck(world);
      world.decor = Array.from({ length: 36 }, (_, i) => ({
        id: i + 1,
        item: `I${565 + i}`,
        column: 4 + i * 2,
        row: 16,
      }));
      const done = { stage: 2, status: "done", running: true } as const;
      world.projects = { refuge: done, observatory: done, neighbourhood: done };
      scheduleStorm(world, { inMinutes: 20, minutes: 300, damage: "seam.works" });
      world.station.fires = [
        { id: "a", x: 45, y: 29, fuel: 450, age: 0 },
        { id: "b", x: 30, y: 29, fuel: 450, age: 0 },
      ];
      console.log(`Late save: ${world.station.modules.length} deck pieces`);
    },
    () => ({}),
  );
});
