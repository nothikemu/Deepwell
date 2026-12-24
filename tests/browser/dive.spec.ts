/** Milestone 3: plan at the west gate, swim down, read the chart, and climb back out. */
import { expect, test } from "@playwright/test";
import { app, holdUntil, open, walkTo, watch } from "./game";

test("plans a dive, swims, charts and surfaces with the keyboard", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await walkTo(page, 69);
  await holdUntil(page, "KeyS", "floor", "==", "landing");
  await walkTo(page, 66);
  await expect(page.locator(".prompt")).toContainText("Plan a dive");

  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-panel", "planner");
  await expect(page.locator(".panel")).toContainText("Loan suit: rated to 150 m");
  await page.keyboard.press("Enter");
  await expect(app(page)).toHaveAttribute("data-place", "sea");
  await expect(page.locator(".divehud")).toContainText("Air");
  await expect(page.locator(".prompt")).toContainText("Climb out at the gate");

  await holdUntil(page, "KeyS", "depth", ">=", 10);
  await expect(page.locator(".divehud")).toContainText("The Apron");

  await page.keyboard.press("KeyM");
  await expect(app(page)).toHaveAttribute("data-panel", "chart");
  await expect(page.locator(".chart-canvas")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(app(page)).toHaveAttribute("data-panel", "none");

  // Sound the rock, then swim back up to the gate and climb out.
  await page.keyboard.press("KeyQ");
  await expect(page.locator(".captions")).toContainText("The rod");
  await holdUntil(page, "KeyW", "depth", "<=", 0);
  await expect(page.locator(".prompt")).toContainText("Climb out at the gate");
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-place", "rig");
  await expect(app(page)).toHaveAttribute("data-floor", "landing");

  expect(health.errors).toEqual([]);
  expect(health.badResponses).toEqual([]);
});

test("can be hauled home from the pause menu", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await walkTo(page, 69);
  await holdUntil(page, "KeyS", "floor", "==", "landing");
  await walkTo(page, 66);
  await page.keyboard.press("KeyE");
  await page.keyboard.press("Enter");
  await expect(app(page)).toHaveAttribute("data-place", "sea");
  await holdUntil(page, "KeyS", "depth", ">=", 6);

  await page.keyboard.press("Escape");
  await expect(app(page)).toHaveAttribute("data-panel", "pause");
  await page.locator('[data-id="b:rescue"]').click();
  await page.locator('[data-id="b:rescue"]').click();
  await expect(app(page)).toHaveAttribute("data-place", "rig");
  await expect(page.locator(".captions")).toContainText("An hour lost");

  expect(health.errors).toEqual([]);
  expect(health.badResponses).toEqual([]);
});
