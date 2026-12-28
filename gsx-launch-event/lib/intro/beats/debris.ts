import gsap from "gsap";
import { onIntroClear } from "../explode";
import { phaseAt, phaseTable } from "../fieldLines";
import { heatAt } from "../heat";
import { registry } from "../registry";
import { TOTAL } from "../tuning";
import { HEAT_KEYS } from "./reactor";

// Custom properties this beat writes on <main>: the wheel's recoil when a fragment sticks, in CSS pixels.
export const INTRO_VARS_DEBRIS = ["--debris-rx", "--debris-ry"] as const;

const page = () => document.querySelector<HTMLElement>("main");

// One tween carries the timeline's seconds into the effects compositor; shards, field-line heads, dust, arcs and the pulse effects are all functions of that number, so seeking agrees with playing. The same tween writes the wheel's recoil, a pure function of the same time.
export function addDebrisBeats(tl: gsap.core.Timeline) {
  const clock = { t: 0 };
  const table = phaseTable((t) => heatAt(t, HEAT_KEYS), TOTAL);
  const written = new Map<string, string>();
  const put = (name: string, value: number) => {
    const el = page();
    if (!el) return;
    const text = Math.abs(value) < 0.01 ? "" : `${value.toFixed(2)}px`;
    if (written.get(name) === text) return;
    written.set(name, text);
    if (text) el.style.setProperty(name, text);
    else el.style.removeProperty(name);
  };
  onIntroClear(() => {
    INTRO_VARS_DEBRIS.forEach((name) => page()?.style.removeProperty(name));
    written.clear();
  });
  const apply = () => {
    const fx = registry.fx;
    if (!fx) return;
    fx.setHeat(heatAt(clock.t, HEAT_KEYS));
    fx.setTime(clock.t, phaseAt(table, clock.t));
    const recoil = fx.debris.recoil;
    put("--debris-rx", recoil.x);
    put("--debris-ry", recoil.y);
  };
  tl.to(clock, { t: TOTAL, duration: TOTAL, ease: "none", onUpdate: apply }, 0);
}
