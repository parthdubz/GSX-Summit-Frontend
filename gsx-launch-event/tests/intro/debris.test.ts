import { describe, expect, it } from "vitest";
import { quality } from "@/lib/intro/quality";
import { absorbNudge, absorptionEvents, absorptionTimes, CORE_R, debrisCount, edgePx, glowSteps, makeShards, newPose, recoilAt, shardAt, shardGeometry, type Geometry } from "@/lib/intro/debris";
import { fieldEnvelope } from "@/lib/intro/fieldLines";
import { DEBRIS, FX } from "@/lib/intro/tuning";

const GEO: Geometry = { cx: 640, cy: 360, w: 1280, h: 720, unit: 3.9 };
const inView = (x: number, y: number) => GEO.cx + x >= 0 && GEO.cx + x <= GEO.w && GEO.cy + y >= 0 && GEO.cy + y <= GEO.h;

describe("debris shards", () => {
  it("is deterministic for a seed and differs for another", () => {
    expect(makeShards(40)).toEqual(makeShards(40));
    expect(makeShards(40, 7).a0).not.toEqual(makeShards(40).a0);
  });

  it("counts 42, 18 and 8 per tier at the reference size, fewer on a small screen, never below 60%", () => {
    expect(debrisCount("full", 1280, 720)).toBe(42);
    expect(debrisCount("lite", 1280, 720)).toBe(18);
    expect(debrisCount("minimal", 1280, 720)).toBe(8);
    expect(debrisCount("full", 390, 844)).toBe(Math.round(42 * 0.6));
    expect(debrisCount("full", 3840, 2160)).toBe(42);
  });

  it("copes with no shards at all", () => {
    expect(absorptionTimes(makeShards(0))).toEqual([]);
  });

  it("starts at least 75% of the shards at or beyond the screen edge (6 in 7)", () => {
    for (const n of [42, 18, 8]) {
      const s = makeShards(n);
      let beyond = 0;
      for (let i = 0; i < n; i++) {
        const p = shardAt(s, i, 0, GEO);
        if (p.r >= edgePx(s.a0[i], GEO) - 1e-6) beyond++;
      }
      expect(beyond / n).toBeGreaterThanOrEqual(0.75);
    }
  });

  it("brings the off-screen ones into view before the pull begins, and keeps them in view", () => {
    const s = makeShards(42);
    for (let i = 0; i < s.n; i++) {
      if (!s.outside[i]) continue;
      const p0 = shardAt(s, i, 0, GEO);
      expect(inView(p0.x, p0.y)).toBe(false);
      const p = shardAt(s, i, 1.2, GEO);
      expect(inView(p.x, p.y)).toBe(true);
    }
  });

  it("keeps in-view shards outside the exploded machine", () => {
    const s = makeShards(42);
    // The flyby hero (flag 16) is the one piece that crosses the machine, on its way in.
    for (let i = 0; i < s.n; i++) if (!(s.flags[i] & 16)) expect(shardAt(s, i, 0.5, GEO).r).toBeGreaterThanOrEqual(FX.holdMinUnits * GEO.unit - 1e-6);
  });

  it("absorbs every shard by progress 1 (2.3 s) and reaches the core radius", () => {
    const s = makeShards(42);
    for (let i = 0; i < s.n; i++) {
      expect(shardAt(s, i, 2.3, GEO).alive).toBe(false);
      expect(shardAt(s, i, 2.3 - 1e-3 - (2.3 - s.t1[i]), GEO).r).toBeGreaterThanOrEqual(CORE_R * GEO.unit - 1);
      expect(shardAt(s, i, s.t1[i] - 1e-4, GEO).r).toBeCloseTo(CORE_R * GEO.unit, -1);
    }
  });

  it("moves inward only (heroes aside) once the pull starts", () => {
    const s = makeShards(42);
    for (let i = 0; i < s.n; i++) {
      // Heroes ricochet; pieces flagged to orbit, back up or bounce (flags 1, 2, 4) do not fall straight in either.
      if (s.hero[i] || s.flags[i] & 7) continue;
      let last = Infinity;
      for (let t = 1; t <= 2.3; t += 0.05) {
        const { r } = shardAt(s, i, t, GEO);
        expect(r).toBeLessThanOrEqual(last + 1e-6);
        last = r;
      }
    }
  });

  it("is scrub-safe: a frame is the same whatever was drawn before it", () => {
    const s = makeShards(42);
    const fresh = Array.from({ length: s.n }, (_, i) => ({ ...shardAt(s, i, 1.7, GEO) }));
    const out = newPose();
    for (let i = 0; i < s.n; i++) {
      shardAt(s, i, 2.1, GEO, out);
      shardAt(s, i, 0.2, GEO, out);
      expect(shardAt(s, i, 1.7, GEO, out)).toEqual(fresh[i]);
    }
  });

  it("has three hero shards that bounce 8% of the rim off the wheel and then still arrive", () => {
    const s = makeShards(42);
    const heroes = Array.from({ length: s.n }, (_, i) => i).filter((i) => s.hero[i]);
    expect(heroes).toHaveLength(3);
    const rim = FX.rimUnits * GEO.unit;
    for (const i of heroes) {
      let min = Infinity;
      let max = 0;
      let rises = 0;
      let last = Infinity;
      for (let t = s.t0[i]; t < s.t1[i]; t += 0.002) {
        const { r } = shardAt(s, i, t, GEO);
        if (r < min) min = r;
        if (r > last + 1e-6) {
          rises++;
          max = Math.max(max, r);
        }
        last = r;
      }
      expect(rises).toBeGreaterThan(3);
      expect(max - rim).toBeLessThanOrEqual(FX.heroBounce * rim + 1);
      expect(max - rim).toBeGreaterThan(FX.heroBounce * rim * 0.5);
      expect(shardAt(s, i, s.t1[i], GEO).alive).toBe(false);
      expect(min).toBeGreaterThanOrEqual(CORE_R * GEO.unit - 1);
    }
  });

  it("uses all four real part shapes and three depth layers, with most shards in the far and mid layers", () => {
    const s = makeShards(42);
    expect(new Set(s.kind)).toEqual(new Set([0, 1, 2, 3]));
    expect(new Set(s.layer)).toEqual(new Set([0, 1, 2]));
    const near = s.layer.filter((l) => l === 2).length;
    expect(near).toBeGreaterThan(8);
    expect(near).toBeLessThan(30);
    expect(s.backCount).toBe(s.n - near);
  });

  it("sizes shards between 0.7 and 1.4 of the real part", () => {
    const s = makeShards(42);
    for (let i = 0; i < s.n; i++) {
      expect(s.size[i]).toBeGreaterThanOrEqual(0.7);
      expect(s.size[i]).toBeLessThanOrEqual(1.4);
    }
  });

  it("leans entry directions toward the corners", () => {
    const s = makeShards(42);
    const diagonal = (a: number) => Math.min(...[1, 3, 5, 7].map((k) => Math.abs(Math.atan2(Math.sin(a - (k * Math.PI) / 4), Math.cos(a - (k * Math.PI) / 4)))));
    const near = Array.from(s.a0).filter((a) => diagonal(a) < 0.5).length;
    expect(near / s.n).toBeGreaterThan(0.5);
  });

  it("orders back shards first, grouped by shape kind", () => {
    const s = makeShards(42);
    for (let k = 1; k < s.backCount; k++) expect(s.kind[s.order[k]]).toBeGreaterThanOrEqual(s.kind[s.order[k - 1]]);
    for (let k = 0; k < s.backCount; k++) expect(s.layer[s.order[k]]).toBeLessThan(2);
    for (let k = s.backCount; k < s.n; k++) expect(s.layer[s.order[k]]).toBe(2);
  });

  it("measures the edge distance from the canvas size", () => {
    expect(edgePx(0, GEO)).toBeCloseTo(640, 6);
    expect(edgePx(Math.PI / 2, GEO)).toBeCloseTo(360, 6);
    expect(edgePx(Math.PI, { ...GEO, cx: 200 })).toBeCloseTo(200, 6);
  });

  it("nudges the glow 0.6% per absorption, ringing down, and caps the total", () => {
    expect(absorbNudge([1], 1)).toBeCloseTo(0.006, 6);
    expect(absorbNudge([1], 1.6)).toBeLessThan(0.002);
    expect(absorbNudge([1], 0.5)).toBe(0);
    expect(absorbNudge(Array(100).fill(1), 1)).toBeLessThanOrEqual(0.12);
    const times = absorptionTimes(makeShards(42));
    expect(times).toHaveLength(42);
    expect(times[0]).toBeGreaterThanOrEqual(1.5);
    expect(times.at(-1)).toBeLessThanOrEqual(2.3);
  });

  it("gives every shard of a 42-shard set its own outline, and every outline at least 2 crack segments", () => {
    const s = makeShards(42);
    const seen = new Set<string>();
    for (let i = 0; i < s.n; i++) {
      const g = shardGeometry(s, i);
      seen.add(g.fill + "|" + g.stroke);
      expect(g.cracks).toBeGreaterThanOrEqual(2);
      expect(g.stroke.length).toBeGreaterThan(g.fill.length * 0.6);
      expect(g.edges.length).toBeGreaterThanOrEqual(6 * 5);
    }
    expect(seen.size).toBe(42);
    // The outlines hold at the other counts too, and the same index is the same piece whatever the count.
    for (const n of [18, 8]) {
      const small = makeShards(n);
      const hashes = new Set(Array.from({ length: n }, (_, i) => shardGeometry(small, i).stroke));
      expect(hashes.size).toBe(n);
      expect(shardGeometry(small, 3).stroke).toBe(shardGeometry(s, 3).stroke);
    }
  });

  it("builds broken pieces: straight-edged paths with no smooth arcs outside the bolt holes, in many aspect ratios", () => {
    const s = makeShards(42);
    const ratios: number[] = [];
    for (let i = 0; i < s.n; i++) {
      const g = shardGeometry(s, i);
      const outline = g.fill.split("M").filter(Boolean);
      expect(outline[0]).not.toMatch(/[ACQSC]/);
      const nums = outline[0].replace("Z", "").split("L").map((p) => p.split(" ").map(Number));
      expect(nums.length).toBeGreaterThanOrEqual(6);
      const xs = nums.map((p) => p[0]);
      const ys = nums.map((p) => p[1]);
      ratios.push((Math.max(...xs) - Math.min(...xs)) / Math.max(0.01, Math.max(...ys) - Math.min(...ys)));
      expect(g.extent).toBeGreaterThan(1.5);
      expect(g.extent).toBeLessThan(40);
    }
    expect(Math.min(...ratios)).toBeLessThan(0.9);
    expect(Math.max(...ratios)).toBeGreaterThan(5);
    const fills = new Set(Array.from({ length: s.n }, (_, i) => shardGeometry(s, i).shade.fill.toFixed(6)));
    expect(fills.size).toBe(42);
  });

  it("has two mega pieces three times larger and a final hero fragment that lands alone after a gap", () => {
    const s = makeShards(42);
    const megas = Array.from({ length: s.n }, (_, i) => i).filter((i) => s.big[i] === DEBRIS.megaScale);
    expect(megas).toHaveLength(2);
    for (const i of megas) {
      expect(s.layer[i]).toBe(2);
      expect(s.hero[i]).toBe(1);
      expect(Math.abs(s.spin[i])).toBeGreaterThan(3);
    }
    const finals = Array.from({ length: s.n }, (_, i) => i).filter((i) => s.final[i]);
    expect(finals).toHaveLength(1);
    const f = finals[0];
    expect(s.hero[f]).toBe(1);
    expect(s.t1[f]).toBeCloseTo(2.3, 5);
    const others = Array.from({ length: s.n }, (_, i) => i).filter((i) => i !== f).map((i) => s.t1[i]);
    expect(2.3 - Math.max(...others)).toBeGreaterThanOrEqual(DEBRIS.finalGapS - 1e-6);
    const events = absorptionEvents(s);
    expect(events.at(-1)?.final).toBe(true);
    expect(events).toHaveLength(42);
    expect(events.every((e, k) => k === 0 || e.t >= events[k - 1].t)).toBe(true);
  });

  it("leaves the minimal tier without mega pieces or a final gap", () => {
    const s = makeShards(8, undefined, false);
    expect(Math.max(...s.big)).toBe(1);
    expect(s.final.some((v) => v === 1)).toBe(false);
  });

  it("steps the glow one notch per six attached fragments", () => {
    const times = Array.from({ length: 42 }, (_, i) => (i < 6 ? 1 : 2));
    expect(glowSteps(times, 0.9)).toBe(0);
    expect(glowSteps(times, 1.5)).toBeCloseTo(DEBRIS.notchGlow, 6);
    expect(glowSteps(times, 3)).toBeCloseTo(7 * DEBRIS.notchGlow, 6);
  });

  it("pushes the wheel 3 px along the travel direction and never more than twice that", () => {
    const s = makeShards(42);
    const f = Array.from({ length: s.n }, (_, i) => i).find((i) => s.final[i])!;
    const out = recoilAt(s, s.t1[f] + 0.02);
    const a = s.a0[f] + s.swirl[f];
    expect(out.x * Math.cos(a) + out.y * Math.sin(a)).toBeLessThan(0);
    for (let t = 1.5; t < 2.4; t += 0.004) expect(Math.hypot(recoilAt(s, t).x, recoilAt(s, t).y)).toBeLessThanOrEqual(DEBRIS.recoilPx * 2 + 1e-6);
    expect(Math.hypot(recoilAt(s, 1).x, recoilAt(s, 1).y)).toBe(0);
    expect(Math.hypot(recoilAt(s, s.t1[f] + 0.5).x, recoilAt(s, s.t1[f] + 0.5).y)).toBe(0);
  });

  it("fades the field lines in as the pull starts and out when the last fragment lands, and brings the pulse's lines back", () => {
    expect(fieldEnvelope(0.5)).toBe(0);
    expect(fieldEnvelope(1.0)).toBe(0);
    expect(fieldEnvelope(1.5)).toBe(1);
    expect(fieldEnvelope(2.3)).toBe(1);
    expect(fieldEnvelope(2.3 + DEBRIS.fieldFadeOutS)).toBe(0);
    expect(fieldEnvelope(2.8)).toBe(0);
    expect(fieldEnvelope(3.4)).toBe(1);
  });
});

describe("max mode (?intro=on&full)", () => {
  it("keeps the whole count on a small window, so a normal browser matches F11", () => {
    expect(debrisCount("full", 700, 700)).toBe(Math.round(42 * 0.6));
    quality.reset("full", true);
    try {
      expect(debrisCount("full", 700, 700)).toBe(42);
      expect(debrisCount("full", 390, 844)).toBe(42);
    } finally {
      quality.reset("full");
    }
    expect(debrisCount("full", 700, 700)).toBe(Math.round(42 * 0.6));
  });
});
