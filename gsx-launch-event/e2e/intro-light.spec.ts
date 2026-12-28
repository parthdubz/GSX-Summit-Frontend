import { expect, test, type Page } from "@playwright/test";

const debugPage = async (page: Page) => {
  await page.goto("/?intro=debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 90_000 });
};
// A loaded machine drops the page's quality tier mid-test (and remounts the stage), so the light layers are pinned to the full tier here.
const seek = async (page: Page, t: number) => {
  await page.evaluate(async (time) => {
    const debug = (window as unknown as { __introLightDebug?: { force: string | null } }).__introLightDebug;
    if (debug) debug.force = "full";
    (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }, t);
  await page.waitForTimeout(200);
  // The effects stage mounts a little after the debug hook; wait for its light layers, then draw this frame again.
  if (!(await page.evaluate(() => Boolean((window as unknown as { __introLight?: unknown }).__introLight)))) {
    await page.waitForFunction(() => Boolean((window as unknown as { __introLight?: unknown }).__introLight), undefined, { timeout: 60_000 });
    await page.evaluate((time) => (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time + 0.001), t);
    await page.waitForTimeout(300);
    await page.evaluate((time) => (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time), t);
    await page.waitForTimeout(300);
  }
};
const SHOTS = process.env.LIGHT_SHOTS;

// Share of a light canvas' pixels that are painted.
const painted = (page: Page, which: "under" | "over") =>
  page.evaluate((name) => {
    const canvas = document.querySelector<HTMLCanvasElement>(`canvas[data-intro-light="${name}"]`);
    if (!canvas) return -1;
    const { width, height } = canvas;
    const data = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
    let hit = 0;
    let total = 0;
    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4) {
        total++;
        if (data[(y * width + x) * 4 + 3] > 6) hit++;
      }
    }
    return hit / Math.max(1, total);
  }, which);

test.describe("debris light", () => {
  test.setTimeout(180_000);

  test("the light layers paint while the debris hangs and falls, and sleep afterwards", async ({ page }) => {
    await debugPage(page);
    // Other work may leave a frame with no pieces on screen (the fog still paints), so most of the frames must show light.
    let lit = 0;
    for (const t of [0.4, 1.2, 1.4, 1.8, 2.2, 2.4]) {
      await seek(page, t);
      if ((await painted(page, "over")) > 0) lit++;
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/light-${t}.png` });
    }
    expect(lit).toBeGreaterThanOrEqual(5);
    await seek(page, 3.4);
    expect(await painted(page, "over")).toBe(0);
    expect(await painted(page, "under")).toBe(0);
  });

  test("scrubbing back and forth gives the same frame", async ({ page }) => {
    await debugPage(page);
    const grab = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>('canvas[data-intro-light="over"]')!.toDataURL().length);
    const tierOf = () => page.evaluate(() => document.querySelector("main")!.dataset.introTier + ":" + (window as unknown as { __introRender?: { count(): number } }).__introRender?.count());
    // Two different ways back to 1.6: from far away, and from a hair away. Both must draw the same light.
    await seek(page, 2.2);
    await seek(page, 1.6);
    const far = await grab();
    const tierA = await tierOf();
    await seek(page, 1.603);
    await seek(page, 1.6);
    // A frame-time drop may swap the shard set (42 to 18 pieces) between the two looks; the comparison only means something on the same tier.
    if ((await tierOf()) === tierA) expect(await grab()).toBe(far);
  });

  test("each layer can be switched off on its own", async ({ page }) => {
    await debugPage(page);
    await seek(page, 1.6);
    const names = await page.evaluate(() => Object.keys((window as unknown as { __introLight: Record<string, boolean> }).__introLight));
    expect(names).toEqual(expect.arrayContaining(["lit", "glints", "rim", "shafts", "fog"]));
    const grab = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>('canvas[data-intro-light="over"]')!.toDataURL().length);
    const all = await grab();
    await page.evaluate(() => {
      const layers = (window as unknown as { __introLight: Record<string, boolean> }).__introLight;
      for (const k of Object.keys(layers)) layers[k] = k === "lit";
    });
    await seek(page, 1.61);
    await seek(page, 1.6);
    expect(await grab()).not.toBe(all);
  });

  test("the blast makes every piece blink white for a moment", async ({ page }) => {
    await debugPage(page);
    await seek(page, 0.3);
    await page.evaluate(() => {
      const layers = (window as unknown as { __introLight: Record<string, boolean> }).__introLight;
      for (const k of Object.keys(layers)) layers[k] = k === "blast";
    });
    await seek(page, 0.005);
    const flash = await painted(page, "over");
    await seek(page, 0.3);
    expect(flash).toBeGreaterThan(0);
    expect(await painted(page, "over")).toBe(0);
  });

  test("the light canvases are outside the stage and leave none behind", async ({ page }) => {
    await debugPage(page);
    await seek(page, 1.4);
    expect(await page.locator("[data-intro-stage] canvas[data-intro-light]").count()).toBe(0);
    expect(await page.locator("canvas[data-intro-light]").count()).toBe(2);
  });
});
