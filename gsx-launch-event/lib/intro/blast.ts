import { ramp } from "./camera";
import { PRE } from "./prelude";
import { mulberry32 } from "./rng";
import { BLAST, INTRO_SECONDS, PRELUDE_S, TOTAL } from "./tuning";

// The details of the blast (items 19 to 24 of plans/cinematic-intro/v3/50-details.md). Every value is a pure function of the prelude's authoring seconds u (the inner timeline's own time), so playing and scrubbing agree.
// Durations in tuning are real seconds; the inner timeline plays AUTH_PER_REAL authoring seconds per real second.
export const AUTH_PER_REAL = (TOTAL + PRELUDE_S) / INTRO_SECONDS;
const auth = (realSeconds: number) => realSeconds * AUTH_PER_REAL;
const out2 = (x: number) => 1 - (1 - x) * (1 - x);
const out3 = (x: number) => 1 - (1 - x) ** 3;

export const BLAST_AT = PRE.blastAt;
export const holdSeconds = () => auth(BLAST.hitStopMs / 1000);
// The hit-stop: from the flash peak, for 70 ms, everything on the effects clock hangs.
export const inHold = (u: number) => u >= BLAST_AT && u < BLAST_AT + holdSeconds();
// Effects time: the timeline keeps running, the blast's effects stand still for the hold and carry on that much behind (the same approach as fxTime in pulse.ts).
export const holdTime = (u: number) => u - Math.min(Math.max(u - BLAST_AT, 0), holdSeconds());
// Real seconds since the blast, on the effects clock.
export const sinceBlast = (u: number) => Math.max(0, (holdTime(u) - BLAST_AT) / AUTH_PER_REAL);
// Anything the blast draws is over after this many authoring seconds.
export const BLAST_END = BLAST_AT + holdSeconds() + auth(Math.max(BLAST.ringS, BLAST.emberS)) + 0.05;

export interface Shock {
  r: number; // radius in px
  alpha: number;
  live: boolean;
}

// Item 19: one thin ring from the centre, out to ringReach of the screen height, fading to nothing on the way.
export function shockAt(u: number, vh: number): Shock {
  const x = sinceBlast(u) / BLAST.ringS;
  const live = u >= BLAST_AT && x < 1;
  return { r: out3(Math.min(1, x)) * BLAST.ringReach * vh, alpha: live ? BLAST.ringAlpha * (1 - x) ** 1.4 * ramp(x, 0, 0.04) : 0, live };
}

// Item 20: the split between the red and the blue copy, in px. It builds over the flash's rise and settles in 0.3 s.
export function chromaAt(u: number): number {
  const fu = holdTime(u);
  const rise = ramp(fu, BLAST_AT - 0.06, BLAST_AT);
  const fall = ramp(fu, BLAST_AT, BLAST_AT + auth(BLAST.chromaS));
  return fall >= 1 ? 0 : BLAST.chromaPx * rise * (1 - fall) ** 2;
}

// Item 23: scale of the screen, 1 normally; it jumps by thumpScale in one frame at the blast and settles.
export function thumpAt(u: number): number {
  const x = ramp(holdTime(u), BLAST_AT, BLAST_AT + auth(BLAST.thumpS));
  return u >= BLAST_AT && x < 1 ? 1 + BLAST.thumpScale * (1 - x) ** 2 : 1;
}

const SEED = 0xb1a57;
const TAU = Math.PI * 2;
export const SHARD_RADIUS = 44; // wheel units: the dashed ring of the decor layer
const SHARD_FLIGHT_S = 1.2; // real seconds before a piece has left the screen

interface ShardSpec {
  angle: number;
  speed: number;
  spin: number;
  length: number;
  delay: number;
}
const shardSpecs = (): ShardSpec[] => {
  const rng = mulberry32(SEED);
  return Array.from({ length: BLAST.shardCount }, (_, i) => ({
    angle: ((i + (rng() - 0.5) * 0.35) / BLAST.shardCount) * TAU,
    speed: 0.55 + rng() * 0.7,
    spin: (rng() < 0.5 ? -1 : 1) * (240 + rng() * 700),
    length: 6 + rng() * 5,
    delay: rng() * 0.05,
  }));
};
export const SHARDS = shardSpecs();

export interface Shard {
  dist: number; // wheel units from the wheel's centre
  angle: number; // radians, direction of flight
  rot: number; // degrees, orientation of the segment (it starts tangent to the ring)
  alpha: number;
  length: number; // wheel units
}

// Item 22: the decor ring in 24 line segments that leave with the parts. reach is the longest screen side in wheel units.
export function shardAt(i: number, u: number, reach: number, out: Shard = { dist: 0, angle: 0, rot: 0, alpha: 0, length: 0 }): Shard {
  const s = SHARDS[i];
  const live = u >= BLAST_AT;
  const te = Math.max(0, sinceBlast(u) - s.delay);
  const x = Math.min(1, te / SHARD_FLIGHT_S);
  out.angle = s.angle;
  out.dist = SHARD_RADIUS + reach * s.speed * (0.8 * out3(x) + 0.4 * x);
  out.rot = (s.angle * 180) / Math.PI + 90 + s.spin * out2(x);
  out.alpha = live ? 0.9 * (1 - ramp(x, 0.6, 1)) : 0;
  out.length = s.length;
  return out;
}

interface EmberSpec {
  angle: number;
  speed: number;
  drift: number;
  driftAngle: number;
  size: number;
  flicker: number;
  phase: number;
}
const emberSpecs = (): EmberSpec[] => {
  const rng = mulberry32(SEED ^ 0x5a5a);
  return Array.from({ length: BLAST.emberCount }, () => ({
    angle: rng() * TAU,
    speed: 0.6 + rng() * 1.6,
    drift: 0.01 + rng() * 0.035,
    driftAngle: -Math.PI / 2 + (rng() - 0.5) * 1.6,
    size: 2.5 + rng() * 3.5,
    flicker: 5 + rng() * 6,
    phase: rng() * TAU,
  }));
};
export const EMBERS = emberSpecs();
const EMBER_SLOW_S = 0.4; // how fast the burst slows (time constant)

export interface Ember {
  x: number; // px from the blast's centre
  y: number;
  alpha: number;
  size: number; // px
}

// Item 24: 30 specks leave the centre with the blast, slow to a drift and go out after emberS. vmin is the short side of the screen in px.
export function emberAt(i: number, u: number, vmin: number, out: Ember = { x: 0, y: 0, alpha: 0, size: 0 }): Ember {
  const e = EMBERS[i];
  const t = sinceBlast(u);
  if (u < BLAST_AT || t >= BLAST.emberS) {
    out.alpha = 0;
    return out;
  }
  const run = e.speed * vmin * EMBER_SLOW_S * (1 - Math.exp(-t / EMBER_SLOW_S));
  const dx = e.drift * vmin * t;
  out.x = Math.cos(e.angle) * run + Math.cos(e.driftAngle) * dx;
  out.y = Math.sin(e.angle) * run + Math.sin(e.driftAngle) * dx;
  const life = t / BLAST.emberS;
  out.alpha = (1 - ramp(life, 0.55, 1)) * (0.7 + 0.3 * Math.sin(t * e.flicker + e.phase));
  out.size = e.size * (1 - 0.6 * life);
  return out;
}
