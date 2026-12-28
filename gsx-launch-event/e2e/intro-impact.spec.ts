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
const SHOTS = process.env.IMPACT_SHOTS;
// The frame monitor may lower the tier on a loaded machine; the minimal tier paints nothing here by design.
const tierOf = (page: Page) => page.evaluate(() => document.querySelector("main")!.dataset.introTier);

// Share of the impact canvas that is painted, and a cheap fingerprint of its pixels.
const impact = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-intro-canvas="impact"]')!;
    const { width, height } = canvas;
    const data = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
    let hit = 0;
    let total = 0;
    let sum = 0;
    for (let y = 0; y < height; y += 3) {
      for (let x = 0; x < width; x += 3) {
        total++;
        const i = (y * width + x) * 4;
        if (data[i + 3] > 8) hit++;
        sum = (sum * 31 + data[i] + data[i + 1] * 3 + data[i + 3] * 7) % 1000003;
      }
    }
    return { share: hit / Math.max(1, total), sum };
  });
const rotate = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>("main [data-wheel-frame]")).map((el) => el.style.rotate).join("|"));

test.describe("wheel impact", () => {
  test.setTimeout(180_000);

  test("the landing layer paints while pieces land and is empty before and after", async ({ page }) => {
    await debugPage(page);
    await seek(page, 0.4);
    expect((await impact(page)).share).toBe(0);
    for (const t of [1.4, 1.8, 2.0, 2.32]) {
      await seek(page, t);
      // The dev server is shared and slow: give the ticker a few seconds to draw.
      await expect.poll(async () => ((await tierOf(page)) === "minimal" ? 1 : (await impact(page)).share), { timeout: 10_000 }).toBeGreaterThan(0.0003);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/impact-${t}.png` });
    }
    await seek(page, 3.5);
    await expect.poll(async () => (await impact(page)).share, { timeout: 10_000 }).toBe(0);
  });

  test("the same time gives the same frame after scrubbing away and back", async ({ page }) => {
    await debugPage(page);
    // The first seek after load can still be settling the camera, so compare two returns.
    await seek(page, 1.9);
    await seek(page, 2.6);
    await seek(page, 1.9);
    const a = await impact(page);
    const tierA = await tierOf(page);
    await seek(page, 1.2);
    await seek(page, 2.6);
    await seek(page, 1.9);
    const b = await impact(page);
    // Only meaningful on the same tier.
    if ((await tierOf(page)) === tierA) expect(b.sum).toBe(a.sum);
  });

  test("the wheel turns a hair while pieces attach and rests afterwards", async ({ page }) => {
    await debugPage(page);
    await seek(page, 1.0);
    expect(await rotate(page)).not.toContain("calc");
    await seek(page, 2.2);
    if ((await tierOf(page)) === "full") expect(await rotate(page)).toContain("calc");
    await seek(page, 3.4);
    expect(await rotate(page)).not.toContain("calc");
  });
});
