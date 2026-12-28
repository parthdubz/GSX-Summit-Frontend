import gsap from "gsap";
import { onIntroClear } from "../explode";
import { registry } from "../registry";
import { TOTAL } from "../tuning";

const frames = () => Array.from(document.querySelectorAll<HTMLElement>("main [data-wheel-frame]"));

// Gives the wheel's frames back their own rotation. Also called by the runtime's final cleanup by name: React strict mode empties the onIntroClear set at mount.
export function resetImpactSpin() {
  if (typeof document === "undefined") return;
  frames().forEach((el) => el.style.removeProperty("rotate"));
}

// One tween carries the timeline's seconds into the landing layer (sparks, gaps, seams, dust, rings) and turns the wheel a hair with each attachment. Both are pure functions of that number, so seeking agrees with playing.
export function addImpactBeats(tl: gsap.core.Timeline) {
  const clock = { t: 0 };
  let written = "";
  onIntroClear(() => {
    written = "";
    resetImpactSpin();
  });
  const apply = () => {
    const layer = registry.impact;
    if (!layer) return;
    layer.setTime(clock.t);
    // The frames already turn with --intro-rot; the shift is added on top, written inline so the stylesheet is untouched.
    const deg = Math.round(layer.spin * 200) / 200;
    const text = deg === 0 ? "" : `calc(var(--intro-rot, 0deg) + ${deg}deg)`;
    if (text === written) return;
    written = text;
    frames().forEach((el) => (text ? el.style.setProperty("rotate", text) : el.style.removeProperty("rotate")));
  };
  tl.to(clock, { t: TOTAL, duration: TOTAL, ease: "none", onUpdate: apply }, 0);
}
