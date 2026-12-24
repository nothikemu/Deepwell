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
import { TEXT_SCALES, type Settings } from "../platform/settings";
import { phaseOfMinute } from "../sim/calendar";
import type { ContainerId, SlotRef, Stack } from "../sim/inventory/inventory";
import type { Viewport } from "../view/viewport";
import { moveFocus, type Direction } from "./gridNav";
import { captionFor, countOf } from "./messages";

type Panel =
  | { kind: "none" }
  | { kind: "items"; container: "crate" | "locker" | null }
  | { kind: "pause" }
  | { kind: "settings" }
  | { kind: "controls"; capturing: Action | null };

interface Split {
  from: SlotRef;
  amount: number;
  max: number;
}

export interface UiCallbacks {
  restart(): void;
  settingsChanged(settings: Settings): void;
}

const CAPTION_SECONDS = 3.6;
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
const PAD_DIRECTIONS: Record<number, Direction> = { 12: "up", 13: "down", 14: "left", 15: "right" };
const CONTAINER_NAMES: Record<ContainerId, string> = {
  pack: "Pack",
  locker: "Your locker",
  crate: "Supply crate",
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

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

export class GameUi {
  readonly root = el("div", "stage-ui");
  perfVisible = false;
  private panel: Panel = { kind: "none" };
  private held: SlotRef | null = null;
  private split: Split | null = null;
  private focus = "";
  private rows: string[][] = [];
  private notice = "";
  private selectedQuick = 0;
  /** Restarting loses progress, so it takes a second press. */
  private confirmRestart = false;

  private readonly clock = el("div", "clock");
  private readonly hint = el("div", "hint");
  private readonly quick = el("div", "quickbar");
  private readonly prompt = el("div", "prompt");
  private readonly captions = el("div", "captions");
  private readonly perf = el("pre", "perf");
  private readonly assets = el("div", "assets");
  private readonly layer = el("div", "panel-layer");
  private readonly icons = new Map<ItemId, string>(ITEMS.map((item) => [item.id, iconUrl(item)]));
  private active: { text: string; until: number }[] = [];
  private now = 0;
  private hudKey = "";
  private readonly unsubscribe: () => void;

  constructor(
    parent: HTMLElement,
    private readonly session: Session,
    private readonly input: InputState,
    private readonly audio: Mixer,
    private settings: Settings,
    private readonly callbacks: UiCallbacks,
  ) {
    this.captions.setAttribute("aria-live", "polite");
    this.prompt.setAttribute("aria-live", "polite");
    this.layer.hidden = true;
    this.perf.hidden = true;
    this.assets.hidden = true;
    this.root.append(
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

  get openContainer(): "crate" | "locker" | null {
    return this.panel.kind === "items" ? this.panel.container : null;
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
      const flavour = event.type === "device_toggled" || event.type === "phase_changed";
      const text = captionFor(event);
      if (text && (this.settings.captions || !flavour)) this.say(text);
      if (event.type === "container_opened") this.openItems(event.container);
    }
    if (this.panel.kind === "items") this.render();
    this.hudKey = "";
  }

  say(text: string): void {
    this.active = this.active.filter((c) => c.text !== text);
    this.active.push({ text, until: this.now + CAPTION_SECONDS });
    if (this.active.length > 3) this.active.shift();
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

  openItems(container: "crate" | "locker" | null): void {
    this.panel = { kind: "items", container };
    this.held = null;
    this.split = null;
    this.notice = "";
    this.focus = this.firstUsefulSlot(container);
    this.enter("panel");
  }

  /** Start on something movable: the container's first stack, else the pack's first loose one. */
  private firstUsefulSlot(container: "crate" | "locker" | null): string {
    const { containers } = this.session.world.inventory;
    const inside = container ? (containers[container]?.findIndex((s) => s !== null) ?? -1) : -1;
    if (container && inside >= 0) return `c:${container}:${inside}`;
    const loose = containers.pack?.findIndex((s) => s !== null && !getItem(s.item).bound) ?? -1;
    if (loose >= 0) return `p:pack:${loose}`;
    return container ? `c:${container}:0` : "p:pack:0";
  }

  openPause(): void {
    this.confirmRestart = false;
    this.panel = { kind: "pause" };
    this.focus = "b:resume";
    this.enter("menu");
  }

  private enter(reason: "panel" | "menu"): void {
    this.session.pause(reason);
    this.input.suppressHeld();
    this.layer.hidden = false;
    this.render();
  }

  close(): void {
    this.panel = { kind: "none" };
    this.held = null;
    this.split = null;
    this.layer.hidden = true;
    this.layer.replaceChildren();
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
    if (bindings.back.keys.includes(code)) return this.back();
    if (bindings.inventory.keys.includes(code)) {
      return this.panel.kind === "items" ? this.close() : this.back();
    }
    if (bindings.pause.keys.includes(code) && this.panel.kind === "pause") return this.close();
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

  handlePadButton(button: number): void {
    if (!this.isOpen) return;
    if (this.panel.kind === "controls" && this.panel.capturing) return this.captureButton(button);
    const direction = PAD_DIRECTIONS[button];
    if (direction) return this.navigate(direction);
    if (button === 0) return this.activate(this.focus);
    if (button === 1) return this.back();
    if (button === 9) return this.close();
    if (this.panel.kind !== "items" || this.split) return;
    if (button === 2) this.moveAcross(this.focusedRef());
    else if (button === 3) this.startSplit(this.focusedRef());
    else if (button === 6) this.moveHalf(this.focusedRef());
    else if (button === 8) this.takeAll();
    else if (button === 5) this.cycleQuick(this.focusedRef());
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
  }

  private activate(id: string): void {
    const [type, a] = id.split(":");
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
      case "controls":
        this.panel = { kind: "controls", capturing: null };
        this.focus = "a:left";
        this.notice = "";
        return this.render();
      case "settings":
        this.panel = { kind: "settings" };
        this.focus = "s:text";
        return this.render();
      case "restart":
        if (this.confirmRestart) return this.callbacks.restart();
        this.confirmRestart = true;
        return this.render();
      case "back":
        return this.back();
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
    this.say(`${countOf(stack.count, getItem(stack.item).name)}. Nothing needs it yet.`);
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
    else if (name === "sound") this.changeSettings({ sound: !this.settings.sound });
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

  private cell(
    id: string,
    className: string,
    onActivate = () => this.activate(id),
  ): HTMLButtonElement {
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

  private button(id: string, label: string): HTMLButtonElement {
    const button = this.cell(id, "action");
    button.textContent = label;
    return button;
  }

  private buttonRow(entries: [string, string][]): HTMLDivElement {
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
      case "pause":
        panel.append(
          el("h2", "", "Paused"),
          el("p", "quiet", "The sea keeps. Nothing moves while this is open."),
        );
        for (const [id, label] of [
          ["b:resume", "Resume"],
          ["b:controls", "Controls"],
          ["b:settings", "Settings"],
          [
            "b:restart",
            this.confirmRestart ? "Yes, restart and lose progress" : "Restart from morning",
          ],
        ] as const) {
          panel.append(this.buttonRow([[id, label]]));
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

  private renderItems(panel: HTMLElement, container: "crate" | "locker" | null): void {
    panel.classList.add("items");
    if (container) {
      panel.append(
        el("h2", "", CONTAINER_NAMES[container]),
        this.grid(container, "c", container === "locker" ? 4 : 3),
      );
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
    if (!info) return;
    const stack = this.stackAt(this.refOf(id));
    const item = stack ? getItem(stack.item) : null;
    const held = this.stackAt(this.held);
    const lines = [
      item ? `${item.name}${stack!.count > 1 ? ` ×${stack!.count}` : ""}. ${item.description}` : "",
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
    const source = this.input.source;
    const inventory = this.session.world.inventory;
    const key = [
      hud.day,
      hud.minute,
      hud.focusId,
      hud.lamp,
      hud.beacon,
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
      el("span", "day", `Day ${hud.day}`),
      el("span", "time", `${hh}:${mm}`),
    );

    const label = (action: Action) => bindingLabel(this.input.bindings, action, source);
    this.hint.textContent = `${label("inventory")} pack · ${label("lamp")} lamp · ${label("back")} menu`;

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

    const verb = this.promptVerb(hud);
    this.prompt.hidden = !verb || this.isOpen;
    if (verb) {
      const badge = el("kbd", "", source === "pointer" ? "Click" : label("interact"));
      this.prompt.replaceChildren(badge, el("span", "", verb));
    }
  }

  private promptVerb(hud: HudState): string | null {
    const fixture = this.session.world.deck.fixtures.find((f) => f.id === hud.focusId);
    if (!fixture) return null;
    switch (fixture.kind) {
      case "crate":
        return "Open the supply crate";
      case "locker":
        return "Open your locker";
      case "gate":
        return "Dive gate (locked)";
      case "switch":
        if (fixture.device === "beacon") return hud.beacon ? "Stop the beacon" : "Start the beacon";
        return hud.lamp ? "Switch the lamp off" : "Switch the lamp on";
    }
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
