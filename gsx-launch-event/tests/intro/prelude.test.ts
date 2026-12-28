import { describe, expect, it } from "vitest";
import { PRE, preludeAt, spinFraction, spinSpeed } from "@/lib/intro/prelude";
import { PRELUDE_S } from "@/lib/intro/tuning";

describe("prelude (point, spin, blast)", () => {
  it("starts as nothing and ends exactly where the main timeline starts", () => {
    const a = preludeAt(0);
    expect(a.dot).toBe(0);
    expect(a.grow).toBeCloseTo(0.012, 6);
    expect(a.blast).toBe(0);
    const z = preludeAt(PRELUDE_S);
    expect(z.blast).toBe(1);
    expect(z.grow).toBeCloseTo(1, 6);
    expect(z.dot).toBe(0);
    expect(z.decor).toBe(0);
    expect(z.core).toBe(0);
    // The flash is completely over when the opening ends: nothing keeps writing it afterwards.
    expect(z.flash).toBe(0);
    // A whole number of turns, so the wheel ends upright.
    expect(preludeAt(PRELUDE_S).rot % 360).toBeCloseTo(0, 4);
    expect(preludeAt(PRELUDE_S).rot).toBeCloseTo(360 * PRE.turns, 4);
  });

  it("spins faster and faster until the blast, then slows to a stop", () => {
    let last = 0;
    for (let u = PRE.spinFrom + 0.01; u <= PRE.blastAt; u += 0.02) {
      const v = spinSpeed(u);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
    expect(spinSpeed(PRE.blastAt)).toBeGreaterThan(spinSpeed(PRE.blastAt - 0.4) * 1.5);
    expect(spinSpeed(PRELUDE_S - 0.001)).toBeLessThan(spinSpeed(PRE.blastAt) * 0.05);
    expect(spinFraction(PRE.spinFrom)).toBe(0);
    expect(spinFraction(PRELUDE_S)).toBeCloseTo(1, 6);
  });

  it("never spins past 80 degrees per frame at 60 fps, at the real speed of the full cut", () => {
    const realSecondsPerAuthoring = 17 / (6.4 + PRELUDE_S);
    const peakPerFrame = (spinSpeed(PRE.blastAt) / realSecondsPerAuthoring) / 60;
    expect(peakPerFrame).toBeGreaterThan(30);
    expect(peakPerFrame).toBeLessThan(80);
  });

  it("flashes exactly once, only at the blast, peaking at the tuned value", () => {
    let peak = 0;
    let rises = 0;
    let prev = 0;
    let up = false;
    for (let u = 0; u <= PRELUDE_S; u += 0.002) {
      const f = preludeAt(u).flash;
      peak = Math.max(peak, f);
      if (f > prev + 1e-6 && !up) {
        rises++;
        up = true;
      }
      if (f < prev - 1e-6) up = false;
      prev = f;
      if (u < PRE.blastAt - PRE.flashRise - 1e-6) expect(f).toBe(0);
    }
    expect(rises).toBe(1);
    expect(peak).toBeLessThanOrEqual(PRE.flashPeak + 1e-9);
    expect(peak).toBeGreaterThan(PRE.flashPeak * 0.95);
  });

  it("keeps the parts at home until the blast and has them all away when it is over", () => {
    expect(preludeAt(PRE.blastAt - 0.01).blast).toBe(0);
    expect(preludeAt(PRE.blastAt + PRE.blastSeconds).blast).toBeCloseTo(1, 6);
  });

  it("is a pure function of time", () => {
    expect(preludeAt(1.234)).toEqual(preludeAt(1.234));
  });
});
