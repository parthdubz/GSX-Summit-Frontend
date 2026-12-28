import { describe, expect, it } from "vitest";
import { makeShards, shardGeometry } from "@/lib/intro/debris";
import { FORM, makeGeometry, tearEdge } from "@/lib/intro/shardGeometry";
import { bornOf, createBank, crumbOf, freshGlow, hashU, metalOf, METAL_COUNT, paintSprite, pieceScale, ppuFor, type PaintCtx } from "@/lib/intro/shardSprite";
import { mulberry32, SEEDS } from "@/lib/intro/rng";
import { RENDER } from "@/lib/intro/tuning";

// A stand-in for the canvas that records every call, so a sprite's "pixels" are the hash of what was painted.
function recorder() {
  const log: string[] = [];
  const show = (v: unknown): string => (typeof v === "number" ? v.toFixed(3) : v && typeof v === "object" && "d" in v ? String((v as { d: string }).d) : String(v));
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_, key: string) {
      if (key === "createLinearGradient" || key === "createRadialGradient")
        return (...a: unknown[]) => {
          log.push(key + a.map(show).join(","));
          return { addColorStop: (o: number, c: string) => log.push(`stop ${o} ${c}`) };
        };
      return (...a: unknown[]) => log.push(key + "(" + a.map(show).join(",") + ")");
    },
    set(_, key: string, value: unknown) {
      log.push(`${key}=${typeof value === "object" ? "grad" : String(value)}`);
      return true;
    },
  }) as unknown as PaintCtx;
  return { ctx, log };
}
const fnv = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
};
const path = (d: string) => ({ d });
const paintHash = (index: number, kind: number, seed = SEEDS.debris, accent: [number, number, number] = [196, 181, 253], detail: "full" | "lite" = "full") => {
  const geo = makeGeometry(index, kind, seed);
  const { ctx, log } = recorder();
  paintSprite(ctx, geo, { index, seed, accent, ppu: 7, ext: geo.extent + 0.7, detail, path });
  return { hash: fnv(log.join("|")), ops: log.length, geo };
};

describe("piece shapes", () => {
  const all = Array.from({ length: 160 }, (_, i) => makeGeometry(i, i % 4, SEEDS.debris));

  it("cuts pieces as plates, splinters, triangles, L-brackets, C-channels, hollow frames and rim arcs", () => {
    const forms = new Set(all.map((g) => g.form));
    for (const f of Object.values(FORM)) expect(forms.has(f)).toBe(true);
  });

  it("keeps every piece a closed outline with at least six points, finite numbers and a sane extent", () => {
    for (const g of all) {
      const outline = g.fill.split("M").filter(Boolean)[0];
      expect(outline).not.toMatch(/[ACQSC]/);
      const pts = outline.replace("Z", "").split("L").map((p) => p.split(" ").map(Number));
      expect(pts.length).toBeGreaterThanOrEqual(6);
      for (const p of pts) expect(p.every(Number.isFinite)).toBe(true);
      expect(g.extent).toBeGreaterThan(1.5);
      expect(g.extent).toBeLessThan(40);
      expect(g.cracks).toBeGreaterThanOrEqual(2);
      for (const v of g.edges) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("tears a broken edge into 7 teeth by three levels of subdivision, in order along the edge", () => {
    const pts = tearEdge([0, 0], [16, 0], 1, mulberry32(3));
    expect(pts).toHaveLength(7);
    for (let k = 1; k < pts.length; k++) expect(pts[k][0]).toBeGreaterThan(pts[k - 1][0]);
    expect(pts.some((p) => Math.abs(p[1]) > 0.05)).toBe(true);
  });

  it("keeps original edges (rivets) apart from freshly broken ones, and most pieces have both", () => {
    let both = 0;
    for (const g of all) {
      expect(g.orig.length % 4).toBe(0);
      expect(g.broken.length % 4).toBe(0);
      expect(g.orig.length + g.broken.length).toBeGreaterThan(0);
      if (g.orig.length && g.broken.length) both++;
    }
    expect(both / all.length).toBeGreaterThan(0.6);
  });

  it("gives some pieces cable stubs and some a fold line, and arc pieces a ring they were cut from", () => {
    expect(all.filter((g) => g.wires.length >= 6).length).toBeGreaterThan(10);
    expect(all.filter((g) => g.fold).length).toBeGreaterThan(5);
    const arcs = all.filter((g) => g.form === FORM.arc);
    expect(arcs.length).toBeGreaterThan(5);
    for (const a of arcs) expect(a.ring && a.ring[2]).toBeGreaterThan(9);
    for (const g of all) if (g.wires.length) expect(g.extent).toBeGreaterThanOrEqual(Math.hypot(g.wires[4], g.wires[5]) - 1e-6);
  });

  it("makes a hollow frame with a hole in it, and brackets and channels without bolt holes outside the metal", () => {
    const frames = all.filter((g) => g.form === FORM.frame);
    expect(frames.length).toBeGreaterThan(3);
    for (const f of frames) expect(f.fill.split("M").length).toBeGreaterThanOrEqual(3);
    for (const g of all) if (g.form === FORM.bracket || g.form === FORM.channel) expect(g.fill).not.toMatch(/A/);
  });

  it("is the same piece for the same index whatever else was built", () => {
    const s = makeShards(42);
    expect(shardGeometry(s, 7).fill).toBe(makeGeometry(7, s.kind[7], s.seed).fill);
  });
});

describe("shard sprites", () => {
  it("paints 120 different pieces, no two the same (hash of what is painted)", () => {
    const hashes = new Set<number>();
    for (let i = 0; i < 120; i++) hashes.add(paintHash(i, i % 4).hash);
    expect(hashes.size).toBe(120);
  });

  it("paints the same piece the same way twice", () => {
    expect(paintHash(5, 1).hash).toBe(paintHash(5, 1).hash);
  });

  it("uses all four metals, and only the violet one follows the accent", () => {
    const metals = new Set(Array.from({ length: 42 }, (_, i) => metalOf(SEEDS.debris, i)));
    expect(metals.size).toBe(METAL_COUNT);
    const violet = Array.from({ length: 42 }, (_, i) => i).find((i) => metalOf(SEEDS.debris, i) === 3)!;
    const other = Array.from({ length: 42 }, (_, i) => i).find((i) => metalOf(SEEDS.debris, i) === 0)!;
    expect(paintHash(violet, violet % 4, SEEDS.debris, [20, 200, 90]).hash).not.toBe(paintHash(violet, violet % 4, SEEDS.debris, [196, 181, 253]).hash);
    expect(paintHash(other, other % 4, SEEDS.debris, [20, 200, 90]).hash).toBe(paintHash(other, other % 4, SEEDS.debris, [196, 181, 253]).hash);
  });

  it("paints a surface with a gradient face, streaks, scratches and rivets at full detail, and much less at lite", () => {
    const full = paintHash(8, 0);
    const lite = paintHash(8, 0, SEEDS.debris, [196, 181, 253], "lite");
    expect(full.ops).toBeGreaterThan(120);
    expect(lite.ops).toBeLessThan(full.ops * 0.8);
    const { ctx, log } = recorder();
    const geo = makeGeometry(8, 0, SEEDS.debris);
    paintSprite(ctx, geo, { index: 8, seed: SEEDS.debris, accent: [196, 181, 253], ppu: 7, ext: geo.extent + 0.7, detail: "full", path });
    expect(log.some((l) => l.startsWith("createLinearGradient"))).toBe(true);
    expect(log.filter((l) => l.startsWith("clip(")).length).toBe(1);
  });

  it("caches a sprite per piece and look, and keeps it within the pixel cap", () => {
    let made = 0;
    const bank = createBank(
      (w, h) => {
        made++;
        return { width: w, height: h, getContext: () => recorder().ctx } as unknown as HTMLCanvasElement;
      },
      path,
      [196, 181, 253],
    );
    const geo = makeGeometry(3, 3, SEEDS.debris);
    const a = bank.get(geo, 3, SEEDS.debris, 1, "full");
    expect(bank.get(geo, 3, SEEDS.debris, 1, "full")).toBe(a);
    expect(made).toBe(1);
    expect(a.canvas.width).toBeLessThanOrEqual(RENDER.spriteMaxPx + 1);
    const huge = makeGeometry(0, 0, SEEDS.debris);
    expect(bank.get(huge, 0, SEEDS.debris, 3, "full").canvas.width).toBeLessThanOrEqual(RENDER.spriteMaxPx + 1);
    expect(ppuFor(20, 1, "full")).toBeLessThanOrEqual(RENDER.spriteMaxPx / 40 + 1e-9);
  });
});

describe("size law, glow and crumbs", () => {
  it("sizes follow a power law: a few large, many medium, a swarm of small", () => {
    const n = 400;
    const f = Array.from({ length: n }, (_, i) => pieceScale(SEEDS.debris, i, true)).sort((a, b) => a - b);
    const mean = f.reduce((a, b) => a + b, 0) / n;
    expect(f[0]).toBeGreaterThanOrEqual(RENDER.sizeLawFloor - 1e-9);
    expect(f[n - 1]).toBeLessThanOrEqual(RENDER.sizeLawFloor + RENDER.sizeLawSpan + 1e-9);
    expect(f[Math.floor(n / 2)]).toBeLessThan(mean);
    expect(f.filter((v) => v > 1.5).length / n).toBeLessThan(0.3);
    expect(f.filter((v) => v > 1.5).length).toBeGreaterThan(5);
    expect(f.filter((v) => v < 1.1).length / n).toBeGreaterThan(0.5);
    expect(pieceScale(SEEDS.debris, 3, false)).toBe(1);
  });

  it("cools a fresh break from fully lit to dark in 0.8 s", () => {
    const b = bornOf(SEEDS.debris, 4);
    expect(freshGlow(b, b)).toBe(1);
    expect(freshGlow(b, b + RENDER.glowCoolS * 0.5)).toBeGreaterThan(0.2);
    expect(freshGlow(b, b + RENDER.glowCoolS * 0.5)).toBeLessThan(0.5);
    expect(freshGlow(b, b + RENDER.glowCoolS)).toBe(0);
    expect(freshGlow(b, b + 3)).toBe(0);
  });

  it("makes crumbs of 1 to 4 px that are the same every time", () => {
    for (let i = 0; i < 30; i++)
      for (let k = 0; k < 3; k++) {
        const c = crumbOf(SEEDS.debris, i, k);
        expect(c.size).toBeGreaterThanOrEqual(1);
        expect(c.size).toBeLessThanOrEqual(4);
        expect(crumbOf(SEEDS.debris, i, k)).toEqual(c);
      }
    expect(hashU(1, 2, 3)).toBe(hashU(1, 2, 3));
  });
});
