import { describe, expect, it } from "vitest";
import { GOLDEN, MAX_LINES, R_IN, R_OUT, curvePoint, lineAlpha, lineAngle, lineCount, smoothstep } from "@/lib/intro/fieldLines";

describe("field line curves", () => {
  it("starts at radius 70 and ends at radius 16", () => {
    for (let i = 0; i < 6; i++) {
      const [sx, sy] = curvePoint(i, 0, 0.5);
      const [ex, ey] = curvePoint(i, 1, 0.5);
      expect(Math.hypot(sx, sy)).toBeCloseTo(R_OUT, 3);
      expect(Math.hypot(ex, ey)).toBeCloseTo(R_IN, 3);
    }
  });
  it("mirrors in time under the reversed polarity", () => {
    const [ax, ay] = curvePoint(3, 0.3, 0.6, -1);
    const [bx, by] = curvePoint(3, 0.7, 0.6, 1);
    expect(ax).toBeCloseTo(bx, 9);
    expect(ay).toBeCloseTo(by, 9);
  });
  it("spaces the lines by the golden angle", () => {
    for (let i = 1; i < 10; i++) {
      const diff = (((lineAngle(i) - lineAngle(i - 1)) % 360) + 360) % 360;
      expect(diff).toBeCloseTo(GOLDEN, 2);
    }
  });
  it("uses 12 evenly spaced arcs in the low-power layout", () => {
    expect(lineAngle(5, true)).toBe(150);
  });
});

describe("field line count and alpha", () => {
  it("scales with charge and respects the device cap", () => {
    expect(lineCount(0, 40)).toBe(6);
    expect(lineCount(1, 40)).toBe(36);
    expect(lineCount(0.5, 40)).toBeGreaterThan(6);
    expect(lineCount(1, 16)).toBe(16);
    expect(lineCount(1, 8)).toBe(8);
    expect(lineCount(5, 100)).toBeLessThanOrEqual(MAX_LINES);
  });
  it("fades in at the outer end and out at the core", () => {
    expect(lineAlpha(0)).toBe(0);
    expect(lineAlpha(0.5)).toBe(1);
    expect(lineAlpha(1)).toBe(0);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
  });
});

import { attractBoost, dustAt, dustCount, headAt, lineFloat, phaseAt, phaseTable } from "@/lib/intro/fieldLines";

describe("field line heads, dust and attraction", () => {
  const table = phaseTable((t) => Math.min(1, t / 3.2), 6.4);

  it("tabulates head travel that only grows, so heads are a function of time", () => {
    for (let k = 1; k < table.length; k++) expect(table[k]).toBeGreaterThanOrEqual(table[k - 1]);
    expect(phaseAt(table, 2.5)).toBeCloseTo(phaseAt(table, 2.5), 12);
    expect(phaseAt(table, 3.4) - phaseAt(table, 3.2)).toBeGreaterThan(phaseAt(table, 3.0) - phaseAt(table, 2.8));
  });
  it("keeps head positions in 0 to 1, and different per line", () => {
    for (let i = 0; i < 40; i++) {
      const u = headAt(i, 3.7);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
    }
    expect(headAt(0, 1)).not.toBe(headAt(1, 1));
  });
  it("fades lines in continuously as the count grows", () => {
    expect(lineFloat(0, 40)).toBe(6);
    expect(lineFloat(1, 40)).toBe(36);
    expect(lineFloat(1, 8)).toBe(8);
    expect(lineFloat(0.5, 40)).toBeCloseTo(6 + 30 * 0.5 ** 0.8, 9);
  });
  it("has 40, 16 and 0 dust specks per tier", () => {
    expect(dustCount("full")).toBe(40);
    expect(dustCount("lite")).toBe(16);
    expect(dustCount("minimal")).toBe(0);
  });
  it("orbits at radius 22, then flicks inward into the core and vanishes", () => {
    const early = dustAt(3, 0.7);
    expect(early.r).toBeGreaterThan(20);
    expect(early.r).toBeLessThan(24);
    expect(early.alpha).toBeGreaterThan(0.2);
    const late = dustAt(3, 1.9);
    expect(late.alpha).toBe(0);
    expect(dustAt(3, 1.6).r).toBeLessThan(early.r);
    expect(dustAt(3, 0.1).alpha).toBe(0);
  });
  it("is deterministic and scrub-safe", () => {
    expect(dustAt(7, 1.3)).toEqual(dustAt(7, 1.3));
  });
  it("denser lines near a shard in flight, nothing without one", () => {
    const angles = new Float32Array([1]);
    expect(attractBoost(1, angles, 1)).toBeCloseTo(1, 6);
    expect(attractBoost(1 + Math.PI, angles, 1)).toBeLessThan(0.001);
    expect(attractBoost(1, angles, 0)).toBe(0);
  });
});
