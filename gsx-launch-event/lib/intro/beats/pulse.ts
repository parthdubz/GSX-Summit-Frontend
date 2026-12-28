import gsap from "gsap";
import { track } from "../camera";
import { INTRO_VARS_FX } from "../fxVars";
import { heatAt } from "../heat";
import { crackFlash, backlightAt, exhaleGlow, pipePulse, rivetPop, splitPx } from "../pulse";
import { onIntroClear } from "../explode";
import { quality } from "../quality";
import { registry } from "../registry";
import { TOTAL } from "../tuning";
import { glowFor, HEAT_KEYS } from "./reactor";

const page = () => document.querySelector<HTMLElement>("main");

// The pulse's CSS-driven hits: the core's exhale, the pipe's outward breath, all 12 cracks, rivets popping white, the red/cyan split on the wheel, the glow nudged by absorptions, and the backlight that fades only after the fly starts. Each is a pure function of the timeline's seconds; a variable is written only when it moved and removed when it is back at rest.
export function addPulseBeats(tl: gsap.core.Timeline) {
  const clock = { t: 0 };
  const written = new Map<string, string>();
  let attrs = new Set<string>();

  const put = (name: string, value: number | null, digits = 3) => {
    const el = page();
    if (!el) return;
    const text = value === null ? "" : value.toFixed(digits);
    if (written.get(name) === text) return;
    written.set(name, text);
    if (value === null) el.style.removeProperty(name);
    else el.style.setProperty(name, text);
  };
  const flag = (name: string, on: boolean) => {
    const el = page();
    if (!el || attrs.has(name) === on) return;
    if (on) {
      el.setAttribute(name, "");
      attrs.add(name);
    } else {
      el.removeAttribute(name);
      attrs.delete(name);
    }
  };
  onIntroClear(() => {
    const el = page();
    INTRO_VARS_FX.forEach((name) => el?.style.removeProperty(name));
    attrs.forEach((name) => el?.removeAttribute(name));
    attrs = new Set();
    written.clear();
  });

  const apply = () => {
    const t = clock.t;
    const heat = heatAt(t, HEAT_KEYS);
    const base = Math.min(1, glowFor(heat) + track(t).bump);
    const exhale = exhaleGlow(t, base);
    put("--fx-glow", exhale);
    const nudge = registry.fx?.nudge ?? 0;
    put("--fx-nudge", nudge > 0.0005 ? nudge : null, 4);

    const pipe = pipePulse(t);
    put("--fx-pipe", pipe > 0.001 ? pipe : null);
    const crack = crackFlash(t);
    put("--fx-crack", crack > 0.001 ? crack : null);
    flag("data-fx-crack", crack > 0.001);
    const pop = rivetPop(t);
    put("--fx-pop", pop > 0.001 ? pop : null);
    flag("data-fx-pop", pop > 0.001);
    const split = splitPx(t, quality.tier() === "full");
    put("--fx-split", split > 0.01 ? split : null, 2);
    flag("data-fx-split", split > 0.01);

    const back = registry.backlight;
    if (back) {
      const a = backlightAt(t);
      const text = a.toFixed(3);
      if (back.dataset.fxA !== text) {
        back.dataset.fxA = text;
        back.style.opacity = text;
      }
    }
  };
  tl.to(clock, { t: TOTAL, duration: TOTAL, ease: "none", onUpdate: apply }, 0);
}
