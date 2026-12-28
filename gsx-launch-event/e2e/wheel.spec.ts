import { expect, test } from "@playwright/test";

// Pin the device hints so the machine running the tests never changes which effects tier a test sees.
const CAPABLE_DEVICE = () => {
  Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8, configurable: true });
  Object.defineProperty(navigator, "deviceMemory", { get: () => 8, configurable: true });
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(CAPABLE_DEVICE);
  await page.goto("/");
  await page.waitForSelector("button[aria-label='Overview']");
  // Set once the page's effects, and so its key and wheel listeners, are attached.
  await page.waitForSelector("main[data-ready]");
  // Lazy chunks (command palette) attach their key listeners once loaded.
  await page.waitForLoadState("networkidle");
});

test("browsing turns the wheel but only Enter changes the page", async ({ page }) => {
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("status")).toContainText("Arena");
  await expect(page.getByRole("region")).toHaveAttribute("aria-label", "Overview");
  expect(page.url()).not.toContain("#");

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#events$/);
  await expect(page.getByRole("region")).toHaveAttribute("aria-label", "Arena");
  await expect(page).toHaveTitle(/Arena/);
});

test("scrolling the wheel opens each section it lands on", async ({ page }) => {
  await page.mouse.move(100, 360);
  await page.mouse.wheel(0, 120);
  await expect(page).toHaveURL(/#events$/);
  await expect(page.getByRole("region")).toHaveAttribute("aria-label", "Arena");
});

test("number keys move the wheel and the palette opens a section", async ({ page }) => {
  await page.keyboard.press("4");
  await expect(page.getByRole("status")).toContainText("Sessions");

  await page.keyboard.press("Control+k");
  await page.getByRole("dialog").getByRole("combobox").or(page.getByPlaceholder("Jump to a section…")).fill("support");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#team$/);
});

test("the last visited section is remembered", async ({ page }) => {
  await page.keyboard.press("3");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#projects$/);
  // A query string forces a real reload; "/" alone would only drop the hash without reloading.
  await page.goto("/?again");
  await expect(page.getByRole("region")).toHaveAttribute("aria-label", "Leaderboard");
});

test("the machinery sits under the wheel UI, sharing its centre", async ({ page }) => {
  const mech = page.getByTestId("wheel-mech");
  await expect(mech.locator("path[fill='url(#wm-plate)']")).toHaveCount(12);
  await expect(mech.locator("[data-part=hazard]")).toHaveCount(0);
  await expect(mech.locator("[data-part=coolant]")).toHaveCount(1);
  await expect(mech.locator("[data-part=radar]")).toHaveCount(1);
  await expect(mech.locator("[data-part=crack]")).toHaveCount(12);
  await expect(mech.locator("[data-part=rivet]")).toHaveCount(12);
  await expect(mech.locator("[data-part=holoscan]")).toHaveCount(1);
  await expect(mech.locator("[data-part=glint]")).toHaveCount(1);
  await expect(mech.locator("textPath")).toHaveCount(1);
  const box = await mech.boundingBox();
  const wheel = await page.getByRole("group", { name: "Section wheel" }).boundingBox();
  expect(box).not.toBeNull();
  expect(wheel).not.toBeNull();
  // The wheel layer rotates, so compare centres (rotation keeps them).
  expect(Math.abs(box!.x + box!.width / 2 - (wheel!.x + wheel!.width / 2))).toBeLessThan(2);
  expect(Math.abs(box!.y + box!.height / 2 - (wheel!.y + wheel!.height / 2))).toBeLessThan(2);
});

test("? shows the shortcut help and Escape closes it", async ({ page }) => {
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("responses carry the security headers and no framework banner", async ({ page }) => {
  const response = await page.goto("/");
  const headers = response!.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toContain("object-src 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["strict-transport-security"]).toContain("max-age=");
  expect(headers["x-powered-by"]).toBeUndefined();
});

test("the strict CSP blocks nothing the page needs", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto("/?csp");
  await page.waitForSelector("main[data-ready]");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(problems).toEqual([]);
});

test("a malformed URL hash does not crash the page", async ({ page }) => {
  await page.goto("/?bad#%E0%A4%A");
  await page.waitForSelector("main[data-ready]");
  await expect(page.getByRole("region")).toHaveAttribute("aria-label", "Overview");
});

test("committing a section fires a shockwave that keeps running while the wheel shrinks", async ({ page }) => {
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#events$/);
  const states = await page.evaluate(
    () => document.querySelector("[data-wave]")?.getAnimations({ subtree: true }).map((a) => a.playState) ?? [],
  );
  expect(states.length).toBeGreaterThanOrEqual(2);
  expect(states.every((state) => state === "running" || state === "finished")).toBe(true);
});

const countRunningLoops = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && (a.effect?.getComputedTiming().iterations ?? 1) === Infinity).length);

test("a capable device keeps every effect", async ({ page }) => {
  await expect(page.locator("main")).not.toHaveAttribute("data-perf", /.+/);
  await expect(page.locator("[data-part=glint]")).toBeVisible();
  await expect(page.locator("[data-part=holoscan]")).toBeVisible();
});

test("a weak device gets the lite tier: no glow filters, no extra loops", async ({ page }) => {
  const fullLoops = await countRunningLoops(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 2, configurable: true }));
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  await expect(page.locator("main")).toHaveAttribute("data-perf", "low");
  await expect(page.locator("[data-part=glint]")).toBeHidden();
  await expect(page.locator("[data-part=holoscan]")).toBeHidden();
  const glow = await page.evaluate(() => [...document.querySelectorAll(".fx-glow")].filter((el) => getComputedStyle(el).filter !== "none").length);
  expect(glow).toBe(0);
  expect(await countRunningLoops(page)).toBeLessThan(fullLoops);
});

test("reduced motion gets the minimal tier with no looping animations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  await expect(page.locator("main")).toHaveAttribute("data-perf", "min");
  expect(await countRunningLoops(page)).toBe(0);
});

test("the palette can force an effects tier and the choice survives a reload", async ({ page }) => {
  await page.keyboard.press("Control+k");
  const group = page.getByRole("group", { name: "Visual effects" });
  await group.getByRole("button", { name: "Lite" }).click();
  await expect(page.locator("main")).toHaveAttribute("data-perf", "low");
  await page.reload();
  await page.waitForSelector("main[data-ready]");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("main")).toHaveAttribute("data-perf", "low");
  await page.keyboard.press("Control+k");
  await page.getByRole("group", { name: "Visual effects" }).getByRole("button", { name: "Auto" }).click();
  await expect(page.locator("main")).not.toHaveAttribute("data-perf", /.+/);
});

test("the shockwave button turns the effect off and the choice survives a reload", async ({ page }) => {
  const button = page.getByRole("button", { name: /Turn shockwave (on|off)/ });
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("wheel-wave")).toHaveCount(1);
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("wheel-wave")).toHaveCount(0);
  await page.reload();
  await page.waitForSelector("main[data-ready]");
  await expect(page.getByRole("button", { name: "Turn shockwave on" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("wheel-wave")).toHaveCount(0);
  await page.getByRole("button", { name: "Turn shockwave on" }).click();
  await expect(page.getByTestId("wheel-wave")).toHaveCount(1);
});

test("scrolling away from the wheel changes nothing", async ({ page }) => {
  await page.mouse.move(700, 360);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(600);
  await expect(page).not.toHaveURL(/#events$/);
  await page.mouse.move(100, 360);
  await page.mouse.wheel(0, 120);
  await expect(page).toHaveURL(/#events$/);
});

test("the wheel stays purple on every section", async ({ page }) => {
  const color = () => page.evaluate(() => getComputedStyle(document.querySelector("[data-wheel-frame=front]")!).getPropertyValue("--color-violet-500").trim());
  const first = await color();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    expect(await color()).toBe(first);
  }
});

test("the content panel covers almost the full height and most of the width", async ({ page }) => {
  const box = await page.locator("#content").boundingBox();
  const view = page.viewportSize()!;
  expect(box!.height / view.height).toBeGreaterThan(0.9);
  expect(box!.width / view.width).toBeGreaterThan(0.6);
  expect(box!.x + box!.width).toBeGreaterThan(view.width - 24);
});

for (const size of [{ width: 800, height: 700 }, { width: 1280, height: 720 }, { width: 1920, height: 1000 }]) {
  test(`icons sit in the lane between the pipe ring and the armour at ${size.width}px`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.waitForTimeout(800);
    const result = await page.evaluate(() => {
      const frame = document.querySelector<HTMLElement>("[data-wheel-frame=front]")!;
      const f = frame.getBoundingClientRect();
      const unit = f.width / 100;
      const cx = f.left + f.width / 2;
      const cy = f.top + f.height / 2;
      const sockets = [...document.querySelectorAll("[data-socket]")].map((el) => el.getBoundingClientRect());
      return [...document.querySelectorAll("[data-socket-decor] .reactor-bezel")].map((el, i) => {
        const r = el.getBoundingClientRect();
        const bx = r.left + r.width / 2;
        const by = r.top + r.height / 2;
        const d = Math.hypot(bx - cx, by - cy) / unit;
        // The bezel turns with the wheel, so its bounding box overstates its size; use the unrotated size.
        const half = ((el as HTMLElement).offsetWidth * (f.width / frame.offsetWidth)) / 2 / unit;
        const icon = sockets[i];
        return { inner: d - half, outer: d + half, off: Math.hypot(bx - (icon.left + icon.width / 2), by - (icon.top + icon.height / 2)) };
      });
    });
    expect(result).toHaveLength(6);
    for (const { inner, outer, off } of result) {
      expect(inner).toBeGreaterThan(31.5);
      expect(outer).toBeLessThan(43.6);
      expect(off).toBeLessThan(1.5);
    }
  });
}

test("hovering the wheel dims the screen and leaving restores it", async ({ page }) => {
  const dim = () => page.locator("[data-dim]").evaluate((el) => getComputedStyle(el).opacity);
  expect(await dim()).toBe("0");
  await page.mouse.move(100, 360);
  await expect.poll(dim).toBe("1");
  await page.mouse.move(900, 360);
  await expect.poll(dim).toBe("0");
});

test("the projection beam and the panel's frame lines are gone", async ({ page }) => {
  await expect(page.locator("#content ~ b.brackets")).toBeHidden();
  expect(await page.locator("#content").evaluate((el) => getComputedStyle(el).boxShadow)).toBe("none");
});
