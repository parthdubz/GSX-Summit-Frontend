import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { BOOT_CSS } from "@/lib/intro/boot";
import { TUNING } from "@/lib/intro/tuning";

const css = readFileSync(path.join(__dirname, "../../app/globals.css"), "utf8");
const gz = (text: string) => gzipSync(text).length / 1024;

describe("intro CSS budget", () => {
  it("keeps the intro CSS, boot cover included, inside the budget", () => {
    const start = css.indexOf("/* Intro on the real wheel");
    expect(start).toBeGreaterThan(0);
    const introCss = css.slice(start) + BOOT_CSS;
    expect(gz(introCss)).toBeLessThan(TUNING.budgetCssKB);
  });
  it("marks the foundation block so it can be found and removed as one piece", () => {
    expect(css).toContain("/* intro:FND */");
    expect(css).toContain("/* /intro:FND */");
  });
});

describe("intro code rules", () => {
  const read = (rel: string) => readFileSync(path.join(__dirname, "../..", rel), "utf8");
  const list = (dir: string) => readdirSync(path.join(__dirname, "../..", dir)).filter((name) => name.endsWith(".ts") || name.endsWith(".tsx")).map((name) => `${dir}/${name}`);
  const files = [...list("lib/intro"), ...list("lib/intro/beats"), ...list("components/intro"), "hooks/useIntro.ts"];
  it("uses no setInterval, only the GSAP ticker", () => {
    for (const file of files) expect(read(file), file).not.toMatch(/setInterval\(/);
  });
  it("reads no layout in the stage's per-frame function", () => {
    const stage = read("components/intro/IntroStage.tsx");
    const tick = stage.slice(stage.indexOf("const tick ="), stage.indexOf("gsap.ticker.add(tick)"));
    expect(tick).not.toMatch(/getBoundingClientRect|offsetWidth|offsetHeight|getComputedStyle/);
  });
  it("loads the stage and runtime lazily, never statically from the page", () => {
    const page = read("app/page.tsx");
    expect(page).not.toMatch(/from "@\/components\/intro\/IntroStage"/);
    expect(read("hooks/useIntro.ts")).not.toMatch(/^import (?!type)[^\n]*from "@\/lib\/intro\/(runtime|beats|timeline|clock)"/m);
    expect(read("lib/intro/loader.ts")).toMatch(/import\("@\/components\/intro\/IntroStage"\)/);
  });
});
