import gsap from "gsap";
import { cue, isLive, prelude, sync, touch } from "../audio/controller";
import { PRELUDE_CUES, preludeBedAt } from "../audio/preludeSchedule";
import { cursorAt, dueCues, isJump } from "../audio/schedule";
import { PRELUDE_S, SND } from "../tuning";

// The opening's sound. `tl` is the inner timeline and times are authoring seconds from its start (u, 0 to PRELUDE_S). It never owns the sound session (the main sound beat does); it only plays into it, and stays silent unless sound is on and the context is running.
export function addPreludeSound(tl: gsap.core.Timeline, rate: number) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const clock = { t: 0 };
  let cursor = 0;
  let previous = 0;
  let wasLive = false;

  const apply = () => {
    const u = clock.t;
    touch();
    if (!isLive()) {
      wasLive = false;
      previous = u;
      cursor = cursorAt(PRELUDE_CUES, u);
      return;
    }
    if (!wasLive || isJump(previous, u)) {
      wasLive = true;
      sync(rate);
      cursor = cursorAt(PRELUDE_CUES, u);
    } else {
      const { from, to } = dueCues(PRELUDE_CUES, cursor, u, SND.lookaheadS * rate);
      for (let i = from; i < to; i++) cue(PRELUDE_CUES[i].name, PRELUDE_CUES[i].t, u, PRELUDE_CUES[i].gain, PRELUDE_CUES[i].arg, 1, 0);
      cursor = to;
    }
    previous = u;
    prelude(preludeBedAt(u));
  };
  tl.to(clock, { t: PRELUDE_S, duration: PRELUDE_S, ease: "none", onUpdate: apply }, 0);
}
