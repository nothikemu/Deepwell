/** Milestone 8: a new watchkeeper is told one thing at a time; quiet settings lose nothing. */
import { expect, test } from "@playwright/test";
import { app, open, ready, walkTo, watch } from "./game";

test("walks a new watchkeeper through the first job", async ({ page }) => {
  const health = watch(page);
  await open(page);
  const note = page.locator(".guide");
  await expect(note).toContainText("First watch 1/3");
  await walkTo(page, 34);
  await page.keyboard.press("KeyE");
  await page.keyboard.press("KeyT");
  await page.keyboard.press("Escape");
  await expect(note).toContainText("First watch 2/3");
  await page.keyboard.press("Escape");
  await page.locator('[data-id="b:skip-guide"]').click();
  await page.keyboard.press("Escape");
  await expect(note).toBeHidden();

  // A station that's been on watch before shows no note at all, not an empty one.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(1000);
  await page.reload();
  await ready(page);
  await expect(page.locator(".captions")).toContainText("Carrying on from your autosave.");
  await expect(note).toBeHidden();
  expect(health.errors).toEqual([]);
});

test.describe("with sound off and motion reduced", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("still says everything that matters", async ({ page }) => {
    const health = watch(page);
    await open(page);
    await page.keyboard.press("Escape");
    await page.locator('[data-id="b:settings"]').click();
    await page.locator('[data-id="s:sound"]').click();
    await expect(page.locator('[data-id="s:motion"] .value')).toHaveText("On");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(app(page)).toHaveAttribute("data-panel", "none");
    // The stale bay is called out in words, without a sound.
    await expect(page.locator(".status-line")).toContainText("Aft bay");
    await expect(page.locator(".captions")).toHaveAttribute("aria-live", "polite");
    expect(health.errors).toEqual([]);
  });
});
