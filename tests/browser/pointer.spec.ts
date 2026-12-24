/** The mouse-only path: click a fixture, pick up and place, right click to split, double click. */
import { expect, test } from "@playwright/test";
import { app, label, open, walkTo, watch } from "./game";

test("a pointer can open the crate, move, split and quick transfer", async ({ page }) => {
  const health = watch(page);
  await open(page);
  await walkTo(page, 34);
  await expect(page.locator(".prompt")).toContainText("Open the supply crate");
  // The camera keeps the figure near the middle; sweep just around it until the crate opens.
  // Someone walking past can be standing in front of it: close them and click again.
  const canvas = page.locator("canvas");
  const box = (await canvas.boundingBox())!;
  await expect(async () => {
    for (let dx = -16; dx <= 48; dx += 8) {
      const open = await app(page).getAttribute("data-panel");
      if (open === "crate") break;
      if (open !== "none") await page.keyboard.press("Escape");
      await canvas.click({ position: { x: box.width / 2 + dx, y: box.height * 0.6 } });
      await page.waitForTimeout(150);
    }
    await expect(app(page)).toHaveAttribute("data-panel", "crate", { timeout: 2000 });
  }).toPass({ timeout: 60_000 });

  // Pick up copper and place it in the fourth pack slot.
  await page.locator('[data-id="c:crate:1"]').click();
  await page.locator('[data-id="p:pack:3"]').click();
  expect(await label(page, "p:pack:3")).toBe("Copper Strand, 3");

  // Double click moves a stack across.
  await page.locator('[data-id="c:crate:2"]').dblclick();
  expect(await label(page, "p:pack:1")).toBe("Linen Patch, 2");

  // Right click splits without dragging.
  await page.locator('[data-id="c:crate:0"]').click({ button: "right" });
  await page.locator('[data-id="b:plus"]').click();
  await page.locator('[data-id="b:confirm"]').click();
  expect(await label(page, "c:crate:0")).toBe("Plate Offcut, 2");
  expect(await label(page, "c:crate:1")).toBe("Plate Offcut, 4");

  await page.locator('[data-id="b:close"]').click();
  await expect(app(page)).toHaveAttribute("data-panel", "none");
  expect(health.errors).toEqual([]);
});
