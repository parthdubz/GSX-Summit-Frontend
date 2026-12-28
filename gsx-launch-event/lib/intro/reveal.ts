import { baseFor, flyCurve, pose, ramp, track, wheelCenter } from "./camera";
import { TTL, TUNING } from "./tuning";

const out2 = (x: number) => 1 - (1 - x) * (1 - x);
const out3 = (x: number) => 1 - (1 - x) ** 3;
const inOut2 = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

export const FLY_END_S = TTL.flyFromS + TTL.flySeconds;
export const TITLE_END_S = TTL.titleFromS + TTL.titleSeconds;

// Share of the flight the wheel has covered at time t (the real curve, overshoot included).
export const flightShare = (t: number) => flyCurve(ramp(t, TTL.flyFromS, FLY_END_S));

// First moment the wheel has covered `share` of its flight; bisection on the rising part of the curve.
export function timeAtFlight(share: number) {
  let lo = 0;
  let hi = TTL.flyLandFraction;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (flyCurve(mid) < share) lo = mid;
    else hi = mid;
  }
  return TTL.flyFromS + hi * TTL.flySeconds;
}

export interface RevealState {
  veil: number;
  reveal: number;
  beam: number;
  scan: number;
  brackets: number;
  desc: number;
  cta: number;
  ctaPing: number;
  skip: number;
}

// Everything the handoff writes besides the title, as one pure function of the timeline's seconds.
export function revealAt(t: number): RevealState {
  const ctaX = ramp(t, TITLE_END_S + TTL.ctaDelayS, TITLE_END_S + TTL.ctaDelayS + TTL.ctaSeconds);
  return {
    veil: TUNING.veilAlpha * (1 - inOut2(ramp(t, TTL.veilFromS, TTL.veilFromS + TTL.veilSeconds))),
    reveal: out3(ramp(t, TTL.revealAtS, TTL.revealAtS + TTL.revealSeconds)),
    beam: out3(ramp(t, TTL.beamFromS, TTL.beamFromS + TTL.beamSeconds)),
    scan: ramp(t, TTL.scanFromS, TTL.scanFromS + TTL.scanSeconds),
    brackets: out3(ramp(t, TTL.bracketsFromS, TTL.bracketsFromS + TTL.bracketsSeconds)),
    desc: out2(ramp(t, TITLE_END_S + TTL.descDelayS, TITLE_END_S + TTL.descDelayS + TTL.descSeconds)),
    cta: out3(ctaX),
    ctaPing: Math.sin(Math.PI * ctaX),
    skip: 1 - ramp(t, TTL.skipFadeFromS, TTL.skipFadeFromS + TTL.skipFadeSeconds),
  };
}

// How many eyebrow letters are typed by time t.
export function eyebrowChars(t: number, count: number) {
  const n = Math.floor((t - TTL.eyebrowFromS) / (TTL.eyebrowMsPerChar / 1000)) + 1;
  return Math.min(count, Math.max(0, n));
}

// Right edge, in px from the element's left, of each prefix of letters; a quantised clip over these edges types the text out letter by letter.
export function typedWidth(edges: readonly number[], chars: number) {
  if (chars <= 0) return 0;
  return edges[Math.min(chars, edges.length) - 1] ?? 0;
}

// Width the clip takes once typing is over: wider than any eyebrow, so nothing stays cut.
export const TYPED_DONE = 4000;

// Where the wheel's centre is on screen at time t, without the shake: the same pose the camera writes, evaluated analytically so the title can leave from the wheel's real path.
export function wheelCentreAt(t: number, d: number, compact: boolean, vw: number, vh: number) {
  const cam = pose(baseFor(d, compact, vw, vh), track(t), t, vw, vh, 0);
  const { cx, cy } = wheelCenter({ d, vh, dx: cam.dx, dy: cam.dy, k: cam.k, compact });
  return { x: cx, y: cy };
}
