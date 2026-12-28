import { describe, expect, it } from "vitest";
import { debrisCount, makeShards, shardAt, type Geometry } from "@/lib/intro/debris";
import { SEEDS, mulberry32 } from "@/lib/intro/rng";
import {
  ambientAlpha,
  budgetStep,
  capCount,
  chunkOffset,
  clipHalf,
  density,
  dropFlight,
  dropHeat,
  dustAt,
  dustCount,
  extraCount,
  makeDust,
  makeShapes,
  makeSwarm,
  newBudget,
  polyArea,
  powerCdf,
  powerSize,
  reachOf,
  SHAPES,
  sparkDist,
  splitGap,
  visibility,
} from "@/lib/intro/swarm";
import { SWARM } from "@/lib/intro/tuning";

const geo: Geometry = { cx: 640, cy: 360, w: 1280, h: 720, unit: 6 };

describe("21 counts: 210 / 90 / 24 with small extras", () => {
  it("adds the extras so the totals are 210, 90 and 24 on a reference screen", () => {
    expect(debrisCount("full", 1280, 720) + extraCount("full", 1280, 720)).toBe(210);
    expect(debrisCount("lite", 1280, 720) + extraCount("lite", 1280, 720)).toBe(90);
    expect(debrisCount("minimal", 1280, 720) + extraCount("minimal", 1280, 720)).toBe(24);
    expect(extraCount("full", 1280, 720)).toBe(168);
  });
  it("thins on small screens like the main set, never below 60%", () => {
    const small = debrisCount("full", 390, 800) + extraCount("full", 390, 800);
    expect(small).toBe(Math.round(210 * 0.6));
    expect(extraCount("full", 390, 800)).toBeGreaterThan(0);
  });
  it("makes exactly the requested number of extras, each smaller than a main piece", () => {
    for (const tier of ["full", "lite", "minimal"] as const) {
      const n = extraCount(tier, 1280, 720);
      const set = makeSwarm(n, tier);
      expect(set.n).toBe(n);
      expect(set.sz.length).toBe(n);
      // The main pieces are 0.7 to 1.4 of a unit but their outlines are 3 to 34 units wide; an extra is at most pieceUnits * sizeMax.
      for (let i = 0; i < n; i++) expect(set.sz[i] * SWARM.pieceUnits).toBeLessThanOrEqual(SWARM.sizeMax * SWARM.pieceUnits + 1e-6);
    }
  });
  it("absorbs every extra inside the window that ends before the final fragment's gap", () => {
    const set = makeSwarm(78, "full");
    for (let i = 0; i < set.n; i++) {
      expect(set.shards.t1[i]).toBeLessThanOrEqual(SWARM.lastLandS + 1e-6);
      expect(set.shards.t1[i]).toBeGreaterThan(set.shards.t0[i]);
      expect(set.shards.t0[i]).toBeGreaterThanOrEqual(0.95);
    }
  });
  it("is deterministic: the same seed gives the same set and the same pose at the same time", () => {
    const a = makeSwarm(78, "full");
    const b = makeSwarm(78, "full");
    expect(Array.from(a.sz)).toEqual(Array.from(b.sz));
    expect(Array.from(a.splitAt)).toEqual(Array.from(b.splitAt));
    for (const t of [0.4, 1.3, 1.9]) {
      const p = shardAt(a.shards, 7, t, geo);
      const q = shardAt(b.shards, 7, t, geo);
      expect([p.x, p.y, p.rot]).toEqual([q.x, q.y, q.rot]);
    }
  });
});

describe("96 sizes follow the power law", () => {
  const { sizeMin: lo, sizeMax: hi, sizeAlpha: alpha } = SWARM;
  it("the inverse CDF is the inverse of the CDF and stays inside [lo, hi]", () => {
    expect(powerSize(0, lo, hi, alpha)).toBeCloseTo(lo, 9);
    expect(powerSize(1, lo, hi, alpha)).toBeCloseTo(hi, 9);
    for (const u of [0.05, 0.3, 0.5, 0.9]) expect(powerCdf(powerSize(u, lo, hi, alpha), lo, hi, alpha)).toBeCloseTo(u, 9);
  });
  it("a large sample from the generator matches the power-law CDF (Kolmogorov-Smirnov)", () => {
    const n = 4000;
    const sizes = Array.from(makeSwarm(n, "minimal").sz).sort((a, b) => a - b);
    let d = 0;
    sizes.forEach((s, i) => {
      const f = powerCdf(s, lo, hi, alpha);
      d = Math.max(d, Math.abs(f - i / n), Math.abs(f - (i + 1) / n));
    });
    // 99% critical value for n samples is 1.63 / sqrt(n).
    expect(d).toBeLessThan(1.63 / Math.sqrt(n));
  });
  it("counts fall by 2^(alpha - 1) per doubling of size", () => {
    const sizes = Array.from(makeSwarm(20000, "minimal").sz);
    const bin = (a: number, b: number) => sizes.filter((s) => s >= a && s < b).length;
    const lowBin = bin(lo, lo * 2);
    const highBin = bin(lo * 2, lo * 4);
    // Octave counts are an integral of s^-alpha, so the ratio is 2^(alpha - 1) exactly.
    expect(lowBin / highBin).toBeGreaterThan(2 ** (alpha - 1) * 0.85);
    expect(lowBin / highBin).toBeLessThan(2 ** (alpha - 1) * 1.15);
  });
  it("the real set of 78 has more small pieces than large ones", () => {
    const sizes = Array.from(makeSwarm(78, "full").sz);
    const mid = Math.sqrt(lo * hi);
    expect(sizes.filter((s) => s < mid).length).toBeGreaterThan(sizes.filter((s) => s >= mid).length * 2);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(lo);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(hi);
  });
});

describe("27 density falls off with distance from the wheel", () => {
  it("is 1 near the wheel, falls monotonically, and ends at the far share", () => {
    expect(density(0)).toBe(1);
    expect(density(SWARM.densityStart)).toBeCloseTo(1, 9);
    expect(density(1)).toBeCloseTo(SWARM.densityFar, 9);
    for (let r = 0; r < 1; r += 0.05) expect(density(r + 0.05)).toBeLessThanOrEqual(density(r) + 1e-9);
  });
  it("keeps fewer pieces far away: the shown share drops with distance", () => {
    const set = makeSwarm(2000, "minimal");
    const share = (rn: number) => Array.from(set.thr).filter((thr) => visibility(rn, thr) > 0.5).length / set.n;
    expect(share(0)).toBeGreaterThan(0.95);
    expect(share(0.6)).toBeLessThan(share(0));
    expect(share(1)).toBeLessThan(share(0.6));
    expect(share(1)).toBeLessThan(0.4);
  });
  it("measures reach along the piece's own direction to the screen edge", () => {
    expect(reachOf(0, 0, geo)).toBe(0);
    expect(reachOf(640, 0, geo)).toBeCloseTo(1, 6);
    expect(reachOf(320, 0, geo)).toBeCloseTo(0.5, 6);
  });
});

describe("28 chunks: a panel breaks into 5 that travel loosely together", () => {
  it("makes 3 panels on full, 1 on lite, none on minimal, each with five members", () => {
    const full = makeSwarm(78, "full");
    expect(full.groups.length).toBe(3);
    expect(makeSwarm(42, "lite").groups.length).toBe(1);
    expect(makeSwarm(16, "minimal").groups.length).toBe(0);
    for (const g of full.groups) expect([0, 1, 2, 3, 4].map((k) => full.group[g.first + k])).toEqual(Array(5).fill(full.groups.indexOf(g)));
  });
  it("the five wedges add up to the whole panel", () => {
    for (const g of makeSwarm(78, "full").groups) {
      const area = g.wedge.reduce((sum, w) => sum + polyArea(w), 0);
      expect(area).toBeGreaterThan(g.radius ** 2 * 1.2);
      expect(area).toBeLessThan(Math.PI * g.radius ** 2);
    }
  });
  it("sits still before the break, moves apart after it, and stays together loosely", () => {
    const g = makeSwarm(78, "full").groups[0];
    for (let k = 0; k < 5; k++) {
      expect(chunkOffset(g, k, 0)).toEqual({ x: 0, y: 0 });
      expect(chunkOffset(g, k, -1)).toEqual({ x: 0, y: 0 });
      let last = 0;
      for (const tau of [0.1, 0.3, 0.6, 1]) {
        const o = chunkOffset(g, k, tau);
        const d = Math.hypot(o.x, o.y);
        expect(d).toBeGreaterThan(last);
        last = d;
      }
      // A second after the break no wedge is farther from its place than two panel radii.
      expect(last).toBeLessThan(2 * g.radius);
    }
  });
  it("breaks while the panel is flying", () => {
    const set = makeSwarm(78, "full");
    for (const g of set.groups) {
      expect(g.tb).toBeGreaterThan(set.shards.t0[g.first]);
      expect(g.tb).toBeLessThan(set.shards.t1[g.first] - 0.4);
    }
  });
});

describe("26 splits: pieces break in two mid-flight", () => {
  it("one standalone extra in five splits on full, one in eight on lite, none on minimal", () => {
    const full = makeSwarm(78, "full");
    const splits = Array.from(full.splitAt).filter((t) => t >= 0).length;
    expect(splits).toBeGreaterThanOrEqual(10);
    expect(splits).toBeLessThanOrEqual(15);
    expect(Array.from(makeSwarm(42, "lite").splitAt).filter((t) => t >= 0).length).toBeGreaterThan(0);
    expect(Array.from(makeSwarm(16, "minimal").splitAt).filter((t) => t >= 0).length).toBe(0);
  });
  it("splits inside the flight and the two halves add up to the piece", () => {
    const set = makeSwarm(78, "full");
    for (let i = 0; i < set.n; i++) {
      if (set.splitAt[i] < 0) continue;
      expect(set.splitAt[i]).toBeGreaterThan(set.shards.t0[i]);
      expect(set.splitAt[i]).toBeLessThan(set.shards.t1[i]);
      const whole = polyArea(SHAPES[set.sh[i]]);
      expect(polyArea(set.halfA[i]!) + polyArea(set.halfB[i]!)).toBeCloseTo(whole, 3);
      expect(polyArea(set.halfA[i]!)).toBeGreaterThan(0);
      expect(polyArea(set.halfB[i]!)).toBeGreaterThan(0);
    }
  });
  it("clips a square exactly in half", () => {
    const square = Float32Array.of(-1, -1, 1, -1, 1, 1, -1, 1);
    expect(polyArea(clipHalf(square, 1, 0))).toBeCloseTo(2, 6);
    expect(polyArea(clipHalf(square, 0, -1))).toBeCloseTo(2, 6);
  });
  it("the gap opens from zero and keeps growing", () => {
    expect(splitGap(0)).toBe(0);
    expect(splitGap(-0.3)).toBe(0);
    let last = 0;
    for (const tau of [0.05, 0.2, 0.5, 1]) {
      expect(splitGap(tau)).toBeGreaterThan(last);
      last = splitGap(tau);
    }
  });
  it("shapes are unique, small and stay within radius 1", () => {
    const shapes = makeShapes();
    expect(new Set(shapes.map((s) => Array.from(s).join(","))).size).toBe(shapes.length);
    for (const s of shapes) for (let i = 0; i < s.length; i += 2) expect(Math.hypot(s[i], s[i + 1])).toBeLessThanOrEqual(1 + 1e-6);
  });
});

describe("23 and 30 tears throw sparks and molten drops", () => {
  const set = makeSwarm(78, "full", makeShards(42, SEEDS.debris, true));
  it("has a tear for every split, every chunk break and the sheds of the three big pieces", () => {
    const splits = Array.from(set.splitAt).filter((t) => t >= 0).length;
    const sheds = Array.from(set.tears.kind).filter((k) => k === 2).length;
    const chunks = Array.from(set.tears.kind).filter((k) => k === 1).length;
    expect(Array.from(set.tears.kind).filter((k) => k === 0).length).toBe(splits);
    expect(chunks).toBe(3);
    expect(sheds).toBeGreaterThan(10);
  });
  it("lists tears in time order, all inside the debris window", () => {
    const t = Array.from(set.tears.t);
    expect(t).toEqual([...t].sort((a, b) => a - b));
    expect(t[0]).toBeGreaterThanOrEqual(1);
    expect(t[t.length - 1]).toBeLessThanOrEqual(2.3);
  });
  it("every split and chunk break throws 5 or 6 sparks and 3 drops, one of them a glob", () => {
    for (let e = 0; e < set.tears.n; e++) {
      if (set.tears.kind[e] === 2) {
        expect(set.tears.nSp[e]).toBe(0);
        continue;
      }
      expect(set.tears.nSp[e]).toBeGreaterThanOrEqual(5);
      expect(set.tears.nDr[e]).toBe(3);
      expect(set.tears.dr[e * set.tears.stride.dr + 3]).toBeGreaterThan(0.6);
    }
  });
  it("sparks start at the tear, run ahead quickly and brake; drops cool and are pulled in", () => {
    expect(sparkDist(48, 0)).toBe(0);
    expect(sparkDist(48, 0.05)).toBeGreaterThan(sparkDist(48, 0.01));
    expect(sparkDist(48, 0.5) - sparkDist(48, 0.4)).toBeLessThan(sparkDist(48, 0.1) - sparkDist(48, 0));
    expect(sparkDist(48, 5)).toBeLessThan(48 / 5 + 1e-6);
    expect(dropHeat(0)).toBe(1);
    expect(dropHeat(1)).toBeCloseTo(0.25, 9);
    for (let x = 0; x < 1; x += 0.1) expect(dropHeat(x + 0.1)).toBeLessThan(dropHeat(x));
    expect(dropFlight(10, 0.4).pull).toBeGreaterThan(dropFlight(10, 0.2).pull);
  });
  it("lite throws fewer, minimal none", () => {
    const lite = makeSwarm(42, "lite", makeShards(18, SEEDS.debris, true));
    expect(Math.max(...Array.from(lite.tears.nSp))).toBeLessThanOrEqual(3);
    const minimal = makeSwarm(16, "minimal", null);
    expect(minimal.tears.n).toBe(0);
  });
});

describe("22 and 29 dust", () => {
  it("has 300 specks on full, 100 on lite and none on minimal", () => {
    expect([dustCount("full"), dustCount("lite"), dustCount("minimal")]).toEqual([300, 100, 0]);
    expect(makeDust(300).n).toBe(300);
  });
  it("is denser near the wheel than far away", () => {
    const d = makeDust(3000);
    const reach = Math.hypot(640, 360);
    const ring = (a: number, b: number) => Array.from(d.r).filter((r) => r >= a && r < b).length / (Math.PI * (b * b - a * a) * reach * reach);
    expect(ring(0, 0.3)).toBeGreaterThan(ring(0.3, 0.6));
    expect(ring(0.3, 0.6)).toBeGreaterThan(ring(0.6, 1));
  });
  it("is a pure function of time and drifts slowly (29)", () => {
    const d = makeDust(300);
    const a = dustAt(d, 5, 2.5, 1, geo, { x: 0, y: 0 });
    const b = dustAt(d, 5, 2.5, 1, geo, { x: 0, y: 0 });
    expect(a).toEqual(b);
    for (let i = 0; i < 300; i++) {
      const p = dustAt(d, i, 2.5, 1, geo, { x: 0, y: 0 });
      const q = dustAt(d, i, 3.1, 1, geo, { x: 0, y: 0 });
      // Past the pull (2.3 s) a speck moves at most the drift speed times the time.
      expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeLessThan(SWARM.dustDriftPx * 1.9 * 0.6 + 1e-6);
    }
  });
  it("parallax: a camera zoom moves near specks farther than far specks", () => {
    const d = makeDust(300);
    let near = 0;
    let far = 0;
    let nn = 0;
    let nf = 0;
    for (let i = 0; i < d.n; i++) {
      const a = dustAt(d, i, 2, 1, geo, { x: 0, y: 0 });
      const b = dustAt(d, i, 2, 1.12, geo, { x: 0, y: 0 });
      const move = Math.hypot(b.x - a.x, b.y - a.y);
      if (d.cls[i] === 2) {
        near += move;
        nn++;
      } else if (d.cls[i] === 0) {
        far += move;
        nf++;
      }
    }
    expect(near / nn).toBeGreaterThan((far / nf) * 1.5);
  });
  it("fades in, holds, and is gone after the charge phase", () => {
    expect(ambientAlpha(0)).toBe(0);
    expect(ambientAlpha(1)).toBe(1);
    expect(ambientAlpha(2.5)).toBe(1);
    expect(ambientAlpha(SWARM.fadeToS)).toBe(0);
    expect(ambientAlpha(3.1)).toBeGreaterThan(0);
  });
});

describe("93 adaptive particle cap", () => {
  it("steps down under sustained slow frames, never below the minimum, and recovers", () => {
    const b = newBudget();
    for (let i = 0; i < 200; i++) budgetStep(b, 40);
    expect(b.scale).toBeCloseTo(SWARM.budgetMin, 9);
    for (let i = 0; i < 2000; i++) budgetStep(b, 12);
    expect(b.scale).toBe(1);
  });
  it("one slow frame does not change it, and stalls and pauses are ignored", () => {
    const b = newBudget();
    budgetStep(b, 60);
    expect(b.scale).toBe(1);
    for (let i = 0; i < 100; i++) budgetStep(b, 5000);
    for (let i = 0; i < 100; i++) budgetStep(b, 0);
    expect(b.scale).toBe(1);
  });
  it("scales counts but keeps at least one while the count is positive", () => {
    expect(capCount(300, 1)).toBe(300);
    expect(capCount(300, 0.35)).toBe(105);
    expect(capCount(3, 0.1)).toBe(1);
    expect(capCount(0, 0.5)).toBe(0);
  });
});

describe("tiers and rng", () => {
  it("minimal draws only plain extras: no groups, no splits, no tears, no dust", () => {
    const s = makeSwarm(16, "minimal");
    expect(s.groups.length + s.tears.n + dustCount("minimal")).toBe(0);
  });
  it("uses its own seed, not the debris seed", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
    expect(makeSwarm(10, "full").shards.seed).not.toBe(SEEDS.debris);
  });
});
