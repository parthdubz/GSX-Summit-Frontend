import { expect, test } from "@playwright/test";

const phase = (page: import("@playwright/test").Page) => page.locator("main");

test("the page is untouched unless the intro is switched on", async ({ page }) => {
  await page.goto("/");
  await expect(phase(page)).toHaveAttribute("data-intro-phase", "live");
  await expect(page.locator("[data-intro-stage]")).toHaveCount(0);
  await expect(phase(page)).toHaveAttribute("data-ready", "");
});

test("any key skips the intro and hands over to the live page", async ({ page }) => {
  await page.goto("/?intro=on");
  await expect(page.locator("[data-intro-stage]")).toBeVisible();
  await expect(phase(page)).toHaveAttribute("data-intro-phase", "intro");
  await page.keyboard.press("Space");
  await expect(phase(page)).toHaveAttribute("data-intro-phase", "live");
  await expect(page.locator("[data-intro-stage]")).toHaveCount(0);
  await expect(page.locator("button[aria-label='Overview']")).toBeVisible();
});

test("the key that skips does not also turn the wheel", async ({ page }) => {
  await page.goto("/?intro=on");
  await expect(page.locator("[data-intro-stage]")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(phase(page)).toHaveAttribute("data-intro-phase", "live");
  await expect(page.locator('p[role="status"]')).not.toContainText("Arena");
});

test("clicking skips", async ({ page }) => {
  await page.goto("/?intro=on");
  await page.locator("[data-intro-stage]").click({ position: { x: 200, y: 300 } });
  await expect(phase(page)).toHaveAttribute("data-intro-phase", "live");
});

test("a deep link skips the intro", async ({ page }) => {
  await page.goto("/?intro=on#events");
  await expect(phase(page)).toHaveAttribute("data-intro-phase", "live");
  await expect(page.locator("[data-intro-stage]")).toHaveCount(0);
});

test("it plays once per session, then a reload goes straight to the page", async ({ page }) => {
  await page.goto("/?intro=on");
  await expect(page.locator("[data-intro-stage]")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(phase(page)).toHaveAttribute("data-intro-phase", "live");
  await page.reload();
  await expect(phase(page)).toHaveAttribute("data-intro-phase", "live");
  await expect(page.locator("[data-intro-stage]")).toHaveCount(0);
});

test("left alone it finishes by itself within the watchdog window", async ({ page }) => {
  await page.goto("/?intro=on");
  await expect(phase(page)).toHaveAttribute("data-intro-phase", "intro");
  await expect(phase(page)).toHaveAttribute("data-intro-phase", "live", { timeout: 30_000 });
  await expect(phase(page)).toHaveAttribute("data-ready", "");
});

test("reduced motion gets the short fade, not the full intro", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/?intro=on");
  await expect(phase(page)).toHaveAttribute("data-intro-phase", "live", { timeout: 2500 });
  await context.close();
});

test("the real wheel plays the intro: centred, parts pulled in, handed off to the live wheel at its rest position", async ({ page, browser }) => {
  const box = () =>
    page.getByTestId("wheel-mech").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
    });
  await page.goto("/?intro=on");
  await expect(page.locator("[data-intro-stage]")).toBeVisible();
  await expect(page.locator("main")).toHaveAttribute("style", /--intro-ready/);
  const early = await box();
  const viewport = page.viewportSize()!;
  expect(Math.abs(early.x - viewport.width / 2)).toBeLessThan(6);
  expect(Math.abs(early.y - viewport.height / 2)).toBeLessThan(6);
  // The opening starts with the wheel assembled (a point, a spin); the blast about 3.3 s in throws the parts apart.
  await expect
    .poll(() => page.locator("[data-wm-plate]").first().evaluate((el) => Number.parseFloat(getComputedStyle(el).getPropertyValue("--p") || "1")), { timeout: 12_000 })
    .toBeLessThan(1);
  await expect(page.locator("main")).toHaveAttribute("data-intro-phase", "live", { timeout: 30_000 });
  await expect(page.locator("[data-intro-stage]")).toHaveCount(0);
  await expect(page.getByTestId("wheel-mech")).toBeVisible();
  await page.waitForTimeout(700);
  const landed = await box();

  const fresh = await (await browser.newContext()).newPage();
  await fresh.goto("/");
  await expect(fresh.locator("main")).toHaveAttribute("data-ready", "");
  await fresh.waitForTimeout(1500);
  const rest = await fresh.getByTestId("wheel-mech").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
  });
  await fresh.context().close();
  expect(Math.abs(landed.x - rest.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(landed.y - rest.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(landed.w - rest.w)).toBeLessThanOrEqual(1);
});


