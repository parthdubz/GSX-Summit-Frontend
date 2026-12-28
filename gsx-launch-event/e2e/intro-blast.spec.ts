import { expect, test, type Page } from "@playwright/test";

const debugPage = async (page: Page) => {
  await page.goto("/?intro=debug");
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown }).__intro), undefined, { timeout: 90_000 });
};
const seek = (page: Page, t: number) =>
  page.evaluate(async (time) => {
    (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }, t);

// Blast at -0.4 on the debug clock (authoring seconds; the flash peaks there). One real second is about 0.49 authoring seconds.
const BLAST = -0.4;
const real = (s: number) => s * 0.494;

const state = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector("main")!;
    const shock = document.querySelector<HTMLElement>("[data-intro-shock]")!;
    const shards = document.querySelector<SVGElement>("[data-intro-shards]")!;
    const embers = document.querySelector<HTMLElement>("[data-intro-embers]")!;
    return {
      chroma: main.hasAttribute("data-intro-chroma"),
      chromaPx: main.style.getPropertyValue("--intro-chroma"),
      thump: main.hasAttribute("data-intro-thump"),
      thumpK: Number(main.style.getPropertyValue("--intro-thump") || 1),
      shockVisible: shock.style.visibility === "visible",
      shockOpacity: Number(shock.style.opacity),
      shockScale: Number(/scale\(([\d.]+)\)/.exec(shock.style.transform)?.[1] ?? 0),
      shardsVisible: shards.style.visibility === "visible",
      shardCount: shards.children.length,
      shardsMoved: new Set(Array.from(shards.children).map((l) => l.getAttribute("transform"))).size,
      embersVisible: embers.style.visibility === "visible",
      emberCount: embers.children.length,
      emberLit: Array.from(embers.children).filter((e) => Number((e as HTMLElement).style.opacity) > 0.05).length,
      frameFilter: getComputedStyle(document.querySelector("[data-wheel-frame='back']")!).filter,
    };
  });

test("nothing of the blast shows before it, and each piece has its own element", async ({ page }) => {
  await debugPage(page);
  await seek(page, BLAST - 0.3);
  const s = await state(page);
  expect(s.shardCount).toBe(24);
  expect(s.emberCount).toBe(30);
  expect(s.shockVisible).toBe(false);
  expect(s.shardsVisible).toBe(false);
  expect(s.embersVisible).toBe(false);
  expect(s.thump).toBe(false);
  expect(s.chroma).toBe(false);
  for (const sel of ["[data-intro-shock]", "[data-intro-shards]", "[data-intro-embers]"]) {
    const info = await page.locator(sel).evaluate((el) => ({ z: Number(getComputedStyle(el).zIndex), pe: getComputedStyle(el).pointerEvents, aria: el.getAttribute("aria-hidden") }));
    expect(info.pe).toBe("none");
    expect(info.aria).toBe("true");
    expect(info.z).toBeGreaterThan(63);
  }
});

test("at the blast: split, thump, ring, pieces and embers; later they settle and go out", async ({ page }) => {
  await debugPage(page);
  await seek(page, BLAST);
  const at = await state(page);
  expect(at.chroma).toBe(true);
  expect(parseFloat(at.chromaPx)).toBeGreaterThan(5);
  expect(at.frameFilter).toContain("drop-shadow");
  expect(at.thump).toBe(true);
  expect(at.thumpK).toBeCloseTo(1.015, 3);
  expect(at.shardsVisible).toBe(true);
  expect(at.embersVisible).toBe(true);

  await seek(page, BLAST + 0.035 + real(0.35));
  const later = await state(page);
  expect(later.shockVisible).toBe(true);
  expect(later.shockScale).toBeGreaterThan(0.3);
  expect(later.chroma).toBe(false);
  expect(later.thump).toBe(false);
  expect(later.shardsMoved).toBe(24);
  expect(later.emberLit).toBeGreaterThan(20);

  await seek(page, BLAST + 0.035 + real(1.2));
  const ring = await state(page);
  expect(ring.shockScale).toBeGreaterThan(later.shockScale);
  expect(ring.shockOpacity).toBeLessThan(later.shockOpacity);

  await seek(page, BLAST + 0.035 + real(2.2));
  const end = await state(page);
  expect(end.shockVisible).toBe(false);
  expect(end.embersVisible).toBe(false);
});

test("the ring and the pieces never add a full-screen flash, and scrubbing back clears them", async ({ page }) => {
  await debugPage(page);
  await seek(page, BLAST + 0.1);
  const box = await page.locator("[data-intro-shock]").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { w: r.width, op: Number(getComputedStyle(el).opacity) };
  });
  expect(box.op).toBeLessThanOrEqual(0.7);
  const blast = await page.evaluate(() => Number(getComputedStyle(document.querySelector("[data-intro-blast]")!).opacity));
  expect(blast).toBeLessThanOrEqual(0.9);
  await seek(page, BLAST - 0.5);
  const back = await state(page);
  expect(back.shockVisible || back.shardsVisible || back.embersVisible || back.chroma || back.thump).toBe(false);
});

test("hit-stop: the blast's effects hang for 70 ms at the flash peak, then run on", async ({ page }) => {
  await debugPage(page);
  await seek(page, BLAST);
  const a = await state(page);
  await seek(page, BLAST + 0.03);
  const held = await state(page);
  expect(held.thumpK).toBe(a.thumpK);
  await seek(page, BLAST + 0.06);
  expect((await state(page)).thumpK).toBeLessThan(a.thumpK);
});
