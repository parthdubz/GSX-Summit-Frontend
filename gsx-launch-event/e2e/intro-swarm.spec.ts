import { expect, test, type Page } from "@playwright/test";

const debugPage = async (page: Page) => {
  await page.goto("/?intro=debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 90_000 });
};
const seek = async (page: Page, t: number) => {
  await page.evaluate(async (time) => {
    (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }, t);
  await page.waitForTimeout(200);
};
const SHOTS = process.env.SWARM_SHOTS;

const painted = (page: Page, which: "swarm-back" | "swarm-front") =>
  page.evaluate((name) => {
    const canvas = document.querySelector<HTMLCanvasElement>(`canvas[data-intro-canvas="${name}"]`)!;
    const { width, height } = canvas;
    const data = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
    let hit = 0;
    let total = 0;
    for (let y = 0; y < height; y += 3) {
      for (let x = 0; x < width; x += 3) {
        total++;
        if (data[(y * width + x) * 4 + 3] > 8) hit++;
      }
    }
    return hit / Math.max(1, total);
  }, which);

test.describe("swarm", () => {
  test.setTimeout(180_000);

  test("the swarm owns two canvases and paints extra pieces, dust and tears", async ({ page }) => {
    await debugPage(page);
    await seek(page, 1.6);
    await expect(page.locator('canvas[data-intro-canvas="swarm-back"]')).toHaveCount(1);
    await expect(page.locator('canvas[data-intro-canvas="swarm-front"]')).toHaveCount(1);
    const [back, front] = [await painted(page, "swarm-back"), await painted(page, "swarm-front")];
    expect(back + front).toBeGreaterThan(0.0005);
    const info = await page.locator('canvas[data-intro-canvas="swarm-front"]').getAttribute("data-swarm");
    const [extras, pieces] = (info ?? "0|0|0").split("|").map(Number);
    // The extras bring the total to 120 / 60 / 24 depending on the tier the page settled on.
    expect(extras).toBeGreaterThanOrEqual(16);
    expect(pieces).toBeGreaterThan(0);
    if (SHOTS) for (const t of [0.4, 1.0, 1.4, 1.8, 2.2, 2.4]) {
      await seek(page, t);
      await page.screenshot({ path: `${SHOTS}/swarm-${t}.png` });
    }
  });

  test("is the same frame scrubbed forward or backward", async ({ page }) => {
    await debugPage(page);
    const grab = () => page.evaluate(() => ["swarm-back", "swarm-front"].map((n) => document.querySelector<HTMLCanvasElement>(`canvas[data-intro-canvas="${n}"]`)!.toDataURL().length).join(","));
    await seek(page, 2.2);
    await page.waitForTimeout(1500);
    await seek(page, 1.0);
    await seek(page, 1.7);
    const a = await grab();
    await seek(page, 2.2);
    await seek(page, 1.0);
    await seek(page, 1.7);
    expect(await grab()).toBe(a);
  });

  test("sleeps after the charge phase and leaves nothing painted", async ({ page }) => {
    await debugPage(page);
    await seek(page, 3.6);
    expect(await painted(page, "swarm-back")).toBe(0);
    expect(await painted(page, "swarm-front")).toBe(0);
  });
});
