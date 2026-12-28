import { expect, test, type Page } from "@playwright/test";

const debugPage = async (page: Page) => {
  await page.goto("/?intro=debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 90_000 });
  await page.waitForTimeout(1300);
};
const seek = (page: Page, t: number) =>
  page.evaluate(async (time) => {
    (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }, t);
// Opacity of every element the finale makes inside the stage (they carry will-change: transform, opacity), largest first.
const layers = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-intro-stage] > div[aria-hidden]")].filter((el) => el.style.willChange).map((el) => Number(el.style.opacity || getComputedStyle(el).opacity)).sort((a, b) => b - a));
const dashOffsets = (page: Page) => page.evaluate(() => [...document.querySelectorAll<SVGPathElement>("#content ~ b.brackets svg path")].map((p) => Number(p.style.strokeDashoffset)));

test.describe.configure({ timeout: 120_000 });

test("the four panel corners draw themselves by stroke-dash within 450 ms of real time", async ({ page }) => {
  await debugPage(page);
  await seek(page, 4.3);
  expect(await dashOffsets(page)).toEqual([100, 100, 100, 100]);
  await seek(page, 4.5);
  const mid = await dashOffsets(page);
  expect(mid[0]).toBeLessThan(100);
  expect(mid[0]).toBeLessThan(mid[3]);
  expect(mid.some((v) => v > 0)).toBe(true);
  await seek(page, 4.7);
  expect(await dashOffsets(page)).toEqual([0, 0, 0, 0]);
  // While drawing, the CSS corners are replaced by the strokes.
  expect(await page.locator("#content ~ b.brackets").evaluate((el) => (el as HTMLElement).style.background)).toContain("none");
});

test("a thin ring leaves the wheel as it lands, once", async ({ page }) => {
  await debugPage(page);
  const ring = page.locator("[data-intro-stage] > div[style*='border: 1.5px']");
  await seek(page, 4.3);
  expect(await ring.count()).toBe(0);
  await seek(page, 4.56);
  expect(Number(await ring.first().evaluate((el) => (el as HTMLElement).style.opacity))).toBeGreaterThan(0.3);
  await seek(page, 5.3);
  expect(Number(await ring.first().evaluate((el) => (el as HTMLElement).style.opacity))).toBe(0);
});

test("the comet trail and the mirror exist only during the flight; both are gone before the title lands", async ({ page }) => {
  await debugPage(page);
  await seek(page, 3.3);
  expect((await layers(page)).filter((o) => o > 0.02)).toHaveLength(0);
  await seek(page, 3.95);
  // Comet, mirror and floor line, besides the stars' copy.
  expect((await layers(page)).filter((o) => o > 0.02).length).toBeGreaterThanOrEqual(3);
  await seek(page, 5.4);
  expect((await layers(page)).filter((o) => o > 0.02)).toHaveLength(0);
});

test("the shock rings push the stars: a copy of them shows in a band behind each ring, then goes", async ({ page }) => {
  await debugPage(page);
  await seek(page, 3.1);
  expect(await page.locator("[data-intro-stage] > div[style*='mask-image']").count()).toBe(0);
  await seek(page, 3.7);
  const copy = page.locator("[data-intro-stage] > div[style*='mask-image']").first();
  expect(Number(await copy.evaluate((el) => (el as HTMLElement).style.opacity))).toBeGreaterThan(0.5);
  expect(await copy.evaluate((el) => (el as HTMLElement).style.maskImage.split("radial-gradient").length - 1)).toBeGreaterThanOrEqual(2);
  await seek(page, 4.6);
  expect(Number(await copy.evaluate((el) => (el as HTMLElement).style.opacity))).toBe(0);
});

test("the calm: nothing new for 700 ms, then the button's glow ping; the hairline's dot bursts into 8 sparks", async ({ page }) => {
  await debugPage(page);
  const ping = () => page.locator("main").evaluate((el) => Number(el.style.getPropertyValue("--intro-ping")));
  await seek(page, 5.8);
  expect(await page.locator("#content .stagger > button").evaluate((el) => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.99);
  expect(await ping()).toBe(0);
  await seek(page, 6.05);
  expect(await ping()).toBe(0);
  await seek(page, 6.25);
  expect(await ping()).toBeGreaterThan(0.5);
  await seek(page, 6.39);
  expect(await ping()).toBeLessThan(0.15);

  await seek(page, 6.0);
  const dot = page.locator("[data-intro-hair-dot]");
  expect(await dot.evaluate((el) => Number((el as HTMLElement).style.left.replace("%", "")))).toBeGreaterThan(90);
  expect(await dot.evaluate((el) => (el as HTMLElement).style.opacity)).toBe("1");
  await seek(page, 6.17);
  expect(await dot.evaluate((el) => (el as HTMLElement).style.opacity)).toBe("0");
  const sparks = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-intro-stage] > div[aria-hidden]")].filter((el) => el.style.width === "8px" && Number(el.style.opacity) > 0.3).length);
  expect(sparks).toBe(8);
  await seek(page, 6.39);
  const left = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-intro-stage] > div[aria-hidden]")].filter((el) => el.style.width === "8px" && Number(el.style.opacity) > 0.05).length);
  expect(left).toBe(0);
});

test("the finished intro still lands focus on the wheel, not on the button", async ({ page }) => {
  await page.goto("/?intro=on");
  await expect(page.locator("main")).toHaveAttribute("data-intro-phase", "live", { timeout: 60_000 });
  await expect(page.locator('[role="group"][aria-label="Section wheel"]')).toBeFocused();
  await expect(page.getByRole("button", { name: /Enter the system/ })).not.toBeFocused();
  // Nothing of the finale is left behind: the corners are the page's own again and the stage is gone.
  expect(await page.locator("[data-intro-stage]").count()).toBe(0);
  expect(await page.locator("#content ~ b.brackets").evaluate((el) => (el as HTMLElement).style.background)).toBe("");
});
