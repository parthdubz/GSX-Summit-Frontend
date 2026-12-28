import gsap from "gsap";
import { onIntroClear, setVars } from "../explode";
import { type OpeningState, SPARKS, sparkAt } from "../prelude";
import { PRELUDE_S } from "../tuning";

// Opening details: the point, the bloom and the spin (items 2 to 5, 9 to 12, 14, 15 of plans/cinematic-intro/v3/50-details.md). Times are the prelude's authoring seconds, 0 to PRELUDE_S, on the INNER timeline.
// The pure values come from openingAt() in lib/intro/prelude.ts and are written by the prelude beat (the one onUpdate of the inner timeline, so they stay the last writer on a seek). This file owns how they reach the page: custom properties on <main> for the CSS-driven items and positioned elements for the rim sparks.

// Radius of the wheel's outer ring in wheel units; sparks leave from here. The ghost covers the ring zone out to the wheel's edge.
export const RIM_UNITS = 45;
export const GHOST_UNITS = 50;

export const NEUTRAL: OpeningState = {
  dotGlow: 1,
  dotScale: 1,
  dust: 0,
  streak: 0,
  streakAlpha: 0,
  vignette: 0,
  ghost: 0,
  bolts: 1,
  leds: [0, 0, 0, 0, 0, 0],
  heat: 0,
  push: 0,
  sparkOn: false,
};

const OPEN_VARS = ["--op-vig", "--op-dust", "--op-streak", "--op-streak-a", "--op-ghost", "--op-bolt", "--op-heat", "--op-dot-g", "--op-cx", "--op-cy", "--op-r", ...Array.from({ length: 6 }, (_, k) => `--op-led${k}`)];

let drawn = false;
let sparkEls: HTMLElement[] = [];
const sparkCache: string[] = [];

// Sparks are plain elements in the stage, positioned from the pure sparkAt(); only changed strings are written.
function paintSparks(u: number, on: boolean, cx: number, cy: number, rim: number) {
  if (!sparkEls.length || !sparkEls[0].isConnected) {
    sparkEls = Array.from(document.querySelectorAll<HTMLElement>("[data-open-sparks] > i"));
    sparkCache.length = 0;
  }
  sparkEls.forEach((el, i) => {
    const s = on && i < SPARKS.length ? sparkAt(i, u) : null;
    const x = s ? cx + s.x * rim : 0;
    const y = s ? cy + s.y * rim : 0;
    const text = s?.alive ? `${x.toFixed(1)}|${y.toFixed(1)}|${s.angle.toFixed(0)}|${(s.len * rim).toFixed(0)}|${s.alpha.toFixed(2)}` : "";
    if (sparkCache[i] === text) return;
    sparkCache[i] = text;
    if (!s?.alive) {
      el.style.opacity = "0";
      return;
    }
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${s.angle.toFixed(0)}deg)`;
    el.style.width = `${Math.max(4, s.len * rim).toFixed(0)}px`;
    el.style.opacity = s.alpha.toFixed(2);
  });
}

function write(o: OpeningState, geometry: { cx: number; cy: number; r: number } | null) {
  const vars: Record<string, string | number> = {
    "--op-vig": o.vignette.toFixed(3),
    "--op-dust": o.dust.toFixed(3),
    "--op-streak": o.streak.toFixed(3),
    "--op-streak-a": o.streakAlpha.toFixed(3),
    "--op-ghost": o.ghost.toFixed(3),
    "--op-bolt": o.bolts.toFixed(3),
    "--op-heat": o.heat.toFixed(3),
    "--op-dot-g": o.dotGlow.toFixed(3),
  };
  o.leds.forEach((v, k) => (vars[`--op-led${k}`] = v.toFixed(3)));
  if (geometry) {
    vars["--op-cx"] = `${geometry.cx.toFixed(1)}px`;
    vars["--op-cy"] = `${geometry.cy.toFixed(1)}px`;
    vars["--op-r"] = `${geometry.r.toFixed(1)}px`;
  }
  setVars(vars);
  drawn = true;
}

// Everything back to rest, once, when the playhead is at or past the end of the opening (also after a seek that skipped the end).
function release() {
  if (!drawn) return;
  drawn = false;
  write(NEUTRAL, null);
  drawn = false;
  paintSparks(0, false, 0, 0, 0);
}

export const openingFx = { write, release, paintSparks };

export function addOpeningFxBeats(inner: gsap.core.Timeline) {
  onIntroClear(() => {
    const root = document.querySelector<HTMLElement>("main");
    OPEN_VARS.forEach((name) => root?.style.removeProperty(name));
    drawn = false;
    sparkEls = [];
    sparkCache.length = 0;
  });
  // Playing through the end of the opening: let go of every variable even if no update landed after it.
  inner.call(release, [], PRELUDE_S);
}
