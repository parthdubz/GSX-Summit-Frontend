import { describe, expect, it } from "vitest";
import {
  PANEL_COUNT,
  STARS,
  beatPeriod,
  beatPhase,
  beatTimes,
  chargeBeat,
  dollyAt,
  litPanels,
  panelArc,
  panelLevel,
  panelOnAt,
  readoutAlpha,
  readoutText,
  readoutValue,
  scanAlpha,
  scanProgress,
  starAppearAt,
  starCount,
  starZoom,
  swayAt,
} from "@/lib/intro/charge";
import { baseFor, pose, track } from "@/lib/intro/camera";
import { CHARGE, CHARGE_SPECS, LABELS } from "@/lib/intro/tuning";

describe("charge tuning", () => {
  it("stays inside its own ranges and agrees with the labels", () => {
    for (const [key, spec] of Object.entries(CHARGE_SPECS)) {
      expect(spec.value, key).toBeGreaterThanOrEqual(spec.min);
      expect(spec.value, key).toBeLessThanOrEqual(spec.max);
    }
    expect(CHARGE.fromS).toBe(LABELS.overcharge);
    expect(CHARGE.toS).toBe(LABELS.pulse);
  });
});

describe("34 rim panels", () => {
  it("light clockwise from the top, 8 steps, none after the pulse overlaps", () => {
    expect(PANEL_COUNT).toBe(8);
    expect(panelArc(0)[0]).toBeLessThan(-80);
    expect(panelArc(0)[0]).toBeGreaterThan(-90);
    for (let i = 1; i < PANEL_COUNT; i++) {
      expect(panelOnAt(i)).toBeGreaterThan(panelOnAt(i - 1));
      expect(panelArc(i)[0]).toBeGreaterThan(panelArc(i - 1)[0]);
    }
    expect(panelOnAt(7)).toBeLessThan(CHARGE.toS);
    expect(litPanels(CHARGE.fromS - 0.01)).toBe(0);
    expect(litPanels(CHARGE.fromS + 0.1)).toBe(2);
    expect(litPanels(CHARGE.toS - 0.01)).toBe(8);
  });
  it("flashes when it comes on, then rests, then is gone after the pulse", () => {
    const on = panelOnAt(3);
    expect(panelLevel(3, on - 0.01)).toBe(0);
    expect(panelLevel(3, on + CHARGE.panelRampS)).toBeGreaterThan(0.95);
    expect(panelLevel(3, on + 0.5)).toBeCloseTo(0.6, 3);
    expect(panelLevel(3, CHARGE.panelHoldUntilS + CHARGE.panelFadeS)).toBe(0);
  });
});

describe("35 scan", () => {
  it("passes once, top to bottom, in 0.9 s", () => {
    expect(scanProgress(CHARGE.fromS - 0.01)).toBeNull();
    expect(scanProgress(CHARGE.fromS)).toBeCloseTo(0, 6);
    expect(scanProgress(CHARGE.fromS + CHARGE.scanSeconds)).toBeCloseTo(1, 6);
    expect(scanProgress(CHARGE.fromS + CHARGE.scanSeconds + 0.01)).toBeNull();
    let prev = -1;
    for (let t = CHARGE.fromS; t <= CHARGE.fromS + CHARGE.scanSeconds; t += 0.02) {
      const p = scanProgress(t)!;
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
    expect(CHARGE.scanSeconds).toBe(0.9);
  });
  it("is dim at the edges and never brighter than the tuned alpha", () => {
    expect(scanAlpha(0)).toBe(0);
    expect(scanAlpha(1)).toBeCloseTo(0, 6);
    expect(scanAlpha(0.5)).toBeLessThanOrEqual(CHARGE.scanAlpha);
    expect(CHARGE.scanAlpha).toBeLessThanOrEqual(0.8);
  });
});

describe("36 read-outs", () => {
  it("are four lines of six characters", () => {
    for (const t of [2.31, 2.6, 3, 3.19]) for (let i = 0; i < 4; i++) expect(readoutText(i, t)).toMatch(/^(SYNC|CORE|RING|LOCK)\d\d$/);
    expect(["SYNC", "CORE", "RING", "LOCK"].map((_, i) => readoutText(i, 2.5).slice(0, 4))).toEqual(["SYNC", "CORE", "RING", "LOCK"]);
  });
  it("tick: the figures only change at the tick rate", () => {
    const dt = 1 / CHARGE.readoutHz;
    const start = Math.floor(2.6 * CHARGE.readoutHz) / CHARGE.readoutHz;
    expect(readoutValue(1, start + 0.6 * dt)).toBe(readoutValue(1, start + 0.1 * dt));
    expect(readoutValue(1, start + 0.1 * dt + 5 * dt)).not.toBe(readoutValue(1, start + 0.1 * dt));
  });
  it("settle at 99 and fade out at the pulse; lite does not tick", () => {
    expect(readoutValue(0, CHARGE.toS)).toBe("99");
    expect(readoutValue(3, CHARGE.toS)).toBe("99");
    expect(readoutAlpha(0, CHARGE.fromS - 0.01)).toBe(0);
    expect(readoutAlpha(3, 3.1)).toBe(1);
    expect(readoutAlpha(0, CHARGE.toS)).toBe(1);
    expect(readoutAlpha(0, CHARGE.toS + CHARGE.readoutFadeOutS)).toBe(0);
    expect(readoutValue(2, 2.6, "lite")).toBe(readoutValue(2, 3.1, "lite"));
  });
});

describe("37 heartbeat", () => {
  it("speeds from 1.1 s to 0.45 s a beat across the charge, smoothly", () => {
    expect(beatPeriod(CHARGE.beatFromS)).toBeCloseTo(1.1, 6);
    expect(beatPeriod(CHARGE.toS)).toBeCloseTo(0.45, 6);
    for (let t = 1.01; t < 3.2; t += 0.01) expect(beatPeriod(t)).toBeLessThan(beatPeriod(t - 0.01));
  });
  it("has a phase that is the integral of 1/period and never jumps", () => {
    let prev = beatPhase(1);
    expect(prev).toBeCloseTo(0, 6);
    for (let t = 1.001; t <= 3.2; t += 0.001) {
      const p = beatPhase(t);
      expect(p - prev).toBeGreaterThan(0);
      expect(p - prev).toBeLessThan(0.0025 / 0.45);
      prev = p;
    }
    // numerical integral agrees with the closed form
    let sum = 0;
    for (let t = 1; t < 3.2; t += 0.0005) sum += 0.0005 / beatPeriod(t + 0.00025);
    expect(beatPhase(3.2)).toBeCloseTo(sum, 2);
  });
  it("scales the core by 1 to 1.08 and not at all outside the charge", () => {
    let max = 0;
    for (let t = 1; t < 3.2; t += 0.004) {
      const v = chargeBeat(t);
      expect(v).toBeGreaterThanOrEqual(1);
      max = Math.max(max, v);
    }
    expect(max).toBeGreaterThan(1.07);
    expect(max).toBeLessThanOrEqual(1.08 + 1e-9);
    expect(chargeBeat(0.5)).toBe(1);
    expect(chargeBeat(3.2)).toBe(1);
  });
  it("gives the beat times for the sound, gaps shrinking from 1.1 to 0.45", () => {
    const times = beatTimes();
    expect(times[0]).toBeCloseTo(1, 6);
    expect(times[1] - times[0]).toBeGreaterThan(0.9);
    expect(times[1] - times[0]).toBeLessThan(1.1);
    for (let i = 2; i < times.length; i++) expect(times[i] - times[i - 1]).toBeLessThan(times[i - 1] - times[i - 2]);
    expect(times.at(-1)! - times.at(-2)!).toBeLessThan(0.6);
    expect(times.at(-1)!).toBeLessThan(3.2);
    times.forEach((at) => expect(beatPhase(at)).toBeCloseTo(Math.round(beatPhase(at)), 5));
  });
});

describe("38 stars", () => {
  it("grow from 40 to 160 across the charge, none are lost, half on lite, none on minimal", () => {
    expect(STARS).toHaveLength(160);
    expect(starCount(0)).toBe(40);
    expect(starCount(CHARGE.starsFromS)).toBe(40);
    expect(starCount(CHARGE.toS)).toBe(160);
    let prev = 0;
    for (let t = 0; t <= 4; t += 0.05) {
      const n = starCount(t);
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
    expect(starCount(0, "lite")).toBe(20);
    expect(starCount(CHARGE.toS, "lite")).toBe(80);
    expect(starCount(3, "minimal")).toBe(0);
    expect(starAppearAt(159)).toBeLessThanOrEqual(CHARGE.toS);
  });
  it("sits at the same places on every run and inside the screen", () => {
    STARS.forEach((s) => {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThan(1);
      expect(s.alpha).toBeLessThanOrEqual(1);
    });
    expect(STARS[0]).toEqual(STARS[0]);
  });
  it("slides outward a little while the camera dollies in", () => {
    expect(starZoom(2)).toBe(1);
    expect(starZoom(3.2)).toBeCloseTo(1 + CHARGE.starParallax * CHARGE.dolly, 6);
  });
});

describe("39 camera", () => {
  it("dollies in 12% across the charge", () => {
    expect(dollyAt(CHARGE.fromS)).toBe(1);
    expect(dollyAt(CHARGE.toS)).toBeCloseTo(1.12, 6);
    expect(track(CHARGE.toS).push).toBeCloseTo(dollyAt(CHARGE.toS), 6);
    expect(track(2.9).push).toBeCloseTo(dollyAt(2.9), 6);
  });
  it("sways at most 0.4%, from the charge on, and does not stop", () => {
    expect(swayAt(2)).toBeCloseTo(0, 12);
    let max = 0;
    let moving = 0;
    for (let t = 2.3; t < 6.4; t += 0.01) {
      max = Math.max(max, Math.abs(swayAt(t)));
      if (Math.abs(swayAt(t + 0.01) - swayAt(t)) > 1e-6) moving++;
    }
    expect(max).toBeLessThanOrEqual(0.004 + 1e-12);
    expect(max).toBeGreaterThan(0.0025);
    expect(moving).toBeGreaterThan(400);
  });
  it("shows in the pose before the fly and is gone when the wheel is home", () => {
    const base = baseFor(700, false, 1600, 900);
    const bare = (t: number) => base.k0 * track(t).push * (1 + 0.04 * track(t).settle) * (1 + track(t).breath);
    const t = 2.9;
    expect(pose(base, track(t), t, 1600, 900, 0).k / bare(t)).toBeCloseTo(1 + swayAt(t), 3);
    const home = pose(base, track(5), 5, 1600, 900, 0);
    expect(home.k).toBeCloseTo(1, 4);
  });
});
