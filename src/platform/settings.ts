/** Preferences only. Nothing here can change the world, and resetting them leaves saves alone. */
import {
  ACTIONS,
  RECOVERY_KEY,
  restoreDefaults,
  type Action,
  type Bindings,
} from "../input/bindings";
import type { RenderMode } from "../view/viewport";

export const TEXT_SCALES = [0.85, 1, 1.25, 1.5] as const;
export const VOLUMES = [0, 0.25, 0.5, 0.75, 1] as const;
export const VISIONS = ["off", "protan", "deutan", "tritan"] as const;
export type Vision = (typeof VISIONS)[number];
export const DEAD_ZONES = [0.2, 0.35, 0.5] as const;

export interface Settings {
  textScale: number;
  reducedMotion: boolean;
  captions: boolean;
  sound: boolean;
  renderMode: RenderMode;
  bindings: Bindings;
  volume: number;
  /** Foley and tools. */
  effects: number;
  /** Alarms and news that mustn't be missed. */
  warnings: number;
  /** Stronger edges and darker panels. */
  contrast: boolean;
  /** Preview the picture as seen with a colour vision difference. */
  vision: Vision;
  /** How far a stick must tilt before it counts. */
  deadZone: number;
}

export function defaultSettings(reducedMotion = false): Settings {
  return {
    textScale: 1,
    reducedMotion,
    captions: true,
    sound: true,
    renderMode: "smooth",
    bindings: restoreDefaults(),
    volume: 1,
    effects: 1,
    warnings: 1,
    contrast: false,
    vision: "off",
    deadZone: 0.35,
  };
}

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === "string");
const isButtonList = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((v) => Number.isInteger(v));

export function parseSettings(raw: string | null, reducedMotion = false): Settings {
  const settings = defaultSettings(reducedMotion);
  if (!raw) return settings;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return settings;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return settings;
  const record = data as Record<string, unknown>;

  if ((TEXT_SCALES as readonly unknown[]).includes(record.textScale)) {
    settings.textScale = record.textScale as number;
  }
  for (const key of ["volume", "effects", "warnings"] as const) {
    if ((VOLUMES as readonly unknown[]).includes(record[key])) {
      settings[key] = record[key] as number;
    }
  }
  if ((VISIONS as readonly unknown[]).includes(record.vision)) {
    settings.vision = record.vision as Vision;
  }
  if ((DEAD_ZONES as readonly unknown[]).includes(record.deadZone)) {
    settings.deadZone = record.deadZone as number;
  }
  for (const key of ["reducedMotion", "captions", "sound", "contrast"] as const) {
    if (typeof record[key] === "boolean") settings[key] = record[key];
  }
  if (record.renderMode === "crisp" || record.renderMode === "smooth") {
    settings.renderMode = record.renderMode;
  }
  const bindings = record.bindings;
  if (typeof bindings === "object" && bindings !== null) {
    const chosen = new Set<Action>();
    for (const action of ACTIONS) {
      const entry = (bindings as Record<string, unknown>)[action];
      if (typeof entry !== "object" || entry === null) continue;
      const { keys, buttons } = entry as Record<string, unknown>;
      if (isStringList(keys) && isButtonList(buttons)) {
        settings.bindings[action] = { keys: [...keys], buttons: [...buttons] };
        chosen.add(action);
      }
    }
    // Actions added since the preference was saved must not steal a key already in use.
    const taken = [...chosen].map((a) => settings.bindings[a]);
    const keys = new Set(taken.flatMap((b) => b.keys));
    const buttons = new Set(taken.flatMap((b) => b.buttons));
    for (const action of ACTIONS) {
      if (chosen.has(action)) continue;
      const fresh = settings.bindings[action];
      settings.bindings[action] = {
        keys: fresh.keys.filter((k) => !keys.has(k)),
        buttons: fresh.buttons.filter((b) => !buttons.has(b)),
      };
    }
    if (!settings.bindings.back.keys.includes(RECOVERY_KEY)) {
      settings.bindings.back.keys.unshift(RECOVERY_KEY);
    }
  }
  return settings;
}
