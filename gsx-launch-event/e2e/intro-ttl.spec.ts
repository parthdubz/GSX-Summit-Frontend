import { expect, test, type Page } from "@playwright/test";

const debugPage = async (page: Page) => {
  await page.goto("/?intro=debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 60_000 });
  // The page's own mount animations (0.5 s) are over by the time the real intro reaches its title at 4 s.
  await page.waitForTimeout(1300);
};
const seek = (page: Page, t: number) =>
  page.evaluate(async (time) => {
    (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }, t);
const centre = (page: Page) =>
  page.getByTestId("wheel-mech").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
  });
const opacityOf = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => Number(getComputedStyle(el).opacity));

test("the wheel stays centred until its flight starts at 3.5 s, then leaves for the left", async ({ page }) => {
  await debugPage(page);
  const { width, height } = page.viewportSize()!;
  for (const t of [0.05, 1, 2.2, 3.4]) {
    await seek(page, t);
    const c = await centre(page);
    expect(Math.abs(c.x - width / 2), `x at ${t}`).toBeLessThan(width * 0.01 + 6);
    expect(Math.abs(c.y - height / 2), `y at ${t}`).toBeLessThan(height * 0.01 + 6);
  }
  await seek(page, 4.1);
  const mid = await centre(page);
  expect(mid.x).toBeLessThan(width / 2 - 20);
  await seek(page, 4.7);
  const home = await centre(page);
  expect(home.x).toBeLessThan(mid.x);
});

test("beam, panel and buttons stay hidden until the wheel is past 60% of its flight, then all show", async ({ page }) => {
  await debugPage(page);
  const targets = ["#content >> xpath=ancestor::div[@data-intro-hide][1]", "button[aria-label^='Enable wheel sounds']", "button[aria-label^='Turn shockwave']", "main > div[data-intro-hide][aria-hidden='true']"];
  for (const t of [0.5, 3.0, 3.9, 4.1]) {
    await seek(page, t);
    for (const target of targets) expect(await opacityOf(page, target), `${target} at ${t}`).toBe(0);
  }
  await seek(page, 5.0);
  for (const target of targets) expect(await opacityOf(page, target), target).toBeGreaterThan(0.99);
  expect(await page.locator("main").evaluate((el) => el.style.getPropertyValue("--intro-reveal"))).toBe("1.0000");
});

test("the beam extends from the wheel and the panel is scanned once", async ({ page }) => {
  await debugPage(page);
  await seek(page, 4.45);
  const half = await page.locator("main > div[data-intro-hide][aria-hidden='true']").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
  expect(half).toBeGreaterThan(0.05);
  expect(half).toBeLessThan(0.98);
  await seek(page, 5.3);
  const full = await page.locator("main > div[data-intro-hide][aria-hidden='true']").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
  expect(full).toBeCloseTo(1, 2);
  await seek(page, 4.45);
  const scan = await page.locator("#content + div").evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(scan).toContain("linear-gradient");
});

test("the title overlay rests on the real heading and is invisible once the real heading shows", async ({ page }) => {
  await debugPage(page);
  await seek(page, 5.45);
  const same = await page.evaluate(() => {
    const h2 = document.querySelector<HTMLElement>("#content h2")!;
    const text = h2.firstChild!;
    const range = document.createRange();
    const real: { x: number; y: number }[] = [];
    [...(text.textContent ?? "")].forEach((ch, i) => {
      if (/\s/.test(ch)) return;
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const r = range.getBoundingClientRect();
      real.push({ x: r.left, y: r.top });
    });
    const spans = [...document.querySelectorAll<HTMLElement>("[data-intro-title] span")];
    const overlay = spans.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, transform: el.style.transform, shadow: el.style.textShadow, clip: el.style.clipPath };
    });
    return { real, overlay, hidden: getComputedStyle(h2).visibility };
  });
  expect(same.hidden).toBe("hidden");
  expect(same.overlay).toHaveLength(same.real.length);
  expect(same.real.length).toBe(14);
  same.overlay.forEach((o, i) => {
    expect(Math.abs(o.x - same.real[i].x)).toBeLessThan(0.6);
    expect(Math.abs(o.y - same.real[i].y)).toBeLessThan(0.6);
    expect(o.transform).toBe("none");
    expect(o.shadow).toBe("none");
    expect(o.clip).toBe("none");
  });
  expect(await page.locator("[data-intro-title]").getAttribute("aria-hidden")).toBe("true");
  expect(await page.locator("body").ariaSnapshot()).not.toContain("GSX Control Deck");
});

test("swapping the overlay for the real heading changes no pixel that matters", async ({ page }) => {
  await debugPage(page);
  // The page's wheel-hover dim layer (data-dim) darkens the real heading but not the overlay above the stage; it has nothing to do with the handover, so take it out of the comparison.
  await page.addStyleTag({ content: "[data-dim]{display:none!important}" });
  await seek(page, 5.45);
  // Real-time CSS animations and transitions (the stage veil fading out, the panel's scan reveal) restart on a seek; let every finite one settle so only the handover is compared.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity), undefined, { timeout: 5000 });
  const clip = await page.locator("#content h2").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.left - 4), y: Math.max(0, r.top - 4), width: r.width + 8, height: r.height + 8 };
  });
  const [overlayPos, glyphPos] = await page.evaluate(() => {
    const span = document.querySelector("[data-intro-title] span")!.getBoundingClientRect();
    const heading = document.querySelector("#content h2")!;
    const range = document.createRange();
    range.setStart(heading.firstChild!, 0);
    range.setEnd(heading.firstChild!, 1);
    const glyph = range.getBoundingClientRect();
    return [
      [span.left, span.top],
      [glyph.left, glyph.top],
    ];
  });
  const withOverlay = (await page.screenshot({ clip })).toString("base64");
  await page.addStyleTag({ content: "[data-intro-title]{display:none!important}main[data-intro-phase=intro] h2{visibility:visible!important}" });
  const withHeading = (await page.screenshot({ clip })).toString("base64");
  const differing = await page.evaluate(
    async ([a, b]) => {
      const load = (data: string) =>
        new Promise<ImageData>((resolve) => {
          const img = new Image();
          img.onload = () => {
            const c = document.createElement("canvas");
            c.width = img.width;
            c.height = img.height;
            const ctx = c.getContext("2d")!;
            ctx.drawImage(img, 0, 0);
            resolve(ctx.getImageData(0, 0, c.width, c.height));
          };
          img.src = `data:image/png;base64,${data}`;
        });
      const [one, two] = await Promise.all([load(a), load(b)]);
      let bad = 0;
      for (let i = 0; i < one.data.length; i += 4) {
        const d = Math.max(Math.abs(one.data[i] - two.data[i]), Math.abs(one.data[i + 1] - two.data[i + 1]), Math.abs(one.data[i + 2] - two.data[i + 2]));
        if (d > 48) bad++;
      }
      return bad / (one.data.length / 4);
    },
    [withOverlay, withHeading] as const,
  );
  // The overlay's first letter sits exactly on the real heading's first glyph (the handover cannot jump), ...
  expect(Math.abs(overlayPos[0] - glyphPos[0])).toBeLessThan(0.5);
  expect(Math.abs(overlayPos[1] - glyphPos[1])).toBeLessThan(0.5);
  // ... and the pixels only differ by glyph-edge anti-aliasing.
  expect(differing).toBeLessThan(0.03);
});

test("eyebrow types in, the description and CTA come after the title", async ({ page }) => {
  await debugPage(page);
  await seek(page, 4.0);
  expect(await page.locator("#content p.uppercase").evaluate((el) => getComputedStyle(el).clipPath)).toContain("inset(");
  await seek(page, 4.46);
  const mid = await page.locator("#content p.uppercase").evaluate((el) => getComputedStyle(el).clipPath);
  expect(mid).toContain("inset(");
  await seek(page, 4.9);
  expect(await opacityOf(page, "#content .stagger > p:not(.uppercase)")).toBe(0);
  expect(await opacityOf(page, "#content .stagger > button")).toBe(0);
  await seek(page, 6.3);
  expect(await opacityOf(page, "#content .stagger > p:not(.uppercase)")).toBe(1);
  expect(await opacityOf(page, "#content .stagger > button")).toBe(1);
});

test("the pulse flash sits above the wheel and outside the stage, one flash, at most 40%", async ({ page }) => {
  await debugPage(page);
  await seek(page, 3.3);
  const z = await page.evaluate(() => ({
    flash: Number(getComputedStyle(document.querySelector("[data-intro-flash]")!).zIndex),
    frame: Number(getComputedStyle(document.querySelector("[data-wheel-frame='front']")!).zIndex),
    inStage: Boolean(document.querySelector("[data-intro-stage] [data-intro-flash]")),
  }));
  expect(z.flash).toBeGreaterThan(z.frame);
  expect(z.inStage).toBe(false);
  let peak = 0;
  for (const t of [3.1, 3.2, 3.25, 3.3, 3.4, 3.6, 4]) {
    await seek(page, t);
    peak = Math.max(peak, await opacityOf(page, "[data-intro-flash]"));
  }
  expect(peak).toBeGreaterThan(0.2);
  expect(peak).toBeLessThanOrEqual(0.4001);
});

test("skip button fades out at 5.4 s", async ({ page }) => {
  await debugPage(page);
  await seek(page, 3);
  expect(await opacityOf(page, ".intro-skip")).toBe(1);
  await seek(page, 5.8);
  expect(await opacityOf(page, ".intro-skip")).toBe(0);
});

test("finishing says 'Intro finished', lands focus on the wheel, and leaves URL and title alone", async ({ page }) => {
  await page.goto("/?intro=on");
  // The page sets its own title when it hydrates (the active section's name); read the baseline once the intro stage is up, so that is not mistaken for the intro changing it.
  await page.waitForSelector("[data-intro-stage]", { timeout: 30_000 });
  const before = await page.title();
  await expect(page.locator("main")).toHaveAttribute("data-intro-phase", "live", { timeout: 30_000 });
  await expect(page.locator("[data-intro-live]")).toHaveText("Intro finished");
  await expect(page.locator('[role="group"][aria-label="Section wheel"]')).toBeFocused();
  await expect(page.locator('[role="group"][aria-label="Section wheel"]')).toHaveAttribute("data-intro-focus", "");
  expect(await page.title()).toBe(before);
  expect(new URL(page.url()).hash).toBe("");
  expect(new URL(page.url()).search).toBe("?intro=on");
});

test("skipping says nothing", async ({ page }) => {
  await page.goto("/?intro=on");
  await expect(page.locator("[data-intro-stage]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("main")).toHaveAttribute("data-intro-phase", "live");
  await page.waitForTimeout(300);
  await expect(page.locator("[data-intro-live]")).toHaveText("");
});

test("returning visitors get the same debris intro as everyone: the short cut is gone", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("gsx:intro:visited:v1", "1"));
  await page.goto("/?intro=on");
  await expect(page.locator("[data-intro-stage]")).toBeVisible();
  await expect(page.locator("canvas[data-intro-canvas]").first()).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(page.locator("main")).toHaveAttribute("data-intro-phase", "live");
});

test("the command palette can replay the intro", async ({ page }) => {
  await page.goto("/?intro=on");
  await expect(page.locator("[data-intro-stage]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("main")).toHaveAttribute("data-intro-phase", "live");
  await expect(page.locator("main")).toHaveAttribute("data-ready", "");
  await page.keyboard.press("Control+k");
  await page.getByRole("option", { name: "Replay intro" }).getByRole("button").click();
  await expect(page.locator("[data-intro-stage]")).toBeVisible({ timeout: 15_000 });
  // The two stage canvases; the detail layers (swarm, impact, light) add more of their own.
  await expect(page.locator('canvas[data-intro-canvas="back"], canvas[data-intro-canvas="front"]')).toHaveCount(2);
});

test("the final frame equals the live page", async ({ page, browser }) => {
  await page.goto("/?intro=on");
  await expect(page.locator("main")).toHaveAttribute("data-intro-phase", "live", { timeout: 30_000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const after = (await page.screenshot()).toString("base64");
  const fresh = await (await browser.newContext({ viewport: page.viewportSize()! })).newPage();
  await fresh.goto("/");
  await expect(fresh.locator("main")).toHaveAttribute("data-ready", "");
  await fresh.waitForTimeout(2500);
  const live = (await fresh.screenshot()).toString("base64");
  await fresh.context().close();
  const differing = await page.evaluate(
    async ([a, b]) => {
      const load = (data: string) =>
        new Promise<ImageData>((resolve) => {
          const img = new Image();
          img.onload = () => {
            const c = document.createElement("canvas");
            c.width = img.width;
            c.height = img.height;
            const ctx = c.getContext("2d")!;
            ctx.drawImage(img, 0, 0);
            resolve(ctx.getImageData(0, 0, c.width, c.height));
          };
          img.src = `data:image/png;base64,${data}`;
        });
      const [one, two] = await Promise.all([load(a), load(b)]);
      // The wheel's gears and the drifting stars are always moving, so two loads never match there; everything the intro could have left behind is compared, outside the wheel's own box.
      let bad = 0;
      let total = 0;
      for (let i = 0; i < one.data.length; i += 4) {
        if ((i / 4) % one.width < 260) continue;
        total++;
        const d = Math.max(Math.abs(one.data[i] - two.data[i]), Math.abs(one.data[i + 1] - two.data[i + 1]), Math.abs(one.data[i + 2] - two.data[i + 2]));
        if (d > 40) bad++;
      }
      return bad / total;
    },
    [after, live] as const,
  );
  expect(differing).toBeLessThan(0.01);
});

test.describe("narrow phone", () => {
  test.use({ viewport: { width: 320, height: 568 } });
  test("the welded title lands on the real heading, wrapped the same way", async ({ page }) => {
    await debugPage(page);
    await seek(page, 5.45);
    const result = await page.evaluate(() => {
      const h2 = document.querySelector<HTMLElement>("#content h2")!;
      const text = h2.firstChild!;
      const range = document.createRange();
      const real: { x: number; y: number }[] = [];
      [...(text.textContent ?? "")].forEach((ch, i) => {
        if (/\s/.test(ch)) return;
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const r = range.getBoundingClientRect();
        real.push({ x: r.left, y: r.top });
      });
      const overlay = [...document.querySelectorAll<HTMLElement>("[data-intro-title] span")].map((el) => el.getBoundingClientRect()).map((r) => ({ x: r.left, y: r.top }));
      return { real, overlay, lines: new Set(real.map((p) => Math.round(p.y))).size };
    });
    expect(result.overlay).toHaveLength(result.real.length);
    result.overlay.forEach((o, i) => {
      expect(Math.abs(o.x - result.real[i].x)).toBeLessThan(0.6);
      expect(Math.abs(o.y - result.real[i].y)).toBeLessThan(0.6);
    });
    expect(result.lines).toBeGreaterThanOrEqual(1);
  });
});


