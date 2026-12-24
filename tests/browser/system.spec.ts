/** Controller, rebinding, restarts, deployment path and failure screens. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { app, column, open, ready, walkTo, watch } from "./game";

async function fakePad(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pad = {
      id: "test pad",
      index: 0,
      mapping: "standard",
      connected: true,
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    const control = {
      connected: true,
      button(i: number, down: boolean) {
        pad.buttons[i]!.pressed = down;
      },
      stick(x: number) {
        pad.axes[0] = x;
      },
    };
    Object.assign(window, { __pad: control });
    navigator.getGamepads = () => (control.connected ? [pad as unknown as Gamepad] : [null]);
  });
}

const pad = (page: Page, run: string) =>
  page.evaluate(`(() => { const p = window.__pad; ${run} })()`);
const frame = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const tapButton = async (page: Page, i: number) => {
  await pad(page, `p.button(${i}, true)`);
  await frame(page);
  await pad(page, `p.button(${i}, false)`);
  await frame(page);
};

test("a controller walks, opens and closes the pack, and reconnecting cannot fire a held button", async ({
  page,
}) => {
  const health = watch(page);
  await fakePad(page);
  await open(page);
  await pad(page, "p.stick(1)");
  await expect.poll(() => column(page)).toBeGreaterThanOrEqual(33);
  await pad(page, "p.stick(0)");
  await expect(page.locator(".prompt kbd")).toHaveText("X");

  await tapButton(page, 3);
  await expect(app(page)).toHaveAttribute("data-panel", "pack");
  await tapButton(page, 1);
  await expect(app(page)).toHaveAttribute("data-panel", "none");

  // Unplug, then plug back in with Y held: nothing may happen until it is released.
  await pad(page, "p.connected = false");
  await frame(page);
  await pad(page, "p.button(3, true); p.connected = true");
  await frame(page);
  await frame(page);
  await expect(app(page)).toHaveAttribute("data-panel", "none");
  await pad(page, "p.button(3, false)");
  await frame(page);
  await tapButton(page, 3);
  await expect(app(page)).toHaveAttribute("data-panel", "pack");
  expect(health.errors).toEqual([]);
});

test("rebinding interact changes the prompt and the key, and can be restored", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Escape");
  await page.locator('[data-id="b:controls"]').click();
  await page.locator('[data-id="a:interact"]').click();
  await page.keyboard.press("KeyF");
  await expect(page.locator(".panel")).toContainText("Interact is now F.");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(app(page)).toHaveAttribute("data-panel", "none");

  await walkTo(page, 34);
  await expect(page.locator(".prompt kbd")).toHaveText("F");
  await page.keyboard.press("KeyE");
  await page.waitForTimeout(300);
  await expect(app(page)).toHaveAttribute("data-panel", "none");
  await page.keyboard.press("KeyF");
  await expect(app(page)).toHaveAttribute("data-panel", "crate");

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator('[data-id="b:controls"]').click();
  await page.locator('[data-id="b:defaults"]').click();
  await expect(page.locator('[data-id="a:interact"]')).toContainText("E");
});

test("three restarts leave one canvas and no errors", async ({ page }) => {
  const health = watch(page);
  await open(page);
  for (let i = 0; i < 3; i += 1) {
    await walkTo(page, 33);
    await page.keyboard.press("Escape");
    // Progress is lost on restart, so the first press only asks.
    await page.locator('[data-id="b:restart"]').click();
    await expect(page.locator('[data-id="b:restart"]')).toContainText("lose progress");
    await expect.poll(() => column(page)).not.toBe(31);
    await page.locator('[data-id="b:restart"]').click();
    await ready(page);
    await expect.poll(() => column(page)).toBe(31);
    await expect(page.locator("canvas")).toHaveCount(1);
    await expect(page.locator(".stage-ui")).toHaveCount(1);
  }
  expect(health.errors).toEqual([]);
  expect(health.badResponses).toEqual([]);
});

test("development shortcuts do nothing in the production build", async ({ page }) => {
  await open(page);
  await page.keyboard.press("F4");
  await page.keyboard.press("F6");
  await page.waitForTimeout(500);
  expect(Number(await app(page).getAttribute("data-minute"))).toBeLessThan(480);
  expect(await page.evaluate(() => "__rig" in window)).toBe(false);
});

test("runs from a nested path with every asset found", async ({ page }) => {
  const dist = join(process.cwd(), "dist");
  const types: Record<string, string> = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
  };
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://x");
    if (!url.pathname.startsWith("/games/rig/")) return void response.writeHead(404).end();
    const relative = normalize(url.pathname.slice("/games/rig/".length) || "index.html");
    readFile(join(dist, relative))
      .then((body) => {
        response.writeHead(200, {
          "content-type": types[extname(relative)] ?? "application/octet-stream",
        });
        response.end(body);
      })
      .catch(() => response.writeHead(404).end());
  });
  await new Promise<void>((resolve) => server.listen(4199, "127.0.0.1", resolve));
  try {
    const health = watch(page);
    await open(page, "http://127.0.0.1:4199/games/rig/");
    expect(health.badResponses).toEqual([]);
    expect(health.errors).toEqual([]);
  } finally {
    server.close();
  }
});

test("reports missing replacement art and keeps playing", async ({ page }) => {
  await page.route("**/assets/textures/manifest.json", (route) =>
    route.fulfill({ json: { textures: { crate: "assets/textures/missing.png" } } }),
  );
  await open(page);
  await expect(page.locator(".assets")).toContainText("Some art could not load");
  await expect(page.locator(".assets")).toContainText("crate");
});

test("shows an error screen when WebGL is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    type GetContext = (this: HTMLCanvasElement, type: string, options?: unknown) => unknown;
    const original = Reflect.get(HTMLCanvasElement.prototype, "getContext") as GetContext;
    const blocked: GetContext = function (type, options) {
      return type.startsWith("webgl") ? null : original.call(this, type, options);
    };
    Reflect.set(HTMLCanvasElement.prototype, "getContext", blocked);
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("The station could not start");
});
