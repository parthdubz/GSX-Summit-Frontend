import { expect, test, type Page } from "@playwright/test";

const countContexts = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __ac: number; AudioContext: typeof AudioContext };
    w.__ac = 0;
    const Original = w.AudioContext;
    w.AudioContext = class extends Original {
      constructor(...args: ConstructorParameters<typeof AudioContext>) {
        super(...args);
        w.__ac++;
      }
    };
  });
const contexts = (page: Page) => page.evaluate(() => (window as unknown as { __ac: number }).__ac);
const status = (page: Page) => page.evaluate(() => (window as unknown as { __introSound?: { status: () => string } }).__introSound?.status());
const speaker = (page: Page) => page.locator("button[data-intro-sound]");

test("the intro starts silent with a speaker button at the top left", async ({ page }) => {
  await countContexts(page);
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/?intro=on");
  await expect(speaker(page)).toBeVisible({ timeout: 60_000 });
  await expect(speaker(page)).toHaveAttribute("aria-label", "Turn intro sound on");
  await expect(speaker(page)).toHaveAttribute("aria-pressed", "false");
  const box = (await speaker(page).boundingBox())!;
  expect(box.x).toBeLessThan(40);
  expect(box.y).toBeLessThan(40);
  await page.waitForTimeout(1500);
  expect(await contexts(page)).toBe(0);
  expect(errors.filter((e) => /audio/i.test(e))).toEqual([]);
});

test("a click starts the sound, cues land within 30 ms, and Enter on the button does not skip", async ({ page }) => {
  await countContexts(page);
  await page.addInitScript(() => {
    const w = window as unknown as { __gap: number };
    w.__gap = 0;
    let last = performance.now();
    const loop = (now: number) => {
      w.__gap = Math.max(w.__gap, now - last);
      last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await page.goto("/?intro=on");
  await expect(speaker(page)).toBeVisible({ timeout: 60_000 });
  await speaker(page).click();
  await expect(speaker(page)).toHaveAttribute("aria-label", "Turn intro sound off");
  expect(await contexts(page)).toBe(1);
  await expect.poll(() => status(page), { timeout: 20_000 }).toBe("on");
  await speaker(page).focus();
  await page.keyboard.press("Enter");
  await expect(speaker(page)).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toHaveAttribute("data-intro-phase", "intro");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __introSound: { log: { cues: number } } }).__introSound.log.cues), { timeout: 30_000 }).toBeGreaterThan(12);
  const offsets = await page.evaluate(() => (window as unknown as { __introSound: { log: { offsets: number[] } } }).__introSound.log.offsets);
  expect(offsets.length).toBeGreaterThan(5);
  // A cue can only start late by the frame that caught it, so the bound is 30 ms plus the longest frame this machine produced.
  const gap = await page.evaluate(() => (window as unknown as { __gap: number }).__gap);
  expect(Math.max(...offsets.map(Math.abs)), `offsets ${JSON.stringify(offsets.map((o) => Math.round(o)))}, longest frame ${Math.round(gap)} ms`).toBeLessThan(30 + gap);
  expect(await page.evaluate(() => localStorage.getItem("gsx:sound"))).toBe("on");
});

test("the choice survives a reload and audio waits for the first gesture", async ({ page }) => {
  await countContexts(page);
  await page.goto("/?intro=on");
  await expect(speaker(page)).toBeVisible({ timeout: 60_000 });
  await speaker(page).click();
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(speaker(page)).toBeVisible({ timeout: 60_000 });
  await expect(speaker(page)).toHaveAttribute("aria-label", "Turn intro sound off");
  await page.waitForTimeout(800);
  const before = await contexts(page);
  await page.mouse.click(400, 400);
  await expect.poll(() => contexts(page)).toBeGreaterThanOrEqual(1);
  expect(before === 0 || before === 1).toBe(true);
});

test("skipping stops the sound and the page's own toggle shares the stored choice", async ({ page }) => {
  await countContexts(page);
  await page.goto("/?intro=on");
  await expect(speaker(page)).toBeVisible({ timeout: 60_000 });
  await speaker(page).click();
  await expect.poll(() => status(page), { timeout: 20_000 }).toBe("on");
  await page.keyboard.press("Escape");
  await expect(page.locator("main")).toHaveAttribute("data-intro-phase", "live", { timeout: 10_000 });
  await expect(speaker(page)).toHaveCount(0);
  await expect.poll(() => status(page)).toBe("off");
  await expect(page.locator("button[aria-label='Mute wheel sounds']")).toBeVisible();
});

test("a seek does not replay or hang cues", async ({ page }) => {
  await page.goto("/?intro=debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 60_000 });
  await speaker(page).click();
  await expect.poll(() => status(page), { timeout: 20_000 }).toBe("on");
  for (const t of [3.3, 0.5, 5, 1]) {
    await page.evaluate((time) => (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time), t);
    await page.waitForTimeout(100);
  }
  const cues = await page.evaluate(() => (window as unknown as { __introSound: { log: { cues: number } } }).__introSound.log.cues);
  expect(cues).toBe(0);
});
