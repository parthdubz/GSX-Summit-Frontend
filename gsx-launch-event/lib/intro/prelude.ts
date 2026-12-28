import { ramp, shakeOffset } from "./camera";
import { mulberry32 } from "./rng";
import { INTRO_SECONDS, OPEN, PRELUDE_S, TOTAL } from "./tuning";

// The opening before the old first frame: a single point of light, the point blooms into the assembled wheel while it spins up to a very high speed, then it blasts apart into the frozen cloud the main timeline starts from. Times are authoring seconds from 0 to PRELUDE_S; every value is a pure function of them, so scrubbing agrees with playing.
export const PRE = {
  dotIn: 0.28, // the point fades in over this long
  bloomFrom: 0.5, // the wheel starts to grow out of the point
  bloomTo: 1.3,
  spinFrom: 0.5,
  blastAt: 1.6, // the blast: parts leave, the screen flashes
  blastSeconds: 0.34, // parts travel to the frozen cloud
  turns: 12, // whole turns of the wheel between spinFrom and the end, so it ends upright
  flashPeak: 0.9, // one single flash, never repeated
  flashRise: 0.06,
  flashHold: 0.1,
  flashFall: 0.3, // hold + fall must end by PRELUDE_S, the beat stops writing the flash after that
  shakeUnits: 0.012, // of the short side, at the blast
} as const;

const out2 = (x: number) => 1 - (1 - x) * (1 - x);
const out3 = (x: number) => 1 - Math.pow(1 - x, 3);
const in2 = (x: number) => x * x;

// Share of the whole spin done at time u: speeding up with the square until the blast, then slowing to a stop by the end of the prelude.
export function spinFraction(u: number) {
  const span = PRELUDE_S - PRE.spinFrom;
  const s = Math.min(1, Math.max(0, (u - PRE.spinFrom) / span));
  const sb = (PRE.blastAt - PRE.spinFrom) / span;
  const total = sb / 3 + (1 - sb) / 2;
  const done = s < sb ? (s * s * s) / (3 * sb * sb) : sb / 3 + (s - sb) - ((s - sb) * (s - sb)) / (2 * (1 - sb));
  return done / total;
}

// Degrees per authoring second at time u; peaks at the blast.
export function spinSpeed(u: number) {
  const span = PRELUDE_S - PRE.spinFrom;
  const s = (u - PRE.spinFrom) / span;
  if (s <= 0 || s >= 1) return 0;
  const sb = (PRE.blastAt - PRE.spinFrom) / span;
  const total = sb / 3 + (1 - sb) / 2;
  const w = s < sb ? (s / sb) * (s / sb) : 1 - (s - sb) / (1 - sb);
  return (360 * PRE.turns * w) / total / span;
}

export interface PreludeState {
  dot: number; // opacity of the point of light
  dotScale: number;
  grow: number; // 0.012 (a point) to 1 (full size): multiplies the wheel's scale
  rot: number; // degrees
  decor: number;
  core: number; // core glow while it spins
  blast: number; // 0 assembled, 1 fully blown apart
  flash: number; // white overlay opacity
  shake: number; // amplitude as a share of the blast's strength
}

export function preludeAt(u: number): PreludeState {
  const bloom = ramp(u, PRE.bloomFrom, PRE.bloomTo);
  const blast = ramp(u, PRE.blastAt, PRE.blastAt + PRE.blastSeconds);
  const f0 = PRE.blastAt - PRE.flashRise;
  const rise = ramp(u, f0, PRE.blastAt);
  const fall = ramp(u, PRE.blastAt + PRE.flashHold, PRE.blastAt + PRE.flashHold + PRE.flashFall);
  const dotFade = 1 - ramp(u, 0.7, 1.1);
  return {
    dot: out2(ramp(u, 0, PRE.dotIn)) * dotFade,
    dotScale: (1 + 0.18 * Math.sin(u * 22)) * (1 + 2.2 * ramp(u, 0.5, 1.0)),
    grow: 0.012 + 0.988 * out3(bloom),
    rot: 360 * PRE.turns * spinFraction(u),
    decor: ramp(u, 0.7, 1.2) * (1 - ramp(u, PRE.blastAt, PRE.blastAt + 0.2)),
    core: 0.9 * out2(ramp(u, 0.9, 1.5)) * (1 - ramp(u, PRE.blastAt, PRE.blastAt + 0.3)),
    blast: out3(blast),
    flash: PRE.flashPeak * in2(rise) * (1 - out2(fall)),
    shake: u >= PRE.blastAt ? Math.pow(1 - ramp(u, PRE.blastAt, PRE.blastAt + 0.45), 2) : 0,
  };
}

export const preludeShake = (u: number, short: number, strength: number) => shakeOffset(u, PRE.shakeUnits * short * strength);

// ---- Opening details (items 2 to 5, 9 to 12, 14, 15). All pure functions of the authoring second u. ----

const frac = (x: number) => x - Math.floor(x);
const smooth = (x: number) => x * x * (3 - 2 * x);
// Real seconds one authoring second takes in the full cut.
export const REAL_PER_AUTH = INTRO_SECONDS / (TOTAL + PRELUDE_S);
// Spin speed in degrees per real second.
export const spinDps = (u: number) => spinSpeed(u) / REAL_PER_AUTH;
const PEAK_SPEED = spinSpeed(PRE.blastAt);

// The specks that drift toward the point: angle, start distance (vmin), start offset and brightness, fixed.
export const DUST = (() => {
  const rnd = mulberry32(0xd057);
  return Array.from({ length: OPEN.dustCount }, (_, i) => ({
    a: (i / OPEN.dustCount) * 360 + (rnd() - 0.5) * 18,
    r: 22 + rnd() * 16,
    o: rnd() * 0.5,
    s: 0.3 + rnd() * 0.3,
  }));
})();

// Authoring second at which the spin passes OPEN.sparkFromShare of its peak (it rises with the square of time until the blast).
const SPARK_FROM = (() => {
  const span = PRELUDE_S - PRE.spinFrom;
  const sb = (PRE.blastAt - PRE.spinFrom) / span;
  return PRE.spinFrom + sb * Math.sqrt(OPEN.sparkFromShare) * span;
})();

// Rim sparks: born between SPARK_FROM and just before the blast, denser as the speed rises. theta is where on the rim a spark leaves (turns), v how fast it travels (rim radii per authoring second), lift its outward drift.
export const SPARKS = (() => {
  const rnd = mulberry32(0x5ba4);
  const last = PRE.blastAt - 0.02;
  return Array.from({ length: OPEN.sparkCount }, (_, i) => ({
    born: SPARK_FROM + (last - SPARK_FROM) * Math.sqrt((i + 0.5) / OPEN.sparkCount),
    theta: rnd(),
    v: 1.1 + rnd() * 1.1,
    lift: 0.05 + rnd() * 0.2,
    len: 0.05 + rnd() * 0.09,
  }));
})();

export interface SparkState {
  alive: boolean;
  x: number; // offset from the wheel's centre, in rim radii
  y: number;
  angle: number; // degrees, along the direction of travel
  alpha: number;
  len: number; // rim radii
}

// One spark at time u: it leaves the rim along the tangent of the spin (clockwise) and fades.
export function sparkAt(i: number, u: number): SparkState {
  const s = SPARKS[i];
  const age = u - s.born;
  const dead = { alive: false, x: 0, y: 0, angle: 0, alpha: 0, len: 0 };
  if (age < 0 || age > OPEN.sparkLifeS) return dead;
  const q = age / OPEN.sparkLifeS;
  const th = 2 * Math.PI * s.theta;
  // Screen angle th is measured clockwise from the top; the clockwise tangent there is (cos th, sin th) in y-down screen units.
  const tx = Math.cos(th);
  const ty = Math.sin(th);
  const rx = Math.sin(th);
  const ry = -Math.cos(th);
  const d = s.v * age;
  const out = s.lift * age;
  return {
    alive: true,
    x: rx + tx * d + rx * out,
    y: ry + ty * d + ry * out,
    angle: (Math.atan2(ty + ry * s.lift, tx + rx * s.lift) * 180) / Math.PI,
    alpha: 1 - q * q,
    len: s.len,
  };
}

export interface OpeningState {
  dotGlow: number; // multiplies the point's glow radius (1 at rest)
  dotScale: number;
  dust: number; // 0..1 progress of the dust ring
  streak: number; // horizontal extent 0..1
  streakAlpha: number;
  vignette: number; // 1 darkest
  ghost: number; // opacity of the spin ghost, 0..ghostMax
  bolts: number; // 1 visible, 0 faded (wagon-wheel guard)
  leds: number[]; // six arcs, 0..1
  heat: number; // 0 violet, 1 white-hot
  push: number; // extra camera scale, 0 to pushIn
  sparkOn: boolean;
}

// Two heartbeats, each a quick swell and release; the second a little stronger.
export function heartbeat(u: number) {
  let best = 0;
  for (let j = 0; j < 2; j++) {
    const x = (u - OPEN.beatFirstS - j * OPEN.beatS) / OPEN.beatLenS;
    if (x > 0 && x < 1) best = Math.max(best, Math.pow(Math.sin(Math.PI * x), 2) * (j ? 1 : 0.8));
  }
  return best;
}

export function openingAt(u: number): OpeningState {
  const beat = heartbeat(u);
  const bloom = ramp(u, PRE.bloomFrom, PRE.bloomTo);
  const dps = spinDps(u);
  const perFrame = dps / 60;
  const tps = dps / 360;
  const calm = 1 - smooth(ramp(tps, OPEN.ledFlickerTps, OPEN.ledCalmTps));
  const ledBase = OPEN.ledBase * ramp(u, 0.8, 1.3) * (1 - ramp(u, PRE.blastAt, PRE.blastAt + 0.2));
  const rot = 360 * PRE.turns * spinFraction(u);
  const leds = Array.from({ length: 6 }, (_, k) => {
    const decay = Math.max(0, 1 - frac(rot / 360 - k / 6) * 6);
    return ledBase * (0.35 + 0.65 * calm * decay * decay);
  });
  const sx = ramp(u, OPEN.streakFromS, OPEN.streakToS);
  const lead = ramp(u, PRE.spinFrom, PRE.blastAt);
  return {
    dotGlow: 1 + OPEN.beatGlow * beat,
    dotScale: (1 + 0.25 * beat) * (1 + 2.2 * ramp(u, 0.5, 1.0)),
    dust: ramp(u, OPEN.dustFromS, OPEN.dustToS),
    streak: Math.sin(Math.PI * sx),
    streakAlpha: OPEN.streakAlpha * Math.sin(Math.PI * sx),
    vignette: (1 - OPEN.vignetteOpen * out2(bloom)) * (1 - ramp(u, PRE.blastAt + 0.1, PRELUDE_S)),
    ghost: Math.min(OPEN.ghostMax, (OPEN.ghostPerKdps * dps) / 1000) * (1 - ramp(u, PRE.blastAt, PRE.blastAt + 0.15)),
    bolts: 1 - smooth(ramp(perFrame, OPEN.boltFadeFrom, OPEN.boltFadeTo)),
    leds,
    heat: Math.pow(Math.min(1, spinSpeed(u) / PEAK_SPEED), 1.4) * (1 - ramp(u, PRE.blastAt, PRE.blastAt + 0.25)),
    push: OPEN.pushIn * lead * lead * (1 - smooth(ramp(u, PRE.blastAt, PRELUDE_S))),
    sparkOn: u >= SPARK_FROM && u <= PRE.blastAt + OPEN.sparkLifeS,
  };
}
