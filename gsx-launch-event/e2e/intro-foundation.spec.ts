import { expect, test, type Page } from "@playwright/test";

const main = (page: Page) => page.locator("main");

// Decodes a PNG in the browser and returns its mean brightness (0 to 255) and the brightest channel value seen on a sampled grid.
async function brightness(page: Page, png: Buffer) {
  const probe = await page.context().newPage();
  const result = await probe.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    let sum = 0;
    let max = 0;
    let n = 0;
    for (let i = 0; i < data.length; i += 4 * 97) {
      const v = Math.max(data[i], data[i + 1], data[i + 2]);
      sum += v;
      max = Math.max(max, v);
      n++;
    }
    return { mean: sum / n, max };
  }, png.toString("base64"));
  await probe.close();
  return result;
}

test("the first paint is black while the scripts are still loading, and never the live page", async ({ page }) => {
  await page.route("**/_next/static/**/*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto("/?intro=on", { waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).toHaveAttribute("data-intro", "boot");
  const shot = await page.screenshot();
  const { mean, max } = await brightness(page, shot);
  expect(max).toBeLessThan(8);
  expect(mean).toBeLessThan(2);
});

test("no frame ever shows the live page or the wheel at its resting spot before the stage owns the screen", async ({ page }) => {
  await page.addInitScript(() => {
    const bad: string[] = [];
    (window as unknown as { __bad: string[] }).__bad = bad;
    const sample = () => {
      const covered = document.documentElement.hasAttribute("data-intro");
      const m = document.querySelector("main");
      const phase = m?.getAttribute("data-intro-phase");
      const frames = [...document.querySelectorAll<HTMLElement>("[data-wheel-frame]")];
      const wheelShown = frames.some((f) => Number(getComputedStyle(f).opacity) > 0.01);
      const ready = m?.style.getPropertyValue("--intro-ready") === "1";
      if (!covered && phase !== "intro") bad.push(`uncovered in phase ${phase}`);
      if (phase === "intro" && wheelShown && !ready) bad.push("wheel visible before ready");
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.goto("/?intro=on");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "intro");
  await page.waitForTimeout(800);
  const early = await page.evaluate(() => (window as unknown as { __bad: string[] }).__bad);
  // Frames before the page content exists (no <main> yet) are the browser's own blank document, not the live page.
  expect(early.filter((entry) => !entry.includes("phase undefined"))).toEqual([]);
});

test("the wheel is hidden until the camera is applied, then it is already centred", async ({ page }) => {
  await page.goto("/?intro=debug");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "intro");
  await expect(main(page)).toHaveCSS("--intro-ready", "1");
  await page.evaluate(() => (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(0.5));
  const box = await page.locator('[data-wheel-frame="front"]').boundingBox();
  expect(box).not.toBeNull();
  const centre = box!.x + box!.width / 2;
  const viewport = page.viewportSize()!;
  expect(Math.abs(centre - viewport.width / 2)).toBeLessThan(viewport.width * 0.08);
});

test("page, beam and buttons stay hidden during the intro and the page cannot scroll", async ({ page }) => {
  await page.goto("/?intro=on");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "intro");
  await expect(page.locator("html")).toHaveAttribute("data-intro", "play");
  await expect(page.locator("html")).toHaveCSS("overflow", "hidden");
  for (const el of await page.locator("[data-intro-hide]").all()) await expect(el).toHaveCSS("opacity", "0");
});

test("Escape skips, Tab does not, and focus lands on the content", async ({ page }) => {
  await page.goto("/?intro=on");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "intro");
  await page.keyboard.press("Tab");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "intro");
  await page.keyboard.press("Escape");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "live");
  await expect(page.locator("#content")).toBeFocused();
});

test("the skip button shows up, is labelled and can be reached by keyboard", async ({ page }) => {
  await page.goto("/?intro=on");
  const skip = page.getByRole("button", { name: "Skip intro" });
  await expect(skip).toBeVisible();
  await expect(skip).toHaveCSS("opacity", "1", { timeout: 2000 });
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
});

test("skipping hands over clean: nothing exploded, no leftover vars, pointer events back on the wheel", async ({ page }) => {
  await page.goto("/?intro=on");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "intro");
  await page.waitForTimeout(700);
  await page.keyboard.press("Space");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "live", { timeout: 3000 });
  await expect(page.locator("[data-intro-stage]")).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-intro", /.*/);
  const left = await page.evaluate(() => {
    const m = document.querySelector("main")!;
    const vars = ["--intro-dx", "--intro-dy", "--intro-k", "--intro-ui", "--intro-decor", "--intro-glow", "--intro-bump", "--intro-ready", "--intro-reveal", "--intro-veil"].filter(
      (name) => m.style.getPropertyValue(name) !== "",
    );
    const parts = [...document.querySelectorAll<SVGElement>("[data-wm-plate],[data-wm-rail],[data-wm-tooth],[data-wm-pipe]")].filter((el) => el.style.getPropertyValue("--p") !== "");
    return { vars, parts: parts.length, transform: m.style.transform };
  });
  expect(left).toEqual({ vars: [], parts: 0, transform: "" });
  await expect(page.locator('[data-wheel-frame="back"] .cursor-grab')).toHaveCSS("pointer-events", "auto");
  await expect(page.locator('[data-wheel-frame="front"]')).toHaveCSS("opacity", "1");
});

test("a page restored with no intro flag has no cover and no intro attribute", async ({ page }) => {
  await page.goto("/");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "live");
  await expect(page.locator("html")).not.toHaveAttribute("data-intro", /.*/);
  await expect(page.locator("[data-intro-stage]")).toHaveCount(0);
});

test("on a touch tap the stage skips and the wheel is not dragged", async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 800 } });
  const page = await context.newPage();
  await page.goto("/?intro=on");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "intro");
  await page.touchscreen.tap(200, 400);
  await expect(main(page)).toHaveAttribute("data-intro-phase", "live", { timeout: 3000 });
  await context.close();
});

test("server and client render the same page with the intro on or off: no hydration errors", async ({ page }) => {
  const problems: string[] = [];
  const hydration = /hydrat|did not match|mismatch/i;
  page.on("console", (message) => {
    if (hydration.test(message.text())) problems.push(message.text());
  });
  page.on("pageerror", (error) => {
    if (hydration.test(error.message)) problems.push(error.message);
  });
  await page.goto("/");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "live");
  await page.goto("/?intro=on");
  await expect(page.locator("[data-intro-stage]")).toBeVisible();
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "live");
  expect(problems).toEqual([]);
});

test("the cover and the hand-over add no layout shift", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!entry.hadRecentInput) w.__cls += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/?intro=on");
  await expect(page.locator("[data-intro-stage]")).toBeVisible();
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "live");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.02);
});

test("the wheel's own ring-in entrance is suppressed while the intro plays, and at most two canvases are used", async ({ page }) => {
  await page.goto("/?intro=on");
  await expect(main(page)).toHaveAttribute("data-intro-phase", "intro");
  const durations = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-wheel-frame] [class*="ring-in"]')].map((el) => getComputedStyle(el).animationDuration));
  expect(durations.length).toBeGreaterThan(0);
  for (const duration of durations) expect(parseFloat(duration)).toBeLessThan(0.01);
  expect(await page.locator("[data-intro-stage] canvas").count()).toBeLessThanOrEqual(2);
});
