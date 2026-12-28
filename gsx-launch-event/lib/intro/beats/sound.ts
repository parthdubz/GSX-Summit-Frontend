import gsap from "gsap";
import { beginSession, bed, cue, endSession, idleMs, isLive, sync, touch } from "../audio/controller";
import { tierCue } from "../audio/debrisSound";
import { bedAt, CUES, cursorAt, dueCues, gateBed, isJump, panFor, type Cue } from "../audio/schedule";
import { quality } from "../quality";
import { onIntroHook } from "../lifecycle";
import { FLY_END_S, wheelCentreAt } from "../reveal";
import { SND, TOTAL } from "../tuning";

const FADE_CUES: readonly Cue[] = [{ t: 0.05, name: "chime", gain: 0.6, arg: 880 }];
// A frame that never comes means the intro was torn down without telling us (fallback, watchdog, navigation).
const STALE_MS = 1500;
// Before the timeline has moved at all (waiting for the wheel to be measured, a slow first compile) it gets longer.
const WAIT_MS = 15000;

// One tween carries the timeline's seconds into the sound: cues fire 20 ms ahead on the audio clock, the continuous layers are re-pinned every frame from a pure function, and a seek re-syncs without replaying anything. `rate` is authoring seconds per real second.
export function addSoundBeats(tl: gsap.core.Timeline, rate = 1, fade = false) {
  // Built in node (tests) or without audio at all: nothing to do.
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const cues = fade ? FADE_CUES : CUES;
  const k = rate < 1 ? 1 : 1 / rate;
  const clock = { t: 0 };
  const debug = new URLSearchParams(window.location.search).get("intro") === "debug";
  let cursor = 0;
  let previous = 0;
  let wasLive = false;
  let finished = false;
  let wheel: { d: number; compact: boolean } | null = null;

  const panAt = (t: number) => {
    if (t < SND.whooshFromS || t > FLY_END_S + 0.3) return 0;
    if (!wheel) {
      const mech = document.querySelector<HTMLElement>('[data-testid="wheel-mech"]');
      if (!mech) return 0;
      wheel = { d: mech.offsetWidth, compact: mech.closest<HTMLElement>("[data-wheel-frame]")?.dataset.paused === "true" };
    }
    const vw = window.innerWidth;
    return panFor(wheelCentreAt(t, wheel.d, wheel.compact, vw, window.innerHeight).x, vw);
  };

  const stop = (reason: "skip" | "complete" | "stop") => {
    if (finished) return;
    finished = true;
    gsap.ticker.remove(watch);
    unhook();
    endSession(reason);
  };

  beginSession();
  touch();
  const unhook = onIntroHook("skip", () => stop("skip"));
  let seen = tl.time();
  let started = false;
  const watch = () => {
    // The inner timeline's own clock counts as a sign of life, so an opening that plays before this beat's first frame is not mistaken for a dead timeline.
    if (tl.time() !== seen) {
      seen = tl.time();
      started = true;
      touch();
    }
    if (!document.hidden && idleMs() > (started ? STALE_MS : WAIT_MS)) stop("stop");
  };
  if (!debug) gsap.ticker.add(watch);

  const apply = () => {
    if (finished) return;
    const t = clock.t;
    touch();
    if (!isLive()) {
      wasLive = false;
      previous = t;
      cursor = cursorAt(cues, t);
      return;
    }
    if (!wasLive || isJump(previous, t)) {
      wasLive = true;
      sync(rate);
      cursor = cursorAt(cues, t);
    } else {
      const { from, to } = dueCues(cues, cursor, t, SND.lookaheadS * rate);
      const tier = quality.tier();
      for (let i = from; i < to; i++) {
        // The debris voices thin out by tier: full plays them all, lite drops the scrape and tinks, minimal is the single clack of before.
        const c = tierCue(cues[i], tier);
        if (c) cue(c.name, c.t, t, c.gain, c.arg, k, c.pan ?? panAt(c.t), c.m, c.lp);
      }
      cursor = to;
    }
    previous = t;
    bed(gateBed(bedAt(t), quality.tier()), panAt(t));
    if (t >= TOTAL - 0.001) stop("complete");
  };
  tl.to(clock, { t: fade ? 0.4 : TOTAL, duration: fade ? 0.4 : TOTAL, ease: "none", onUpdate: apply }, 0);
  if (fade) tl.call(() => stop("complete"), [], 0.4);
}
