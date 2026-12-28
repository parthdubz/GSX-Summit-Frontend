import { describe, expect, it } from "vitest";
import { crossings, satelliteSpin } from "@/lib/gears";

describe("satelliteSpin", () => {
  it("satisfies the rolling condition for any carrier and ring angles", () => {
    const carrier = 75;
    const ring = -12;
    const spin = satelliteSpin(carrier, ring, 36, 12);
    expect((spin - carrier) * 12).toBeCloseTo(-(ring - carrier) * 36);
  });

  it("has a fixed ring turn the satellite by carrier * (1 + ringTeeth / planetTeeth)", () => {
    expect(satelliteSpin(10, 0, 36, 12)).toBeCloseTo(40);
  });

  it("stands still when nothing moves", () => {
    expect(satelliteSpin(0, 0, 36, 12)).toBe(0);
  });
});

describe("crossings", () => {
  it("counts tooth boundaries passed in either direction", () => {
    expect(crossings(0, 29, 30)).toBe(0);
    expect(crossings(29, 31, 30)).toBe(1);
    expect(crossings(31, 29, 30)).toBe(1);
    expect(crossings(-1, 61, 30)).toBe(3);
  });
});
