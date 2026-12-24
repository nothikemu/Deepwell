import { parseSettings, type Settings } from "../settings";

const KEY = "deepwell.preferences.v1";

/** Tiny preferences live in localStorage; if it is unavailable the defaults apply. */
export function loadSettings(): Settings {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  try {
    return parseSettings(window.localStorage.getItem(KEY), reduced);
  } catch {
    return parseSettings(null, reduced);
  }
}

export function storeSettings(settings: Settings): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
