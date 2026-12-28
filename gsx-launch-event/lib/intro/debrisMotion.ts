import { clamp01 } from "./math";
import { beatTimes } from "./charge";
import type { Shards } from "./debris";
import { mulberry32 } from "./rng";
import { DEBRIS, MOTION } from "./tuning";

// Motion of the debris (points 31-40, 53, 54, 71-80). Pure functions and tables built from a seed: nothing here reads the clock, the DOM or Math.random, so a seek gives exactly what playing gives.

const TAU = Math.PI * 2;
export const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const smooth = (x: number) => x * x * (3 - 2 * x);
export const wrapPi = (a: number) => a - TAU * Math.round(a / TAU);

// Per-shard parameters live in one Float32Array with this stride; the flags say what special thing a piece does.
export const MO = 18;
export const M = { DELAY: 0, CURVE: 1, TAX: 2, TAY: 3, TWX: 4, TWY: 5, TPX: 6, TPY: 7, SPIN: 8, WOB: 9, WOBF: 10, DRIFT: 11, DW1: 12, DW2: 13, DP: 14, BOUNCE: 15, QA: 16 } as const;
export const FLAG = { ORBIT: 1, REVERSE: 2, BOUNCE: 4, GRAZE: 8, FLY: 16 } as const;

// Authoring seconds. The entry ends at 1.0, the wheel hangs still until 1.0 + freezeS, then the pulls begin.
export const ENTRY_END = 1;
export const freezeEnd = () => ENTRY_END + MOTION.freezeS;

// ---- 71, 72, 76, 77: waves and timing ----------------------------------------------------------

// The lub of the heartbeat that falls in the middle of the attach window; the middle wave is pulled onto it.
export function beatAnchor() {
  let best = 1.95;
  let gap = 0.2;
  for (const b of beatTimes()) {
    if (Math.abs(b - 1.95) < gap) {
      gap = Math.abs(b - 1.95);
      best = b;
    }
  }
  return best;
}

// Attach windows of the three waves (big, mid, dust) in authoring seconds: a soft overlap, the last one ending where the quiet gap before the final piece begins.
export function waveWindows(hi: number) {
  const b = beatAnchor();
  return [
    [1.6, b - 0.06],
    [b - 0.04, b + 0.08],
    [b + 0.08, hi],
  ] as const;
}

const WAVE_OF_LAYER = [2, 1, 0] as const; // layer 2 (near, big) lands first, layer 0 (far, small) last

// Fills in everything the motion needs; called by makeShards on rich tiers once the roles are set. Uses its own seeded stream, so no other table moves.
export function assignMotion(s: Shards) {
  const n = s.n;
  s.mo = new Float32Array(n * MO);
  s.flags = new Uint8Array(n);
  s.slotA = new Float32Array(n);
  s.slotRot = new Float32Array(n);
  if (!s.rich || n < 8) return;
  const r = mulberry32((s.seed ^ 0x6d0710) >>> 0);
  const lastLand = 2.3;
  const hi = lastLand - DEBRIS.finalGapS;
  const win = waveWindows(hi);
  const anchor = beatAnchor();
  const idx = Array.from({ length: n }, (_, i) => i);
  const final = idx.find((i) => s.final[i]) ?? -1;
  const megas = idx.filter((i) => s.hero[i] && i !== final && s.big[i] > 1.5);
  const fly = megas.length ? megas[0] : -1;

  // Waves by depth layer: each piece gets a rank inside its wave, and its attach second speeds up through the wave.
  const waves: number[][] = [[], [], []];
  for (const i of idx) if (i !== final && !(s.hero[i] && s.big[i] > 1.5)) waves[WAVE_OF_LAYER[s.layer[i]]].push(i);
  const key = new Float32Array(n);
  for (let i = 0; i < n; i++) key[i] = r();
  waves.forEach((list, w) => {
    list.sort((a, b) => key[a] - key[b] || a - b);
    const m = list.length;
    list.forEach((i, rank) => {
      const u = (rank + 0.5) / m;
      let t1 = win[w][0] + (win[w][1] - win[w][0]) * u ** 0.75;
      if (w === 1) t1 = anchor + (t1 - anchor) * (1 - MOTION.waveLock);
      s.t1[i] = Math.min(hi, Math.max(1.55, t1));
    });
  });
  // Pull start: held until the freeze is over, then staggered by wave so every window stays at least 0.3 s long.
  const t00 = freezeEnd();
  for (const i of idx) {
    if (i === final) {
      s.t0[i] = t00;
      continue;
    }
    if (s.hero[i] && s.big[i] > 1.5) {
      s.t0[i] = t00 + (i === fly ? 0.08 : 0.02 + r() * 0.04);
      s.t1[i] = Math.max(s.t1[i], s.t0[i] + 0.55);
      continue;
    }
    const wave = WAVE_OF_LAYER[s.layer[i]];
    const spread = wave === 0 ? 0.05 : wave === 1 ? 0.22 : 0.4;
    s.t0[i] = Math.min(t00 + r() * spread, s.t1[i] - 0.3);
  }

  // Roles: pieces that behave specially, picked from a seeded shuffle.
  const pool = (test: (i: number) => boolean) => idx.filter((i) => i !== final && i !== fly && !s.hero[i] && s.outside[i] && !s.flags[i] && test(i)).sort((a, b) => key[a] - key[b] || a - b);
  const take = (list: number[], count: number, flag: number) => {
    for (const i of list.slice(0, count)) s.flags[i] |= flag;
  };
  const longWindow = (i: number) => s.t1[i] >= 1.9;
  const orbit = pool((i) => s.layer[i] === 1 && longWindow(i)).slice(0, MOTION.orbiters);
  for (const i of orbit) {
    s.flags[i] |= FLAG.ORBIT;
    s.t0[i] = t00;
  }
  take(pool((i) => s.layer[i] >= 1), MOTION.reversers, FLAG.REVERSE);
  take(pool(() => true), MOTION.bouncers, FLAG.BOUNCE);
  take(pool((i) => s.layer[i] === 2), MOTION.grazers, FLAG.GRAZE);
  if (fly >= 0) {
    s.flags[fly] |= FLAG.FLY;
    s.t0[fly] = Math.max(s.t0[fly], MOTION.flyArriveS + 0.06);
  }

  // Slots (53): the pieces sorted by entry angle take evenly spaced places around the core, so the set reassembles as a ring. Each piece swirls on to its own slot.
  // Two interleaved rings, one swirled on a quarter turn one way and one the other, so the cloud winds in from both sides.
  const byAngle = idx.slice().sort((a, b) => ((s.a0[a] % TAU) + TAU) % TAU - (((s.a0[b] % TAU) + TAU) % TAU) || a - b);
  const SWIRL = 1.15;
  const ring = [Math.ceil(n / 2), Math.floor(n / 2)];
  byAngle.forEach((i, k) => {
    const par = k % 2;
    const j = (k - par) / 2;
    const slot = ((j + (par ? 0.75 : 0.25)) / ring[par]) * TAU + (par ? -SWIRL : SWIRL);
    let d = wrapPi(slot - s.a0[i]);
    if (Math.abs(d) < 0.6) d = d < 0 ? -0.6 : 0.6;
    s.swirl[i] = d;
    s.slotA[i] = s.a0[i] + d;
    s.slotRot[i] = s.slotA[i] + Math.PI / 2;
  });

  // Per-piece parameters.
  for (const i of idx) {
    const o = i * MO;
    const m = s.mo;
    const hero = s.hero[i] === 1;
    if (s.outside[i] && !hero) {
      const late = r() < MOTION.lateShare;
      m[o + M.DELAY] = late ? MOTION.lateDelayS * (0.8 + r() * 0.2) : r() * MOTION.entryDelayS;
    }
    if (s.outside[i]) m[o + M.CURVE] = (0.15 + r() * (MOTION.curveMax - 0.15)) * (r() < 0.5 ? -1 : 1);
    const tumbles = r() < MOTION.tiltShare || i === fly;
    m[o + M.TAX] = tumbles ? 0.5 + r() * (MOTION.tiltMax - 0.5) : 0.1 + r() * 0.2;
    m[o + M.TAY] = tumbles ? 0.5 + r() * (MOTION.tiltMax - 0.5) : 0.1 + r() * 0.2;
    m[o + M.TWX] = 3 + r() * 4;
    m[o + M.TWY] = 3 + r() * 4;
    m[o + M.TPX] = r() * TAU;
    m[o + M.TPY] = r() * TAU;
    const cls = r();
    m[o + M.SPIN] = hero ? 1 : cls < 0.2 ? 0.3 : cls < 0.65 ? 1 : 1.7;
    const wobbles = r() < MOTION.wobbleShare;
    m[o + M.WOB] = wobbles ? 0.12 + r() * 0.33 : 0;
    m[o + M.WOBF] = 6 + r() * 6;
    m[o + M.DRIFT] = 0.5 + r() * MOTION.driftUnits;
    m[o + M.DW1] = 1.1 + r() * 1.3;
    m[o + M.DW2] = 0.8 + r() * 1.3;
    m[o + M.DP] = r() * TAU;
    m[o + M.BOUNCE] = 0.05 + r() * 0.06;
    m[o + M.QA] = 0.15 + r() * 0.25;
  }
}

// ---- 31, 32, 54: tumble, spin, slot alignment --------------------------------------------------

// Tilt of a piece around the two screen axes at second t. The tilt dies away as the piece nears its slot, so it lands flat.
export function tilt(m: Float32Array, i: number, t: number, q: number, floor: number, out: { fx: number; fy: number; face: number }) {
  const o = i * MO;
  const k = 1 - smooth(ramp(q, 0.45, 1));
  // A second, faster and slightly off-beat wobble rides on each axis, so the tumble precesses instead of repeating a single rock.
  const ax = m[o + M.TAX] * k * (Math.sin(m[o + M.TWX] * t + m[o + M.TPX]) + 0.3 * Math.sin(2.3 * m[o + M.TWX] * t + 2 * m[o + M.TPX]));
  const ay = m[o + M.TAY] * k * (Math.sin(m[o + M.TWY] * t + m[o + M.TPY]) + 0.3 * Math.sin(1.9 * m[o + M.TWY] * t + 2 * m[o + M.TPY]));
  const cx = Math.cos(ax);
  const cy = Math.cos(ay);
  out.fx = Math.max(floor, Math.abs(cy));
  out.fy = Math.max(floor, Math.abs(cx));
  out.face = cx * cy;
  return out;
}

// Spin clock: full speed until 0.7 s, then it slows to a quarter, so the hanging wheel is nearly still.
export function spinClock(t: number) {
  if (t <= 0.7) return t;
  const x = ramp(t, 0.7, 1);
  if (t <= 1) return 0.7 + 0.3 * (x - 0.75 * (x ** 3 - x ** 4 / 2));
  return 0.7 + 0.3 * (1 - 0.75 * 0.5) + 0.25 * (t - 1);
}

// Rotation of a piece: the old free spin (slowed at the hang), then an ease out so it slows before it snaps, a correction that turns it onto its slot's angle, and a small wobble.
export function rotation(s: Shards, i: number, t: number, q: number, e: number, kick: number, kickEnd: number) {
  const base = s.rot0[i];
  const sp = s.spin[i];
  if (!s.rich) return base + sp * 0.25 * t + sp * 3 * e + kick * 1.6 * Math.sign(sp || 1);
  const o = i * MO;
  const mul = s.mo[o + M.SPIN];
  const sgn = Math.sign(sp || 1);
  const free = (tt: number, qq: number, kk: number) => base + mul * sp * 0.25 * spinClock(tt) + mul * sp * 3 * (1 - (1 - qq) ** 3) + kk * 1.6 * sgn;
  const end = free(s.t1[i], 1, kickEnd);
  const delta = wrapPi(s.slotRot[i] - end);
  const w = smooth(ramp(q, 0.3, 1));
  const wob = s.mo[o + M.WOB] * Math.sin(s.mo[o + M.WOBF] * t) * (1 - q) * ramp(t, 0.8, 1.2);
  const snap = q > 0.5 ? 0.1 * Math.sin(TAU * 4 * q) * (1 - q) ** 2 : 0;
  return free(t, q, kick) + delta * w + wob + snap;
}

// ---- 33, 73: zero-gravity drift ----------------------------------------------------------------

// Slow drift in pixels while the wheel hangs; it fades in during the entry and is gone by the time the piece starts its pull.
export function drift(s: Shards, i: number, t: number, unit: number, edge: number, out: { x: number; y: number }) {
  const o = i * MO;
  const env = ramp(t, 0.55, 1) * (1 - ramp(t, s.t0[i], s.t0[i] + 0.15));
  if (env <= 0) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const a = Math.min(s.mo[o + M.DRIFT] * unit, 0.02 * edge) * env;
  out.x = a * Math.sin(s.mo[o + M.DW1] * t + s.mo[o + M.DP]);
  out.y = a * Math.sin(s.mo[o + M.DW2] * t + s.mo[o + M.DP] * 1.7);
  return out;
}

// ---- 35, 75, 79: orbit, reverse, graze ---------------------------------------------------------

// Reverse along the trail: progress backs up by up to a quarter, then carries on, never beyond the same start and end.
export function reverseQ(q: number, qa: number) {
  const w = 0.28;
  if (q <= qa || q >= qa + w) return q;
  return q - 0.11 * Math.sin((Math.PI * (q - qa)) / w) ** 2;
}

// Orbit radius: the piece overshoots inward to 82% of its orbit radius, springs out to it while it goes once around, then plunges to the core.
export function orbitRadius(hold: number, core: number, q: number) {
  const ro = Math.min(Math.max(core * 2.4, hold * 0.5), hold * 0.9);
  if (q < 0.3) return hold + (ro * 0.82 - hold) * smooth(q / 0.3);
  if (q < 0.7) return ro * (0.82 + 0.18 * smooth((q - 0.3) / 0.4));
  const x = (q - 0.7) / 0.3;
  const e = x ** 2.2;
  return ro * (1 - e) + core * e;
}
export const orbitAngle = (q: number) => TAU * smooth(ramp(q, 0.3, 0.7));

// A piece that grazes the lens swells to 1.7 times its size and back while it is pulled.
export const grazeScale = (q: number) => 1 + (MOTION.grazeScale - 1) * Math.sin(Math.PI * ramp(q, 0.12, 0.5)) ** 2;

// ---- 74, 78: the hero that crosses the screen centre in slow motion ----------------------------

// Hermite knots (second, progress, speed): quick at first, slow while it crosses the centre, then a short settle into place. `uc` is the progress at which it is over the centre.
export function flyProgress(t: number, uc: number) {
  const end = MOTION.flyArriveS;
  const slow = MOTION.flySlow;
  const a = MOTION.flyCrossS - 0.18;
  const b = MOTION.flyCrossS + 0.18;
  const ua = Math.max(0.02, uc - slow * 0.18);
  const ub = Math.min(0.98, uc + slow * 0.18);
  const knots: [number, number, number][] = [
    [0, 0, 0.1],
    [a, ua, slow],
    [b, ub, slow],
    [end, 1, 0],
  ];
  if (t <= 0) return 0;
  if (t >= end) return 1;
  let k = 0;
  while (k < 2 && t > knots[k + 1][0]) k++;
  const [t0, u0, v0] = knots[k];
  const [t1, u1, v1] = knots[k + 1];
  const h = t1 - t0;
  const x = (t - t0) / h;
  const x2 = x * x;
  const x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * u0 + (x3 - 2 * x2 + x) * h * v0 + (-2 * x3 + 3 * x2) * u1 + (x3 - x2) * h * v1;
}

// ---- 36: pieces bump each other ----------------------------------------------------------------

export interface Bump {
  a: number;
  b: number;
  t: number;
  x: number;
  y: number;
  nx: number;
  ny: number;
}

// Scans the flight in 30 ms steps and picks at most `bumpMax` first contacts, one per piece, at least 40 ms apart. `sample` fills, for second t, each piece's offset from the wheel centre in units, its contact radius in units, and whether it may collide.
export function detectBumps(n: number, from: number, to: number, sample: (t: number, x: Float32Array, y: Float32Array, rad: Float32Array, ok: Uint8Array, group: Uint8Array) => void) {
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  const rad = new Float32Array(n);
  const ok = new Uint8Array(n);
  const group = new Uint8Array(n);
  const used = new Uint8Array(n);
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  const rest = new Set<number>();
  const list: Bump[] = [];
  let last = -1;
  let first = true;
  for (let t = from; t <= to && list.length < MOTION.bumpMax; t += 0.03) {
    sample(t, x, y, rad, ok, group);
    let best = -1;
    let bi = 0;
    let bj = 0;
    for (let i = 0; i < n; i++) {
      if (!ok[i] || used[i]) continue;
      for (let j = i + 1; j < n; j++) {
        if (!ok[j] || used[j] || group[i] !== group[j]) continue;
        const dx = x[j] - x[i];
        const dy = y[j] - y[i];
        const reach = (rad[i] + rad[j]) * 0.8;
        const d2 = dx * dx + dy * dy;
        if (d2 > reach * reach) continue;
        // Pieces that already overlap while the wheel hangs do not count; a bump needs the two to be closing.
        if (first) {
          rest.add(i * n + j);
          continue;
        }
        if (rest.has(i * n + j)) continue;
        const pdx = px[j] - px[i];
        const pdy = py[j] - py[i];
        if (Math.sqrt(d2) > Math.hypot(pdx, pdy) - 0.05) continue;
        const depth = reach - Math.sqrt(d2);
        if (depth > best) {
          best = depth;
          bi = i;
          bj = j;
        }
      }
    }
    px.set(x);
    py.set(y);
    if (first) {
      first = false;
      continue;
    }
    if (best < 0 || t - last < 0.08) continue;
    const dx = x[bj] - x[bi];
    const dy = y[bj] - y[bi];
    const d = Math.hypot(dx, dy) || 1;
    list.push({ a: bi, b: bj, t, x: (x[bi] + x[bj]) / 2, y: (y[bi] + y[bj]) / 2, nx: dx / d, ny: dy / d });
    used[bi] = 1;
    used[bj] = 1;
    last = t;
  }
  return list;
}

// How far a bump pushes a piece at second t (a unit-less kick: rises to 1 at 40 ms, gone by bumpS).
export function bumpKick(b: Bump, t: number) {
  const tau = t - b.t;
  if (tau < 0 || tau >= MOTION.bumpS) return 0;
  const k = (tau / 0.04) * Math.exp(1 - tau / 0.04);
  return k * (1 - ramp(tau, MOTION.bumpS * 0.6, MOTION.bumpS));
}

// ---- 40: huge out-of-focus pieces whooshing past the lens --------------------------------------

export interface Whoosh {
  alive: boolean;
  x: number;
  y: number;
  rot: number;
  size: number;
  alpha: number;
}

// Three of them, in screen fractions: from, to, size as a fraction of the screen height, seconds.
const WHOOSHES = [
  { x0: -0.2, y0: 0.15, x1: 1.25, y1: 0.7, size: 0.8, t0: 0.34, t1: 0.9, spin: 0.9, geo: 1 },
  { x0: 1.2, y0: 0.9, x1: -0.3, y1: 0.35, size: 0.62, t0: 0.62, t1: 1.12, spin: -1.3, geo: 5 },
  { x0: 0.3, y0: 1.3, x1: 0.85, y1: -0.35, size: 0.95, t0: 1.8, t1: 2.22, spin: 0.6, geo: 9 },
] as const;
export const WHOOSH_COUNT = WHOOSHES.length;
export const whooshGeo = (k: number) => WHOOSHES[k].geo;

export function whooshAt(k: number, t: number, w: number, h: number, out: Whoosh): Whoosh {
  const p = WHOOSHES[k];
  const u = ramp(t, p.t0, p.t1);
  out.alive = t > p.t0 && t < p.t1;
  const e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2; // quick through the middle
  const m = 0.45 * e + 0.55 * u;
  out.x = (p.x0 + (p.x1 - p.x0) * m) * w;
  out.y = (p.y0 + (p.y1 - p.y0) * m) * h;
  out.rot = p.spin * (t - p.t0) * 1.4;
  out.size = p.size * h;
  out.alpha = MOTION.whooshAlpha * Math.sin(Math.PI * u) ** 0.7;
  return out;
}

// ---- 39: camera sway, in pixels, per depth layer -----------------------------------------------

const SWAY = [-0.5, 0, 1] as const; // far layer moves against the sway, near layer with it, more
export function swayShift(layer: number, t: number, unit: number, out: { x: number; y: number }) {
  const a = (MOTION.swayUnits * unit * SWAY[layer]) * ramp(t, 0.2, 0.9);
  out.x = a * (Math.sin(0.9 * t + 0.4) * 0.65 + Math.sin(1.7 * t + 2) * 0.35);
  out.y = a * 0.6 * (Math.sin(1.3 * t + 1.1) * 0.7 + Math.sin(2.3 * t) * 0.3);
  return out;
}

// ---- 80: the last piece comes, everything else dims -------------------------------------------

// 0 to `finalDimMax` over the 0.3 s before the final piece lands; it lets go right as the piece lands.
export function finalDim(t: number, landsAt: number) {
  const s = MOTION.finalDimS;
  return MOTION.finalDimMax * smooth(ramp(t, landsAt - s, landsAt - s + 0.08)) * (1 - smooth(ramp(t, landsAt, landsAt + 0.08)));
}

// ---- drawing helper ----------------------------------------------------------------------------

// Matrix of a piece: spin, then the tilt's foreshortening, then the size, then a stretch along the velocity (motion blur). Returns the stretch used so the caller can thin the alpha.
export function poseMatrix(out: number[], rot: number, size: number, fx: number, fy: number, vx: number, vy: number, stretch: number) {
  const c = Math.cos(rot) * size;
  const sn = Math.sin(rot) * size;
  let a = c * fx;
  let b = sn * fx;
  let cc = -sn * fy;
  let d = c * fy;
  if (stretch > 1.01) {
    const sp = Math.hypot(vx, vy) || 1;
    const ux = vx / sp;
    const uy = vy / sp;
    const g = stretch - 1;
    const pa = ux * a + uy * b;
    const pc = ux * cc + uy * d;
    a += g * ux * pa;
    b += g * uy * pa;
    cc += g * ux * pc;
    d += g * uy * pc;
  }
  out[0] = a;
  out[1] = b;
  out[2] = cc;
  out[3] = d;
  return out;
}

// Stretch factor: the piece's length plus the distance it moves during the shutter, over its length; capped.
export function blurStretch(speedPxPerS: number, lengthPx: number, gain = 1) {
  if (MOTION.blurShutterS <= 0 || lengthPx <= 0) return 1;
  return 1 + Math.min(MOTION.blurMax, (speedPxPerS * MOTION.blurShutterS * gain) / lengthPx);
}

// Item 692: the shutter opens wider on the first frames after the freeze (second 1, when the pull starts) and settles back to normal, so the first movement reads as a sudden start. 1 before the freeze ends and after the window.
export function smearGain(t: number) {
  if (MOTION.smearGain <= 1 || t < 1) return 1;
  return 1 + (MOTION.smearGain - 1) * (1 - ramp(t, 1, 1 + MOTION.smearS));
}
