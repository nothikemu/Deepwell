/** Milestone 2: find why the fan is stopped, mend it and watch the air clear; then lay a cable. */
import { expect, test } from "@playwright/test";
import { app, holdUntil, label, open, walkTo, watch } from "./game";

test("mends the broken cable with a lead made at the press, keyboard only", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await expect(app(page)).toHaveAttribute("data-fan", "off");

  // Copper from the supply crate.
  await walkTo(page, 34);
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-panel", "crate");
  await page.keyboard.press("KeyT");
  await page.keyboard.press("Escape");

  // Down to Works and press a lead. Opening on the sheet, one step down is the lead.
  await walkTo(page, 39);
  await holdUntil(page, "KeyS", "floor", "==", "works");
  await walkTo(page, 34);
  await expect(page.locator(".prompt")).toContainText("Use the hand press");
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-panel", "craft");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".panel .focused .name")).toHaveText("Braided Lead");
  await page.keyboard.press("Enter");
  await expect(app(page)).toHaveAttribute("data-panel", "none");
  await expect(page.locator(".captions")).toContainText("Made 1 Braided Lead.", {
    timeout: 60_000,
  });

  // Inspect says why, from anywhere.
  await page.keyboard.press("KeyQ");
  await expect(app(page)).toHaveAttribute("data-panel", "inspect");
  await page.locator('[data-id="o:fan.aft"]').click();
  await expect(page.locator(".panel .reason")).toContainText("broken at column 55");
  await page.keyboard.press("Escape");

  // Mend it and watch the gauge.
  await walkTo(page, 55);
  await expect(page.locator(".prompt")).toContainText("Mend the break");
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-jobs", "1");
  await expect(app(page)).toHaveAttribute("data-fan", "on", { timeout: 60_000 });
  await page.waitForFunction(
    () => Number((document.querySelector("#app") as HTMLElement).dataset.aft) >= 165,
    undefined,
    { timeout: 120_000 },
  );

  expect(health.errors).toEqual([]);
  expect(health.badResponses).toEqual([]);
});

test("lays a cable from the spares chest in build mode", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await walkTo(page, 39);
  await holdUntil(page, "KeyS", "floor", "==", "works");
  await walkTo(page, 48);
  await expect(page.locator(".prompt")).toContainText("Open the spares chest");
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-panel", "spares");
  await page.locator('[data-id="c:spares:11"]').click();
  await page.locator('[data-id="b:across"]').click();
  expect(await label(page, "p:pack:1")).toBe("Bus Run, 6");
  await page.keyboard.press("Escape");

  // Cable height is a row up from the figure; one more step up is clear wall.
  await page.keyboard.press("KeyB");
  await expect(app(page)).toHaveAttribute("data-panel", "build");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(app(page)).toHaveAttribute("data-jobs", "1");
  await page.keyboard.press("KeyB");
  await expect(app(page)).toHaveAttribute("data-panel", "none");
  await expect(app(page)).toHaveAttribute("data-jobs", "0", { timeout: 60_000 });
  await page.keyboard.press("Tab");
  expect(await label(page, "p:pack:1")).toBe("Bus Run, 5");

  expect(health.errors).toEqual([]);
  expect(health.badResponses).toEqual([]);
});
