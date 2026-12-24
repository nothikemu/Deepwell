/**
 * The HUD and every panel, in HTML over the picture so text scales on its own and stays readable.
 * The UI only submits commands; it never edits the world.
 */
import type { EventRecord, Session } from "../app/Session";
import type { Mixer } from "../audio/Mixer";
import { ICON_PALETTE, ITEMS, getItem, type ItemDefinition, type ItemId } from "../content/items";
import {
  ACTIONS,
  bindingLabel,
  buttonName,
  keyName,
  rebind,
  rebindButton,
  restoreDefaults,
  type Action,
} from "../input/bindings";
import type { InputState } from "../input/InputState";
import {
  DEAD_ZONES,
  defaultSettings,
  TEXT_SCALES,
  VISIONS,
  VOLUMES,
  type Settings,
  type Vision,
} from "../platform/settings";
import { leftHandedBindings } from "../input/bindings";
import { ASSIST_NAMES, type Assist } from "../content/hazards";
import { placeableFor } from "../content/utilities";
import { phaseOfMinute, TICKS_PER_MINUTE } from "../sim/calendar";
import { countItem, type ContainerId, type SlotRef, type Stack } from "../sim/inventory/inventory";
import { reachable } from "../sim/interaction/interaction";
import { alerts, roomReadout } from "../sim/station/inspect";
import { BANK_CAPACITY, devicesOf } from "../sim/station/state";
import { activeWork, moveProblem, reserved, type CraftStation } from "../sim/station/work";
import {
  DIVE_GATE,
  ENV_TICKS,
  gridOf,
  IDLE_INPUT,
  workerOf,
  worldTargets,
  type World,
} from "../sim/world";
import { subToPx } from "../core/units";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../view/viewport";
import { OVERLAYS, type Mark, type Overlay, type Trace } from "../view/marks";
import type { Viewport } from "../view/viewport";
import { el } from "./dom";
import { moveFocus, type Direction } from "./gridNav";
import { captionFor, countOf } from "./messages";
import {
  buildTools,
  cursorMark,
  orderAt,
  orderMarks,
  predictBuild,
  removableAt,
  searchRecipes,
  type Tool,
} from "./planning";
import { forecast, hazardAlerts } from "./hazardPanels";
import { renderProjects, renderRaft, renderSaves, renderVoice } from "./longPanels";
import type { SavesPort } from "../app/savesPort";
import type { SlotSummary } from "../app/Saves";
import type { ProjectId } from "../content/projects";
import type { ProjectAction } from "../sim/projects";
import { displayable } from "../sim/build/decor";
import {
  calendarName,
  hhmm,
  renderFestival,
  renderHeld,
  renderLedger,
  renderMap,
  renderPerson,
  renderRequests,
  renderScene,
  renderShed,
  renderTravel,
} from "./townPanels";
import { personSpec, type PersonId } from "../content/town";
import { festivalOn } from "../sim/town/festivals";
import { stampOf } from "../sim/town/shop";
import { diveReadout, readout, renderChart, renderPlanner } from "./divePanels";
import {
  PRIORITY_NAMES,
  renderBeds,
  renderCounter,
  renderCrew,
  renderResident,
  renderTank,
} from "./crewPanels";
import { JOBS, residentSpec, type JobKind, type ResidentId } from "../content/residents";
import type { ItemId as Item } from "../content/items";
import { diveFocus } from "../sim/dive/dive";
import {
  craftDetail,
  renderBuild,
  renderCraft,
  renderInspect,
  renderOverview,
  renderRecipes,
  type PanelKit,
} from "./stationPanels";
import { inspect } from "../sim/station/inspect";

type Panel =
  | { kind: "none" }
  | { kind: "items"; container: ContainerId | null }
  | { kind: "craft"; station: CraftStation; query: string }
  /** A device id, "segment:<id>" or "overview". */
  | { kind: "inspect"; target: string; confirm: boolean }
  | { kind: "build"; x: number; y: number; tool: number; rotation: number }
  | { kind: "planner" }
  | { kind: "chart" }
  | { kind: "resident"; id: ResidentId }
  | { kind: "travel" }
  | { kind: "held" }
  | { kind: "person"; id: PersonId }
  | { kind: "scene" }
  | { kind: "requests" }
  | { kind: "ledger" }
  | { kind: "map" }
  | { kind: "festival" }
  | { kind: "shed" }
  | { kind: "saves"; slots: SlotSummary[] | null; confirm: string | null }
  | { kind: "projects"; name: string }
  | { kind: "voice" }
  | { kind: "raft" }
  | { kind: "crew" }
  | { kind: "beds"; bed: number }
  | { kind: "tank" }
  | { kind: "counter" }
  | { kind: "pause" }
  | { kind: "settings" }
  | { kind: "controls"; capturing: Action | null };

interface Split {
  from: SlotRef;
  amount: number;
  max: number;
}

export interface UiCallbacks {
  restart(next?: { world: World; note: string }): void;
  saves: SavesPort;
  settingsChanged(settings: Settings): void;
}

const CAPTION_SECONDS = 3.6;
const VISION_NAMES: Record<Vision, string> = {
  off: "Off",
  protan: "Protan",
  deutan: "Deutan",
  tritan: "Tritan",
};
/** The next choice in a list, either way round. */
const cycle = <T>(list: readonly T[], value: T, step: number): T =>
  list[(list.indexOf(value) + step + list.length) % list.length]!;
const PLAY_ACTIONS = ACTIONS.filter((a) => !a.startsWith("dev"));
const ACTION_NAMES: Record<Action, string> = {
  left: "Walk left",
  right: "Walk right",
  up: "Climb up",
  down: "Climb down",
  hop: "Hop",
  interact: "Interact",
  inventory: "Pack",
  back: "Back and close",
  lamp: "Hand lamp",
  inspect: "Inspect",
  build: "Build",
  overlay: "Station overlay",
  chart: "Dive chart",
  crew: "The crew",
  quick1: "Quick slot 1",
  quick2: "Quick slot 2",
  quick3: "Quick slot 3",
  quick4: "Quick slot 4",
  quick5: "Quick slot 5",
  quickPrev: "Previous quick slot",
  quickNext: "Next quick slot",
  pause: "Pause",
  perf: "Performance view",
  devGrid: "Collision overlay",
  devDusk: "Skip to dusk",
  devReset: "Return to spawn",
  devStep: "Step once while halted",
};
const DIRECTIONS: Record<string, Direction> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
};
const OVERLAY_NAMES: Record<Overlay, string> = {
  off: "Off",
  air: "Air",
  power: "Power",
  water: "Water",
  signal: "Command wire",
};
/** How far the build cursor may stray from the figure, in cells. */
const CURSOR_REACH = { x: 18, up: 10, down: 3 };
const PAD_DIRECTIONS: Record<number, Direction> = { 12: "up", 13: "down", 14: "left", 15: "right" };
const CONTAINER_NAMES: Record<ContainerId, string> = {
  pack: "Pack",
  locker: "Your locker",
  crate: "Supply crate",
  spares: "Spares chest",
  strainer: "Salvage strainer",
  pantry: "Galley pantry",
};

function iconUrl(item: ItemDefinition): string {
  const canvas = el("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  item.icon.forEach((row, y) => {
    [...row].forEach((char, x) => {
      const colour = ICON_PALETTE[char];
      if (!colour) return;
      ctx.fillStyle = colour;
      ctx.fillRect(x, y, 1, 1);
    });
  });
  return canvas.toDataURL();
}

export interface HudState {
  day: number;
  minute: number;
  focusId: string | null;
  lamp: boolean;
  beacon: boolean;
}

export class GameUi implements PanelKit {
  readonly root = el("div", "stage-ui");
  perfVisible = false;
  private panel: Panel = { kind: "none" };
  private held: SlotRef | null = null;
  private split: Split | null = null;
  private focus = "";
  private rows: string[][] = [];
  private notice = "";
  private selectedQuick = 0;
  private overlayMode: Overlay = "off";
  /** Restarting loses progress, so it takes a second press. */
  private confirmRestart = false;
  /** A called rescue drops the salvage, so it takes a second press too. */
  private confirmRescue = false;

  private readonly clock = el("div", "clock");
  private readonly hint = el("div", "hint");
  private readonly quick = el("div", "quickbar");
  private readonly prompt = el("div", "prompt");
  private readonly captions = el("div", "captions");
  private readonly perf = el("pre", "perf");
  private readonly status = el("div", "status-line");
  private readonly working = el("div", "working");
  private readonly dive = el("div", "divehud");
  private readonly bubbles = el("div", "bubbles");
  private readonly guide = el("div", "guide");
  private guideKey = "";
  private readonly fault = el("div", "fault");
  private readonly assets = el("div", "assets");
  private readonly layer = el("div", "panel-layer");
  private readonly icons = new Map<ItemId, string>(ITEMS.map((item) => [item.id, iconUrl(item)]));
  private active: { text: string; until: number; ambient: boolean }[] = [];
  private now = 0;
  private hudKey = "";
  private statusKey = "";
  private diveKey = "";
  private promptKey = "";
  private bubbleKey = "";
  private readonly unsubscribe: () => void;

  constructor(
    parent: HTMLElement,
    private readonly session: Session,
    private readonly input: InputState,
    private readonly audio: Mixer,
    private settings: Settings,
    private readonly callbacks: UiCallbacks,
  ) {
    this.guide.hidden = true;
    this.captions.setAttribute("aria-live", "polite");
    this.prompt.setAttribute("aria-live", "polite");
    this.layer.hidden = true;
    this.perf.hidden = true;
    this.assets.hidden = true;
    this.status.setAttribute("aria-live", "polite");
    this.working.hidden = true;
    this.fault.hidden = true;
    this.fault.setAttribute("role", "alert");
    this.root.append(
      this.fault,
      this.bubbles,
      this.guide,
      this.status,
      this.dive,
      this.working,
      this.clock,
      this.hint,
      this.quick,
      this.prompt,
      this.captions,
      this.perf,
      this.assets,
      this.layer,
    );
    parent.append(this.root);
    this.layer.addEventListener("contextmenu", (e) => e.preventDefault());
    this.unsubscribe = session.subscribe((records) => this.handleEvents(records));
    this.applySettings();
  }

  get isOpen(): boolean {
    return this.panel.kind !== "none";
  }

  get panelKind(): string {
    return this.panel.kind === "items" ? (this.panel.container ?? "pack") : this.panel.kind;
  }

  get openContainer(): ContainerId | null {
    return this.panel.kind === "items" ? this.panel.container : null;
  }

  get building(): boolean {
    return this.panel.kind === "build";
  }

  get station() {
    return this.session.world.station;
  }

  get inventory() {
    return this.session.world.inventory;
  }

  private get inTown(): boolean {
    return this.session.world.place === "town";
  }

  addRow(ids: string[]): void {
    this.rows.push(ids);
  }

  icon(item: ItemId): HTMLImageElement {
    const image = el("img", "icon");
    image.src = this.icons.get(item) ?? "";
    image.alt = "";
    return image;
  }

  /** What the picture should show on top of the world. */
  viewState(): { overlay: Overlay; marks: Mark[]; trace: Trace | null } {
    const marks = orderMarks(this.station);
    let trace: Trace | null = null;
    let overlay = this.overlayMode;
    if (this.panel.kind === "build") {
      const tool = this.tools()[this.panel.tool]!;
      marks.push(
        cursorMark(
          this.station,
          this.inventory,
          tool,
          this.panel.x,
          this.panel.y,
          this.panel.rotation,
        ),
      );
      // Show the lines being laid while laying them.
      const part = tool.kind === "place" ? placeableFor(tool.item) : null;
      if (part?.type === "segment") {
        overlay = part.medium === "bus" ? "power" : part.medium === "signal" ? "signal" : "water";
      }
    }
    if (this.panel.kind === "inspect")
      trace = inspect(this.station, this.panel.target)?.trace ?? null;
    return { overlay, marks, trace };
  }

  get isCapturing(): boolean {
    return this.panel.kind === "controls" && this.panel.capturing !== null;
  }

  layout(viewport: Viewport): void {
    const style = this.root.style;
    style.left = `${viewport.left}px`;
    style.top = `${viewport.top}px`;
    style.width = `${viewport.cssWidth}px`;
    style.height = `${viewport.cssHeight}px`;
    style.setProperty("--u", `${viewport.cssWidth / 640}px`);
  }

  private applySettings(): void {
    this.root.style.setProperty("--text", String(this.settings.textScale));
    this.root.classList.toggle("reduced-motion", this.settings.reducedMotion);
  }

  private changeSettings(next: Partial<Settings>): void {
    this.settings = { ...this.settings, ...next };
    this.applySettings();
    this.input.bindings = this.settings.bindings;
    this.callbacks.settingsChanged(this.settings);
    this.hudKey = "";
  }

  // ---------------------------------------------------------------- events

  private handleEvents(records: readonly EventRecord[]): void {
    for (const { event } of records) {
      const flavour =
        event.type === "device_toggled" || event.type === "phase_changed" || event.type === "bark";
      const text = captionFor(event);
      const ambient = event.type === "bark" || event.type === "cooked";
      if (text && (this.settings.captions || !flavour)) this.say(text, ambient);
      if (event.type === "container_opened") this.openItems(event.container);
      if (event.type === "station_opened") this.openCraft(event.station);
      if (event.type === "inspect_opened") this.openInspect(event.target);
      if (event.type === "planner_opened") this.openPlanner();
      if (event.type === "talk_opened") this.openResident(event.who);
      if (event.type === "bed_opened") this.openView({ kind: "beds", bed: event.bed });
      if (event.type === "tank_opened") this.openView({ kind: "tank" });
      if (event.type === "counter_opened") this.openView({ kind: "counter" });
      if (event.type === "log_opened") this.openCrew();
      if (event.type === "travel_opened") this.openView({ kind: "travel" });
      if (event.type === "map_opened") this.openView({ kind: "map" });
      if (event.type === "shed_opened") this.openView({ kind: "shed" });
      if (event.type === "requests_opened") this.openView({ kind: "requests" });
      if (event.type === "ledger_opened") this.openView({ kind: "ledger" });
      if (event.type === "festival_opened") this.openView({ kind: "festival" });
      if (event.type === "person_opened") this.openView({ kind: "person", id: event.who });
      if (event.type === "scene_opened") this.openView({ kind: "scene" });
      if (event.type === "raft_opened") this.openView({ kind: "raft" });
      if (event.type === "boss_ready") this.openView({ kind: "voice" });
      if (event.type === "voyage_held") this.openView({ kind: "held" });
      // A rescue, a surfacing or an arrival ends whatever was open.
      if (
        (event.type === "rescued" || event.type === "surfaced" || event.type === "arrived") &&
        this.isOpen
      )
        this.close();
    }
    if (this.panel.kind === "items" || this.panel.kind === "inspect") this.render();
    this.hudKey = "";
  }

  say(text: string, ambient = false): void {
    this.active = this.active.filter((c) => c.text !== text);
    this.active.push({ text, until: this.now + CAPTION_SECONDS, ambient });
    // Chatter makes way for anything that matters.
    while (this.active.length > 3) {
      const chatter = this.active.findIndex((c) => c.ambient);
      this.active.splice(Math.max(0, chatter), 1);
    }
    this.renderCaptions();
  }

  private renderCaptions(): void {
    this.captions.replaceChildren(...this.active.map((c) => el("div", "caption", c.text)));
  }

  showAssetFailures(failures: readonly { name: string; reason: string }[]): void {
    if (failures.length === 0) return;
    this.assets.hidden = false;
    const close = el("button", "", "Dismiss");
    close.addEventListener("click", () => (this.assets.hidden = true));
    this.assets.replaceChildren(
      el("strong", "", "Some art could not load. Painted defaults are in use."),
      ...failures.map((f) => el("div", "", `${f.name}: ${f.reason}`)),
      close,
    );
  }

  // ---------------------------------------------------------------- panels

  openCraft(station: CraftStation): void {
    this.panel = { kind: "craft", station, query: "" };
    const recipes = searchRecipes(station, "");
    const ready = recipes.find((r) =>
      r.inputs.every(([id, count]) => countItem(this.inventory, id, "pack") >= count),
    );
    this.focus = `r:${(ready ?? recipes[0])?.output ?? ""}`;
    this.enter("panel");
  }

  openInspect(target: string): void {
    this.panel = { kind: "inspect", target, confirm: false };
    this.focus = "i:minute";
    this.enter("panel");
  }

  /** The inspect key: what you stand by, or the whole station. */
  inspectFocus(): void {
    const id = this.session.world.focusId;
    const known = id !== null && inspect(this.station, id) !== null;
    this.openInspect(known ? id : "overview");
  }

  cycleOverlay(): void {
    const next = (OVERLAYS.indexOf(this.overlayMode) + 1) % OVERLAYS.length;
    this.overlayMode = OVERLAYS[next]!;
    this.say(`Overlay: ${OVERLAY_NAMES[this.overlayMode]}.`);
    this.hudKey = "";
  }

  openBuild(item?: ItemId): void {
    const worker = workerOf(this.session.world);
    const found = buildTools(this.inventory).findIndex(
      (t) => t.kind === "place" && t.item === item,
    );
    this.panel = {
      kind: "build",
      x: Math.floor(worker.x) + 1,
      // Cable height, above the machines.
      y: Math.floor(worker.y) - 3,
      tool: Math.max(0, found),
      rotation: 0,
    };
    this.focus = `t:${Math.max(0, found)}`;
    this.enter("panel");
  }

  private tools(): Tool[] {
    return buildTools(this.inventory);
  }

  /** Move the build cursor, keeping it near the figure and on screen. */
  buildHover(x: number, y: number): void {
    if (this.panel.kind !== "build") return;
    const worker = workerOf(this.session.world);
    const column = Math.floor(worker.x);
    const feet = Math.floor(worker.y);
    this.panel.x = Math.min(column + CURSOR_REACH.x, Math.max(column - CURSOR_REACH.x, x));
    this.panel.y = Math.min(feet + CURSOR_REACH.down, Math.max(feet - CURSOR_REACH.up, y));
    this.renderPrediction();
  }

  private renderPrediction(): void {
    const line = this.layer.querySelector(".prediction");
    if (!line || this.panel.kind !== "build") return;
    const { x, y, rotation, tool } = this.panel;
    const text = predictBuild(this.station, this.tools()[tool]!, x, y, rotation);
    if (line.textContent !== text) line.textContent = text;
  }

  /** Use the chosen tool at the cursor. */
  buildApply(): void {
    if (this.panel.kind !== "build") return;
    const { x, y, rotation } = this.panel;
    const tool = this.tools()[this.panel.tool]!;
    if (tool.kind === "place") {
      this.dispatch({ kind: "build", item: tool.item, x, y, rotation });
    } else if (tool.kind === "remove") {
      const target = removableAt(this.station, x, y);
      if (target) this.dispatch({ kind: "dismantle", ...target });
      else this.say("Nothing here to take down.");
    } else this.buildCancel();
  }

  /** Drop the newest waiting job under the cursor, if there is one. */
  buildCancel(): boolean {
    if (this.panel.kind !== "build") return false;
    const order = orderAt(this.station, this.panel.x, this.panel.y);
    if (!order) return false;
    this.dispatch({ kind: "cancelOrder", order: order.id });
    this.say("Job cancelled.");
    return true;
  }

  private buildTurn(): void {
    if (this.panel.kind !== "build") return;
    this.panel.rotation = (this.panel.rotation + 1) % 4;
    this.render();
  }

  private buildCycle(step: number): void {
    if (this.panel.kind !== "build") return;
    const count = this.tools().length;
    this.panel.tool = (this.panel.tool + step + count) % count;
    this.focus = `t:${this.panel.tool}`;
    this.render();
  }

  private inReach(id: string): boolean {
    const world = this.session.world;
    const target = worldTargets(world).find((t) => t.id === id);
    return target !== undefined && reachable(target, gridOf(world), world.motion);
  }

  openItems(container: ContainerId | null): void {
    this.panel = { kind: "items", container };
    this.held = null;
    this.split = null;
    this.notice = "";
    this.focus = this.firstUsefulSlot(container);
    this.enter("panel");
  }

  /** Start on something movable: the container's first stack, else the pack's first loose one. */
  private firstUsefulSlot(container: ContainerId | null): string {
    const { containers } = this.session.world.inventory;
    const inside = container ? (containers[container]?.findIndex((s) => s !== null) ?? -1) : -1;
    if (container && inside >= 0) return `c:${container}:${inside}`;
    const loose = containers.pack?.findIndex((s) => s !== null && !getItem(s.item).bound) ?? -1;
    if (loose >= 0) return `p:pack:${loose}`;
    return container ? `c:${container}:0` : "p:pack:0";
  }

  openPlanner(): void {
    this.panel = { kind: "planner" };
    this.focus = "b:dive";
    this.enter("panel");
  }

  openResident(id: ResidentId): void {
    this.focus = `w:assign:${id}:none`;
    this.openView({ kind: "resident", id });
  }

  openCrew(): void {
    this.focus = `w:who:${"mara"}`;
    this.openView({ kind: "crew" });
  }

  /** Buttons on the boat, stall, board and scene panels. */
  private townAction(action: string): void {
    const [verb, a] = action.split(":") as [string, string | undefined];
    const world = this.session.world;
    const stamp = stampOf(world);
    switch (verb) {
      case "watch": {
        const resident = a === "none" ? null : (a as ResidentId);
        this.dispatch({ kind: "watch", resident });
        return;
      }
      case "sail":
        if (this.dispatch({ kind: "sail" })) this.close();
        return;
      case "muster": {
        const on = !world.crew.muster;
        if (this.dispatch({ kind: "muster", on })) {
          this.say(on ? "Muster sounded over the radio." : "All clear sent.");
        }
        return;
      }
      case "voyage":
        if (this.dispatch({ kind: "voyage", choice: a as "carry" | "back" })) this.close();
        return;
      case "shed":
        if (this.dispatch({ kind: "shed" })) this.close();
        return;
      case "buy":
        if (this.panel.kind !== "person") return;
        this.dispatch({ kind: "buy", person: this.panel.id, item: a as Item, stamp });
        return;
      case "sell":
        this.dispatch({ kind: "sell", item: a as Item, count: 1, stamp });
        return;
      case "gift":
        if (this.panel.kind !== "person") return;
        this.dispatch({ kind: "gift", person: this.panel.id, item: a as Item });
        return;
      case "next":
        this.dispatch({ kind: "sceneNext" });
        return;
      case "choose":
        if (this.dispatch({ kind: "sceneChoose", option: a! })) this.close();
        return;
      case "accept":
      case "deliver":
      case "abandon":
        this.dispatch({ kind: verb, request: a! });
        return;
      case "festival":
        this.dispatch({ kind: "festival" });
        return;
      default:
        return;
    }
  }

  private nameKey(code: string): void {
    if (code === "Escape") return this.back();
    if (code === "Enter" || code === "NumpadEnter") return void this.longAction("rename");
    if (code === "ArrowDown") this.navigate("down");
    if (code === "ArrowUp") this.navigate("up");
  }

  openProjects(): void {
    this.panel = { kind: "projects", name: this.session.world.name };
    this.focus = "v:rename";
    this.enter("panel");
  }

  private openSaves(): void {
    this.panel = { kind: "saves", slots: null, confirm: null };
    this.focus = "b:back";
    this.render();
    void this.refreshSaves();
  }

  private async refreshSaves(): Promise<void> {
    const slots = await this.callbacks.saves.list().catch(() => []);
    if (this.panel.kind !== "saves") return;
    this.panel = { ...this.panel, slots };
    this.render();
  }

  /** Buttons on the save, project, voice and raft panels. Risky ones ask twice. */
  private async longAction(action: string): Promise<void> {
    const [verb, a, b, c] = action.split(":");
    const world = this.session.world;
    const saves = this.callbacks.saves;
    if (this.panel.kind === "saves") {
      const slot = a!;
      const key = `${verb}:${slot}`;
      const occupied = this.panel.slots?.some((s) => s.slot === slot) ?? false;
      const risky = verb === "load" || verb === "delete" || (verb === "save" && occupied);
      if (risky && this.panel.confirm !== key) {
        this.panel = { ...this.panel, confirm: key };
        return this.render();
      }
      this.panel = { ...this.panel, confirm: null };
      if (verb === "save") this.say(await saves.save(slot, world));
      if (verb === "export") this.say(await saves.export(slot));
      if (verb === "import") this.say(await saves.import(slot));
      if (verb === "delete") await saves.remove(slot);
      if (verb === "load") {
        const loaded = await saves.load(slot);
        if (typeof loaded === "string") this.say(loaded);
        else return this.callbacks.restart(loaded);
      }
      return this.refreshSaves();
    }
    switch (verb) {
      case "rename": {
        const box = this.layer.querySelector<HTMLInputElement>("input.name");
        if (this.dispatch({ kind: "rename", name: box?.value ?? "" })) this.refreshName();
        return;
      }
      case "project":
        this.dispatch({ kind: "project", id: a as ProjectId, action: b as ProjectAction });
        return;
      case "extend":
        if (
          this.dispatch({
            kind: "extend",
            module: a as "span" | "frame",
            row: Number(b),
            column: Number(c),
          })
        )
          this.close();
        return;
      case "remove":
        this.dispatch({ kind: "removeModule", id: Number(a) });
        return;
      case "decorate":
        if (this.dispatch({ kind: "decorate", item: a as Item })) this.close();
        return;
      case "voice":
        if (this.dispatch({ kind: "resolve", choice: a as "answered" | "kept" | "left" }))
          this.close();
        return;
      case "raft":
        this.dispatch({ kind: "raftBuy", item: a as Item, stamp: stampOf(world) });
        return;
      default:
        return;
    }
  }

  private refreshName(): void {
    if (this.panel.kind === "projects")
      this.panel = { kind: "projects", name: this.session.world.name };
    this.render();
  }

  private openView(
    panel: Extract<
      Panel,
      {
        kind:
          | "resident"
          | "crew"
          | "beds"
          | "tank"
          | "counter"
          | "travel"
          | "held"
          | "person"
          | "scene"
          | "requests"
          | "ledger"
          | "map"
          | "festival"
          | "shed"
          | "voice"
          | "raft";
      }
    >,
  ) {
    this.panel = panel;
    this.enter("panel");
  }

  /** Buttons on the crew, bed, tank and counter panels. */
  private crewAction(action: string): void {
    const [verb, a, b] = action.split(":");
    const world = this.session.world;
    switch (verb) {
      case "who":
        return this.openResident(a as ResidentId);
      case "crew":
        return this.openCrew();
      case "muster": {
        const on = !world.crew.muster;
        if (this.dispatch({ kind: "muster", on })) {
          this.say(on ? "Muster sounded. Make for the mess." : "All clear.");
        }
        return;
      }
      case "priority": {
        const job = a as JobKind;
        const level = (world.crew.priorities[job] + 1) % PRIORITY_NAMES.length;
        if (this.dispatch({ kind: "priority", job, level })) {
          const label = JOBS.find((j) => j.id === job)!.label;
          this.say(`${label}: ${PRIORITY_NAMES[level]}.`);
        }
        return;
      }
      case "assign": {
        const resident = a as ResidentId;
        const job = b === "none" ? null : (b as JobKind);
        if (this.dispatch({ kind: "assign", resident, job })) {
          const name = residentSpec(resident).name;
          const refused = world.crew.residents.find((r) => r.id === resident)?.refused;
          this.say(
            refused
              ? `${name} can't yet. ${refused}`
              : job
                ? `${name} takes it on.`
                : `${name} will choose.`,
          );
        }
        return;
      }
      case "protect": {
        const resident = a as ResidentId;
        if (this.dispatch({ kind: "protect", resident })) {
          this.say(`${residentSpec(resident).name}'s next break is protected.`);
        }
        return;
      }
      case "plant":
        this.dispatch({ kind: "bedPlant", cell: Number(a), seed: b as Item });
        return;
      case "water":
        this.dispatch({ kind: "bedWater", cell: Number(a) });
        return;
      case "pick":
        this.dispatch({ kind: "bedPick", cell: Number(a) });
        return;
      case "stock":
        this.dispatch({ kind: "tankStock", item: a as Item });
        return;
      case "take":
        this.dispatch({ kind: "tankTake", item: a as Item });
        return;
      default:
        return;
    }
  }

  openMap(): void {
    this.openView({ kind: "map" });
  }

  openChart(): void {
    this.panel = { kind: "chart" };
    this.focus = "b:close";
    this.enter("panel");
  }

  private get below(): boolean {
    return this.session.world.place === "sea";
  }

  openPause(): void {
    this.confirmRescue = false;
    this.confirmRestart = false;
    this.panel = { kind: "pause" };
    this.focus = "b:resume";
    this.enter("menu");
  }

  private enter(reason: "panel" | "menu"): void {
    this.session.pause(reason);
    this.input.suppressHeld();
    this.layer.hidden = false;
    // Build mode keeps the station in view and lets the pointer through to it.
    this.layer.classList.toggle("see-through", this.panel.kind === "build");
    this.layer.classList.toggle("side", this.panel.kind === "inspect");
    this.root.classList.toggle("menu", reason === "menu");
    this.render();
    this.hudKey = "";
  }

  close(): void {
    this.panel = { kind: "none" };
    this.held = null;
    this.split = null;
    this.layer.hidden = true;
    this.layer.replaceChildren();
    this.root.classList.remove("menu");
    this.session.resume("panel");
    this.session.resume("menu");
    this.input.suppressHeld();
    this.hudKey = "";
  }

  /** Focus was lost or the pad vanished: a half made transfer must not commit later. */
  cancelPending(): void {
    this.held = null;
    this.split = null;
    if (this.panel.kind === "controls") this.panel = { kind: "controls", capturing: null };
    if (this.isOpen) this.render();
  }

  private back(): void {
    switch (this.panel.kind) {
      case "craft":
      case "inspect":
      case "build":
      case "planner":
      case "chart":
      case "resident":
      case "crew":
      case "beds":
      case "tank":
      case "counter":
      case "travel":
      case "person":
      case "scene":
      case "requests":
      case "ledger":
      case "map":
      case "festival":
      case "shed":
      case "voice":
      case "raft":
        return this.close();
      case "saves":
      case "projects":
        this.panel = { kind: "pause" };
        this.focus = "b:resume";
        return this.render();
      case "held":
        // The boat waits for an answer.
        return;
      case "items":
        if (this.split) this.split = null;
        else if (this.held) this.held = null;
        else return this.close();
        return this.render();
      case "settings":
      case "controls":
        this.panel = { kind: "pause" };
        this.focus = "b:resume";
        return this.render();
      case "pause":
        return this.close();
      case "none":
        return;
    }
  }

  // ---------------------------------------------------------------- input while a panel is open

  handleKey(code: string): void {
    if (!this.isOpen) return;
    const bindings = this.input.bindings;
    if (this.panel.kind === "controls" && this.panel.capturing) return this.captureKey(code);
    if (this.panel.kind === "build") return this.buildKey(code);
    if (this.panel.kind === "craft" && this.focus === "f:search") return this.searchKey(code);
    if (this.panel.kind === "projects" && this.focus === "f:name") return this.nameKey(code);
    if (bindings.back.keys.includes(code)) return this.back();
    if (bindings.inventory.keys.includes(code)) {
      return this.panel.kind === "items" ? this.close() : this.back();
    }
    if (bindings.pause.keys.includes(code) && this.panel.kind === "pause") return this.close();
    if (bindings.inspect.keys.includes(code) && this.panel.kind === "inspect") return this.close();
    if (this.panel.kind === "crew" && bindings.crew.keys.includes(code)) return this.close();
    if (this.panel.kind === "chart") {
      if (bindings.chart.keys.includes(code)) return this.close();
      const direction = DIRECTIONS[code];
      if (direction === "up" || direction === "down") return this.scrollChart(direction);
    }
    const direction = DIRECTIONS[code];
    if (direction) return this.navigate(direction);
    if (
      code === "Enter" ||
      code === "NumpadEnter" ||
      bindings.interact.keys.includes(code) ||
      bindings.hop.keys.includes(code)
    ) {
      return this.activate(this.focus);
    }
    if (this.panel.kind !== "items" || this.split) return;
    if (code === "KeyQ") this.moveAcross(this.focusedRef());
    else if (code === "KeyH") this.moveHalf(this.focusedRef());
    else if (code === "KeyX") this.startSplit(this.focusedRef());
    else if (code === "KeyT") this.takeAll();
    else if (/^Digit[1-5]$/.test(code))
      this.assignQuick(Number(code.slice(5)) - 1, this.focusedRef());
  }

  private buildKey(code: string): void {
    const bindings = this.input.bindings;
    if (bindings.back.keys.includes(code) || bindings.build.keys.includes(code))
      return this.close();
    const direction = DIRECTIONS[code];
    if (direction && this.panel.kind === "build") {
      const dx = direction === "left" ? -1 : direction === "right" ? 1 : 0;
      const dy = direction === "up" ? -1 : direction === "down" ? 1 : 0;
      return this.buildHover(this.panel.x + dx, this.panel.y + dy);
    }
    if (code === "KeyR") return this.buildTurn();
    if (code === "KeyQ") return this.buildCycle(-1);
    if (code === "KeyE" || code === "Tab") return this.buildCycle(1);
    if (code === "Enter" || code === "Space" || code === "NumpadEnter") return this.buildApply();
    if (code === "KeyC" || code === "Delete" || code === "Backspace") {
      if (!this.buildCancel()) this.say("No waiting job under the cursor.");
      return;
    }
    if (code === "KeyX") {
      const tool = this.tools().findIndex((t) => t.kind === "remove");
      if (this.panel.kind === "build") this.panel.tool = tool;
      this.buildApply();
      this.render();
    }
  }

  /** Keys that act while the recipe search box has the cursor; letters are typed into it. */
  private searchKey(code: string): void {
    if (code === "Escape") {
      const box = this.layer.querySelector<HTMLInputElement>("input.search");
      if (this.panel.kind === "craft" && box?.value) {
        this.panel.query = "";
        return this.render();
      }
      return this.close();
    }
    if (code === "Enter" || code === "ArrowDown" || code === "NumpadEnter") this.navigate("down");
  }

  handlePadButton(button: number): void {
    if (!this.isOpen) return;
    if (this.panel.kind === "controls" && this.panel.capturing) return this.captureButton(button);
    if (this.panel.kind === "build") {
      if (button === 0) return this.buildApply();
      if (button === 1) return this.close();
      if (button === 2) {
        const tool = this.tools().findIndex((t) => t.kind === "remove");
        this.panel.tool = tool;
        this.buildApply();
        return this.render();
      }
      if (button === 3) return this.buildTurn();
      if (button === 4) return this.buildCycle(-1);
      if (button === 5) return this.buildCycle(1);
      const way = PAD_DIRECTIONS[button];
      if (way)
        this.buildKey(
          { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" }[way],
        );
      return;
    }
    const direction = PAD_DIRECTIONS[button];
    if (this.panel.kind === "chart" && (direction === "up" || direction === "down")) {
      return this.scrollChart(direction);
    }
    if (direction) return this.navigate(direction);
    if (button === 0) return this.activate(this.focus);
    if (button === 1) return this.back();
    if (button === 9) return this.close();
    const inspecting = this.panel.kind === "inspect";
    if (inspecting && this.input.bindings.inspect.buttons.includes(button)) return this.close();
    if (this.panel.kind !== "items" || this.split) return;
    if (button === 2) this.moveAcross(this.focusedRef());
    else if (button === 3) this.startSplit(this.focusedRef());
    else if (button === 6) this.moveHalf(this.focusedRef());
    else if (button === 8) this.takeAll();
    else if (button === 5) this.cycleQuick(this.focusedRef());
  }

  private scrollChart(direction: "up" | "down"): void {
    const box = this.layer.querySelector(".chart-scroll");
    box?.scrollBy({ top: (direction === "up" ? -0.4 : 0.4) * box.clientHeight });
  }

  private navigate(direction: Direction): void {
    if (this.split && (direction === "left" || direction === "right")) {
      return this.adjustSplit(direction === "right" ? 1 : -1);
    }
    if (
      this.panel.kind === "settings" &&
      (direction === "left" || direction === "right") &&
      this.focus.startsWith("s:")
    ) {
      return this.changeSetting(this.focus, direction === "right" ? 1 : -1);
    }
    this.focus = moveFocus(this.rows, this.focus, direction);
    this.applyFocus();
    this.renderInfo();
    this.renderPrediction();
  }

  private activate(id: string): void {
    const [type, a] = id.split(":");
    if (type === "r") return this.craft(a as ItemId);
    if (type === "w") return this.crewAction(id.slice(2));
    if (type === "t" && id.startsWith("t:") && this.panel.kind !== "build")
      return this.townAction(id.slice(2));
    if (type === "v") return void this.longAction(id.slice(2));
    if (type === "o") return this.openInspect(id.slice(2));
    if (type === "i") return this.inspectAction(a!);
    if (type === "t" && this.panel.kind === "build") {
      this.panel.tool = Number(a);
      return this.render();
    }
    if (type === "c" || type === "p") return this.pickOrPlace(this.refOf(id)!);
    if (type === "q") return this.activateQuick(Number(a));
    if (type === "s") return this.changeSetting(id, 1);
    if (type === "a") {
      this.panel = { kind: "controls", capturing: a as Action };
      this.notice = "";
      return this.render();
    }
    switch (a) {
      case "resume":
      case "close":
        return this.close();
      case "dive":
        if (this.dispatch({ kind: "dive" })) this.close();
        return;
      case "chart":
        return this.openChart();
      case "rescue":
        if (!this.confirmRescue) {
          this.confirmRescue = true;
          return this.render();
        }
        this.close();
        this.dispatch({ kind: "rescue" });
        return;
      case "controls":
        this.panel = { kind: "controls", capturing: null };
        this.focus = "a:left";
        this.notice = "";
        return this.render();
      case "settings":
        this.panel = { kind: "settings" };
        this.focus = "s:text";
        return this.render();
      case "skip-guide":
        this.dispatch({ kind: "skipGuide" });
        return;
      case "saves":
        return this.openSaves();
      case "projects":
        return this.openProjects();
      case "restart":
        if (this.confirmRestart) return this.callbacks.restart();
        this.confirmRestart = true;
        return this.render();
      case "back":
        return this.back();
      case "done":
        return this.close();
      case "cancelJob":
        if (this.panel.kind === "craft")
          this.dispatch({ kind: "cancelCraft", station: this.panel.station });
        return;
      case "defaults":
        this.changeSettings({ bindings: restoreDefaults() });
        this.notice = "Default controls restored.";
        return this.render();
      case "across":
        return this.moveAcross(this.focusedRef());
      case "half":
        return this.moveHalf(this.focusedRef());
      case "split":
        return this.startSplit(this.focusedRef());
      case "takeAll":
        return this.takeAll();
      case "minus":
        return this.adjustSplit(-1);
      case "plus":
        return this.adjustSplit(1);
      case "confirm":
        return this.confirmSplit();
      case "cancel":
        this.split = null;
        return this.render();
      default:
        return;
    }
  }

  // ---------------------------------------------------------------- station actions

  private craft(output: ItemId): void {
    if (this.panel.kind !== "craft") return;
    const station = this.panel.station;
    if (this.dispatch({ kind: "craft", station, output })) this.close();
  }

  private inspectAction(action: string): void {
    if (this.panel.kind !== "inspect") return;
    const target = this.panel.target;
    const device = this.station.devices.find((d) => d.id === target);
    const segment = this.station.segments.find((s) => `segment:${s.id}` === target);
    const on = segment ? { segment: segment.id } : { device: target };
    switch (action) {
      case "auto":
      case "run":
      case "stop": {
        const control = action === "auto" ? "auto" : action === "run" ? "on" : "off";
        if (this.dispatch({ kind: "setFan", device: target, control })) this.letRun(ENV_TICKS);
        return;
      }
      case "rank": {
        if (device?.kind !== "fan") return;
        if (this.dispatch({ kind: "setRank", device: target, rank: (device.rank + 1) % 4 }))
          this.render();
        return;
      }
      case "delay": {
        if (device?.kind !== "fan") return;
        // Step through no delay, about 4, 8 and 15 seconds.
        const steps = [0, 25, 50, 100];
        const next = steps[(steps.indexOf(device.controller.delay) + 1) % steps.length] ?? 0;
        if (this.dispatch({ kind: "setDelay", device: target, delay: next })) this.render();
        return;
      }
      case "high-down":
      case "high-up":
      case "low-down":
      case "low-up": {
        if (device?.kind !== "gauge") return;
        const [which, way] = action.split("-");
        const step = way === "up" ? 2 : -2;
        const { low, high } = device.rule;
        const rule = which === "high" ? { low, high: high + step } : { low: low + step, high };
        if (this.dispatch({ kind: "setRule", device: target, ...rule })) this.letRun(ENV_TICKS);
        return;
      }
      case "toggle":
        if (this.dispatch({ kind: "operate", target })) this.letRun(ENV_TICKS);
        return;
      case "rotate":
        if (this.dispatch({ kind: "rotate", ...on })) this.close();
        return;
      case "repair":
        if (segment && this.dispatch({ kind: "repair", segment: segment.id })) this.close();
        return;
      case "service":
        if (this.dispatch({ kind: "service", device: target })) this.close();
        return;
      case "move-left":
      case "move-right": {
        if (!device) return;
        const step = action === "move-left" ? -1 : 1;
        for (let far = 1; far <= 24; far += 1) {
          const x = device.x + step * far;
          if (moveProblem(this.station, target, x, device.y)) continue;
          if (this.dispatch({ kind: "shift", device: target, x, y: device.y })) this.close();
          return;
        }
        this.say("Nowhere to put it that way.");
        return;
      }
      case "dismantle":
        if (device && !this.panel.confirm) {
          this.panel.confirm = true;
          return this.render();
        }
        if (this.dispatch({ kind: "dismantle", ...on })) this.close();
        return;
      case "cause": {
        const faulty = inspect(this.station, target)?.trace?.faulty;
        if (faulty !== null && faulty !== undefined) this.openInspect(`segment:${faulty}`);
        return;
      }
      case "minute":
        return this.letRun(TICKS_PER_MINUTE);
      case "overview":
        return this.openInspect("overview");
      default:
        return;
    }
  }

  /** Let a little time pass while a panel is open, so a change can be seen to work. */
  private letRun(ticks: number): void {
    // A halted station stays halted.
    for (let i = 0; i < ticks && !this.session.fault; i += 1) this.session.step(IDLE_INPUT);
    this.render();
  }

  // ---------------------------------------------------------------- inventory actions

  private refOf(id: string): SlotRef | null {
    const [type, container, slot] = id.split(":");
    if (type !== "c" && type !== "p") return null;
    return { container: container as ContainerId, slot: Number(slot) };
  }

  private focusedRef(): SlotRef | null {
    return this.refOf(this.focus) ?? this.held;
  }

  private stackAt(ref: SlotRef | null): Stack | null {
    if (!ref) return null;
    return this.session.world.inventory.containers[ref.container]?.[ref.slot] ?? null;
  }

  private dispatch(command: Parameters<Session["dispatch"]>[0]): boolean {
    const result = this.session.dispatch(command, this.input.source);
    this.audio.play(result.ok ? "transfer" : "deny");
    this.render();
    return result.ok;
  }

  private pickOrPlace(ref: SlotRef): void {
    if (!this.held) {
      if (!this.stackAt(ref)) return this.say("That slot is empty.");
      this.held = ref;
      return this.render();
    }
    const from = this.held;
    this.held = null;
    if (from.container === ref.container && from.slot === ref.slot) return this.render();
    this.dispatch({ kind: "move", from, to: ref });
  }

  private otherContainer(ref: SlotRef): ContainerId | null {
    if (this.panel.kind !== "items" || !this.panel.container) return null;
    return ref.container === "pack" ? this.panel.container : "pack";
  }

  private moveAcross(ref: SlotRef | null): void {
    if (!ref || !this.stackAt(ref)) return this.say("Choose a stack first.");
    const to = this.otherContainer(ref);
    if (!to) return this.say("Open a crate or locker to move things across.");
    this.held = null;
    this.dispatch({ kind: "quickTransfer", from: ref, to });
  }

  private moveHalf(ref: SlotRef | null): void {
    const stack = this.stackAt(ref);
    if (!ref || !stack) return this.say("Choose a stack first.");
    const to = this.otherContainer(ref);
    if (!to) return this.startSplit(ref);
    this.held = null;
    this.dispatch({
      kind: "quickTransfer",
      from: ref,
      to,
      amount: Math.max(1, Math.floor(stack.count / 2)),
    });
  }

  private startSplit(ref: SlotRef | null): void {
    const stack = this.stackAt(ref);
    if (!ref || !stack) return this.say("Choose a stack first.");
    if (stack.count < 2) return this.say("A single item can't be split.");
    this.held = null;
    this.split = { from: ref, amount: Math.floor(stack.count / 2), max: stack.count - 1 };
    this.focus = "b:confirm";
    this.render();
  }

  private adjustSplit(delta: number): void {
    if (!this.split) return;
    this.split.amount = Math.min(this.split.max, Math.max(1, this.split.amount + delta));
    this.render();
  }

  private confirmSplit(): void {
    const split = this.split;
    if (!split) return;
    this.split = null;
    this.focus = `${split.from.container === "pack" ? "p" : "c"}:${split.from.container}:${split.from.slot}`;
    this.dispatch({ kind: "split", from: split.from, amount: split.amount });
  }

  private takeAll(): void {
    if (this.panel.kind !== "items" || !this.panel.container) return;
    this.held = null;
    this.dispatch({ kind: "takeAll", from: this.panel.container, to: "pack" });
  }

  private assignQuick(quick: number, ref: SlotRef | null): void {
    if (!ref || ref.container !== "pack" || !this.stackAt(ref)) {
      return this.say("Quick slots point at stacks in your pack.");
    }
    this.dispatch({ kind: "assignQuick", quick, slot: ref.slot });
  }

  private cycleQuick(ref: SlotRef | null): void {
    const stack = this.stackAt(ref);
    if (!stack) return;
    const current = this.session.world.inventory.quick.indexOf(stack.id);
    this.assignQuick((current + 1) % this.session.world.inventory.quick.length, ref);
  }

  private activateQuick(index: number): void {
    if (this.held) {
      const held = this.held;
      this.held = null;
      return this.assignQuick(index, held);
    }
    if (this.session.world.inventory.quick[index] === null) {
      return this.say("Pick up a pack stack, then choose a quick slot.");
    }
    this.dispatch({ kind: "assignQuick", quick: index, slot: null });
  }

  /** The quick bar during play. */
  useQuick(index: number): void {
    this.selectedQuick = index;
    this.hudKey = "";
    const inventory = this.session.world.inventory;
    const id = inventory.quick[index];
    const stack = inventory.containers.pack?.find((s) => s?.id === id) ?? null;
    if (!stack) return this.say(`Quick slot ${index + 1} is empty.`);
    if (stack.item === "I121") return this.input.press("lamp");
    if (displayable(stack.item)) return void this.dispatch({ kind: "decorate", item: stack.item });
    if (placeableFor(stack.item)) return this.openBuild(stack.item);
    this.say(
      `${countOf(stack.count, getItem(stack.item).name)}. Stand by the fault or station that needs it.`,
    );
  }

  cycleSelectedQuick(step: number): void {
    this.selectedQuick = (this.selectedQuick + step + 5) % 5;
    this.hudKey = "";
  }

  // ---------------------------------------------------------------- settings and controls

  private changeSetting(id: string, step: number): void {
    const name = id.split(":")[1];
    if (name === "text") {
      const index = TEXT_SCALES.indexOf(this.settings.textScale as (typeof TEXT_SCALES)[number]);
      const next = TEXT_SCALES[(index + step + TEXT_SCALES.length) % TEXT_SCALES.length] ?? 1;
      this.changeSettings({ textScale: next });
    } else if (name === "motion")
      this.changeSettings({ reducedMotion: !this.settings.reducedMotion });
    else if (name === "captions") this.changeSettings({ captions: !this.settings.captions });
    else if (name === "volume") {
      this.changeSettings({ volume: cycle(VOLUMES, this.settings.volume, step) });
    } else if (name === "effects") {
      this.changeSettings({ effects: cycle(VOLUMES, this.settings.effects, step) });
    } else if (name === "warnings") {
      this.changeSettings({ warnings: cycle(VOLUMES, this.settings.warnings, step) });
    } else if (name === "contrast") this.changeSettings({ contrast: !this.settings.contrast });
    else if (name === "vision") {
      this.changeSettings({ vision: cycle(VISIONS, this.settings.vision, step) });
    } else if (name === "deadzone") {
      this.changeSettings({ deadZone: cycle(DEAD_ZONES, this.settings.deadZone, step) });
    } else if (name === "left") {
      this.changeSettings({ bindings: leftHandedBindings() });
      this.say("Left-handed keys set. Controls can change them.");
    } else if (name === "reset") {
      this.changeSettings(defaultSettings(false));
      this.say("Settings back to the start. Saves are untouched.");
    } else if (name === "assist") {
      const levels = Object.keys(ASSIST_NAMES) as Assist[];
      this.dispatch({ kind: "assist", level: cycle(levels, this.session.world.assist, step) });
    } else if (name === "sound") this.changeSettings({ sound: !this.settings.sound });
    else if (name === "render") {
      this.changeSettings({
        renderMode: this.settings.renderMode === "smooth" ? "crisp" : "smooth",
      });
    }
    this.render();
  }

  private captureKey(code: string): void {
    if (this.panel.kind !== "controls" || !this.panel.capturing) return;
    const action = this.panel.capturing;
    this.panel = { kind: "controls", capturing: null };
    if (code === "Escape") {
      this.notice = "Cancelled. Nothing changed.";
    } else {
      const previous = this.settings.bindings[action].keys[0];
      const { bindings, swappedWith } = rebind(this.settings.bindings, action, code);
      this.changeSettings({ bindings });
      this.notice = swappedWith
        ? `${keyName(code)} was ${ACTION_NAMES[swappedWith]}. ${ACTION_NAMES[swappedWith]} now uses ${previous ? keyName(previous) : "nothing"}.`
        : `${ACTION_NAMES[action]} is now ${keyName(code)}.`;
    }
    this.input.suppressHeld();
    this.render();
  }

  private captureButton(button: number): void {
    if (this.panel.kind !== "controls" || !this.panel.capturing) return;
    const action = this.panel.capturing;
    this.panel = { kind: "controls", capturing: null };
    if (button === 9) {
      this.notice = "Cancelled. Nothing changed.";
    } else {
      const { bindings, swappedWith } = rebindButton(this.settings.bindings, action, button);
      this.changeSettings({ bindings });
      this.notice = swappedWith
        ? `${buttonName(button)} moved here from ${ACTION_NAMES[swappedWith]}.`
        : `${ACTION_NAMES[action]} is now ${buttonName(button)}.`;
    }
    this.input.suppressHeld();
    this.render();
  }

  // ---------------------------------------------------------------- rendering

  cell(id: string, className: string, onActivate = () => this.activate(id)): HTMLButtonElement {
    const button = el("button", className);
    button.dataset.id = id;
    button.tabIndex = -1;
    button.addEventListener("click", () => {
      this.focus = id;
      this.input.source = "pointer";
      onActivate();
    });
    button.addEventListener("pointerenter", () => {
      // Hover informs; only a click moves selection, so a resting mouse never steals focus.
      if (this.input.source === "pointer") this.renderInfo(id);
    });
    return button;
  }

  private slotCell(container: ContainerId, index: number, prefix: "c" | "p"): HTMLButtonElement {
    const id = `${prefix}:${container}:${index}`;
    const button = this.cell(id, "slot");
    const ref = { container, slot: index };
    const stack = this.stackAt(ref);
    if (this.held?.container === container && this.held.slot === index)
      button.classList.add("held");
    if (stack) {
      const icon = el("img", "icon");
      icon.src = this.icons.get(stack.item) ?? "";
      icon.alt = "";
      button.append(icon);
      if (stack.count > 1) button.append(el("span", "count", String(stack.count)));
      const quick = this.session.world.inventory.quick.indexOf(stack.id);
      if (quick >= 0) button.append(el("span", "badge", String(quick + 1)));
      button.setAttribute("aria-label", `${getItem(stack.item).name}, ${stack.count}`);
    } else {
      button.setAttribute("aria-label", "Empty slot");
    }
    button.addEventListener("dblclick", () => this.moveAcross(ref));
    button.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.focus = id;
      this.startSplit(ref);
    });
    return button;
  }

  private grid(container: ContainerId, prefix: "c" | "p", columns: number): HTMLDivElement {
    const slots = this.session.world.inventory.containers[container] ?? [];
    const grid = el("div", "grid");
    grid.style.setProperty("--columns", String(columns));
    for (let start = 0; start < slots.length; start += columns) {
      const row: string[] = [];
      for (let i = start; i < Math.min(slots.length, start + columns); i += 1) {
        const cell = this.slotCell(container, i, prefix);
        row.push(cell.dataset.id!);
        grid.append(cell);
      }
      this.rows.push(row);
    }
    return grid;
  }

  button(id: string, label: string): HTMLButtonElement {
    const button = this.cell(id, "action");
    button.textContent = label;
    return button;
  }

  buttonRow(entries: [string, string][]): HTMLDivElement {
    const row = el("div", "row");
    this.rows.push(entries.map(([id]) => id));
    row.append(...entries.map(([id, label]) => this.button(id, label)));
    return row;
  }

  private render(): void {
    if (!this.isOpen) return;
    this.rows = [];
    const panel = el("div", "panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    switch (this.panel.kind) {
      case "items":
        this.renderItems(panel, this.panel.container);
        break;
      case "craft": {
        const state = this.panel;
        renderCraft(this, panel, state.station, state.query, (query, list) => {
          state.query = query;
          this.rows = this.rows.filter((row) => !row[0]?.startsWith("r:"));
          const close = this.rows.pop()!;
          renderRecipes(this, list, state.station, query);
          this.rows.push(close);
          this.focus = "f:search";
        });
        break;
      }
      case "inspect":
        if (this.panel.target === "overview") renderOverview(this, panel);
        else
          renderInspect(this, panel, this.panel.target, {
            inReach: this.inReach(this.panel.target),
            confirm: this.panel.confirm,
          });
        break;
      case "build": {
        const tools = this.tools();
        this.panel.tool = Math.min(this.panel.tool, tools.length - 1);
        renderBuild(this, panel, tools, this.panel.tool, this.buildHints());
        break;
      }
      case "planner":
        renderPlanner(
          this,
          panel,
          this.session.world.dive,
          this.session.world.hazards.storm?.blowing,
        );
        break;
      case "chart":
        renderChart(this, panel, this.session.world.dive);
        break;
      case "resident":
        renderResident(this, panel, this.session.world, this.panel.id);
        break;
      case "crew":
        renderCrew(this, panel, this.session.world);
        break;
      case "beds":
        renderBeds(this, panel, this.session.world, this.panel.bed);
        break;
      case "tank":
        renderTank(this, panel, this.session.world);
        break;
      case "travel":
        renderTravel(this, panel, this.session.world);
        break;
      case "held":
        renderHeld(this, panel, this.session.world);
        break;
      case "person":
        renderPerson(this, panel, this.session.world, this.panel.id);
        break;
      case "scene":
        renderScene(this, panel, this.session.world);
        break;
      case "requests":
        renderRequests(this, panel, this.session.world);
        break;
      case "ledger":
        renderLedger(this, panel, this.session.world);
        break;
      case "map":
        renderMap(this, panel, this.session.world);
        break;
      case "festival":
        renderFestival(this, panel, this.session.world);
        break;
      case "shed":
        renderShed(this, panel);
        break;
      case "saves":
        renderSaves(this, panel, this.callbacks.saves, this.panel.slots, this.panel.confirm);
        break;
      case "projects":
        renderProjects(this, panel, this.session.world, this.panel.name);
        break;
      case "voice":
        renderVoice(this, panel);
        break;
      case "raft":
        renderRaft(this, panel, this.session.world);
        break;
      case "counter":
        renderCounter(this, panel, this.session.world);
        break;
      case "pause":
        panel.append(
          el("h2", "", "Paused"),
          el("p", "quiet", "The sea keeps. Nothing moves while this is open."),
        );
        if (this.below) {
          const label = this.confirmRescue
            ? "Yes, haul me up and leave the salvage"
            : "Signal the line home";
          panel.append(this.buttonRow([["b:rescue", label]]));
        }
        for (const [id, label] of [
          ["b:resume", "Resume"],
          ["b:saves", "Save and load"],
          ["b:projects", "The station and its projects"],
          ["b:controls", "Controls"],
          ["b:settings", "Settings"],
          [
            "b:restart",
            this.confirmRestart
              ? "Yes, restart and lose progress not in a slot"
              : "Restart from morning",
          ],
        ] as const) {
          panel.append(this.buttonRow([[id, label]]));
        }
        if (!this.session.world.guide.done) {
          panel.append(this.buttonRow([["b:skip-guide", "Hide the first watch notes"]]));
        }
        break;
      case "settings":
        this.renderSettings(panel);
        break;
      case "controls":
        this.renderControls(panel, this.panel.capturing);
        break;
      case "none":
        return;
    }
    panel.setAttribute("aria-label", panel.querySelector("h2")?.textContent ?? "Menu");
    this.layer.replaceChildren(panel);
    if (!this.rows.some((row) => row.includes(this.focus))) this.focus = this.rows[0]?.[0] ?? "";
    this.applyFocus();
    this.renderInfo();
  }

  private buildHints(): string {
    return this.input.source === "gamepad"
      ? "D-pad aim · A place · X take down · Y turn · LB RB part · B done"
      : "Arrows aim · Enter place · Q E part · R turn · X take down · C cancel job · B done";
  }

  private renderItems(panel: HTMLElement, container: ContainerId | null): void {
    panel.classList.add("items");
    if (container) {
      const columns = container === "locker" ? 4 : container === "spares" ? 8 : 3;
      panel.append(el("h2", "", CONTAINER_NAMES[container]), this.grid(container, "c", columns));
    }
    panel.append(el(container ? "h3" : "h2", "", "Pack"), this.grid("pack", "p", 6));

    const inventory = this.session.world.inventory;
    const quickRow = el("div", "grid quick-grid");
    quickRow.style.setProperty("--columns", "5");
    this.rows.push(inventory.quick.map((_, i) => `q:${i}`));
    inventory.quick.forEach((ref, i) => {
      const cell = this.cell(`q:${i}`, "slot quick");
      const stack = inventory.containers.pack?.find((s) => s?.id === ref);
      cell.append(el("span", "badge", String(i + 1)));
      if (stack) {
        const icon = el("img", "icon");
        icon.src = this.icons.get(stack.item) ?? "";
        icon.alt = getItem(stack.item).name;
        cell.append(icon);
      }
      cell.setAttribute(
        "aria-label",
        `Quick slot ${i + 1}${stack ? `, ${getItem(stack.item).name}` : ", empty"}`,
      );
      quickRow.append(cell);
    });
    panel.append(el("h3", "", "Quick slots"), quickRow);

    if (this.split) {
      const box = el("div", "split");
      box.append(el("p", "", `Split off ${this.split.amount} of ${this.split.max + 1}`));
      box.append(
        this.buttonRow([
          ["b:minus", "−"],
          ["b:plus", "+"],
        ]),
        this.buttonRow([
          ["b:confirm", "Split"],
          ["b:cancel", "Cancel"],
        ]),
      );
      panel.append(box);
    } else {
      const actions: [string, string][] = container
        ? [
            ["b:across", "Move across"],
            ["b:half", "Move half"],
            ["b:split", "Split"],
            ["b:takeAll", "Take all"],
            ["b:close", "Close"],
          ]
        : [
            ["b:split", "Split"],
            ["b:close", "Close"],
          ];
      panel.append(this.buttonRow(actions));
    }
    panel.append(el("div", "info"), el("div", "keys", this.keyHints(Boolean(container))));
  }

  private keyHints(container: boolean): string {
    const b = this.input.bindings;
    if (this.input.source === "gamepad") {
      return container
        ? "A pick up or place · X move across · LT half · Y split · View take all · RB quick slot · B close"
        : "A pick up or place · Y split · RB quick slot · B close";
    }
    const close = keyName(b.back.keys[0] ?? "Escape");
    const move = container ? "Q move across · H half · T take all · " : "";
    return `Enter pick up or place · ${move}X split · 1-5 quick slot · ${close} close`;
  }

  private renderSettings(panel: HTMLElement): void {
    panel.append(el("h2", "", "Settings"));
    const rows: [string, string, string][] = [
      ["s:text", "Text size", `${Math.round(this.settings.textScale * 100)}%`],
      ["s:motion", "Reduced motion", this.settings.reducedMotion ? "On" : "Off"],
      ["s:captions", "Sound captions", this.settings.captions ? "On" : "Off"],
      ["s:sound", "Sound", this.settings.sound ? "On" : "Off"],
      ["s:render", "Picture", this.settings.renderMode === "smooth" ? "Smooth 3D" : "Crisp pixels"],
      ["s:volume", "Volume", `${Math.round(this.settings.volume * 100)}%`],
      ["s:effects", "Effects", `${Math.round(this.settings.effects * 100)}%`],
      ["s:warnings", "Warnings", `${Math.round(this.settings.warnings * 100)}%`],
      ["s:contrast", "Contrast", this.settings.contrast ? "High" : "Normal"],
      ["s:vision", "Colour vision preview", VISION_NAMES[this.settings.vision]],
      ["s:deadzone", "Stick dead zone", `${Math.round(this.settings.deadZone * 100)}%`],
      ["s:assist", "Difficulty (this station)", ASSIST_NAMES[this.session.world.assist]],
      ["s:left", "Left-handed keys", "Set"],
      ["s:reset", "All settings", "Reset"],
    ];
    for (const [id, label, value] of rows) {
      const button = this.cell(id, "setting");
      button.append(el("span", "", label), el("span", "value", value));
      this.rows.push([id]);
      panel.append(button);
    }
    panel.append(this.buttonRow([["b:back", "Back"]]));
  }

  private renderControls(panel: HTMLElement, capturing: Action | null): void {
    panel.classList.add("controls");
    panel.append(el("h2", "", "Controls"));
    const list = el("div", "bindings");
    for (const action of PLAY_ACTIONS) {
      const id = `a:${action}`;
      const button = this.cell(id, "binding");
      const value = capturing === action ? "Press a key or button…" : this.describeBinding(action);
      button.append(el("span", "", ACTION_NAMES[action]), el("span", "value", value));
      this.rows.push([id]);
      list.append(button);
    }
    panel.append(list);
    panel.append(
      el(
        "p",
        "quiet",
        capturing
          ? "Esc (or the Menu button) cancels."
          : this.notice || "Choose an action to rebind it.",
      ),
    );
    panel.append(
      this.buttonRow([
        ["b:defaults", "Restore defaults"],
        ["b:back", "Back"],
      ]),
    );
  }

  private describeBinding(action: Action): string {
    const { keys, buttons } = this.input.bindings[action];
    const parts = [...keys.map(keyName), ...buttons.map((b) => buttonName(b))];
    return parts.join(" / ") || "–";
  }

  private applyFocus(): void {
    const target = this.layer.querySelector<HTMLElement>(`[data-id="${this.focus}"]`);
    for (const node of this.layer.querySelectorAll("[data-id]"))
      node.classList.toggle("focused", node === target);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }

  private renderInfo(id = this.focus): void {
    const info = this.layer.querySelector(".info");
    if (!info || this.panel.kind === "build") return;
    if (this.panel.kind === "craft") {
      info.textContent = craftDetail(this.station, id);
      return;
    }
    const stack = this.stackAt(this.refOf(id));
    const item = stack ? getItem(stack.item) : null;
    const held = this.stackAt(this.held);
    const lines = [
      item ? `${item.name}${stack!.count > 1 ? ` ×${stack!.count}` : ""}. ${item.description}` : "",
      item && reserved(this.station, item.id) > 0
        ? `${reserved(this.station, item.id)} set aside for waiting jobs.`
        : "",
      held ? `Holding ${held.count} ${getItem(held.item).name}. Choose where it goes.` : "",
    ].filter(Boolean);
    info.replaceChildren(...lines.map((line) => el("div", "", line)));
  }

  // ---------------------------------------------------------------- HUD

  update(dt: number, hud: HudState): void {
    this.now += dt;
    const expired = this.active.some((c) => c.until <= this.now);
    if (expired) {
      this.active = this.active.filter((c) => c.until > this.now);
      this.renderCaptions();
    }
    this.updateStation();
    this.updateGuide();
    this.updateDive();
    this.updatePrompt(hud);
    const source = this.input.source;
    const inventory = this.session.world.inventory;
    const key = [
      this.session.world.place,
      hud.day,
      hud.minute,
      hud.focusId,
      hud.lamp,
      hud.beacon,
      this.session.world.station.revision,
      source,
      this.selectedQuick,
      this.isOpen,
      inventory.quick.join(","),
      inventory.containers.pack?.map((s) => (s ? `${s.id}x${s.count}` : "-")).join(","),
    ].join("|");
    if (key === this.hudKey) return;
    this.hudKey = key;

    const hh = String(Math.floor(hud.minute / 60)).padStart(2, "0");
    const mm = String(hud.minute % 60).padStart(2, "0");
    const phase = phaseOfMinute(hud.minute);
    this.clock.replaceChildren(
      el("span", `phase ${phase}`, { dawn: "◒", day: "☀", dusk: "◓", night: "☾" }[phase]),
      el("span", "day", `${calendarName(hud.day)} · day ${hud.day}`),
      el("span", "time", `${hh}:${mm}`),
    );

    const label = (action: Action) => bindingLabel(this.input.bindings, action, source);
    this.hint.textContent = this.inTown
      ? `${label("interact")} talk · ${label("chart")} map · ${label("inventory")} pack · ${label("back")} menu`
      : this.below
        ? `${label("interact")} act · ${label("build")} anchor · ${label("inspect")} sound · ${label("chart")} chart · ${label("inventory")} pack · ${label("back")} menu`
        : `${label("inventory")} pack · ${label("inspect")} inspect · ${label("build")} build · ${label("overlay")} overlay · ${label("chart")} chart · ${label("crew")} crew · ${label("back")} menu`;
    this.quick.hidden = this.below;

    const cells = inventory.quick.map((ref, i) => {
      const cell = el("button", `slot${i === this.selectedQuick ? " selected" : ""}`);
      cell.tabIndex = -1;
      cell.append(el("span", "badge", String(i + 1)));
      const stack = inventory.containers.pack?.find((s) => s?.id === ref);
      if (stack) {
        const icon = el("img", "icon");
        icon.src = this.icons.get(stack.item) ?? "";
        icon.alt = getItem(stack.item).name;
        cell.append(icon);
        if (stack.count > 1) cell.append(el("span", "count", String(stack.count)));
      }
      cell.setAttribute(
        "aria-label",
        `Quick slot ${i + 1}${stack ? `, ${getItem(stack.item).name}` : ", empty"}`,
      );
      cell.addEventListener("click", () => {
        this.input.source = "pointer";
        cell.blur();
        this.useQuick(i);
      });
      return cell;
    });
    this.quick.replaceChildren(...cells);
  }

  /** What interacting would do, checked every frame since it changes as you move. */
  /** The first watch's note: one job at a time, until it's done or waved away. */
  private updateGuide(): void {
    const world = this.session.world;
    const { guide } = world;
    const key = (action: Action) => bindingLabel(this.input.bindings, action, this.input.source);
    const steps = [
      `Open the supply crate on the weather deck (${key("left")}/${key("right")} to walk, ${key("interact")} to open) and take the metal.`,
      `Carry the metal to your locker on the Works deck (${key("down")} on a ladder).`,
      "Come back up to the living deck and light the window: the switch in Habitation.",
    ];
    const show = !guide.done && world.place === "rig" && !this.isOpen;
    const text = show ? steps[guide.step]! : "";
    if (text === this.guideKey) return;
    this.guideKey = text;
    this.guide.hidden = !text;
    this.guide.replaceChildren(
      el("strong", "", `First watch ${guide.step + 1}/3`),
      el("span", "", ` ${text}`),
    );
  }

  private updatePrompt(hud: HudState): void {
    const sailing = this.voyageLine();
    if (sailing) {
      // The boat waits on an answer even if the panel was lost.
      if (this.session.world.town.voyage?.held && !this.isOpen) this.openView({ kind: "held" });
      this.prompt.hidden = this.isOpen;
      if (this.promptKey !== sailing) {
        this.promptKey = sailing;
        this.prompt.replaceChildren(el("span", "", sailing));
      }
      return;
    }
    const verb = this.below ? this.divePrompt() : this.promptVerb(hud);
    this.prompt.hidden = !verb || this.isOpen;
    const source = this.input.source;
    const key = `${source}|${verb}`;
    if (!verb || key === this.promptKey) return;
    this.promptKey = key;
    const label = bindingLabel(this.input.bindings, "interact", source);
    const badge = el("kbd", "", source === "pointer" ? "Click" : label);
    this.prompt.replaceChildren(badge, el("span", "", verb));
  }

  private divePrompt(): string | null {
    const world = this.session.world;
    const focus = diveFocus(world.dive, world.inventory);
    if (!focus || world.dive.diver?.mining) return null;
    switch (focus.kind) {
      case "release":
        return "Work the cargo free";
      case "surface":
        return "Climb out at the gate";
      case "switch":
        return focus.on ? "Throw the lever back" : "Throw the lever";
      case "trace":
        return "Take the archive trace";
      case "cache":
        return "Recover your bundle";
      case "find":
        return `Cut loose ${getItem(focus.item).name}`;
      case "rock":
        return "Break the rock";
      case "fish":
        return `Note the ${getItem(focus.item).name}`;
      case "net":
        return `Net a ${getItem(focus.item).name}`;
      case "bait":
        return `Throw the crab a ${getItem(focus.item).name}`;
      case "hoard":
        return "Take what the crab gathered";
      case "rival":
        return "Hail the Tern's diver";
      case "redirect":
        return "Shove the hot shell toward its cradle";
      case "flag":
        return focus.index === 2 ? "Throw the outer switch" : "Set the delivery flag";
      case "listen":
        return "Listen to the voice";
    }
  }

  private updateDive(): void {
    const r = this.below ? readout(this.session.world.dive, this.session.world.inventory) : null;
    this.dive.hidden = !r;
    this.status.hidden = this.below;
    if (!r) {
      this.diveKey = "";
      return;
    }
    const key = [
      Math.round(r.air * 100),
      r.estimate === null ? "?" : Math.round(r.estimate * 100),
      r.depth,
      r.field,
      r.anchors,
      r.cargo,
      r.warnings.map((w) => w[0]).join(),
    ].join("|");
    if (key === this.diveKey) return;
    this.diveKey = key;
    this.dive.replaceChildren(...diveReadout(r));
  }

  /** The room's air, warnings and the job in hand. These change while the figure stands still. */
  /** Aboard the boat there is only the crossing to watch. */
  private voyageLine(): string | null {
    const world = this.session.world;
    const voyage = world.town.voyage;
    if (world.place !== "boat" || !voyage) return null;
    const to = voyage.to === "town" ? "Port Remnant" : "Station Six";
    const { minute } = world.calendar.snapshot();
    return `Crossing to ${to} · ${hhmm(minute)} · ${voyage.left} min to go`;
  }

  private updateStation(): void {
    const fault = this.session.fault;
    this.fault.hidden = !fault;
    if (fault && !this.fault.textContent) {
      this.fault.textContent = `The station stopped at tick ${fault.tick}: ${fault.message}. Restart from the menu.`;
    }
    const world = this.session.world;
    const worker = workerOf(world);
    const room = world.place === "rig" ? roomReadout(world.station, worker.x, worker.y) : null;
    const banks = devicesOf(world.station, "bank");
    const charge = banks.length
      ? Math.round(
          (banks.reduce((sum, b) => sum + b.charge, 0) * 100) / (banks.length * BANK_CAPACITY),
        )
      : null;
    // Ashore or afloat, only the radio's news reaches you.
    const aboard = world.place === "rig";
    const warnings = [...hazardAlerts(world), ...(aboard ? alerts(world.station) : [])].slice(0, 3);
    const chits = world.place === "town" ? world.town.chits : null;
    const weather = forecast(world);
    const key = [
      room?.name,
      room && (room.oxygen / 10).toFixed(1),
      room?.poor,
      charge,
      this.overlayMode,
      weather,
      chits,
      aboard,
      warnings.map((w) => w.text).join(),
    ].join("|");
    if (key !== this.statusKey) {
      this.statusKey = key;
      const readout = el("div", "readout");
      if (room) {
        readout.append(
          el("span", "room", room.name),
          el(
            "span",
            room.poor ? "air warn" : "air",
            `${room.poor ? "▲ " : ""}O₂ ${(room.oxygen / 10).toFixed(1)}%`,
          ),
        );
      }
      if (chits !== null) readout.append(el("span", "tag", `${chits} chits`));
      if (charge !== null && aboard)
        readout.append(el("span", charge < 10 ? "power warn" : "power", `⚡ ${charge}%`));
      if (weather) readout.append(el("span", "power warn", weather));
      if (this.overlayMode !== "off") {
        readout.append(el("span", "tag", `Overlay: ${OVERLAY_NAMES[this.overlayMode]}`));
      }
      this.status.replaceChildren(
        readout,
        ...warnings.map((w) =>
          el("div", `alert ${w.tone}`, `${w.tone === "bad" ? "■" : "▲"} ${w.text}`),
        ),
      );
    }

    const mining = this.session.world.dive.diver?.mining;
    const job = this.below
      ? mining
        ? {
            label: mining.find ? "Cutting loose" : "Breaking rock",
            ratio: mining.progress / mining.total,
          }
        : null
      : activeWork(world.station, worker);
    this.showJob(this.isOpen ? null : job);
  }

  private showJob(job: { label: string; ratio: number | null } | null): void {
    this.working.hidden = !job;
    // The job in hand takes the prompt's place.
    this.root.classList.toggle("busy", job !== null);
    if (!job) return;
    const percent = job.ratio === null ? "" : ` ${Math.floor(job.ratio * 100)}%`;
    const text = `${job.label}${percent}`;
    if (this.working.textContent !== text) {
      const bar = el("span", "bar");
      if (job.ratio !== null) bar.style.width = `${Math.floor(job.ratio * 100)}%`;
      this.working.replaceChildren(el("span", "label", text), bar);
    }
  }

  private promptVerb(hud: HudState): string | null {
    const world = this.session.world;
    const fixture = worldTargets(world).find((f) => f.id === hud.focusId);
    if (!fixture) return null;
    const station = world.station;
    switch (fixture.kind) {
      case "crate":
        return "Open the supply crate";
      case "locker":
        return "Open your locker";
      case "chest":
        return fixture.container === "strainer" ? "Check the strainer" : "Open the spares chest";
      case "gate":
        return fixture.id === DIVE_GATE ? "Plan a dive" : "Take the boat to town";
      case "boat":
        return "Take the boat home";
      case "sign":
        return fixture.id === "lamp.pier" ? "Fit the pier lamp" : "Look at the map";
      case "shed":
        return "Rest in the shed";
      case "board":
        return "Read the requests";
      case "ledger":
        return "Read the public ledger";
      case "festival":
        return `Join ${festivalOn(world.calendar.snapshot().day)?.name ?? "the festival"}`;
      case "person":
        return `Talk with ${personSpec(fixture.id.slice("person.".length) as PersonId).name}`;
      case "kiln":
        return "Use the glaze kiln";
      case "precision":
        return "Use the precision table";
      case "counter":
        return "Look over the mess counter";
      case "range":
        return "Check the galley range";
      case "bed":
        return "Tend the grow beds";
      case "brood":
        return "Look in the brood tank";
      case "radio":
        return "Read the station log";
      case "resident": {
        const who = fixture.id.slice("resident.".length) as ResidentId;
        const down = world.crew.residents.find((r) => r.id === who)?.hurt !== null;
        return down ? `Help ${residentSpec(who).name} up` : `Talk with ${residentSpec(who).name}`;
      }
      case "fire":
        return "Beat out the fire";
      case "breach":
        return "Patch the seam";
      case "bail":
        return "Bail this out";
      case "cat":
        return "Stroke Bean";
      case "decor": {
        const d = world.decor.find((o) => `decor.${o.id}` === fixture.id);
        return d ? `Take down the ${getItem(d.item).name}` : null;
      }
      case "raft":
        return "Shop at the raft market";
      case "mount":
        return station.devices.some((d) => d.kind === "tide")
          ? "Check the tide wheel"
          : "Hang the tide wheel here";
      case "switch":
        if (fixture.device === "beacon") return hud.beacon ? "Stop the beacon" : "Start the beacon";
        return hud.lamp ? "Switch the lamp off" : "Switch the lamp on";
      case "press":
        return "Use the hand press";
      case "bench":
        return "Use the workbench";
      case "door":
        if (station.sealed[fixture.id]) return "Unwedge the door";
        return station.doors[fixture.id] ? "Wedge the door shut" : "Latch the door open";
      case "lever": {
        const vent = station.devices.find((d) => d.id === fixture.device);
        return vent?.kind === "vent" && vent.open ? "Shut the floor vent" : "Open the floor vent";
      }
      case "machine": {
        const device = station.devices.find((d) => d.id === fixture.id);
        if (device?.kind === "dynamo")
          return device.pedalled ? "Stop cranking" : "Crank the dynamo";
        const report = inspect(station, fixture.id);
        return report ? `Check the ${report.title.toLowerCase().split(",")[0]}` : null;
      }
      case "segment": {
        const segment = station.segments.find((s) => `segment:${s.id}` === fixture.id);
        if (!segment) return null;
        if (segment.state === "broken") return "Mend the break";
        if (segment.leaking) return "Patch the leak";
        return segment.state === "closed" ? "Open the cutoff" : "Shut the cutoff";
      }
    }
  }

  /** Speech over heads, placed from the camera in logical picture pixels. */
  showSpeech(camera: { x: number; y: number }): void {
    const world = this.session.world;
    const speaking =
      world.place === "rig" && !this.isOpen ? world.crew.residents.filter((r) => r.speech) : [];
    const nodes = speaking.map((r) => {
      const x = subToPx(r.x) - camera.x + LOGICAL_WIDTH / 2;
      const y = subToPx(r.y) - 40 - camera.y + LOGICAL_HEIGHT / 2;
      const node = el("div", "bubble", r.speech!.text);
      node.style.left = `calc(var(--u) * ${Math.max(40, Math.min(LOGICAL_WIDTH - 40, x))})`;
      node.style.top = `calc(var(--u) * ${Math.max(24, y)})`;
      node.hidden = x < 0 || x > LOGICAL_WIDTH || y < 0 || y > LOGICAL_HEIGHT;
      return node;
    });
    const key = nodes.map((n) => `${n.textContent}${n.style.left}${n.style.top}`).join("|");
    if (key === this.bubbleKey) return;
    this.bubbleKey = key;
    this.bubbles.replaceChildren(...nodes);
  }

  setPerf(lines: string[]): void {
    this.perf.hidden = !this.perfVisible;
    if (this.perfVisible) this.perf.textContent = lines.join("\n");
  }

  dispose(): void {
    this.unsubscribe();
    this.root.remove();
  }
}
