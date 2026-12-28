import { clamp01 } from "./math";
import { baseFor, pose, ramp, track, wheelCenter } from "./camera";
import { fxTime, PULSE_S, ringAt, RING_COUNT } from "./pulse";
import { TITLE_END_S } from "./reveal";
import { FIN, INTRO_SECONDS, PRELUDE_S, TOTAL, TTL } from "./tuning";

// Pulse, flight and reveal details (items 43 to 45 and 47 to 50), all pure functions of the main timeline's authoring seconds.
const out2 = (x: number) => 1 - (1 - x) * (1 - x);
const out3 = (x: number) => 1 - (1 - x) ** 3;
const smooth = (x: number) => x * x * (3 - 2 * x);

// Real milliseconds to authoring seconds: the whole intro plays PRELUDE_S + TOTAL authoring seconds in INTRO_SECONDS real ones.
export const authoringS = (ms: number) => (ms / 1000) * ((TOTAL + PRELUDE_S) / INTRO_SECONDS);

// Where the wheel's centre is and how wide it looks, without the shake, at any time.
export function wheelAt(t: number, d: number, compact: boolean, vw: number, vh: number) {
  const cam = pose(baseFor(d, compact, vw, vh), track(t), t, vw, vh, 0);
  const { cx, cy, unit } = wheelCenter({ d, vh, dx: cam.dx, dy: cam.dy, k: cam.k, compact });
  return { x: cx, y: cy, diam: unit * 100, scale: (compact ? 0.5 : 1) * cam.k };
}

// ---- 43: the shock rings push the stars -------------------------------------------------------

export interface StarBand {
  radius: number;
  alpha: number;
}

// One band per live shock ring, in px from the wheel's centre; the ring is the same one the front canvas draws, so the stars move with it.
export function starBands(t: number, cx: number, cy: number, vw: number, vh: number, out: StarBand[] = []): StarBand[] {
  out.length = 0;
  if (t < PULSE_S) return out;
  const reach = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy));
  const ring = { radius: 0, alpha: 0, width: 0 };
  for (let i = 0; i < RING_COUNT; i++) {
    ringAt(i, fxTime(t), ring);
    if (ring.alpha > 0.01) out.push({ radius: ring.radius * reach, alpha: ring.alpha });
  }
  return out;
}

// ---- 44: the mirror under the wheel -----------------------------------------------------------

// Strength of the reflection, 0 to FIN.reflAlpha: on for the flight, gone once the wheel is home.
export const reflectionAt = (t: number) => FIN.reflAlpha * out2(ramp(t, FIN.reflFromS, FIN.reflFromS + FIN.reflInS)) * (1 - smooth(ramp(t, FIN.reflOutFromS, FIN.reflOutFromS + FIN.reflOutS)));

// How far the mirror reaches, in the frame's own pixels: from the wheel's bottom edge to the floor line, undone for the frame's scale.
export function reflectionReach(wheelY: number, diam: number, floorY: number, scale: number) {
  return Math.max(0, floorY - (wheelY + diam / 2)) / Math.max(0.01, scale);
}

// ---- 45: the comet trail ----------------------------------------------------------------------

export interface Comet {
  x: number; // wheel centre
  y: number;
  len: number; // from the tail's end to the centre
  angle: number; // direction of travel, radians
  height: number;
  alpha: number;
}

const COMET_FADE = 0.12; // share of the wheel's width a trail needs to be fully visible

// The trail is the wheel's own path over the last FIN.cometMs, as a soft band the width of the wheel; it is as strong as the wheel is fast.
export function cometAt(t: number, d: number, compact: boolean, vw: number, vh: number, out: Comet = { x: 0, y: 0, len: 0, angle: 0, height: 0, alpha: 0 }): Comet {
  const now = wheelAt(t, d, compact, vw, vh);
  const back = wheelAt(t - authoringS(FIN.cometMs), d, compact, vw, vh);
  const dx = now.x - back.x;
  const dy = now.y - back.y;
  const dist = Math.hypot(dx, dy);
  const flying = t >= TTL.flyFromS && t <= TTL.flyFromS + TTL.flySeconds;
  out.x = now.x;
  out.y = now.y;
  out.len = dist + now.diam * 0.25;
  out.angle = Math.atan2(dy, dx);
  out.height = now.diam * FIN.cometHeight;
  out.alpha = flying ? FIN.cometAlpha * smooth(clamp01(dist / (now.diam * COMET_FADE))) : 0;
  return out;
}

// ---- 47: corner brackets drawn by stroke-dash -------------------------------------------------

// Draw progress of corner i (0 top left, 1 top right, 2 bottom right, 3 bottom left), 0 to 1: the four start a few ms apart and all are done FIN.bracketMs after the first.
export function bracketDraw(t: number, i: number) {
  const total = authoringS(FIN.bracketMs);
  const stagger = authoringS(FIN.bracketStaggerMs);
  const from = TTL.bracketsFromS + i * stagger;
  return out2(ramp(t, from, from + total - 3 * stagger));
}

export const BRACKETS_DONE_S = TTL.bracketsFromS + authoringS(FIN.bracketMs);

// ---- 48: the ring when the wheel lands --------------------------------------------------------

export const LAND_S = TTL.flyFromS + TTL.flyLandFraction * TTL.flySeconds;

export interface LandRing {
  scale: number; // ring diameter over the wheel's diameter
  alpha: number;
}

export function landRingAt(t: number, out: LandRing = { scale: 1, alpha: 0 }): LandRing {
  const x = ramp(t, LAND_S, LAND_S + FIN.landRingS);
  out.scale = 1 + FIN.landRingGrow * out3(x);
  out.alpha = t >= LAND_S && x < 1 ? FIN.landRingAlpha * (1 - x) ** 1.6 : 0;
  return out;
}

// ---- 49 and 50: the hairline's dot, the sparks and the calm --------------------------------------

// Everything is on screen by here: the title, the description and the button.
export const CONTENT_DONE_S = Math.max(TITLE_END_S + TTL.descDelayS + TTL.descSeconds, TITLE_END_S + TTL.ctaDelayS + TTL.ctaSeconds);
// The held frame: FIN.calmMs of real time in which only the stars drift, then the ping.
export const PING_FROM_S = CONTENT_DONE_S + authoringS(FIN.calmMs);
// The dot reaches the right edge as the calm ends, and bursts.
export const HAIR_END_S = PING_FROM_S;

// The glow ping on the button: zero before the calm ends, one soft pulse after, and back to zero by the last frame.
export const pingAt = (t: number) => Math.sin(Math.PI * ramp(t, PING_FROM_S, TOTAL));

// Share of the hairline that is drawn for a given timeline progress (0 to 1 over PRELUDE_S + TOTAL): full when the calm ends.
export const hairlineScale = (progress: number) => Math.min(1, progress * ((TOTAL + PRELUDE_S) / (HAIR_END_S + PRELUDE_S)));

export interface Spark {
  x: number; // px from the burst point (the right end of the hairline), right and down positive
  y: number;
  angle: number;
  alpha: number;
}

// Eight sparks leave the right end of the hairline in a fan that opens to the left and up, slowing as they go.
export function sparkAt(i: number, t: number, out: Spark = { x: 0, y: 0, angle: 0, alpha: 0 }): Spark {
  const x = ramp(t, HAIR_END_S, HAIR_END_S + FIN.sparkS);
  const n = FIN.sparkCount;
  const angle = Math.PI + ((i + 0.5) / n) * (Math.PI * 0.45) + (((i * 7) % 5) - 2) * 0.03;
  const reach = FIN.sparkReachPx * (0.55 + 0.45 * (((i * 5) % n) / (n - 1)));
  const r = reach * out2(x);
  out.x = Math.cos(angle) * r;
  out.y = Math.sin(angle) * r;
  out.angle = angle;
  out.alpha = t >= HAIR_END_S && x < 1 ? (1 - x) ** 1.3 : 0;
  return out;
}
