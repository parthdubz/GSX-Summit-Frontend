import { clamp01 } from "./math";
import { swayAt } from "./charge";
import { hitPose } from "./pulse";
import { CORE, MOTION, TTL } from "./tuning";

export interface CameraInput {
  d: number;
  vh: number;
  dx: number;
  dy: number;
  k: number;
  compact: boolean;
}

// Where the wheel's centre is on screen and how many pixels one of its 100 viewBox units covers; the same maths as the frame's CSS, so no layout read is needed per frame.
export function wheelCenter({ d, vh, dx, dy, k, compact }: CameraInput) {
  const cx = (compact ? 51 - 0.25 * d : -0.12 * d) + dx;
  const cy = vh / 2 + dy;
  return { cx, cy, unit: (d * (compact ? 0.5 : 1) * k) / 100 };
}

// Reads a number from an inline custom property such as "123.4px" or "1.25"; reads of inline style never force layout.
export function readVar(style: CSSStyleDeclaration, name: string, fallback: number) {
  const value = Number.parseFloat(style.getPropertyValue(name));
  return Number.isFinite(value) ? value : fallback;
}

export const PUSH_IN = 0.04;
export const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const out2 = (x: number) => 1 - (1 - x) * (1 - x);
const in2 = (x: number) => x * x;
const inOut3 = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// The flight's progress for x in 0..1: eases out to 1.5% past the rest position, then settles back onto it with zero speed at both ends.
export function flyCurve(x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const land = TTL.flyLandFraction;
  if (x < land) return (1 + TTL.flyOvershoot) * inOut3(x / land);
  return 1 + TTL.flyOvershoot * 0.5 * (1 + Math.cos(Math.PI * ((x - land) / (1 - land))));
}

// Size of the wheel while it is centred: 52% of the short side, 70% of the width on a portrait phone, never below 260 or above 760.
export function fitSize(vw: number, vh: number) {
  const portraitPhone = vw < vh && vw < 640;
  const raw = portraitPhone ? 0.7 * vw : 0.52 * Math.min(vw, vh);
  return Math.min(760, Math.max(260, raw));
}

// Where the wheel's centre rests at the left edge (layout units, from the wheel's own diameter) and the horizontal shift that centres it.
export function restCenterX(d: number, compact: boolean) {
  return compact ? 51 - 0.25 * d : -0.12 * d;
}

// How far the blast may travel before parts leave the screen: on small or narrow screens the distances shrink so no part is more than a quarter off-screen.
export function explodeScale(vw: number, vh: number, plateRadius = 44.5) {
  const unit = (fitSize(vw, vh) / 100) * (1 + PUSH_IN);
  const room = (0.46 * Math.min(vw, vh)) / unit - plateRadius - 0.6;
  return Math.min(1, Math.max(0.55, room / CORE.explodePlate));
}

export interface Base {
  dx0: number;
  k0: number;
}

export function baseFor(d: number, compact: boolean, vw: number, vh: number): Base {
  const baseScale = compact ? 0.5 : 1;
  return { dx0: vw / 2 - restCenterX(d, compact), k0: fitSize(vw, vh) / (d * baseScale) };
}

// The camera's beats as functions of time, so playing and scrubbing agree. Times are on the full 6.4 s timeline.
export const PULSE_AT = [
  { at: 0.2, strength: 0.35, seconds: 0.42 },
  { at: 0.62, strength: 0.55, seconds: 0.46 },
  { at: 1, strength: 1, seconds: 0.7 },
] as const;

export interface Track {
  pull: number;
  decor: number;
  ui: number;
  push: number;
  fly: number;
  arc: number;
  settle: number;
  rot: number;
  bump: number;
  ripple: number;
  streak: number;
  streakAlpha: number;
  crack: number;
  breath: number;
  shake: number;
}

export const BREATH = { amp: 0.006, hz: 0.4 } as const;
export const ROLL_DEG = 2;

export function track(t: number): Track {
  const settle = out2(ramp(t, 0, 1));
  const pull = ramp(t, 1, 2.3);
  const dolly = t < 3.42 ? 1.12 + (0.97 - 1.12) * out2(ramp(t, 3.2, 3.42)) : 0.97 + 0.03 * (1 - Math.pow(1 - ramp(t, 3.42, 3.6), 2));
  const push = t < 3.2 ? 1 + 0.12 * in2(ramp(t, 2.3, 3.2)) : dolly;
  const flight = ramp(t, TTL.flyFromS, TTL.flyFromS + TTL.flySeconds);
  const fly = flyCurve(flight);
  let bump = 0;
  let ripple = 0;
  for (const p of PULSE_AT) {
    const x = ramp(t, p.at, p.at + p.seconds);
    if (t >= p.at && x < 1) {
      bump = Math.max(bump, p.strength * (1 - x) * (1 - x));
      ripple += p.strength * Math.sin(Math.PI * x);
    }
  }
  const shakeUp = in2(ramp(t, 2.3, 3.2));
  const shake = t < 3.2 ? shakeUp : 0;
  return {
    pull,
    decor: out2(ramp(t, 1.7, 2.6)),
    ui: out2(ramp(t, 2.3, 3.0)),
    push,
    fly,
    arc: inOut3(flight),
    settle,
    rot: ROLL_DEG * settle * (1 - pull),
    bump,
    ripple: Math.min(1, ripple),
    streak: out2(ramp(t, 3.2, 3.45)),
    streakAlpha: t < 3.2 ? 0 : 1 - ramp(t, 3.3, 3.8),
    crack: out2(ramp(t, 3.2, 3.35)) * (1 - ramp(t, 3.4, 4.4)),
    breath: BREATH.amp * Math.sin(2 * Math.PI * BREATH.hz * t) * (1 - fly) * (1 - ramp(t, 2.3, 2.7)),
    shake,
  };
}

// Deterministic sum of sines, so the shake is the same on every run and does not depend on the frame rate.
export function shakeOffset(t: number, amplitude: number): [number, number] {
  const wave = (f: number, p: number) => Math.sin(2 * Math.PI * f * t + p);
  return [amplitude * (0.6 * wave(23, 0.4) + 0.3 * wave(37, 1.9) + 0.1 * wave(61, 4.1)), amplitude * (0.6 * wave(19, 2.2) + 0.3 * wave(43, 0.7) + 0.1 * wave(67, 3.3))];
}

export const SHAKE_VMIN = 0.006;

// A heavy landing the camera feels: when it lands and its mass (a shard's is its scale squared, a prop's comes from its table row).
export interface LandHit {
  t: number;
  m: number;
}
export const NO_HITS: readonly LandHit[] = [];

// Items 680 and 681: a handheld micro-shake while the pieces hang, and a short kick for every heavy landing, its size going with the square root of the mass. Pure functions of time (sums of sines, no random numbers), so scrubbing agrees with playing. `strength` is 0 for reduced motion and the minimal tier, so neither shows. Only the single strongest landing counts at any moment, so two landings never add up past the largest one.
export function handheldShake(t: number, vmin: number, strength: number, hits: readonly LandHit[] = NO_HITS): [number, number] {
  if (strength <= 0) return [0, 0];
  let x = 0;
  let y = 0;
  const env = ramp(t, MOTION.hangShakeFromS, MOTION.hangShakeFromS + 0.15) * (1 - ramp(t, MOTION.hangShakeToS - 0.15, MOTION.hangShakeToS));
  if (env > 0 && MOTION.hangShake > 0) {
    const a = MOTION.hangShake * vmin * env * strength;
    x += a * (0.6 * Math.sin(2 * Math.PI * 1.7 * t + 0.9) + 0.4 * Math.sin(2 * Math.PI * 3.1 * t + 2.4));
    y += a * (0.6 * Math.sin(2 * Math.PI * 2.3 * t + 4.1) + 0.4 * Math.sin(2 * Math.PI * 4.3 * t + 0.3));
  }
  if (MOTION.landShake > 0) {
    let best = 0;
    let at = 0;
    for (const h of hits) {
      if (h.m < MOTION.landShakeMinMass || t < h.t || t >= h.t + MOTION.landShakeS) continue;
      const k = (t - h.t) / MOTION.landShakeS;
      const amp = Math.sqrt(Math.min(h.m, MOTION.landShakeMassMax)) * (1 - k) * (1 - k);
      if (amp > best) {
        best = amp;
        at = h.t;
      }
    }
    if (best > 0) {
      const a = MOTION.landShake * vmin * strength * best;
      x += a * Math.sin(2 * Math.PI * 31 * (t - at) + at * 13);
      y += a * 0.7 * Math.cos(2 * Math.PI * 27 * (t - at) + at * 7);
    }
  }
  return [x, y];
}

export interface Pose {
  dx: number;
  dy: number;
  k: number;
  rot: number;
}

const round = (v: number, step: number) => Math.round(v / step) * step;

// One camera state per frame: where the wheel is, how big, and how much it rolls. Rounded so sub-pixel shimmer never shows.
export function pose(base: Base, tr: Track, t: number, vw: number, vh: number, shakeStrength: number, hits: readonly LandHit[] = NO_HITS): Pose {
  const grow = 1 + PUSH_IN * tr.settle * (1 - tr.fly);
  const k = (base.k0 + (1 - base.k0) * tr.fly) * tr.push * grow * (1 + tr.breath) * (1 + swayAt(t) * (1 - tr.fly));
  const [sx, sy] = shakeOffset(t, SHAKE_VMIN * Math.min(vw, vh) * tr.shake * shakeStrength);
  const hit = hitPose(t, shakeStrength);
  const [hx, hy] = handheldShake(t, Math.min(vw, vh), shakeStrength, hits);
  return {
    dx: round(base.dx0 * (1 - tr.fly) + sx + hit.dx + hx, 0.01),
    dy: round(vh * 0.025 * Math.sin(Math.PI * tr.arc) + sy + hit.dy + hy, 0.01),
    k: round(k * hit.k, 0.0001),
    rot: round(tr.rot + hit.rot, 0.001),
  };
}
