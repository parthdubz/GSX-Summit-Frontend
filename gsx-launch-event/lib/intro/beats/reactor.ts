import gsap from "gsap";
import { setVars } from "../explode";
import { heatAt, parseAccent, setHeat, type Rgb } from "../heat";
import { registry } from "../registry";
import { TOTAL } from "../tuning";

// Heat milestones: ignite 0.05, implode 0.1 to 0.45, overcharge 0.45 to 0.95, the pulse 1.0, then it cools.
export const HEAT_KEYS = [
  { at: 0, to: 0.05, duration: 1 },
  { at: 1, to: 0.1, duration: 0.05 },
  { at: 1.05, to: 0.45, duration: 1.25 },
  { at: 2.3, to: 0.95, duration: 0.9 },
  { at: 3.2, to: 1, duration: 0.05 },
  { at: 3.25, to: 0.25, duration: 0.6 },
] as const;

export const glowFor = (heat: number) => Math.min(1, 0.12 + heat * 0.95);

// Drives one number, the heat, and everything that glows follows it: the wheel's core, the field lines and the debris. It ends on the active section's accent.
export function addReactorBeats(tl: gsap.core.Timeline) {
  const clock = { t: 0 };
  let accent: Rgb | null = null;
  const apply = () => {
    const page = document.querySelector<HTMLElement>("main");
    if (!page) return;
    accent ??= parseAccent(getComputedStyle(page).getPropertyValue("--color-violet-300"));
    const heat = heatAt(clock.t, HEAT_KEYS);
    setHeat(page, heat, accent);
    setVars({ "--intro-glow": glowFor(heat).toFixed(3) });
    registry.lines?.setCharge(heat);
    registry.lines?.setHeat(heat);
    registry.debris?.setHeat(heat);
  };
  tl.to(clock, { t: TOTAL, duration: TOTAL, ease: "none", onUpdate: apply }, 0);
  tl.call(() => registry.lines?.setPolarity(-1), [], 3.2);
}
