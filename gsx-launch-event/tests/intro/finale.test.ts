import { describe, expect, it } from "vitest";
import { authoringS, bracketDraw, BRACKETS_DONE_S, CONTENT_DONE_S, cometAt, hairlineScale, HAIR_END_S, LAND_S, landRingAt, pingAt, PING_FROM_S, reflectionAt, reflectionReach, sparkAt, starBands, wheelAt } from "@/lib/intro/finale";
import { PULSE_S } from "@/lib/intro/pulse";
import { FIN, PRELUDE_S, TOTAL, TTL } from "@/lib/intro/tuning";

const VW = 1440;
const VH = 900;
const D = 520;

describe("finale maths", () => {
  it("converts real milliseconds to authoring seconds at the intro's rate", () => {
    expect(authoringS(1000)).toBeCloseTo((TOTAL + PRELUDE_S) / 17, 9);
  });

  it("holds 700 ms of calm between the last content and the glow ping, inside the timeline", () => {
    expect(PING_FROM_S - CONTENT_DONE_S).toBeCloseTo(authoringS(FIN.calmMs), 9);
    expect(PING_FROM_S).toBeLessThan(TOTAL);
    expect(pingAt(PING_FROM_S - 0.001)).toBe(0);
    expect(pingAt(CONTENT_DONE_S)).toBe(0);
    expect(pingAt((PING_FROM_S + TOTAL) / 2)).toBeCloseTo(1, 6);
    expect(pingAt(TOTAL)).toBeCloseTo(0, 9);
  });

  it("draws the four brackets in 450 ms of real time, one after the other", () => {
    expect(BRACKETS_DONE_S - TTL.bracketsFromS).toBeCloseTo(authoringS(450), 9);
    for (let i = 0; i < 4; i++) {
      expect(bracketDraw(TTL.bracketsFromS - 0.01, i)).toBe(0);
      expect(bracketDraw(BRACKETS_DONE_S, i)).toBeCloseTo(1, 9);
    }
    const mid = TTL.bracketsFromS + authoringS(150);
    expect(bracketDraw(mid, 0)).toBeGreaterThan(bracketDraw(mid, 3));
  });

  it("rings the wheel once, at the moment it lands, and never above the alpha cap", () => {
    expect(landRingAt(LAND_S - 0.01).alpha).toBe(0);
    expect(landRingAt(LAND_S + 0.01).alpha).toBeGreaterThan(0.4);
    expect(landRingAt(LAND_S + FIN.landRingS).alpha).toBe(0);
    expect(landRingAt(LAND_S + 0.2).scale).toBeGreaterThan(landRingAt(LAND_S + 0.05).scale);
    for (let t = 0; t <= TOTAL; t += 0.02) expect(landRingAt(t).alpha).toBeLessThanOrEqual(0.8);
  });

  it("ends the hairline at the right edge exactly when the calm ends, then bursts eight sparks", () => {
    expect(HAIR_END_S).toBe(PING_FROM_S);
    expect(hairlineScale(0)).toBeCloseTo(0, 9);
    expect(hairlineScale((HAIR_END_S + PRELUDE_S) / (TOTAL + PRELUDE_S))).toBeCloseTo(1, 9);
    expect(hairlineScale(1)).toBe(1);
    let last = 0;
    for (let p = 0; p <= 1; p += 0.01) {
      expect(hairlineScale(p)).toBeGreaterThanOrEqual(last);
      last = hairlineScale(p);
    }
    expect(FIN.sparkCount).toBe(8);
    for (let i = 0; i < 8; i++) {
      expect(sparkAt(i, HAIR_END_S - 0.01).alpha).toBe(0);
      expect(sparkAt(i, HAIR_END_S + 0.02).alpha).toBeGreaterThan(0.5);
      expect(sparkAt(i, HAIR_END_S + FIN.sparkS).alpha).toBe(0);
      const s = sparkAt(i, HAIR_END_S + FIN.sparkS * 0.9);
      expect(s.x).toBeLessThan(0);
      expect(s.y).toBeLessThanOrEqual(0);
    }
    // The burst is over before the last frame.
    expect(HAIR_END_S + FIN.sparkS).toBeLessThan(TOTAL);
  });

  it("pushes the stars behind each of the three shock rings, only while a ring lives", () => {
    const out: { radius: number; alpha: number }[] = [];
    expect(starBands(PULSE_S - 0.01, VW / 2, VH / 2, VW, VH, out)).toHaveLength(0);
    expect(starBands(PULSE_S + 0.45, VW / 2, VH / 2, VW, VH, out)).toHaveLength(3);
    const a = starBands(PULSE_S + 0.45, VW / 2, VH / 2, VW, VH, []).map((b) => b.radius);
    const b = starBands(PULSE_S + 0.7, VW / 2, VH / 2, VW, VH, []).map((x) => x.radius);
    expect(a[0]).toBeGreaterThan(a[1]);
    expect(b[0]).toBeGreaterThan(a[0]);
    expect(starBands(PULSE_S + 3, VW / 2, VH / 2, VW, VH, out)).toHaveLength(0);
  });

  it("shows the mirror only during the flight, faint, and reaches only to the floor line", () => {
    expect(reflectionAt(FIN.reflFromS - 0.01)).toBe(0);
    expect(reflectionAt(4.2)).toBeCloseTo(FIN.reflAlpha, 9);
    expect(reflectionAt(FIN.reflOutFromS + FIN.reflOutS)).toBe(0);
    expect(FIN.reflAlpha).toBeLessThanOrEqual(0.5);
    expect(reflectionReach(450, 500, 880, 1)).toBeCloseTo(180, 9);
    expect(reflectionReach(450, 500, 880, 2)).toBeCloseTo(90, 9);
    expect(reflectionReach(450, 500, 600, 1)).toBe(0);
  });

  it("trails the wheel only while it flies, over 400 ms, behind its travel and never above 20%", () => {
    expect(cometAt(TTL.flyFromS - 0.05, D, false, VW, VH).alpha).toBe(0);
    expect(cometAt(TTL.flyFromS + TTL.flySeconds + 0.1, D, false, VW, VH).alpha).toBe(0);
    let peak = 0;
    for (let t = TTL.flyFromS; t <= TTL.flyFromS + TTL.flySeconds; t += 0.01) peak = Math.max(peak, cometAt(t, D, false, VW, VH).alpha);
    expect(peak).toBeGreaterThan(0.1);
    expect(peak).toBeLessThanOrEqual(0.6);
    const mid = cometAt(TTL.flyFromS + 0.5, D, false, VW, VH);
    // The wheel flies left, so the trail points the other way: the travel angle is near 180 degrees.
    expect(Math.abs(Math.cos(mid.angle))).toBeGreaterThan(0.95);
    expect(Math.cos(mid.angle)).toBeLessThan(0);
    const past = wheelAt(TTL.flyFromS + 0.5 - authoringS(FIN.cometMs), D, false, VW, VH);
    expect(mid.len).toBeGreaterThanOrEqual(Math.hypot(mid.x - past.x, mid.y - past.y));
  });

  it("is a pure function of time: the same second gives the same values in any order", () => {
    const at = (t: number) => JSON.stringify([bracketDraw(t, 2), landRingAt(t), pingAt(t), cometAt(t, D, false, VW, VH), sparkAt(3, t)]);
    const a = at(4.5);
    at(1);
    at(6.3);
    expect(at(4.5)).toBe(a);
  });
});
