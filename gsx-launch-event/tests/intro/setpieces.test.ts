import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { landHits, makeShards } from "@/lib/intro/debris";
import { baseFor, handheldShake, NO_HITS, pose, track } from "@/lib/intro/camera";
import { crackleAt, isDebrisVoice, rattleAt } from "@/lib/intro/audio/debrisSound";
import { bedAt, CUES, SILENCE_FROM_S } from "@/lib/intro/audio/schedule";
import { PULSE_S } from "@/lib/intro/pulse";
import { smearGain } from "@/lib/intro/debrisMotion";
import { isOwnFault } from "@/lib/intro/lifecycle";
import { NAMEPLATE_TEXT, paintNameplate, plateRect } from "@/lib/intro/nameplate";
import { makeProps, nudgeHold, parsePropFlags, PROP_FAMILIES, PROP_SPECS, PROP_TIERS, PROP_TYPES, propT1Max } from "@/lib/intro/props";
import { SEEDS } from "@/lib/intro/rng";
import { makeGeometry } from "@/lib/intro/shardGeometry";
import type { PaintCtx } from "@/lib/intro/shardSprite";
import { DEBRIS, DEBRIS_SPECS, MOTION, SND } from "@/lib/intro/tuning";

const build = (tier: "full" | "lite" = "full", off?: ReadonlySet<(typeof PROP_FAMILIES)[number]>) => {
  const s = makeShards(42, SEEDS.debris, true);
  const p = makeProps(s, tier, (i) => makeGeometry(i, s.kind[i], s.seed), SEEDS.props, off);
  return { s, p };
};
const src = (file: string) => readFileSync(path.join(__dirname, "../..", file), "utf8");

describe("belongsTo and the debug family flags (801, 957)", () => {
  it("every row says whether it belongs to a wheel, and the pools hold only those that do", () => {
    for (const t of PROP_TYPES) expect(typeof t.belongsTo).toBe("boolean");
    for (const tier of ["full", "lite", "minimal"] as const) for (const id of PROP_TIERS[tier]) expect(PROP_TYPES[id].belongsTo).toBe(true);
    // A row that does not belong never appears, whatever its tier.
    const wheel = PROP_TYPES.filter((t) => t.belongsTo).length;
    expect(PROP_TIERS.full).toHaveLength(wheel);
    const { p } = build();
    for (let k = 0; k < p.n; k++) expect(PROP_TYPES[p.type[k]].belongsTo).toBe(true);
  });
  it("every row has a family the flag can name", () => {
    for (const t of PROP_TYPES) expect(PROP_FAMILIES).toContain(t.family);
  });
  it("reads ?props=-gears,-springs only on a debug page, and ignores unknown names", () => {
    expect([...parsePropFlags("?intro=debug&props=-gears,-springs")].sort()).toEqual(["gears", "springs"]);
    expect([...parsePropFlags("?intro=on&props=-gears")]).toEqual([]);
    expect([...parsePropFlags("?props=-gears")]).toEqual([]);
    expect([...parsePropFlags("?intro=debug&props=gears,-nonsense,-chain")]).toEqual(["chain"]);
  });
  it("leaves a switched-off family out of the set", () => {
    const { p } = build("full", new Set(["gears", "springs"] as const));
    const families = new Set(Array.from(p.type).map((ty) => PROP_TYPES[ty].family));
    expect(families.has("gears")).toBe(false);
    expect(families.has("springs")).toBe(false);
    expect(families.has("fasteners")).toBe(true);
  });
});

describe("the bearing avalanche (864)", () => {
  it("is a race and loose balls, all free, in one fan below the wheel and one narrow landing window", () => {
    const { p } = build();
    const members = Array.from({ length: p.n }, (_, k) => k).filter((k) => p.group[k] > 0);
    expect(members).toHaveLength(Math.round(DEBRIS.propAvalanche));
    expect(PROP_TYPES[p.type[members.find((k) => p.group[k] === 1)!]].id).toBe("bearingRace");
    for (const k of members) {
      expect(p.host[k]).toBe(-1);
      expect(PROP_TYPES[p.type[k]].family).toBe("bearings");
      expect(Math.abs(p.a0[k] - Math.PI / 2)).toBeLessThan(0.5);
      expect(p.t1[k]).toBeLessThanOrEqual(propT1Max() + 1e-6);
    }
    const lands = members.map((k) => p.t1[k]);
    expect(Math.max(...lands) - Math.min(...lands)).toBeLessThan(0.3);
  });
  it("is full tier only, and off when the knob is 0 or the bearings family is off", () => {
    expect(Array.from(build("lite").p.group).some((g) => g > 0)).toBe(false);
    expect(Array.from(build("full", new Set(["bearings"] as const)).p.group).some((g) => g > 0)).toBe(false);
    expect(DEBRIS_SPECS.propAvalanche.min).toBe(0);
  });
  it("keeps every prop gone before the quiet gap, and the unscrewing pairs and last bolt as they were", () => {
    const { p } = build();
    for (let k = 0; k < p.n; k++) expect(p.t1[k]).toBeLessThanOrEqual(propT1Max() + 1e-6);
    expect(p.lastBolt).toBeGreaterThanOrEqual(0);
    expect(p.t1[p.lastBolt]).toBeCloseTo(propT1Max(), 5);
    expect(Array.from(p.partner).filter((v) => v >= 0).length).toBeGreaterThan(0);
  });
  it("the shard set stays exactly as it was (final slab time and gap untouched)", () => {
    const s = makeShards(42, SEEDS.debris, true);
    const final = Array.from(s.final).findIndex((v) => v === 1);
    expect(s.t1[final]).toBeCloseTo(2.3, 6);
    expect(DEBRIS.finalGapS).toBeCloseTo(0.22, 6);
    const others = Array.from(s.t1).filter((_, i) => i !== final);
    expect(Math.max(...others)).toBeLessThanOrEqual(2.3 - DEBRIS.finalGapS + 1e-6);
  });
});

describe("the prop tuning group (941)", () => {
  it("collects every prop knob with unit, min and max, and includes the new ones", () => {
    const keys = Object.keys(PROP_SPECS);
    expect(keys).toEqual(expect.arrayContaining(["propShare", "propLiteShare", "propAvalanche", "propHeat"]));
    for (const k of keys) {
      const spec = PROP_SPECS[k];
      expect(spec.unit.length).toBeGreaterThan(0);
      expect(spec.min).toBeLessThanOrEqual(spec.value);
      expect(spec.max).toBeGreaterThanOrEqual(spec.value);
    }
  });
});

describe("the nameplate (880)", () => {
  it("is the event's short name, inside the slab's box and wider than tall", () => {
    expect(NAMEPLATE_TEXT).toBe("GSX");
    expect(src("app/layout.tsx")).toContain(`title: "${NAMEPLATE_TEXT} `);
    for (const [w, h] of [[30, 20], [12, 40], [40, 12], [5, 5]]) {
      const r = plateRect(w, h);
      expect(r.w).toBeLessThanOrEqual(w * 0.6);
      expect(r.h).toBeLessThanOrEqual(h * 0.6);
      expect(r.w).toBeGreaterThanOrEqual(r.h);
    }
    expect(plateRect(0, 0).w).toBe(0);
  });
  it("stamps the name twice (lip and letters) inside the plate, and draws nothing for an empty plate", () => {
    const texts: Array<[string, number, number]> = [];
    const noop = () => undefined;
    const ctx = { save: noop, restore: noop, setTransform: noop, translate: noop, rotate: noop, clip: noop, fill: noop, stroke: noop, fillRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, quadraticCurveTo: noop, arc: noop, setLineDash: noop, createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }), fillText: (t: string, x: number, y: number) => texts.push([t, x, y]), fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "", globalAlpha: 1, font: "" } as unknown as PaintCtx;
    paintNameplate(ctx, plateRect(0, 0), true);
    expect(texts).toHaveLength(0);
    const rect = plateRect(30, 20);
    paintNameplate(ctx, rect, true);
    expect(texts.map((t) => t[0])).toEqual([NAMEPLATE_TEXT, NAMEPLATE_TEXT]);
    for (const [, x, y] of texts) {
      expect(Math.abs(x)).toBeLessThan(rect.w / 2);
      expect(Math.abs(y)).toBeLessThan(rect.h / 2);
    }
  });
  it("draws the same plate every time and never reads a clock or Math.random", () => {
    expect(src("lib/intro/nameplate.ts")).not.toMatch(/Math\.random|Date\.now|performance\.now/);
  });
});

describe("camera: hang shake, heavy landings, smear (680, 681, 692)", () => {
  it("is nothing without strength (reduced motion, minimal tier) and nothing outside the hang or a landing", () => {
    expect(handheldShake(1, 720, 0, [{ t: 1, m: 6 }])).toEqual([0, 0]);
    expect(handheldShake(0.2, 720, 1)).toEqual([0, 0]);
    expect(handheldShake(2.0, 720, 1)).toEqual([0, 0]);
  });
  it("is under half a pixel at 720 px during the hang, and the same every time", () => {
    let peak = 0;
    for (let t = 0.6; t <= 1.4; t += 0.01) {
      const [x, y] = handheldShake(t, 720, 1);
      peak = Math.max(peak, Math.hypot(x, y));
      expect(handheldShake(t, 720, 1)).toEqual([x, y]);
    }
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThan(0.5);
  });
  it("a heavier landing kicks harder, by the square root of the mass, and never past the mass cap", () => {
    const peak = (m: number) => {
      let best = 0;
      for (let t = 2.3; t < 2.3 + MOTION.landShakeS; t += 0.002) best = Math.max(best, Math.hypot(...handheldShake(t, 720, 1, [{ t: 2.3, m }])));
      return best;
    };
    expect(peak(MOTION.landShakeMinMass - 0.5)).toBe(0);
    const a = peak(4);
    const b = peak(MOTION.landShakeMassMax);
    expect(b).toBeGreaterThan(a * 1.2);
    expect(peak(MOTION.landShakeMassMax * 5)).toBeCloseTo(b, 6);
    // Well under the pulse's own camera hit.
    expect(b).toBeLessThan(4);
  });
  it("changes the pose only through dx and dy, and not at all with strength 0", () => {
    const base = baseFor(700, false, 1280, 720);
    const hits = [{ t: 2.3, m: 6.76 }];
    const calm = pose(base, track(2.34), 2.34, 1280, 720, 0, hits);
    expect(calm).toEqual(pose(base, track(2.34), 2.34, 1280, 720, 0, NO_HITS));
    const shaken = pose(base, track(2.34), 2.34, 1280, 720, 1, hits);
    const plain = pose(base, track(2.34), 2.34, 1280, 720, 1, NO_HITS);
    expect(shaken.k).toBe(plain.k);
    expect(shaken.rot).toBe(plain.rot);
    expect(Math.hypot(shaken.dx - plain.dx, shaken.dy - plain.dy)).toBeGreaterThan(0.1);
  });
  it("lists the final slab and the heavy props as hits, by second", () => {
    const { s, p } = build();
    const hits = landHits(s, p);
    const final = Array.from(s.final).findIndex((v) => v === 1);
    expect(hits.some((h) => h.t === s.t1[final] && h.m === s.big[final] * s.big[final])).toBe(true);
    for (let i = 1; i < hits.length; i++) expect(hits[i].t).toBeGreaterThanOrEqual(hits[i - 1].t);
    expect(hits.every((h) => h.m >= 1)).toBe(true);
  });
  it("opens the shutter wider only for the first frames after the freeze", () => {
    expect(smearGain(0.5)).toBe(1);
    expect(smearGain(0.999)).toBe(1);
    expect(smearGain(1)).toBeCloseTo(MOTION.smearGain, 6);
    expect(smearGain(1 + MOTION.smearS)).toBe(1);
    expect(smearGain(2)).toBe(1);
  });
  it("never moves the timeline: slow motion (684) is not built", () => {
    expect(src("lib/intro/camera.ts")).not.toMatch(/timeScale/);
  });
});

describe("the error guard (972)", () => {
  it("only an Error from this origin counts as the intro's own fault", () => {
    const origin = "https://example.test";
    expect(isOwnFault({ error: new Error("x"), filename: `${origin}/_next/static/chunks/a.js` }, origin)).toBe(true);
    expect(isOwnFault({ error: new Error("x"), filename: "" }, origin)).toBe(true);
    expect(isOwnFault({ error: new Error("x"), filename: "https://other.test/x.js" }, origin)).toBe(false);
    expect(isOwnFault({ error: undefined, filename: "" }, origin)).toBe(false);
    expect(isOwnFault({ error: "text", filename: origin }, origin)).toBe(false);
  });
});

describe("the quiet gap before the final slab (889, 700)", () => {
  const FROM = 2.3 - DEBRIS.finalGapS;
  // The first version of these checks asked for total silence in the gap. That was wrong: the wheel's LEDs, a heartbeat and the final slab's own flyby (whoosh and scrape) are meant to sound there. What the gap must be free of is the debris: every shard and prop hit, and the continuous sparks and rattle once their tails are out.
  it("has no shard or prop hit starting inside it", () => {
    const hits = CUES.filter((c) => c.t > FROM + 0.001 && c.t < 2.3 - 0.01 && (isDebrisVoice(c.name) && !["dscrape", "dwoosh", "dwooshs"].includes(c.name)));
    expect(hits.map((c) => [c.name, c.t])).toEqual([]);
  });
  it("lets the sparks and rattle die out inside it", () => {
    for (const t of [FROM + 0.14, 2.24, 2.27]) {
      expect(crackleAt(t), `crackle at ${t}`).toBeLessThan(0.05);
      expect(rattleAt(t).level, `rattle at ${t}`).toBeLessThan(0.05);
    }
  });
  it("has the real silence the title needs: the mix is cut for 0.13 s just before the pulse, with no cue starting in it", () => {
    const from = PULSE_S - SND.silenceS;
    expect(SILENCE_FROM_S).toBeCloseTo(from, 6);
    const b = bedAt(from + 0.02);
    expect(b.drone).toBe(0);
    expect(b.hum).toBe(0);
    expect(CUES.filter((c) => c.t > from && c.t < PULSE_S - 0.005).map((c) => c.name)).toEqual([]);
  });
  it("shows no prop and no ordinary shard in it: only the final slab is still on its way", () => {
    const { s, p } = build();
    const final = Array.from(s.final).findIndex((v) => v === 1);
    for (let i = 0; i < s.n; i++) if (i !== final) expect(s.t1[i]).toBeLessThanOrEqual(FROM + 1e-6);
    for (let k = 0; k < p.n; k++) expect(p.t1[k]).toBeLessThanOrEqual(FROM + 1e-6);
  });
});

describe("the title box is kept clear (820, 836)", () => {
  const g = { cx: 512, cy: 384, w: 1024, h: 768, unit: 4 };
  // The heading sits above the wheel: x from -280 to 470, y from -330 to -290 (relative to the wheel's centre).
  const box = [-280, -330, 470, -290];
  const out = { a: 0, hold: 0 };
  const at = (a: number, hold: number) => ({ x: Math.cos(a) * hold, y: Math.sin(a) * hold });
  it("leaves a hang spot outside the box alone", () => {
    const a = Math.PI / 2;
    nudgeHold(box, a, 200, 20, g, out);
    expect(out).toEqual({ a, hold: 200 });
    nudgeHold(null, -Math.PI / 2, 320, 20, g, out);
    expect(out.hold).toBe(320);
  });
  it("moves a spot inside the box to its lower edge (the side facing the wheel), clear of the box and on screen", () => {
    for (const a of [-Math.PI / 2 + 0.1, -Math.PI / 2, -Math.PI / 2 - 0.3]) {
      nudgeHold(box, a, 310, 20, g, out);
      const p = at(out.a, out.hold);
      expect(p.y).toBeGreaterThanOrEqual(box[3] + 20 - 1e-6);
      expect(g.cy + p.y).toBeGreaterThan(0);
      expect(Math.abs(p.x - at(a, 310).x)).toBeLessThan(1e-6);
    }
  });
  it("uses the top edge when the box is below the wheel", () => {
    nudgeHold([-100, 100, 100, 140], Math.PI / 2, 120, 10, g, out);
    expect(at(out.a, out.hold).y).toBeLessThanOrEqual(90 + 1e-6);
  });
});
