import { expect, test, type Page } from "@playwright/test";

// Opening details (items 2 to 5, 9 to 12, 14, 15). Debug seek takes main-timeline seconds; -2 to 0 is the opening.
const debugPage = async (page: Page) => {
  await page.goto("/?intro=debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 90_000 });
};
const seek = (page: Page, t: number) =>
  page.evaluate(async (time) => {
    (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }, t);
const vars = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector("main")!;
    const read = (name: string) => main.style.getPropertyValue(name);
    const spark = Array.from(document.querySelectorAll<HTMLElement>("[data-open-sparks] > i")).filter((el) => Number(el.style.opacity) > 0).length;
    return { tier: main.dataset.introTier ?? "full", vig: read("--op-vig"), dust: read("--op-dust"), streak: read("--op-streak"), ghost: read("--op-ghost"), bolt: read("--op-bolt"), heat: read("--op-heat"), led0: read("--op-led0"), dotg: read("--op-dot-g"), spark, k: read("--intro-k") };
  });

test.setTimeout(180_000);

test("the opening's elements exist: one named element per item", async ({ page }) => {
  await debugPage(page);
  await seek(page, -1.9);
  for (const name of ["data-open-vignette", "data-open-dust", "data-open-streak", "data-open-ghost", "data-open-sparks"]) expect(await page.locator(`[${name}]`).count(), name).toBe(1);
  expect(await page.locator("[data-open-dust] > i").count()).toBe(12);
});

test("the point beats, dust pulls in, the streak shows once, then everything is neutral after the opening", async ({ page }) => {
  await debugPage(page);
  const glow = async (t: number) => {
    await seek(page, t);
    return Number((await vars(page)).dotg);
  };
  // The first beat peak is at 0.14 authoring seconds (about 0.28 real seconds in); at rest the glow is 1.
  const samples: number[] = [];
  for (const t of [-1.99, -1.93, -1.9, -1.87, -1.8, -1.75, -1.7, -1.65, -1.6]) samples.push(await glow(t));
  expect(Math.max(...samples)).toBeGreaterThan(1.5);
  expect(Math.min(...samples)).toBeLessThan(1.05);
  await seek(page, -1.9);
  const early = await vars(page);
  if (early.tier !== "minimal") expect(Number(early.dust)).toBeGreaterThan(0.1);
  await seek(page, -1.4);
  const late = await vars(page);
  if (late.tier !== "minimal") expect(Number(late.dust)).toBe(1);
  // Past the opening every detail is released.
  await seek(page, 0.5);
  const after = await vars(page);
  expect(after.vig).toBe("0.000");
  expect(after.ghost).toBe("0.000");
  expect(after.spark).toBe(0);
  await seek(page, -1.0);
  const spin = await vars(page);
  await seek(page, 1.0);
  await seek(page, -1.0);
  expect(await vars(page)).toEqual(spin);
});

test("the spin: ghost, wagon-wheel guard, heat, push-in and sparks follow the speed", async ({ page }) => {
  await debugPage(page);
  await seek(page, -1.2);
  const mid = await vars(page);
  await seek(page, -0.45);
  const fast = await vars(page);
  if (fast.tier === "minimal") return;
  expect(Number(fast.heat)).toBeGreaterThan(Number(mid.heat));
  expect(Number(fast.bolt)).toBeLessThan(0.5);
  expect(Number(mid.bolt)).toBeGreaterThan(0.99);
  expect(Number(fast.k)).toBeGreaterThan(Number(mid.k) * 0.99);
  if (fast.tier === "full") {
    expect(Number(fast.ghost)).toBeGreaterThan(0.1);
    expect(Number(fast.ghost)).toBeLessThanOrEqual(0.2);
    expect(fast.spark).toBeGreaterThan(3);
  } else {
    expect(Number(fast.ghost)).toBe(0);
    expect(fast.spark).toBe(0);
  }
  // The LED arcs are lit by the spin (the opacity is read from the page's own style).
  const led = await page.evaluate(() => getComputedStyle(document.querySelector("[data-wm-led] > path")!).opacity);
  expect(Number(led)).toBeGreaterThan(0);
});
