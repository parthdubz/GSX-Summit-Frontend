import { describe, expect, it, vi } from "vitest";
import { BOOT_CSS, BOOT_SCRIPT } from "@/lib/intro/boot";
import { readVar, wheelCenter } from "@/lib/intro/camera";
import { INTRO_STORAGE_KEY } from "@/lib/intro/introState";
import {
  createCleanup,
  createWatchdog,
  emitIntroHook,
  isSkipKey,
  lerpVars,
  nextPhase,
  onIntroHook,
  raceTimeout,
  stepGate,
} from "@/lib/intro/lifecycle";
import { LABELS, TOTAL, TUNING, TUNING_SPECS } from "@/lib/intro/tuning";
import { DURATIONS, LABELS as TIMELINE_LABELS, TOTAL as TIMELINE_TOTAL } from "@/lib/intro/timeline";

describe("tuning table", () => {
  it("keeps every value inside its declared range and names its unit", () => {
    for (const [key, entry] of Object.entries(TUNING_SPECS)) {
      expect(entry.unit, key).not.toBe("");
      expect(entry.value, key).toBeGreaterThanOrEqual(entry.min);
      expect(entry.value, key).toBeLessThanOrEqual(entry.max);
    }
  });
  it("derives the plain numbers from the specs", () => {
    expect(TUNING.watchdogMs).toBe(TUNING_SPECS.watchdogMs.value);
    expect(Object.keys(TUNING)).toEqual(Object.keys(TUNING_SPECS));
  });
  it("holds the budgets the plan fixed", () => {
    expect(TUNING.chunkTimeoutMs).toBe(1200);
    expect(TUNING.budgetJsGzipKB).toBe(25);
    expect(TUNING.budgetCssKB).toBe(6);
    expect(TUNING.maxCanvases).toBe(2);
    expect(TUNING.budgetFrameMsDesktop).toBe(8);
    expect(TUNING.budgetFrameMsPhone).toBe(16);
    expect(TUNING.slowFrameMs).toBe(24);
    expect(TUNING.slowFrameCount).toBe(10);
  });
});

describe("label table", () => {
  it("lives in tuning and is the one the timeline uses", () => {
    expect(TIMELINE_LABELS).toBe(LABELS);
    expect(TIMELINE_TOTAL).toBe(TOTAL);
    expect(DURATIONS.short).toBe(TUNING.shortSeconds);
    expect(DURATIONS.fade).toBe(TUNING.fadeSeconds);
  });
});

describe("phase", () => {
  it("only ever moves forward", () => {
    expect(nextPhase("boot", "play")).toBe("intro");
    expect(nextPhase("boot", "skip")).toBe("live");
    expect(nextPhase("boot", "end")).toBe("live");
    expect(nextPhase("intro", "end")).toBe("live");
    expect(nextPhase("intro", "skip")).toBe("live");
  });
  it("ignores events that would go back", () => {
    expect(nextPhase("intro", "play")).toBe("intro");
    expect(nextPhase("live", "play")).toBe("live");
    expect(nextPhase("live", "skip")).toBe("live");
    expect(nextPhase("live", "end")).toBe("live");
  });
});

describe("skip keys", () => {
  it("skips on Escape, Space, Enter and ordinary keys", () => {
    for (const key of ["Escape", " ", "Enter", "ArrowDown", "a"]) expect(isSkipKey(key), key).toBe(true);
  });
  it("never on Tab or modifiers", () => {
    for (const key of ["Tab", "Shift", "Control", "Alt", "Meta", "CapsLock"]) expect(isSkipKey(key), key).toBe(false);
  });
});

describe("cleanup", () => {
  it("runs every task once, last added first, and survives a throwing task", () => {
    const order: number[] = [];
    const cleanup = createCleanup();
    cleanup.add(() => order.push(1));
    cleanup.add(() => {
      throw new Error("x");
    });
    cleanup.add(() => order.push(3));
    cleanup.run();
    cleanup.run();
    expect(order).toEqual([3, 1]);
    expect(cleanup.done).toBe(true);
  });
  it("runs a task added after cleanup immediately", () => {
    const cleanup = createCleanup();
    cleanup.run();
    const task = vi.fn();
    cleanup.add(task);
    expect(task).toHaveBeenCalledOnce();
  });
});

describe("watchdog", () => {
  it("expires after the limit of counted frame time", () => {
    const dog = createWatchdog(1000);
    for (let i = 0; i < 3; i++) expect(dog.tick(250)).toBe(false);
    expect(dog.tick(250)).toBe(true);
  });
  it("does not count a stall (hidden tab) as more than one capped frame", () => {
    const dog = createWatchdog(1000);
    expect(dog.tick(60_000)).toBe(false);
    expect(dog.elapsed).toBe(TUNING.stallFrameMs);
  });
  it("ignores negative deltas", () => {
    const dog = createWatchdog(1000);
    dog.tick(-50);
    expect(dog.elapsed).toBe(0);
  });
});

describe("ready gate", () => {
  it("opens only when measured and the first frame has started", () => {
    expect(stepGate({ measurable: true, started: true, waitedMs: 0 })).toBe("ready");
    expect(stepGate({ measurable: true, started: false, waitedMs: 10 })).toBe("wait");
    expect(stepGate({ measurable: false, started: true, waitedMs: 10 })).toBe("wait");
  });
  it("fails after the timeout instead of showing a broken frame", () => {
    expect(stepGate({ measurable: false, started: true, waitedMs: TUNING.measureTimeoutMs })).toBe("fail");
    expect(stepGate({ measurable: true, started: false, waitedMs: 5000 })).toBe("fail");
  });
});

describe("lerpVars", () => {
  it("interpolates and clamps", () => {
    expect(lerpVars({ a: 0, b: 10 }, { a: 10, b: 0 }, 0.5)).toEqual({ a: 5, b: 5 });
    expect(lerpVars({ a: 0 }, { a: 10 }, 3)).toEqual({ a: 10 });
    expect(lerpVars({ a: 0 }, { a: 10 }, -1)).toEqual({ a: 0 });
  });
  it("starts from the target when a variable has no start", () => {
    expect(lerpVars({}, { a: 4 }, 0.3)).toEqual({ a: 4 });
  });
});

describe("raceTimeout", () => {
  it("returns the value when it is in time", async () => {
    expect(await raceTimeout(Promise.resolve(7), 50)).toBe(7);
  });
  it("returns null when it is late", async () => {
    expect(await raceTimeout(new Promise(() => {}), 10)).toBeNull();
  });
});

describe("hooks", () => {
  it("calls every listener, survives a throwing one, and unsubscribes", () => {
    const a = vi.fn();
    const off = onIntroHook("skip", a);
    const off2 = onIntroHook("skip", () => {
      throw new Error("x");
    });
    const b = vi.fn();
    const off3 = onIntroHook("skip", b);
    emitIntroHook("skip");
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([1, 1]);
    off();
    off2();
    off3();
    emitIntroHook("skip");
    expect(a).toHaveBeenCalledOnce();
  });
});

describe("camera", () => {
  it("centres the wheel on screen when the camera var matches the rest offset", () => {
    const d = 400;
    const vw = 1280;
    const base = wheelCenter({ d, vh: 800, dx: vw / 2 + 0.12 * d, dy: 0, k: 1, compact: false });
    expect(base.cx).toBeCloseTo(vw / 2, 6);
    expect(base.cy).toBe(400);
    expect(base.unit).toBeCloseTo(4, 6);
  });
  it("matches the resting left position with no camera offset, and scales units by k and compact", () => {
    expect(wheelCenter({ d: 400, vh: 800, dx: 0, dy: 0, k: 1, compact: false }).cx).toBeCloseTo(-48, 6);
    expect(wheelCenter({ d: 400, vh: 800, dx: 0, dy: 20, k: 1.5, compact: true })).toEqual({ cx: 51 - 100, cy: 420, unit: 3 });
  });
  it("reads numbers from inline custom properties", () => {
    const style = { getPropertyValue: (name: string) => ({ "--a": "12.5px", "--b": "1.25", "--c": "" })[name] ?? "" } as CSSStyleDeclaration;
    expect(readVar(style, "--a", 0)).toBe(12.5);
    expect(readVar(style, "--b", 0)).toBe(1.25);
    expect(readVar(style, "--c", 9)).toBe(9);
    expect(readVar(style, "--none", 3)).toBe(3);
  });
});

describe("boot cover", () => {
  function run(opts: { search?: string; hash?: string; seen?: boolean; reduced?: boolean; saveData?: boolean; throws?: boolean }) {
    const attrs: Record<string, string> = {};
    const win = {
      location: { search: opts.search ?? "", hash: opts.hash ?? "" },
      sessionStorage: {
        getItem: (key: string) => {
          if (opts.throws) throw new Error("blocked");
          return opts.seen && key === INTRO_STORAGE_KEY ? "1" : null;
        },
      },
      matchMedia: () => ({ matches: opts.reduced === true }),
      navigator: { connection: { saveData: opts.saveData === true } },
      document: { documentElement: { setAttribute: (name: string, value: string) => void (attrs[name] = value) } },
    };
    new Function("location", "sessionStorage", "matchMedia", "navigator", "document", BOOT_SCRIPT)(win.location, win.sessionStorage, win.matchMedia, win.navigator, win.document);
    return attrs;
  }
  it("covers for ?intro=on and ?intro=debug on a first visit", () => {
    expect(run({ search: "?intro=on" })).toEqual({ "data-intro": "boot" });
    expect(run({ search: "?a=1&intro=debug" })).toEqual({ "data-intro": "boot" });
  });
  it("does not cover when the intro will not play", () => {
    expect(run({})).toEqual({});
    expect(run({ search: "?intro=off" })).toEqual({});
    expect(run({ search: "?intro=on", hash: "#events" })).toEqual({});
    expect(run({ search: "?intro=on", seen: true })).toEqual({});
    expect(run({ search: "?intro=on", reduced: true })).toEqual({});
    expect(run({ search: "?intro=on", saveData: true })).toEqual({});
  });
  it("treats a bare # as no deep link, like decideIntro", () => {
    expect(run({ search: "?intro=on", hash: "#" })).toEqual({ "data-intro": "boot" });
  });
  it("never throws when storage is blocked", () => {
    expect(() => run({ search: "?intro=on", throws: true })).not.toThrow();
  });
  it("ships a tiny inline style that only touches the cover and the scroll lock", () => {
    expect(BOOT_CSS.length).toBeLessThan(400);
    expect(BOOT_CSS).toContain('html[data-intro="boot"]::before');
    expect(BOOT_CSS).toContain("position:fixed");
  });
});
