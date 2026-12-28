import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { makeShards, newPose, propContactsFor, shardAt, type Geometry } from "@/lib/intro/debris";
import { buildPropEvents, EV_CONTACT, EV_GRAZE, EV_LAND, EV_POP, jag, localHeat, sparkDistDrag, sparkStep, sparkTail, SPARK_TAIL } from "@/lib/intro/propFx";
import { makeProps, type HostAt, type Props } from "@/lib/intro/props";
import { makeSwarm, withPropTears, type Tears } from "@/lib/intro/swarm";
import { makeGeometry } from "@/lib/intro/shardGeometry";
import { SWARM, SWARM_SPECS, DSND_SPECS } from "@/lib/intro/tuning";
import type { Tier } from "@/lib/intro/quality";

const GEO: Geometry = { cx: 640, cy: 360, w: 1280, h: 720, unit: 3.9 };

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

function scene(tier: Tier = "full") {
  const s = makeShards(42);
  const p: Props = makeProps(s, tier, (i) => makeGeometry(i, s.kind[i], s.seed));
  propContactsFor(s, p, GEO);
  const ev = buildPropEvents(p, GEO, hostAtFor(s), [], s.layer);
  return { s, p, ev };
}

const same = (a: Tears, b: Tears) => {
  expect(a.n).toBe(b.n);
  for (const key of ["t", "src", "idx", "kind", "nSp", "nDr", "sp", "dr", "px", "py", "pa", "fx", "metal", "mass", "lay", "nFl", "fk", "fl"] as const) expect(Array.from(a[key]), key).toEqual(Array.from(b[key]));
};

describe("the prop event table (601-665)", () => {
  const { p, ev } = scene();
  it("lists every moment once, in time order, with one landing per prop", () => {
    for (let i = 1; i < ev.n; i++) expect(ev.t[i]).toBeGreaterThanOrEqual(ev.t[i - 1]);
    expect(Array.from(ev.kind).filter((k) => k === EV_LAND).length).toBe(p.n);
    expect(Array.from(ev.kind).filter((k) => k === EV_POP).length).toBe(Array.from(p.host).filter((h) => h >= 0).length);
    expect(Array.from(ev.kind).filter((k) => k === EV_CONTACT).length).toBe(Array.from(p.contacts.t).filter((t) => t >= 0).length);
    expect(Array.from(ev.kind).filter((k) => k === EV_GRAZE).length).toBe(Array.from(p.contacts.gt).filter((t) => t >= 0).length);
  });
  it("is the same on every run", () => {
    const again = scene().ev;
    for (const key of ["t", "x", "y", "ang", "kind", "metal", "mass", "layer", "ptype", "prop", "flash"] as const) expect(Array.from(ev[key]), key).toEqual(Array.from(again[key]));
  });
  it("keeps the flash rate under the law: at most three strong landing flashes in any second", () => {
    const strong = Array.from({ length: ev.n }, (_, i) => i).filter((i) => ev.flash[i] === 2).map((i) => ev.t[i]);
    for (const t of strong) expect(strong.filter((u) => u >= t && u < t + 1).length).toBeLessThanOrEqual(3);
    const weak = Array.from({ length: ev.n }, (_, i) => i).filter((i) => ev.flash[i] === 1).map((i) => ev.t[i]);
    for (const t of weak) expect(weak.filter((u) => u >= t && u < t + 1).length).toBeLessThanOrEqual(9);
    // The three together stay far below the flash-law area: every flash is a dot a few pixels wide. Landings are the only flashing events.
    expect(strong.length).toBeGreaterThan(0);
  });
  it("puts every event inside the debris window and never during the quiet gap before the final slab", () => {
    for (let i = 0; i < ev.n; i++) {
      expect(ev.t[i]).toBeGreaterThan(0.9);
      if (ev.kind[i] === EV_LAND) expect(ev.t[i]).toBeLessThan(2.1);
    }
  });
  it("has no events on the minimal tier", () => {
    expect(scene("minimal").ev.n).toBe(0);
  });
});

describe("kind 3 of the tear table", () => {
  const { ev } = scene();
  const shards = makeShards(42);
  const base = makeSwarm(168, "full", shards).tears;
  const merged = withPropTears(base, ev, "full");

  it("keeps every old row exactly as it was and only adds rows", () => {
    expect(merged.n).toBeGreaterThan(base.n);
    const old = Array.from({ length: merged.n }, (_, e) => e).filter((e) => merged.kind[e] !== 3);
    expect(old.length).toBe(base.n);
    old.forEach((e, b) => {
      expect(merged.t[e]).toBe(base.t[b]);
      expect(merged.kind[e]).toBe(base.kind[b]);
      expect(merged.nSp[e]).toBe(base.nSp[b]);
      expect(merged.nDr[e]).toBe(base.nDr[b]);
      expect(Array.from(merged.sp.subarray(e * merged.stride.sp, e * merged.stride.sp + base.stride.sp))).toEqual(Array.from(base.sp.subarray(b * base.stride.sp, (b + 1) * base.stride.sp)));
      expect(Array.from(merged.dr.subarray(e * merged.stride.dr, e * merged.stride.dr + base.stride.dr))).toEqual(Array.from(base.dr.subarray(b * base.stride.dr, (b + 1) * base.stride.dr)));
    });
  });
  it("returns the base table untouched when there is nothing to add", () => {
    expect(withPropTears(base, ev, "minimal")).toBe(base);
    expect(withPropTears(base, scene("minimal").ev, "full")).toBe(base);
  });
  it("stays in time order and is the same on every run", () => {
    for (let e = 1; e < merged.n; e++) expect(merged.t[e]).toBeGreaterThanOrEqual(merged.t[e - 1]);
    same(merged, withPropTears(base, ev, "full"));
  });
  it("gives a contact 4 to 8 sparks, by mass, and no more than six flakes", () => {
    const rows = Array.from({ length: merged.n }, (_, e) => e).filter((e) => merged.kind[e] === 3 && (merged.fx[e] & 7) === 0);
    expect(rows.length).toBeGreaterThan(0);
    for (const e of rows) {
      expect(merged.nSp[e]).toBeGreaterThanOrEqual(4);
      expect(merged.nSp[e]).toBeLessThanOrEqual(SWARM.propSparksFull);
      expect(merged.nFl[e]).toBeLessThanOrEqual(SWARM.propFlakesMax);
    }
    for (let e = 0; e < merged.n; e++) if (merged.kind[e] === 3) expect(merged.nSp[e]).toBeLessThanOrEqual(8);
  });
  it("sends a near miss out in a narrow fan", () => {
    const rows = Array.from({ length: merged.n }, (_, e) => e).filter((e) => merged.kind[e] === 3 && (merged.fx[e] & 7) === 1);
    for (const e of rows) for (let s = 0; s < merged.nSp[e]; s++) expect(Math.abs(merged.sp[e * merged.stride.sp + s * 4])).toBeLessThanOrEqual(0.25 + 1e-6);
  });
  it("a pop-off has a burst, a puff and a snap, and two of them spray oil", () => {
    const sub = (v: number) => Array.from({ length: merged.n }, (_, e) => e).filter((e) => merged.kind[e] === 3 && (merged.fx[e] & 7) === v);
    expect(sub(2).length).toBe(sub(3).length);
    expect(sub(2).length).toBe(sub(4).length);
    const oil = sub(2).filter((e) => merged.fx[e] & 16);
    expect(oil.length).toBe(Math.min(SWARM.propOilEmitters, sub(2).length));
    for (const e of oil) expect(merged.nDr[e]).toBe(3);
  });
  it("is reduced on lite and absent on minimal", () => {
    const lite = withPropTears(makeSwarm(60, "lite", null).tears, scene("lite").ev, "lite");
    for (let e = 0; e < lite.n; e++) if (lite.kind[e] === 3) expect(lite.nSp[e]).toBeLessThanOrEqual(SWARM.propSparksLite);
    expect(Math.max(0, ...Array.from(lite.nFl))).toBeLessThanOrEqual(2);
  });
});

describe("spark helpers", () => {
  it("colours follow the metal and cool with the heat (603, 610)", () => {
    expect(sparkStep(1)).toBe(0);
    expect(sparkStep(0.25)).toBe(SPARK_TAIL[0].length - 1);
    expect(sparkTail(1, 1)).not.toBe(sparkTail(4, 1));
    expect(sparkTail(0, 1)).not.toBe(sparkTail(0, 0.3));
    expect(SPARK_TAIL.length).toBe(9);
  });
  it("each drag gives its own path, and every path brakes (611)", () => {
    expect(sparkDistDrag(40, 0.2, 4)).not.toBeCloseTo(sparkDistDrag(40, 0.2, 6), 4);
    expect(sparkDistDrag(40, 5, 4)).toBeCloseTo(10, 4);
    expect(sparkDistDrag(40, 0, 4)).toBe(0);
  });
  it("an arc line is jagged, fixed by its step, and joins its two ends", () => {
    const a = jag(0, 0, 100, 0, 3, 2, 7, 5, new Float32Array(16));
    const b = jag(0, 0, 100, 0, 3, 2, 7, 5, new Float32Array(16));
    const c = jag(0, 0, 100, 0, 4, 2, 7, 5, new Float32Array(16));
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
    expect([a[0], a[1], a[14], a[15]]).toEqual([0, 0, 100, 0]);
  });
  it("local heat is 1 at the core and gone at the far rim", () => {
    expect(localHeat(12)).toBe(1);
    expect(localHeat(90)).toBe(0);
  });
});

describe("tuning of slice 3", () => {
  it("every new effect knob has a unit, a min and a max, and its value lies between them", () => {
    for (const name of Object.keys(SWARM_SPECS).filter((k) => k.startsWith("prop")) as (keyof typeof SWARM_SPECS)[]) {
      const spec = SWARM_SPECS[name];
      expect(spec.unit.length, name).toBeGreaterThan(0);
      expect(spec.min, name).toBeLessThan(spec.max);
      expect(spec.value, name).toBeGreaterThanOrEqual(spec.min);
      expect(spec.value, name).toBeLessThanOrEqual(spec.max);
    }
    expect(SWARM_SPECS.propFlashRate.max).toBeLessThanOrEqual(3);
    expect(SWARM_SPECS.propFlakesMax.max).toBeLessThanOrEqual(6);
  });
  it("no new file reads a clock or Math.random", () => {
    for (const f of ["propFx.ts", "swarm.ts", "audio/propSound.ts"]) {
      const src = readFileSync(path.join(__dirname, "../../lib/intro", f), "utf8");
      expect(src, f).not.toMatch(/Math\.random|Date\.now|performance\.now/);
    }
    expect(DSND_SPECS.vNut.max).toBeGreaterThan(0);
  });
  it("the per-frame spark and landing drawing makes no objects, arrays or closures", () => {
    const src = readFileSync(path.join(__dirname, "../../lib/intro/swarmFx.ts"), "utf8");
    const from = src.indexOf("const drawPropTear = ");
    const to = src.indexOf("// Spark streaks and molten drops");
    expect(from).toBeGreaterThan(0);
    expect(src.slice(from, to).replace(/\/\/.*$/gm, "")).not.toMatch(/\bnew [A-Z]|\.map\(|\.filter\(|\.slice\(|\[\.\.\.|Array\.from|= \[|= \{/);
    const a = src.indexOf("const drawPropLandings = ");
    const b = src.indexOf("const wipe = ");
    expect(a).toBeGreaterThan(0);
    expect(src.slice(a, b).replace(/\/\/.*$/gm, "")).not.toMatch(/\bnew [A-Z]|\.map\(|\.filter\(|\.slice\(|\[\.\.\.|Array\.from|= \[|= \{/);
  });
});

