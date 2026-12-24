/** Bindings are data. Buttons follow the standard gamepad mapping. */
export const ACTIONS = [
  "left",
  "right",
  "up",
  "down",
  "hop",
  "interact",
  "inventory",
  "back",
  "lamp",
  "inspect",
  "build",
  "overlay",
  "chart",
  "crew",
  "quick1",
  "quick2",
  "quick3",
  "quick4",
  "quick5",
  "quickPrev",
  "quickNext",
  "pause",
  "perf",
  "devGrid",
  "devDusk",
  "devReset",
  "devStep",
] as const;

export type Action = (typeof ACTIONS)[number];

export interface Binding {
  keys: string[];
  buttons: number[];
}

export type Bindings = Record<Action, Binding>;

export type DeviceKind = "keyboard" | "gamepad" | "pointer";

/** Escape always closes the current layer, whatever else is rebound. */
export const RECOVERY_KEY = "Escape";

const bind = (keys: string[], buttons: number[] = []): Binding => ({ keys, buttons });

export const DEFAULT_BINDINGS: Readonly<Bindings> = {
  left: bind(["KeyA", "ArrowLeft"], [14]),
  right: bind(["KeyD", "ArrowRight"], [15]),
  up: bind(["KeyW", "ArrowUp"], [12]),
  down: bind(["KeyS", "ArrowDown"], [13]),
  hop: bind(["Space"], [0]),
  interact: bind(["KeyE"], [2]),
  inventory: bind(["Tab"], [3]),
  back: bind([RECOVERY_KEY], [1]),
  lamp: bind(["KeyL"], [6]),
  inspect: bind(["KeyQ"], [7]),
  build: bind(["KeyB"], [11]),
  overlay: bind(["KeyO"], [8]),
  chart: bind(["KeyM"]),
  crew: bind(["KeyK"]),
  quick1: bind(["Digit1"]),
  quick2: bind(["Digit2"]),
  quick3: bind(["Digit3"]),
  quick4: bind(["Digit4"]),
  quick5: bind(["Digit5"]),
  quickPrev: bind(["KeyZ"], [4]),
  quickNext: bind(["KeyC"], [5]),
  pause: bind(["KeyP"], [9]),
  perf: bind(["F3"]),
  devGrid: bind(["F2"]),
  devDusk: bind(["F4"]),
  devReset: bind(["F6"]),
  devStep: bind(["F7"]),
};

export function restoreDefaults(): Bindings {
  return structuredClone(DEFAULT_BINDINGS);
}

export function conflictsIn(bindings: Readonly<Bindings>): [Action, Action, string][] {
  const owners = new Map<string, Action>();
  const conflicts: [Action, Action, string][] = [];
  for (const action of ACTIONS) {
    const { keys, buttons } = bindings[action];
    for (const code of [...keys, ...buttons.map((b) => `pad:${b}`)]) {
      const owner = owners.get(code);
      if (owner) conflicts.push([owner, action, code]);
      else owners.set(code, action);
    }
  }
  return conflicts;
}

export interface RebindResult {
  bindings: Bindings;
  swappedWith: Action | null;
}

export function rebind(bindings: Readonly<Bindings>, action: Action, code: string): RebindResult {
  const next: Bindings = structuredClone(bindings);
  if (code === RECOVERY_KEY && action !== "back") return { bindings: next, swappedWith: null };
  const previous = next[action].keys;
  const other = ACTIONS.find((a) => a !== action && next[a].keys.includes(code)) ?? null;
  if (other) next[other].keys = previous.filter((key) => key !== RECOVERY_KEY);
  next[action].keys = action === "back" && code !== RECOVERY_KEY ? [RECOVERY_KEY, code] : [code];
  return { bindings: next, swappedWith: other };
}

export function rebindButton(
  bindings: Readonly<Bindings>,
  action: Action,
  button: number,
): RebindResult {
  const next: Bindings = structuredClone(bindings);
  const previous = next[action].buttons;
  const other = ACTIONS.find((a) => a !== action && next[a].buttons.includes(button)) ?? null;
  if (other) next[other].buttons = previous;
  next[action].buttons = [button];
  return { bindings: next, swappedWith: other };
}

const KEY_NAMES: Record<string, string> = {
  Space: "Space",
  Escape: "Esc",
  Tab: "Tab",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ShiftLeft: "Shift",
  ShiftRight: "R Shift",
  ControlLeft: "Ctrl",
  Enter: "Enter",
};

const BUTTON_NAMES = [
  "A",
  "B",
  "X",
  "Y",
  "LB",
  "RB",
  "LT",
  "RT",
  "View",
  "Menu",
  "LS",
  "RS",
  "D-pad ↑",
  "D-pad ↓",
  "D-pad ←",
  "D-pad →",
];

export function keyName(code: string): string {
  return KEY_NAMES[code] ?? code.replace(/^Key|^Digit/, "");
}

export function buttonName(button: number): string {
  return BUTTON_NAMES[button] ?? `Button ${button}`;
}

export function bindingLabel(
  bindings: Readonly<Bindings>,
  action: Action,
  device: DeviceKind,
): string {
  const { keys, buttons } = bindings[action];
  if (device === "gamepad") {
    const button = buttons[0];
    return button === undefined ? "–" : buttonName(button);
  }
  const key = keys[0];
  return key === undefined ? "–" : keyName(key);
}

/** Movement on IJKL, actions under the left hand. Arrows keep working. */
export function leftHandedBindings(): Bindings {
  const next = restoreDefaults();
  const set = (action: Action, ...keys: string[]) => {
    next[action] = { ...next[action], keys };
  };
  set("left", "KeyJ", "ArrowLeft");
  set("right", "KeyL", "ArrowRight");
  set("up", "KeyI", "ArrowUp");
  set("down", "KeyK", "ArrowDown");
  set("interact", "KeyU");
  set("inspect", "KeyO");
  set("lamp", "Semicolon");
  set("build", "KeyH");
  set("overlay", "KeyY");
  set("chart", "KeyN");
  set("crew", "KeyM");
  set("quickPrev", "Comma");
  set("quickNext", "Period");
  return next;
}
