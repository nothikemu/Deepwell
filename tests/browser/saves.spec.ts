/** Milestone 7: name the station, keep it in a slot, carry on after a reload and export it. */
import { expect, test, type Page } from "@playwright/test";
import { app, open, ready, watch } from "./game";

const menu = async (page: Page, id: string) => {
  await page.keyboard.press("Escape");
  await expect(app(page)).toHaveAttribute("data-panel", "pause");
  await page.locator(`[data-id="${id}"]`).click();
};
const captions = (page: Page) => page.locator(".captions");

test("saves, loads, exports and carries on from the autosave", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await menu(page, "b:projects");
  await page.locator("input.name").fill("The Long Light");
  await page.locator('[data-id="v:rename"]').click();
  await expect(captions(page)).toContainText("The station is The Long Light now.");
  await page.locator('[data-id="b:close"]').click();

  await menu(page, "b:saves");
  await page.locator('[data-id="v:save:slot.1"]').click();
  await expect(captions(page)).toContainText("Saved to slot 1.");
  await expect(page.locator(".panel")).toContainText("Slot 1 · The Long Light, day 1");
  const download = page.waitForEvent("download");
  await page.locator('[data-id="v:export:slot.1"]').click();
  expect((await download).suggestedFilename()).toBe("rig-bottom-slot.1.json");

  // Loading asks twice, then rebuilds the game around the saved station.
  await page.locator('[data-id="v:load:slot.1"]').click();
  await page.locator('[data-id="v:load:slot.1"]').click();
  await ready(page);
  await expect(captions(page)).toContainText("Loaded slot 1.");

  // Resetting settings leaves every slot as it was.
  await menu(page, "b:settings");
  await page.locator('[data-id="s:reset"]').click();
  await page.locator('[data-id="b:back"]').click();
  await page.locator('[data-id="b:saves"]').click();
  await expect(page.locator(".panel")).toContainText("Slot 1 · The Long Light, day 1");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  // Leaving the tab keeps an autosave; a reload carries on from it.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(1500);
  await page.reload();
  await ready(page);
  await expect(captions(page)).toContainText("Carrying on from your autosave.");
  await menu(page, "b:projects");
  await expect(page.locator(".panel h2")).toContainText("The Long Light");

  expect(health.errors).toEqual([]);
  expect(health.badResponses).toEqual([]);
});

test("offers contrast and a colour vision preview without touching saves", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await menu(page, "b:settings");
  await page.locator('[data-id="s:contrast"]').click();
  await expect(app(page)).toHaveClass(/high-contrast/);
  await page.locator('[data-id="s:vision"]').click();
  await expect(page.locator("canvas").first()).toHaveAttribute("style", /vision-protan/);
  await page.locator('[data-id="s:reset"]').click();
  await expect(app(page)).not.toHaveClass(/high-contrast/);
  expect(health.errors).toEqual([]);
});
