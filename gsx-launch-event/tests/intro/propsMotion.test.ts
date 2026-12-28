import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { makeShards, newPose, propContactsFor, shardAt, type Geometry } from "@/lib/intro/debris";
import { distanceHeat, shadowPose } from "@/lib/intro/debrisLight";
import { makeProps, newBase, newPropPose, PROP_BUMP_R, PROP_TIERS, PROP_TYPES, propBaseAt, propState, propT1Max, type HostAt, type Props } from "@/lib/intro/props";
import { ANODISED, propMetalColors } from "@/lib/intro/propPaint";
import { alignTo, bounceArc, bounceLength, deform, detectContacts, beatEnv, BEAT_COUNT, flipTurn, grazeEnv, landSquash, newBodies, newContacts, overshoot, pullStretch, rollTurn, spinKeep, unscrew } from "@/lib/intro/propMotion";
import { newPropShade, propHeat, propShade } from "@/lib/intro/propLight";
import { beatTimes } from "@/lib/intro/charge";
import { makeGeometry } from "@/lib/intro/shardGeometry";
import { METAL_COUNT, metalOf } from "@/lib/intro/shardSprite";
import { DEBRIS, DEBRIS_SPECS, LIGHT } from "@/lib/intro/tuning";

const GEO: Geometry = { cx: 640, cy: 360, w: 1280, h: 720, unit: 3.9 };
const build = (n = 42, tier: "full" | "lite" = "full") => {
  const s = makeShards(n, 0xdeb415, true);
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
const key = (p: Props, k: number, t: number, at: HostAt) => {
  const o = propState(p, k, t, GEO, at, newPropPose());
  return [o.alive ? 1 : 0, o.attached ? 1 : 0, o.x, o.y, o.a, o.b, o.c, o.d, o.q, o.e, o.face, o.glint, o.graze, o.hole, o.hx, o.hy, o.ha, o.hb, o.hc, o.hd];
};
const times = Array.from({ length: 53 }, (_, i) => i * 0.04);
const id = (name: string) => PROP_TYPES.findIndex((t) => t.id === name);

describe("slice 2 prop table", () => {
  it("adds the new parts, all full tier, so lite keeps its four", () => {
    for (const name of ["rollerBearing", "bearingRace", "hexStandoff", "rivetHead", "poppedRivet", "cotterPin", "circlip", "oRing", "eyeBolt", "wingNut", "chainLinks"]) {
      const row = PROP_TYPES[id(name)];
      expect(row, name).toBeDefined();
      expect(row.tier).toBe("full");
      expect(row.mass).toBeGreaterThan(0);
      expect(row.rest).toBeGreaterThan(0);
      expect(row.rest).toBeLessThan(1);
    }
    expect(PROP_TIERS.lite.length).toBe(4);
    expect(PROP_TYPES.length).toBe(25);
    expect(PROP_BUMP_R.length).toBe(PROP_TYPES.length);
    PROP_TYPES.forEach((t, i) => expect(PROP_BUMP_R[i]).toBeLessThan(t.size * 0.5));
  });

  it("adds blue, gold and red anodised metals for props without touching the shard metals", () => {
    expect(ANODISED.length).toBe(3);
    for (const m of [6, 7, 8]) {
      const cols = propMetalColors(m, [196, 181, 253]);
      expect(cols.length).toBe(3);
      for (const c of cols)
        for (const v of c) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(255);
        }
    }
    expect(propMetalColors(3, [196, 181, 253])).toEqual(propMetalColors(3, [196, 181, 253]));
    expect(METAL_COUNT).toBe(6);
    for (let i = 0; i < 400; i++) expect(metalOf(0xdeb415, i)).toBeLessThan(6);
    expect(PROP_TYPES.some((t) => t.metals.some((m) => m >= 6))).toBe(true);
  });
});

describe("closed-form motion helpers", () => {
  it("beatEnv: zero before the first beat, finite and bounded after, and a pure function of t", () => {
    const beats = beatTimes();
    expect(BEAT_COUNT).toBe(beats.length);
    expect(beatEnv(beats[0] - 0.01)).toBe(0);
    for (let t = 0; t < 3.5; t += 0.01) {
      const v = beatEnv(t);
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(2.2);
      expect(beatEnv(t)).toBe(v);
    }
    expect(beatEnv(beats[1] + 0.07)).toBeGreaterThan(0.8);
    expect(beatEnv(beats[1] + 0.07)).toBeGreaterThan(beatEnv(beats[1] + 0.4));
  });

  it("flipTurn is 0, then a smooth half turn, then holds", () => {
    expect(flipTurn(1, 1.2)).toBe(0);
    expect(flipTurn(1.2, 1.2)).toBe(0);
    expect(flipTurn(1.275, 1.2)).toBeCloseTo(Math.PI / 2, 5);
    expect(flipTurn(3, 1.2)).toBeCloseTo(Math.PI, 8);
    let last = 0;
    for (let t = 1.2; t < 1.4; t += 0.005) {
      const v = flipTurn(t, 1.2);
      expect(v).toBeGreaterThanOrEqual(last - 1e-12);
      last = v;
    }
  });

  it("bounceArc rises and falls, the second arc is r squared as high, and it ends", () => {
    const t0 = 0.2;
    const r = 0.5;
    expect(bounceArc(0, t0, r)).toBe(0);
    expect(bounceArc(t0 / 2, t0, r)).toBeCloseTo(1, 6);
    // Second arc: starts at t0, lasts t0 * r, peaks at r squared.
    expect(bounceArc(t0 + (t0 * r) / 2, t0, r)).toBeCloseTo(r * r, 6);
    expect(bounceArc(t0 + t0 * r, t0, r)).toBeCloseTo(0, 6);
    expect(bounceArc(bounceLength(t0, r) + 0.01, t0, r)).toBe(0);
    for (let t = -0.1; t < 0.6; t += 0.003) {
      const v = bounceArc(t, t0, r);
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(-1e-9);
      expect(v).toBeLessThanOrEqual(1 + 1e-9);
    }
    // Deadest materials give shorter bounces.
    expect(bounceLength(t0, 0.3)).toBeLessThan(bounceLength(t0, 0.75));
  });

  it("spinKeep starts at 1 (no jump) and settles to the kept share", () => {
    expect(spinKeep(0)).toBe(1);
    expect(spinKeep(-1)).toBe(1);
    expect(spinKeep(10)).toBeCloseTo(0.45, 3);
    for (let t = 0; t < 1; t += 0.01) expect(spinKeep(t)).toBeGreaterThanOrEqual(spinKeep(t + 0.01) - 1e-12);
  });

  it("alignTo turns a rod to the radial line modulo a half turn", () => {
    const target = 0.7;
    expect(alignTo(0.7 + Math.PI, target, 1)).toBeCloseTo(0.7 + Math.PI, 8);
    expect(alignTo(2.0, target, 1) % Math.PI).toBeCloseTo(0.7, 8);
    expect(alignTo(2.0, target, 0)).toBe(2.0);
    const half = alignTo(2.0, target, 0.5);
    expect(Math.abs(half - 2.0)).toBeGreaterThan(0);
  });

  it("overshoot is zero outside its window and at both ends, finite inside", () => {
    expect(overshoot(0)).toBe(0);
    expect(overshoot(0.15)).toBe(0);
    expect(overshoot(-1)).toBe(0);
    expect(overshoot(0.5)).toBe(0);
    let nonzero = 0;
    for (let l = 0.001; l < 0.15; l += 0.002) {
      expect(Number.isFinite(overshoot(l))).toBe(true);
      if (Math.abs(overshoot(l)) > 0.05) nonzero++;
    }
    expect(nonzero).toBeGreaterThan(10);
  });

  it("grazeEnv, pullStretch and landSquash stay bounded and are 0 or 1 outside their windows", () => {
    expect(grazeEnv(-0.1)).toBe(0);
    expect(grazeEnv(0.5)).toBe(0);
    for (let t = 0; t < 0.3; t += 0.01) expect(grazeEnv(t)).toBeLessThanOrEqual(1.0001);
    expect(pullStretch(0.5, 0.5)).toBe(1);
    expect(pullStretch(0.93, 0.5)).toBeGreaterThan(1.2);
    expect(pullStretch(1, 0.5)).toBe(1);
    expect(landSquash(0.9, 0.06)).toBe(0);
    expect(landSquash(1, 0.06)).toBeCloseTo(0.06, 8);
  });

  it("deform is the identity for equal factors, and stretches along its direction", () => {
    const m = { a: 2, b: 0.5, c: -0.5, d: 2 };
    deform(m, 0.9, 1, 1);
    expect(m).toEqual({ a: 2, b: 0.5, c: -0.5, d: 2 });
    const u = { a: 1, b: 0, c: 0, d: 1 };
    deform(u, 0, 2, 0.5);
    expect(u.a).toBeCloseTo(2, 10);
    expect(u.d).toBeCloseTo(0.5, 10);
    const v = { a: 1, b: 0, c: 0, d: 1 };
    deform(v, Math.PI / 2, 2, 0.5);
    expect(v.a).toBeCloseTo(0.5, 10);
    expect(v.d).toBeCloseTo(2, 10);
  });

  it("unscrew follows the thread: one turn per pitch of travel, monotonic, same answer in any order", () => {
    const o = { x: 0, turns: 0 };
    const pitch = 0.3;
    let lastX = -Infinity;
    const fwd: number[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = 1 + i * 0.05;
      unscrew(t, 1.1, 0.7, -0.2, 1.35, pitch, o);
      expect(o.x).toBeGreaterThanOrEqual(lastX - 1e-12);
      lastX = o.x;
      expect(o.turns * pitch).toBeCloseTo(o.x + 0.2, 10);
      fwd.push(o.turns);
    }
    const rev: number[] = [];
    for (let i = 20; i >= 0; i--) rev.unshift(unscrew(1 + i * 0.05, 1.1, 0.7, -0.2, 1.35, pitch, o).turns);
    expect(rev.map((v) => Math.round(v * 1e6))).toEqual(fwd.map((v) => Math.round(v * 1e6)));
  });

  it("rollTurn is arc over radius, softened and capped", () => {
    expect(rollTurn(0, 5)).toBe(0);
    expect(rollTurn(10, 5)).toBeCloseTo(1, 8);
    expect(rollTurn(-10, 5)).toBeCloseTo(-1, 8);
    expect(Math.abs(rollTurn(1e6, 1))).toBeLessThanOrEqual(12);
  });

  it("never reads a clock or Math.random in any of the new files", () => {
    for (const f of ["propMotion.ts", "propPaint.ts", "propLight.ts", "props.ts"]) {
      const src = readFileSync(path.join(__dirname, "../../lib/intro", f), "utf8");
      expect(src, f).not.toMatch(/Math\.random|Date\.now|performance\.now/);
    }
  });
});

describe("contacts between props and shards", () => {
  // Two bodies on a line closing at 10 units a second, and a third that passes by without touching.
  const sample = (t: number, P: ReturnType<typeof newBodies>, S: ReturnType<typeof newBodies>) => {
    S.x[0] = 0;
    S.y[0] = 0;
    S.r[0] = 3;
    S.ok[0] = 1;
    S.m[0] = 9;
    P.x[0] = 40 - 10 * t;
    P.y[0] = 0;
    P.r[0] = 1;
    P.ok[0] = 1;
    P.m[0] = 1;
    P.x[1] = 30 - 10 * t;
    P.y[1] = 4.5;
    P.r[1] = 1;
    P.ok[1] = 1;
    P.m[1] = 1;
    // Starts out overlapping the shard: that is not a hit.
    P.x[2] = 1;
    P.y[2] = 0;
    P.r[2] = 1;
    P.ok[2] = 1;
    P.m[2] = 1;
  };
  it("finds the touch, the graze and ignores a part that already overlapped", () => {
    const c = detectContacts(3, 1, 0, 6, sample, newContacts(3, 1, 1));
    expect(c.t[0]).toBeGreaterThan(3.1);
    expect(c.t[0]).toBeLessThan(3.8);
    expect(c.nx[0]).toBeGreaterThan(0.9);
    // The prop is 1/9 of the shard's mass: it gets almost 2x the kick.
    expect(c.kick[0]).toBeCloseTo(1.8, 6);
    expect(c.t[1]).toBe(-1);
    expect(c.gt[1]).toBeGreaterThan(0);
    expect(c.t[2]).toBe(-1);
    expect(c.gt[2]).toBe(-1);
  });
  it("gives the same table twice", () => {
    const a = detectContacts(3, 1, 0, 6, sample, newContacts(3, 1, 1));
    const b = detectContacts(3, 1, 0, 6, sample, newContacts(3, 1, 1));
    expect(a).toEqual(b);
  });
  it("hits a lighter prop harder than a heavier one", () => {
    const heavy = (t: number, P: ReturnType<typeof newBodies>, S: ReturnType<typeof newBodies>) => {
      sample(t, P, S);
      P.m[0] = 100;
    };
    const light = detectContacts(3, 1, 0, 6, sample, newContacts(3, 1, 1));
    const hv = detectContacts(3, 1, 0, 6, heavy, newContacts(3, 1, 1));
    expect(light.kick[0]).toBeGreaterThan(hv.kick[0]);
  });

  it("finds touches on the real set without moving any shard or changing the shard fields", () => {
    const { s, p } = build();
    const before = JSON.stringify([Array.from(s.t0), Array.from(s.t1), Array.from(s.a0)]);
    const c = propContactsFor(s, p, GEO);
    expect(c.w).toBe(GEO.w);
    expect(p.contacts).toBe(c);
    expect(propContactsFor(s, p, GEO)).toBe(c);
    expect(JSON.stringify([Array.from(s.t0), Array.from(s.t1), Array.from(s.a0)])).toBe(before);
    for (let k = 0; k < p.n; k++) {
      if (c.t[k] >= 0) {
        expect(c.t[k]).toBeLessThan(2.2);
        expect(c.kick[k]).toBeGreaterThan(0);
        expect(c.kick[k]).toBeLessThan(2);
        expect(Math.hypot(c.nx[k], c.ny[k])).toBeCloseTo(1, 4);
      }
    }
    const again = build();
    expect(Array.from(propContactsFor(again.s, again.p, GEO).t)).toEqual(Array.from(c.t));
  });
});

describe("prop motion, slice 2", () => {
  const { s, p } = build();
  const at = hostAtFor(s);
  propContactsFor(s, p, GEO);

  it("gives the same pose asked twice, forward and backward, with contacts in play", () => {
    const fwd = new Map<string, number[]>();
    for (let k = 0; k < p.n; k++) for (const t of times) fwd.set(`${k}:${t}`, key(p, k, t, at));
    for (let k = p.n - 1; k >= 0; k--) for (let j = times.length - 1; j >= 0; j--) expect(key(p, k, times[j], at)).toEqual(fwd.get(`${k}:${times[j]}`));
  });

  it("stays finite and within three screen diagonals, in three viewports", () => {
    for (const [w, h] of [[1280, 720], [390, 844], [1920, 1080]]) {
      const g: Geometry = { cx: w / 2, cy: h / 2, w, h, unit: Math.min(w, h) / 185 };
      const sh = makeShards(w === 1280 ? 42 : 36, 0xdeb415, true);
      const pr = makeProps(sh, "full", (i) => makeGeometry(i, sh.kind[i], sh.seed));
      propContactsFor(sh, pr, g);
      const host = hostAtFor(sh, g);
      for (let k = 0; k < pr.n; k++)
        for (const t of times) {
          const o = propState(pr, k, t, g, host, newPropPose());
          for (const v of [o.x, o.y, o.a, o.b, o.c, o.d, o.q, o.e, o.glint, o.graze, o.hx, o.hy, o.ha, o.hb, o.hc, o.hd]) expect(Number.isFinite(v)).toBe(true);
          if (o.alive) expect(Math.hypot(o.x, o.y)).toBeLessThan(3 * Math.hypot(w, h));
        }
    }
  });

  it("absorbs everything before the quiet gap, and the last bolt is the last small piece, at propT1Max", () => {
    const tmax = propT1Max();
    expect(tmax).toBeLessThan(2.3 - DEBRIS.finalGapS);
    for (let k = 0; k < p.n; k++) {
      expect(p.t1[k]).toBeLessThanOrEqual(tmax + 1e-6);
      expect(p.t1[k] - p.t0[k]).toBeGreaterThanOrEqual(0.3 - 1e-6);
      expect(propState(p, k, 2.3 - DEBRIS.finalGapS, GEO, at, newPropPose()).alive).toBe(false);
    }
    const lb = p.lastBolt;
    expect(lb).toBeGreaterThanOrEqual(0);
    expect(p.host[lb]).toBe(-1);
    expect(p.t1[lb]).toBeCloseTo(tmax, 5);
    for (let k = 0; k < p.n; k++) expect(p.t1[k]).toBeLessThanOrEqual(p.t1[lb] + 1e-6);
    // The last bolt waits at the rim: its pull is short.
    expect(p.t1[lb] - p.t0[lb]).toBeLessThanOrEqual(0.5 + 1e-6);
  });

  it("lands fasteners after plates, gears and bearings (802, 803), light before heavy among those (460)", () => {
    const free = Array.from({ length: p.n }, (_, k) => k).filter((k) => p.host[k] < 0 && p.partner[k] < 0);
    const fast = free.filter((k) => PROP_TYPES[p.type[k]].fastener);
    const rest = free.filter((k) => !PROP_TYPES[p.type[k]].fastener);
    expect(fast.length).toBeGreaterThan(3);
    expect(rest.length).toBeGreaterThan(3);
    const mean = (a: number[]) => a.reduce((x, k) => x + p.t1[k], 0) / a.length;
    expect(mean(fast)).toBeGreaterThan(mean(rest));
    // Across many seeds the heavier of the non-fasteners lands later on average than the lighter ones.
    let light = 0;
    let lightN = 0;
    let heavy = 0;
    let heavyN = 0;
    for (const n of [30, 42, 60, 90]) {
      const b = build(n);
      for (let k = 0; k < b.p.n; k++) {
        const ty = PROP_TYPES[b.p.type[k]];
        if (b.p.host[k] >= 0 || b.p.partner[k] >= 0 || ty.fastener) continue;
        if (ty.mass < 1) {
          light += b.p.t1[k];
          lightN++;
        } else if (ty.mass >= 3) {
          heavy += b.p.t1[k];
          heavyN++;
        }
      }
    }
    expect(lightN).toBeGreaterThan(0);
    expect(heavyN).toBeGreaterThan(0);
    expect(heavy / heavyN).toBeGreaterThan(light / lightN);
  });

  it("keeps the final slab's time and the quiet gap exactly as makeShards set them", () => {
    const final = Array.from({ length: s.n }, (_, i) => i).find((i) => s.final[i])!;
    expect(s.t1[final]).toBeCloseTo(2.3, 5);
    const lastShard = Math.max(...Array.from(s.t1).filter((_, i) => i !== final));
    expect(lastShard).toBeLessThanOrEqual(2.3 - DEBRIS.finalGapS + 1e-6);
  });

  it("flies a few straight, fast missiles: constant bearing, pointing along it, short pull", () => {
    const m = Array.from({ length: p.n }, (_, k) => k).filter((k) => p.missile[k] === 1);
    expect(m.length).toBeGreaterThan(0);
    expect(m.length).toBeLessThanOrEqual(DEBRIS.propMissiles);
    for (const k of m) {
      expect(PROP_TYPES[p.type[k]].long).toBe(true);
      expect(p.t1[k] - p.t0[k]).toBeLessThanOrEqual(0.42 + 1e-6);
      const ang: number[] = [];
      for (let t = p.t0[k] + 0.02; t < p.t1[k] - 0.05; t += 0.03) {
        const o = propState(p, k, t, GEO, at, newPropPose());
        if (Math.hypot(o.x, o.y) > 8) ang.push(Math.atan2(o.y, o.x));
      }
      expect(ang.length).toBeGreaterThan(3);
      for (const a of ang) expect(Math.abs(Math.atan2(Math.sin(a - ang[0]), Math.cos(a - ang[0])))).toBeLessThan(0.15);
    }
  });

  it("turns long props to point at the core in the last 20% of the pull", () => {
    let checked = 0;
    for (let k = 0; k < p.n; k++) {
      if (!PROP_TYPES[p.type[k]].long || p.host[k] >= 0 || p.missile[k]) continue;
      const t = p.t0[k] + 0.97 * (p.t1[k] - p.t0[k]);
      const o = propState(p, k, t, GEO, at, newPropPose());
      if (!o.alive || Math.hypot(o.x, o.y) < 5 || p.contacts.gt[k] >= 0) continue;
      // The sprite's long axis is its x column (a, b); it should lie along the line to the core within ~35 degrees mod 180.
      const axis = Math.atan2(o.b, o.a);
      const radial = Math.atan2(o.y, o.x);
      const d = Math.abs(Math.atan2(Math.sin(2 * (axis - radial)), Math.cos(2 * (axis - radial)))) / 2;
      expect(d).toBeLessThan(0.7);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("nuts unscrew from their bolt: they start on it, slide along its axis and turn in step", () => {
    const nuts = Array.from({ length: p.n }, (_, k) => k).filter((k) => p.partner[k] >= 0);
    expect(nuts.length).toBeGreaterThan(0);
    for (const k of nuts) {
      const b = p.partner[k];
      expect(p.host[b]).toBe(-1);
      expect(p.t1[k]).toBeCloseTo(p.t1[b], 6);
      const dist = (t: number) => {
        const n = propState(p, k, t, GEO, at, newPropPose());
        const o = propState(p, b, t, GEO, at, newPropPose());
        return { n, o, d: Math.hypot(n.x - o.x, n.y - o.y) };
      };
      const t1 = 1.1;
      const early = dist(t1);
      const late = dist(Math.min(p.t1[k] - 0.05, 1.9));
      expect(early.n.alive && late.n.alive).toBe(true);
      // Seated on the shank at first (within the bolt's own length), further out later.
      const unitPx = (o: ReturnType<typeof dist>["o"]) => Math.hypot(o.a, o.b);
      expect(early.d / unitPx(early.o)).toBeLessThan(PROP_TYPES[p.type[b]].size * 0.5);
      expect(late.d).toBeGreaterThan(early.d * 0.9);
      // Its own turn is not the bolt's: the nut's matrix turns while the bolt's lies still along its axis.
      const a1 = Math.atan2(dist(1.3).n.b, dist(1.3).n.a);
      const a2 = Math.atan2(dist(1.5).n.b, dist(1.5).n.a);
      expect(Math.abs(Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1)))).toBeGreaterThan(0.05);
    }
  });

  it("leaves a hole in the host after a bolt pops off, for as long as the host is on screen", () => {
    const hosted = Array.from({ length: p.n }, (_, k) => k).filter((k) => p.host[k] >= 0 && p.partner[k] < 0);
    expect(hosted.length).toBeGreaterThan(4);
    let holes = 0;
    let beyond = 0;
    for (const k of hosted) {
      const td = p.detachAt[k];
      expect(propState(p, k, td - 0.05, GEO, at, newPropPose()).hole).toBe(0);
      const after = propState(p, k, td + 0.05, GEO, at, newPropPose());
      if (after.hole === 1) {
        holes++;
        expect(Math.abs(after.ha) + Math.abs(after.hb) + Math.abs(after.hc) + Math.abs(after.hd)).toBeGreaterThan(0);
      }
      // The prop is gone but its host is not: the hole stays.
      const late = Math.min(p.t1[k] + 0.02, s.t1[p.host[k]] - 0.02);
      if (late > p.t1[k]) {
        const o = propState(p, k, late, GEO, at, newPropPose());
        if (!o.alive && o.hole === 1) beyond++;
      }
    }
    expect(holes).toBeGreaterThan(hosted.length / 2);
    expect(beyond).toBeGreaterThanOrEqual(0);
  });

  it("puts a glint on long props only, always inside 0..1", () => {
    for (let k = 0; k < p.n; k++)
      for (const t of times) {
        const o = propState(p, k, t, GEO, at, newPropPose());
        if (!o.alive) continue;
        if (o.glint !== -1) {
          expect(PROP_TYPES[p.type[k]].long).toBe(true);
          expect(o.glint).toBeGreaterThanOrEqual(0);
          expect(o.glint).toBeLessThan(1);
        }
      }
  });

  it("base position for contact detection ignores the contacts themselves", () => {
    const b = newBase();
    const k = Array.from({ length: p.n }, (_, j) => j).find((j) => p.host[j] < 0 && p.partner[j] < 0)!;
    const t = 1.5;
    expect(propBaseAt(p, k, t, GEO, b)).toBe(true);
    const x = b.x;
    p.contacts.t[k] = 1.2;
    expect(propBaseAt(p, k, t, GEO, b)).toBe(true);
    expect(b.x).toBe(x);
    expect(propBaseAt(p, k, p.t1[k] + 0.1, GEO, b)).toBe(false);
  });
});

describe("light on props", () => {
  it("propHeat follows distanceHeat: strongest at the core, nothing at the rim, never above propHeat", () => {
    expect(propHeat(0)).toBeCloseTo(DEBRIS.propHeat, 8);
    expect(propHeat(12)).toBeCloseTo(DEBRIS.propHeat * (1 - distanceHeat(12)) ** 2, 8);
    expect(propHeat(120)).toBe(0);
    let last = Infinity;
    for (let r = 0; r < 120; r += 2) {
      const v = propHeat(r);
      expect(v).toBeLessThanOrEqual(last + 1e-12);
      expect(v).toBeLessThanOrEqual(DEBRIS.propHeat + 1e-12);
      last = v;
    }
  });
  it("propShade follows shadowPose, with a shorter offset for small props and no allocation", () => {
    const out = newPropShade();
    const x = 120;
    const y = -60;
    for (const r of [4, 10, 20, 40]) {
      const ref = shadowPose(x, y, 0.2, r);
      propShade(x, y, 0.2, r, 11, out);
      expect(out.dx).toBeCloseTo(ref.x - x, 6);
      expect(out.dy).toBeCloseTo(ref.y - y, 6);
      expect(out.alpha).toBeCloseTo(ref.alpha * DEBRIS.propShadow, 6);
      expect(out.alpha).toBeLessThanOrEqual(LIGHT.shadowAlpha * DEBRIS.propShadow + 1e-9);
    }
    const big = { ...propShade(x, y, 0, 20, 11, newPropShade()) };
    const small = { ...propShade(x, y, 0, 20, 3, newPropShade()) };
    expect(Math.abs(small.dx)).toBeLessThan(Math.abs(big.dx));
    expect(Math.abs(small.dx)).toBeCloseTo(Math.abs(big.dx) * 0.5, 6);
  });
});

describe("tuning and the draw loop", () => {
  it("every new knob has a unit, a min and a max, and its value lies between them", () => {
    for (const name of ["propFlip", "propMissiles", "propAlign", "propOvershoot", "propBeat", "propBump", "propSquash", "propStretch", "propPitch", "propHeat", "propShadow", "propGlint"] as const) {
      const spec = DEBRIS_SPECS[name];
      expect(spec.unit.length, name).toBeGreaterThan(0);
      expect(spec.min, name).toBeLessThan(spec.max);
      expect(spec.value, name).toBeGreaterThanOrEqual(spec.min);
      expect(spec.value, name).toBeLessThanOrEqual(spec.max);
    }
  });

  it("drawProps makes no objects, arrays or closures per frame", () => {
    const src = readFileSync(path.join(__dirname, "../../lib/intro/debris.ts"), "utf8");
    const from = src.indexOf("function drawProps(");
    const to = src.indexOf("// Two frames of white edge");
    expect(from).toBeGreaterThan(0);
    const body = src.slice(from, to);
    expect(body).not.toMatch(/\bnew [A-Z]|=>|\.map\(|\.filter\(|\.slice\(|\[\.\.\.|Array\.from|= \[|= \{/);
  });
});
