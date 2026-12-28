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
// The machine may be busy enough for the intro's quality guard to drop a tier; judge the full look.
const full = (page: Page) => page.evaluate(() => (window as unknown as { __introRender: { setTier: (t: string) => void } }).__introRender.setTier("full"));
const SHOTS = process.env.DEBRIS_SHOTS;

// Number of distinct colours (4 bits per channel) among the painted pixels of both debris canvases, and the painted share.
const colours = (page: Page) =>
  page.evaluate(() => {
    const seen = new Set<number>();
    let hit = 0;
    let total = 0;
    for (const name of ["back", "front"]) {
      const canvas = document.querySelector<HTMLCanvasElement>(`canvas[data-intro-canvas="${name}"]`)!;
      const { width, height } = canvas;
      const data = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
      for (let y = 0; y < height; y += 3) {
        for (let x = 0; x < width; x += 3) {
          const k = (y * width + x) * 4;
          total++;
          if (data[k + 3] > 40) {
            hit++;
            seen.add(((data[k] >> 4) << 8) | ((data[k + 1] >> 4) << 4) | (data[k + 2] >> 4));
          }
        }
      }
    }
    return { colours: seen.size, share: hit / Math.max(1, total) };
  });

test.describe("debris look", () => {
  test.setTimeout(180_000);

  test("pieces are textured, not flat: many colours while they hang", async ({ page }) => {
    await debugPage(page);
    await full(page);
    for (const t of [0.6, 1.0, 1.4]) {
      await seek(page, t);
      // The ticker repaints on its own schedule on a busy machine: wait for the pieces to show.
      await expect.poll(async () => (await colours(page)).share, { timeout: 8000 }).toBeGreaterThan(0.001);
      expect((await colours(page)).colours).toBeGreaterThan(24);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/render-${t}.png` });
    }
  });

  test("no two sprites have the same pixels", async ({ page }) => {
    await debugPage(page);
    const hashes = await page.evaluate(() => (window as unknown as { __introRender: { hashes: () => number[] } }).__introRender.hashes());
    expect(hashes.length).toBeGreaterThan(10);
    expect(new Set(hashes).size).toBe(hashes.length);
  });
});
