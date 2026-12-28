import { useEffect, useState, useSyncExternalStore } from "react";
import { getPreference, subscribePreference } from "@/lib/perfMode";

export type PerfTier = "full" | "lite" | "minimal";

type NavigatorHints = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };

const SAMPLE_DELAY_MS = 4500;
const SETTLE_MS = 2500;
const SAMPLE_FRAMES = 45;
// Average frame time above these means roughly under 22 fps (drop to lite) or under 15 fps (drop to minimal).
const LITE_FRAME_MS = 45;
const MINIMAL_FRAME_MS = 66;

function weakDevice(): boolean {
  const nav = navigator as NavigatorHints;
  return (nav.hardwareConcurrency ?? 8) < 4 || (nav.deviceMemory ?? 8) <= 4 || nav.connection?.saveData === true;
}

// Average frame time over the next frames; null if cancelled. A hidden tab pauses the count instead of skewing it.
function sampleFrameTime(isCancelled: () => boolean): Promise<number | null> {
  return new Promise((resolve) => {
    let frames = 0;
    let total = 0;
    let last = 0;
    const step = (now: number) => {
      if (isCancelled()) return resolve(null);
      if (document.hidden) last = 0;
      else if (last) {
        total += now - last;
        frames += 1;
      }
      last = now;
      if (frames >= SAMPLE_FRAMES) return resolve(total / frames);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

// Auto: starts from the device's hints, then only ever steps down (full, lite, minimal) when real frames come in slow.
// A saved override from the command palette wins over all of it.
export function usePerformanceMode(): PerfTier {
  const preference = useSyncExternalStore(subscribePreference, getPreference, () => "auto" as const);
  const [auto, setAuto] = useState<PerfTier>("full");

  useEffect(() => {
    if (preference !== "auto") return;
    let cancelled = false;
    let tier: PerfTier = weakDevice() ? "lite" : "full";
    setAuto(tier);
    // The debug scrubber holds still or jumps about by hand, so its frame times say nothing about the machine: keep the starting tier.
    const params = new URLSearchParams(window.location.search);
    if (params.get("intro") === "debug" || params.has("full")) return;

    void (async () => {
      await wait(SAMPLE_DELAY_MS);
      while (!cancelled && tier !== "minimal") {
        const average = await sampleFrameTime(() => cancelled);
        if (average === null || average <= (tier === "full" ? LITE_FRAME_MS : MINIMAL_FRAME_MS)) return;
        tier = tier === "full" ? "lite" : "minimal";
        setAuto(tier);
        await wait(SETTLE_MS);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [preference]);

  return preference === "auto" ? auto : preference;
}
