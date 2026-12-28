import { expect, test, type Page } from "@playwright/test";

const debugPage = async (page: Page) => {
  await page.goto("/?intro=debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 90_000 });
};
// The dev server is shared with other work, so give each frame a little longer than three animation frames.
const seek = async (page: Page, t: number) => {
  await page.evaluate(async (time) => {
    (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }, t);
  await page.waitForTimeout(200);
};
const SHOTS = process.env.DEBRIS_SHOTS;

// Share of a canvas' pixels that are painted.
const painted = (page: Page, which: "back" | "front") =>
  page.evaluate((name) => {
    const canvas = document.querySelector<HTMLCanvasElement>(`canvas[data-intro-canvas="${name}"]`)!;
    const { width, height } = canvas;
    const data = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
    let hit = 0;
    let total = 0;
    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4) {
        total++;
        if (data[(y * width + x) * 4 + 3] > 8) hit++;
      }
    }
    return hit / Math.max(1, total);
  }, which);

test.describe("debris", () => {
  test.setTimeout(180_000);

  test("broken pieces are painted on both canvases while they hang and fall", async ({ page }) => {
    await debugPage(page);
    for (const t of [0.6, 1.2, 1.8, 2.2]) {
      await seek(page, t);
      expect((await painted(page, "front")) + (await painted(page, "back"))).toBeGreaterThan(0.001);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/debris-${t}.png` });
    }
  });

  test("the wheel recoils when the last fragment lands and rests afterwards", async ({ page }) => {
    await debugPage(page);
    const recoil = () => page.evaluate(() => document.querySelector("main")!.style.getPropertyValue("--debris-rx") + "|" + document.querySelector("main")!.style.getPropertyValue("--debris-ry"));
    await seek(page, 1.2);
    expect(await recoil()).toBe("|");
    await seek(page, 2.3 + 0.02);
    const during = await recoil();
    expect(during).not.toBe("|");
    await seek(page, 2.9);
    expect(await recoil()).toBe("|");
  });

  test("the core glow steps up as fragments attach", async ({ page }) => {
    await debugPage(page);
    const nudge = () => page.evaluate(() => getComputedStyle(document.querySelector("main")!).getPropertyValue("--fx-nudge"));
    await seek(page, 1.3);
    const early = Number(await nudge()) || 0;
    await seek(page, 2.2);
    const late = Number(await nudge()) || 0;
    expect(late).toBeGreaterThan(early + 0.05);
  });

  test("is the same frame whether scrubbed forward or backward", async ({ page }) => {
    await debugPage(page);
    const grab = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>('canvas[data-intro-canvas="front"]')!.toDataURL().length);
    // Warm up first: the first frames after load still carry the opening's own overlay.
    await seek(page, 2.2);
    await page.waitForTimeout(2000);
    // The props' sprites are first drawn in the hang and the pull, and Chrome's canvas settles after its first few draws of a sprite (poses are identical from the first pass; only a handful of anti-aliased pixels on the violet bolts change). Two warm-up passes through the hang bring it to rest; the comparison below is still between a forward and a backward scrub.
    for (let pass = 0; pass < 2; pass++) {
      await seek(page, 1.0);
      await seek(page, 1.7);
      await seek(page, 2.2);
    }
    await seek(page, 1.0);
    await seek(page, 1.7);
    const a = await grab();
    await seek(page, 2.2);
    await seek(page, 1.0);
    await seek(page, 1.7);
    expect(await grab()).toBe(a);
  });
});
