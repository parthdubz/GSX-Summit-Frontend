import gsap from "gsap";
import { ramp } from "../camera";
import { onIntroClear } from "../explode";
import { onIntroHook } from "../lifecycle";
import { registry } from "../registry";
import { wheelCentreAt } from "../reveal";
import { createTitle, letterDelay } from "../title";
import { TTL, TOTAL } from "../tuning";

// The heading is welded as the wheel flies home: every letter leaves from the wheel's own centre at the moment its turn comes, so the letters trail the real flight path and land on the real heading.
export function addTitleBeats(tl: gsap.core.Timeline) {
  const clock = { t: 0 };
  let origins: { x: number; y: number }[] | null = null;
  onIntroClear(onIntroHook("remeasure", () => {
    registry.title?.destroy();
    registry.title = null;
    origins = null;
  }));

  const apply = () => {
    const host = registry.titleHost;
    if (!host) return;
    const p = ramp(clock.t, TTL.titleFromS, TTL.titleFromS + TTL.titleSeconds);
    if (p <= 0 && !registry.title) return;
    if (!registry.title) {
      const source = document.querySelector<HTMLElement>("main h2");
      if (!source) return;
      registry.title = createTitle(host, source);
    }
    if (!origins) {
      const mech = document.querySelector<HTMLElement>('[data-testid="wheel-mech"]');
      const compact = mech?.closest<HTMLElement>("[data-wheel-frame]")?.dataset.paused === "true";
      const d = mech?.offsetWidth ?? 0;
      const n = registry.title.count;
      origins = Array.from({ length: n }, (_, i) => wheelCentreAt(TTL.titleFromS + letterDelay(i, n) * TTL.titleSeconds, d, Boolean(compact), window.innerWidth, window.innerHeight));
    }
    registry.title.setProgress(p, origins);
  };
  tl.to(clock, { t: TOTAL, duration: TOTAL, ease: "none", onUpdate: apply }, 0);
}
