/** Milestone 6: the boat over, a purchase at a stall, and home again. */
import { expect, test } from "@playwright/test";
import { app, holdUntil, open, walkTo, watch } from "./game";

test("sails to Port Remnant, buys from Tavi and comes home", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await walkTo(page, 39);
  await holdUntil(page, "KeyS", "floor", "==", "habitation");
  await walkTo(page, 69);
  await holdUntil(page, "KeyS", "floor", "==", "landing");
  await walkTo(page, 86);
  await expect(page.locator(".prompt")).toContainText("Take the boat to town");
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-panel", "travel");
  await expect(page.locator(".panel")).toContainText("none, either way");
  await page.locator('[data-id="t:sail"]').click();
  await expect(app(page)).toHaveAttribute("data-place", "town", { timeout: 60_000 });

  await walkTo(page, 9);
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-panel", "person");
  await expect(page.locator(".panel h2")).toContainText("Tavi");
  await page.locator('[data-id="t:buy:I569"]').click();
  await expect(page.locator(".captions")).toContainText("Bought 1 Ferry Pennant for 6 chits.");
  await page.keyboard.press("Escape");

  await walkTo(page, 5);
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-panel", "travel");
  await page.locator('[data-id="t:sail"]').click();
  await expect(app(page)).toHaveAttribute("data-place", "rig", { timeout: 60_000 });
  expect(health.errors).toEqual([]);
  expect(health.badResponses).toEqual([]);
});
