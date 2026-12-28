import { beforeEach, describe, expect, it } from "vitest";
import { advance, cameraNow, introClock, now, resetClock } from "@/lib/intro/clock";
import { decideIntro, type IntroEnv } from "@/lib/intro/introState";
import { buildIntroTimeline, DURATIONS, labelTimes, LABELS, TOTAL } from "@/lib/intro/timeline";
import { PRELUDE_S } from "@/lib/intro/tuning";

const base: IntroEnv = { enabled: true, hash: "", seen: false, reducedMotion: false, saveData: false };
const env = (patch: Partial<IntroEnv>): IntroEnv => ({ ...base, ...patch });

describe("decideIntro", () => {
  it("?full plays the intro again for an already-seen visitor, but not over reduced motion", () => {
    expect(decideIntro(env({ force: true, seen: true }))).toBe("full");
    expect(decideIntro(env({ force: true, seen: true, reducedMotion: true }))).toBe("fade");
    expect(decideIntro(env({ force: true, enabled: false }))).toBe("skip");
  });
  it("plays the full intro for a first visit", () => {
    expect(decideIntro(base)).toBe("full");
  });
  it("skips when switched off", () => {
    expect(decideIntro(env({ enabled: false }))).toBe("skip");
  });
  it("skips for a deep link, even on a first visit", () => {
    expect(decideIntro(env({ hash: "#projects" }))).toBe("skip");
  });
  it("treats a bare # as no deep link", () => {
    expect(decideIntro(env({ hash: "#" }))).toBe("full");
  });
  it("skips once seen this session, beating every other rule", () => {
    expect(decideIntro(env({ seen: true, reducedMotion: true }))).toBe("skip");
  });
  it("fades for reduced motion and for save-data", () => {
    expect(decideIntro(env({ reducedMotion: true }))).toBe("fade");
    expect(decideIntro(env({ saveData: true }))).toBe("fade");
  });
});

describe("timeline", () => {
  it("keeps the labels in story order inside the total", () => {
    const times = Object.values(LABELS);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(times[times.length - 1]).toBeLessThan(TOTAL);
  });
  it("squeezes every label proportionally in the shorter modes", () => {
    const short = labelTimes("short");
    expect(short.reveal).toBeCloseTo((LABELS.reveal / TOTAL) * DURATIONS.short, 6);
    expect(short.pulse).toBeLessThan(short.bullet);
  });
  it("builds a paused timeline of the right length with every label", () => {
    const tl = buildIntroTimeline({ mode: "full", onProgress: () => {}, onLabel: () => {}, onComplete: () => {} });
    expect(tl.paused()).toBe(true);
    expect(tl.duration()).toBeCloseTo(DURATIONS.full, 6);
    // The opening plays first, so every label is shifted by its length and scaled by the same speed.
    for (const [name, at] of Object.entries(LABELS)) expect(tl.labels[name]).toBeCloseTo((at + PRELUDE_S) * (DURATIONS.full / (TOTAL + PRELUDE_S)), 6);
    tl.kill();
  });
  it("reports each label once when played through", () => {
    const seen: string[] = [];
    const tl = buildIntroTimeline({ mode: "fade", onProgress: () => {}, onLabel: (l) => seen.push(l), onComplete: () => {} });
    tl.seek(DURATIONS.fade, false);
    tl.totalProgress(1, false);
    expect(seen).toEqual(Object.keys(LABELS));
    tl.kill();
  });
});

describe("clock", () => {
  beforeEach(resetClock);
  it("advances world time by the scale and camera time in real time", () => {
    introClock.scale = 0.25;
    advance(400);
    expect(now()).toBe(100);
    expect(cameraNow()).toBe(400);
  });
  it("resets to real time", () => {
    introClock.scale = 0;
    advance(50);
    resetClock();
    expect([introClock.scale, now(), cameraNow()]).toEqual([1, 0, 0]);
  });
});

