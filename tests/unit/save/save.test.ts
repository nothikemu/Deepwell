/**
 * A save is a promise: every half-finished thing round trips and stays in step; a cut write, a full
 * disk, a newer format, a stale writer or a bad file never costs what was already there.
 */
import { describe, expect, it } from "vitest";
import { SaveManager } from "../../../src/app/Saves";
import { Session } from "../../../src/app/Session";
import { MemoryBackend } from "../../../src/platform/saves/memory";
import { envelopeOf, openEnvelope, SCHEMA } from "../../../src/sim/save/envelope";
import { spawnMotion } from "../../../src/sim/motion/motion";
import { scheduleStorm } from "../../../src/sim/hazard/events";
import { countItem, giveItems } from "../../../src/sim/inventory/inventory";
import {
  applyCommand,
  createWorld,
  IDLE_INPUT,
  stepWorld,
  type TickInput,
  type World,
} from "../../../src/sim/world";
import v1 from "./fixtures/v1.json";
import m7 from "./fixtures/m7.json";
import { TILE_SUB } from "../../../src/core/units";

const manager = (backend = new MemoryBackend()) =>
  new SaveManager(
    backend,
    () => "2026-12-24T12:00:00Z",
    () => "world-a",
  );

const hold = (world: World, input: Partial<TickInput>, ticks: number) => {
  for (let i = 0; i < ticks; i += 1) stepWorld(world, { ...IDLE_INPUT, ...input });
};

const SCENARIOS: [string, (world: World) => void][] = [
  [
    "mid climb",
    (w) => {
      w.motion = spawnMotion(39, 23);
      hold(w, { down: true }, 40);
    },
  ],
  [
    "a recipe half made",
    (w) => {
      w.motion = spawnMotion(34, 30);
      w.inventory = giveItems(w.inventory, "I001", 2, ["pack"])!;
      applyCommand(w, { kind: "craft", station: "press", output: "I061" });
      hold(w, {}, 60);
    },
  ],
  [
    "a storm on the way",
    (w) => {
      scheduleStorm(w, { inMinutes: 100, minutes: 60, damage: "seam.aft" });
    },
  ],
  [
    "a rock half cut",
    (w) => {
      w.motion = spawnMotion(66, 36);
      applyCommand(w, { kind: "dive" });
      hold(w, { down: true }, 500);
      hold(w, { interact: true }, 1);
      hold(w, {}, 20);
    },
  ],
  [
    "the lamp off",
    (w) => {
      w.devices = { ...w.devices, beacon: false, lamp: false };
    },
  ],
  [
    "the boat mid crossing",
    (w) => {
      w.motion = spawnMotion(86, 36);
      applyCommand(w, { kind: "sail" });
      hold(w, {}, 30);
    },
  ],
  [
    "a conversation half told",
    (w) => {
      w.place = "town";
      w.motion = spawnMotion(9, 30);
      w.town.trust.tavi = 200;
      applyCommand(w, { kind: "talk", person: "tavi" });
      applyCommand(w, { kind: "sceneNext" });
    },
  ],
];

describe("round trips", () => {
  it.each(SCENARIOS)("keeps %s and stays in step", { timeout: 60_000 }, async (_, setup) => {
    const saves = manager();
    const original = createWorld();
    setup(original);
    expect((await saves.save("slot.1", original)).ok).toBe(true);
    const loaded = await saves.load("slot.1");
    if (!loaded.ok) throw new Error(loaded.reason);
    const a = new Session({ world: original });
    const b = new Session({ world: loaded.world });
    expect(b.snapshot()).toEqual(a.snapshot());
    for (let i = 0; i < 600; i += 1) {
      const input = { ...IDLE_INPUT, right: i % 90 < 30, down: i % 200 < 60 };
      a.step(input);
      b.step(input);
    }
    expect(b.snapshot()).toEqual(a.snapshot());
  });
});

describe("keeping what's there", () => {
  it("survives a write cut at any stage", async () => {
    for (const stage of ["read", "write", "verify"] as const) {
      const backend = new MemoryBackend();
      const saves = manager(backend);
      const world = createWorld();
      await saves.save("slot.1", world);
      world.town.chits = 99;
      backend.failAt = stage;
      expect((await saves.save("slot.1", world)).ok).toBe(false);
      backend.failAt = null;
      const loaded = await saves.load("slot.1");
      if (!loaded.ok) throw new Error(`${stage}: ${loaded.reason}`);
      expect(loaded.world.town.chits, stage).toBe(12);
      expect(saves.status).toBe("failed");
    }
  });

  it("says when there's no space, and keeps the old save", async () => {
    const backend = new MemoryBackend();
    const saves = manager(backend);
    const world = createWorld();
    await saves.save("slot.1", world);
    backend.quota = 10;
    expect(await saves.save("slot.1", world)).toMatchObject({ ok: false, reason: "full" });
    expect((await saves.load("slot.1")).ok).toBe(true);
  });

  it("takes two writes at once one after another", async () => {
    const saves = manager();
    const world = createWorld();
    const [a, b] = await Promise.all([saves.save("slot.1", world), saves.save("slot.1", world)]);
    expect(a.ok && b.ok).toBe(true);
    expect((await saves.list())[0]!.revision).toBe(2);
  });

  it("won't let a stale writer overwrite a newer save", async () => {
    const backend = new MemoryBackend();
    const one = manager(backend);
    const two = manager(backend);
    const world = createWorld();
    await one.save("slot.1", world);
    await two.load("slot.1");
    await one.save("slot.1", world);
    expect(await two.save("slot.1", world)).toMatchObject({ ok: false, reason: "stale" });
  });

  it("refuses a newer format and leaves it untouched", async () => {
    const backend = new MemoryBackend();
    const saves = manager(backend);
    await saves.save("slot.1", createWorld());
    const record = backend.records.get("slot.1")!;
    record.current = { ...record.current, schema: SCHEMA + 1 };
    record.previous = null;
    const before = JSON.stringify(record);
    expect(await saves.load("slot.1")).toMatchObject({
      ok: false,
      reason: "future",
      version: SCHEMA + 1,
    });
    expect(JSON.stringify(backend.records.get("slot.1"))).toBe(before);
  });

  it("falls back to the backup when the newest copy is damaged", async () => {
    const backend = new MemoryBackend();
    const saves = manager(backend);
    const world = createWorld();
    await saves.save("slot.1", world);
    await saves.save("slot.1", world);
    const record = backend.records.get("slot.1")!;
    record.current = { ...record.current, payload: record.current.payload.slice(3) };
    expect(await saves.load("slot.1")).toMatchObject({ ok: true, recovered: true });
  });

  it("turns away a bad or foreign file without writing anything", async () => {
    const backend = new MemoryBackend();
    const saves = manager(backend);
    await saves.save("slot.1", createWorld());
    const good = (await saves.export("slot.1"))!;
    for (const [text, reason] of [
      ["not json", "format"],
      [JSON.stringify({ format: "something-else" }), "format"],
      [good.replace('"tick":0', '"tick":5'), "corrupt"],
    ] as const) {
      expect(await saves.import(text, "slot.2"), reason).toMatchObject({ ok: false, reason });
    }
    expect(backend.records.has("slot.2")).toBe(false);
    expect((await saves.import(good, "slot.2")).ok).toBe(true);
    expect((await saves.load("slot.2")).ok).toBe(true);
  });
});

describe("older saves", () => {
  it("are brought up one version at a time", () => {
    const opened = openEnvelope(v1);
    if (!opened.ok) throw new Error(opened.reason);
    expect(opened.world.name).toBe("Station Six");
    expect(opened.world.inventory.quick[0]).not.toBeNull();
    expect(
      envelopeOf(opened.world, {
        build: "test",
        world: "w",
        slot: "s",
        revision: 1,
        created: "x",
        updated: "x",
      }).schema,
    ).toBe(SCHEMA);
  });
});

describe("upgrading from the previous build", () => {
  it("keeps where you were, what you carried and who trusts you", async () => {
    const saves = manager();
    expect((await saves.import(JSON.stringify(m7), "slot.1")).ok).toBe(true);
    const loaded = await saves.load("slot.1");
    if (!loaded.ok) throw new Error(loaded.reason);
    const world = loaded.world;
    expect(world.motion.x / TILE_SUB).toBeCloseTo(47.5);
    expect(world.motion.y / TILE_SUB).toBe(30);
    expect(countItem(world.inventory, "I569", "pack")).toBe(1);
    expect(countItem(world.inventory, "I001", "locker")).toBe(3);
    expect(world.town).toMatchObject({ chits: 57, choices: { "tavi.2": "keep" } });
    expect(world.town.trust.tavi).toBe(340);
    expect(world.name).toBe("Window Six");
    // A returning watchkeeper isn't walked through the basics again.
    expect(world.guide).toEqual({ step: 3, done: true });
    expect(envelopeOf(world, m7).schema).toBe(SCHEMA);
    expect(SCHEMA).toBeGreaterThan(m7.schema);
  });
});
