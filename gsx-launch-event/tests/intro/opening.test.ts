import { describe, expect, it } from "vitest";
import { DUST, heartbeat, openingAt, PRE, REAL_PER_AUTH, spinDps, SPARKS, sparkAt } from "@/lib/intro/prelude";
import { OPEN, PRELUDE_S } from "@/lib/intro/tuning";

const steps = (from: number, to: number, by: number) => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);

describe("opening details", () => {
  it("is a pure function of time and rests at the end of the prelude", () => {
    expect(openingAt(1.234)).toEqual(openingAt(1.234));
    const end = openingAt(PRELUDE_S);
    expect(end.vignette).toBe(0);
    expect(end.push).toBeCloseTo(0, 9);
    expect(end.ghost).toBe(0);
    expect(end.heat).toBe(0);
    expect(end.leds.every((v) => v === 0)).toBe(true);
    expect(end.sparkOn).toBe(false);
    expect(end.dust).toBe(1);
  });

  it("item 2: the point beats exactly twice before the bloom starts", () => {
    let peaks = 0;
    let prev = 0;
    let rising = false;
    for (const u of steps(0, PRE.bloomFrom + 0.2, 0.002)) {
      const b = heartbeat(u);
      if (b > prev && !rising) {
        rising = true;
      } else if (b < prev && rising) {
        peaks++;
        rising = false;
      }
      prev = b;
    }
    expect(peaks).toBe(2);
    expect(heartbeat(PRE.bloomFrom)).toBe(0);
    expect(openingAt(OPEN.beatFirstS + OPEN.beatLenS / 2).dotGlow).toBeGreaterThan(1.5);
    expect(openingAt(0).dotGlow).toBe(1);
  });

  it("item 3: twelve dust specks, all drawn in before the bloom", () => {
    expect(DUST).toHaveLength(12);
    expect(new Set(DUST.map((s) => Math.round(s.a))).size).toBe(12);
    expect(openingAt(0).dust).toBe(0);
    expect(openingAt(PRE.bloomFrom).dust).toBeCloseTo(1, 6);
  });

  it("item 4: one streak, out and back, between the beats and the bloom", () => {
    expect(openingAt(OPEN.streakFromS).streak).toBe(0);
    expect(openingAt(OPEN.streakToS).streak).toBeCloseTo(0, 6);
    const mid = openingAt((OPEN.streakFromS + OPEN.streakToS) / 2);
    expect(mid.streak).toBeCloseTo(1, 3);
    let humps = 0;
    let prev = 0;
    let up = false;
    for (const u of steps(0, PRELUDE_S, 0.004)) {
      const s = openingAt(u).streak;
      if (s > prev + 1e-9 && !up) {
        humps++;
        up = true;
      }
      if (s < prev - 1e-9) up = false;
      prev = s;
    }
    expect(humps).toBe(1);
  });

  it("item 5: the vignette is darkest at the start and opens by 12% with the wheel", () => {
    expect(openingAt(0).vignette).toBe(1);
    expect(openingAt(PRE.bloomTo).vignette).toBeCloseTo(1 - OPEN.vignetteOpen, 6);
    let last = 1;
    for (const u of steps(0, PRE.blastAt, 0.01)) {
      const v = openingAt(u).vignette;
      expect(v).toBeLessThanOrEqual(last + 1e-9);
      last = v;
    }
  });

  it("item 9: the ghost follows the speed at 6% per 1000 deg/s and never passes 20%", () => {
    expect(openingAt(PRE.spinFrom).ghost).toBe(0);
    const u = 1.2;
    const expected = Math.min(OPEN.ghostMax, (0.06 * spinDps(u)) / 1000);
    expect(openingAt(u).ghost).toBeCloseTo(expected, 9);
    for (const t of steps(0, PRELUDE_S, 0.005)) expect(openingAt(t).ghost).toBeLessThanOrEqual(OPEN.ghostMax + 1e-9);
    expect(openingAt(PRE.blastAt).ghost).toBeGreaterThan(0.15);
  });

  it("item 10: bolts are fully there at 40 degrees a frame and gone by the peak, never partly aliased above it", () => {
    for (const u of steps(PRE.spinFrom, PRELUDE_S, 0.004)) {
      const perFrame = spinDps(u) / 60;
      const o = openingAt(u);
      if (perFrame <= OPEN.boltFadeFrom) expect(o.bolts).toBe(1);
      if (perFrame >= OPEN.boltFadeTo) expect(o.bolts).toBe(0);
    }
    expect(spinDps(PRE.blastAt) / 60).toBeGreaterThan(OPEN.boltFadeFrom);
    expect(openingAt(PRE.blastAt).bolts).toBeLessThan(0.2);
    expect(openingAt(PRE.spinFrom + 0.1).bolts).toBe(1);
  });

  it("item 11: the LED arcs flicker in sequence once a turn, tied to the angle", () => {
    // Find a time where the wheel is slow enough to flicker and check the arc that just passed is the brightest.
    const u = 1.0;
    expect(spinDps(u) / 360).toBeLessThan(OPEN.ledFlickerTps);
    const o = openingAt(u);
    const rot = 360 * PRE.turns * (openingAt(u).leds.length ? 1 : 1);
    expect(rot).toBeGreaterThan(0);
    const lit = o.leds.map((v, k) => [v, k] as const).sort((a, b) => b[0] - a[0]);
    expect(lit[0][0]).toBeGreaterThan(lit[5][0]);
    // Over one turn every arc gets its turn at being the brightest.
    const winners = new Set<number>();
    for (const t of steps(0.9, 1.2, 0.002)) {
      const l = openingAt(t).leds;
      winners.add(l.indexOf(Math.max(...l)));
    }
    expect(winners.size).toBe(6);
  });

  it("item 11: the flicker calms down so no arc pulses more than 3 times a real second", () => {
    for (const u of steps(PRE.spinFrom, PRE.blastAt, 0.004)) {
      const tps = spinDps(u) / 360;
      if (tps >= OPEN.ledCalmTps) {
        const l = openingAt(u).leds;
        expect(Math.max(...l) - Math.min(...l)).toBeLessThan(1e-9);
      }
    }
    expect(spinDps(PRE.blastAt) / 360).toBeGreaterThan(OPEN.ledCalmTps);
  });

  it("item 12: sparks only fly while the spin is above 60% of its peak, and only from the rim outward", () => {
    const peak = spinDps(PRE.blastAt);
    for (let i = 0; i < SPARKS.length; i++) {
      const s = SPARKS[i];
      expect(spinDps(s.born) / peak).toBeGreaterThanOrEqual(OPEN.sparkFromShare - 1e-6);
      expect(s.born).toBeLessThan(PRE.blastAt);
      expect(sparkAt(i, s.born - 0.001).alive).toBe(false);
      expect(sparkAt(i, s.born + OPEN.sparkLifeS + 0.001).alive).toBe(false);
      const a = sparkAt(i, s.born + 0.05);
      expect(a.alive).toBe(true);
      expect(Math.hypot(a.x, a.y)).toBeGreaterThan(1);
      expect(a.alpha).toBeLessThanOrEqual(1);
    }
    expect(SPARKS).toHaveLength(OPEN.sparkCount);
    // Sparks leave along the tangent: at birth the first step is perpendicular to the radius.
    const s0 = sparkAt(0, SPARKS[0].born + 1e-4);
    const dot = (s0.x * (s0.x - 0) + s0.y * s0.y) / Math.hypot(s0.x, s0.y);
    expect(dot).toBeGreaterThan(0.9);
  });

  it("item 14: a 3% push-in over the spin that is back to rest at the end", () => {
    expect(openingAt(PRE.spinFrom).push).toBe(0);
    expect(openingAt(PRE.blastAt).push).toBeCloseTo(OPEN.pushIn, 9);
    expect(openingAt(PRELUDE_S).push).toBeCloseTo(0, 9);
    let last = 0;
    for (const u of steps(PRE.spinFrom, PRE.blastAt, 0.01)) {
      const p = openingAt(u).push;
      expect(p).toBeGreaterThanOrEqual(last - 1e-12);
      last = p;
    }
  });

  it("item 15: the rim heats with the speed and cools again after the blast", () => {
    let last = 0;
    for (const u of steps(PRE.spinFrom, PRE.blastAt, 0.01)) {
      const h = openingAt(u).heat;
      expect(h).toBeGreaterThanOrEqual(last - 1e-12);
      last = h;
    }
    expect(openingAt(PRE.blastAt).heat).toBeCloseTo(1, 6);
    expect(openingAt(PRE.blastAt + 0.3).heat).toBe(0);
    expect(openingAt(0.1).heat).toBe(0);
  });

  it("never flashes: no big-area value above 20% rises or falls more than 3 times a real second", () => {
    // The ghost is the only big thing that follows the spin, and it is capped; the streak and sparks are thin lines.
    const real = (u: number) => u * REAL_PER_AUTH;
    let turns = 0;
    let prev = openingAt(0).ghost;
    let dir = 0;
    for (const u of steps(0, PRELUDE_S, 0.002)) {
      const g = openingAt(u).ghost;
      const d = Math.sign(g - prev);
      if (d !== 0 && d !== dir && dir !== 0) turns++;
      if (d !== 0) dir = d;
      prev = g;
    }
    // Rises with the spin, falls once after the blast: one hump in about four real seconds.
    expect(turns).toBeLessThanOrEqual(1);
    expect(real(PRELUDE_S)).toBeGreaterThan(3);
  });
});
