import { describe, expect, it } from "vitest";
import { absorbItems, debrisExtraCues, tierCue } from "@/lib/intro/audio/debrisSound";
import { isHeavyPropVoice, isPropVoice, LAYER_CUT, MATERIAL_PITCH, pitchOf, propCues, propHits, roundRobin, snapToBeat } from "@/lib/intro/audio/propSound";
import { bedAt, CUES, type Cue } from "@/lib/intro/audio/schedule";
import { beatTimes } from "@/lib/intro/charge";
import { DSND, DSND_SPECS, FX } from "@/lib/intro/tuning";

const cues = propCues();
const round = (c: Cue) => [Number(c.t.toFixed(3)), c.name, Number(c.gain.toFixed(2)), Math.round(c.arg), Number((c.pan ?? 0).toFixed(2)), c.m, c.lp];

describe("prop cue list (785-787)", () => {
  it("is a pure function: asking twice gives the same list", () => {
    expect(propCues().map(round)).toEqual(propCues().map(round));
    expect(propHits().map((h) => [h.t, h.kind, h.index])).toEqual(propHits().map((h) => [h.t, h.kind, h.index]));
  });
  it("starts the way it was pinned (first 20 cues)", () => {
    expect(cues.slice(0, 20).map(round)).toMatchInlineSnapshot(`
      [
        [
          1.39,
          "pball",
          0.23,
          2117,
          0.24,
          0,
          9000,
        ],
        [
          1.39,
          "pspring",
          0.21,
          393,
          0.21,
          4,
          9000,
        ],
        [
          1.42,
          "pspring",
          0.21,
          295,
          -0.15,
          4,
          9000,
        ],
        [
          1.443,
          "ppop",
          0.53,
          3880,
          0.7,
          5,
          0,
        ],
        [
          1.494,
          "ppop",
          0.45,
          2828,
          -0.24,
          0,
          9000,
        ],
        [
          1.572,
          "ppop",
          0.38,
          2922,
          0.19,
          0,
          9000,
        ],
        [
          1.6,
          "pnut",
          0.24,
          3226,
          -0.19,
          0,
          0,
        ],
        [
          1.63,
          "pbolt",
          0.25,
          877,
          -0.13,
          4,
          9000,
        ],
        [
          1.667,
          "ppop",
          0.38,
          2312,
          -0.24,
          1,
          9000,
        ],
        [
          1.674,
          "ppop",
          0.52,
          1741,
          -0.22,
          3,
          9000,
        ],
        [
          1.72,
          "pball",
          0.47,
          2366,
          0.35,
          5,
          9000,
        ],
        [
          1.76,
          "pzap",
          0.2,
          1414,
          0.25,
          2,
          0,
        ],
        [
          1.775,
          "pzap",
          0.2,
          1276,
          0.02,
          0,
          0,
        ],
        [
          1.775,
          "pzap",
          0.19,
          1516,
          0.7,
          0,
          0,
        ],
        [
          1.825,
          "pratchet",
          0.53,
          1205,
          0.02,
          0,
          9000,
        ],
        [
          1.86,
          "pball",
          0.19,
          3031,
          0.06,
          4,
          9000,
        ],
        [
          1.952,
          "pbolt",
          0.43,
          776,
          -0.04,
          1,
          4800,
        ],
        [
          1.952,
          "pnut",
          0.51,
          3064,
          -0.16,
          0,
          9000,
        ],
        [
          1.952,
          "pnut",
          0.48,
          3226,
          -0.49,
          0,
          0,
        ],
        [
          1.991,
          "pbolt",
          0.43,
          746,
          -0.66,
          7,
          4800,
        ],
      ]
    `);
  });
  it("has the voices it was built for", () => {
    const names = new Set(cues.map((c) => c.name));
    for (const n of ["pnut", "pbolt", "pratchet", "ppop", "pzap"]) expect(names.has(n as Cue["name"]), n).toBe(true);
    for (const c of cues) expect(isPropVoice(c.name)).toBe(true);
  });
  it("keeps to its rate caps: per tenth of a second, per second, and in all (754)", () => {
    const within = (w: number) => Math.max(0, ...cues.map((a) => cues.filter((b) => b.t >= a.t && b.t < a.t + w).length));
    expect(within(0.1)).toBeLessThanOrEqual(DSND.propPerTenth);
    expect(within(1)).toBeLessThanOrEqual(DSND.propPerSecond);
    expect(cues.length).toBeLessThanOrEqual(DSND.propMax);
    expect(cues.length).toBeGreaterThan(10);
  });
  it("is sorted, finite, inside the timeline and quiet by default", () => {
    for (let i = 1; i < cues.length; i++) expect(cues[i].t).toBeGreaterThanOrEqual(cues[i - 1].t);
    for (const c of cues) {
      expect(Number.isFinite(c.gain) && Number.isFinite(c.arg) && c.t >= 0).toBe(true);
      expect(c.gain).toBeLessThanOrEqual(1.4);
      expect(Math.abs(c.pan ?? 0)).toBeLessThanOrEqual(0.8);
    }
  });
  it("leaves the silence before the final slab alone (750)", () => {
    const items = absorbItems();
    const final = items.find((x) => x.final)!;
    const lastPre = Math.max(...items.filter((x) => !x.final).map((x) => x.t));
    for (const c of cues) expect(c.t).toBeLessThanOrEqual(lastPre);
    for (const c of CUES.filter((x) => isPropVoice(x.name))) expect(c.t).toBeLessThan(final.t - 0.1);
    // The beds are unchanged: the sparks have died away by the middle of the gap and the rattle has stopped.
    expect(bedAt(final.t - 0.05).crackle).toBeLessThan(0.05);
    expect(bedAt(lastPre + 0.1).rattle).toBe(0);
  });
  it("adds to the table without touching the shard cues", () => {
    const withoutProps = CUES.filter((c) => !isPropVoice(c.name));
    const extra = debrisExtraCues().filter((c) => !isPropVoice(c.name));
    expect(extra.every((c) => withoutProps.some((x) => x.t === c.t && x.name === c.name && x.gain === c.gain && x.arg === c.arg))).toBe(true);
    expect(CUES.filter((c) => c.name === "pclang").length).toBe(2);
  });
});

describe("pitch, material and pan (731, 756-760)", () => {
  it("steps the pitch round robin by a hash of the index, and never draws a random number", () => {
    const steps = new Set(Array.from({ length: 24 }, (_, i) => roundRobin(i)));
    expect(steps.size).toBeGreaterThanOrEqual(4);
    expect(roundRobin(7)).toBe(roundRobin(7));
    const a = pitchOf("pnut", { size: 5, metal: 0, index: 1 });
    const b = pitchOf("pnut", { size: 5, metal: 0, index: 2 });
    expect(a).not.toBeCloseTo(b, 3);
  });
  it("bigger parts are lower and each metal rings at its own pitch", () => {
    const small = pitchOf("pbolt", { size: 3, metal: 0, index: 3 });
    const big = pitchOf("pbolt", { size: 10, metal: 0, index: 3 });
    expect(big).toBeLessThan(small);
    expect(pitchOf("pbolt", { size: 5, metal: 1, index: 3 })).toBeLessThan(pitchOf("pbolt", { size: 5, metal: 4, index: 3 }));
    expect(MATERIAL_PITCH.length).toBe(9);
  });
  it("pans from where the part is and closes the far layers", () => {
    expect(cues.some((c) => (c.pan ?? 0) < -0.1) && cues.some((c) => (c.pan ?? 0) > 0.1)).toBe(true);
    expect(LAYER_CUT[0]).toBeLessThan(LAYER_CUT[1]);
    expect(LAYER_CUT[2]).toBe(0);
    expect(cues.some((c) => (c.lp ?? 0) > 0)).toBe(true);
  });
  it("moves a landing that falls within 20 ms of a heartbeat onto it, and no other (741)", () => {
    const beat = beatTimes()[1];
    expect(snapToBeat(beat + 0.015)).toBe(beat);
    expect(snapToBeat(beat - 0.015)).toBe(beat);
    expect(snapToBeat(beat + 0.03)).toBeCloseTo(beat + 0.03, 9);
  });
});

describe("tiers (754)", () => {
  it("full keeps everything, minimal nothing, lite only the lighter voices and the louder cues", () => {
    for (const c of cues) {
      expect(tierCue(c, "full")).toBe(c);
      expect(tierCue(c, "minimal")).toBeNull();
      const lite = tierCue(c, "lite");
      if (lite) {
        expect(isHeavyPropVoice(c.name)).toBe(false);
        expect(c.gain).toBeGreaterThanOrEqual(DSND.propLiteMinGain);
      }
    }
    expect(cues.filter((c) => tierCue(c, "lite")).length).toBeLessThan(cues.length);
  });
});

describe("tuning of the prop voices (776)", () => {
  it("every knob has a unit, a min and a max, and its value lies between them", () => {
    for (const name of ["vNut", "vBolt", "vWasher", "vRatchet", "vGrind", "vBall", "vSpring", "vClang", "vZap", "vPop", "propPerSecond", "propPerTenth", "propMax", "propHeadroom", "propSnapMs", "propLiteMinGain", "propPitchSpread", "propSizePitch"] as const) {
      const spec = DSND_SPECS[name];
      expect(spec.unit.length, name).toBeGreaterThan(0);
      expect(spec.min, name).toBeLessThan(spec.max);
      expect(spec.value, name).toBeGreaterThanOrEqual(spec.min);
      expect(spec.value, name).toBeLessThanOrEqual(spec.max);
    }
    expect(FX.debrisFull).toBeGreaterThan(0);
  });
  it("a prop voice never takes the last voices of the cap (745, 748)", () => {
    expect(DSND.propHeadroom).toBeGreaterThanOrEqual(1);
  });
});
