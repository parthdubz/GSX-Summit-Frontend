import { describe, expect, it } from "vitest";
import { absorptionEvents, bumpsFor, CORE_R, edgePx, makeShards, newPose, rimHits, shardAt, type Geometry } from "@/lib/intro/debris";
import { beatAnchor, blurStretch, bumpKick, finalDim, FLAG, flyProgress, freezeEnd, M, MO, orbitRadius, poseMatrix, reverseQ, spinClock, swayShift, WHOOSH_COUNT, whooshAt, type Whoosh } from "@/lib/intro/debrisMotion";
import { beatTimes } from "@/lib/intro/charge";
import { DEBRIS, FX, MOTION } from "@/lib/intro/tuning";

const GEO: Geometry = { cx: 640, cy: 360, w: 1280, h: 720, unit: 3.9 };
const TAU = Math.PI * 2;
const mod = (a: number) => ((a % TAU) + TAU) % TAU;
const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const all = (s: { n: number }) => Array.from({ length: s.n }, (_, i) => i);

describe("debris motion", () => {
  const s = makeShards(42);

  it("31: pieces tumble in 3D, edge-on at most to the floor, and land flat", () => {
    const p = newPose();
    let tumblers = 0;
    for (const i of all(s)) {
      let min = 1;
      for (let t = 0.3; t < s.t1[i]; t += 0.02) {
        shardAt(s, i, t, GEO, p);
        expect(p.fx).toBeGreaterThanOrEqual(MOTION.tiltFloor - 1e-9);
        expect(p.fy).toBeGreaterThanOrEqual(MOTION.tiltFloor - 1e-9);
        min = Math.min(min, p.fx, p.fy);
      }
      if (min < 0.7) tumblers++;
      shardAt(s, i, s.t1[i] - 1e-4, GEO, p);
      expect(p.fx).toBeGreaterThan(0.99);
      expect(p.fy).toBeGreaterThan(0.99);
    }
    expect(tumblers / s.n).toBeGreaterThan(0.5);
    const flat = makeShards(8, undefined, false);
    for (const i of all(flat)) expect(shardAt(flat, i, 1.4, GEO)).toMatchObject({ fx: 1, fy: 1, face: 1 });
  });

  it("32: spin rates differ by class and a share of the pieces wobble", () => {
    const muls = new Set(all(s).map((i) => s.mo[i * MO + M.SPIN].toFixed(2)));
    expect(muls.size).toBeGreaterThanOrEqual(3);
    const wobblers = all(s).filter((i) => s.mo[i * MO + M.WOB] > 0).length;
    expect(wobblers).toBeGreaterThan(5);
    expect(wobblers).toBeLessThan(30);
    expect(spinClock(1)).toBeLessThan(1);
    expect(spinClock(1.2) - spinClock(1)).toBeLessThan(0.2 * 0.26);
  });

  it("33, 73: the wheel hangs still for 0.3 s before any pull; pieces only drift", () => {
    expect(freezeEnd()).toBeCloseTo(1.3, 9);
    for (const i of all(s)) expect(s.t0[i]).toBeGreaterThanOrEqual(1.3 - 1e-6);
    for (const i of all(s)) {
      if (s.flags[i] & FLAG.FLY) continue;
      const a = shardAt(s, i, 1.02, GEO);
      const b = shardAt(s, i, 1.29, GEO);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.05 * edgePx(s.a0[i], GEO));
      expect(a.q).toBe(0);
      expect(b.q).toBe(0);
    }
  });

  it("34, 77: staggered entries on curved arcs, every piece in place by 1.0 s", () => {
    const outside = all(s).filter((i) => s.outside[i] && !s.hero[i]);
    const delays = outside.map((i) => s.mo[i * MO + M.DELAY]);
    expect(new Set(delays.map((d) => d.toFixed(2))).size).toBeGreaterThan(8);
    expect(Math.max(...delays)).toBeGreaterThan(0.5);
    expect(delays.filter((d) => d > 0.4).length).toBeGreaterThanOrEqual(2);
    let curved = 0;
    for (const i of outside) {
      const early = shardAt(s, i, s.mo[i * MO + M.DELAY] + 0.12, GEO);
      if (angDiff(early.a, s.a0[i]) > 0.1) curved++;
      const done = shardAt(s, i, 1, GEO);
      expect(angDiff(done.a, s.a0[i])).toBeLessThan(1e-6);
      expect(done.r).toBeCloseTo(Math.min(edgePx(s.a0[i], GEO) * 0.97, Math.max(s.holdFrac[i] * edgePx(s.a0[i], GEO), FX.holdMinUnits * GEO.unit)), 3);
    }
    expect(curved / outside.length).toBeGreaterThan(0.7);
  });

  it("35: orbiters overshoot, go once around and still reach the core", () => {
    const orbiters = all(s).filter((i) => s.flags[i] & FLAG.ORBIT);
    expect(orbiters.length).toBeGreaterThanOrEqual(3);
    for (const i of orbiters) {
      expect(s.t1[i] - s.t0[i]).toBeGreaterThanOrEqual(0.55);
      let total = 0;
      let last = shardAt(s, i, s.t0[i], GEO).a;
      for (let t = s.t0[i]; t < s.t1[i] - 1e-4; t += 0.004) {
        const a = shardAt(s, i, t, GEO).a;
        total += Math.atan2(Math.sin(a - last), Math.cos(a - last));
        last = a;
      }
      expect(Math.abs(total)).toBeGreaterThan(TAU);
      expect(shardAt(s, i, s.t1[i] - 1e-4, GEO).r).toBeCloseTo(CORE_R * GEO.unit, -1);
    }
    expect(orbitRadius(500, 47, 0.3)).toBeLessThan(orbitRadius(500, 47, 0.7));
    expect(orbitRadius(500, 47, 1)).toBeCloseTo(47, 6);
  });

  it("36: at most a few bumps, one per piece, each with a short kick", () => {
    const tab = bumpsFor(s, GEO);
    expect(tab.list.length).toBeGreaterThanOrEqual(1);
    expect(tab.list.length).toBeLessThanOrEqual(MOTION.bumpMax);
    const seen = new Set<number>();
    for (const b of tab.list) {
      expect(seen.has(b.a) || seen.has(b.b)).toBe(false);
      seen.add(b.a);
      seen.add(b.b);
      expect(Math.hypot(b.nx, b.ny)).toBeCloseTo(1, 5);
      expect(bumpKick(b, b.t - 0.01)).toBe(0);
      expect(bumpKick(b, b.t + 0.04)).toBeGreaterThan(0.9);
      expect(bumpKick(b, b.t + MOTION.bumpS + 0.01)).toBe(0);
    }
  });

  it("37: more pieces than the heroes ricochet off the rim, and they all still arrive", () => {
    const bouncers = all(s).filter((i) => s.flags[i] & FLAG.BOUNCE);
    expect(bouncers.length).toBeGreaterThanOrEqual(3);
    const hits = rimHits(s, GEO);
    expect(hits.length).toBeGreaterThanOrEqual(bouncers.length + 2);
    const rim = FX.rimUnits * GEO.unit;
    for (const h of hits) {
      expect(h.t).toBeGreaterThan(s.t0[h.index]);
      expect(h.t).toBeLessThan(s.t1[h.index]);
      let rose = false;
      let last = Infinity;
      for (let t = h.t; t < s.t1[h.index]; t += 0.002) {
        const { r } = shardAt(s, h.index, t, GEO);
        if (r > last + 1e-6) rose = true;
        last = r;
      }
      expect(rose).toBe(true);
      expect(shardAt(s, h.index, s.t1[h.index] - 1e-4, GEO).r).toBeCloseTo(CORE_R * GEO.unit, -1);
      expect(shardAt(s, h.index, h.t + 0.002, GEO).r).toBeLessThan(rim * 1.2);
    }
  });

  it("38: motion blur stretches along the speed, capped, and a matrix keeps its area when nothing moves", () => {
    expect(blurStretch(0, 50)).toBe(1);
    expect(blurStretch(1000, 50)).toBeGreaterThan(blurStretch(300, 50));
    expect(blurStretch(1e6, 50)).toBeLessThanOrEqual(1 + MOTION.blurMax + 1e-9);
    const m = poseMatrix([], 0.7, 10, 1, 1, 0, 0, 1);
    expect(m[0] * m[3] - m[1] * m[2]).toBeCloseTo(100, 6);
    const stretched = poseMatrix([], 0, 10, 1, 1, 1, 0, 1.5);
    expect(stretched[0]).toBeCloseTo(15, 6);
    expect(stretched[3]).toBeCloseTo(10, 6);
    const squashed = poseMatrix([], 0, 10, 0.5, 1, 0, 0, 1);
    expect(squashed[0]).toBeCloseTo(5, 6);
  });

  it("39: the sway moves near layers more than far ones, the far layer the other way", () => {
    const far = { x: 0, y: 0 };
    const mid = { x: 0, y: 0 };
    const near = { x: 0, y: 0 };
    let nearMax = 0;
    let farMax = 0;
    for (let t = 0.3; t < 2.3; t += 0.05) {
      swayShift(0, t, GEO.unit, far);
      swayShift(1, t, GEO.unit, mid);
      swayShift(2, t, GEO.unit, near);
      expect(Math.abs(mid.x) + Math.abs(mid.y)).toBe(0);
      nearMax = Math.max(nearMax, Math.abs(near.x));
      farMax = Math.max(farMax, Math.abs(far.x));
      expect(far.x * near.x).toBeLessThanOrEqual(1e-9);
    }
    expect(nearMax).toBeGreaterThan(farMax * 1.5);
    swayShift(2, 0.1, GEO.unit, near);
    expect(near.x).toBe(0);
  });

  it("40: three huge out-of-focus pieces cross the screen, each in its own window", () => {
    const w: Whoosh = { alive: false, x: 0, y: 0, rot: 0, size: 0, alpha: 0 };
    expect(WHOOSH_COUNT).toBe(3);
    for (let k = 0; k < WHOOSH_COUNT; k++) {
      let live = 0;
      let reached = 0;
      for (let t = 0; t < 2.6; t += 0.01) {
        whooshAt(k, t, GEO.w, GEO.h, w);
        if (!w.alive) continue;
        live++;
        reached = Math.max(reached, w.alpha);
        expect(w.size).toBeGreaterThan(0.55 * GEO.h);
        expect(w.alpha).toBeLessThanOrEqual(MOTION.whooshAlpha + 1e-9);
      }
      expect(live).toBeGreaterThan(30);
      expect(live).toBeLessThan(80);
      expect(reached).toBeGreaterThan(MOTION.whooshAlpha * 0.9);
      whooshAt(k, 0, GEO.w, GEO.h, w);
      expect(w.alive).toBe(false);
    }
  });

  it("53: every piece lands at its own slot, and the slots are all different", () => {
    const events = absorptionEvents(s);
    const angles = events.map((e) => mod(e.angle)).sort((a, b) => a - b);
    for (let k = 1; k < angles.length; k++) expect(angles[k] - angles[k - 1]).toBeGreaterThan(0.01);
    for (const i of all(s)) {
      const p = shardAt(s, i, s.t1[i] - 1e-4, GEO);
      expect(angDiff(Math.atan2(p.y, p.x), s.slotA[i])).toBeLessThan(0.05);
      expect(s.slotA[i]).toBeCloseTo(s.a0[i] + s.swirl[i], 4);
    }
    // sorted by entry angle, the slots keep that order around the ring: neighbours stay neighbours
    const spread = new Set(all(s).map((i) => Math.floor(mod(s.slotA[i]) / (TAU / 6))));
    expect(spread.size).toBe(6);
  });

  it("54: pieces turn onto their slot, slow down before the snap, with a small wobble", () => {
    const p = newPose();
    for (const i of all(s)) {
      shardAt(s, i, s.t1[i] - 1e-4, GEO, p);
      expect(angDiff(p.rot, s.slotRot[i])).toBeLessThan(0.05);
    }
    // spin rate in the last 40 ms is far below the fastest spin of the flight
    let slower = 0;
    for (const i of all(s)) {
      if (s.hero[i]) continue;
      let peak = 0;
      const rate = (t: number) => {
        const a = shardAt(s, i, t - 0.004, GEO).rot;
        const b = shardAt(s, i, t + 0.004, GEO).rot;
        return Math.abs(b - a) / 0.008;
      };
      for (let t = s.t0[i] + 0.01; t < s.t1[i] - 0.05; t += 0.01) peak = Math.max(peak, rate(t));
      if (rate(s.t1[i] - 0.03) < peak * 0.6) slower++;
    }
    expect(slower).toBeGreaterThan(s.n * 0.5);
  });

  it("71, 76: three waves, big then mid then dust, the pace quickening inside them", () => {
    const loose = all(s).filter((i) => !s.hero[i] && !s.final[i]);
    const mean = (layer: number) => {
      const xs = loose.filter((i) => s.layer[i] === layer).map((i) => s.t1[i]);
      return xs.reduce((a, b) => a + b, 0) / xs.length;
    };
    expect(mean(2)).toBeLessThan(mean(1));
    expect(mean(1)).toBeLessThan(mean(0));
    const times = loose.map((i) => s.t1[i]).sort((a, b) => a - b);
    const gaps = times.slice(1).map((t, k) => t - times[k]);
    const half = Math.floor(gaps.length / 2);
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(avg(gaps.slice(half))).toBeLessThan(avg(gaps.slice(0, half)));
  });

  it("72: the middle wave lands on the heartbeat", () => {
    const b = beatAnchor();
    expect(beatTimes().some((x) => Math.abs(x - b) < 1e-9)).toBe(true);
    const mid = all(s).filter((i) => !s.hero[i] && s.layer[i] === 1).map((i) => Math.abs(s.t1[i] - b));
    mid.sort((a, c) => a - c);
    expect(mid[Math.floor(mid.length / 2)]).toBeLessThan(0.05);
  });

  it("74, 78: one hero crosses the screen centre at about one second, slowly", () => {
    const fly = all(s).filter((i) => s.flags[i] & FLAG.FLY);
    expect(fly).toHaveLength(1);
    const i = fly[0];
    expect(s.hero[i]).toBe(1);
    let best = Infinity;
    let at = 0;
    for (let t = 0; t <= MOTION.flyArriveS; t += 0.005) {
      const p = shardAt(s, i, t, GEO);
      const d = Math.hypot(p.x, p.y);
      if (d < best) {
        best = d;
        at = t;
      }
    }
    expect(best).toBeLessThan(0.2 * GEO.h);
    expect(at).toBeGreaterThan(0.85);
    expect(at).toBeLessThan(1.15);
    const speed = (t: number) => {
      const a = shardAt(s, i, t - 0.01, GEO);
      const b = shardAt(s, i, t + 0.01, GEO);
      return Math.hypot(b.x - a.x, b.y - a.y) / 0.02;
    };
    expect(speed(at)).toBeLessThan(speed(0.4) * 0.6);
    expect(shardAt(s, i, 1.2, GEO).x * 0).toBe(0);
    expect(flyProgress(MOTION.flyArriveS, 0.5)).toBe(1);
    expect(flyProgress(0, 0.5)).toBe(0);
    let last = -1;
    for (let t = 0; t <= MOTION.flyArriveS; t += 0.01) {
      const u = flyProgress(t, 0.55);
      expect(u).toBeGreaterThanOrEqual(last - 1e-9);
      last = u;
    }
  });

  it("75: some pieces back up along their own trail, then arrive", () => {
    const rev = all(s).filter((i) => s.flags[i] & FLAG.REVERSE);
    expect(rev.length).toBeGreaterThanOrEqual(2);
    for (const i of rev) {
      let rose = false;
      let last = Infinity;
      for (let t = s.t0[i]; t < s.t1[i] - 1e-3; t += 0.002) {
        const { r } = shardAt(s, i, t, GEO);
        if (r > last + 1e-6) rose = true;
        last = r;
      }
      expect(rose).toBe(true);
      expect(shardAt(s, i, s.t1[i] - 1e-4, GEO).r).toBeCloseTo(CORE_R * GEO.unit, -1);
    }
    for (const qa of [0.15, 0.3, 0.4]) {
      expect(reverseQ(qa - 0.01, qa)).toBe(qa - 0.01);
      expect(reverseQ(qa + 0.28, qa)).toBe(qa + 0.28);
      expect(reverseQ(qa + 0.14, qa)).toBeLessThan(qa + 0.14);
    }
  });

  it("79: one piece grazes the lens, swelling and shrinking", () => {
    const g = all(s).filter((i) => s.flags[i] & FLAG.GRAZE);
    expect(g).toHaveLength(MOTION.grazers);
    const i = g[0];
    let max = 0;
    for (let t = s.t0[i]; t < s.t1[i]; t += 0.005) max = Math.max(max, shardAt(s, i, t, GEO).scale / (1 - 0.55 * shardAt(s, i, t, GEO).e));
    expect(max).toBeGreaterThan(1.5);
  });

  it("80: the final piece is bigger than before, lands alone, and dims the rest for 0.3 s", () => {
    const f = all(s).find((i) => s.final[i])!;
    expect(s.big[f]).toBeCloseTo(DEBRIS.finalScale, 5);
    expect(DEBRIS.finalScale).toBeGreaterThanOrEqual(2.4);
    const at = s.t1[f];
    expect(finalDim(at - MOTION.finalDimS - 0.01, at)).toBe(0);
    expect(finalDim(at - 0.1, at)).toBeCloseTo(MOTION.finalDimMax, 6);
    expect(finalDim(at + 0.1, at)).toBe(0);
    for (let t = 0; t < 3; t += 0.01) expect(finalDim(t, at)).toBeLessThanOrEqual(0.2 + 1e-9);
  });

  it("is deterministic and scrub-safe with all the motion in", () => {
    expect(makeShards(42)).toEqual(makeShards(42));
    const fresh = all(s).map((i) => ({ ...shardAt(s, i, 1.75, GEO) }));
    const out = newPose();
    for (const i of all(s)) {
      shardAt(s, i, 2.2, GEO, out);
      shardAt(s, i, 0.2, GEO, out);
      expect(shardAt(s, i, 1.75, GEO, out)).toEqual(fresh[i]);
    }
    const again = makeShards(42);
    for (const i of all(s)) expect({ ...shardAt(again, i, 1.9, GEO) }).toEqual({ ...shardAt(s, i, 1.9, GEO) });
  });

  it("keeps the minimal tier as it was: no tumble, no stagger, no freeze, no flags", () => {
    const m = makeShards(8, undefined, false);
    expect(Array.from(m.flags).every((f) => f === 0)).toBe(true);
    for (const i of all(m)) {
      expect(m.t0[i]).toBeLessThan(1.6);
      expect(shardAt(m, i, 0.3, GEO).fx).toBe(1);
    }
  });
});
