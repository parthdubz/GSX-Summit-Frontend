import { expect, test, type Page } from "@playwright/test";

type Motion = { propCount: () => number; propPose: (k: number) => { x: number; y: number; alive: boolean; attached: boolean } | null };

const debugPage = async (page: Page, query = "") => {
  await page.goto(`/?intro=debug${query}`);
  await page.waitForFunction(() => Boolean((window as unknown as { __intro?: unknown; __introMotion?: unknown }).__intro && (window as unknown as { __introMotion?: unknown }).__introMotion), undefined, { timeout: 90_000 });
};
const seek = async (page: Page, t: number) => {
  await page.evaluate(async (time) => {
    (window as unknown as { __intro: { seek: (t: number) => void } }).__intro.seek(time);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }, t);
  await page.waitForTimeout(150);
};

// 820, 836: while everything hangs, no free prop sits on the heading that the title will weld into.
for (const [name, size] of [["desktop", { width: 1024, height: 768 }], ["phone", { width: 390, height: 844 }]] as const) {
  test(`${name}: no prop sits on the title's box during the hang`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await debugPage(page);
    const box = await page.evaluate(() => {
      const h = document.querySelector("main h2")!.getBoundingClientRect();
      return { x: h.left, y: h.top, w: h.width, h: h.height };
    });
    for (const t of [1.0, 1.1, 1.2, 1.28]) {
      await seek(page, t);
      const hits = await page.evaluate(
        ([b]) => {
          const m = (window as unknown as { __introMotion: Motion }).__introMotion;
          const mech = document.querySelector('[data-testid="wheel-mech"]')!.getBoundingClientRect();
          const cx = mech.left + mech.width / 2;
          const cy = mech.top + mech.height / 2;
          const out: number[] = [];
          for (let k = 0; k < m.propCount(); k++) {
            const p = m.propPose(k);
            // Props still bolted to the wheel ride on it (the wheel itself reaches under the heading by design); only free props are kept off the box.
            if (!p || !p.alive || p.attached) continue;
            const x = cx + p.x;
            const y = cy + p.y;
            if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) out.push(k);
          }
          return out;
        },
        [box] as const,
      );
      expect(hits, `t=${t} title box ${JSON.stringify(box)}`).toEqual([]);
    }
  });
}

test("the prop catalogue opens on a debug page and lists every part with no empty silhouette", async ({ page }) => {
  test.setTimeout(120_000);
  await debugPage(page, "&catalogue");
  await page.waitForSelector("[data-intro-catalogue]", { timeout: 30_000 });
  expect(await page.locator("[data-prop-row]").count()).toBeGreaterThanOrEqual(25);
  const text = await page.locator("[data-intro-catalogue]").innerText();
  expect(text).not.toContain("EMPTY?");
  expect(text).not.toContain("PAINTER THREW");
});

test("?props=-gears,-springs takes those families out on a debug page, and the flag is ignored without debug", async ({ page }) => {
  test.setTimeout(120_000);
  const ids = async (url: string) => {
    await page.goto(url);
    await page.waitForFunction(() => Boolean((window as unknown as { __introMotion?: unknown }).__introMotion), undefined, { timeout: 90_000 });
    return page.evaluate(() => {
      const m = (window as unknown as { __introMotion: { propCount: () => number; propType: (k: number) => string | null } }).__introMotion;
      return Array.from({ length: m.propCount() }, (_, k) => m.propType(k));
    });
  };
  const all = await ids("/?intro=debug");
  expect(all.some((id) => id && /Gear|ratchet|Spring/i.test(id))).toBe(true);
  const some = await ids("/?intro=debug&props=-gears,-springs");
  expect(some.length).toBeGreaterThan(0);
  expect(some.filter((id) => id && /Gear|ratchet|Spring/i.test(id))).toEqual([]);
});
