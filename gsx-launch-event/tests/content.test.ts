import { describe, expect, it } from "vitest";
import { accentStyle } from "@/lib/accents";
import { sectionContentSchema } from "@/lib/content/types";
import { summarize } from "@/lib/content/summary";
import { NAV_ITEMS } from "@/lib/navConfig";

describe("nav content", () => {
  it("has unique ids and a valid document for every section", () => {
    const ids = NAV_ITEMS.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of NAV_ITEMS) {
      expect(sectionContentSchema.safeParse(item.content).success, item.id).toBe(true);
      expect(summarize(item.content).length, item.id).toBeGreaterThan(0);
    }
  });

  it("rejects content with an unknown section type", () => {
    expect(sectionContentSchema.safeParse({ type: "nope", title: "x" }).success).toBe(false);
  });

  it("themes every shade the UI uses for each accent", () => {
    for (const item of NAV_ITEMS) {
      const style = accentStyle(item.accent) as Record<string, string>;
      for (const shade of [50, 100, 200, 300, 400, 500, 700, 900]) {
        expect(style[`--color-violet-${shade}`], `${item.id} ${shade}`).toMatch(/^#/);
      }
    }
  });
});
