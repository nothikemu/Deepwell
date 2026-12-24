/**
 * Composition root: builds the session, view, UI, input and audio, runs one frame loop and tears
 * all of it down again. Changing panels never restarts the world or multiplies clocks.
 */
import { Mixer } from "../audio/Mixer";
import type { CueId } from "../audio/Cues";
import { DECK } from "../content/deck";
import { TOWN_DECK } from "../content/town";
import { horizonLights } from "../sim/town/festivals";
import type { MotionState } from "../sim/motion/motion";
import { TICK_HZ, TILE_PX, TILE_SUB, asTick, subToPx, type Tick } from "../core/units";
import { InputState } from "../input/InputState";
import { padFromGamepad } from "../input/gamepad";
import { loadSettings, storeSettings } from "../platform/web/preferences";
import type { Settings } from "../platform/settings";
import { chunkOfCell, CHUNK_SIZE } from "../sim/grid/chunks";
import { activeWork } from "../sim/station/work";
import { gearOf } from "../sim/dive/dive";
import {
  ENV_TICKS,
  IDLE_INPUT,
  workerOf,
  worldTargets,
  type TickInput,
  type World,
  type WorldEvent,
} from "../sim/world";
import { GameUi } from "../ui/GameUi";
import { GameView } from "../view/GameView";
import { TextureLibrary } from "../view/textures/library";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  fitViewport,
  toLogical,
  type Viewport,
} from "../view/viewport";
import { Session } from "./Session";
import type { SavesPort } from "./savesPort";

export interface Game {
  destroy(): void;
}

const CONSUMED_KEYS = new Set([
  "Space",
  "Tab",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "F2",
  "F3",
  "F4",
  "F6",
  "F7",
]);

function cueFor(event: WorldEvent): CueId | null {
  switch (event.type) {
    case "device_toggled":
      return "switch";
    case "container_opened":
      return "crate";
    case "rejected":
      return "deny";
    case "alarm":
      return event.tone === "good" ? null : "alarm";
    case "boss_telegraph":
    case "creature_warning":
    case "dive_warning":
      return "alarm";
    case "voyage_started":
    case "arrived":
      return "horn";
    case "footstep":
      return "step";
    case "rung":
      return "rung";
    case "landed":
      return "land";
    case "operated":
      return "switch";
    case "order_queued":
    case "work_done":
    case "crafted":
    case "craft_started":
      return "transfer";
    case "work_blocked":
      return "deny";
    case "talk_opened":
    case "bed_opened":
    case "tank_opened":
    case "counter_opened":
    case "log_opened":
    case "station_opened":
    case "inspect_opened":
    case "planner_opened":
    case "cache_recovered":
    case "trace_found":
    case "fish_netted":
    case "sounded":
      return "crate";
    case "dived":
    case "surfaced":
      return "land";
    case "stroke":
      return "step";
    case "mined":
      return "transfer";
    case "switch_set":
    case "anchor_set":
      return "switch";
    case "dive_refused":
    case "snagged":
    case "scalded":
    case "rescued":
      return "deny";
    default:
      return null;
  }
}

/** A station note from the last ten game minutes lights DOREEN's lamps. */
const freshNote = (world: World) => {
  const note = world.crew.notes.at(-1);
  const { day, minute } = world.calendar.snapshot();
  return !!note && (day - 1) * 1440 + minute - note.minute < 10;
};

/** The watchkeeper in Port Remnant, drawn between the last two ticks. */
function townFrame(world: World, previous: MotionState, alpha: number, reached: boolean) {
  const { motion } = world;
  const lerp = (a: number, b: number) => subToPx(a + (b - a) * alpha) / TILE_PX;
  const { day, minute } = world.calendar.snapshot();
  return {
    player: {
      x: lerp(previous.x, motion.x),
      y: -lerp(previous.y, motion.y),
      pose: {
        mode: motion.mode,
        vx: subToPx(motion.vx) * TICK_HZ,
        vy: subToPx(motion.vy) * TICK_HZ,
        facing: motion.facing,
        walkPx: subToPx(motion.walkDistance),
        climbPx: subToPx(motion.climbDistance),
        landTicks: motion.landTicks,
        reach: reached ? 0.3 : 0,
        handLamp: world.devices.handLamp,
      },
    },
    day,
    minute,
    lights: horizonLights(world.town),
    lampFixed: world.town.requests["lamp"]?.status === "done",
  };
}

/** How far the town boat has got from the landing, or null when it isn't crossing. */
function ferryOf(world: World): number | null {
  const voyage = world.town.voyage;
  if (world.place !== "boat" || !voyage) return null;
  const gone = 1 - voyage.left / voyage.total;
  const near = voyage.to === "town" ? gone : 1 - gone;
  return Math.min(1, near * 4);
}

/** Daltonisation preview matrices, as seen with each difference. */
function visionFilters(): SVGSVGElement {
  const matrices = {
    protan: "0.567 0.433 0 0 0 0.558 0.442 0 0 0 0 0.242 0.758 0 0 0 0 0 1 0",
    deutan: "0.625 0.375 0 0 0 0.7 0.3 0 0 0 0 0.3 0.7 0 0 0 0 0 1 0",
    tritan: "0.95 0.05 0 0 0 0 0.433 0.567 0 0 0 0.475 0.525 0 0 0 0 0 1 0",
  };
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;width:0;height:0";
  for (const [name, values] of Object.entries(matrices)) {
    const filter = document.createElementNS(ns, "filter");
    filter.id = `vision-${name}`;
    const matrix = document.createElementNS(ns, "feColorMatrix");
    matrix.setAttribute("type", "matrix");
    matrix.setAttribute("values", values);
    filter.append(matrix);
    svg.append(filter);
  }
  return svg;
}

const lampLit = (world: World) =>
  world.devices.lamp && world.station.devices.some((d) => d.kind === "lamp" && d.powered);

const reaches = (event: WorldEvent) =>
  event.type === "container_opened" ||
  event.type === "station_opened" ||
  event.type === "operated" ||
  event.type === "order_queued" ||
  (event.type === "device_toggled" && event.device !== "handLamp") ||
  (event.type === "rejected" && event.reason === "locked");

export interface GameStart {
  world: World;
  note: string | null;
  saves: SavesPort;
}

/** Autosave at least this often while playing, on top of the moments worth keeping. */
const AUTOSAVE_SECONDS = 300;
const KEEP_AFTER = new Set(["day_started", "arrived", "surfaced", "rescued", "project"]);

export async function createGame(
  root: HTMLElement,
  restart: (next?: { world: World; note: string }) => void,
  start: GameStart,
): Promise<Game> {
  let settings: Settings = loadSettings();
  const textures = new TextureLibrary();
  await textures.loadOverrides(new URL("assets/textures/manifest.json", document.baseURI).href);

  const session = new Session({
    world: start.world,
    record: import.meta.env.DEV,
    audit: import.meta.env.DEV,
  });
  const view = new GameView(textures, session.world.grid);
  let keepNow = false;
  let sinceKept = 0;
  root.replaceChildren(view.canvas);

  const input = new InputState();
  input.bindings = settings.bindings;
  const mixer = new Mixer();
  mixer.setMuted(!settings.sound);
  mixer.setVolume(settings.volume, settings.effects, settings.warnings);

  let viewport: Viewport = fitViewport(
    innerWidth,
    innerHeight,
    devicePixelRatio || 1,
    settings.renderMode,
  );
  let reached = false;
  let working = 0;
  let showGrid = false;
  let pointerTarget: string | null = null;

  const ui = new GameUi(root, session, input, mixer, settings, {
    restart,
    saves: start.saves,
    settingsChanged: (next) => {
      settings = next;
      storeSettings(next);
      mixer.setMuted(!next.sound);
      mixer.setVolume(next.volume, next.effects, next.warnings);
      preview(next);
      resize();
    },
  });
  ui.showAssetFailures(textures.failures);
  // Colour vision preview and stronger contrast, over the whole picture.
  const preview = (next: Settings) => {
    view.canvas.style.filter = next.vision === "off" ? "" : `url(#vision-${next.vision})`;
    root.classList.toggle("high-contrast", next.contrast);
  };
  root.append(visionFilters());
  preview(settings);
  if (start.note) ui.say(start.note);
  if (!start.saves.lasting) ui.say("This browser keeps nothing. Export saves to hold on to them.");

  const resize = () => {
    viewport = fitViewport(innerWidth, innerHeight, devicePixelRatio || 1, settings.renderMode);
    view.resize(viewport);
    ui.layout(viewport);
  };
  resize();

  const unsubscribe = session.subscribe((records) => {
    for (const { event } of records) {
      if (KEEP_AFTER.has(event.type)) keepNow = true;
      const cue = cueFor(event);
      if (cue) mixer.play(cue);
      if (reaches(event)) reached = true;
    }
  });

  // ---------------------------------------------------------------- input

  const listeners = new AbortController();
  const on = <K extends keyof WindowEventMap>(
    type: K,
    handler: (event: WindowEventMap[K]) => void,
  ) => addEventListener(type, handler, { signal: listeners.signal });

  const SEARCH_KEYS = new Set(["Escape", "Enter", "NumpadEnter", "ArrowUp", "ArrowDown"]);
  on("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // Typing in a search box is typing, not playing.
    if (event.target instanceof HTMLInputElement) {
      if (!SEARCH_KEYS.has(event.code)) return;
      event.preventDefault();
      if (!event.repeat) ui.handleKey(event.code);
      return;
    }
    const bound = Object.values(input.bindings).some((b) => b.keys.includes(event.code));
    if (bound || CONSUMED_KEYS.has(event.code) || (ui.isOpen && event.code === "Enter")) {
      event.preventDefault();
    }
    mixer.unlock();
    if (event.repeat) {
      if (ui.isOpen && !ui.isCapturing && event.code.startsWith("Arrow")) ui.handleKey(event.code);
      return;
    }
    input.keyDown(event.code);
    ui.handleKey(event.code);
  });
  on("keyup", (event) => {
    // Stops a focused button from clicking a second time on release.
    if (ui.isOpen && (event.code === "Space" || event.code === "Enter")) event.preventDefault();
    input.keyUp(event.code);
  });

  view.canvas.addEventListener(
    "pointerdown",
    (event) => {
      mixer.unlock();
      const point = toLogical(event.clientX, event.clientY, viewport);
      if (ui.building) {
        input.source = "pointer";
        if (event.button === 2) {
          if (!ui.buildCancel()) ui.close();
        } else if (event.button === 0 && point) {
          const cell = view.cellAt(point);
          ui.buildHover(cell.x, cell.y);
          ui.buildApply();
        }
        return;
      }
      if (event.button === 2) return input.press("back");
      if (event.button !== 0 || !point) return;
      // Below, a click is the same as the interact key.
      const id = session.world.place === "sea" ? "sea" : view.pickAt(point);
      if (!id) return;
      pointerTarget = id;
      input.source = "pointer";
    },
    { signal: listeners.signal },
  );
  view.canvas.addEventListener(
    "pointermove",
    (event) => {
      const point = toLogical(event.clientX, event.clientY, viewport);
      if (ui.building) {
        view.canvas.style.cursor = "crosshair";
        if (point) {
          const cell = view.cellAt(point);
          ui.buildHover(cell.x, cell.y);
        }
        return;
      }
      const target = point && session.world.place === "rig" ? view.pickAt(point) : null;
      view.canvas.style.cursor = target ? "pointer" : "default";
    },
    { signal: listeners.signal },
  );
  view.canvas.addEventListener("contextmenu", (e) => e.preventDefault(), {
    signal: listeners.signal,
  });

  let padSeen = false;
  let padButtons = new Set<number>();
  const pollPad = () => {
    const pads = navigator.getGamepads?.() ?? [];
    const pad = pads.find((p) => p?.mapping === "standard") ?? pads.find((p) => p !== null) ?? null;
    if (!pad) {
      if (padSeen) {
        input.setPad(null);
        ui.cancelPending();
        padButtons = new Set();
        padSeen = false;
      }
      return;
    }
    padSeen = true;
    const state = padFromGamepad(pad, settings.deadZone);
    input.setPad(state);
    // The stick steers menus like the d-pad.
    const now = new Set(state.buttons);
    if (state.up) now.add(12);
    if (state.down) now.add(13);
    if (state.left) now.add(14);
    if (state.right) now.add(15);
    for (const button of now) {
      if (padButtons.has(button)) continue;
      mixer.unlock();
      if (ui.isOpen) ui.handlePadButton(button);
    }
    padButtons = now;
  };

  const globalActions = () => {
    if (input.takePressed("perf")) ui.perfVisible = !ui.perfVisible;
    if (import.meta.env.DEV) {
      if (input.takePressed("devGrid")) showGrid = !showGrid;
      if (input.takePressed("devDusk")) session.dispatch({ kind: "devAdvanceToDusk" }, "debug");
      if (input.takePressed("devReset")) session.dispatch({ kind: "devReset" }, "debug");
      // One environment step at a time while the world is halted on a fault.
      if (input.takePressed("devStep") && session.fault) {
        for (let i = 0; i < ENV_TICKS; i += 1) session.step(IDLE_INPUT);
        console.warn("stepped", session.fault, session.world.station.ledger);
      }
    }
    if (!ui.isOpen && session.world.place === "sea") {
      // Below, the build and inspect keys go to the diver as anchor and sounding.
      if (input.takePressed("inventory")) ui.openItems(null);
      else if (input.takePressed("back") || input.takePressed("pause")) ui.openPause();
      else if (input.takePressed("chart") || input.takePressed("overlay")) ui.openChart();
    } else if (!ui.isOpen) {
      if (input.takePressed("inventory")) ui.openItems(null);
      else if (input.takePressed("back") || input.takePressed("pause")) ui.openPause();
      else if (input.takePressed("chart")) {
        // The same key brings up the town map ashore.
        if (session.world.place === "town") ui.openMap();
        else ui.openChart();
      } else if (input.takePressed("crew")) ui.openCrew();
      else if (input.takePressed("inspect")) ui.inspectFocus();
      else if (input.takePressed("build")) ui.openBuild();
      else {
        if (input.takePressed("overlay")) ui.cycleOverlay();
        (["quick1", "quick2", "quick3", "quick4", "quick5"] as const).forEach((action, i) => {
          if (input.takePressed(action)) ui.useQuick(i);
        });
        if (input.takePressed("quickPrev")) ui.cycleSelectedQuick(-1);
        if (input.takePressed("quickNext")) ui.cycleSelectedQuick(1);
      }
    }
    if (ui.isOpen) input.clearPressed();
  };

  const sample = (_tick: Tick): TickInput => {
    const target = pointerTarget;
    pointerTarget = null;
    const below = session.world.place === "sea";
    return {
      ...IDLE_INPUT,
      left: input.isHeld("left"),
      right: input.isHeld("right"),
      up: input.isHeld("up"),
      down: input.isHeld("down"),
      hop: input.takePressed("hop"),
      interact: input.takePressed("interact") || target !== null,
      lamp: input.takePressed("lamp"),
      ...(below && input.takePressed("build") ? { anchor: true } : {}),
      ...(below && input.takePressed("inspect") ? { scan: true } : {}),
      ...(target && !below ? { interactTarget: target } : {}),
    };
  };

  // ---------------------------------------------------------------- focus

  const blur = () => {
    input.clear();
    pointerTarget = null;
    ui.cancelPending();
    session.pause("blur");
    mixer.suspend();
  };
  const focus = () => {
    if (document.hidden) return;
    session.resume("blur");
    mixer.resume();
    last = performance.now();
  };
  on("blur", blur);
  on("focus", focus);
  const visibility = () => {
    if (!document.hidden) return focus();
    blur();
    // A best effort; the autosaves at stable moments are what count.
    void start.saves.save("auto", session.world);
  };
  document.addEventListener("visibilitychange", visibility, { signal: listeners.signal });
  on("resize", resize);

  // ---------------------------------------------------------------- loop

  const frameTimes: number[] = [];
  let last = performance.now();
  let time = 0;
  let raf = 0;
  let published = "";

  const publish = () => {
    const { motion, devices, station } = session.world;
    const calendar = session.world.calendar.snapshot();
    const column = Math.floor(motion.x / TILE_SUB);
    const deck = session.world.place === "town" ? TOWN_DECK : DECK;
    const floor = deck.floors.find(
      (f) => f.row * TILE_SUB === motion.y && column >= f.from && column <= f.to,
    );
    const diver = session.world.dive.diver;
    const data: Record<string, string> = {
      place: session.world.place,
      depth: diver ? String(Math.floor(diver.y / TILE_SUB)) : "",
      air: diver ? String(Math.ceil(diver.air / 100)) : "",
      floor: floor?.id ?? "",
      column: String(column),
      mode: motion.mode,
      lamp: String(devices.lamp),
      beacon: String(devices.beacon),
      handLamp: String(devices.handLamp),
      fan: station.devices.some((d) => d.id === "fan.aft" && d.kind === "fan" && d.powered)
        ? "on"
        : "off",
      // Aft bay oxygen in per mille, as its gauge reads it.
      aft: String(
        station.devices.flatMap((d) => (d.kind === "gauge" ? [d.reading.oxygen] : []))[0] ?? "",
      ),
      jobs: String(station.orders.length),
      day: String(calendar.day),
      minute: String(calendar.minute),
      panel: ui.panelKind,
      paused: String(session.paused),
      ready: "true",
    };
    const key = Object.values(data).join("|");
    if (key === published) return;
    published = key;
    Object.assign(root.dataset, data);
  };

  const perfLines = (): string[] => {
    const sorted = [...frameTimes].sort((a, b) => a - b);
    const at = (p: number) =>
      (sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0).toFixed(1);
    const mean = sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length);
    const camera = view.cameraCentre;
    const from = chunkOfCell(
      Math.floor((camera.x - LOGICAL_WIDTH / 2) / TILE_PX),
      Math.floor((camera.y - LOGICAL_HEIGHT / 2) / TILE_PX),
    );
    const to = chunkOfCell(
      Math.floor((camera.x + LOGICAL_WIDTH / 2) / TILE_PX),
      Math.floor((camera.y + LOGICAL_HEIGHT / 2) / TILE_PX),
    );
    const visible = (to.cx - from.cx + 1) * (to.cy - from.cy + 1);
    const total = Math.ceil(DECK.width / CHUNK_SIZE) * Math.ceil(DECK.height / CHUNK_SIZE);
    const { motion } = session.world;
    const cell = {
      x: Math.floor(subToPx(motion.x) / TILE_PX),
      y: Math.floor(subToPx(motion.y) / TILE_PX),
    };
    const chunk = chunkOfCell(cell.x, cell.y);
    const { calls, triangles } = view.stats;
    return [
      `fps ${(1000 / Math.max(mean, 0.001)).toFixed(0)}  frame ms p50 ${at(0.5)} p95 ${at(0.95)} p99 ${at(0.99)}`,
      `steps ${session.scheduler.lastSteps}  dropped ${session.scheduler.droppedSeconds.toFixed(2)} s  tick ${session.world.tick}`,
      `chunks in view ${visible} / ${total}  cell ${cell.x},${cell.y}  chunk ${chunk.cx},${chunk.cy}`,
      `input ${input.source}  render ${viewport.renderWidth}x${viewport.renderHeight}`,
      `draw calls ${calls}  triangles ${triangles}`,
    ];
  };

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const elapsed = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(elapsed, 0.1);
    time += dt;
    frameTimes.push(elapsed * 1000);
    if (frameTimes.length > 240) frameTimes.shift();

    pollPad();
    globalActions();
    session.frame(elapsed, sample);
    // The figure keeps reaching while there is work in hand.
    if (!ui.isOpen && activeWork(session.world.station, workerOf(session.world))) {
      working += dt;
      if (working > 0.55) {
        working = 0;
        reached = true;
      }
    }

    const world = session.world;
    const calendar = world.calendar.snapshot();
    if (!session.paused) sinceKept += dt;
    // Kept between ticks, when everything is settled.
    if ((keepNow || sinceKept >= AUTOSAVE_SECONDS) && start.saves.status !== "saving") {
      keepNow = false;
      sinceKept = 0;
      void start.saves.save("auto", world);
    }
    view.render({
      motion: world.motion,
      previous: session.previousMotion,
      alpha: session.paused ? 1 : session.scheduler.alpha,
      devices: world.devices,
      minute: calendar.minute,
      tick: asTick(world.tick),
      openContainer: ui.openContainer,
      focusId: ui.isOpen ? null : world.focusId,
      station: world.station,
      targets: worldTargets(world),
      lampLit: lampLit(world),
      ...ui.viewState(),
      reached,
      dt,
      time,
      reducedMotion: settings.reducedMotion,
      showGrid,
      crew: world.crew,
      hazards: world.hazards,
      world,
      town:
        world.place === "town"
          ? townFrame(
              world,
              session.previousMotion,
              session.paused ? 1 : session.scheduler.alpha,
              reached,
            )
          : null,
      ferry: ferryOf(world),
      festivalLights: horizonLights(world.town).slice(9),
      previousCrew: session.paused ? null : session.previousCrew,
      freshNote: freshNote(world),
      sea:
        world.place === "sea"
          ? {
              dive: world.dive,
              previous: session.paused ? null : session.previousDiver,
              suit: gearOf(world.inventory).suit,
              lampTier: gearOf(world.inventory).lamp,
            }
          : null,
    });
    reached = false;
    ui.update(dt, {
      day: calendar.day,
      minute: calendar.minute,
      focusId: world.focusId,
      lamp: world.devices.lamp,
      beacon: world.devices.beacon,
    });
    ui.showSpeech(view.cameraCentre);
    if (ui.perfVisible) ui.setPerf(perfLines());
    else ui.setPerf([]);
    publish();
  };
  if (document.hidden) blur();
  raf = requestAnimationFrame(loop);

  // Development builds only: browser tests and screenshot tours can reach the session.
  if (import.meta.env.DEV) Object.assign(window, { __rig: { session, view } });

  return {
    destroy() {
      if (import.meta.env.DEV) delete (window as { __rig?: unknown }).__rig;
      cancelAnimationFrame(raf);
      listeners.abort();
      unsubscribe();
      ui.dispose();
      view.dispose();
      textures.dispose();
      mixer.dispose();
      root.replaceChildren();
      for (const key of Object.keys(root.dataset)) delete root.dataset[key];
    },
  };
}
