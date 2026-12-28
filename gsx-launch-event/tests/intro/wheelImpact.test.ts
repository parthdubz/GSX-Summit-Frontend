import { describe, expect, it } from "vitest";
import { chainNudge } from "@/lib/intro/chainNudge";
import { makeShards } from "@/lib/intro/debris";
import { SEEDS } from "@/lib/intro/rng";
import { IMPACT } from "@/lib/intro/tuning";
import { gapAlpha, landings, patchAlpha, planOf, plansOf, rivetAlpha, scratchAlpha, seamAlpha, shockAt, sparkAt, sparkCount, spinShiftDeg, dustAlpha, type SparkPose } from "@/lib/intro/wheelImpact";

const shards = makeShards(42, SEEDS.debris, true);
const evs = landings(shards);
const plans = plansOf(shards, "full");
const big = plans.filter((p) => p.shock > 0);
const spark: SparkPose = { x: 0, y: 0, tx: 0, ty: 0, alpha: 0 };

describe("landing plans", () => {
  it("has one plan per landing, in time order, the same every time", () => {
    expect(plans).toHaveLength(42);
    expect(evs.map((e) => e.t)).toEqual([...evs.map((e) => e.t)].sort((a, b) => a - b));
    const again = plansOf(makeShards(42, SEEDS.debris, true), "full");
    expect(again[7].outline).toEqual(plans[7].outline);
    expect(again[7].sparks).toEqual(plans[7].sparks);
  });
  it("gives a landing the same plan whatever the piece count", () => {
    const small = landings(makeShards(18, SEEDS.debris, true))[0];
    expect(planOf(small, "full").outline).toEqual(planOf({ ...small }, "full").outline);
  });
  it("draws nothing on the minimal tier and half the sparks on lite", () => {
    expect(plansOf(shards, "minimal")).toHaveLength(0);
    const e = evs[3];
    expect(sparkCount(e, "minimal")).toBe(0);
    expect(sparkCount(e, "lite")).toBe(Math.ceil(sparkCount(e, "full") / 2));
    expect(planOf(e, "lite").scratches).toHaveLength(0);
    expect(planOf(e, "lite").dust).toHaveLength(0);
  });
  it("sends a shock ring only for the mega pieces and the final one, the last with two rings", () => {
    expect(big.length).toBe(3);
    const final = plans.find((p) => p.ev.final)!;
    expect(final.shock).toBeGreaterThan(1);
    const out = { r: 0, alpha: 0, width: 1 };
    shockAt(final, final.ev.t + 0.15, 0, out);
    expect(out.alpha).toBeGreaterThan(0);
    shockAt(final, final.ev.t + 0.15, 1, out);
    expect(out.alpha).toBeGreaterThan(0);
    const small = plans.find((p) => !p.shock)!;
    shockAt(small, small.ev.t + 0.1, 0, out);
    expect(out.alpha).toBe(0);
  });
});

describe("sparks and scratches (51)", () => {
  const p = plans[5];
  it("exist only while the spark lives, and the same at the same time", () => {
    sparkAt(p, 0, p.ev.t - 0.01, spark);
    expect(spark.alpha).toBe(0);
    sparkAt(p, 0, p.ev.t + 0.05, spark);
    const a = { ...spark };
    expect(a.alpha).toBeGreaterThan(0);
    sparkAt(p, 0, p.ev.t + 0.05, spark);
    expect(spark).toEqual(a);
    sparkAt(p, 0, p.ev.t + IMPACT.sparkLifeS + 0.01, spark);
    expect(spark.alpha).toBe(0);
  });
  it("moves away from where it started", () => {
    sparkAt(p, 0, p.ev.t + 0.1, spark);
    expect(Math.hypot(spark.x - p.x, spark.y - p.y)).toBeGreaterThan(2);
  });
  it("leaves scratches that hold and are gone before the pulse", () => {
    expect(planOf(evs[5], "full").scratches.length).toBeGreaterThanOrEqual(IMPACT.scratchCount);
    expect(scratchAlpha(p, p.ev.t - 0.1)).toBe(0);
    expect(scratchAlpha(p, p.ev.t + 0.5)).toBeGreaterThan(0.2);
    expect(scratchAlpha(p, 3.2)).toBe(0);
  });
});

describe("gaps, seams and rivets (52, 55, 56)", () => {
  const p = plans[10];
  it("opens the gap with the cloud and fills it when the piece lands", () => {
    expect(gapAlpha(p, 0.9)).toBe(0);
    expect(gapAlpha(p, p.ev.t - 0.01)).toBeGreaterThan(0.3);
    expect(gapAlpha(p, p.ev.t + IMPACT.gapFillS + 0.01)).toBe(0);
    for (const q of plans) expect(gapAlpha(q, q.ev.t + 1)).toBe(0);
  });
  it("lights a patch at the snap and fades the seam to nothing", () => {
    expect(patchAlpha(p, p.ev.t - 0.01)).toBe(0);
    expect(patchAlpha(p, p.ev.t + 0.01)).toBeGreaterThan(0.3);
    const seam = [0, 0.1, 0.25, 0.4].map((d) => seamAlpha(p, p.ev.t + d));
    expect(seam[0]).toBeGreaterThan(0.7);
    for (let k = 1; k < seam.length; k++) expect(seam[k]).toBeLessThan(seam[k - 1]);
    expect(seamAlpha(p, p.ev.t + IMPACT.seamS)).toBe(0);
    expect(seamAlpha(p, p.ev.t - 0.01)).toBe(0);
  });
  it("flashes each rivet once, staggered", () => {
    expect(p.rivets).toHaveLength(IMPACT.rivetCount);
    const r = p.rivets[2];
    expect(rivetAlpha(r, p, p.ev.t - 0.01)).toBe(0);
    expect(rivetAlpha(r, p, p.ev.t + r.delay + 0.01)).toBeGreaterThan(0.5);
    expect(rivetAlpha(r, p, p.ev.t + r.delay + IMPACT.rivetS + 0.01)).toBe(0);
  });
  it("puffs dust that thins out", () => {
    expect(dustAlpha(p, p.ev.t - 0.01)).toBe(0);
    expect(dustAlpha(p, p.ev.t + 0.1)).toBeGreaterThan(dustAlpha(p, p.ev.t + 0.3));
    expect(dustAlpha(p, p.ev.t + IMPACT.dustS + 0.01)).toBe(0);
  });
});

describe("chain reaction (57)", () => {
  const out = { x: 0, y: 0 };
  it("pushes a neighbour in flight by at most the cap, and nobody otherwise", () => {
    // One landing only: every other piece lands much later.
    const lone = makeShards(42, SEEDS.debris, true);
    lone.t1.fill(9);
    lone.t1[0] = 2;
    const at = lone.a0[0] + lone.swirl[0];
    chainNudge(lone, 1, 1.5, at + 0.1, out);
    expect(out).toEqual({ x: 0, y: 0 });
    chainNudge(lone, 1, 2 + IMPACT.chainS / 2, at + 0.1, out);
    expect(Math.hypot(out.x, out.y)).toBeGreaterThan(0.05);
    expect(Math.hypot(out.x, out.y)).toBeLessThanOrEqual(IMPACT.chainPx * 2 + 1e-9);
    chainNudge(lone, 1, 2 + IMPACT.chainS / 2, at + 3, out);
    expect(out).toEqual({ x: 0, y: 0 });
    chainNudge(lone, 1, 2 + IMPACT.chainS + 0.01, at + 0.1, out);
    expect(out).toEqual({ x: 0, y: 0 });
  });
  it("never moves a piece that has already landed", () => {
    const j = evs[10];
    chainNudge(shards, j.index, j.t + 0.05, j.angle, out);
    expect(out).toEqual({ x: 0, y: 0 });
  });
  it("stays under two pixels for every piece at every moment", () => {
    let worst = 0;
    for (let t = 1.5; t < 2.4; t += 0.01) {
      for (let i = 0; i < shards.n; i++) {
        chainNudge(shards, i, t, shards.a0[i] + shards.swirl[i], out);
        worst = Math.max(worst, Math.hypot(out.x, out.y));
      }
    }
    expect(worst).toBeLessThanOrEqual(IMPACT.chainPx * 2 + 1e-9);
  });
});

describe("wheel spin shift (60)", () => {
  it("is zero before the first landing and after the fade, bounded between", () => {
    expect(spinShiftDeg(evs, 1.0)).toBe(0);
    expect(spinShiftDeg(evs, IMPACT.spinFadeFromS + IMPACT.spinFadeS + 0.01)).toBe(0);
    let worst = 0;
    for (let t = 1.5; t < 3; t += 0.005) worst = Math.max(worst, Math.abs(spinShiftDeg(evs, t)));
    expect(worst).toBeGreaterThan(0.05);
    expect(worst).toBeLessThanOrEqual(IMPACT.spinMaxDeg);
  });
  it("moves a little with a single landing, and the same when asked twice", () => {
    const e = evs[0];
    const a = spinShiftDeg([e], e.t + 0.1);
    expect(Math.abs(a)).toBeGreaterThan(0.02);
    expect(Math.abs(a)).toBeLessThan(IMPACT.spinDeg * 2 + 1e-9);
    expect(spinShiftDeg([e], e.t + 0.1)).toBe(a);
  });
});
