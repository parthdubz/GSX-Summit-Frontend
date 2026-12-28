import gsap from "gsap";
import { fitSize, PUSH_IN } from "../camera";
import { dollyAt, readoutAlpha, readoutText, READOUT_LABELS } from "../charge";
import { quality } from "../quality";
import { CHARGE, TOTAL } from "../tuning";

// Charge details (items 34 to 39). Times are main-timeline authoring seconds, 0 to TOTAL.
// The rim panels, the scan and the stars are painted on the stage canvases from lib/intro/fx.ts (fed by the debris beat's clock); the heartbeat and the sway are in beats/wheel.ts and camera.ts through the same pure functions in lib/intro/charge.ts. This beat drives the four read-out lines, nothing else.
// A tween on a plain object, not an onUpdate on the timeline (the prelude beat owns that).
export function addChargeBeats(main: gsap.core.Timeline) {
  const clock = { t: 0 };
  let host: HTMLElement | null = null;
  let lines: HTMLElement[] = [];
  const last: string[] = [];
  let lastOpacity = "";
  let lastX = "";

  const apply = () => {
    if (!host?.isConnected) {
      host = document.querySelector<HTMLElement>("[data-intro-readouts]");
      lines = host ? Array.from(host.querySelectorAll<HTMLElement>("[data-ro]")) : [];
      last.length = 0;
      lastOpacity = "";
      lastX = "";
    }
    if (!host) return;
    const t = clock.t;
    const tier = quality.tier();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Right edge of the block: just left of the wheel's rim, which is known without reading layout (the wheel is centred and sized by fitSize and the dolly).
    const radius = 0.5 * fitSize(vw, vh) * (1 + PUSH_IN) * dollyAt(Math.min(t, CHARGE.toS));
    const room = vw / 2 - radius;
    const fits = room >= 84 && tier !== "minimal";
    const x = `${Math.round(vw / 2 - radius - 18)}px`;
    if (x !== lastX) {
      host.style.setProperty("--ch-x", x);
      lastX = x;
    }
    let shown = 0;
    lines.forEach((el, i) => {
      const text = readoutText(i, t, tier);
      if (text !== last[i]) {
        const label = el.firstElementChild as HTMLElement | null;
        const value = el.lastElementChild as HTMLElement | null;
        if (label && value) {
          label.textContent = READOUT_LABELS[i];
          value.textContent = text.slice(READOUT_LABELS[i].length);
        }
        last[i] = text;
      }
      const a = fits ? readoutAlpha(i, t) : 0;
      el.style.opacity = a.toFixed(3);
      if (a > 0) shown++;
    });
    const state = String(shown);
    if (state !== lastOpacity) {
      host.dataset.lines = state;
      lastOpacity = state;
    }
  };
  main.to(clock, { t: TOTAL, duration: TOTAL, ease: "none", onUpdate: apply }, 0);
}
