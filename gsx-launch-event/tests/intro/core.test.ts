import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { accentStyle, type Accent } from "@/lib/accents";
import { CHARGE_STOPS } from "@/lib/intro/beats/wheel";
import { HEAT_KEYS, glowFor } from "@/lib/intro/beats/reactor";
import { baseFor, explodeScale, fitSize, pose, shakeOffset, track, wheelCenter } from "@/lib/intro/camera";
import { COUNTS, PART_TABLE, crackIndex, landingSeconds, lastLanding, ledOnAt, ledStep, partState, travel, wobble, type PartKind } from "@/lib/intro/explode";
import { CORE_LUMA_CAP, coreCharge, coreColor, glowColor, heartbeat, heatAt, heatColor, luminance, parseAccent } from "@/lib/intro/heat";
import { CORE, CORE_SPECS, TOTAL } from "@/lib/intro/tuning";

const ACCENTS: Accent[] = ["violet", "cyan", "amber", "emerald", "fuchsia", "rose"];
const accentOf = (name: Accent) => parseAccent(String((accentStyle(name) as Record<string, string>)["--color-violet-300"]));
const rgbOf = (css: string) => css.match(/\d+/g)!.map(Number) as [number, number, number];
const VIEWPORTS: [number, number][] = [
  [1920, 1080],
  [1366, 768],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [844, 390],
  [2560, 1080],
  [320, 568],
];

describe("camera fit and rest position", () => {
  it("fits 52% of the short side, clamped to 260 to 760", () => {
    expect(fitSize(1920, 1080)).toBeCloseTo(561.6);
    expect(fitSize(4000, 3000)).toBe(760);
    expect(fitSize(500, 400)).toBe(260);
  });
  it("uses 70% of the width on a portrait phone", () => {
    expect(fitSize(390, 844)).toBeCloseTo(273);
    expect(fitSize(300, 700)).toBe(260);
  });
  it("derives the rest position from the wheel's own diameter, compact or not", () => {
    const wide = baseFor(800, false, 1600, 900);
    expect(wide.dx0).toBeCloseTo(800 + 96);
    expect(wide.k0).toBeCloseTo(fitSize(1600, 900) / 800);
    const compact = baseFor(800, true, 1600, 900);
    expect(compact.dx0).toBeCloseTo(800 - (51 - 200));
    expect(compact.k0).toBeCloseTo(fitSize(1600, 900) / 400);
  });
  it("shrinks the blast on narrow screens only", () => {
    expect(explodeScale(1920, 1080)).toBe(1);
    expect(explodeScale(1024, 768)).toBe(1);
    expect(explodeScale(390, 844)).toBeLessThan(1);
    expect(explodeScale(320, 568)).toBeGreaterThanOrEqual(0.55);
  });
  it("keeps the wheel on screen centre before the shake and within the shake's reach after", () => {
    for (const [vw, vh] of VIEWPORTS) {
      for (const compact of [false, true]) {
        const d = Math.min(vw, vh) * 0.8;
        const base = baseFor(d, compact, vw, vh);
        for (let t = 0; t <= 3.2; t += 0.05) {
          const cam = pose(base, track(t), t, vw, vh, 1);
          const { cx, cy } = wheelCenter({ d, vh, dx: cam.dx, dy: cam.dy, k: cam.k, compact });
          const reach = t < 2.3 ? 1 : 0.006 * Math.min(vw, vh) + 1;
          expect(Math.abs(cx - vw / 2), `${vw}x${vh} t=${t.toFixed(2)}`).toBeLessThanOrEqual(reach);
          expect(Math.abs(cy - vh / 2)).toBeLessThanOrEqual(reach);
        }
      }
    }
  });
  it("lands on the live position to the pixel once the fly is done", () => {
    for (const [vw, vh] of VIEWPORTS) {
      const base = baseFor(700, false, vw, vh);
      for (const t of [4.7, 5.5, 6.4]) {
        const cam = pose(base, track(t), t, vw, vh, 1);
        expect(cam.dx).toBeCloseTo(0, 2);
        expect(cam.dy).toBeCloseTo(0, 2);
        expect(cam.k).toBeCloseTo(1, 4);
        expect(cam.rot).toBeCloseTo(0, 3);
      }
    }
  });
  it("moves the wheel on a gentle arc: dips 2.5% of the height, then returns", () => {
    const base = baseFor(700, false, 1600, 900);
    const mid = pose(base, track(4.1), 4.1, 1600, 900, 0);
    expect(mid.dy).toBeGreaterThan(0);
    expect(mid.dy).toBeLessThanOrEqual(900 * 0.025 + 0.01);
  });
});

describe("camera track", () => {
  it("pushes in 4% over the first second, then breathes", () => {
    const base = baseFor(700, false, 1600, 900);
    const k = (t: number) => pose(base, track(t), t, 1600, 900, 0).k / base.k0;
    expect(k(1)).toBeGreaterThan(1.035);
    expect(Math.abs(k(1.6) - 1.04)).toBeLessThan(0.0075);
  });
  it("pushes 12% in the overcharge, dollies back with a 3% overshoot, then settles at 1", () => {
    expect(track(3.2).push).toBeCloseTo(1.12, 3);
    expect(track(3.42).push).toBeCloseTo(0.97, 3);
    expect(track(3.6).push).toBeCloseTo(1, 3);
    expect(track(5).push).toBe(1);
  });
  it("is a pure function of time", () => {
    expect(track(2.77)).toEqual(track(2.77));
    expect(shakeOffset(2.9, 4)).toEqual(shakeOffset(2.9, 4));
  });
  it("shakes only during the overcharge and scales with the amplitude", () => {
    expect(track(1.5).shake).toBe(0);
    expect(track(3.3).shake).toBe(0);
    expect(track(3.1).shake).toBeGreaterThan(0.7);
    const [x1] = shakeOffset(2.9, 1);
    const [x4] = shakeOffset(2.9, 4);
    expect(x4).toBeCloseTo(4 * x1, 6);
  });
  it("rolls 2 degrees while frozen and unwinds with the pull", () => {
    expect(track(1).rot).toBeCloseTo(2, 3);
    expect(track(2.3).rot).toBeCloseTo(0, 6);
  });
  it("fires three ignition pulses of 0.35, 0.55 and 1", () => {
    expect(track(0.2).bump).toBeCloseTo(0.35, 3);
    expect(track(0.62).bump).toBeCloseTo(0.55, 3);
    expect(track(1).bump).toBeCloseTo(1, 3);
    expect(track(1.8).bump).toBe(0);
  });
});

describe("part timing table", () => {
  const table = PART_TABLE;
  it("is deterministic and complete", () => {
    (Object.keys(COUNTS) as PartKind[]).forEach((kind) => expect(table[kind]).toHaveLength(COUNTS[kind]));
    expect(JSON.stringify(table)).toBe(JSON.stringify(PART_TABLE));
  });
  it("starts plates in 0 to 0.32, the pipe at 0.1, rails 0.12 to 0.32, teeth 0.18 to 0.5", () => {
    const range = (kind: PartKind) => [Math.min(...table[kind].map((p) => p.start)), Math.max(...table[kind].map((p) => p.start))];
    expect(range("plate")).toEqual([0, expect.closeTo(0.32, 6)]);
    expect(range("rail")).toEqual([expect.closeTo(0.12, 6), expect.closeTo(0.32, 6)]);
    expect(range("tooth")).toEqual([expect.closeTo(0.18, 6), expect.closeTo(0.5, 6)]);
    expect(table.pipe[0].start).toBe(0.1);
  });
  it("lands plates first and teeth last, all before the pull ends", () => {
    expect(lastLanding("plate")).toBeLessThan(lastLanding("rail"));
    expect(lastLanding("rail")).toBeLessThan(lastLanding("tooth"));
    for (const kind of Object.keys(COUNTS) as PartKind[]) {
      table[kind].forEach((part) => expect(part.end + CORE.settleFraction).toBeLessThanOrEqual(1));
    }
    expect(Math.min(...table.plate.map((p) => p.end))).toBeLessThan(Math.min(...table.tooth.map((p) => p.end)));
  });
  it("gives every landing a time in seconds inside the pull window", () => {
    expect(landingSeconds("tooth", 0)).toBeGreaterThan(CORE.pullStartS);
    expect(landingSeconds("tooth", 23)).toBeLessThan(CORE.pullStartS + CORE.pullSeconds);
  });
  it("has every explode distance in the tuning table and inside its range", () => {
    for (const key of ["explodePlate", "explodeRail", "explodeTooth"] as const) {
      expect(CORE[key]).toBeGreaterThanOrEqual(CORE_SPECS[key].min);
      expect(CORE[key]).toBeLessThanOrEqual(CORE_SPECS[key].max);
    }
  });
  it("matches the distances written in the stylesheet", () => {
    const css = readFileSync("app/globals.css", "utf8");
    const block = css.slice(css.indexOf("/* intro:CORE */"), css.indexOf("/* /intro:CORE */"));
    expect(block).toContain(`--ex: ${CORE.explodePlate};`);
    expect(block).toMatch(new RegExp(`\\[data-wm-rail\\] \\{ --ex: ${CORE.explodeRail}; \\}`));
    expect(block).toMatch(new RegExp(`\\[data-wm-tooth\\] \\{ --ex: ${CORE.explodeTooth}; \\}`));
  });
});

describe("part motion", () => {
  it("starts blown apart and ends at rest for every part", () => {
    for (const kind of Object.keys(COUNTS) as PartKind[]) {
      for (const timing of PART_TABLE[kind]) {
        expect(partState(0, timing).p).toBe(0);
        expect(partState(1, timing).p).toBe(1);
        expect(partState(1, timing).flash).toBe(0);
      }
    }
  });
  it("accelerates like attraction and never goes backwards before landing", () => {
    const timing = PART_TABLE.plate[3];
    let last = -1;
    for (let g = timing.start; g <= timing.end; g += 0.005) {
      const { p } = partState(g, timing);
      expect(p).toBeGreaterThanOrEqual(last - 1e-9);
      last = p;
    }
    const mid = partState((timing.start + timing.end) / 2, timing).p;
    expect(mid).toBeLessThan(0.2);
  });
  it("snaps the last 6% of the travel without a jump", () => {
    const edge = 1 - CORE.snapFraction;
    expect(travel(edge - 1e-6)).toBeCloseTo(travel(edge + 1e-6), 4);
    expect(travel(1)).toBe(1);
    const slopeBefore = (travel(edge) - travel(edge - 0.01)) / 0.01;
    const slopeAfter = (travel(edge + 0.01) - travel(edge)) / 0.01;
    expect(slopeAfter).toBeGreaterThan(slopeBefore);
  });
  it("overshoots 1.5 units on landing and settles within the settle window", () => {
    const timing = PART_TABLE.plate[0];
    let peak = 0;
    for (let g = timing.end; g <= timing.end + CORE.settleFraction; g += 0.0005) peak = Math.max(peak, partState(g, timing).p);
    expect((peak - 1) * timing.ex).toBeGreaterThan(0.8 * CORE.overshootUnits);
    expect((peak - 1) * timing.ex).toBeLessThanOrEqual(CORE.overshootUnits + 1e-6);
    expect(partState(timing.end + CORE.settleFraction, timing).p).toBeCloseTo(1, 6);
  });
  it("flashes at the landing and fades out within the settle window", () => {
    const timing = PART_TABLE.tooth[5];
    expect(partState(timing.end - 0.001, timing).flash).toBe(0);
    expect(partState(timing.end, timing).flash).toBe(1);
    expect(partState(timing.end + CORE.settleFraction, timing).flash).toBe(0);
  });
  it("wobbles by less than the tuned amount around the shared table", () => {
    for (let t = 0; t < 10; t += 0.13) expect(Math.abs(wobble(t, 5))).toBeLessThanOrEqual(1);
    expect(wobble(0, 0)).not.toBe(wobble(0, 1));
  });
  it("keeps every part on screen enough in the frozen frame (at most 25% outside)", () => {
    const parts: { r: number; ex: number; rad: number; tan: number; angle: number }[] = [];
    for (let k = 0; k < 12; k++) parts.push({ r: 44.5, ex: CORE.explodePlate, rad: 8, tan: 20, angle: k * 30 + 15 });
    for (let k = 0; k < 6; k++) parts.push({ r: 38, ex: CORE.explodeRail, rad: 3.6, tan: 24, angle: k * 60 + 30 });
    for (let k = 0; k < 24; k++) parts.push({ r: 18.2, ex: CORE.explodeTooth, rad: 2.8, tan: 7, angle: k * 15 + 7.5 });
    for (const [vw, vh] of VIEWPORTS) {
      const unit = (fitSize(vw, vh) / 100) * 1.04;
      for (const part of parts) {
        const a = (part.angle * Math.PI) / 180;
        const c = part.r + part.ex * explodeScale(vw, vh) + CORE.wobbleUnits;
        let outside = 0;
        const n = 12;
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            const u = ((i + 0.5) / n - 0.5) * part.rad;
            const v = ((j + 0.5) / n - 0.5) * part.tan;
            const x = (c + u) * Math.cos(a) - v * Math.sin(a);
            const y = (c + u) * Math.sin(a) + v * Math.cos(a);
            if (Math.abs(x * unit) > vw / 2 || Math.abs(y * unit) > vh / 2) outside++;
          }
        }
        expect(outside / (n * n), `${vw}x${vh} angle ${part.angle}`).toBeLessThanOrEqual(CORE.maxOffscreen);
      }
    }
  });
});

describe("LED steps", () => {
  it("covers the eight clockwise steps from the top with the 12 arcs", () => {
    const mids = [...Array.from({ length: 6 }, (_, k) => k * 60 + 30), ...Array.from({ length: 6 }, (_, k) => k * 60 + 48)];
    expect(new Set(mids.map(ledStep))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]));
    expect(ledStep(-90)).toBe(0);
    expect(ledStep(0)).toBe(2);
    expect(ledStep(89)).toBe(3);
  });
  it("fires at 1.4 + i * 0.114 s", () => {
    expect(ledOnAt(0)).toBeCloseTo(1.4);
    expect(ledOnAt(7)).toBeCloseTo(1.4 + 7 * 0.114);
    expect(ledOnAt(7)).toBeLessThan(2.3);
  });
});

describe("core charge, heartbeat and heat over time", () => {
  it("brightens in steps: 20% after the plates, 40% after the rails, 70% after the teeth, full at the end of the pull", () => {
    const [plates, rails, teeth, end] = CHARGE_STOPS;
    expect(coreCharge(0, CHARGE_STOPS)).toBeCloseTo(0.08);
    expect(coreCharge(plates.at, CHARGE_STOPS)).toBeCloseTo(0.2);
    expect(coreCharge(rails.at, CHARGE_STOPS)).toBeCloseTo(0.4);
    expect(coreCharge(teeth.at, CHARGE_STOPS)).toBeCloseTo(0.7);
    expect(coreCharge(end.at, CHARGE_STOPS)).toBe(1);
    expect(coreCharge(5, CHARGE_STOPS)).toBe(1);
    let last = 0;
    for (let t = 0; t <= 3; t += 0.02) {
      const c = coreCharge(t, CHARGE_STOPS);
      expect(c).toBeGreaterThanOrEqual(last);
      last = c;
    }
  });
  it("beats between 1.0x and 1.08x, faster as it charges, and stops at the pulse", () => {
    const peaks: number[] = [];
    let prev = heartbeat(1);
    for (let t = 1.001; t < 3.2; t += 0.002) {
      const v = heartbeat(t);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(1.08 + 1e-9);
      if (prev < 1.06 && v >= 1.06) peaks.push(t);
      prev = v;
    }
    expect(peaks.length).toBeGreaterThanOrEqual(3);
    expect(peaks[peaks.length - 1] - peaks[peaks.length - 2]).toBeLessThan(peaks[1] - peaks[0]);
    expect(heartbeat(0.5)).toBe(1);
    expect(heartbeat(3.2)).toBe(1);
    expect(heartbeat(4)).toBe(1);
  });
  it("follows the heat milestones", () => {
    expect(heatAt(1, HEAT_KEYS)).toBeCloseTo(0.05);
    expect(heatAt(1.05, HEAT_KEYS)).toBeCloseTo(0.1);
    expect(heatAt(2.3, HEAT_KEYS)).toBeCloseTo(0.45);
    expect(heatAt(3.2, HEAT_KEYS)).toBeCloseTo(0.95);
    expect(heatAt(3.25, HEAT_KEYS)).toBeCloseTo(1);
    expect(heatAt(3.85, HEAT_KEYS)).toBeCloseTo(0.25);
    expect(heatAt(TOTAL, HEAT_KEYS)).toBeCloseTo(0.25);
  });
  it("is monotone up to the pulse", () => {
    let last = 0;
    for (let t = 0; t <= 3.25; t += 0.01) {
      const h = heatAt(t, HEAT_KEYS);
      expect(h).toBeGreaterThanOrEqual(last - 1e-9);
      last = h;
    }
  });
  it("lights the glow from a floor of 0.12 and never above 1", () => {
    expect(glowFor(0)).toBeCloseTo(0.12);
    expect(glowFor(1)).toBe(1);
  });
});

describe("core glow on every section accent", () => {
  it.each(ACCENTS)("%s: cools into the accent exactly and never clips to flat white before 3.2 s", (name) => {
    const accent = accentOf(name);
    expect(rgbOf(heatColor(1, accent))).toEqual([...accent]);
    expect(rgbOf(glowColor(1, accent))).toEqual([...accent]);
    for (let t = 0; t < 3.2; t += 0.02) {
      const h = heatAt(t, HEAT_KEYS);
      expect(luminance(rgbOf(glowColor(h, accent))), `glow t=${t.toFixed(2)}`).toBeLessThanOrEqual(CORE_LUMA_CAP + 1e-9);
      expect(luminance(rgbOf(coreColor(h, accent))), `core t=${t.toFixed(2)}`).toBeLessThanOrEqual(CORE_LUMA_CAP + 1e-9);
    }
  });
  it.each(ACCENTS)("%s: the glow stays distinguishable from the black stage", (name) => {
    const accent = accentOf(name);
    for (let h = 0.05; h <= 1; h += 0.05) expect(luminance(rgbOf(glowColor(h, accent)))).toBeGreaterThan(0.04);
  });
  it("the core centre is never darker than the glow body", () => {
    for (let h = 0; h <= 0.95; h += 0.05) expect(luminance(rgbOf(coreColor(h, accentOf("rose"))))).toBeGreaterThanOrEqual(luminance(rgbOf(glowColor(h, accentOf("rose")))) - 0.01);
  });
});

describe("crack", () => {
  it("picks the same plate every run, among the 12", () => {
    expect(crackIndex()).toBe(crackIndex());
    expect(crackIndex()).toBeGreaterThanOrEqual(0);
    expect(crackIndex()).toBeLessThan(12);
  });
  it("appears at the pulse and is gone before the fly ends", () => {
    expect(track(3.1).crack).toBe(0);
    expect(track(3.4).crack).toBeGreaterThan(0.9);
    expect(track(4.7).crack).toBe(0);
  });
});
