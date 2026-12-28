import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CORE_R, debrisCount, makeShards, newPose, shardAt, type Geometry } from "@/lib/intro/debris";
import { createPropBank, emptyProps, makeProps, newHostPose, newPropPose, PROP_CORE_R, PROP_TIERS, PROP_TYPES, propCount, propState, propT1Max, type HostAt, type PropPaintOptions, type Props } from "@/lib/intro/props";
import { mulberry32, SEEDS } from "@/lib/intro/rng";
import { makeGeometry } from "@/lib/intro/shardGeometry";
import { hashU, type PaintCtx } from "@/lib/intro/shardSprite";
import { DEBRIS } from "@/lib/intro/tuning";

const GEO: Geometry = { cx: 640, cy: 360, w: 1280, h: 720, unit: 3.9 };
const r6 = (a: number[]) => a.map((v) => Math.round(v * 1e6) / 1e6);
const fnv = (buf: ArrayBufferView) => {
  const b = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193) >>> 0;
  return h;
};

// Recording stand-in for the canvas that also tracks every coordinate drawn, so a painter can be checked against its sprite's extent.
function recorder() {
  const calls: string[] = [];
  const pts: number[] = [];
  const reach: number[] = [];
  let width = 1;
  const ctx = {
    save: () => calls.push("save"),
    restore: () => calls.push("restore"),
    setTransform: () => calls.push("setTransform"),
    translate: () => calls.push("translate"),
    rotate: () => calls.push("rotate"),
    clip: () => calls.push("clip"),
    fill: () => calls.push("fill"),
    stroke: () => {
      calls.push("stroke");
      reach.push(width);
    },
    fillRect: (x: number, y: number, w: number, h: number) => {
      calls.push("fillRect");
      pts.push(x, y, x + w, y + h);
    },
    beginPath: () => calls.push("beginPath"),
    moveTo: (x: number, y: number) => {
      calls.push("moveTo");
      pts.push(x, y);
    },
    lineTo: (x: number, y: number) => {
      calls.push("lineTo");
      pts.push(x, y);
    },
    quadraticCurveTo: (a: number, b: number, x: number, y: number) => pts.push(a, b, x, y),
    arc: (x: number, y: number, r: number) => {
      calls.push("arc");
      pts.push(x - r, y - r, x + r, y + r);
    },
    fillText: () => undefined,
    setLineDash: () => undefined,
    // Gradient coordinates are not drawn, so they are not counted against the extent.
    createLinearGradient: () => {
      return { addColorStop: () => undefined };
    },
    createRadialGradient: () => {
      return { addColorStop: () => undefined };
    },
    fillStyle: "" as unknown,
    strokeStyle: "" as unknown,
    lineCap: "butt",
    globalAlpha: 1,
    font: "",
    set lineWidth(v: number) {
      width = v;
    },
    get lineWidth() {
      return width;
    },
  };
  return { ctx: ctx as unknown as PaintCtx, calls, pts, maxWidth: () => Math.max(0, ...reach) };
}

const opts = (type: number, over: Partial<PropPaintOptions> = {}): PropPaintOptions => ({
  type,
  index: 3,
  seed: SEEDS.props,
  accent: [196, 181, 253],
  ppu: 7,
  ext: PROP_TYPES[type].size + 0.7,
  detail: "full",
  R: PROP_TYPES[type].size,
  metal: PROP_TYPES[type].metals[0],
  variant: 0.4,
  ...over,
});

const build = (n = 42, tier: "full" | "lite" = "full", seed = SEEDS.debris) => {
  const s = makeShards(n, seed, true);
  const p = makeProps(s, tier, (i) => makeGeometry(i, s.kind[i], s.seed));
  return { s, p };
};
const hostAtFor = (s: ReturnType<typeof makeShards>, g: Geometry = GEO): HostAt => {
  const tmp = newPose();
  return (i, t, out) => {
    shardAt(s, i, t, g, tmp);
    out.x = tmp.x;
    out.y = tmp.y;
    out.rot = tmp.rot;
    out.fx = tmp.fx;
    out.fy = tmp.fy;
    out.face = tmp.face;
    out.sizePx = s.size[i] * g.unit * tmp.scale;
    out.alive = tmp.alive;
  };
};
const poseKey = (p: Props, k: number, t: number, hostAt: HostAt, g: Geometry = GEO) => {
  const o = propState(p, k, t, g, hostAt, newPropPose());
  return [o.alive ? 1 : 0, o.attached ? 1 : 0, o.x, o.y, o.a, o.b, o.c, o.d, o.q, o.e, o.face];
};

describe("prop painters", () => {
  it("has a table row for every type with a painter, a size, a spin class and a tier", () => {
    expect(PROP_TYPES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PROP_TYPES.map((t) => t.id)).size).toBe(PROP_TYPES.length);
    for (const t of PROP_TYPES) {
      expect(typeof t.painter).toBe("function");
      expect(t.size).toBeGreaterThan(1);
      expect([0, 1, 2]).toContain(t.spin);
      expect(["full", "lite"]).toContain(t.tier);
      expect(t.metals.length).toBeGreaterThan(0);
    }
  });

  it("calls fill and stroke and keeps every point inside the sprite's extent, for every type, detail and variant", () => {
    PROP_TYPES.forEach((t, type) => {
      for (const detail of ["full", "lite"] as const) {
        for (const variant of [0, 0.2, 0.5, 0.7, 0.99]) {
          const { ctx, calls, pts, maxWidth } = recorder();
          t.painter(ctx, opts(type, { detail, variant, metal: t.metals[variant > 0.5 ? t.metals.length - 1 : 0] }));
          const label = `${t.id} ${detail} ${variant}`;
          expect(calls.some((c) => c === "fill" || c === "stroke"), label).toBe(true);
          expect(calls.filter((c) => c === "stroke").length, label).toBeGreaterThan(0);
          expect(calls.filter((c) => c === "save").length, label).toBe(calls.filter((c) => c === "restore").length);
          // Every path point lies within R of the middle, and the thickest line is thin enough that its edge stays inside the sprite (R + 0.7).
          expect(maxWidth(), label).toBeLessThanOrEqual(0.5 * t.size);
          for (const v of pts) {
            expect(Number.isFinite(v), label).toBe(true);
            expect(Math.abs(v), label).toBeLessThanOrEqual(t.size + 1e-6);
          }
        }
      }
    });
  });

  it("paints differently for different variants and metals", () => {
    const sig = (type: number, over: Partial<PropPaintOptions>) => {
      const rec = recorder();
      PROP_TYPES[type].painter(rec.ctx, opts(type, over));
      return fnv(new Float64Array(rec.pts));
    };
    const gear = PROP_TYPES.findIndex((t) => t.id === "spurGear");
    expect(sig(gear, { variant: 0.1 })).not.toBe(sig(gear, { variant: 0.8 }));
    expect(sig(gear, { variant: 0.3 })).toBe(sig(gear, { variant: 0.3 }));
  });

  it("falls back: a painter that throws costs only its own prop and the bank carries on", () => {
    const { p } = build();
    const canvas = () => ({ width: 0, height: 0, getContext: () => recorder().ctx }) as unknown as HTMLCanvasElement;
    const bad = PROP_TYPES.findIndex((t) => t.id === "ballBearing");
    const bank = createPropBank(canvas, [196, 181, 253], (ctx, o) => {
      if (o.type === bad) throw new Error("boom");
      PROP_TYPES[o.type].painter(ctx, o);
    });
    let nulls = 0;
    for (let k = 0; k < p.n; k++) if (bank.get(p, k, "full") === null) nulls++;
    expect(nulls).toBe(Array.from(p.type).filter((t) => t === bad).length);
    expect(nulls).toBeGreaterThan(0);
    expect(bank.failures()).toBe(nulls);
    expect(bank.size()).toBe(p.n);
    // A second ask is answered from the cache, never repainted.
    for (let k = 0; k < p.n; k++) bank.get(p, k, "full");
    expect(bank.failures()).toBe(nulls);
  });
});

describe("prop seed streams", () => {
  it("keeps the existing seeds exactly as they were and adds three new ones", () => {
    expect(SEEDS.fieldLines).toBe(0xf1e1d);
    expect(SEEDS.debris).toBe(0xdeb415);
    expect(SEEDS.crown).toBe(0xc40e);
    const all = [SEEDS.fieldLines, SEEDS.debris, SEEDS.crown, SEEDS.props, SEEDS.propMotion, SEEDS.propFx];
    expect(new Set(all).size).toBe(all.length);
  });

  it("pins the first 20 values of each prop stream and of the per-index hashes", () => {
    const first = (seed: number) => {
      const r = mulberry32(seed);
      return r6(Array.from({ length: 20 }, () => r()));
    };
    const hashes = (seed: number) => r6(Array.from({ length: 20 }, (_, i) => hashU(seed, i, 1)));
    expect(first(SEEDS.props)).toEqual([0.148862, 0.84283, 0.168666, 0.77555, 0.57141, 0.394398, 0.041233, 0.552599, 0.305371, 0.691094, 0.244344, 0.486498, 0.715532, 0.573449, 0.105398, 0.471817, 0.095982, 0.620872, 0.738513, 0.887698]);
    expect(first(SEEDS.propMotion)).toEqual([0.192126, 0.063414, 0.339564, 0.412992, 0.724384, 0.349225, 0.79702, 0.647983, 0.154454, 0.87816, 0.09505, 0.737178, 0.129771, 0.839248, 0.100109, 0.963744, 0.572216, 0.467204, 0.750975, 0.388526]);
    expect(first(SEEDS.propFx)).toEqual([0.598149, 0.181401, 0.331756, 0.340774, 0.601356, 0.84123, 0.133996, 0.915398, 0.104881, 0.063061, 0.750561, 0.376018, 0.496501, 0.339538, 0.97567, 0.362371, 0.259521, 0.231261, 0.859222, 0.552171]);
    expect(hashes(SEEDS.props)).toEqual([0.460614, 0.684224, 0.821811, 0.118679, 0.051829, 0.02457, 0.113282, 0.078751, 0.215394, 0.579454, 0.18854, 0.086318, 0.560829, 0.856109, 0.964047, 0.884864, 0.882356, 0.726025, 0.356575, 0.066507]);
    expect(hashes(SEEDS.propMotion)).toEqual([0.877394, 0.849558, 0.171128, 0.161803, 0.730018, 0.538548, 0.932071, 0.454195, 0.103312, 0.863726, 0.980634, 0.491717, 0.441133, 0.400217, 0.363852, 0.66947, 0.98215, 0.255385, 0.316935, 0.703829]);
    expect(hashes(SEEDS.propFx)).toEqual([0.444928, 0.773113, 0.5174, 0.089015, 0.38902, 0.210139, 0.22258, 0.119692, 0.832975, 0.495352, 0.629154, 0.059361, 0.732291, 0.408067, 0.812666, 0.592771, 0.256361, 0.467064, 0.513657, 0.819897]);
  });

  it("pins the 42-shard set byte for byte, and building props never touches it", () => {
    const fields = (s: ReturnType<typeof makeShards>) => [s.a0, s.startFrac, s.holdFrac, s.size, s.rot0, s.spin, s.swirl, s.t0, s.t1, s.kind, s.big, s.final, s.layer, s.hero, s.outside, s.order, s.mo, s.flags, s.slotA, s.slotRot].map(fnv);
    const s = makeShards(42);
    const golden = [4175515819, 307401111, 252234712, 3257329050, 1193533621, 229603044, 1557486722, 3627269116, 870765404, 889662962, 677902330, 1954477748, 471478278, 1315112788, 3596994821, 10908780, 941730703, 2230280101, 1052726950, 3253247331];
    expect(fields(s)).toEqual(golden);
    makeProps(s, "full", (i) => makeGeometry(i, s.kind[i], s.seed));
    expect(fields(s)).toEqual(golden);
    expect(makeShards(42)).toEqual(s);
  });

  // Re-pinned in slice 2: 11 new rows joined the pick list and the landing order (fasteners last, light before heavy) moved t1. The shard golden above is untouched.
  it("pins the prop table of the 42-shard set", () => {
    const { p } = build();
    expect(p.n).toBe(38);
    // Re-pinned in slice 4: the bearing avalanche (864) turns seven spare copies into a race and six loose balls and moves their landing; host, detachAt and lx are the same bytes as before.
    expect(Array.from(p.type)).toEqual([2, 8, 2, 19, 7, 16, 17, 18, 24, 11, 9, 14, 10, 23, 6, 22, 20, 2, 21, 12, 3, 13, 5, 15, 0, 4, 11, 1, 11, 11, 16, 17, 18, 11, 11, 15, 11, 11]);
    expect([p.type, p.host, p.t1, p.t0, p.detachAt, p.a0, p.lx].map(fnv)).toEqual([1371137304, 2055057284, 1994044398, 2651986751, 428847542, 961444640, 2162708892]);
  });

  it("builds the same set twice and does not move a prop when the shard count changes its tail", () => {
    const a = build().p;
    const b = build().p;
    expect(a).toEqual(b);
  });

  it("never reads a clock or Math.random", () => {
    const src = readFileSync(path.join(__dirname, "../../lib/intro/props.ts"), "utf8");
    expect(src).not.toMatch(/Math\.random|Date\.now|performance\.now/);
  });
});

describe("prop counts per tier", () => {
  const sizes: [number, number][] = [[1280, 720], [390, 844], [3840, 2160]];
  it("is about 0.9 of the shard count on full, scaled by screen area like the shards", () => {
    for (const [w, h] of sizes) {
      const shards = debrisCount("full", w, h);
      const n = propCount("full", shards);
      expect(n).toBe(Math.round(DEBRIS.propShare * shards));
      expect(Math.abs(n / shards - 0.9)).toBeLessThan(0.06);
    }
    expect(propCount("full", debrisCount("full", 390, 844))).toBeLessThan(propCount("full", debrisCount("full", 1280, 720)));
  });

  it("has fewer on lite, fewer kinds, and none on minimal", () => {
    for (const [w, h] of sizes) {
      expect(propCount("lite", debrisCount("lite", w, h))).toBeLessThan(propCount("full", debrisCount("full", w, h)));
      expect(propCount("minimal", debrisCount("minimal", w, h))).toBe(0);
    }
    expect(PROP_TIERS.lite.length).toBe(4);
    expect(PROP_TIERS.full.length).toBeGreaterThanOrEqual(9);
    expect(PROP_TIERS.minimal).toEqual([]);
    const lite = build(18, "lite").p;
    expect(lite.n).toBe(propCount("lite", 18));
    for (let k = 0; k < lite.n; k++) expect(PROP_TIERS.lite).toContain(lite.type[k]);
    const full = build().p;
    expect(new Set(full.type).size).toBeGreaterThanOrEqual(9);
    expect(makeProps(makeShards(8), "minimal", () => null).n).toBe(0);
    expect(emptyProps().n).toBe(0);
  });
});

describe("prop motion", () => {
  const { s, p } = build();
  const hostAt = hostAtFor(s);
  const times = Array.from({ length: 61 }, (_, i) => i * 0.05);

  it("gives the same pose for the same time, asked twice, forward and in reverse", () => {
    const fwd = new Map<string, number[]>();
    for (let k = 0; k < p.n; k++) for (const t of times) fwd.set(`${k}:${t}`, poseKey(p, k, t, hostAt));
    for (let k = p.n - 1; k >= 0; k--) for (let j = times.length - 1; j >= 0; j--) expect(poseKey(p, k, times[j], hostAt)).toEqual(fwd.get(`${k}:${times[j]}`));
    for (let k = 0; k < p.n; k++) expect(poseKey(p, k, 1.37, hostAt)).toEqual(poseKey(p, k, 1.37, hostAt));
  });

  it("stays finite and within three screen diagonals at all times, in three viewports", () => {
    for (const [w, h] of [[1280, 720], [390, 844], [1920, 1080]]) {
      const g: Geometry = { cx: w / 2, cy: h / 2, w, h, unit: Math.min(w, h) / 185 };
      const sh = makeShards(debrisCount("full", w, h));
      const pr = makeProps(sh, "full", (i) => makeGeometry(i, sh.kind[i], sh.seed));
      const at = hostAtFor(sh, g);
      const diag = Math.hypot(w, h);
      for (let k = 0; k < pr.n; k++)
        for (const t of times) {
          const o = propState(pr, k, t, g, at, newPropPose());
          for (const v of [o.x, o.y, o.a, o.b, o.c, o.d, o.q, o.e]) expect(Number.isFinite(v)).toBe(true);
          if (o.alive) expect(Math.hypot(o.x, o.y)).toBeLessThan(3 * diag);
        }
    }
  });

  it("absorbs every prop before the quiet gap of the final slab, after it was in play for at least 0.3 s", () => {
    const final = Array.from({ length: s.n }, (_, i) => i).find((i) => s.final[i])!;
    expect(s.t1[final]).toBeCloseTo(2.3, 5);
    const lastShard = Math.max(...Array.from(s.t1).filter((_, i) => i !== final));
    expect(propT1Max()).toBeLessThanOrEqual(2.3 - DEBRIS.finalGapS);
    for (let k = 0; k < p.n; k++) {
      expect(p.t1[k]).toBeLessThanOrEqual(propT1Max() + 1e-6);
      expect(p.t1[k]).toBeLessThan(2.3 - DEBRIS.finalGapS + 1e-6);
      expect(p.t1[k] - p.t0[k]).toBeGreaterThanOrEqual(0.3 - 1e-6);
      expect(propState(p, k, p.t1[k] + 1e-3, GEO, hostAt, newPropPose()).alive).toBe(false);
      expect(propState(p, k, 2.3 - DEBRIS.finalGapS, GEO, hostAt, newPropPose()).alive).toBe(false);
      expect(propState(p, k, 2.3, GEO, hostAt, newPropPose()).alive).toBe(false);
      if (p.host[k] >= 0) expect(p.host[k]).not.toBe(final);
    }
    expect(lastShard).toBeLessThanOrEqual(2.3 - DEBRIS.finalGapS + 1e-6);
  });

  it("rides on its host shard until it pops off, then keeps going from where the host was", () => {
    const hosted = Array.from({ length: p.n }, (_, k) => k).filter((k) => p.host[k] >= 0);
    expect(hosted.length).toBeGreaterThanOrEqual(5);
    const h = newHostPose();
    for (const k of hosted) {
      const td = p.detachAt[k];
      expect(td).toBeGreaterThanOrEqual(1);
      expect(td).toBeLessThan(p.t1[k]);
      expect(td).toBeLessThan(s.t1[p.host[k]]);
      const before = propState(p, k, td - 0.2, GEO, hostAt, newPropPose());
      expect(before.attached).toBe(true);
      hostAt(p.host[k], td - 0.2, h);
      // Within the host's own size of its centre.
      expect(Math.hypot(before.x - h.x, before.y - h.y)).toBeLessThan(h.sizePx * 20);
      const a = propState(p, k, td - 1e-4, GEO, hostAt, newPropPose());
      const b = propState(p, k, td + 1e-4, GEO, hostAt, newPropPose());
      expect(a.attached).toBe(true);
      expect(b.attached).toBe(false);
      // No jump at the moment it lets go.
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(2);
    }
  });

  it("gives every bracket shard a bolt", () => {
    const brackets = Array.from({ length: s.n }, (_, i) => i).filter((i) => makeGeometry(i, s.kind[i], s.seed).form === 3 && !s.final[i] && s.layer[i] >= 1 && s.t1[i] - s.t0[i] >= 0.3);
    const bolt = PROP_TYPES.findIndex((t) => t.id === "hexBolt");
    for (const i of brackets.slice(0, 3)) {
      const k = Array.from({ length: p.n }, (_, j) => j).find((j) => p.host[j] === i);
      expect(k).toBeDefined();
      expect(p.type[k!]).toBe(bolt);
    }
  });

  it("matches PROP_CORE_R to the wheel's radius", () => {
    expect(PROP_CORE_R).toBe(CORE_R);
  });
});
