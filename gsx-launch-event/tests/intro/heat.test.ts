import { describe, expect, it } from "vitest";
import { heatColor, parseAccent } from "@/lib/intro/heat";

describe("heatColor", () => {
  it("runs cold teal, ice blue, white-hot, then the accent", () => {
    expect(heatColor(0)).toBe("rgb(14, 124, 134)");
    expect(heatColor(0.45)).toBe("rgb(63, 215, 224)");
    expect(heatColor(0.8)).toBe("rgb(255, 255, 255)");
    expect(heatColor(1, [168, 85, 247])).toBe("rgb(168, 85, 247)");
  });
  it("ends white when no accent is given", () => {
    expect(heatColor(1)).toBe("rgb(255, 255, 255)");
  });
  it("clamps out-of-range values", () => {
    expect(heatColor(-3)).toBe(heatColor(0));
    expect(heatColor(9)).toBe(heatColor(1));
  });
  it("warms monotonically in red up to white-hot", () => {
    let last = -1;
    for (let h = 0; h <= 0.8; h += 0.05) {
      const red = Number(heatColor(h).match(/\d+/)![0]);
      expect(red).toBeGreaterThanOrEqual(last);
      last = red;
    }
  });
});

describe("parseAccent", () => {
  it("reads hex and rgb forms", () => {
    expect(parseAccent("#a855f7")).toEqual([168, 85, 247]);
    expect(parseAccent("rgb(168 85 247)")).toEqual([168, 85, 247]);
    expect(parseAccent("rgb(10, 20, 30)")).toEqual([10, 20, 30]);
  });
  it("falls back when the value is empty or unreadable", () => {
    expect(parseAccent("")).toEqual([168, 85, 247]);
    expect(parseAccent("oklch(0.7 0.2 300)")).toEqual([168, 85, 247]);
  });
});
