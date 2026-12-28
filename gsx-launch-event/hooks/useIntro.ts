import { useCallback, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { isDebugSearch } from "@/lib/intro/debugFlag";
import { flushSync } from "react-dom";
import { track } from "@/lib/analytics";
import type { IntroStageProps } from "@/components/intro/IntroStage";
import { afterPaint, setIntroAttr } from "@/lib/intro/boot";
import { decideIntro, markSeen, readIntroEnv, type IntroMode } from "@/lib/intro/introState";
import { nextPhase, raceTimeout, type IntroPhase } from "@/lib/intro/lifecycle";
import { loadIntro } from "@/lib/intro/loader";
import { introStartTier, quality, readQualityHints } from "@/lib/intro/quality";
import type { EndReason, IntroRuntime } from "@/lib/intro/runtime";
import { announce, focusWheel } from "@/lib/intro/handoff";
import { TUNING } from "@/lib/intro/tuning";

export type { IntroPhase };

// Dev compiles the chunk on first request, which can take seconds; the 1.2 s budget is a production rule.
const CHUNK_TIMEOUT_MS = process.env.NODE_ENV === "production" ? TUNING.chunkTimeoutMs : TUNING.chunkTimeoutMs * 10;

export function useIntro() {
  const [phase, setPhase] = useState<IntroPhase>("boot");
  const [mode, setMode] = useState<IntroMode>("skip");
  const [Stage, setStage] = useState<ComponentType<IntroStageProps> | null>(null);
  const progress = useRef(0);
  const runtimeRef = useRef<IntroRuntime | null>(null);

  // Before first paint: on a client navigation nothing of the live page shows between render and the decision.
  useLayoutEffect(() => {
    const decided = decideIntro(readIntroEnv());
    setMode(decided);
    if (decided === "skip") {
      setIntroAttr(null);
      setPhase((current) => nextPhase(current, "skip"));
      return;
    }

    const debug = isDebugSearch(window.location.search);
    let cancelled = false;
    let done = false;
    let stopPaint = () => {};
    let startedAt = 0;
    const stopAnnounce = announce();
    quality.reset(introStartTier(window.location.search, readQualityHints()), new URLSearchParams(window.location.search).has("full"));
    // The head script already covers a first load; this covers client navigation.
    if (decided !== "fade") setIntroAttr("boot");

    const live = (reason: EndReason | "timeout") => {
      if (done) return;
      done = true;
      // Phase first, then undo the vars: the wheel is already at rest, so nothing visible changes between the two.
      flushSync(() => setPhase((current) => nextPhase(current, "end")));
      runtimeRef.current?.dispose();
      runtimeRef.current = null;
      setIntroAttr(null);
      if (reason !== "fallback" && reason !== "timeout") markSeen();
      const ms = startedAt ? Math.round(performance.now() - startedAt) : 0;
      track({ name: reason === "skip" ? "intro_skip" : reason === "fallback" || reason === "timeout" ? "intro_fallback" : "intro_complete", mode: decided, ms });
      // A finished intro lands on the wheel; a skipped one lands on the content, as before. Only a finished one speaks.
      requestAnimationFrame(() => (reason === "complete" ? focusWheel() : document.getElementById("content")?.focus({ preventScroll: true })));
      if (reason === "complete") stopAnnounce.say("Intro finished");
    };

    raceTimeout(loadIntro(), CHUNK_TIMEOUT_MS)
      .then((loaded) => {
        if (cancelled) return;
        if (!loaded) return live("timeout");
        const runtime = loaded.createIntroRuntime({ mode: decided, debug, progress, onEnd: live });
        runtimeRef.current = runtime;
        startedAt = performance.now();
        track({ name: "intro_start", mode: decided, ms: 0 });
        setStage(() => loaded.IntroStage);
        setPhase((current) => nextPhase(current, "play"));
        stopPaint = afterPaint(() => {
          if (cancelled) return;
          setIntroAttr("play");
          runtime.start();
        });
      })
      .catch(() => {
        if (!cancelled) live("fallback");
      });

    return () => {
      cancelled = true;
      done = true;
      stopPaint();
      stopAnnounce.dispose();
      runtimeRef.current?.dispose();
      runtimeRef.current = null;
      setIntroAttr(null);
    };
  }, []);

  const skip = useCallback(() => runtimeRef.current?.skip(), []);

  // The short cut plays the full intro's look, so the page's CSS keys on "full" for both.
  const look = mode === "short" ? "full" : mode;
  return { phase, mode, look, Stage, skip, progress, interactive: phase === "live" };
}
