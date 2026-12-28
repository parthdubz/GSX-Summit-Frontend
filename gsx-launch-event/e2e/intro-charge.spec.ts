import { expect, test, type Page } from "@playwright/test";

const tierOf = (page: Page) => page.evaluate(() => document.querySelector("main")?.dataset.introTier ?? "full");
// A loaded machine can push the page's quality tier down while it loads (it only ever steps down); the checks below that need the full tier reload up to three times to get it.
const debugPage = async (page: Page, wantFull = false) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto("/?intro=debug");
    await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 90_000 });
    if (!wantFull) return;
    await page.evaluate(() => (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(0.5));
    await page.waitForTimeout(400);
    if ((await tierOf(page)) === "full") return;
  }
};
// The first seek can land before the stage canvases are mounted, so seek twice.
const seek = async (page: Page, t: number) => {
  for (let i = 0; i < 2; i++) {
    await page.evaluate(async (time) => {
      (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, t);
  }
  await page.waitForTimeout(120);
};

test.setTimeout(180_000);

test("four read-outs of six characters tick in during the charge and fade at the pulse", async ({ page }) => {
  await debugPage(page);
  const read = () =>
    page.evaluate(() => {
      const host = document.querySelector<HTMLElement>("[data-intro-readouts]")!;
      return {
        hidden: host.getAttribute("aria-hidden"),
        focusable: host.querySelectorAll("a,button,input,[tabindex]").length,
        lines: Array.from(host.querySelectorAll<HTMLElement>("[data-ro]")).map((el) => ({ text: (el.textContent ?? "").trim(), opacity: Number(el.style.opacity) })),
      };
    });
  await seek(page, 1.5);
  expect((await read()).lines.every((l) => l.opacity === 0)).toBe(true);
  await seek(page, 2.8);
  const mid = await read();
  expect(mid.hidden).toBe("true");
  expect(mid.focusable).toBe(0);
  expect(mid.lines.map((l) => l.text.slice(0, 4))).toEqual(["SYNC", "CORE", "RING", "LOCK"]);
  mid.lines.forEach((l) => {
    expect(l.text).toMatch(/^[A-Z]{4}\d\d$/);
    expect(l.opacity).toBeGreaterThan(0.9);
  });
  await seek(page, 3.1);
  const late = await read();
  expect(late.lines[0].text).toBe("SYNC99");
  await seek(page, 3.6);
  expect((await read()).lines.every((l) => l.opacity === 0)).toBe(true);
});

test("stars grow from 40 to 160 and the rim panels light in 8 steps", async ({ page }) => {
  await debugPage(page, true);
  // The tier can step down while the test runs on a loaded machine: lite halves the stars, minimal keeps none of the new layers.
  const stars = () =>
    page.evaluate(() => {
      const tier = document.querySelector("main")?.dataset.introTier ?? "full";
      const n = Number(document.querySelector<HTMLCanvasElement>("[data-intro-canvas=back]")?.dataset.stars);
      return tier === "minimal" || n === 0 ? -1 : tier === "lite" ? n * 2 : n;
    });
  const panels = () =>
    page.evaluate(() => {
      const n = Number(document.querySelector<HTMLCanvasElement>("[data-intro-canvas=front]")?.dataset.panels);
      return document.querySelector("main")?.dataset.introTier === "minimal" ? -1 : n;
    });
  // Waits for the value, or for the tier to have dropped to minimal (then the test has nothing to say and skips).
  const reach = async (read: () => Promise<number>, ok: (v: number) => boolean) => {
    // -1 is what the readers return when the effects layer itself is at the minimal tier (no stars drawn).
    let last = NaN;
    await expect.poll(async () => ((last = await read()), last === -1 || (await tierOf(page)) === "minimal" || ok(last)), { timeout: 15_000 }).toBe(true);
    test.skip(last === -1 || (await tierOf(page)) === "minimal", "the minimal tier keeps only what existed before the charge");
  };
  await seek(page, 0.6);
  await reach(stars, (v) => v >= 38 && v <= 42);
  await seek(page, 2.0);
  await reach(stars, (v) => v > 80);
  await seek(page, 2.7);
  await reach(stars, (v) => v > 120);
  await seek(page, 3.19);
  await reach(stars, (v) => v >= 156);
  await seek(page, 2.2);
  await reach(panels, (v) => v === 0);
  await seek(page, 2.6);
  await reach(panels, (v) => v > 1 && v < 8);
  await seek(page, 3.05);
  await reach(panels, (v) => v === 8);
});

test("the core's beat speeds up and the camera dollies in 12%", async ({ page }) => {
  await debugPage(page, true);
  const beat = () => page.evaluate(() => Number(document.querySelector("main")!.style.getPropertyValue("--intro-beat")));
  await expect.poll(async () => {
    await seek(page, 1.2);
    return beat();
  }).toBeGreaterThan(0);
  let max = 1;
  for (let t = 1.0; t <= 3.1; t += 0.1) {
    await seek(page, t);
    await expect.poll(beat).toBeGreaterThan(0);
    const v = await beat();
    expect(v).toBeGreaterThanOrEqual(1);
    expect(v).toBeLessThanOrEqual(1.0801);
    max = Math.max(max, v);
  }
  expect(max).toBeGreaterThan(1.05);
  await seek(page, 0.5);
  expect(await beat()).toBe(1);

  const width = () => page.locator('[data-testid="wheel-mech"]').evaluate((el) => el.getBoundingClientRect().width);
  await seek(page, 2.3);
  const w0 = await width();
  await seek(page, 3.19);
  const w1 = await width();
  expect(w1 / w0).toBeGreaterThan(1.1);
  expect(w1 / w0).toBeLessThan(1.14);

});

test("the scan line crosses the wheel once", async ({ page }) => {
  await debugPage(page, true);
  // The scan line is the longest bright horizontal run on the front canvas inside the wheel's width; it sits at the middle of the wheel at 2.75 s and is nowhere near it at 2.4 s.
  const widest = async () =>
    page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>("[data-intro-canvas=front]")!;
      const ctx = canvas.getContext("2d")!;
      const { width: cw, height: ch } = canvas;
      const x0 = Math.floor(cw * 0.35);
      const x1 = Math.floor(cw * 0.65);
      let best = { run: 0, y: 0 };
      for (let y = 0; y < ch; y++) {
        const row = ctx.getImageData(x0, y, x1 - x0, 1).data;
        let run = 0;
        let top = 0;
        for (let i = 0; i < row.length; i += 4) {
          if (row[i + 3] > 100 && row[i] > 235 && row[i + 1] > 235 && row[i + 2] > 235) top = Math.max(top, ++run);
          else run = 0;
        }
        if (top > best.run) best = { run: top, y: y / ch };
      }
      return best;
    });
  await seek(page, 2.75);
  await expect.poll(async () => (await tierOf(page)) === "minimal" || (await widest()).run, { timeout: 15_000 }).toBeTruthy();
  test.skip((await tierOf(page)) === "minimal", "the minimal tier keeps only what existed before the charge");
  const mid = await widest();
  expect(mid.run).toBeGreaterThan(150);
  expect(mid.y).toBeGreaterThan(0.4);
  expect(mid.y).toBeLessThan(0.6);
  await seek(page, 2.4);
  await page.waitForTimeout(300);
  const early = await widest();
  expect(early.y < 0.4 || early.run < 150).toBe(true);
});
