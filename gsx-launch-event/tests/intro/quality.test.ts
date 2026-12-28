import { describe, expect, it, vi } from "vitest";
import { createFrameMonitor, createQuality, dprFor, introStartTier, pickTier, TIER_MATRIX, tierValue, worstTier, type QualityHints } from "@/lib/intro/quality";
import { TUNING } from "@/lib/intro/tuning";

const hints = (patch: Partial<QualityHints> = {}): QualityHints => ({ reducedMotion: false, saveData: false, cores: 8, memoryGB: 8, width: 1280, ...patch });

describe("introStartTier", () => {
  it("?intro=on starts lite, ?intro=on&full starts full, debug keeps the device pick", () => {
    expect(introStartTier("?intro=on", hints())).toBe("lite");
    expect(introStartTier("?intro=on&full", hints())).toBe("full");
    expect(introStartTier("?intro=debug", hints())).toBe("full");
  });
  it("never lifts a weaker device pick", () => {
    expect(introStartTier("?intro=on", hints({ reducedMotion: true }))).toBe("minimal");
    expect(introStartTier("?intro=on&full", hints({ cores: 2 }))).toBe("lite");
  });
});

describe("pickTier", () => {
  it("is full on a good device", () => {
    expect(pickTier(hints())).toBe("full");
  });
  it("is lite for save-data, few cores or little memory", () => {
    expect(pickTier(hints({ saveData: true }))).toBe("lite");
    expect(pickTier(hints({ cores: 2 }))).toBe("lite");
    expect(pickTier(hints({ memoryGB: 4 }))).toBe("lite");
  });
  it("is minimal for reduced motion, beating everything", () => {
    expect(pickTier(hints({ reducedMotion: true, saveData: true }))).toBe("minimal");
  });
});

describe("worstTier", () => {
  it("picks the lower quality", () => {
    expect(worstTier("full", "lite")).toBe("lite");
    expect(worstTier("minimal", "lite")).toBe("minimal");
    expect(worstTier("full", "full")).toBe("full");
  });
});

describe("tier matrix", () => {
  it("never brings a feature back at a lower tier", () => {
    for (const [feature, [full, lite, minimal]] of Object.entries(TIER_MATRIX)) {
      if (typeof full === "boolean") {
        expect(Number(lite) <= Number(full) && Number(minimal) <= Number(lite), feature).toBe(true);
      } else {
        expect(lite <= full && minimal <= lite, feature).toBe(true);
      }
    }
  });
  it("drops grain, bloom, trails and Tesla arcs at lite", () => {
    for (const feature of ["grain", "bloom", "trails", "teslaArcs"] as const) {
      expect(tierValue(feature, "full")).toBe(true);
      expect(tierValue(feature, "lite")).toBe(false);
    }
  });
});

describe("frame monitor", () => {
  it("fires after the needed run of slow frames, then starts over", () => {
    const monitor = createFrameMonitor(24, 10);
    for (let i = 0; i < 9; i++) expect(monitor.push(30)).toBe(false);
    expect(monitor.push(30)).toBe(true);
    for (let i = 0; i < 9; i++) expect(monitor.push(30)).toBe(false);
  });
  it("a fast frame resets the run", () => {
    const monitor = createFrameMonitor(24, 10);
    for (let i = 0; i < 9; i++) monitor.push(30);
    expect(monitor.push(16)).toBe(false);
    for (let i = 0; i < 9; i++) expect(monitor.push(30)).toBe(false);
  });
  it("treats exactly 24 ms as fine and a stall as no information", () => {
    const monitor = createFrameMonitor(24, 3);
    for (let i = 0; i < 20; i++) expect(monitor.push(24)).toBe(false);
    expect(monitor.push(30)).toBe(false);
    expect(monitor.push(30)).toBe(false);
    expect(monitor.push(5000)).toBe(false);
    expect(monitor.push(30)).toBe(false);
  });
});

describe("quality controller", () => {
  const slow = (q: ReturnType<typeof createQuality>, frames: number) => {
    for (let i = 0; i < frames; i++) q.frame(40);
  };
  it("does not judge frames while a new tier settles, so full cannot fall to minimal in half a second", () => {
    const q = createQuality("full", 1000);
    slow(q, TUNING.slowFrameCount);
    expect(q.tier()).toBe("lite");
    slow(q, 20); // 800 ms of slow frames inside the 1000 ms window
    expect(q.tier()).toBe("lite");
    slow(q, 5 + TUNING.slowFrameCount); // the window ends, then a fresh slow run counts
    expect(q.tier()).toBe("minimal");
  });
  it("drops one tier per slow run and tells subscribers", () => {
    const q = createQuality("full", 0);
    const seen = vi.fn();
    q.subscribe(seen);
    slow(q, TUNING.slowFrameCount);
    expect(q.tier()).toBe("lite");
    expect(seen).toHaveBeenLastCalledWith("lite");
    slow(q, TUNING.slowFrameCount);
    expect(q.tier()).toBe("minimal");
    slow(q, TUNING.slowFrameCount * 2);
    expect(q.tier()).toBe("minimal");
    expect(seen).toHaveBeenCalledTimes(2);
  });
  it("never goes back up, not even through reset of the floor", () => {
    const q = createQuality("full", 0);
    slow(q, TUNING.slowFrameCount);
    q.setFloor("full");
    expect(q.tier()).toBe("lite");
  });
  it("honours the starting guess and the page's own floor", () => {
    const q = createQuality("lite", 0);
    expect(q.tier()).toBe("lite");
    q.reset("full");
    expect(q.tier()).toBe("full");
    const seen = vi.fn();
    q.subscribe(seen);
    q.setFloor("minimal");
    expect(q.tier()).toBe("minimal");
    expect(seen).toHaveBeenCalledWith("minimal");
  });
  it("stops notifying after unsubscribe", () => {
    const q = createQuality("full", 0);
    const seen = vi.fn();
    const off = q.subscribe(seen);
    off();
    slow(q, TUNING.slowFrameCount);
    expect(seen).not.toHaveBeenCalled();
  });
});

describe("dprFor", () => {
  it("caps by device class", () => {
    expect(dprFor(1280, 800, 3, "full")).toBe(1.5);
    expect(dprFor(390, 800, 3, "full")).toBe(1.25);
  });
  it("never exceeds the device ratio and never drops below 1", () => {
    expect(dprFor(1280, 800, 1, "full")).toBe(1);
    expect(dprFor(1280, 800, 0, "full")).toBe(1);
  });
  it("shrinks on a huge viewport so the canvas stays inside its pixel budget", () => {
    const dpr = dprFor(3840, 2160, 2, "full");
    expect(dpr).toBeLessThan(1.5);
    expect(3840 * 2160 * dpr * dpr).toBeLessThanOrEqual(TUNING.maxCanvasPixels * 1.0001 + 3840 * 2160);
  });
  it("is 1 at the minimal tier", () => {
    expect(dprFor(1280, 800, 3, "minimal")).toBe(1);
  });
});
