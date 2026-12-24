/** Loading through the locker, keyboard only, plus resize, focus loss and held inputs. */
import { expect, test } from "@playwright/test";
import { app, column, holdUntil, label, open, walkTo, watch } from "./game";

test("plays from loading to the locker with the keyboard", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await expect(app(page)).toHaveAttribute("data-floor", "weather");
  await expect(page.locator(".clock")).toContainText("06:0");
  await expect(page.locator(".assets")).toBeHidden();

  // Crate: take the offcuts.
  await walkTo(page, 34);
  await expect(page.locator(".prompt")).toContainText("Open the supply crate");
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-panel", "crate");
  await expect(app(page)).toHaveAttribute("data-paused", "true");
  await page.keyboard.press("KeyQ");
  await expect(page.locator(".captions")).toContainText("Took 6 Plate Offcuts.");
  expect(await label(page, "p:pack:1")).toBe("Plate Offcut, 6");
  await page.keyboard.press("Escape");
  await expect(app(page)).toHaveAttribute("data-panel", "none");

  // Beacon switch at the top of the main ladder.
  await walkTo(page, 39);
  await holdUntil(page, "KeyW", "floor", "==", "beacon");
  await walkTo(page, 48);
  await expect(page.locator(".prompt")).toContainText("Stop the beacon");
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-beacon", "false");

  // Down to Works and stow half in the locker.
  await walkTo(page, 39);
  await holdUntil(page, "KeyS", "floor", "==", "works");
  await walkTo(page, 51);
  await expect(page.locator(".prompt")).toContainText("Open your locker");
  await page.keyboard.press("KeyE");
  await expect(app(page)).toHaveAttribute("data-panel", "locker");
  await page.keyboard.press("KeyH");
  expect(await label(page, "c:locker:0")).toBe("Plate Offcut, 3");
  expect(await label(page, "p:pack:1")).toBe("Plate Offcut, 3");

  // Resize while dividing a stack.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(app(page)).toHaveAttribute("data-panel", "pack");
  await page.keyboard.press("KeyX");
  await expect(page.locator(".split")).toContainText("Split off 1 of 3");
  await page.setViewportSize({ width: 960, height: 600 });
  await expect(page.locator(".split")).toBeVisible();
  await page.keyboard.press("Enter");
  expect(await label(page, "p:pack:1")).toBe("Plate Offcut, 2");
  expect(await label(page, "p:pack:2")).toBe("Plate Offcut, 1");
  await page.keyboard.press("Tab");

  expect(health.errors).toEqual([]);
  expect(health.badResponses).toEqual([]);
});

test("focus loss freezes the world and cancels a half made transfer", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter"); // pick up the hand lamp
  await expect(page.locator(".panel .info")).toContainText("Holding 1 Hand Lamp");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(app(page)).toHaveAttribute("data-paused", "true");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator(".panel .info")).not.toContainText("Holding");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  expect(await label(page, "p:pack:0")).toBe("Hand Lamp, 1");
  expect(await label(page, "p:pack:1")).toBe("Empty slot");
  await page.keyboard.press("Tab");

  // Blur during play also stops movement, and the held key stays dead afterwards.
  await page.keyboard.down("KeyD");
  await expect.poll(() => column(page)).toBeGreaterThan(31);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(app(page)).toHaveAttribute("data-paused", "true");
  const frozen = await column(page);
  await page.waitForTimeout(800);
  expect(await column(page)).toBe(frozen);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(800);
  expect(await column(page)).toBeLessThanOrEqual(frozen + 1);
  await page.keyboard.up("KeyD");
  expect(health.errors).toEqual([]);
});

test("a key held through a panel does nothing until it is pressed again", async ({ page }) => {
  await open(page);
  await page.keyboard.down("KeyD");
  await expect.poll(() => column(page)).toBeGreaterThan(31);
  await page.keyboard.press("Tab");
  await expect(app(page)).toHaveAttribute("data-panel", "pack");
  await page.keyboard.press("Tab");
  await expect(app(page)).toHaveAttribute("data-panel", "none");
  const after = await column(page);
  await page.waitForTimeout(1000);
  expect(await column(page)).toBeLessThanOrEqual(after + 1);
  await page.keyboard.up("KeyD");
  const released = await column(page);
  await page.keyboard.down("KeyD");
  await expect.poll(() => column(page)).toBeGreaterThan(released);
  await page.keyboard.up("KeyD");
});
