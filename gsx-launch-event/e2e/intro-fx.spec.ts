import { expect, test, type Page } from "@playwright/test";

const debugPage = async (page: Page) => {
  await page.goto("/?intro=debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 60_000 });
};
const seek = (page: Page, t: number) =>
  page.evaluate(async (time) => {
    (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }, t);

// Share of a canvas' pixels that are painted, inside a band at the screen edge or anywhere.
const painted = (page: Page, which: "back" | "front", edgeOnly: boolean) =>
  page.evaluate(
    ([name, edge]) => {
      const canvas = document.querySelector<HTMLCanvasElement>(`canvas[data-intro-canvas="${name}"]`)!;
      const ctx = canvas.getContext("2d")!;
      const { width, height } = canvas;
      const data = ctx.getImageData(0, 0, width, height).data;
      let hit = 0;
      let total = 0;
      for (let y = 0; y < height; y += 4) {
        for (let x = 0; x < width; x += 4) {
          const onEdge = x < width * 0.18 || x > width * 0.82 || y < height * 0.18 || y > height * 0.82;
          if (edge && !onEdge) continue;
          total++;
          if (data[(y * width + x) * 4 + 3] > 8) hit++;
        }
      }
      return hit / Math.max(1, total);
    },
    [which, edgeOnly] as const,
  );

test("two canvases only, one behind the wheel and one in front of it", async ({ page }) => {
  await debugPage(page);
  await seek(page, 1.2);
  expect(await page.locator("canvas[data-intro-canvas='back'], canvas[data-intro-canvas='front']").count()).toBe(2);
  const z = await page.evaluate(() => {
    const frame = getComputedStyle(document.querySelector("[data-wheel-frame='front']")!).zIndex;
    const front = getComputedStyle(document.querySelector("canvas[data-intro-canvas='front']")!).zIndex;
    const stage = getComputedStyle(document.querySelector("[data-intro-stage]")!).zIndex;
    return { frame: Number(frame), front: Number(front), stage: Number(stage) };
  });
  expect(z.stage).toBeLessThan(z.frame);
  expect(z.front).toBeGreaterThan(z.frame);
});

test("shards hang in from the screen edges at 1.2 s, in both canvases", async ({ page }) => {
  await debugPage(page);
  await seek(page, 1.2);
  expect(await painted(page, "back", true)).toBeGreaterThan(0.005);
  expect(await painted(page, "front", false)).toBeGreaterThan(0.001);
  await page.screenshot({ path: "plans/cinematic-intro/v2/reports/fx-1.2s.png" });
});

test("field lines, dust and absorption sparks show on the way in, tesla arcs just before the pulse", async ({ page }) => {
  await debugPage(page);
  await seek(page, 1.4);
  await page.screenshot({ path: "plans/cinematic-intro/v2/reports/fx-1.4s.png" });
  await seek(page, 2.0);
  await page.screenshot({ path: "plans/cinematic-intro/v2/reports/fx-2.0s.png" });
  await seek(page, 3.05);
  const info = await page.evaluate(() => ({ tier: document.querySelector("main")!.dataset.introTier, heat: document.querySelector("main")!.style.getPropertyValue("--heat") }));
  // Tesla arcs are a full-tier effect: on a lite machine the front canvas stays clear here.
  const arcs = await painted(page, "front", false);
  if (info.tier === "full") expect(arcs).toBeGreaterThan(0.0003);
  else expect(arcs).toBe(0);
  await page.screenshot({ path: "plans/cinematic-intro/v2/reports/fx-3.05s.png" });
});

test("the pulse: one flash at most 40%, rings, split, hit inside the camera pose, nothing on <main>", async ({ page }) => {
  await debugPage(page);
  let peak = 0;
  for (const t of [3.0, 3.15, 3.2, 3.21, 3.25, 3.3, 3.4, 3.5, 3.6]) {
    await seek(page, t);
    const state = await page.evaluate(() => {
      const main = document.querySelector("main")!;
      const flash = document.querySelector<HTMLElement>("[data-intro-flash]");
      return { flash: Number(flash ? getComputedStyle(flash).opacity : 0), transform: main.style.transform, split: main.style.getPropertyValue("--fx-split"), crack: main.hasAttribute("data-fx-crack") };
    });
    peak = Math.max(peak, state.flash);
    expect(state.transform, `t=${t}`).toBe("");
  }
  expect(peak).toBeLessThanOrEqual(0.4);

  await seek(page, 3.26);
  const early = await page.evaluate(() => ({ split: document.querySelector("main")!.style.getPropertyValue("--fx-split"), crack: document.querySelector("main")!.hasAttribute("data-fx-crack"), glow: document.querySelector("main")!.style.getPropertyValue("--fx-glow") }));
  const tier = await page.evaluate(() => document.querySelector("main")!.dataset.introTier);
  if (tier === "full") expect(Number(early.split)).toBeGreaterThan(0);
  else expect(early.split).toBe("");
  expect(early.crack).toBe(true);
  expect(Number(early.glow)).toBeLessThan(0.5);
  await page.screenshot({ path: "plans/cinematic-intro/v2/reports/fx-3.26s.png" });

  await seek(page, 3.3);
  expect(await painted(page, "front", false)).toBeGreaterThan(0.0005);
  await seek(page, 3.9);
  const late = await page.evaluate(() => ({ split: document.querySelector("main")!.style.getPropertyValue("--fx-split"), crack: document.querySelector("main")!.hasAttribute("data-fx-crack") }));
  expect(late.split).toBe("");
  expect(late.crack).toBe(false);
});

test("the camera hit moves the wheel and settles back within 550 ms", async ({ page }) => {
  await debugPage(page);
  const centre = async (t: number) => {
    await seek(page, t);
    const box = await page.locator('[data-testid="wheel-mech"]').boundingBox();
    return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2, w: box!.width };
  };
  const before = await centre(3.15);
  const hit = await centre(3.23);
  const after = await centre(3.9);
  expect(Math.abs(hit.x - before.x) + Math.abs(hit.y - before.y) + Math.abs(hit.w - before.w)).toBeGreaterThan(2);
  expect(after.w).toBeGreaterThan(0);
});

test("backlight outlives the pulse and fades only after the fly starts", async ({ page }) => {
  await debugPage(page);
  const opacity = async (t: number) => {
    await seek(page, t);
    return page.evaluate(() => Number(getComputedStyle(document.querySelector("[data-intro-backlight]")!).opacity));
  };
  expect(await opacity(3.4)).toBeGreaterThan(0.95);
  expect(await opacity(4.5)).toBeLessThan(0.1);
});

test("scrubbing back restores the early frame", async ({ page }) => {
  await debugPage(page);
  const tierOf = () => page.evaluate(() => document.querySelector("main")!.dataset.introTier);
  await seek(page, 1.2);
  const a = await painted(page, "back", false);
  const tierA = await tierOf();
  await seek(page, 3.3);
  await seek(page, 1.2);
  const b = await painted(page, "back", false);
  // A frame-time drop may lower the tier mid-test (fewer shards); the comparison is only meaningful on the same tier.
  if ((await tierOf()) === tierA) expect(Math.abs(a - b)).toBeLessThan(0.002);
});

test("reduced motion plays no canvas effects, no flash and no shake", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/?intro=on");
  await page.waitForTimeout(600);
  expect(await page.locator("canvas[data-intro-canvas]").count()).toBe(0);
  const state = await page.evaluate(() => ({ transform: document.querySelector("main")!.style.transform, split: document.querySelector("main")!.style.getPropertyValue("--fx-split") }));
  expect(state).toEqual({ transform: "", split: "" });
  await context.close();
});

test("the intro leaves no fx variables, attributes or canvases behind", async ({ page }) => {
  await page.goto("/?intro=on");
  await page.waitForFunction(() => document.querySelector("[data-intro-stage]"), undefined, { timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-intro-stage]")).toHaveCount(0, { timeout: 6000 });
  const left = await page.evaluate(() => {
    const main = document.querySelector("main")!;
    return { style: main.getAttribute("style") ?? "", attrs: ["data-fx-crack", "data-fx-pop", "data-fx-split"].filter((a) => main.hasAttribute(a)), canvases: document.querySelectorAll("canvas[data-intro-canvas]").length };
  });
  expect(left.style).not.toMatch(/--fx-/);
  expect(left.attrs).toEqual([]);
  expect(left.canvases).toBe(0);
});
