import { clamp01 } from "./math";
import { beatTimes } from "./charge";
import { ramp, smooth, wrapPi } from "./debrisMotion";

// Pure motion helpers for the mechanical props (docs/intro-debris-1000-ideas.md, items 402-469, 493, 494).
//
// Everything here is a closed-form function of its arguments: no clock, no random draw, no state that depends on the order frames were asked in. Scrubbing backwards gives the same pose as playing forwards (item 493, 494).

const TAU = Math.PI * 2;

// ---- 435: the heartbeat ----------------------------------------------------------------------------

// The seconds of every "lub", read once (charge.ts builds the list; it never changes).
const BEATS: readonly number[] = beatTimes();
const lub = (tau: number) => (tau <= 0 ? 0 : (tau / 0.07) * Math.exp(1 - tau / 0.07) * (1 - ramp(tau, 0.2, 0.36)));

// 0..~1.3: how hard the heart is pushing at second t (a lub, then a softer dub 0.2 s later). Looks at the two latest beats, so it is a pure function of t.
export function beatEnv(t: number): number {
  let i = -1;
  for (let k = 0; k < BEATS.length; k++) {
    if (BEATS[k] <= t) i = k;
    else break;
  }
  if (i < 0) return 0;
  let v = lub(t - BEATS[i]) + 0.5 * lub(t - BEATS[i] - 0.2);
  if (i > 0) v += lub(t - BEATS[i - 1]) + 0.5 * lub(t - BEATS[i - 1] - 0.2);
  return v;
}
export const BEAT_COUNT = BEATS.length;

// ---- 402: the intermediate-axis flip -------------------------------------------------------------------

// A half turn that eases in over `dur` seconds from `at`, then holds.
export const flipTurn = (t: number, at: number, dur = 0.15) => Math.PI * smooth(ramp(t, at, at + dur));

// ---- 414, 415: bounce with restitution -------------------------------------------------------------------

// Height (0..1) of a ball that bounces with restitution `r`: the first arc lasts `t0`, each next arc lasts r times as long and is r squared as high. Closed form in tau (seconds since the touch), so no loop and no state.
export function bounceArc(tau: number, t0: number, r: number): number {
  if (tau <= 0 || r <= 0 || r >= 1) return tau > 0 && tau < t0 ? 4 * (tau / t0) * (1 - tau / t0) : 0;
  const total = t0 / (1 - r);
  if (tau >= total) return 0;
  const k = Math.max(0, Math.floor(Math.log(1 - (tau * (1 - r)) / t0) / Math.log(r)));
  const rk = r ** k;
  const start = (t0 * (1 - rk)) / (1 - r);
  const u = (tau - start) / (t0 * rk);
  return rk * rk * 4 * u * (1 - u);
}
export const bounceLength = (t0: number, r: number) => (r > 0 && r < 1 ? t0 / (1 - r) : t0);

// ---- 404: spin loses energy at a contact ---------------------------------------------------------------------

// The share of spin that is kept `tau` seconds after a contact: all of it at the touch, `keep` after it settles (an exponential, tau constant 0.4 s). Applied to the angle turned since the touch, so the angle never jumps.
export const spinKeep = (tau: number, keep = 0.45) => (tau <= 0 ? 1 : keep + (1 - keep) * Math.exp(-tau / 0.4));

// ---- 420: magnetic alignment -----------------------------------------------------------------------------

// Turn `rot` toward `target`, modulo half a turn (a rod points the same way both ends), by `amount` (0 to 1) of the way.
export const alignTo = (rot: number, target: number, amount: number) => rot + (wrapPi(2 * (target - rot)) / 2) * amount;

// ---- 423: overshoot and settle -----------------------------------------------------------------------------

// Damped sine over the last `span` seconds before the end: `left` is the seconds still to go. 0 outside the window and at both of its ends, so it joins without a jump.
export function overshoot(left: number, span = 0.15): number {
  if (left <= 0 || left >= span) return 0;
  const s = 1 - left / span;
  return Math.exp(-4 * s) * Math.sin(TAU * 1.5 * s) * 1.6;
}

// ---- 450: near-miss graze ---------------------------------------------------------------------------------------

// A short envelope after a close pass: a quick rise and a longer fall, 0 before and after.
export function grazeEnv(tau: number): number {
  if (tau <= 0 || tau >= 0.3) return 0;
  return (tau / 0.05) * Math.exp(1 - tau / 0.05) * (1 - ramp(tau, 0.15, 0.3));
}

// ---- 457, 459: stretch then squash along the pull ----------------------------------------------------------

// Length factor along the pull: stretches in the last 10% of the pull (q from 0.9) and is let go as the part lands; the cross factor keeps most of the area.
export function pullStretch(q: number, stretch: number): number {
  return 1 + stretch * smooth(ramp(q, 0.9, 0.96)) * (1 - ramp(q, 0.96, 1));
}
// How flat it is at the instant it lands (0 before q = 0.96, `squash` at 1).
export const landSquash = (q: number, squash: number) => squash * smooth(ramp(q, 0.96, 1));

// Post-multiplies the 2x2 image matrix (a, b, c, d: x' = a x + c y, y' = b x + d y) by a stretch of `sx` along the direction `phi` and `sy` across it.
export function deform(m: { a: number; b: number; c: number; d: number }, phi: number, sx: number, sy: number) {
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const d00 = c * c * sx + s * s * sy;
  const d01 = c * s * (sx - sy);
  const d11 = s * s * sx + c * c * sy;
  const a = d00 * m.a + d01 * m.b;
  const b = d01 * m.a + d11 * m.b;
  const cc = d00 * m.c + d01 * m.d;
  const d = d01 * m.c + d11 * m.d;
  m.a = a;
  m.b = b;
  m.c = cc;
  m.d = d;
}

// ---- 469: a nut that unscrews --------------------------------------------------------------------------------

export interface Unscrew {
  // 0..1 progress along the bolt.
  u: number;
  // Turns the nut has made.
  turns: number;
}
// Where a nut is on its bolt: it starts seated at `x0` (in bolt radii), runs to `x1`, and turns once per `pitch` bolt radii it travels, so the thread is followed exactly.
export function unscrew(t: number, from: number, dur: number, x0: number, x1: number, pitch: number, out: { x: number; turns: number }) {
  const u = smooth(ramp(t, from, from + dur));
  out.x = x0 + (x1 - x0) * u;
  out.turns = (out.x - x0) / pitch;
  return out;
}

// ---- 413: rolling ---------------------------------------------------------------------------------------------------

// Turn of a part that rolls along a path without slipping: arc length over radius, softened so a long path does not spin it into a blur.
export const rollTurn = (arc: number, radius: number) => {
  const a = arc / Math.max(1e-3, radius);
  return Math.sign(a) * Math.min(24, Math.abs(a)) * 0.5;
};

// ---- 442, 416, 450: contacts between props and shards ---------------------------------------------------------

// Contacts found once per screen size, by scanning the flight in 30 ms steps. At most one touch and one graze per prop; shards are never touched, so the shard bump table stays as it was.
export interface PropContacts {
  w: number;
  h: number;
  // Second of the touch (-1 = none), the direction from the shard to the prop and the kick factor (2 x the prop's share of the mass, item 416).
  t: Float32Array;
  nx: Float32Array;
  ny: Float32Array;
  kick: Float32Array;
  // Second of the first near miss (-1 = none) and which way it spins the prop.
  gt: Float32Array;
  gs: Float32Array;
  // Where the touch and the near miss happened, in wheel units (slice 3: the sparks start there).
  x: Float32Array;
  y: Float32Array;
  gx: Float32Array;
  gy: Float32Array;
}

export function newContacts(n: number, w = 0, h = 0): PropContacts {
  return { w, h, t: new Float32Array(n).fill(-1), nx: new Float32Array(n), ny: new Float32Array(n), kick: new Float32Array(n), gt: new Float32Array(n).fill(-1), gs: new Float32Array(n), x: new Float32Array(n), y: new Float32Array(n), gx: new Float32Array(n), gy: new Float32Array(n) };
}

// One sample of a population at one second: where each member is (wheel units), its contact radius (units), whether it may collide, its layer, and its mass.
export interface BodySample {
  x: Float32Array;
  y: Float32Array;
  r: Float32Array;
  ok: Uint8Array;
  group: Uint8Array;
  m: Float32Array;
}
export const newBodies = (n: number): BodySample => ({ x: new Float32Array(n), y: new Float32Array(n), r: new Float32Array(n), ok: new Uint8Array(n), group: new Uint8Array(n), m: new Float32Array(n) });

export function detectContacts(nProps: number, nShards: number, from: number, to: number, sample: (t: number, props: BodySample, shards: BodySample) => void, out: PropContacts): PropContacts {
  const P = newBodies(nProps);
  const S = newBodies(nShards);
  const prev = new Float32Array(nProps * nShards).fill(-1);
  const rest = new Uint8Array(nProps * nShards);
  let first = true;
  for (let t = from; t <= to; t += 0.03) {
    sample(t, P, S);
    for (let k = 0; k < nProps; k++) {
      if (!P.ok[k] || out.t[k] >= 0) {
        for (let i = 0; i < nShards; i++) prev[k * nShards + i] = -1;
        continue;
      }
      let bestDepth = 0;
      let bi = -1;
      for (let i = 0; i < nShards; i++) {
        const at = k * nShards + i;
        if (!S.ok[i] || S.group[i] !== P.group[k]) {
          prev[at] = -1;
          continue;
        }
        const dx = P.x[k] - S.x[i];
        const dy = P.y[k] - S.y[i];
        const d = Math.hypot(dx, dy);
        const sum = P.r[k] + S.r[i];
        const last = prev[at];
        prev[at] = d;
        if (first) {
          // Already overlapping while the wheel hangs: not a hit.
          if (d <= sum * 1.2) rest[at] = 1;
          continue;
        }
        if (rest[at] || last < 0 || d >= last - 0.05) continue;
        const reach = sum * 0.8;
        if (d <= reach) {
          const depth = reach - d;
          if (depth > bestDepth) {
            bestDepth = depth;
            bi = i;
          }
        } else if (d <= sum * 1.2 && out.gt[k] < 0) {
          out.gt[k] = t;
          out.gx[k] = P.x[k];
          out.gy[k] = P.y[k];
          out.gs[k] = dx * (P.y[k] - 0) - dy * (P.x[k] - 0) >= 0 ? 1 : -1;
        }
      }
      if (bi >= 0) {
        const dx = P.x[k] - S.x[bi];
        const dy = P.y[k] - S.y[bi];
        const d = Math.hypot(dx, dy) || 1;
        out.t[k] = t;
        out.x[k] = (P.x[k] + S.x[bi]) / 2;
        out.y[k] = (P.y[k] + S.y[bi]) / 2;
        out.nx[k] = dx / d;
        out.ny[k] = dy / d;
        const sm = S.m[bi];
        out.kick[k] = (2 * sm) / (sm + P.m[k]);
      }
    }
    first = false;
  }
  return out;
}

