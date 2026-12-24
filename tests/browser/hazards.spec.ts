/** Milestone 5: the muster, and a door you can wedge shut. */
import { expect, test } from "@playwright/test";
import { app, holdUntil, open, walkTo, watch } from "./game";

test("sounds the muster and wedges the aft door from the keyboard", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await page.keyboard.press("KeyK");
  await page.locator('[data-id="w:muster"]').click();
  await expect(page.locator(".captions")).toContainText("Muster sounded");
  await page.keyboard.press("Escape");
  await expect(page.locator(".status-line")).toContainText("Muster on");

  await walkTo(page, 39);
  await holdUntil(page, "KeyS", "floor", "==", "works");
  // Just past the break, so the door is what you reach for.
  await walkTo(page, 57);
  const prompt = page.locator(".prompt");
  await expect(prompt).toContainText("Latch the door open");
  await page.keyboard.press("KeyE");
  await expect(prompt).toContainText("Wedge the door shut");
  await page.keyboard.press("KeyE");
  await expect(prompt).toContainText("Unwedge the door");
  await page.keyboard.press("KeyE");
  await expect(prompt).toContainText("Latch the door open");

  await page.keyboard.press("KeyK");
  await expect(app(page)).toHaveAttribute("data-panel", "crew");
  await page.locator('[data-id="w:muster"]').click();
  await expect(page.locator(".captions")).toContainText("All clear.");
  expect(health.errors).toEqual([]);
  expect(health.badResponses).toEqual([]);
});
