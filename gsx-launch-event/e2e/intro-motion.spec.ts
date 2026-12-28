import { expect, test, type Page } from "@playwright/test";

// These checks read the live motion state (`window.__introMotion`, debug only) rather than pixels, so they hold while other work reloads the page under them. MOTION_SHOTS=<dir> also saves screenshots.
type Motion = {
  time: () => number;
  count: () => number;
  flags: () => number[];
  pose: (i: number) => { x: number; y: number; r: number; q: number; fx: number; fy: number; face: number; scale: number; alive: boolean } | null;
  bumps: () => number[];
  dim: () => number;
  whoosh: () => number[];
};

const debugPage = async (page: Page) => {
  await page.goto("/?intro=debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown; __introMotion?: unknown }).__intro && (window as unknown as { __introMotion?: unknown }).__introMotion), undefined, { timeout: 90_000 });
};
const seek = async (page: Page, t: number) => {
  await page.evaluate(async (time) => {
    (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }, t);
  await page.waitForTimeout(150);
};
// Every piece's pose after the last frame was drawn.
const poses = (page: Page) =>
  page.evaluate(() => {
    const m = (window as unknown as { __introMotion: Motion }).__introMotion;
    return Array.from({ length: m.count() }, (_, i) => m.pose(i));
  });
const call = <K extends keyof Motion>(page: Page, name: K) => page.evaluate((n) => (window as unknown as { __introMotion: Record<string, () => unknown> }).__introMotion[n](), name) as Promise<ReturnType<Motion[K]>>;
const SHOTS = process.env.MOTION_SHOTS;

test.describe("debris motion", () => {
  test.setTimeout(180_000);

  test("the exploded wheel hangs nearly still between 1.1 s and 1.28 s", async ({ page }) => {
    await debugPage(page);
    await seek(page, 1.1);
    const a = await poses(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/motion-1.1.png` });
    await seek(page, 1.28);
    const b = await poses(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/motion-1.28.png` });
    const flags = await call(page, "flags");
    let moved = 0;
    a.forEach((p, i) => {
      if (!p || !b[i] || flags[i] & 16) return;
      expect(p.q).toBe(0);
      expect(b[i]!.q).toBe(0);
      moved = Math.max(moved, Math.hypot(p.x - b[i]!.x, p.y - b[i]!.y));
    });
    expect(moved).toBeLessThan(40);
  });

  test("pieces tumble in 3D: some are foreshortened while they hang", async ({ page }) => {
    await debugPage(page);
    await seek(page, 1.15);
    const p = (await poses(page)).filter(Boolean);
    expect(p.filter((q) => q!.fx < 0.8 || q!.fy < 0.8).length).toBeGreaterThan(5);
    expect(p.every((q) => q!.fx >= 0.1 && q!.fy >= 0.1)).toBe(true);
  });

  test("out-of-focus pieces whoosh past during the entry, and one hero crosses the centre at about 1 s", async ({ page }) => {
    await debugPage(page);
    await seek(page, 0.62);
    expect((await call(page, "whoosh")).length).toBeGreaterThan(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/motion-0.62.png` });
    await seek(page, 1.0);
    const flags = await call(page, "flags");
    const fly = flags.findIndex((f) => f & 16);
    expect(fly).toBeGreaterThanOrEqual(0);
    const hero = (await poses(page))[fly]!;
    expect(Math.hypot(hero.x, hero.y)).toBeLessThan(220);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/motion-1.0.png` });
  });

  test("bumps happen during the pull, and the last piece comes with the rest dimmed", async ({ page }) => {
    await debugPage(page);
    await seek(page, 1.8);
    const bumps = await call(page, "bumps");
    expect(bumps.length).toBeGreaterThan(0);
    expect(bumps.every((t) => t >= 1.3 && t <= 2.1)).toBe(true);
    expect(await call(page, "dim")).toBe(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/motion-1.8.png` });
    await seek(page, 2.2);
    expect(await call(page, "dim")).toBeCloseTo(0.2, 3);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/motion-2.2.png` });
    await seek(page, 2.4);
    expect(await call(page, "dim")).toBe(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/motion-2.4.png` });
  });

  test("a scrub back and forth gives the same poses", async ({ page }) => {
    await debugPage(page);
    await seek(page, 1.7);
    const first = await poses(page);
    await seek(page, 2.2);
    await seek(page, 0.4);
    await seek(page, 1.7);
    const second = await poses(page);
    expect(second).toEqual(first);
  });
});
