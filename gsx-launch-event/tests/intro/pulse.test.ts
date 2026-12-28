import { describe, expect, it } from "vitest";
import { pose, track, type Base } from "@/lib/intro/camera";
import {
  backlightAt,
  crackFlash,
  dimAt,
  emberAlpha,
  emberRadius,
  exhaleGlow,
  flashAt,
  FLASH_TIMES,
  flashesPerSecond,
  fxTime,
  hitPose,
  makeEmbers,
  makeSparks,
  MAX_FLASHES_PER_SECOND,
  pipePulse,
  PULSE_S,
  ringAt,
  rivetPop,
  sparkAt,
  speedLineAt,
  splitPx,
} from "@/lib/intro/pulse";
import { LABELS } from "@/lib/intro/tuning";

describe("pulse timing", () => {
  it("exports the pulse as the label time", () => {
    expect(PULSE_S).toBe(LABELS.pulse);
    expect(PULSE_S).toBe(3.2);
  });
  it("hit-stop holds the effects clock for exactly 80 ms and the timeline keeps its own time", () => {
    expect(fxTime(3.19)).toBe(3.19);
    expect(fxTime(3.2)).toBe(3.2);
    expect(fxTime(3.24)).toBeCloseTo(3.2, 9);
    expect(fxTime(3.28)).toBeCloseTo(3.2, 9);
    expect(fxTime(3.38)).toBeCloseTo(3.3, 9);
    expect(fxTime(5)).toBeCloseTo(4.92, 9);
    for (let t = 0; t < 6.4; t += 0.01) expect(fxTime(t + 0.01)).toBeGreaterThanOrEqual(fxTime(t));
  });
});

describe("photosensitivity", () => {
  it("never flashes above 40% opacity, and the flash has decayed after 320 ms", () => {
    let peak = 0;
    for (let t = 0; t < 6.4; t += 0.001) peak = Math.max(peak, flashAt(t));
    expect(peak).toBeLessThanOrEqual(0.4);
    expect(peak).toBeGreaterThan(0.2);
    expect(flashAt(3.2 + 0.32)).toBeCloseTo(0, 6);
    expect(flashAt(3.19)).toBe(0);
  });
  it("has one flash event and never more than 3 per second", () => {
    expect(FLASH_TIMES).toHaveLength(1);
    expect(flashesPerSecond(FLASH_TIMES)).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
    expect(flashesPerSecond([1, 1.2, 1.4, 1.6])).toBe(4);
  });
  it("keeps every overlay mild: the pre-pulse dim stays at 70% brightness or more", () => {
    let peak = 0;
    for (let t = 0; t < 6.4; t += 0.001) peak = Math.max(peak, dimAt(t));
    expect(peak).toBeLessThanOrEqual(0.3 + 1e-9);
    expect(dimAt(3.07)).toBe(0);
    expect(dimAt(3.2)).toBe(0);
    expect(dimAt(3.19)).toBeGreaterThan(0.25);
  });
  it("has no camera hit at all with zero strength (reduced motion, minimal tier)", () => {
    for (let t = 3; t < 4; t += 0.005) expect(hitPose(t, 0)).toEqual({ dx: 0, dy: 0, rot: 0, k: 1 });
  });
});

describe("camera hit", () => {
  it("stays inside 10 px, 0.5 degrees and +3.5% scale, and decays to nothing over 550 ms", () => {
    let dx = 0;
    let rot = 0;
    let k = 1;
    for (let t = 3.2; t < 3.8; t += 0.001) {
      const h = hitPose(t);
      dx = Math.max(dx, Math.abs(h.dx));
      rot = Math.max(rot, Math.abs(h.rot));
      k = Math.max(k, h.k);
    }
    expect(dx).toBeLessThanOrEqual(10);
    expect(dx).toBeGreaterThan(5);
    expect(rot).toBeLessThanOrEqual(0.5);
    expect(k).toBeLessThanOrEqual(1.035);
    expect(k).toBeGreaterThan(1.02);
    expect(hitPose(3.2 + 0.55)).toEqual({ dx: 0, dy: 0, rot: 0, k: 1 });
    expect(hitPose(3.19)).toEqual({ dx: 0, dy: 0, rot: 0, k: 1 });
  });
  it("is deterministic and part of the one camera pose", () => {
    expect(hitPose(3.3)).toEqual(hitPose(3.3));
    const base: Base = { dx0: 400, k0: 1.2 };
    const without = pose(base, track(3.3), 3.3, 1280, 720, 0);
    const withHit = pose(base, track(3.3), 3.3, 1280, 720, 1);
    expect(withHit.k).toBeGreaterThan(without.k);
    expect(withHit.dx).not.toBe(without.dx);
    const rest = pose(base, track(5), 5, 1280, 720, 1);
    expect(rest).toEqual(pose(base, track(5), 5, 1280, 720, 0));
  });
});

describe("shockwave, speed lines, sparks and embers", () => {
  it("fires rings at 0, 100 and 220 ms that travel to the edge and fade", () => {
    expect(ringAt(0, 3.19).alpha).toBe(0);
    expect(ringAt(0, 3.2 + 0.001).alpha).toBeGreaterThan(0.9);
    expect(ringAt(1, 3.2 + 0.09).alpha).toBe(0);
    expect(ringAt(1, 3.2 + 0.11).alpha).toBeGreaterThan(0.3);
    expect(ringAt(2, 3.2 + 0.21).alpha).toBe(0);
    expect(ringAt(2, 3.2 + 0.23).alpha).toBeGreaterThan(0.2);
    expect(ringAt(0, 3.2 + 0.8).alpha).toBeLessThan(1e-6);
    expect(ringAt(0, 3.2 + 0.79).radius).toBeGreaterThan(0.99);
    expect(ringAt(0, 3.3).width).toBeGreaterThan(ringAt(2, 3.45).width);
  });
  it("runs a 200 ms speed-line burst outward from the core", () => {
    expect(speedLineAt(3, 3.19, 200).alpha).toBe(0);
    const a = speedLineAt(3, 3.25, 200);
    const b = speedLineAt(3, 3.35, 200);
    expect(a.alpha).toBeGreaterThan(0);
    expect(b.to).toBeGreaterThan(a.to);
    expect(speedLineAt(3, 3.4, 200).alpha).toBeLessThan(1e-6);
    expect(speedLineAt(3, 3.3, 200).to).toBeLessThanOrEqual(200);
  });
  it("makes 36 sparks from the 12 seams that slow to a stop within 500 ms", () => {
    const set = makeSparks(36);
    expect(set.x).toHaveLength(36);
    expect(Math.hypot(set.x[5], set.y[5])).toBeCloseTo(46, 3);
    const at = (tau: number) => sparkAt(set, 5, tau);
    expect(Math.hypot(at(0.1).x, at(0.1).y)).toBeGreaterThan(46);
    expect(Math.hypot(at(0.5).x - at(0.4).x, at(0.5).y - at(0.4).y)).toBeLessThan(Math.hypot(at(0.1).x - at(0.0).x, at(0.1).y - at(0.0).y));
    expect(at(0.5).life).toBe(1);
    expect(makeSparks(36)).toEqual(set);
  });
  it("blows 30 embers out over 0.6 s, fading, with the four part shapes", () => {
    const set = makeEmbers(30);
    expect(set.a).toHaveLength(30);
    expect(new Set(set.kind).size).toBe(4);
    expect(emberAlpha(0)).toBe(1);
    expect(emberAlpha(0.6)).toBe(0);
    expect(emberRadius(150, 0.6)).toBeGreaterThan(emberRadius(150, 0.1));
    expect(emberRadius(150, 0)).toBe(22);
  });
});

describe("pulse hits on the machine", () => {
  it("exhales to 15% for 150 ms, settles at 25%, then hands back to the cooling heat", () => {
    expect(exhaleGlow(3.19, 1)).toBeNull();
    expect(exhaleGlow(3.2 + 0.1, 1)).toBeCloseTo(0.15, 6);
    expect(exhaleGlow(3.2 + 0.149, 1)).toBeCloseTo(0.15, 6);
    expect(exhaleGlow(3.2 + 0.5, 0.36)!).toBeCloseTo(0.25, 1);
    expect(exhaleGlow(3.2 + 0.8, 0.36)).toBeNull();
    expect(exhaleGlow(3.2 + 0.79, 0.36)!).toBeCloseTo(0.36, 1);
  });
  it("breathes the pipe once, flashes all cracks, pops rivets and splits colours for 120 ms on the full tier only", () => {
    expect(pipePulse(3.19)).toBe(0);
    expect(pipePulse(3.2 + 0.225)).toBeCloseTo(0.25, 2);
    expect(pipePulse(3.7)).toBeCloseTo(0, 6);
    expect(crackFlash(3.2)).toBe(1);
    expect(crackFlash(3.2 + 0.4)).toBe(0);
    expect(rivetPop(3.2)).toBe(1);
    expect(rivetPop(3.7)).toBe(0);
    expect(splitPx(3.2, true)).toBeGreaterThan(3);
    expect(splitPx(3.2 + 0.12, true)).toBe(0);
    expect(splitPx(3.2, false)).toBe(0);
  });
  it("fades the backlight only after the fly starts at 3.5 s", () => {
    for (let t = 0; t <= 3.5; t += 0.05) expect(backlightAt(t)).toBe(1);
    expect(backlightAt(3.9)).toBeLessThan(1);
    expect(backlightAt(4.4)).toBe(0);
  });
});
