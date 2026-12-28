import { baseFor, ramp, type Base } from "./camera";
import { mulberry32, SEEDS } from "./rng";
import { CORE } from "./tuning";

export type PartKind = "plate" | "rail" | "tooth" | "pipe";

// start/end are fractions of the pull (0 to 1); ex is how far the part is blown out, in wheel units; amp is the landing overshoot in progress units.
export interface PartTiming {
  start: number;
  end: number;
  ex: number;
  amp: number;
}

const spread = (i: number, mul: number, mod: number) => ((i * mul) % mod) / (mod - 1);
const overshoot = (ex: number) => CORE.overshootUnits / ex;

// Assembly order: plates start in 0 to 0.32, the pipe at 0.1, rails 0.12 to 0.32, teeth 0.18 to 0.5. Plates land first, the teeth last, so the core builds outward-in.
export function partTiming(kind: PartKind, i: number): PartTiming {
  switch (kind) {
    case "plate": {
      const start = 0.32 * spread(i, 7, 12);
      return { start, end: start + 0.4, ex: CORE.explodePlate, amp: overshoot(CORE.explodePlate) };
    }
    case "rail": {
      const start = 0.12 + 0.2 * spread(i, 5, 6);
      return { start, end: start + 0.5, ex: CORE.explodeRail, amp: overshoot(CORE.explodeRail) };
    }
    case "tooth": {
      const start = 0.18 + 0.32 * spread(i, 11, 24);
      return { start, end: start + 0.4, ex: CORE.explodeTooth, amp: overshoot(CORE.explodeTooth) };
    }
    default:
      return { start: 0.1, end: 0.55, ex: 0, amp: 0 };
  }
}

export const COUNTS: Record<PartKind, number> = { plate: 12, rail: 6, tooth: 24, pipe: 1 };
const KINDS = Object.keys(COUNTS) as PartKind[];

// The deterministic per-part table; exported so tests and the sound cues read the same numbers.
export const PART_TABLE: Record<PartKind, PartTiming[]> = Object.fromEntries(
  KINDS.map((kind) => [kind, Array.from({ length: COUNTS[kind] }, (_, i) => partTiming(kind, i))]),
) as Record<PartKind, PartTiming[]>;

export const lastLanding = (kind: PartKind) => Math.max(...PART_TABLE[kind].map((p) => p.end));

// Seconds on the intro timeline at which a part lands.
export const landingSeconds = (kind: PartKind, i: number) => CORE.pullStartS + CORE.pullSeconds * PART_TABLE[kind][i].end;

// Accelerating attraction (power3.in), then a magnetic snap over the last 6% of the travel.
export function travel(q: number) {
  const x = Math.min(1, Math.max(0, q));
  const edge = 1 - CORE.snapFraction;
  if (x < edge) return x * x * x;
  const a = edge * edge * edge;
  const u = (x - edge) / CORE.snapFraction;
  return a + (1 - a) * (1 - (1 - u) * (1 - u));
}

// Peak of sin(pi s)(1 - s), so the overshoot reaches exactly the tuned distance.
const OVERSHOOT_PEAK = Math.max(...Array.from({ length: 400 }, (_, i) => Math.sin(Math.PI * (i / 400)) * (1 - i / 400)));

export interface PartState {
  p: number;
  flash: number;
}

// p: 0 blown apart, 1 at rest (briefly above 1 while the part overshoots and settles). flash: 1 at the moment of landing, fading over the settle window.
export function partState(global: number, timing: PartTiming): PartState {
  const q = (global - timing.start) / (timing.end - timing.start);
  const s = ramp(global, timing.end, timing.end + CORE.settleFraction);
  const landed = global >= timing.end;
  const over = landed ? (timing.amp * Math.sin(Math.PI * s) * (1 - s)) / OVERSHOOT_PEAK : 0;
  return { p: travel(q) + over, flash: landed ? 1 - s : 0 };
}

// Kept for callers that only need the travel curve.
export function partProgress(global: number, delay: number) {
  return travel((global - delay) / (1 - delay));
}

const WOBBLE_N = 64;
const WOBBLE = Float32Array.from({ length: WOBBLE_N }, (_, i) => Math.sin((2 * Math.PI * i) / WOBBLE_N));

// One shared sine table; every part reads it at its own phase.
export function wobble(t: number, index: number) {
  const x = (t * CORE.wobbleHz * WOBBLE_N + index * 11) % WOBBLE_N;
  const i = Math.floor(x);
  return WOBBLE[i] + (WOBBLE[(i + 1) % WOBBLE_N] - WOBBLE[i]) * (x - i);
}

// LED arcs light clockwise from the top in 8 steps; the step of an arc comes from the angle of its middle.
export function ledStep(midDeg: number) {
  const rel = (((midDeg + 90) % 360) + 360) % 360;
  return Math.floor(rel / 45);
}

export const ledOnAt = (step: number) => CORE.ledFirstS + step * CORE.ledStepS;

// The plate that cracks and glows at the pulse, the same on every run.
export const crackIndex = () => Math.floor(mulberry32(SEEDS.crown)() * COUNTS.plate);

const page = () => document.querySelector<HTMLElement>("main");

interface Cached {
  el: SVGElement;
  kind: PartKind;
  timing: PartTiming;
  index: number;
  p: number;
  flash: number;
  w: number;
  fx: boolean;
}

let cache: { root: HTMLElement; parts: Cached[]; leds: { el: SVGElement; step: number; on: number }[] } | null = null;

const SELECTORS: Record<PartKind, string> = { plate: "[data-wm-plate]", rail: "[data-wm-rail]", tooth: "[data-wm-tooth]", pipe: "[data-wm-pipe]" };

// Wheel parts are looked up once, not every frame.
function parts() {
  const root = page();
  if (!root) return null;
  if (cache?.root === root && cache.parts.length && cache.parts[0].el.isConnected) return cache;
  const list: Cached[] = [];
  KINDS.forEach((kind) =>
    root.querySelectorAll<SVGElement>(SELECTORS[kind]).forEach((el, index) => {
      if (index < COUNTS[kind]) list.push({ el, kind, timing: PART_TABLE[kind][index], index, p: -1, flash: -1, w: NaN, fx: false });
    }),
  );
  const leds = Array.from(root.querySelectorAll<SVGElement>("[data-wm-led] [data-wm-led-a]")).map((el) => ({ el, step: ledStep(Number(el.getAttribute("data-wm-led-a"))), on: -1 }));
  cache = { root, parts: list, leds };
  return cache;
}

const changed = (a: number, b: number) => !(Math.abs(a - b) <= 0.002);

// Writes how far each real wheel part still is from home. Only values that moved are written, and the filter-based rim light is on only while a part is away or flashing.
export function setAssemble(global: number, seconds = 0) {
  const g = Math.min(1, Math.max(0, global));
  writeParts((part) => partState(g, part.timing), seconds);
}

// The blast of the opening: every part leaves home. `blast` runs 0 (at home) to 1 (blown apart, where the main timeline starts); parts go in a small seeded stagger and the nearer ring leaves first.
export function setBlast(blast: number, seconds = 0) {
  const stagger = (part: Cached) => ((part.index * 7 + (part.kind === "tooth" ? 3 : part.kind === "rail" ? 5 : 0)) % 11) / 11;
  writeParts((part) => {
    const lag = 0.22 * stagger(part);
    const x = Math.min(1, Math.max(0, (blast - lag) / (1 - 0.22)));
    return { p: 1 - x, flash: 0 };
  }, seconds);
}

function writeParts(stateOf: (part: Cached) => PartState, seconds: number) {
  const c = parts();
  if (!c) return;
  for (const part of c.parts) {
    const { p, flash } = stateOf(part);
    const away = Math.max(0, 1 - p);
    const w = part.kind === "pipe" ? 0 : wobble(seconds, part.index + (part.kind === "rail" ? 3 : part.kind === "tooth" ? 5 : 0)) * CORE.wobbleUnits * away;
    const style = part.el.style;
    if (changed(p, part.p)) {
      style.setProperty("--p", p.toFixed(4));
      part.p = p;
    }
    if (changed(flash, part.flash)) {
      style.setProperty("--fl", flash.toFixed(3));
      part.flash = flash;
    }
    if (part.kind !== "pipe" && changed(w, part.w)) {
      style.setProperty("--w", w.toFixed(3));
      part.w = w;
    }
    const fx = p < 0.999 || flash > 0.001;
    if (fx !== part.fx) {
      if (fx) part.el.setAttribute("data-wm-fx", "");
      else part.el.removeAttribute("data-wm-fx");
      part.fx = fx;
    }
  }
}

// The LED arcs come on clockwise in eight steps, each with a short ramp.
export function setLeds(seconds: number) {
  const c = parts();
  if (!c) return;
  for (const led of c.leds) {
    const on = ramp(seconds, ledOnAt(led.step), ledOnAt(led.step) + 0.08);
    if (changed(on, led.on)) {
      led.el.style.setProperty("--on", on.toFixed(3));
      led.on = on;
    }
  }
}

export function setCrack(active: boolean) {
  const c = parts();
  if (!c) return;
  const target = c.parts.find((part) => part.kind === "plate" && part.index === crackIndex());
  if (!target) return;
  if (active) target.el.setAttribute("data-wm-crack", "");
  else target.el.removeAttribute("data-wm-crack");
}

// Where the wheel normally rests and how big to show it while it is centred; read from layout, so it follows any screen.
export function cameraBase(): Base | null {
  const mech = document.querySelector<HTMLElement>('[data-testid="wheel-mech"]');
  const frame = mech?.closest<HTMLElement>("[data-wheel-frame]");
  if (!mech || !frame) return null;
  return baseFor(mech.offsetWidth, frame.dataset.paused === "true", window.innerWidth, window.innerHeight);
}

export function setVars(vars: Record<string, string | number>) {
  const root = page();
  if (root) Object.entries(vars).forEach(([key, value]) => root.style.setProperty(key, String(value)));
}

const disposers = new Set<() => void>();

// Things a beat registers (hooks, listeners) are released together with the intro's variables.
export function onIntroClear(fn: () => void) {
  disposers.add(fn);
}

export const INTRO_VARS = [
  "--intro-dx",
  "--intro-dy",
  "--intro-k",
  "--intro-rot",
  "--ex-k",
  "--intro-ui",
  "--intro-decor",
  "--intro-glow",
  "--intro-dot",
  "--intro-dot-s",
  "--intro-blast",
  "--intro-fxhide",
  "--intro-bump",
  "--intro-core",
  "--intro-beat",
  "--intro-rip",
  "--intro-crack",
  "--intro-streak",
  "--intro-streak-a",
  "--heat",
  "--heat-color",
  "--heat-core",
];

export function clearIntroVars() {
  disposers.forEach((fn) => fn());
  disposers.clear();
  const root = page();
  cache = null;
  if (!root) return;
  INTRO_VARS.forEach((name) => root.style.removeProperty(name));
  root.removeAttribute("data-intro-tier");
  root.querySelectorAll<SVGElement>("[data-wm-plate],[data-wm-rail],[data-wm-tooth],[data-wm-pipe]").forEach((el) => {
    ["--p", "--fl", "--w"].forEach((name) => el.style.removeProperty(name));
    el.removeAttribute("data-wm-fx");
    el.removeAttribute("data-wm-crack");
  });
  root.querySelectorAll<SVGElement>("[data-wm-led-a]").forEach((el) => el.style.removeProperty("--on"));
  root.querySelectorAll<HTMLElement>("[data-wheel-frame]").forEach((el) => el.style.removeProperty("will-change"));
  root.style.removeProperty("transform");
}
