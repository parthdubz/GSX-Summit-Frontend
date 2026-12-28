import gsap from "gsap";
import { explodeScale, pose, track } from "../camera";
import { cameraBase, onIntroClear, setAssemble, setCrack, setLeds, setVars, lastLanding } from "../explode";
import { chargeBeat } from "../charge";
import { coreCharge } from "../heat";
import { onIntroHook } from "../lifecycle";
import { quality, tierValue } from "../quality";
import { registry } from "../registry";
import { CORE, TOTAL } from "../tuning";

// Core brightness steps: plates 20%, rails 40%, teeth 70%, fully lit when the pull ends.
const pullAt = (fraction: number) => CORE.pullStartS + CORE.pullSeconds * (fraction + CORE.settleFraction);
export const CHARGE_STOPS = [
  { at: pullAt(lastLanding("plate")), level: 0.2 },
  { at: pullAt(lastLanding("rail")), level: 0.4 },
  { at: pullAt(lastLanding("tooth")), level: 0.7 },
  { at: CORE.pullStartS + CORE.pullSeconds, level: 1 },
] as const;

// The real wheel, centred and big: blown apart and frozen, then pulled back together, charged, and sent home to the left. One tween carries the time; every value is a function of it, so scrubbing and playing agree.
export function addWheelBeats(tl: gsap.core.Timeline) {
  const clock = { t: 0 };
  let base: ReturnType<typeof cameraBase> = null;
  let tier = "";
  let frames: HTMLElement[] | null = null;
  let crack = false;
  onIntroClear(onIntroHook("remeasure", () => (base = null)));

  const apply = () => {
    const t = clock.t;
    const page = document.querySelector<HTMLElement>("main");
    if (!page) return;
    if (!base) {
      base = cameraBase();
      page.style.setProperty("--ex-k", explodeScale(window.innerWidth, window.innerHeight).toFixed(3));
    }
    if (!frames) {
      frames = Array.from(page.querySelectorAll<HTMLElement>("[data-wheel-frame]"));
      frames.forEach((el) => (el.style.willChange = "translate, scale, rotate"));
    }
    const now = quality.tier();
    if (now !== tier) {
      tier = now;
      page.dataset.introTier = now;
    }
    const tr = track(t);
    const strength = tierValue("cameraShake", now) ? (now === "full" ? 1 : 0.4) : 0;
    setAssemble(tr.pull, t);
    setLeds(t);
    const wantCrack = t >= 3.2;
    if (wantCrack !== crack) {
      crack = wantCrack;
      setCrack(crack);
    }
    setVars({
      "--intro-decor": tr.decor.toFixed(3),
      "--intro-ui": tr.ui.toFixed(3),
      "--intro-bump": tr.bump.toFixed(3),
      "--intro-rip": tr.ripple.toFixed(3),
      "--intro-core": coreCharge(t, CHARGE_STOPS).toFixed(3),
      "--intro-beat": chargeBeat(t).toFixed(4),
      "--intro-crack": tr.crack.toFixed(3),
      "--intro-streak": tr.streak.toFixed(3),
      "--intro-streak-a": tr.streakAlpha.toFixed(3),
    });
    if (base) {
      const cam = pose(base, tr, t, window.innerWidth, window.innerHeight, strength, registry.debris?.hits);
      setVars({ "--intro-dx": `${cam.dx}px`, "--intro-dy": `${cam.dy}px`, "--intro-k": cam.k, "--intro-rot": `${cam.rot}deg` });
    }
  };

  tl.to(clock, { t: TOTAL, duration: TOTAL, ease: "none", onUpdate: apply }, 0);
}
