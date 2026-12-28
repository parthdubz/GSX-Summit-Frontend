import { describe, expect, it } from "vitest";
import { loopDelta, normalizeDelta, snapIndex } from "@/lib/wheelMath";

describe("normalizeDelta", () => {
  it("takes the shortest way round", () => {
    expect(normalizeDelta(350)).toBe(-10);
    expect(normalizeDelta(-350)).toBe(10);
    expect(normalizeDelta(60)).toBe(60);
  });
});

describe("snapIndex", () => {
  it("stays put with no rotation or velocity", () => {
    expect(snapIndex(0, 0, 220, 60, 6)).toBe(0);
  });
  it("snaps a half-turned wheel to the nearest item", () => {
    expect(snapIndex(-65, 0, 220, 60, 6)).toBe(1);
  });
  it("lets velocity carry the wheel further and wraps around", () => {
    expect(snapIndex(0, 0.5, 220, 60, 6)).toBe(4);
    expect(snapIndex(-300, -0.5, 220, 60, 6)).toBe(1);
  });
});

describe("loopDelta", () => {
  it("returns the shortest signed step on a loop", () => {
    expect(loopDelta(0, 1, 6)).toBe(1);
    expect(loopDelta(0, 5, 6)).toBe(-1);
    expect(loopDelta(5, 0, 6)).toBe(1);
    expect(loopDelta(1, 4, 6)).toBe(3);
  });
});
