/** Milestone 4: the crew feed themselves; you can read why, give orders and talk. */
import { expect, test } from "@playwright/test";
import { app, holdUntil, open, walkTo, watch } from "./game";

test("shows each resident's reasons and takes an order", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await page.keyboard.press("KeyK");
  await expect(app(page)).toHaveAttribute("data-panel", "crew");
  await expect(page.locator(".panel .entry")).toHaveCount(5);

  await page.locator('[data-id="w:who:kit"]').click();
  await expect(app(page)).toHaveAttribute("data-panel", "resident");
  await expect(page.locator(".panel h2")).toContainText("Kit");
  await expect(page.locator(".panel .reason")).not.toBeEmpty();
  await page.locator('[data-id="w:assign:kit:tend"]').click();
  await expect(page.locator(".captions")).toContainText("Kit takes it on.");
  await page.keyboard.press("Escape");

  // Without any help, something gets cooked.
  await expect(page.locator(".captions")).toContainText("The galley has", { timeout: 150_000 });
  expect(health.errors).toEqual([]);
  expect(health.badResponses).toEqual([]);
});

test("talks to someone at their work and opens the grow beds", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await walkTo(page, 26);
  await expect(page.locator(".prompt")).toContainText("Tend the grow beds");
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-panel", "beds");
  await expect(page.locator(".panel")).toContainText("Cell 1:");
  await page.keyboard.press("Escape");

  await walkTo(page, 39);
  await holdUntil(page, "KeyS", "floor", "==", "habitation");
  await walkTo(page, 61);
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-panel", "counter");
  await page.locator('[data-id="w:crew"]').click();
  await expect(app(page)).toHaveAttribute("data-panel", "crew");

  expect(health.errors).toEqual([]);
  expect(health.badResponses).toEqual([]);
});
