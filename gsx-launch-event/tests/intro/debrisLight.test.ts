import { describe, expect, it } from "vitest";
import { makeShards, shardGeometry } from "@/lib/intro/debris";
import { bestEdge, bigLandings, blastWhite, crackGlow, crackPath, distanceHeat, dofBlur, faceLight, flareStrength, fogAlpha, fringeStrength, glintCorner, glintStrength, grainOffset, heatRamp, lightFlags, pickBrightest, shadowPose, shaftEnvelope, shimmerFront, speedIndex, vignettePulse } from "@/lib/intro/debrisLight";
import { LIGHT } from "@/lib/intro/tuning";

describe("face light and heat ramp (41, 44)", () => {
  it("follows the spin: one full turn sweeps the face from dim to bright", () => {
    const values = Array.from({ length: 64 }, (_, k) => faceLight(5, (k / 64) * Math.PI * 2, 1));
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.4);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
  });
  it("is the same for the same inputs and differs between pieces", () => {
    expect(faceLight(3, 1.2, 0.4)).toBe(faceLight(3, 1.2, 0.4));
    expect(faceLight(3, 1.2, 0.4)).not.toBe(faceLight(4, 1.2, 0.4));
  });
  it("runs white, orange, then the accent with distance", () => {
    const accent = [196, 181, 253] as const;
    expect(heatRamp(0, accent)).toEqual([255, 248, 236]);
    const mid = heatRamp(0.32, accent);
    expect(mid[0]).toBe(255);
    expect(mid[2]).toBeLessThan(80);
    expect(heatRamp(1, accent)).toEqual([196, 181, 253]);
    expect(distanceHeat(0)).toBe(0);
    expect(distanceHeat(200)).toBe(1);
  });
});

describe("glints and rim (42, 43)", () => {
  // Two edges, one facing +x and one facing -x.
  const edges = new Float32Array([1, -1, 1, 1, 1, 0, -1, 1, -1, -1, -1, 0]);
  it("finds the edge facing the core and ignores the opposite one", () => {
    expect(bestEdge(edges, 1, 0).at).toBe(0);
    expect(bestEdge(edges, -1, 0).at).toBe(6);
    expect(bestEdge(edges, 1, 0).dot).toBe(1);
  });
  it("glints only when an edge lines up", () => {
    expect(glintStrength(1)).toBe(1);
    expect(glintStrength(0.5)).toBe(0);
    expect(glintStrength(0.95)).toBeGreaterThan(0);
    expect(glintStrength(0.95)).toBeLessThan(1);
  });
  it("puts the star on the end of the edge nearer the light", () => {
    expect(glintCorner(edges, 0, 1, -1)).toEqual([1, -1]);
    expect(glintCorner(edges, 0, 1, 1)).toEqual([1, 1]);
  });
  it("picks the brightest few, best first, skipping the dim", () => {
    expect(pickBrightest([0.1, 0.9, 0.5, 0.7, 0.05], 3, 0.08)).toEqual([1, 3, 2]);
    expect(pickBrightest([0, 0, 0], 3)).toEqual([]);
    expect(pickBrightest([0.5, 0.6], 0)).toEqual([]);
  });
});

describe("cracks (45)", () => {
  it("keeps only the open sub-paths, which are the cracks", () => {
    const stroke = "M0 0L1 0L1 1Z" + "M0.5 0.5A0.2 0.2 0 1 0 0.1 0.5Z" + "M0 0L2 2L3 1" + "M1 1L2 0";
    expect(crackPath(stroke)).toBe("M0 0L2 2L3 1M1 1L2 0");
  });
  it("finds cracks on every real piece", () => {
    const s = makeShards(42);
    for (let i = 0; i < s.n; i++) expect(crackPath(shardGeometry(s, i).stroke).length, `piece ${i}`).toBeGreaterThan(8);
  });
  it("glows with the heat and not before", () => {
    expect(crackGlow(0, 1, 0.5)).toBe(0);
    expect(crackGlow(LIGHT.crackFromHeat, 1, 0.5)).toBe(0);
    expect(crackGlow(1, 1, 0.5)).toBeGreaterThan(0.5);
    expect(crackGlow(0.5, 2, 1)).toBeLessThan(crackGlow(0.9, 2, 1));
  });
});

describe("blast flash (46)", () => {
  it("is white at the first frame and gone after about two frames", () => {
    expect(blastWhite(0)).toBe(1);
    expect(blastWhite(LIGHT.blastFlashS * 0.5)).toBeLessThan(1);
    expect(blastWhite(LIGHT.blastFlashS)).toBe(0);
    expect(blastWhite(0.5)).toBe(0);
    expect(blastWhite(-0.1)).toBe(0);
  });
  it("lasts two real frames or less: authoring seconds times 17 / 8.4", () => {
    expect(LIGHT.blastFlashS * (17 / 8.4)).toBeLessThanOrEqual(2.5 / 60);
  });
});

describe("shadows, shafts, flare, shimmer (50, 61 to 63)", () => {
  it("throws the shadow further out and larger, and fades it at the core", () => {
    const far = shadowPose(100, 0, 0, 60);
    expect(far.x).toBeGreaterThan(100);
    expect(far.scale).toBeGreaterThan(1);
    expect(shadowPose(100, 0, 0.9, 8).alpha).toBeLessThan(far.alpha);
  });
  it("keeps the shafts to the time the pieces hang and fall", () => {
    expect(shaftEnvelope(0.3)).toBe(0);
    expect(shaftEnvelope(1.6)).toBe(1);
    expect(shaftEnvelope(2.7)).toBe(0);
  });
  it("flares only for big pieces that are close to the core", () => {
    expect(flareStrength(1, 10)).toBe(0);
    expect(flareStrength(3, 60)).toBe(0);
    expect(flareStrength(3, 14)).toBe(1);
    expect(flareStrength(3, 28)).toBeGreaterThan(0);
  });
  it("sends a fading front out after the blast", () => {
    expect(shimmerFront(0).radius).toBe(0);
    expect(shimmerFront(0.3).radius).toBeLessThan(shimmerFront(0.7).radius);
    expect(shimmerFront(0.1).alpha).toBeGreaterThan(shimmerFront(0.7).alpha);
    expect(shimmerFront(LIGHT.shimmerS).alpha).toBe(0);
    expect(shimmerFront(0.1).alpha).toBeLessThanOrEqual(LIGHT.shimmerAlpha);
  });
});

describe("star streaks (65)", () => {
  it("reads the debris speed: fast at the fly-in, quiet while it hangs, fast again in the pull", () => {
    const hang = speedIndex(1.1, [0, 0, 0], [1, 1, 1]);
    expect(speedIndex(0.05, [0, 0, 0], [1, 1, 1])).toBeGreaterThan(hang + 0.5);
    expect(speedIndex(1.9, [0.8, 0.9, 0.7], [1, 1, 1])).toBeGreaterThan(0.6);
    expect(speedIndex(1.9, [], [])).toBe(0);
  });
});

describe("vignette and fog (66, 70)", () => {
  const landings = [{ t: 1.9, w: 0.7 }, { t: 2.3, w: 1 }];
  it("pulses on each big landing and never passes 20%", () => {
    expect(vignettePulse(landings, 1.8)).toBe(0);
    expect(vignettePulse(landings, 1.9)).toBeCloseTo(0.7 * LIGHT.vignetteAlpha);
    expect(vignettePulse(landings, 1.9 + LIGHT.vignetteS)).toBeCloseTo(0, 6);
    expect(vignettePulse(landings, 2.3)).toBeCloseTo(LIGHT.vignetteAlpha);
    expect(vignettePulse([{ t: 0, w: 1 }, { t: 0, w: 1 }], 0)).toBeLessThanOrEqual(0.2);
  });
  it("finds the big landings of a real set: two megas, then the final", () => {
    const l = bigLandings(makeShards(42));
    expect(l).toHaveLength(3);
    expect(l[l.length - 1].w).toBe(1);
    expect(l.slice(0, -1).every((e) => e.w === 0.7)).toBe(true);
  });
  it("fog starts dark at the edges, clears, and stays under 20%", () => {
    expect(fogAlpha(0)).toBeLessThanOrEqual(0.2);
    expect(fogAlpha(0)).toBeGreaterThan(0.1);
    expect(fogAlpha(0.5)).toBeLessThan(fogAlpha(0));
    expect(fogAlpha(LIGHT.fogUntilS)).toBe(0);
  });
});

describe("blur, grain, fringe (67 to 69)", () => {
  it("blurs far pieces a little, big near pieces until they fall in, and never the final fragment", () => {
    expect(dofBlur(0, 1, 0, 90)).toBeGreaterThan(0);
    expect(dofBlur(0, 1, 0, 30)).toBe(0);
    expect(dofBlur(2, 3, 0, 90)).toBe(LIGHT.dofBlurPx);
    expect(dofBlur(2, 3, 0.6, 40)).toBe(0);
    expect(dofBlur(2, 2.2, 0, 90, true)).toBe(0);
    expect(dofBlur(1, 1, 0, 90)).toBe(0);
  });
  it("moves the grain 24 times a second, the same on every visit", () => {
    expect(grainOffset(0.5, 3)).toEqual(grainOffset(0.5, 3));
    expect(grainOffset(0.5, 3)).toEqual(grainOffset(0.5 + 1 / 100, 3));
    expect(grainOffset(0.5, 3)).not.toEqual(grainOffset(0.6, 3));
    expect(grainOffset(0.5, 3)).not.toEqual(grainOffset(0.5, 4));
    const o = grainOffset(2.2, 9);
    expect(o.x).toBeGreaterThanOrEqual(0);
    expect(o.x).toBeLessThan(96);
  });
  it("fringes only fast pieces near the edge of the screen", () => {
    expect(fringeStrength(200, 0.9)).toBe(1);
    expect(fringeStrength(10, 0.9)).toBe(0);
    expect(fringeStrength(200, 0.2)).toBe(0);
  });
});

describe("tiers", () => {
  it("full gets everything, lite drops the expensive layers, minimal nothing", () => {
    const full = lightFlags("full");
    const lite = lightFlags("lite");
    const minimal = lightFlags("minimal");
    expect(Object.values(full).every(Boolean)).toBe(true);
    expect(Object.values(minimal).some(Boolean)).toBe(false);
    for (const k of ["glints", "halo", "shafts", "flare", "shimmer", "lines", "streaks", "dof", "grain", "fringe"] as const) expect(lite[k], k).toBe(false);
    for (const k of ["lit", "rim", "cracks", "blast", "shadow", "vignette", "fog"] as const) expect(lite[k], k).toBe(true);
  });
});

describe("photosensitivity", () => {
  it("keeps every full-screen layer dark and at or under 20%", () => {
    expect(LIGHT.fogAlpha).toBeLessThanOrEqual(0.2);
    expect(LIGHT.vignetteAlpha).toBeLessThanOrEqual(0.2);
    expect(LIGHT.fogAlpha + LIGHT.vignetteAlpha).toBeGreaterThan(0.2); // the draw clamps the sum to 0.2
  });
  it("keeps the local lights low", () => {
    expect(LIGHT.shaftAlpha).toBeLessThanOrEqual(0.12);
    expect(LIGHT.flareAlpha).toBeLessThanOrEqual(0.3);
    expect(LIGHT.shimmerAlpha).toBeLessThanOrEqual(0.2);
  });
});
