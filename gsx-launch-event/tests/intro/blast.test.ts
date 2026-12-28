import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AUTH_PER_REAL, BLAST_AT, BLAST_END, EMBERS, SHARDS, chromaAt, emberAt, holdSeconds, holdTime, inHold, shardAt, shockAt, sinceBlast, thumpAt } from "@/lib/intro/blast";
import { BLAST, BLAST_SPECS, PRELUDE_S } from "@/lib/intro/tuning";

const real = (seconds: number) => seconds * AUTH_PER_REAL;
const css = readFileSync(path.join(__dirname, "../../app/globals.css"), "utf8");

describe("blast tuning", () => {
  it("keeps every value inside its own range", () => {
    for (const [key, entry] of Object.entries(BLAST_SPECS)) {
      expect(entry.value, key).toBeGreaterThanOrEqual(entry.min);
      expect(entry.value, key).toBeLessThanOrEqual(entry.max);
    }
  });
  it("ends inside the opening and the first seconds after it", () => {
    expect(BLAST_AT).toBeLessThan(PRELUDE_S);
    expect(BLAST_END).toBeLessThan(PRELUDE_S + 2);
  });
});

describe("hit-stop (item 21)", () => {
  it("freezes the effects clock for 70 ms of real time at the flash peak", () => {
    expect(holdSeconds() / AUTH_PER_REAL).toBeCloseTo(0.07, 6);
    expect(inHold(BLAST_AT - 0.001)).toBe(false);
    expect(inHold(BLAST_AT)).toBe(true);
    expect(inHold(BLAST_AT + holdSeconds() - 0.0001)).toBe(true);
    expect(inHold(BLAST_AT + holdSeconds())).toBe(false);
  });
  it("holds, then carries on that much behind, never going backwards", () => {
    expect(holdTime(0.5)).toBe(0.5);
    expect(holdTime(BLAST_AT + holdSeconds() / 2)).toBe(BLAST_AT);
    expect(holdTime(BLAST_AT + holdSeconds() + 0.3)).toBeCloseTo(BLAST_AT + 0.3, 9);
    let last = -1;
    for (let u = 0; u <= PRELUDE_S + 2; u += 0.003) {
      const t = holdTime(u);
      expect(t).toBeGreaterThanOrEqual(last);
      last = t;
    }
  });
  it("is a pure function: asking in any order gives the same answer", () => {
    const a = [1.2, 1.7, 1.61, 2.4].map((u) => [thumpAt(u), chromaAt(u), shockAt(u, 900).r]);
    const b = [2.4, 1.61, 1.7, 1.2].map((u) => [thumpAt(u), chromaAt(u), shockAt(u, 900).r]).reverse();
    expect(a).toEqual(b);
  });
});

describe("shockwave ring (item 19)", () => {
  it("is one thin ring: nothing before the blast, 1.4 s of life, gone at 70% of the screen height", () => {
    expect(shockAt(BLAST_AT - 0.01, 900).live).toBe(false);
    const start = shockAt(BLAST_AT + holdSeconds() + real(0.2), 900);
    expect(start.live).toBe(true);
    const end = shockAt(BLAST_AT + holdSeconds() + real(1.39), 900);
    expect(end.r).toBeGreaterThan(0.69 * 900);
    expect(end.alpha).toBeLessThan(0.01);
    expect(shockAt(BLAST_AT + holdSeconds() + real(1.41), 900).live).toBe(false);
  });
  it("only grows, only fades, and never gets brighter than its limit", () => {
    let r = -1;
    let a = 2;
    for (let s = 0.05; s < 1.4; s += 0.05) {
      const ring = shockAt(BLAST_AT + holdSeconds() + real(s), 900);
      expect(ring.r).toBeGreaterThanOrEqual(r);
      if (s > 0.15) expect(ring.alpha).toBeLessThanOrEqual(a);
      expect(ring.alpha).toBeLessThanOrEqual(BLAST.ringAlpha);
      r = ring.r;
      a = ring.alpha;
    }
  });
});

describe("chromatic split (item 20)", () => {
  it("peaks at 6 px at the blast and is gone 0.3 s later", () => {
    expect(chromaAt(BLAST_AT - 0.2)).toBe(0);
    expect(chromaAt(BLAST_AT)).toBeCloseTo(6, 6);
    expect(chromaAt(BLAST_AT + holdSeconds() + real(0.3) + 0.001)).toBe(0);
    expect(chromaAt(BLAST_AT + holdSeconds() + real(0.15))).toBeLessThan(2);
  });
  it("is switched on and off by CSS only while it lasts, on the wheel frames", () => {
    expect(css).toMatch(/main\[data-intro-chroma\] \[data-wheel-frame\] \{ filter: drop-shadow\(var\(--intro-chroma\)/);
  });
});

describe("screen thump (item 23)", () => {
  it("jumps 1.5% in one frame and settles over 300 ms", () => {
    expect(thumpAt(BLAST_AT - 0.001)).toBe(1);
    expect(thumpAt(BLAST_AT)).toBeCloseTo(1.015, 6);
    expect(thumpAt(BLAST_AT + holdSeconds() + real(0.15))).toBeLessThan(1.005);
    expect(thumpAt(BLAST_AT + holdSeconds() + real(0.3) + 0.001)).toBe(1);
  });
});

describe("decor shards (item 22)", () => {
  it("has 24 pieces on the ring that start still and fly out, each differently", () => {
    expect(SHARDS).toHaveLength(24);
    const s = shardAt(0, BLAST_AT, 150);
    expect(s.dist).toBeCloseTo(44, 6);
    expect(s.alpha).toBeGreaterThan(0.8);
    expect(shardAt(0, BLAST_AT - 0.1, 150).alpha).toBe(0);
    const far = new Set(SHARDS.map((_, i) => shardAt(i, BLAST_AT + holdSeconds() + real(0.8), 150).dist.toFixed(1)));
    expect(far.size).toBeGreaterThan(18);
  });
  it("covers the whole circle and leaves the screen", () => {
    const angles = SHARDS.map((x) => x.angle);
    expect(Math.max(...angles) - Math.min(...angles)).toBeGreaterThan(Math.PI * 1.8);
    for (let i = 0; i < SHARDS.length; i++) expect(shardAt(i, BLAST_AT + holdSeconds() + real(1.3), 150).dist).toBeGreaterThan(100);
  });
});

describe("embers (item 24)", () => {
  it("are 30, leave the centre with the blast, slow to a drift and are out after 2 s", () => {
    expect(EMBERS).toHaveLength(30);
    const t0 = BLAST_AT + holdSeconds();
    for (let i = 0; i < 30; i++) {
      const born = emberAt(i, t0, 900);
      expect(Math.hypot(born.x, born.y)).toBeLessThan(1);
      const early = emberAt(i, t0 + real(0.2), 900);
      const mid = emberAt(i, t0 + real(0.8), 900);
      const late = emberAt(i, t0 + real(1.6), 900);
      const fast = Math.hypot(mid.x - early.x, mid.y - early.y) / 0.6;
      const slow = Math.hypot(late.x - mid.x, late.y - mid.y) / 0.8;
      expect(slow).toBeLessThan(fast);
      expect(emberAt(i, t0 + real(2.01), 900).alpha).toBe(0);
      expect(emberAt(i, BLAST_AT - 0.1, 900).alpha).toBe(0);
    }
  });
  it("never show more than a speck of light", () => {
    for (let s = 0; s < 2; s += 0.1) for (let i = 0; i < 30; i++) expect(emberAt(i, BLAST_AT + holdSeconds() + real(s), 900).size).toBeLessThanOrEqual(6);
    expect(sinceBlast(BLAST_AT)).toBe(0);
  });
});
