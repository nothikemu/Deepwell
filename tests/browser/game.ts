/** Page helpers. Movement uses real key events and reads only what the game publishes to the DOM. */
import { expect, type Page } from "@playwright/test";

export interface Health {
  errors: string[];
  badResponses: string[];
}

export function watch(page: Page): Health {
  const health: Health = { errors: [], badResponses: [] };
  page.on("console", (m) => {
    if (m.type() === "error") health.errors.push(m.text());
  });
  page.on("pageerror", (e) => health.errors.push(e.message));
  page.on("requestfailed", (r) => health.badResponses.push(`failed ${r.url()}`));
  page.on("response", (r) => {
    if (r.status() >= 400) health.badResponses.push(`${r.status()} ${r.url()}`);
  });
  return health;
}

export async function open(page: Page, path = "/"): Promise<void> {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("prefs-set")) {
      localStorage.setItem("deepwell.preferences.v1", JSON.stringify({ renderMode: "crisp" }));
      sessionStorage.setItem("prefs-set", "1");
    }
  });
  await page.goto(path);
  await ready(page);
}

export async function ready(page: Page): Promise<void> {
  await expect(page.locator("#app")).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
}

export const app = (page: Page) => page.locator("#app");

export const column = async (page: Page): Promise<number> =>
  Number(await app(page).getAttribute("data-column"));

/** Hold a key until a published value satisfies the check, releasing within the same frame. */
export async function holdUntil(
  page: Page,
  code: string,
  key: "column" | "floor" | "depth",
  op: ">=" | "<=" | "==",
  value: string | number,
): Promise<void> {
  await page.keyboard.down(code);
  await page.waitForFunction(
    ([k, o, v, c]) => {
      const current = (document.querySelector("#app") as HTMLElement).dataset[k as string] ?? "";
      const met =
        o === "=="
          ? current === String(v)
          : o === ">="
            ? Number(current) >= Number(v)
            : Number(current) <= Number(v);
      if (met) window.dispatchEvent(new KeyboardEvent("keyup", { code: c as string }));
      return met;
    },
    [key, op, value, code],
    { polling: "raf", timeout: 90_000 },
  );
  await page.keyboard.up(code);
}

export async function walkTo(page: Page, target: number): Promise<void> {
  const from = await column(page);
  if (from === target) return;
  await holdUntil(
    page,
    from < target ? "KeyD" : "KeyA",
    "column",
    from < target ? ">=" : "<=",
    target,
  );
}

export const label = (page: Page, id: string) =>
  page.locator(`.panel [data-id="${id}"]`).getAttribute("aria-label");
