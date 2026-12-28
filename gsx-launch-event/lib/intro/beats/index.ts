import gsap from "gsap";
import { DURATIONS, type TimelineMode } from "../timeline";
import { PRELUDE_S, TOTAL } from "../tuning";
import { addBlastFxBeats } from "./blastFx";
import { addChargeBeats } from "./charge";
import { addFinaleBeats } from "./finale";
import { addOpeningFxBeats } from "./openingFx";
import { addPreludeBeats } from "./prelude";
import { addPreludeSound } from "./preludeSound";
import { addDebrisBeats } from "./debris";
import { addSwarmBeats } from "./swarm";
import { addImpactBeats } from "./impact";
import { addHitBeats } from "./hit";
import { addPulseBeats } from "./pulse";
import { addSoundBeats } from "./sound";
import { addReactorBeats } from "./reactor";
import { addFadeBeats, addRevealBeats } from "./reveal";
import { addTitleBeats } from "./title";
import { addWheelBeats } from "./wheel";

// Acts of the full intro that survive in the short cut: the wheel, its heat and pulse, the handoff and the title. Debris, field lines and the hit-stop stay out.
function addShortActs(tl: gsap.core.Timeline) {
  addWheelBeats(tl);
  addReactorBeats(tl);
  addRevealBeats(tl);
  addPulseBeats(tl);
  addTitleBeats(tl);
}

export function beatsFor(mode: TimelineMode) {
  return (tl: gsap.core.Timeline) => {
    if (mode === "full") {
      // Written in authoring seconds and slowed to the real length by the nested timeline's speed, like the short cut.
      // `inner` holds the opening (point, spin, blast) for PRELUDE_S authoring seconds, then `main`, whose own time zero is the old first frame.
      const inner = gsap.timeline({ paused: false });
      const main = gsap.timeline({ paused: false });
      addWheelBeats(main);
      addReactorBeats(main);
      addDebrisBeats(main);
      addSwarmBeats(main);
      addImpactBeats(main);
      addRevealBeats(main);
      addHitBeats(main);
      addPulseBeats(main);
      addTitleBeats(main);
      const rate = (TOTAL + PRELUDE_S) / DURATIONS.full;
      addSoundBeats(main, rate);
      addPreludeSound(inner, rate);
      inner.add(main, PRELUDE_S);
      addPreludeBeats(inner);
      addOpeningFxBeats(inner);
      addBlastFxBeats(inner);
      addChargeBeats(main);
      addFinaleBeats(main);
      inner.timeScale(rate);
      tl.add(inner, 0);
    } else if (mode === "short") {
      // The same acts, written in full-timeline seconds, played inside a timeline whose speed squeezes them into the short duration; the order and the labels' proportions never change.
      const inner = gsap.timeline({ paused: false });
      addShortActs(inner);
      addSoundBeats(inner, TOTAL / DURATIONS.short);
      inner.timeScale(TOTAL / DURATIONS.short);
      tl.add(inner, 0);
    } else {
      addFadeBeats(tl, DURATIONS[mode]);
      addSoundBeats(tl, 1, true);
    }
  };
}
