import { expect, test, type Page } from "@playwright/test";

const speaker = (page: Page) => page.locator("button[data-intro-sound]");
const status = (page: Page) => page.evaluate(() => (window as unknown as { __introSound?: { status: () => string } }).__introSound?.status());
const watchErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
};

test.describe("debris sound", () => {
  test.setTimeout(150_000);

  test("seeking through the whole debris run with sound on makes no audio errors and replays no cue", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/?intro=debug");
    await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 90_000 });
    await speaker(page).click();
    await expect.poll(() => status(page), { timeout: 20_000 }).toBe("on");
    for (const t of [0.8, 1.7, 2.5, 1.0, 1.9, 2.32, 1.2]) {
      await page.evaluate((time) => (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time), t);
      await page.waitForTimeout(120);
    }
    const cues = await page.evaluate(() => (window as unknown as { __introSound: { log: { cues: number } } }).__introSound.log.cues);
    expect(cues).toBe(0);
    expect(errors.filter((e) => /audio|node|param|AudioContext/i.test(e))).toEqual([]);
  });

  test("playing the intro with sound on fires the debris voices on time", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/?intro=on");
    await expect(speaker(page)).toBeVisible({ timeout: 60_000 });
    await speaker(page).click();
    await expect.poll(() => status(page), { timeout: 20_000 }).toBe("on");
    await expect.poll(() => page.evaluate(() => (window as unknown as { __introSound: { log: { cues: number } } }).__introSound.log.cues), { timeout: 90_000 }).toBeGreaterThan(45);
    expect(errors.filter((e) => /audio|node|param|AudioContext/i.test(e))).toEqual([]);
  });
});
