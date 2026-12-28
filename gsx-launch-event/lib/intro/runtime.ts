import gsap from "gsap";
import { startClock } from "./clock";
import { beatsFor } from "./beats";
import { resetBrackets } from "./beats/finale";
import { resetImpactSpin } from "./beats/impact";
import { INTRO_VARS_TTL } from "./beats/reveal";
import { cameraBase, clearIntroVars, setVars } from "./explode";
import { markSeen } from "./introState";
import { createCleanup, createWatchdog, emitIntroHook, isOwnFault, isSkipKey, stepGate } from "./lifecycle";
import { quality } from "./quality";
import { snapToRest } from "./skip";
import { buildIntroTimeline, leadFor, rateFor, type TimelineMode } from "./timeline";
import { TUNING } from "./tuning";

export type EndReason = "skip" | "complete" | "watchdog" | "fallback";

export interface RuntimeOptions {
  mode: TimelineMode;
  debug: boolean;
  progress: { current: number };
  onEnd: (reason: EndReason) => void;
}

// Variables the intro owns on <main>; clearIntroVars covers the camera and heat ones, these are the foundation's.
const FOUNDATION_VARS = ["--intro-ready", "--intro-reveal", "--intro-veil", ...INTRO_VARS_TTL];

// Everything that runs while the intro plays: clock, timeline, one ticker, a few listeners. dispose() is the only way out and is safe to call twice.
export function createIntroRuntime(options: RuntimeOptions) {
  const { mode, debug, progress, onEnd } = options;
  const cleanup = createCleanup();
  let ended = false;
  let started = false;

  cleanup.add(startClock());
  // Listening from creation, not from the stage's mount, so no key press between the first commit and the first effect is lost.
  const onKey = (event: KeyboardEvent) => {
    if (isSkipKey(event.key)) end("skip");
  };
  window.addEventListener("keydown", onKey);
  cleanup.add(() => window.removeEventListener("keydown", onKey));
  const timeline = buildIntroTimeline({
    mode,
    beats: beatsFor(mode),
    onProgress: (value) => {
      progress.current = value;
    },
    onLabel: (label) => {
      if (label === "reveal") markSeen();
    },
    onComplete: () => end("complete"),
  });
  cleanup.add(() => timeline.kill());

  function end(reason: EndReason) {
    if (ended) return;
    ended = true;
    if (reason === "skip") emitIntroHook("skip");
    if (reason === "skip" && mode !== "fade" && started) {
      timeline.pause();
      cleanup.add(snapToRest(TUNING.skipSnapMs / 1000, () => onEnd(reason)));
    } else onEnd(reason);
  }

  function start() {
    if (started || ended) return;
    started = true;

    const watchdog = createWatchdog();
    const pinned = new URLSearchParams(window.location.search).has("full");
    let waited = 0;
    let seeded = false;
    let gated = mode === "fade";
    const tick = (_time: number, deltaMs: number) => {
      // The debug scrubber seeks by hand, so its frame times say nothing about playback: the tier must not drop under a loaded machine or a test run.
      // ?full pins the tier too, so a slow machine still shows the whole debris cloud when it is asked for.
      if (!debug && !pinned) quality.frame(deltaMs);
      if (!debug && watchdog.tick(deltaMs)) return end("watchdog");
      if (gated) return;
      waited += deltaMs;
      const measurable = cameraBase() !== null;
      if (debug && measurable && !seeded) {
        seeded = true;
        timeline.seek(0.0001, false);
      }
      const state = stepGate({ measurable, started: debug ? seeded : timeline.time() > 0, waitedMs: waited });
      if (state === "ready") {
        gated = true;
        setVars({ "--intro-ready": 1 });
      } else if (state === "fail") end("fallback");
    };
    gsap.ticker.add(tick);
    cleanup.add(() => gsap.ticker.remove(tick));

    const onVisibility = () => {
      if (document.hidden) {
        timeline.pause();
        emitIntroHook("hidden");
      } else {
        if (!debug && !ended) timeline.play();
        emitIntroHook("visible");
      }
    };
    let remeasureFrame = 0;
    const onResize = () => {
      cancelAnimationFrame(remeasureFrame);
      remeasureFrame = requestAnimationFrame(() => emitIntroHook("remeasure"));
    };
    // A page restored from the back/forward cache never replays the intro.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) end("skip");
    };
    // Item 972: if a frame function throws, end in the fallback so a bug can never hold the page back. Not in debug, where the error should stay visible.
    const onFault = (event: ErrorEvent) => {
      if (!debug && isOwnFault(event, window.location.origin)) end("fallback");
    };
    window.addEventListener("error", onFault);
    cleanup.add(() => window.removeEventListener("error", onFault));
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    window.addEventListener("pageshow", onPageShow);
    cleanup.add(() => {
      cancelAnimationFrame(remeasureFrame);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      window.removeEventListener("pageshow", onPageShow);
    });

    if (debug) {
      // Debug seconds are authoring seconds (0 to TOTAL), whatever the real length is.
      // Second 0 is the end of the opening, so seconds from -PRELUDE_S to 0 show the point, the spin and the blast.
      const speed = rateFor(mode);
      const lead = leadFor(mode);
      // A seek that lands before the first frame counts as the seed: otherwise the first frame's own seed to 0.0001 would undo it.
      const api = { seek: (t: number) => void ((seeded = true), timeline.seek((t + lead) * speed, false)), time: () => timeline.time() / speed - lead };
      // Item 942: the prop catalogue, its own lazy chunk and only on a debug page that asks for it.
      if (new URLSearchParams(window.location.search).has("catalogue")) {
        let gone = false;
        let unmount = () => {};
        void import("./debugCatalogue").then((m) => {
          if (!gone) unmount = m.mountCatalogue();
        });
        cleanup.add(() => {
          gone = true;
          unmount();
        });
      }
      (window as unknown as { __intro?: unknown }).__intro = api;
      cleanup.add(() => delete (window as unknown as { __intro?: unknown }).__intro);
    } else timeline.play();
  }

  cleanup.add(() => {
    clearIntroVars();
    const page = document.querySelector<HTMLElement>("main");
    FOUNDATION_VARS.forEach((name) => page?.style.removeProperty(name));
    resetBrackets();
    resetImpactSpin();
  });

  return {
    start,
    skip: () => end("skip"),
    dispose: () => cleanup.run(),
  };
}

export type IntroRuntime = ReturnType<typeof createIntroRuntime>;
