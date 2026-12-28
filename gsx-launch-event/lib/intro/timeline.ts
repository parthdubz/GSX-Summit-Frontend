import gsap from "gsap";
import { INTRO_SECONDS, LABELS, PRELUDE_S, TOTAL, TUNING } from "./tuning";

export { LABELS, TOTAL };

export type IntroLabel = keyof typeof LABELS;
export type TimelineMode = "full" | "short" | "fade";

export const DURATIONS: Record<TimelineMode, number> = { full: INTRO_SECONDS, short: TUNING.shortSeconds, fade: TUNING.fadeSeconds };

export interface IntroCtx {
  mode: TimelineMode;
  onProgress: (progress: number) => void;
  onLabel: (label: IntroLabel) => void;
  onComplete: () => void;
  beats?: (tl: gsap.core.Timeline) => void;
}

// Authoring seconds that play before the labels' second 0: only the full cut has the opening.
export const leadFor = (mode: TimelineMode) => (mode === "full" ? PRELUDE_S : 0);
// Real seconds per authoring second.
export const rateFor = (mode: TimelineMode) => DURATIONS[mode] / (TOTAL + leadFor(mode));

export function labelTimes(mode: TimelineMode): Record<IntroLabel, number> {
  const k = rateFor(mode);
  const lead = leadFor(mode);
  return Object.fromEntries(Object.entries(LABELS).map(([name, at]) => [name, (at + lead) * k])) as Record<IntroLabel, number>;
}

// Every act hangs off this one timeline; the shorter modes squeeze the same labels, so the order never changes.
export function buildIntroTimeline(ctx: IntroCtx) {
  const times = labelTimes(ctx.mode);
  const tl = gsap.timeline({
    paused: true,
    onUpdate: () => ctx.onProgress(tl.progress()),
    onComplete: ctx.onComplete,
  });
  tl.to({}, { duration: DURATIONS[ctx.mode] });
  (Object.keys(times) as IntroLabel[]).forEach((label) => {
    tl.addLabel(label, times[label]);
    tl.call(ctx.onLabel, [label], times[label]);
  });
  ctx.beats?.(tl);
  return tl;
}
