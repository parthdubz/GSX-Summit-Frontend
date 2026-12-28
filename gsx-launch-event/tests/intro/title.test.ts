import { describe, expect, it } from "vitest";
import { letterAt } from "@/lib/intro/title";

describe("title letters", () => {
  it("starts hidden and ends welded in place at full size", () => {
    for (let i = 0; i < 14; i++) {
      expect(letterAt(i, 14, 0).opacity).toBe(0);
      const end = letterAt(i, 14, 1);
      [end.e, end.scale, end.opacity].forEach((v) => expect(v).toBeCloseTo(1, 9));
      expect(end.weld).toBeCloseTo(0, 9);
    }
  });
  it("lands the first letter before the last", () => {
    expect(letterAt(0, 14, 0.4).q).toBeGreaterThan(letterAt(13, 14, 0.4).q);
  });
  it("flashes while welding", () => {
    expect(letterAt(0, 14, 0.45 * 0.78).weld).toBeGreaterThan(0.3);
  });
});
