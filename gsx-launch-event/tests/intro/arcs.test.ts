import { describe, expect, it } from "vitest";
import { ARC_SEGMENTS, arcAngle, arcBrightness, arcCount, arcPoints, arcStep } from "@/lib/intro/arcs";

describe("tesla arcs", () => {
  it("starts above heat 0.7 and never shows more than 3", () => {
    expect(arcCount(0.7)).toBe(0);
    expect(arcCount(0.5)).toBe(0);
    expect(arcCount(0.75)).toBe(1);
    expect(arcCount(0.85)).toBe(2);
    expect(arcCount(1)).toBe(3);
    expect(arcCount(5)).toBe(3);
  });
  it("re-randomises every 60 ms from a fixed seed", () => {
    expect(arcStep(0)).toBe(0);
    expect(arcStep(0.059)).toBe(0);
    expect(arcStep(0.06)).toBe(1);
    expect(Array.from(arcPoints(0, 5))).toEqual(Array.from(arcPoints(0, 5)));
    expect(Array.from(arcPoints(0, 5))).not.toEqual(Array.from(arcPoints(0, 6)));
    expect(Array.from(arcPoints(0, 5))).not.toEqual(Array.from(arcPoints(1, 5)));
  });
  it("is a jagged polyline from the core to just inside a plate", () => {
    const p = arcPoints(1, 9);
    expect(p).toHaveLength(2 * (ARC_SEGMENTS + 1));
    expect(Math.hypot(p[0], p[1])).toBeCloseTo(13, 3);
    expect(Math.hypot(p[2 * ARC_SEGMENTS], p[2 * ARC_SEGMENTS + 1])).toBeCloseTo(42, 3);
    const mid = Math.hypot(p[8], p[9]);
    expect(mid).toBeGreaterThan(13);
    expect(mid).toBeLessThan(43);
    // Jagged: the middle points are not on the straight line from end to end.
    const a = arcAngle(1, 9);
    const off = Math.abs(-Math.sin(a) * p[8] + Math.cos(a) * p[9]);
    expect(off).toBeGreaterThan(0);
  });
  it("reaches for one of the 12 plates and holds it for four steps", () => {
    for (let step = 0; step < 40; step++) {
      const deg = (arcAngle(0, step) * 180) / Math.PI;
      expect((deg - 15) % 30).toBeCloseTo(0, 6);
    }
    expect(arcAngle(0, 4)).toBe(arcAngle(0, 7));
  });
  it("brightens with heat", () => {
    expect(arcBrightness(0.7)).toBe(0);
    expect(arcBrightness(1)).toBe(1);
    expect(arcBrightness(0.85)).toBeGreaterThan(arcBrightness(0.75));
  });
});
