import { expect, test, type Page } from "@playwright/test";

const debugPage = async (page: Page) => {
  await page.goto("/?intro=debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 60_000 });
};
const seek = (page: Page, t: number) =>
  page.evaluate(async (time) => {
    (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, t);

test("the wheel stays on screen centre until the overcharge shake starts", async ({ page }) => {
  await debugPage(page);
  for (const t of [0.05, 0.6, 1.2, 1.9, 2.2]) {
    await seek(page, t);
    const box = await page.locator('[data-testid="wheel-mech"]').boundingBox();
    const view = page.viewportSize()!;
    expect(Math.abs(box!.x + box!.width / 2 - view.width / 2), `t=${t}`).toBeLessThanOrEqual(1.5);
    expect(Math.abs(box!.y + box!.height / 2 - view.height / 2), `t=${t}`).toBeLessThanOrEqual(1.5);
  }
});

test("parts are blown apart and readable at the freeze, and no plate is mostly off screen", async ({ page }) => {
  await debugPage(page);
  await seek(page, 0.9);
  const state = await page.evaluate(() => {
    const view = { w: innerWidth, h: innerHeight };
    return Array.from(document.querySelectorAll<SVGElement>("[data-wm-plate]")).map((el) => {
      const r = el.getBoundingClientRect();
      const visibleW = Math.max(0, Math.min(r.right, view.w) - Math.max(r.left, 0));
      const visibleH = Math.max(0, Math.min(r.bottom, view.h) - Math.max(r.top, 0));
      return { fx: el.hasAttribute("data-wm-fx"), p: Number(el.style.getPropertyValue("--p")), visible: (visibleW * visibleH) / (r.width * r.height), filter: getComputedStyle(el).filter };
    });
  });
  expect(state).toHaveLength(12);
  for (const plate of state) {
    expect(plate.fx).toBe(true);
    expect(plate.p).toBe(0);
    expect(plate.visible).toBeGreaterThanOrEqual(0.75);
    expect(plate.filter).toContain("drop-shadow");
  }
});

test("every part is home by 2.3 s and the filters are gone with it", async ({ page }) => {
  await debugPage(page);
  await seek(page, 2.31);
  const state = await page.evaluate(() =>
    Array.from(document.querySelectorAll<SVGElement>("[data-wm-plate],[data-wm-rail],[data-wm-tooth],[data-wm-pipe]")).map((el) => ({
      p: Number(el.style.getPropertyValue("--p")),
      fx: el.hasAttribute("data-wm-fx"),
      filter: getComputedStyle(el).filter,
      translate: getComputedStyle(el).translate,
    })),
  );
  expect(state).toHaveLength(43);
  for (const part of state) {
    expect(part.p).toBe(1);
    expect(part.fx).toBe(false);
    expect(part.filter).toBe("none");
  }
});

test("the core never clips to flat white before the pulse", async ({ page }) => {
  await debugPage(page);
  for (const t of [1.2, 2, 2.6, 2.95, 3.1]) {
    await seek(page, t);
    const lum = await page.evaluate(() => {
      const style = document.querySelector("main")!.style;
      const lin = (c: number) => Math.pow(c / 255, 2.2);
      const y = (css: string) => {
        const [r, g, b] = css.match(/\d+/g)!.map(Number);
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      };
      return [y(style.getPropertyValue("--heat-color")), y(style.getPropertyValue("--heat-core"))];
    });
    expect(lum[0]).toBeLessThanOrEqual(0.92);
    expect(lum[1]).toBeLessThanOrEqual(0.92);
  }
});

const restProps = () =>
  Array.from(document.querySelectorAll<SVGElement | HTMLElement>("[data-wm-plate],[data-wm-rail],[data-wm-tooth],[data-wm-pipe],[data-wm-glow],[data-wheel-frame],[data-wm-led-a]")).map((el) => {
    const c = getComputedStyle(el);
    return [el.tagName, c.translate, c.rotate, c.scale, c.filter, c.strokeWidth].join("|");
  });

const settled = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect && (a as CSSTransition).transitionProperty).map((a) => a.finished)).then(() => undefined));

for (const how of ["completes", "is skipped"] as const) {
  test(`after the intro ${how} the wheel is exactly as it rests on the live page`, async ({ browser }) => {
    const live = await browser.newContext();
    const livePage = await live.newPage();
    await livePage.goto("/");
    await livePage.waitForSelector("main[data-ready]");
    const baseline = await livePage.evaluate(restProps);
    await live.close();

    const played = await browser.newContext();
    const page = await played.newPage();
    if (how === "completes") {
      await debugPage(page);
      await seek(page, 6.4);
    } else {
      await page.goto("/?intro=on");
      await page.waitForSelector("[data-intro-stage]", { timeout: 60_000 });
      await page.keyboard.press("Space");
    }
    await expect(page.locator("main")).toHaveAttribute("data-intro-phase", "live");
    await page.waitForSelector("main[data-ready]");
    await settled(page);
    const after = await page.evaluate(restProps);
    const leftovers = await page.evaluate(() => ({
      mainStyle: (document.querySelector("main") as HTMLElement).getAttribute("style") ?? "",
      parts: Array.from(document.querySelectorAll<SVGElement>("[data-wm-plate],[data-wm-rail],[data-wm-tooth],[data-wm-pipe],[data-wm-led-a]")).filter((el) => /--(p|fl|w|on)\b/.test(el.getAttribute("style") ?? "") || el.hasAttribute("data-wm-fx") || el.hasAttribute("data-wm-crack")).length,
      willChange: Array.from(document.querySelectorAll<HTMLElement>("[data-wheel-frame]")).filter((el) => el.style.willChange).length,
      tier: document.querySelector("main")!.hasAttribute("data-intro-tier"),
    }));
    await played.close();
    expect(leftovers.mainStyle).not.toMatch(/--intro|--heat|--ex-k/);
    expect(leftovers.parts).toBe(0);
    expect(leftovers.willChange).toBe(0);
    expect(leftovers.tier).toBe(false);
    expect(after).toEqual(baseline);
  });
}
