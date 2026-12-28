import { clamp01, edgePx } from "./math";
import { isDebugSearch } from "./debugFlag";
import { arcBrightness, arcStep } from "./arcs";
import { chainNudge } from "./chainNudge";
import { assignMotion, blurStretch, smearGain, bumpKick, detectBumps, drift, finalDim, FLAG, flyProgress, freezeEnd, grazeScale, M, MO, orbitAngle, orbitRadius, reverseQ, rotation, swayShift, tilt, whooshAt, whooshGeo, WHOOSH_COUNT, type Bump, type Whoosh } from "./debrisMotion";
import type { LandHit } from "./camera";
import { heatColor, type Rgb } from "./heat";
import { createPlateSprite, type PlateSprite } from "./nameplate";
import { quality, type Tier } from "./quality";
import { SEEDS, mulberry32 } from "./rng";
import { emberAlpha, emberRadius, fxTime, makeEmbers, PULSE_S, ramp } from "./pulse";
import { createPropBank, emptyProps, makeProps, newBase, parsePropFlags, newPropPose, PROP_BUMP_R, PROP_TYPES, propBaseAt, propState, type HostAt, type PropBank, type PropPose, type Props } from "./props";
import { buildPropEvents, emptyEvents, jag, localHeat, propArcMax, type PropEvents } from "./propFx";
import { detectContacts, newContacts, type PropContacts } from "./propMotion";
import { newPropShade, propHeat, propShade } from "./propLight";
import { makeGeometry, type ShardGeo } from "./shardGeometry";
import { bornOf, createBank, crumbOf, freshColors, FRESH_STEPS, freshGlow, pieceScale, thicknessOf, type Bank } from "./shardSprite";
import { DEBRIS, FX, MOTION, RENDER, SWARM } from "./tuning";

export const DEBRIS_FULL = FX.debrisFull;
export const DEBRIS_LITE = FX.debrisLite;
export const DEBRIS_MINIMAL = FX.debrisMinimal;
export const CORE_R = 12;
const TAU = Math.PI * 2;

// Share of the count kept for a window of this size: thinned a little on small screens (never below 60%, never above 1). Max mode (?intro=on&full) keeps all of it, so a normal browser window shows the same cloud as F11.
export const areaFactor = (width: number, height: number) => (quality.max() ? 1 : Math.min(1, Math.max(FX.debrisAreaMin, (width * height) / FX.debrisRefArea)));

// Shards per tier, thinned a little on small screens (see areaFactor).
export function debrisCount(tier: Tier, width: number, height: number) {
  const base = tier === "full" ? FX.debrisFull : tier === "lite" ? FX.debrisLite : FX.debrisMinimal;
  return Math.round(base * areaFactor(width, height));
}

export const EMBERS = { full: FX.emberCount, lite: 12, minimal: 6 } as const;

// Small chunks (kind 3) are drawn larger so they still read as debris.
const KIND_SCALE = [1, 1.1, 0.9, 1.8] as const;
// Far (small, dim, slow), mid, near (large, bright, fast): size range, opacity and how much the camera's zoom moves them.
const LAYERS = [
  { lo: 0.7, hi: 0.95, alpha: 0.5, parallax: -0.4, late: 0.12 },
  { lo: 0.9, hi: 1.2, alpha: 0.82, parallax: 0, late: 0 },
  { lo: 1.1, hi: 1.4, alpha: 1, parallax: 0.55, late: -0.05 },
] as const;
const LAYER_PATTERN = [0, 0, 1, 1, 1, 1, 2, 2] as const;
const CORNERS = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4] as const;
const RICOCHET = 0.12;

export interface Shards {
  n: number;
  a0: Float32Array;
  startFrac: Float32Array;
  holdFrac: Float32Array;
  size: Float32Array;
  rot0: Float32Array;
  spin: Float32Array;
  swirl: Float32Array;
  t0: Float32Array;
  t1: Float32Array;
  kind: Uint8Array;
  big: Float32Array;
  final: Uint8Array;
  layer: Uint8Array;
  hero: Uint8Array;
  outside: Uint8Array;
  order: Uint16Array;
  backCount: number;
  seed: number;
  rich: boolean;
  // Motion tables (debrisMotion.ts): per-piece parameters, role flags, and each piece's own slot around the core (its angle, and the rotation that fits it).
  mo: Float32Array;
  flags: Uint8Array;
  slotA: Float32Array;
  slotRot: Float32Array;
}

// Struct-of-arrays, seeded, built once per count. Six in seven shards start beyond the screen edge and fly in; only one in seven hangs in view as the frozen cloud.
export function makeShards(count: number, seed: number = SEEDS.debris, rich = true): Shards {
  const rnd = mulberry32(seed);
  const s: Shards = {
    n: count,
    a0: new Float32Array(count),
    startFrac: new Float32Array(count),
    holdFrac: new Float32Array(count),
    size: new Float32Array(count),
    rot0: new Float32Array(count),
    spin: new Float32Array(count),
    swirl: new Float32Array(count),
    t0: new Float32Array(count),
    t1: new Float32Array(count),
    kind: new Uint8Array(count),
    big: new Float32Array(count).fill(1),
    final: new Uint8Array(count),
    layer: new Uint8Array(count),
    hero: new Uint8Array(count),
    outside: new Uint8Array(count),
    order: new Uint16Array(count),
    backCount: 0,
    seed,
    rich,
    mo: new Float32Array(0),
    flags: new Uint8Array(count),
    slotA: new Float32Array(count),
    slotRot: new Float32Array(count),
  };
  let heroes = 0;
  for (let i = 0; i < count; i++) {
    const outside = i % 7 !== 0;
    const layer = LAYER_PATTERN[(i * 3 + Math.floor(i / 4)) % LAYER_PATTERN.length];
    const kind = i % 4;
    const spec = LAYERS[layer];
    // Entry directions lean toward the four corners, where there is the most room to come from.
    s.a0[i] = rnd() < 0.6 ? CORNERS[Math.floor(rnd() * 4)] + (rnd() - 0.5) * 0.9 : rnd() * TAU;
    const hold = outside ? 0.62 + rnd() * 0.35 : 0.15 + rnd() * 0.6;
    s.holdFrac[i] = hold;
    s.startFrac[i] = outside ? 1.08 + rnd() * 0.45 : hold;
    s.size[i] = spec.lo + rnd() * (spec.hi - spec.lo);
    s.rot0[i] = rnd() * TAU;
    s.spin[i] = (rnd() - 0.5) * 9;
    s.swirl[i] = (0.9 + rnd() * 1.5) * (i % 2 ? 1 : -1);
    s.t0[i] = 1 + rnd() * (FX.pullStartMax - 1) + spec.late;
    s.t1[i] = Math.min(2.3, FX.pullEndMin + rnd() * (2.3 - FX.pullEndMin) + spec.late);
    s.kind[i] = kind;
    s.layer[i] = layer;
    s.outside[i] = outside ? 1 : 0;
    if (!rich && layer === 2 && outside && heroes < FX.heroCount) {
      s.hero[i] = 1;
      s.holdFrac[i] = Math.max(hold, 0.8);
      heroes++;
    }
  }
  if (rich) assignRoles(s, rnd);
  assignMotion(s);
  const back = Array.from({ length: count }, (_, i) => i).filter((i) => s.layer[i] < 2);
  const front = Array.from({ length: count }, (_, i) => i).filter((i) => s.layer[i] === 2);
  const byKind = (a: number, b: number) => s.kind[a] - s.kind[b] || a - b;
  s.order.set([...back.sort(byKind), ...front.sort((a, b) => s.big[a] - s.big[b] || byKind(a, b))]);
  s.backCount = back.length;
  return s;
}


// Two mega pieces (three times larger, slow, spinning, in front of the wheel) and the final fragment, a hero slab that lands last, alone, after a quiet gap. Every other shard is absorbed before that gap.
function assignRoles(s: Shards, rnd: () => number) {
  const n = s.n;
  if (n < 4) return;
  const outside = Array.from({ length: n }, (_, i) => i).filter((i) => s.outside[i]);
  const finals = outside.filter((i) => s.kind[i] === 0);
  const final = (finals.length ? finals : outside).reduce((best, i) => (s.t1[i] > s.t1[best] ? i : best));
  const lastLand = 2.3;
  const spread = 2.3 - 1.75;
  const lo = 1.6;
  const hi = lastLand - DEBRIS.finalGapS;
  for (let i = 0; i < n; i++) {
    if (i === final) continue;
    const x = Math.min(1, Math.max(0, (s.t1[i] - 1.75) / spread));
    s.t1[i] = Math.max(lo + x ** 0.6 * (hi - lo), s.t0[i] + 0.25);
  }
  s.final[final] = 1;
  s.hero[final] = 1;
  s.layer[final] = 2;
  s.big[final] = DEBRIS.finalScale;
  s.size[final] = 1.3;
  s.t0[final] = 1.2 + rnd() * 0.1;
  s.t1[final] = lastLand;
  s.holdFrac[final] = Math.max(s.holdFrac[final], 0.8);
  const plates = outside.filter((i) => i !== final && s.kind[i] === 1);
  const megas: number[] = [];
  if (plates.length && DEBRIS.megaCount > 0) megas.push(plates[0]);
  if (plates.length > 1 && DEBRIS.megaCount > 1) {
    const a = s.a0[plates[0]];
    megas.push(plates.slice(1).reduce((best, i) => (Math.cos(s.a0[i] - a) < Math.cos(s.a0[best] - a) ? i : best)));
  }
  megas.forEach((i, k) => {
    s.hero[i] = 1;
    s.layer[i] = 2;
    s.big[i] = DEBRIS.megaScale;
    s.size[i] = 1.15;
    s.spin[i] = (k ? -1 : 1) * (3.2 + rnd() * 1.4);
    s.holdFrac[i] = Math.max(s.holdFrac[i], 0.78);
    s.t0[i] = 1.02 + rnd() * 0.08;
    s.t1[i] = Math.min(hi, 2.0 - k * 0.12);
  });
}

export interface Geometry {
  cx: number;
  cy: number;
  w: number;
  h: number;
  unit: number;
  // The heading's box relative to the wheel's centre (props only, 820/836).
  avoid?: number[] | null;
}

export { edgePx };

export interface ShardPose {
  x: number;
  y: number;
  r: number;
  a: number;
  scale: number;
  rot: number;
  q: number;
  e: number;
  white: number;
  alive: boolean;
  // 3D tumble: how much the piece's two axes are foreshortened (1 flat on, floor edge on), and the sign-carrying facing (negative: showing its back).
  fx: number;
  fy: number;
  face: number;
}

export const newPose = (): ShardPose => ({ x: 0, y: 0, r: 0, a: 0, scale: 1, rot: 0, q: 0, e: 0, white: 0, alive: true, fx: 1, fy: 1, face: 1 });

// Radius at pull progress q for a shard hanging at `hold`; the pull accelerates to the core.
const pull = (hold: number, core: number, q: number) => {
  const e = Math.pow(q, 2.2);
  return hold * (1 - e) + core * e;
};

const driftTmp = { x: 0, y: 0 };
const tiltTmp = { fx: 1, fy: 1, face: 1 };

// Where a piece is, before any bump: the entry (staggered, on a curved arc), the hang, the pull (straight, orbiting, backing up or ricocheting), the tumble and the turn onto its slot.
function baseAt(s: Shards, i: number, t: number, g: Geometry, out: ShardPose): ShardPose {
  const rich = s.rich;
  const o = i * MO;
  const mo = s.mo;
  const fl = rich ? s.flags[i] : 0;
  const a0 = s.a0[i];
  const edge = edgePx(a0, g);
  const core = CORE_R * g.unit;
  const limit = edge * 0.97;
  const hold = Math.min(limit, Math.max(s.holdFrac[i] * edge, FX.holdMinUnits * g.unit));
  const curve = rich ? mo[o + M.CURVE] : 0;
  const delay = rich ? mo[o + M.DELAY] : 0;
  let start = s.outside[i] ? Math.max(hold * 1.02, s.startFrac[i] * edge) : hold;
  if (curve) start = Math.max(start, 1.05 * edgePx(a0 + curve, g));
  const rim = FX.rimUnits * g.unit;
  const flying = (fl & FLAG.FLY) !== 0 && t < MOTION.flyArriveS;
  let q = 0;
  let r: number;
  let ang = a0;
  let kick = 0;
  let kickEnd = 0;
  let px = 0;
  let py = 0;
  if (flying) {
    // The flyby hero: in from the far side, over the screen centre at about 1 s in slow motion, then out to its place and the hang.
    const dx = Math.cos(a0);
    const dy = Math.sin(a0);
    const dS = Math.max(1.12 * edgePx(a0 + Math.PI, g), 1.12 * edge, hold * 1.3);
    const uc = dS / (dS + hold);
    const u = flyProgress(t, uc);
    const along = -dS + u * (dS + hold);
    const side = 0.14 * Math.min(g.w, g.h) * Math.sin(Math.PI * u);
    px = dx * along - dy * side;
    py = dy * along + dx * side;
    r = Math.hypot(px, py);
    ang = Math.atan2(py, px);
  } else if (t < 1) {
    const w = ramp(t, delay, Math.max(delay + 0.25, FX.enterSeconds));
    const eased = 1 - (1 - w) ** 1.6;
    r = start + (hold - start) * eased;
    ang = a0 + curve * (1 - eased);
  } else {
    let qq = ramp(t, s.t0[i], s.t1[i]);
    if (fl & FLAG.REVERSE) qq = reverseQ(qq, mo[o + M.QA]);
    r = fl & FLAG.ORBIT ? orbitRadius(hold, core, qq) : pull(hold, core, qq);
    q = qq;
    const bounce = s.hero[i] ? FX.heroBounce : fl & FLAG.BOUNCE ? mo[o + M.BOUNCE] : 0;
    if (bounce > 0 && hold > rim * 1.25) {
      // Ricochet: the shard reaches the rim, bounces out by a few percent of it, then carries on to the core.
      kickEnd = 1;
      const qc = Math.pow((hold - rim) / (hold - core), 1 / 2.2);
      const win = Math.min(RICOCHET, (1 - qc) * 0.6);
      if (qq >= qc && qq < qc + win) {
        const x = (qq - qc) / win;
        r = rim + bounce * rim * Math.sin(Math.PI * x);
        kick = Math.sin((Math.PI / 2) * x);
        q = qc;
      } else if (qq >= qc + win) {
        const x = (qq - qc - win) / (1 - qc - win);
        r = pull(hold, core, qc + x * (1 - qc));
        kick = 1;
        q = qc + x * (1 - qc);
      }
    }
  }
  const e = Math.pow(q, 2.2);
  if (!flying) {
    ang = t < 1 ? ang : a0 + s.swirl[i] * e + (fl & FLAG.ORBIT ? Math.sign(s.swirl[i] || 1) * orbitAngle(q) : 0);
    // A lateral weave on the way in: zero at both ends (the hang and the slot), a few percent of a radian between, so no two paths are the same curve.
    if (rich && t >= 1) ang += 0.06 * Math.sin(mo[o + M.DW1] * 4 * t + mo[o + M.DP]) * Math.sin(Math.PI * q);
    px = Math.cos(ang) * r;
    py = Math.sin(ang) * r;
  }
  if (rich && !flying) {
    drift(s, i, t, g.unit, edge, driftTmp);
    px += driftTmp.x;
    py += driftTmp.y;
  }
  const squeeze = clamp01((q - 0.85) / 0.15);
  out.r = r;
  out.a = ang;
  out.x = px;
  out.y = py;
  out.q = q;
  out.e = e;
  out.white = squeeze * squeeze;
  out.scale = (1 - 0.55 * e) * (1 - (rich ? 0.75 : 0.85) * squeeze * squeeze) * (fl & FLAG.GRAZE ? grazeScale(q) : 1);
  out.rot = rotation(s, i, t, q, e, kick, kickEnd);
  if (rich) {
    tilt(mo, i, t, q, MOTION.tiltFloor, tiltTmp);
    out.fx = tiltTmp.fx;
    out.fy = tiltTmp.fy;
    out.face = tiltTmp.face;
  } else {
    out.fx = 1;
    out.fy = 1;
    out.face = 1;
  }
  out.alive = !(t >= s.t1[i]);
  return out;
}

// First contacts between pieces (36), found once per screen size by scanning the flight with `baseAt`; at most one per piece. Positions are kept in wheel units.
interface BumpTable {
  w: number;
  h: number;
  list: Bump[];
  of: Int16Array;
}
const BUMPS = new WeakMap<Shards, BumpTable>();
export function bumpsFor(s: Shards, g: Geometry): BumpTable {
  let tab = BUMPS.get(s);
  if (tab && tab.w === g.w && tab.h === g.h) return tab;
  const p = newPose();
  const unit = g.unit || 1;
  const core = CORE_R * unit;
  const list = s.rich && s.n >= 8 && g.w > 0
    ? detectBumps(s.n, freezeEnd(), 2.1, (t, x, y, rad, ok, group) => {
        for (let i = 0; i < s.n; i++) {
          baseAt(s, i, t, g, p);
          x[i] = p.x / unit;
          y[i] = p.y / unit;
          rad[i] = 0.45 * shardGeometry(s, i).extent * s.size[i] * KIND_SCALE[s.kind[i]] * s.big[i] * p.scale;
          ok[i] = p.alive && !s.final[i] && p.q < 0.8 && p.r > 2.2 * core ? 1 : 0;
          group[i] = s.layer[i];
        }
      })
    : [];
  const of = new Int16Array(s.n).fill(-1);
  list.forEach((b, k) => {
    of[b.a] = k;
    of[b.b] = k;
  });
  tab = { w: g.w, h: g.h, list, of };
  BUMPS.set(s, tab);
  return tab;
}

// Touches and near misses between props and shards (items 442, 416, 450), found once per screen size. A separate table with its own, smaller radii, so a bolt meeting a plate is detected without changing the shard-shard BumpTable above; the shards are only read, never moved.
export function propContactsFor(s: Shards, p: Props, g: Geometry): PropContacts {
  const c = p.contacts;
  if (!p.n || !s.rich || g.w <= 0 || (c.w === g.w && c.h === g.h)) return c;
  const unit = g.unit || 1;
  const core = CORE_R * unit;
  const pose = newPose();
  const pb = newBase();
  const shardR = new Float32Array(s.n);
  for (let i = 0; i < s.n; i++) shardR[i] = 0.45 * shardGeometry(s, i).extent * s.size[i] * KIND_SCALE[s.kind[i]] * s.big[i];
  const out = newContacts(p.n, g.w, g.h);
  detectContacts(
    p.n,
    s.n,
    freezeEnd(),
    2.1,
    (t, P, S) => {
      for (let i = 0; i < s.n; i++) {
        baseAt(s, i, t, g, pose);
        S.x[i] = pose.x / unit;
        S.y[i] = pose.y / unit;
        S.r[i] = shardR[i] * pose.scale;
        S.ok[i] = pose.alive && !s.final[i] && pose.q < 0.8 && pose.r > 2.2 * core ? 1 : 0;
        S.group[i] = s.layer[i];
        S.m[i] = S.r[i] * S.r[i];
      }
      for (let k = 0; k < p.n; k++) {
        const live = propBaseAt(p, k, t, g, pb);
        P.x[k] = pb.x / unit;
        P.y[k] = pb.y / unit;
        P.r[k] = PROP_BUMP_R[p.type[k]] * p.size[k] * DEBRIS.propScale * pb.scale;
        P.ok[k] = live && pb.q < 0.8 && Math.hypot(pb.x, pb.y) > 2.2 * core ? 1 : 0;
        P.group[k] = p.layer[k];
        P.m[k] = PROP_TYPES[p.type[k]].mass * 10;
      }
    },
    out,
  );
  p.contacts = out;
  return out;
}

// Position of shard i at timeline second t, in pixels from the wheel's centre. Pure, so scrubbing in either direction lands on the same frame.
export function shardAt(s: Shards, i: number, t: number, g: Geometry, out: ShardPose = newPose()): ShardPose {
  baseAt(s, i, t, g, out);
  if (s.rich && out.alive) {
    const tab = bumpsFor(s, g);
    const k = tab.of[i];
    if (k >= 0) {
      const b = tab.list[k];
      // The push dies away as the piece reaches its slot, so it still lands exactly there.
      const kick = bumpKick(b, t) * (1 - out.e);
      if (kick > 0) {
        const side = b.a === i ? -1 : 1;
        out.x += side * b.nx * kick * MOTION.bumpUnits * g.unit;
        out.y += side * b.ny * kick * MOTION.bumpUnits * g.unit;
        out.rot += side * 0.35 * kick;
      }
    }
  }
  return out;
}

// Seconds at which each shard is absorbed, for the granular tick sounds and the glow nudges.
export const absorptionTimes = (s: Shards) => Array.from(s.t1.subarray(0, s.n)).sort((a, b) => a - b);

export interface Absorption {
  index: number;
  t: number;
  kind: number;
  size: number;
  big: number;
  angle: number;
  final: boolean;
  // The piece's own slot (53, 54): `angle` is where around the core it lands, `slotRot` the rotation it has turned to by then; `from` is when its pull begins.
  slotRot?: number;
  from?: number;
}

// Every absorption in order, with the piece's kind, drawn size (in wheel units, before the camera), arrival angle and whether it is the last, hero fragment: what the attach sound needs.
export function absorptionEvents(s: Shards): Absorption[] {
  return Array.from({ length: s.n }, (_, i) => ({ index: i, t: s.t1[i], kind: s.kind[i], size: s.size[i] * KIND_SCALE[s.kind[i]] * s.big[i], big: s.big[i], angle: s.a0[i] + s.swirl[i], final: s.final[i] === 1, slotRot: s.slotRot[i], from: s.t0[i] })).sort((a, b) => a.t - b.t);
}

// Core glow added by the absorptions so far: 0.6% each, ringing down over 250 ms.
export function absorbNudge(times: ArrayLike<number>, t: number) {
  let sum = 0;
  for (let i = 0; i < times.length; i++) {
    const tau = t - times[i];
    if (tau >= 0 && tau < 0.8) sum += FX.absorbNudge * Math.exp(-tau / 0.25);
  }
  return Math.min(0.12, sum);
}

// The glow steps up one notch for every `notchEvery` fragments attached; each step eases in over 120 ms and stays. `sorted` is the ascending absorption times.
export function glowSteps(sorted: ArrayLike<number>, t: number) {
  const every = Math.max(1, Math.round(DEBRIS.notchEvery));
  let sum = 0;
  for (let k = every - 1; k < sorted.length; k += every) {
    const x = clamp01((t - sorted[k]) / DEBRIS.notchRiseS);
    if (x <= 0) break;
    sum += DEBRIS.notchGlow * x * x * (3 - 2 * x);
  }
  return sum;
}

// The wheel's recoil in pixels: each attached fragment pushes it along the way the fragment was travelling, 3 px, ringing down over 90 ms. The total never passes twice the single push.
export function recoilAt(s: Shards, t: number, out: { x: number; y: number } = { x: 0, y: 0 }) {
  let x = 0;
  let y = 0;
  for (let i = 0; i < s.n; i++) {
    const tau = t - s.t1[i];
    if (tau < 0 || tau >= DEBRIS.recoilS) continue;
    const k = (1 - tau / DEBRIS.recoilS) ** 2 * Math.min(1, tau / 0.012 + 0.2) * (s.big[i] > 1.5 ? 1.6 : 1);
    const a = s.a0[i] + s.swirl[i];
    x -= Math.cos(a) * DEBRIS.recoilPx * k;
    y -= Math.sin(a) * DEBRIS.recoilPx * k;
  }
  const len = Math.hypot(x, y);
  const cap = DEBRIS.recoilPx * 2;
  if (len > cap) {
    x *= cap / len;
    y *= cap / len;
  }
  out.x = x;
  out.y = y;
  return out;
}

// One unique outline per shard index (the same piece whatever the count), built once and kept.
const GEO_CACHE = new Map<string, ShardGeo>();
export function shardGeometry(s: Shards, i: number): ShardGeo {
  const key = `${s.seed}:${i}:${s.kind[i]}`;
  let g = GEO_CACHE.get(key);
  if (!g) {
    g = makeGeometry(i, s.kind[i], s.seed);
    GEO_CACHE.set(key, g);
  }
  return g;
}

const HOT_STEPS = 20;
const mix = (c: number, to: number, k: number) => c + (to - c) * k;
const byte = (v: number) => Math.round(Math.min(255, Math.max(0, v)));

export function createDebris(back: HTMLCanvasElement, front: HTMLCanvasElement) {
  const bctx = back.getContext("2d");
  const fctx = front.getContext("2d");
  let tier: Tier = "full";
  let shards = makeShards(FX.debrisFull);
  let embers = makeEmbers(EMBERS.full);
  let geos: ShardGeo[] = [];
  let fillPaths: Path2D[] = [];
  let strokePaths: Path2D[] = [];
  let sortedT1: number[] = [];
  const geo: Geometry = { cx: 0, cy: 0, w: 0, h: 0, unit: 1 };
  let unitRef = 0;
  let dpr = 1;
  let t = 0;
  let fxt = 0;
  let heat = 0;
  let accent: Rgb = [196, 181, 253];
  let hot: string[] = [];
  let fills: string[] = [];
  let strokes: string[] = [];
  let lits: string[] = [];
  let sleeping = false;
  let poses = Array.from({ length: shards.n }, newPose);
  // Mechanical props (lib/intro/props.ts): a second set with its own seed streams, drawn after the shards in the same two canvases.
  let props: Props = emptyProps();
  let pposes: PropPose[] = [];
  let propBank: PropBank | null = null;
  // Item 880: the nameplate stamped on the final slab, and which piece that is.
  let plate: PlateSprite | null = null;
  let avoidAbs: number[] | null = null;
  let hitsFor: Shards | null = null;
  let hitsProps: Props | null = null;
  let hitList: readonly LandHit[] = [];
  let finalIdx = -1;
  // Item 957: families switched off by ?props=-gears,-springs (debug pages only).
  const propsOff = typeof window !== "undefined" ? parsePropFlags(window.location.search) : parsePropFlags("");
  // Touches, near misses, pop-offs and landings of the props (propFx.ts), found once per screen size; the swarm reads them for its sparks and flashes.
  let propEv: PropEvents = emptyEvents();
  let pars = new Float32Array(shards.n).fill(1);
  const before = newPose();
  const recoilOut = { x: 0, y: 0 };
  const chainOut = { x: 0, y: 0 };
  // Camera sway of each piece this frame (point 39), kept apart so the motion blur only sees the piece's own speed.
  let swayX = new Float32Array(256);
  let swayY = new Float32Array(256);
  const swayTmp = { x: 0, y: 0 };
  const whoosh: Whoosh = { alive: false, x: 0, y: 0, rot: 0, size: 0, alpha: 0 };
  const flight = new Float32Array(FX.debrisFull);
  let flightCount = 0;
  let sparksDrawn = 0;
  const rich = () => tier !== "minimal";
  // Sprites (one canvas per piece, painted once), each piece's size-law factor and when its fresh break starts to cool.
  let bank: Bank | null = null;
  let law = new Float32Array(shards.n).fill(1);
  let born = new Float32Array(shards.n);
  let wallColor = "rgb(8, 8, 14)";
  // Side-wall shades from the back layer to the front one (the front catches more light), and each piece's own thickness.
  let wallShades: string[] = [wallColor, wallColor, wallColor];
  let thick = new Float32Array(shards.n).fill(1);
  // The lit-edge colour with zero alpha, for gradients that fade to nothing without a dark fringe.
  let lits0: string[] = [];
  const detail = () => (tier === "full" ? "full" : "lite");
  const makeBank = () => {
    if (bank || typeof document === "undefined") return;
    bank = createBank(
      (w, h) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        return c;
      },
      (d) => new Path2D(d),
      accent,
    );
  };
  const makePropBank = () => {
    if (propBank || typeof document === "undefined") return;
    propBank = createPropBank((w, h) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      return c;
    }, accent);
  };
  // Paints every sprite now, so nothing is painted while the intro runs.
  const prebake = () => {
    if (!rich()) return;
    makeBank();
    for (let i = 0; i < shards.n; i++) bank?.get(geos[i], i, shards.seed, shards.big[i], detail());
    makePropBank();
    for (let k = 0; k < props.n; k++) propBank?.get(props, k, detail());
    propBank?.hole();
    propBank?.glint();
    finalIdx = -1;
    for (let i = 0; i < shards.n; i++) if (shards.final[i]) finalIdx = i;
    if (finalIdx >= 0 && (!plate || plate.detail !== detail()) && typeof document !== "undefined") {
      plate = createPlateSprite(
        (w, h) => {
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          return c;
        },
        geos[finalIdx].w,
        geos[finalIdx].h,
        shards.big[finalIdx],
        detail(),
      );
    }
  };
  const rescale = () => {
    law = new Float32Array(shards.n);
    born = new Float32Array(shards.n);
    thick = new Float32Array(shards.n);
    for (let i = 0; i < shards.n; i++) {
      thick[i] = thicknessOf(shards.seed, i);
      law[i] = shards.big[i] > 1.5 ? 1 : pieceScale(shards.seed, i, shards.rich);
      born[i] = bornOf(shards.seed, i);
    }
  };
  rescale();

  const restyle = () => {
    const [r, g, b] = accent;
    fills = geos.map((q) => {
      const d = q.shade.fill;
      return `rgb(${byte((r * 0.2 + 12) * d + q.shade.tint[0])}, ${byte((g * 0.17 + 9) * d + q.shade.tint[1])}, ${byte((b * 0.28 + 20) * d + q.shade.tint[2])})`;
    });
    strokes = geos.map((q) => {
      const d = q.shade.stroke;
      return `rgb(${byte(mix(r, 255, 0.3) * d * 0.8)}, ${byte(mix(g, 255, 0.3) * d * 0.8)}, ${byte(mix(b, 255, 0.3) * d * 0.9)})`;
    });
    lits = geos.map((q) => {
      const d = q.shade.lit;
      return `rgb(${byte(mix(r, 255, 0.78) * d)}, ${byte(mix(g, 255, 0.78) * d)}, ${byte(mix(b, 255, 0.78) * d)})`;
    });
    lits0 = lits.map((c) => c.replace("rgb(", "rgba(").replace(")", ", 0)"));
  };
  // The prop set follows the shard set and the tier: none on minimal, fewer kinds on lite. Hosts are picked from the shards, which are never changed.
  function buildProps() {
    propBank?.clear();
    props = rich() ? makeProps(shards, tier, (i) => geos[i] ?? null, SEEDS.props, propsOff) : emptyProps();
    pposes = Array.from({ length: props.n }, newPropPose);
    propEv = emptyEvents();
  }
  const rebuild = () => {
    shards = makeShards(debrisCount(tier, geo.w, geo.h), SEEDS.debris, rich());
    embers = makeEmbers(EMBERS[tier]);
    poses = Array.from({ length: shards.n }, newPose);
    pars = new Float32Array(shards.n).fill(1);
    geos = Array.from({ length: shards.n }, (_, i) => shardGeometry(shards, i));
    plate = null;
    fillPaths = [];
    strokePaths = [];
    sortedT1 = absorptionTimes(shards);
    buildProps();
    rescale();
    restyle();
    prebake();
  };
  geos = Array.from({ length: shards.n }, (_, i) => shardGeometry(shards, i));
  sortedT1 = absorptionTimes(shards);
  buildProps();
  const paint = () => {
    hot = Array.from({ length: HOT_STEPS + 1 }, (_, k) => heatColor(k / HOT_STEPS, accent));
    wallColor = `rgb(${byte(accent[0] * 0.07 + 5)}, ${byte(accent[1] * 0.06 + 5)}, ${byte(accent[2] * 0.1 + 9)})`;
    wallShades = [0.7, 1, 1.9].map((k) => `rgb(${byte(accent[0] * 0.07 * k + 4)}, ${byte(accent[1] * 0.06 * k + 4)}, ${byte(accent[2] * 0.1 * k + 8)})`);
    restyle();
  };
  paint();
  prebake();
  const hotAt = (h: number) => hot[Math.round(clamp01(h) * HOT_STEPS)];
  const fillOf = (i: number) => (fillPaths[i] ??= new Path2D(geos[i].fill));
  const strokeOf = (i: number) => (strokePaths[i] ??= new Path2D(geos[i].stroke));

  function applyTier(next: Tier) {
    if (next === tier) return;
    tier = next;
    rebuild();
  }

  // Pixel hash of every sprite (read back from its canvas), for the test that no two pieces are alike.
  const spriteHashes = () => {
    makeBank();
    const out: number[] = [];
    for (let i = 0; i < shards.n; i++) {
      const sp = bank?.get(geos[i], i, shards.seed, shards.big[i], detail());
      const c = sp?.canvas.getContext("2d");
      if (!sp || !c) continue;
      const data = c.getImageData(0, 0, sp.canvas.width, sp.canvas.height).data;
      let h = 0x811c9dc5;
      for (let k = 0; k < data.length; k += 7) h = Math.imul(h ^ data[k], 0x01000193) >>> 0;
      out.push(h);
    }
    return out;
  };
  if (typeof window !== "undefined" && (isDebugSearch(window.location.search) || /[?&]full\b/.test(window.location.search))) (window as unknown as { __introRender?: unknown }).__introRender = { hashes: spriteHashes, count: () => shards.n, sprites: () => bank?.size() ?? 0, props: () => props.n, propSprites: () => propBank?.size() ?? 0, tier: () => tier, setTier: (next: Tier) => applyTier(next) };

  // Which shard's outline an ember borrows: the same kind, spread over the set.
  const emberGeo = (e: number, kind: number) => {
    const per = Math.floor(shards.n / 4);
    return per > 0 ? 4 * (e % per) + kind : 0;
  };

  // The piece's tumble (its two axes foreshortened in its own frame) and motion blur (a stretch along its velocity), applied right after the placing transform.
  const shape = { fx: 1, fy: 1, k: 1, psi: 0 };
  const reshape = (ctx: CanvasRenderingContext2D) => {
    if (shape.k > 1.01) {
      ctx.rotate(shape.psi);
      ctx.scale(shape.k, 1);
      ctx.rotate(-shape.psi);
    }
    if (shape.fx !== 1 || shape.fy !== 1) ctx.scale(shape.fx, shape.fy);
  };

  // One setTransform, one fill and two strokes per shard (outline with cracks, then the lit edge facing the core); the transform carries position, spin and size.
  function drawPiece(ctx: CanvasRenderingContext2D, i: number, x: number, y: number, size: number, rot: number, towardCore: number, flat: string | null, litEdge: boolean) {
    const cos = Math.cos(rot) * size;
    const sin = Math.sin(rot) * size;
    ctx.setTransform(cos, sin, -sin, cos, x, y);
    const lw = Math.min(0.5, Math.max(0.06, (1.15 * dpr) / Math.max(size, 0.001)));
    ctx.fillStyle = flat ?? fills[i];
    ctx.fill(fillOf(i), "evenodd");
    ctx.strokeStyle = flat ?? strokes[i];
    ctx.lineWidth = lw;
    ctx.stroke(strokeOf(i));
    if (litEdge) drawLit(ctx, i, towardCore, rot, lw);
  }

  // The outline edges that face the core, in a brighter line.
  function drawLit(ctx: CanvasRenderingContext2D, i: number, towardCore: number, rot: number, lw: number) {
    const edges = geos[i].edges;
    const dx = Math.cos(towardCore - rot);
    const dy = Math.sin(towardCore - rot);
    let best = -2;
    let bestAt = 0;
    ctx.beginPath();
    let any = false;
    for (let k = 0; k < edges.length; k += 6) {
      const dot = edges[k + 4] * dx + edges[k + 5] * dy;
      if (dot > best) {
        best = dot;
        bestAt = k;
      }
      if (dot > 0.5) {
        ctx.moveTo(edges[k], edges[k + 1]);
        ctx.lineTo(edges[k + 2], edges[k + 3]);
        any = true;
      }
    }
    if (!any && best > 0.1) {
      ctx.moveTo(edges[bestAt], edges[bestAt + 1]);
      ctx.lineTo(edges[bestAt + 2], edges[bestAt + 3]);
      any = true;
    }
    if (!any) return;
    ctx.strokeStyle = lits[i];
    ctx.lineWidth = lw * 2;
    ctx.stroke();
  }

  // Ember outlines: fill and outline only, no lit edge.
  function drawBare(ctx: CanvasRenderingContext2D, i: number, x: number, y: number, size: number, rot: number) {
    const cos = Math.cos(rot) * size;
    const sin = Math.sin(rot) * size;
    ctx.setTransform(cos, sin, -sin, cos, x, y);
    ctx.lineWidth = Math.min(0.5, Math.max(0.1, (1.3 * dpr) / Math.max(size, 0.001)));
    ctx.fill(fillOf(i), "evenodd");
    ctx.stroke(strokeOf(i));
  }

  const sizeOf = (i: number, scale: number) => shards.size[i] * KIND_SCALE[shards.kind[i]] * shards.big[i] * (law[i] ?? 1) * scale * geo.unit;

  // A host shard as a hosted prop needs it: its place with this frame's parallax, its turn and tilt, and its drawn size.
  const hostTmp = newPose();
  const hostAt: HostAt = (i, tt, out) => {
    shardAt(shards, i, tt, geo, hostTmp);
    const par = pars[i] ?? 1;
    out.x = hostTmp.x * par;
    out.y = hostTmp.y * par;
    out.rot = hostTmp.rot;
    out.fx = hostTmp.fx;
    out.fy = hostTmp.fy;
    out.face = hostTmp.face;
    out.sizePx = sizeOf(i, hostTmp.scale);
    out.alive = hostTmp.alive;
  };

  // A sprite piece: soft drop shadow on what is behind, a side wall offset away from the light (the core), the pre-painted face, the cooling glow of a fresh break, the heat overlay, and the lit edge.
  function drawRich(ctx: CanvasRenderingContext2D, i: number, x: number, y: number, size: number, rot: number, p: ShardPose, alpha: number, color: string | null, full: boolean, layer: number) {
    makeBank();
    const sp = bank?.get(geos[i], i, shards.seed, shards.big[i], detail());
    if (!sp) {
      drawPiece(ctx, i, x, y, size, rot, p.a + Math.PI, color, false);
      return;
    }
    const cos = Math.cos(rot) * size;
    const sin = Math.sin(rot) * size;
    const ox = Math.cos(p.a);
    const oy = Math.sin(p.a);
    const calm = 1 - 0.6 * p.e;
    if (full && shards.big[i] <= 1.5 && RENDER.shadowAlpha > 0) {
      const off = RENDER.shadowPx * dpr * (0.5 + 0.25 * layer) * calm;
      ctx.fillStyle = "#000";
      for (let s = 2; s >= 1; s--) {
        ctx.globalAlpha = RENDER.shadowAlpha * alpha * (s === 2 ? 0.5 : 0.8);
        const k = 1 + 0.03 * s;
        ctx.setTransform(cos * k, sin * k, -sin * k, cos * k, x + ox * off * (s / 2), y + oy * off * (s / 2));
        reshape(ctx);
        ctx.fill(fillOf(i), "evenodd");
      }
    }
    // Thickness: each piece has its own (thin sheet to thick slab), and a piece turned edge-on shows more of its wall.
    const turned = 1 - Math.min(shape.fx, shape.fy);
    const wall = Math.min(RENDER.wallMaxPx * dpr * 1.6, Math.max(RENDER.wallMinPx * dpr, RENDER.wallPerSize * size) * thick[i] * (1 + 1.2 * turned)) * calm;
    ctx.globalAlpha = alpha;
    const layers = full ? 3 : 1;
    for (let s = layers; s >= 1; s--) {
      ctx.fillStyle = layers === 1 ? wallColor : wallShades[layers - s];
      ctx.setTransform(cos, sin, -sin, cos, x + ox * wall * (s / layers), y + oy * wall * (s / layers));
      reshape(ctx);
      ctx.fill(fillOf(i), "evenodd");
    }
    const far = full && layer === 0;
    if (far) {
      // Far band: out of focus. A faint ghost of the piece, nudged a pixel or so, softens its edges.
      ctx.globalAlpha = alpha * 0.4;
      ctx.setTransform(cos, sin, -sin, cos, x + 1.4 * dpr, y + 0.9 * dpr);
      reshape(ctx);
      ctx.drawImage(sp.canvas, -sp.ext, -sp.ext, sp.ext * 2, sp.ext * 2);
      ctx.globalAlpha = alpha;
    }
    ctx.setTransform(cos, sin, -sin, cos, x, y);
    reshape(ctx);
    ctx.drawImage(sp.canvas, -sp.ext, -sp.ext, sp.ext * 2, sp.ext * 2);
    if (plate && i === finalIdx && p.face > 0) {
      // Item 880: the worn nameplate lies on the final slab, along its long axis.
      ctx.save();
      ctx.rotate(geos[i].axis);
      ctx.drawImage(plate.canvas, -plate.rect.w / 2, -plate.rect.h / 2, plate.rect.w, plate.rect.h);
      ctx.restore();
    }
    if (far) {
      // Atmospheric haze: distant pieces fade towards the cool night colour.
      ctx.globalAlpha = alpha * 0.3;
      ctx.fillStyle = "#140e30";
      ctx.fill(fillOf(i), "evenodd");
      ctx.globalAlpha = alpha;
    }
    if (p.face < 0) {
      // Showing its back while it tumbles: darker, cooler and rougher than the face.
      ctx.globalAlpha = alpha * 0.45;
      ctx.fillStyle = "#050610";
      ctx.fill(fillOf(i), "evenodd");
      if (full) {
        ctx.globalAlpha = alpha * 0.16;
        ctx.fillStyle = "#3a4468";
        ctx.fill(fillOf(i), "evenodd");
      }
      ctx.globalAlpha = alpha;
    }
    const lw = Math.min(0.5, Math.max(0.06, (1.15 * dpr) / Math.max(size, 0.001)));
    if (full && p.face > 0 && layer > 0 && size > 5 * dpr) {
      // Metal catching the light: a narrow bright band that sweeps across the face as the piece turns (a glint along the grain), and a violet band from the wheel's glow a little behind it. Clipped to the piece, added on top.
      const ext = geos[i].extent;
      const ph = (i * 0.7548776662466927) % 1;
      const sweep = Math.sin(rot * 0.9 + ph * TAU + 1.3 * p.face);
      const pos = sweep * 0.8 * ext;
      const ax = Math.cos(ph * 3.1);
      const ay = Math.sin(ph * 3.1);
      const wid = 0.22 * ext;
      ctx.save();
      ctx.clip(fillOf(i), "evenodd");
      ctx.globalCompositeOperation = "lighter";
      const band = (centre: number, half: number, colour: string, clear: string, a: number) => {
        const gr = ctx.createLinearGradient((centre - half) * ax, (centre - half) * ay, (centre + half) * ax, (centre + half) * ay);
        gr.addColorStop(0, clear);
        gr.addColorStop(0.5, colour);
        gr.addColorStop(1, clear);
        ctx.globalAlpha = alpha * a;
        ctx.fillStyle = gr;
        ctx.fillRect(-ext, -ext, ext * 2, ext * 2);
      };
      band(pos, wid, "rgb(255, 250, 240)", "rgba(255, 250, 240, 0)", 0.3 * (1 - 0.5 * p.e));
      band(pos - wid * 2.1, wid * 1.6, lits[i], lits0[i], 0.22);
      ctx.restore();
      ctx.globalAlpha = alpha;
    }
    if (full) {
      const g = freshGlow(born[i], fxt);
      if (g > 0.02) {
        const c = freshColors[Math.round(g * FRESH_STEPS)];
        ctx.globalAlpha = alpha * RENDER.glowAlpha * g;
        ctx.strokeStyle = c;
        ctx.lineWidth = lw * 2.2;
        ctx.stroke(strokeOf(i));
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * 0.13 * g;
        ctx.fillStyle = c;
        ctx.fill(fillOf(i), "evenodd");
        ctx.globalCompositeOperation = "source-over";
      }
    }
    if (color) {
      ctx.globalAlpha = alpha * (p.white > 0.5 ? 1 : 0.35 + 0.5 * clamp01((p.e - 0.55) / 0.4));
      ctx.fillStyle = color;
      ctx.fill(fillOf(i), "evenodd");
    }
    if (full) {
      ctx.globalAlpha = alpha;
      drawLit(ctx, i, p.a + Math.PI, rot, lw);
      // Nearly edge-on: keep a thin bright line so the piece does not vanish.
      if (turned > 0.72) {
        ctx.strokeStyle = lits[i];
        ctx.lineWidth = Math.min(0.9, (1.4 * dpr) / Math.max(size * Math.max(shape.fx, shape.fy), 0.001));
        ctx.globalAlpha = alpha * (0.5 + 0.5 * clamp01((turned - 0.72) / 0.18));
        ctx.stroke(strokeOf(i));
        ctx.globalAlpha = alpha;
      }
    }
  }

  // Crumbs: 1 to 4 px bits that hang around the pieces and shrink away as they are pulled in. Pure functions of time.
  const crumbTmp = { a: 0, d: 0, size: 0, spin: 0, tone: 0 };
  function drawCrumbs(ctx: CanvasRenderingContext2D) {
    const cap = tier === "full" ? RENDER.crumbCapFull : tier === "lite" ? RENDER.crumbCapLite : 0;
    if (cap <= 0 || RENDER.crumbsPerPiece <= 0) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let drawn = 0;
    const per = Math.round(RENDER.crumbsPerPiece);
    for (let i = 0; i < shards.n && drawn < cap; i++) {
      const p = poses[i];
      if (!p.alive || p.e > 0.85) continue;
      const layer = shards.layer[i];
      const alpha = LAYERS[layer].alpha * (layer === 2 || shards.outside[i] ? 1 : ramp(t, 0, 0.3));
      if (alpha <= 0.01) continue;
      const sizePx = sizeOf(i, p.scale) * dpr;
      const px = (geo.cx + p.x) * dpr;
      const py = (geo.cy + p.y) * dpr;
      if (px < -20 || py < -20 || px > geo.w * dpr + 20 || py > geo.h * dpr + 20) continue;
      const reach = geos[i].extent * sizePx;
      for (let k = 0; k < per && drawn < cap; k++) {
        const c = crumbOf(shards.seed, i, k, crumbTmp);
        const a = c.a + c.spin * fxt;
        const s = Math.max(1, c.size * dpr * (1 - p.e * 0.7));
        ctx.globalAlpha = alpha * 0.9;
        ctx.fillStyle = c.tone > 0.55 ? "rgb(168, 174, 190)" : "rgb(46, 50, 64)";
        ctx.fillRect(px + Math.cos(a) * c.d * reach - s / 2, py + Math.sin(a) * c.d * reach - s / 2, s, s);
        drawn++;
      }
    }
  }

  function drawSet(ctx: CanvasRenderingContext2D, from: number, to: number, near: boolean) {
    const full = tier === "full";
    const richTier = rich();
    for (let k = from; k < to; k++) {
      const i = shards.order[k];
      const p = poses[i];
      if (!p.alive) continue;
      const layer = shards.layer[i];
      const sizePx = sizeOf(i, p.scale);
      const px = (geo.cx + p.x) * dpr;
      const py = (geo.cy + p.y) * dpr;
      const margin = geos[i].extent * sizePx * dpr + 0.1 * Math.max(geo.w, geo.h) * dpr;
      if (px < -margin || py < -margin || px > geo.w * dpr + margin || py > geo.h * dpr + margin) continue;
      const appear = layer === 2 || shards.outside[i] ? 1 : ramp(t, 0, 0.3);
      const alpha = LAYERS[layer].alpha * appear;
      if (alpha <= 0.01) continue;
      const hotAmount = p.e > 0.55 ? 0.35 + p.e * 0.6 + heat * 0.2 : -1;
      const color = p.white > 0.5 ? (richTier ? hotAt(1) : "#fff") : hotAmount >= 0 ? hotAt(hotAmount) : null;
      const towardCore = p.a + Math.PI;
      shape.fx = p.fx;
      shape.fy = p.fy;
      shape.k = 1;
      shape.psi = 0;
      if (full && MOTION.blurShutterS > 0 && p.e < 0.97) {
        // Motion blur: stretch the piece along the way it moved over the last 12 ms (without the camera sway, which is not its own motion).
        shardAt(shards, i, fxt - 0.012, geo, before);
        const par = pars[i];
        const vx = (p.x - swayX[i] - before.x * par) / 0.012;
        const vy = (p.y - swayY[i] - before.y * par) / 0.012;
        const k = blurStretch(Math.hypot(vx, vy), 1.6 * geos[i].extent * sizePx, smearGain(fxt));
        if (k > 1.02) {
          shape.k = k;
          shape.psi = Math.atan2(vy, vx) - p.rot;
        }
        const speed = Math.hypot(vx, vy);
        if (speed > 450 && p.e < 0.9 && layer > 0) {
          // Heat wake: a short comet tail of glowing specks behind a fast piece, orange fading to red, added to what is behind.
          const len = Math.min(0.05 * speed, 150) * dpr;
          const ux = vx / speed;
          const uy = vy / speed;
          const r0 = Math.max(1.2 * dpr, 0.09 * geos[i].extent * sizePx * dpr);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalCompositeOperation = "lighter";
          for (let w = 1; w <= 6; w++) {
            const u = w / 6;
            ctx.globalAlpha = 0.34 * (1 - u) * alpha * Math.min(1, (speed - 450) / 500);
            ctx.fillStyle = u < 0.45 ? "rgb(255, 170, 90)" : "rgb(190, 70, 50)";
            ctx.beginPath();
            ctx.arc(px - ux * len * u, py - uy * len * u, r0 * (1 - 0.7 * u), 0, TAU);
            ctx.fill();
          }
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = alpha;
        }
      }

      if (near && shards.big[i] > 1.5 && p.e < 0.97) {
        // Long shadow of a hero piece, thrown away from the core: two stretched copies fading out.
        const reach = DEBRIS.shadowReach * geos[i].extent * sizePx * dpr * (1 - p.e * 0.6);
        for (let s = 2; s >= 1; s--) {
          const f = s / 2;
          ctx.globalAlpha = 0.16 * alpha * (1.2 - f * 0.7);
          const cos = Math.cos(p.rot) * sizePx * dpr;
          const sin = Math.sin(p.rot) * sizePx * dpr;
          ctx.setTransform(cos, sin, -sin, cos, px - Math.cos(towardCore) * reach * f, py - Math.sin(towardCore) * reach * f);
          ctx.fillStyle = "#000";
          ctx.fill(fillOf(i), "evenodd");
        }
      }

      if (near && full && p.e < 0.97 && DEBRIS.ghosts > 0) {
        // Trail of ghosts behind a fast piece: older ones further back and fainter; none while it hangs. The last piece trails a long one.
        const finalPiece = shards.final[i] === 1 && MOTION.finalTrail > 0;
        const ghosts = finalPiece ? Math.round(MOTION.finalTrail) : Math.round(DEBRIS.ghosts);
        const step = DEBRIS.ghostStepS * (finalPiece ? 1.7 : 1);
        shardAt(shards, i, fxt - step, geo, before);
        const par = pars[i];
        if (Math.hypot(p.x - before.x * par, p.y - before.y * par) * dpr > DEBRIS.ghostMinPx * dpr) {
          ctx.fillStyle = color ?? fills[i];
          for (let g = ghosts; g >= 1; g--) {
            shardAt(shards, i, fxt - step * g, geo, before);
            ctx.globalAlpha = 0.34 * alpha * (1 - (g - 1) / (ghosts + 0.5)) * Math.max(0.15, 1 - (finalPiece ? 0.08 : 0.2) * g);
            const gs = sizeOf(i, before.scale) * dpr;
            const cos = Math.cos(before.rot) * gs;
            const sin = Math.sin(before.rot) * gs;
            ctx.setTransform(cos, sin, -sin, cos, (geo.cx + before.x * par) * dpr, (geo.cy + before.y * par) * dpr);
            ctx.fill(fillOf(i), "evenodd");
          }
        }
      }
      ctx.globalAlpha = alpha;
      if (richTier) drawRich(ctx, i, px, py, sizePx * dpr, p.rot, p, alpha, color, full, layer);
      else drawPiece(ctx, i, px, py, sizePx * dpr, p.rot, towardCore, color, false);
    }
  }

  // 614, 615: arcs between props that are close to each other, or from a prop to the wheel's ring, once a prop is near enough to the core to count as hot (local heat from the same law as the warm wash). At most FX.arcMax a frame (one on the lite tier), the same 60 ms step and the same two passes as the core's own arcs (arcs.ts).
  const arcIdx = new Int16Array(24);
  const arcBuf = new Float32Array(6 * 16);
  function drawPropArcs(ctx: CanvasRenderingContext2D) {
    if (!props.n || tier === "minimal") return;
    const unit = geo.unit || 1;
    let m = 0;
    for (let o = 0; o < props.n && m < arcIdx.length; o++) {
      const k = props.order[o];
      const pp = pposes[k];
      if (!pp.alive || pp.attached || pp.e < 0.5) continue;
      if (localHeat(Math.hypot(pp.x, pp.y) / unit) < FX.arcThreshold) continue;
      arcIdx[m++] = k;
    }
    if (!m) return;
    const cap = Math.min(6, tier === "full" ? propArcMax() : Math.min(1, propArcMax()));
    const step = arcStep(fxt);
    const ring = CORE_R * unit;
    let n = 0;
    let bright = 0;
    for (let i = 0; i < m && n < cap; i++) {
      const a = pposes[arcIdx[i]];
      let best = -1;
      let bd = SWARM.propArcReach * unit;
      for (let j = 0; j < m; j++) {
        if (j === i) continue;
        const b = pposes[arcIdx[j]];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      // The nearer of a close pair draws the arc; a prop with no neighbour reaches for the ring.
      if (best >= 0 && best < i && arcIdx[best] !== arcIdx[i]) continue;
      let tx: number;
      let ty: number;
      if (best >= 0) {
        tx = pposes[arcIdx[best]].x;
        ty = pposes[arcIdx[best]].y;
      } else {
        const r = Math.hypot(a.x, a.y) || 1;
        tx = (a.x / r) * ring;
        ty = (a.y / r) * ring;
      }
      jag((geo.cx + a.x) * dpr, (geo.cy + a.y) * dpr, (geo.cx + tx) * dpr, (geo.cy + ty) * dpr, step, arcIdx[i], 7, 2.2 * unit * dpr, arcBuf, n * 16);
      bright = Math.max(bright, arcBrightness(localHeat(Math.hypot(a.x, a.y) / unit)));
      n++;
    }
    if (!n || bright <= 0.02) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? hotAt(0.7) : "#fff";
      ctx.lineWidth = (pass === 0 ? 3.5 : 1.1) * dpr;
      ctx.globalAlpha = (pass === 0 ? 0.3 : 0.9) * bright;
      ctx.beginPath();
      for (let q = 0; q < n; q++) {
        for (let j = 0; j <= 7; j++) {
          const x = arcBuf[q * 16 + j * 2];
          const y = arcBuf[q * 16 + j * 2 + 1];
          if (j === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  // Props of one canvas: one drawImage each from the pre-painted sprite, plus (full tier) the hole a popped bolt left in its host, a cast shadow, a warm wash near the core, a glint that slides along bolts and a flash on a near miss. A prop riding on a shard's back is hidden when the shard shows its back. Nothing here allocates.
  const shade = newPropShade();
  function drawProps(ctx: CanvasRenderingContext2D, from: number, to: number) {
    if (!props.n || !propBank) return;
    const lite = tier !== "full";
    const kind = detail();
    const holeSprite = propBank.hole();
    const glintSprite = lite ? null : propBank.glint();
    const unit = geo.unit || 1;
    for (let o = from; o < to; o++) {
      const k = props.order[o];
      const pp = pposes[k];
      const type = PROP_TYPES[props.type[k]];
      const layerAlpha = LAYERS[props.layer[k]].alpha;
      if (pp.hole > 0 && holeSprite) {
        const hr = type.size * 0.45;
        ctx.globalAlpha = layerAlpha * 0.9;
        ctx.setTransform(pp.ha * dpr, pp.hb * dpr, pp.hc * dpr, pp.hd * dpr, (geo.cx + pp.hx) * dpr, (geo.cy + pp.hy) * dpr);
        ctx.drawImage(holeSprite, -hr, -hr, hr * 2, hr * 2);
      }
      if (!pp.alive || (pp.attached && pp.face < 0)) continue;
      const alpha = layerAlpha * pp.appear;
      if (alpha <= 0.01) continue;
      const sp = propBank.get(props, k, kind);
      if (!sp) continue;
      const px = (geo.cx + pp.x) * dpr;
      const py = (geo.cy + pp.y) * dpr;
      const reach = sp.ext * Math.max(Math.abs(pp.a) + Math.abs(pp.c), Math.abs(pp.b) + Math.abs(pp.d)) * dpr;
      if (px < -reach || py < -reach || px > geo.w * dpr + reach || py > geo.h * dpr + reach) continue;
      const rUnits = Math.hypot(pp.x, pp.y) / unit;
      if (!lite && sp.shade && RENDER.shadowAlpha > 0) {
        propShade(pp.x, pp.y, pp.e, rUnits, type.size, shade);
        if (shade.alpha > 0.01) {
          ctx.globalAlpha = shade.alpha * alpha;
          const sc = shade.scale * dpr;
          ctx.setTransform(pp.a * sc, pp.b * sc, pp.c * sc, pp.d * sc, px + shade.dx * dpr, py + shade.dy * dpr);
          ctx.drawImage(sp.shade, -sp.ext, -sp.ext, sp.ext * 2, sp.ext * 2);
        }
      }
      ctx.globalAlpha = alpha;
      ctx.setTransform(pp.a * dpr, pp.b * dpr, pp.c * dpr, pp.d * dpr, px, py);
      ctx.drawImage(sp.canvas, -sp.ext, -sp.ext, sp.ext * 2, sp.ext * 2);
      if (!lite && sp.warm) {
        const wash = propHeat(rUnits);
        if (wash > 0.02) {
          ctx.globalAlpha = alpha * wash;
          ctx.drawImage(sp.warm, -sp.ext, -sp.ext, sp.ext * 2, sp.ext * 2);
        }
      }
      if (!lite && pp.e > 0.6) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * 0.5 * ((pp.e - 0.6) / 0.4);
        ctx.drawImage(sp.canvas, -sp.ext, -sp.ext, sp.ext * 2, sp.ext * 2);
        ctx.globalCompositeOperation = "source-over";
      }
      if (!lite && pp.graze > 0.02) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * 0.6 * pp.graze;
        ctx.drawImage(sp.canvas, -sp.ext, -sp.ext, sp.ext * 2, sp.ext * 2);
        ctx.globalCompositeOperation = "source-over";
      }
      if (glintSprite && pp.glint >= 0 && DEBRIS.propGlint > 0) {
        // Item 533: a soft highlight slides along the shank as the bolt turns.
        const fade = Math.sin(Math.PI * pp.glint);
        const u = (pp.glint * 2 - 1) * type.size * 0.8;
        const gr = type.size * 0.2;
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * DEBRIS.propGlint * fade * fade * (1 - pp.e);
        ctx.setTransform(pp.a * dpr, pp.b * dpr, pp.c * dpr, pp.d * dpr, px + pp.a * dpr * u, py + pp.b * dpr * u);
        ctx.drawImage(glintSprite, -gr, -gr, gr * 2, gr * 2);
        ctx.globalCompositeOperation = "source-over";
      }
    }
  }

  // Two frames of white edge on each fragment as it lands, longer and stronger for the last one, with a short bloom at the core.
  function drawLanding(ctx: CanvasRenderingContext2D) {
    if (!rich()) return;
    for (let i = 0; i < shards.n; i++) {
      const tau = fxt - shards.t1[i];
      const final = shards.final[i] === 1;
      const dur = final ? DEBRIS.finalFlashS : DEBRIS.stickFlashS;
      if (tau < 0 || tau >= dur) continue;
      const x = tau / dur;
      const p = shardAt(shards, i, shards.t1[i] - 1e-4, geo, before);
      const par = pars[i];
      const px = (geo.cx + p.x * par) * dpr;
      const py = (geo.cy + p.y * par) * dpr;
      const size = sizeOf(i, Math.max(p.scale, 0.3)) * (final ? 1.35 : 1.12) * dpr;
      const cos = Math.cos(p.rot) * size;
      const sin = Math.sin(p.rot) * size;
      ctx.setTransform(cos, sin, -sin, cos, px, py);
      ctx.globalAlpha = (final ? 0.85 : 0.4) * (1 - x * 0.5);
      ctx.fillStyle = "#fff";
      ctx.fill(fillOf(i), "evenodd");
      ctx.globalAlpha = 1 - x * 0.4;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = Math.min(1.2, (final ? 3.4 : 2.4) * dpr / Math.max(size, 0.001));
      ctx.stroke(strokeOf(i));
      if (final) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.5 * (1 - x) * (1 - x);
        ctx.beginPath();
        ctx.arc(px, py, CORE_R * 1.1 * geo.unit * dpr, 0, TAU);
        ctx.fillStyle = hotAt(0.9);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
      }
    }
  }

  // At most 40 small sparks at once, one per absorbed shard, ringing down over 280 ms.
  function drawSparks(ctx: CanvasRenderingContext2D) {
    sparksDrawn = 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = hotAt(0.8);
    for (let i = 0; i < shards.n && sparksDrawn < FX.sparkPool; i++) {
      const tau = fxt - shards.t1[i];
      if (tau < 0 || tau > 0.28) continue;
      const x = tau / 0.28;
      const a = shards.a0[i] + shards.swirl[i];
      const px = (geo.cx + Math.cos(a) * CORE_R * geo.unit) * dpr;
      const py = (geo.cy + Math.sin(a) * CORE_R * geo.unit) * dpr;
      const fade = (1 - x) * (1 - x);
      ctx.globalAlpha = fade;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0, (0.5 + 1.8 * x) * geo.unit * dpr), 0, TAU);
      ctx.fill();
      ctx.lineWidth = dpr;
      ctx.beginPath();
      ctx.moveTo(px - 3.5 * x * geo.unit * dpr, py);
      ctx.lineTo(px + 3.5 * x * geo.unit * dpr, py);
      ctx.moveTo(px, py - 2.5 * x * geo.unit * dpr);
      ctx.lineTo(px, py + 2.5 * x * geo.unit * dpr);
      ctx.stroke();
      sparksDrawn++;
    }
    ctx.globalCompositeOperation = "source-over";
  }

  // After the pulse the pieces fly out from the core as embers: broken pieces borrowed from the shard set, at 40% size.
  function drawEmbers(ctx: CanvasRenderingContext2D) {
    const tau = fxt - PULSE_S;
    if (tau < 0 || tau > FX.emberSeconds) return;
    ctx.globalCompositeOperation = "lighter";
    const warm = clamp01(tau / FX.emberSeconds);
    ctx.fillStyle = hotAt(0.8 + 0.2 * warm);
    ctx.strokeStyle = "#fff";
    for (let i = 0; i < embers.a.length; i++) {
      const r = emberRadius(embers.speed[i], tau) * geo.unit;
      const x = (geo.cx + Math.cos(embers.a[i]) * r) * dpr;
      const y = (geo.cy + Math.sin(embers.a[i]) * r) * dpr;
      ctx.globalAlpha = emberAlpha(tau);
      const kind = embers.kind[i];
      const gi = emberGeo(i, kind);
      if (gi >= geos.length) continue;
      drawBare(ctx, gi, x, y, FX.emberScale * embers.size[i] * KIND_SCALE[kind] * geo.unit * dpr, embers.spin[i] * tau);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  // Point 80: while the last piece comes in, everything else dims a little (at most 20%, nothing flashes), then lets go as it lands.
  function drawDim(ctx: CanvasRenderingContext2D) {
    if (!rich()) return;
    let landsAt = -1;
    for (let i = 0; i < shards.n; i++) if (shards.final[i]) landsAt = shards.t1[i];
    if (landsAt < 0) return;
    const d = finalDim(fxt, landsAt);
    if (d < 0.004) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = d;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, front.width, front.height);
    ctx.globalAlpha = 1;
  }

  // Point 36: a small glint where two pieces bump, a four-point star and a line along the contact, gone in 120 ms.
  function drawBumps(ctx: CanvasRenderingContext2D) {
    if (!rich()) return;
    const list = bumpsFor(shards, geo).list;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = Math.max(1, dpr);
    for (const b of list) {
      const tau = fxt - b.t;
      if (tau < 0 || tau > 0.12 || !poses[b.a]?.alive) continue;
      const fade = (1 - tau / 0.12) ** 2;
      const par = pars[b.a];
      const x = (geo.cx + b.x * geo.unit * par) * dpr;
      const y = (geo.cy + b.y * geo.unit * par) * dpr;
      const arm = (2.5 + 5 * (1 - fade)) * geo.unit * 0.5 * dpr;
      ctx.globalAlpha = 0.85 * fade;
      ctx.beginPath();
      ctx.moveTo(x - arm, y);
      ctx.lineTo(x + arm, y);
      ctx.moveTo(x, y - arm * 0.8);
      ctx.lineTo(x, y + arm * 0.8);
      ctx.moveTo(x - b.ny * arm * 1.6, y + b.nx * arm * 1.6);
      ctx.lineTo(x + b.ny * arm * 1.6, y - b.nx * arm * 1.6);
      ctx.stroke();
      ctx.fillStyle = hotAt(0.85);
      ctx.beginPath();
      ctx.arc(x, y, arm * 0.35, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  // Point 40: three huge, out-of-focus, dark pieces whoosh across in front of the lens. Full tier only; blurred by the canvas filter where there is one.
  function drawWhoosh(ctx: CanvasRenderingContext2D) {
    if (tier !== "full" || !geos.length) return;
    const blur = MOTION.whooshBlurPx * dpr;
    for (let k = 0; k < WHOOSH_COUNT; k++) {
      whooshAt(k, fxt, geo.w, geo.h, whoosh);
      if (!whoosh.alive || whoosh.alpha < 0.01) continue;
      const gi = (whooshGeo(k) * 4 + 1) % geos.length;
      const sc = (whoosh.size / Math.max(1, geos[gi].extent)) * dpr;
      const cos = Math.cos(whoosh.rot) * sc;
      const sin = Math.sin(whoosh.rot) * sc;
      ctx.setTransform(cos, sin, -sin, cos, whoosh.x * dpr, whoosh.y * dpr);
      if (blur > 0) ctx.filter = `blur(${blur.toFixed(1)}px)`;
      ctx.globalAlpha = whoosh.alpha;
      ctx.fillStyle = "rgb(5, 4, 12)";
      ctx.fill(fillOf(gi), "evenodd");
      ctx.strokeStyle = strokes[gi];
      ctx.lineWidth = Math.min(3, (6 * dpr) / Math.max(sc, 0.001));
      ctx.globalAlpha = whoosh.alpha * 0.8;
      ctx.stroke(strokeOf(gi));
      ctx.filter = "none";
    }
  }

  // Debug only (?intro=debug): the live motion state, for the e2e checks that must not depend on pixels.
  if (typeof window !== "undefined" && isDebugSearch(window.location.search)) {
    (window as unknown as { __introMotion?: unknown }).__introMotion = {
      time: () => fxt,
      count: () => shards.n,
      propCount: () => props.n,
      propContacts: () => {
        const c = propContactsFor(shards, props, geo);
        return { touches: Array.from(c.t).filter((v) => v >= 0).length, grazes: Array.from(c.gt).filter((v) => v >= 0).length };
      },
      propEvents: () => {
        const e = propEv;
        const of = (kind: number) => Array.from({ length: e.n }, (_, i) => i).filter((i) => e.kind[i] === kind).map((i) => Number(e.t[i].toFixed(3)));
        const at = (kind: number) => Array.from({ length: e.n }, (_, i) => i).filter((i) => e.kind[i] === kind).map((i) => [Number(e.t[i].toFixed(3)), Math.round(geo.cx + e.x[i] * geo.unit), Math.round(geo.cy + e.y[i] * geo.unit)]);
        return { n: e.n, contact: of(0), graze: of(1), pop: of(2), land: of(3), contactAt: at(0), popAt: at(2) };
      },
      propType: (k: number) => PROP_TYPES[props.type[k]]?.id ?? null,
      propPose: (k: number) => {
        const q = pposes[k];
        return q ? { x: q.x, y: q.y, alive: q.alive, attached: q.attached, host: props.host[k], t1: props.t1[k] } : null;
      },
      flags: () => Array.from(shards.flags.subarray(0, shards.n)),
      pose: (i: number) => {
        const p = poses[i];
        return p ? { x: p.x, y: p.y, r: p.r, q: p.q, fx: p.fx, fy: p.fy, face: p.face, scale: p.scale, alive: p.alive } : null;
      },
      bumps: () => bumpsFor(shards, geo).list.map((b) => b.t),
      dim: () => {
        let landsAt = -1;
        for (let i = 0; i < shards.n; i++) if (shards.final[i]) landsAt = shards.t1[i];
        return landsAt < 0 ? 0 : finalDim(fxt, landsAt);
      },
      whoosh: () => {
        const live: number[] = [];
        for (let k = 0; k < WHOOSH_COUNT; k++) if (whooshAt(k, fxt, geo.w, geo.h, whoosh).alive) live.push(k);
        return live;
      },
    };
  }

  return {
    setTier: applyTier,
    resize(ratio: number) {
      dpr = ratio;
      geo.w = back.clientWidth || back.width / ratio;
      geo.h = back.clientHeight || back.height / ratio;
      const wanted = debrisCount(tier, geo.w, geo.h);
      if (wanted !== shards.n) rebuild();
    },
    setCenter(x: number, y: number, pxPerUnit: number) {
      geo.cx = x;
      geo.cy = y;
      geo.unit = pxPerUnit;
      if (!unitRef) unitRef = pxPerUnit;
      if (avoidAbs && geo.avoid) {
        geo.avoid[0] = avoidAbs[0] - x;
        geo.avoid[1] = avoidAbs[1] - y;
        geo.avoid[2] = avoidAbs[2] - x;
        geo.avoid[3] = avoidAbs[3] - y;
      }
    },
    // Items 820, 836: the heading's box on screen as [left, top, right, bottom] (or null), so no free prop hangs on it.
    setAvoid(rect: readonly number[] | null) {
      avoidAbs = rect ? [rect[0], rect[1], rect[2], rect[3]] : null;
      geo.avoid = rect ? [0, 0, 0, 0] : null;
      if (rect) {
        geo.avoid![0] = rect[0] - geo.cx;
        geo.avoid![1] = rect[1] - geo.cy;
        geo.avoid![2] = rect[2] - geo.cx;
        geo.avoid![3] = rect[3] - geo.cy;
      }
      props.contacts.w = 0;
    },
    setTime(seconds: number) {
      t = seconds;
      fxt = fxTime(seconds);
    },
    setHeat(h: number) {
      heat = h;
    },
    setAccent(rgb: Rgb) {
      accent = rgb;
      bank?.setAccent(rgb);
      propBank?.setAccent(rgb);
      paint();
      prebake();
    },
    get count() {
      return shards.n;
    },
    // Glow added to the core: a small ring-down per absorption plus one notch per six attached.
    get nudge() {
      return absorbNudge(shards.t1, fxt) + (rich() ? glowSteps(sortedT1, fxt) : 0);
    },
    // The wheel's recoil in CSS pixels at this moment.
    get recoil() {
      if (!rich()) {
        recoilOut.x = 0;
        recoilOut.y = 0;
        return recoilOut;
      }
      return recoilAt(shards, fxt, recoilOut);
    },
    get flightAngles() {
      return flight;
    },
    get flightCount() {
      return flightCount;
    },
    // Every shard's place for this frame, once; the two canvases then draw from it. Time stays on the effects clock, so the hit-stop freezes the shards.
    update() {
      const zoom = unitRef > 0 ? geo.unit / unitRef : 1;
      flightCount = 0;
      sleeping = fxt > PULSE_S + FX.emberSeconds;
      if (swayX.length < shards.n) {
        swayX = new Float32Array(shards.n);
        swayY = new Float32Array(shards.n);
      }
      for (let i = 0; i < shards.n; i++) {
        const p = shardAt(shards, i, fxt, geo, poses[i]);
        const par = Math.pow(zoom, LAYERS[shards.layer[i]].parallax);
        pars[i] = par;
        p.x *= par;
        p.y *= par;
        swayX[i] = 0;
        swayY[i] = 0;
        if (rich() && p.alive) {
          // Point 39: the camera sways a little, near pieces more than far ones, and the sway dies away as a piece reaches the core.
          swayShift(shards.layer[i], fxt, geo.unit, swayTmp);
          swayX[i] = swayTmp.x * (1 - p.e);
          swayY[i] = swayTmp.y * (1 - p.e);
          p.x += swayX[i];
          p.y += swayY[i];
        }
        if (rich() && p.alive) {
          // Point 57: a landing nearby nudges this piece by a pixel (lib/intro/chainNudge.ts).
          chainNudge(shards, i, fxt, p.a, chainOut);
          p.x += chainOut.x;
          p.y += chainOut.y;
        }
        if (p.alive && p.e > 0.02 && flightCount < flight.length) flight[flightCount++] = p.a;
      }
      if (props.n && rich()) {
        propContactsFor(shards, props, geo);
        if (propEv.w !== geo.w || propEv.h !== geo.h) {
          const list = geo.w > 0 ? bumpsFor(shards, geo).list : [];
          propEv = buildPropEvents(props, geo, hostAt, list, shards.layer);
        }
      }
      for (let k = 0; k < props.n; k++) {
        const pp = propState(props, k, fxt, geo, hostAt, pposes[k]);
        const h = props.host[k];
        if (pp.hole > 0) {
          // The hole it left rides on the host, so it takes the host's camera sway too.
          pp.hx += swayX[h] ?? 0;
          pp.hy += swayY[h] ?? 0;
        }
        if (!pp.alive) continue;
        if (pp.attached) {
          // Rides on its host, so it takes the host's camera sway too.
          pp.x += swayX[h] ?? 0;
          pp.y += swayY[h] ?? 0;
        } else if (h < 0) {
          const layer = props.layer[k];
          const par = Math.pow(zoom, LAYERS[layer].parallax);
          pp.x *= par;
          pp.y *= par;
          swayShift(layer, fxt, geo.unit, swayTmp);
          pp.x += swayTmp.x * (1 - pp.e);
          pp.y += swayTmp.y * (1 - pp.e);
        }
      }
    },
    drawBack() {
      if (!bctx || sleeping) return;
      bctx.lineJoin = "round";
      drawSet(bctx, 0, shards.backCount, false);
      drawProps(bctx, 0, props.backCount);
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.globalAlpha = 1;
    },
    drawFront() {
      if (!fctx || sleeping) return;
      fctx.lineJoin = "round";
      drawDim(fctx);
      drawSet(fctx, shards.backCount, shards.n, true);
      drawProps(fctx, props.backCount, props.n);
      drawPropArcs(fctx);
      if (rich()) drawCrumbs(fctx);
      drawBumps(fctx);
      drawWhoosh(fctx);
      drawLanding(fctx);
      drawSparks(fctx);
      drawEmbers(fctx);
      fctx.setTransform(1, 0, 0, 1, 0, 0);
      fctx.globalAlpha = 1;
    },
    clear() {
      bctx?.clearRect(0, 0, back.width, back.height);
      fctx?.clearRect(0, 0, front.width, front.height);
    },
    // Releases the canvas memory at the end of the intro.
    release() {
      back.width = 0;
      front.width = 0;
      bank?.clear();
      bank = null;
      propBank?.clear();
      propBank = null;
      // Item 974: nothing of the props or the nameplate outlives the intro.
      if (plate) {
        plate.canvas.width = 0;
        plate.canvas.height = 0;
      }
      plate = null;
      props = emptyProps();
      pposes = [];
      propEv = emptyEvents();
    },
    // Read-only view for the light layer (lib/intro/debrisLight.ts): this frame's poses (already parallaxed) and the drawn size of each piece.
    get view() {
      return { shards, poses, pars, geo, sizeOf, geoOf: (i: number) => shardGeometry(shards, i), time: fxt };
    },
    get pool() {
      return sparksDrawn;
    },
    // Item 681: the heavy landings the camera feels (the hero pieces and the heavy props), by second. Same list until the shard or prop set is rebuilt.
    get hits(): readonly LandHit[] {
      if (hitsFor !== shards || hitsProps !== props) {
        hitsFor = shards;
        hitsProps = props;
        hitList = landHits(shards, props);
      }
      return hitList;
    },
    // The table of prop touches, near misses, pop-offs and landings, for the swarm's sparks and flashes. The same object until the screen size changes.
    get propEvents(): PropEvents {
      return propEv;
    },
  };
}

export type Debris = ReturnType<typeof createDebris>;

// Landings heavy enough for the camera to feel (item 681): shards that are hero pieces (mass is their scale squared) and free props whose table mass is 3 or more (gears, bearings). Pure: only the arrays decide it.
export function landHits(s: Shards, p: Props): LandHit[] {
  const out: LandHit[] = [];
  for (let i = 0; i < s.n; i++) if (s.big[i] > 1.5) out.push({ t: s.t1[i], m: s.big[i] * s.big[i] });
  for (let k = 0; k < p.n; k++) {
    const m = PROP_TYPES[p.type[k]].mass;
    if (p.host[k] < 0 && m >= MOTION.landShakeMinMass) out.push({ t: p.t1[k], m });
  }
  return out.sort((a, b) => a.t - b.t);
}

// Where each piece meets the rim and ricochets (37): second, angle and size, for sparks and sound at the contact. Same pieces and times the flight uses.
export function rimHits(s: Shards, g: Geometry) {
  const out: { index: number; t: number; angle: number; big: number }[] = [];
  const core = CORE_R * g.unit;
  const rim = FX.rimUnits * g.unit;
  for (let i = 0; i < s.n; i++) {
    if (!(s.hero[i] || (s.rich && s.flags[i] & FLAG.BOUNCE))) continue;
    const edge = edgePx(s.a0[i], g);
    const hold = Math.min(edge * 0.97, Math.max(s.holdFrac[i] * edge, FX.holdMinUnits * g.unit));
    if (hold <= rim * 1.25) continue;
    const qc = Math.pow((hold - rim) / (hold - core), 1 / 2.2);
    out.push({ index: i, t: s.t0[i] + qc * (s.t1[i] - s.t0[i]), angle: s.a0[i] + s.swirl[i] * Math.pow(qc, 2.2), big: s.big[i] });
  }
  return out.sort((a, b) => a.t - b.t);
}
