import { clamp01 } from "./math";
import { mulberry32 } from "./rng";
import { FX, LABELS } from "./tuning";

// Everything the pulse does is a pure function of the timeline's seconds, so playing and scrubbing agree. The pulse time is exported for sound sync.
export const PULSE_S = LABELS.pulse;

export const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const out2 = (x: number) => 1 - (1 - x) * (1 - x);
const out3 = (x: number) => 1 - (1 - x) ** 3;
const GOLDEN = 2.399963;

// Effects clock: the timeline keeps running, the effects stand still for the hit-stop and then carry on 80 ms behind.
export function fxTime(t: number) {
  return t - Math.min(Math.max(t - PULSE_S, 0), FX.hitStopS);
}

export interface HitPose {
  dx: number;
  dy: number;
  rot: number;
  k: number;
}

const NO_HIT: HitPose = { dx: 0, dy: 0, rot: 0, k: 1 };

// The camera hit: a shove with a short attack, decaying over 550 ms. strength is 0 for reduced motion, 0.4 on the lite tier, 1 on full.
export function hitPose(t: number, strength = 1): HitPose {
  const x = ramp(t, PULSE_S, PULSE_S + FX.hitSeconds);
  if (strength <= 0 || t < PULSE_S || x >= 1) return NO_HIT;
  const amp = (1 - x) * (1 - x) * ramp(t, PULSE_S, PULSE_S + 0.02) * strength;
  return { dx: Math.sin(t * 97) * FX.hitShakePx * amp, dy: Math.cos(t * 83) * FX.hitShakePx * 0.7 * amp, rot: Math.sin(t * 61) * FX.hitRollDeg * amp, k: 1 + FX.hitScale * amp };
}

// Flash: one white overlay, never above 40%, decaying over 320 ms. The overlay itself is the reveal beat's div; these are the limits it must stay inside.
export function flashAt(t: number) {
  if (t < PULSE_S) return 0;
  const x = ramp(t, PULSE_S, PULSE_S + FX.flashSeconds);
  return FX.flashPeak * (1 - out2(x));
}

export const FLASH_TIMES: readonly number[] = [PULSE_S];
export const MAX_FLASHES_PER_SECOND = 3;

// Largest number of flashes inside any one-second window.
export function flashesPerSecond(times: readonly number[]) {
  return Math.max(0, ...times.map((from) => times.filter((x) => x >= from && x < from + 1).length));
}

// A 130 ms dip before the pulse: the scene darkens to 70% and then the pulse lands.
export function dimAt(t: number) {
  if (t >= PULSE_S) return 0;
  return FX.dimAmount * ramp(t, FX.dimStartS, PULSE_S);
}

const RING_AT = [0, 0.1, 0.22] as const;
const RING_STRENGTH = [1, 0.7, 0.45] as const;

export interface Ring {
  radius: number;
  alpha: number;
  width: number;
}

// Three rings at 0, 100 and 220 ms. radius is 0 to 1 of the way to the screen corner, width is in wheel units and shrinks as the ring travels.
export function ringAt(i: number, fx: number, out: Ring = { radius: 0, alpha: 0, width: 0 }): Ring {
  const x = ramp(fx - PULSE_S, RING_AT[i], RING_AT[i] + FX.ringSeconds);
  const live = fx >= PULSE_S + RING_AT[i] && x < 1;
  out.radius = out3(x);
  out.alpha = live ? RING_STRENGTH[i] * (1 - x) ** 1.4 : 0;
  out.width = live ? (2.8 * RING_STRENGTH[i] + 0.4) * (1 - 0.6 * x) : 0;
  return out;
}

export const RING_COUNT = RING_AT.length;
export const SPEED_LINES = { full: 56, lite: 24, minimal: 0 } as const;

export interface SpeedLine {
  angle: number;
  from: number;
  to: number;
  alpha: number;
}

// The field lines reversed: 200 ms of radial streaks that leave the core and run to the screen edge. reach is in wheel units.
export function speedLineAt(i: number, fx: number, reach: number, out: SpeedLine = { angle: 0, from: 0, to: 0, alpha: 0 }): SpeedLine {
  const x = ramp(fx - PULSE_S, 0, FX.speedLineSeconds);
  const live = fx >= PULSE_S && x < 1;
  const len = 28 + 40 * ((i * 0.61803) % 1);
  const head = 16 + (reach - 16) * out2(x);
  out.angle = i * GOLDEN;
  out.to = head;
  out.from = Math.max(14, head - len * (1 - 0.4 * x));
  out.alpha = live ? (1 - x) * (0.55 + 0.45 * ((i * 0.37) % 1)) : 0;
  return out;
}

export interface SparkSet {
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
}

const SEAM_R = 46;
const DRAG = 4;

// Sparks leave the 12 plate seams (every 30 degrees) outward with a little sideways spread, in wheel units and units per second.
export function makeSparks(n: number, seed = 0x5ba7c): SparkSet {
  const rnd = mulberry32(seed);
  const set = { x: new Float32Array(n), y: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    const seam = ((i % 12) * 30 * Math.PI) / 180;
    const dir = seam + (rnd() - 0.5) * 0.5;
    const speed = 60 + rnd() * 120;
    set.x[i] = Math.cos(seam) * SEAM_R;
    set.y[i] = Math.sin(seam) * SEAM_R;
    set.vx[i] = Math.cos(dir) * speed;
    set.vy[i] = Math.sin(dir) * speed;
  }
  return set;
}

// Position after tau seconds with drag, so the burst slows to a stop; 0 to 1 of the way through its life.
export function sparkAt(set: SparkSet, i: number, tau: number): { x: number; y: number; life: number } {
  const k = (1 - Math.exp(-DRAG * tau)) / DRAG;
  return { x: set.x[i] + set.vx[i] * k, y: set.y[i] + set.vy[i] * k, life: clamp01(tau / FX.sparkSeconds) };
}

export interface EmberSet {
  a: Float32Array;
  speed: Float32Array;
  spin: Float32Array;
  size: Float32Array;
  kind: Uint8Array;
}

// Leftover pieces blown outward from the core; same four part shapes as the debris, at 40% size.
export function makeEmbers(n: number, seed = 0xe3be5): EmberSet {
  const rnd = mulberry32(seed);
  const set = { a: new Float32Array(n), speed: new Float32Array(n), spin: new Float32Array(n), size: new Float32Array(n), kind: new Uint8Array(n) };
  for (let i = 0; i < n; i++) {
    set.a[i] = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.4;
    set.speed[i] = 90 + rnd() * 160;
    set.spin[i] = (rnd() - 0.5) * 14;
    set.size[i] = 0.7 + rnd() * 0.7;
    set.kind[i] = i % 4;
  }
  return set;
}

// Radius in wheel units after tau seconds: fast out of the core, easing to a stop as it fades.
export function emberRadius(speed: number, tau: number) {
  const x = clamp01(tau / FX.emberSeconds);
  return 22 + speed * FX.emberSeconds * (1 - (1 - x) ** 2) * 0.5;
}

export const emberAlpha = (tau: number) => 1 - clamp01(tau / FX.emberSeconds) ** 2;

// The core exhales: the glow falls to 15% for 150 ms, eases to 25%, then hands back to the cooling heat. null means no override.
export function exhaleGlow(t: number, base: number): number | null {
  if (t < PULSE_S || t >= PULSE_S + 0.8) return null;
  const hold = PULSE_S + FX.exhaleHoldS;
  if (t < hold) return base + (FX.exhaleLow - base) * out2(ramp(t, PULSE_S, PULSE_S + 0.03));
  const eased = FX.exhaleLow + (FX.exhaleRest - FX.exhaleLow) * out2(ramp(t, hold, hold + 0.35));
  return eased + (base - eased) * ramp(t, PULSE_S + 0.5, PULSE_S + 0.8);
}

// One outward breath of the pipe, 0 to 0.25 of extra scale.
export const pipePulse = (t: number) => (t < PULSE_S ? 0 : 0.25 * Math.sin(Math.PI * ramp(t, PULSE_S, PULSE_S + 0.45)));

// All 12 cracks show for the first frame and fade over 400 ms.
export const crackFlash = (t: number) => (t < PULSE_S ? 0 : 1 - ramp(t, PULSE_S, PULSE_S + 0.4));

// Rivets pop white and settle.
export const rivetPop = (t: number) => (t < PULSE_S ? 0 : 1 - out2(ramp(t, PULSE_S, PULSE_S + 0.35)));

// Red/cyan split on the wheel in pixels, 120 ms, only on the full tier (the caller passes false otherwise).
export const splitPx = (t: number, enabled: boolean) => (!enabled || t < PULSE_S ? 0 : FX.splitPx * (1 - ramp(t, PULSE_S, PULSE_S + FX.splitSeconds)));

// The backlight outlives the pulse and fades only after the fly has started.
export const backlightAt = (t: number) => 1 - ramp(t, FX.backlightFadeFromS, FX.backlightFadeFromS + FX.backlightFadeS);
