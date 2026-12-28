import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beatsFor } from "@/lib/intro/beats";
import { baseFor, flyCurve, pose, restCenterX, track, wheelCenter } from "@/lib/intro/camera";
import { eyebrowChars, FLY_END_S, flightShare, revealAt, timeAtFlight, TITLE_END_S, typedWidth, wheelCentreAt } from "@/lib/intro/reveal";
import { buildIntroTimeline, DURATIONS, labelTimes, LABELS, TOTAL } from "@/lib/intro/timeline";
import { clipFor, letterAt, letterDelay, letterOffset, shardPolygon } from "@/lib/intro/title";
import { INTRO_SECONDS, PRELUDE_S, TTL, TTL_SPECS, TUNING } from "@/lib/intro/tuning";

const VIEWPORTS: [number, number][] = [
  [1920, 1080],
  [1366, 768],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [844, 390],
  [2560, 1080],
  [320, 568],
];

describe("TTL tuning", () => {
  it("keeps every value inside its own range", () => {
    for (const [key, spec] of Object.entries(TTL_SPECS)) {
      expect(spec.value, key).toBeGreaterThanOrEqual(spec.min);
      expect(spec.value, key).toBeLessThanOrEqual(spec.max);
    }
  });
  it("the flight is the bullet-to-fly span of the label table", () => {
    expect(TTL.flyFromS).toBe(LABELS.bullet);
    expect(FLY_END_S).toBeCloseTo(LABELS.fly, 9);
  });
});

describe("the flight", () => {
  it("starts and ends at rest and never moves backwards on the way in", () => {
    expect(flyCurve(0)).toBe(0);
    expect(flyCurve(1)).toBe(1);
    let last = 0;
    for (let x = 0; x <= TTL.flyLandFraction; x += 0.001) {
      expect(flyCurve(x)).toBeGreaterThanOrEqual(last - 1e-12);
      last = flyCurve(x);
    }
  });
  it("overshoots by exactly 1.5% and then settles on the rest position", () => {
    let peak = 0;
    for (let x = 0; x <= 1; x += 0.0005) peak = Math.max(peak, flyCurve(x));
    expect(peak).toBeCloseTo(1.015, 4);
    expect(flyCurve(0.999)).toBeLessThan(1.0001);
    for (let x = TTL.flyLandFraction; x < 1; x += 0.001) expect(flyCurve(x + 0.001)).toBeLessThanOrEqual(flyCurve(x) + 1e-12);
  });
  it("has no jump in speed where the overshoot begins or ends", () => {
    const speed = (x: number) => (flyCurve(x + 1e-5) - flyCurve(x - 1e-5)) / 2e-5;
    expect(Math.abs(speed(TTL.flyLandFraction))).toBeLessThan(0.05);
    expect(Math.abs(speed(0.99999))).toBeLessThan(0.01);
  });
  it("leaves the wheel on the live resting position at 4.7 s and after, on every viewport", () => {
    for (const [vw, vh] of VIEWPORTS) {
      for (const compact of [false, true]) {
        const d = Math.min(vw, vh) * 0.8;
        for (const t of [FLY_END_S, 5.4, 6.4]) {
          const c = wheelCentreAt(t, d, compact, vw, vh);
          expect(Math.abs(c.x - restCenterX(d, compact)), `${vw}x${vh} t=${t}`).toBeLessThan(0.001);
          expect(Math.abs(c.y - vh / 2)).toBeLessThan(0.001);
        }
      }
    }
  });
  it("the overshoot is small: the wheel never passes its rest position by more than 1.5% of the travel plus the arc", () => {
    const vw = 1600;
    const vh = 900;
    const d = 700;
    const travel = vw / 2 - restCenterX(d, false);
    let min = Infinity;
    for (let t = 4; t <= 5; t += 0.005) min = Math.min(min, wheelCentreAt(t, d, false, vw, vh).x);
    expect(restCenterX(d, false) - min).toBeLessThanOrEqual(travel * 0.0151);
  });
  it("matches the camera pose used by the wheel beat", () => {
    const base = baseFor(700, false, 1600, 900);
    const cam = pose(base, track(4.3), 4.3, 1600, 900, 0);
    const { cx } = wheelCenter({ d: 700, vh: 900, dx: cam.dx, dy: cam.dy, k: cam.k, compact: false });
    expect(wheelCentreAt(4.3, 700, false, 1600, 900).x).toBeCloseTo(cx, 9);
  });
});

describe("reveal", () => {
  it("shows nothing until the wheel is past 60% of its flight, and the reveal time is not earlier", () => {
    const t60 = timeAtFlight(0.6);
    expect(flightShare(t60)).toBeCloseTo(0.6, 4);
    expect(TTL.revealAtS).toBeGreaterThanOrEqual(t60);
    expect(revealAt(TTL.revealAtS - 0.001).reveal).toBe(0);
    expect(revealAt(t60 - 0.01).reveal).toBe(0);
    expect(revealAt(TTL.revealAtS + TTL.revealSeconds).reveal).toBe(1);
  });
  it("beam, panel and buttons are all on before the intro ends", () => {
    const end = revealAt(TOTAL);
    expect(end).toMatchObject({ reveal: 1, beam: 1, brackets: 1, desc: 1, cta: 1, skip: 0 });
    expect(end.veil).toBe(0);
    expect(end.ctaPing).toBeCloseTo(0, 9);
  });
  it("the veil starts at the stage's 85% and lifts to nothing without a jump", () => {
    expect(revealAt(0).veil).toBe(TUNING.veilAlpha);
    expect(revealAt(TTL.veilFromS).veil).toBeCloseTo(TUNING.veilAlpha, 9);
    let last = TUNING.veilAlpha;
    for (let t = 0; t <= TOTAL; t += 0.01) {
      const v = revealAt(t).veil;
      expect(v).toBeLessThanOrEqual(last + 1e-9);
      expect(last - v).toBeLessThan(0.05);
      last = v;
    }
  });
  it("describes the title, description and CTA in order", () => {
    expect(revealAt(TITLE_END_S - 0.01).desc).toBe(0);
    expect(revealAt(TITLE_END_S + TTL.descSeconds).desc).toBe(1);
    expect(revealAt(TITLE_END_S + TTL.ctaDelayS - 0.01).cta).toBe(0);
    expect(TITLE_END_S + TTL.ctaDelayS + TTL.ctaSeconds).toBeLessThan(TOTAL);
  });
  it("fades the skip button from 5.4 s", () => {
    expect(revealAt(5.39).skip).toBe(1);
    expect(revealAt(5.4 + TTL.skipFadeSeconds).skip).toBe(0);
  });
  it("types the eyebrow one letter per 14 ms", () => {
    expect(eyebrowChars(TTL.eyebrowFromS - 0.001, 7)).toBe(0);
    expect(eyebrowChars(TTL.eyebrowFromS, 7)).toBe(1);
    expect(eyebrowChars(TTL.eyebrowFromS + 0.0141, 7)).toBe(2);
    expect(eyebrowChars(TTL.eyebrowFromS + 1, 7)).toBe(7);
    expect(typedWidth([10, 22, 31], 0)).toBe(0);
    expect(typedWidth([10, 22, 31], 2)).toBe(22);
    expect(typedWidth([10, 22, 31], 9)).toBe(31);
  });
  it("keeps the CSS distances equal to the tuning table", () => {
    const css = readFileSync("app/globals.css", "utf8");
    const block = css.slice(css.indexOf("/* intro:TTL */"), css.indexOf("/* /intro:TTL */"));
    expect(block).toContain(`* ${TTL.descRisePx}px`);
  });
});

describe("title weld", () => {
  it("the letters leave in order and the last one lands at the end", () => {
    const n = 14;
    expect(letterDelay(0, n)).toBe(0);
    expect(letterDelay(n - 1, n)).toBeCloseTo(TTL.titleSpread, 9);
    expect(letterAt(n - 1, n, 1).q).toBeCloseTo(1, 9);
    expect(letterAt(0, n, 0).opacity).toBe(0);
  });
  it("morphs from a shard to the glyph over 120 ms", () => {
    const n = 14;
    const seconds = (a: number, b: number) => ((b - a) * TTL.titleSeconds * (1 - TTL.titleSpread));
    const p = (q: number) => q * (1 - TTL.titleSpread);
    let start = -1;
    let end = -1;
    for (let q = 0; q <= 1.0001; q += 0.0005) {
      const m = letterAt(0, n, p(q)).morph;
      if (start < 0 && m > 0) start = q;
      if (end < 0 && m >= 1) end = q;
    }
    expect(seconds(start, end)).toBeCloseTo(TTL.shardMorphS, 1);
    expect(letterAt(0, n, p(0.3)).morph).toBe(0);
    expect(letterAt(0, n, 1).morph).toBe(1);
  });
  it("shards are the same every run and sit inside the glyph's box", () => {
    expect(shardPolygon(3)).toEqual(shardPolygon(3));
    expect(shardPolygon(3)).not.toEqual(shardPolygon(4));
    for (let i = 0; i < 14; i++) shardPolygon(i).forEach((v) => (expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(100)));
  });
  it("clips to the shard at 0 and not at all at 1", () => {
    const poly = shardPolygon(1);
    expect(clipFor(poly, 0)).toBe(`polygon(${[0, 2, 4, 6].map((k) => `${poly[k].toFixed(1)}% ${poly[k + 1].toFixed(1)}%`).join(",")})`);
    expect(clipFor(poly, 1)).toBe("none");
    expect(clipFor(poly, 0.5)).toContain("polygon(");
  });
  it("a letter sits at the wheel centre when it leaves and exactly on its place when it lands", () => {
    const from = { x: 100, y: 200 };
    const rest = { x: 700, y: 300 };
    const none = { x: 0, y: 0 };
    expect(letterOffset(0, from, rest, none)).toEqual({ x: -600, y: -100 });
    const landed = letterOffset(1, from, rest, { x: 40, y: 40 });
    expect(landed.x).toBeCloseTo(0, 9);
    expect(landed.y).toBeCloseTo(0, 9);
  });
  it("welds with a white glow that is gone by the time it lands", () => {
    expect(letterAt(0, 14, 0.45 * 0.78).weld).toBeGreaterThan(0.3);
    expect(letterAt(0, 14, 1).weld).toBeCloseTo(0, 9);
  });
});

describe("short cut", () => {
  beforeEach(() => vi.stubGlobal("document", { querySelector: () => null, querySelectorAll: () => [] }));
  afterEach(() => vi.unstubAllGlobals());
  it("squeezes the same labels into 2.5 s without changing their order", () => {
    const times = labelTimes("short");
    expect(DURATIONS.short).toBe(2.5);
    const names = Object.keys(LABELS) as (keyof typeof LABELS)[];
    for (let i = 1; i < names.length; i++) expect(times[names[i]]).toBeGreaterThan(times[names[i - 1]]);
    expect(times.pulse / DURATIONS.short).toBeCloseTo(LABELS.pulse / TOTAL, 9);
    expect(times.fly).toBeLessThan(times.reveal);
  });
  it("builds the same acts at a quicker speed: 2.5 s long, pulse at the squeezed label", () => {
    const tl = buildIntroTimeline({ mode: "short", beats: beatsFor("short"), onProgress: () => {}, onLabel: () => {}, onComplete: () => {} });
    expect(tl.duration()).toBeCloseTo(2.5, 6);
    const inner = tl.getChildren(false, false, true).find((child) => child.duration() > 5);
    expect(inner).toBeDefined();
    tl.seek(labelTimes("short").pulse, false);
    expect(inner!.time()).toBeCloseTo(LABELS.pulse, 6);
    tl.kill();
  });
  it("the full cut plays for INTRO_SECONDS of real time and keeps its labels in proportion", () => {
    const tl = buildIntroTimeline({ mode: "full", beats: beatsFor("full"), onProgress: () => {}, onLabel: () => {}, onComplete: () => {} });
    expect(tl.duration()).toBeCloseTo(INTRO_SECONDS, 6);
    expect(tl.labels.pulse).toBeCloseTo((LABELS.pulse + PRELUDE_S) * (INTRO_SECONDS / (TOTAL + PRELUDE_S)), 6);
    tl.kill();
  });
});
