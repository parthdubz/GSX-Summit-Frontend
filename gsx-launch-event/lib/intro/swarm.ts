import { clamp01 } from "./math";
import { areaFactor, debrisCount, edgePx, makeShards, type Geometry, type Shards } from "./debris";
import type { Tier } from "./quality";
import { EV_CONTACT, EV_GRAZE, EV_POP, hash3, hashN, SHEARED_ROW, type PropEvents } from "./propFx";
import { mulberry32, SEEDS } from "./rng";
import { SWARM } from "./tuning";

// The swarm: everything that makes the debris look like a crowd instead of 42 loose plates. Small extra pieces (21, 96), chunked panels (28), splits (26), tears with sparks and molten drops (23, 30), dust (22, 29), density (27) and the adaptive cap (93). All pure functions of time and seeds, so scrubbing matches playing; the canvas side lives in swarmFx.ts.
export const SWARM_SEED = 0x5a3a77;
const TAU = Math.PI * 2;
export const smoothstep = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

// ---- 96: power-law sizes ------------------------------------------------------------------
// Density of sizes proportional to s^-alpha on [lo, hi]: many tiny pieces, a few large ones. u in 0..1 is a uniform sample.
export function powerSize(u: number, lo: number, hi: number, alpha: number) {
  const e = 1 - alpha;
  return Math.pow(lo ** e + u * (hi ** e - lo ** e), 1 / e);
}
export function powerCdf(s: number, lo: number, hi: number, alpha: number) {
  const e = 1 - alpha;
  return clamp01((lo ** e - s ** e) / (lo ** e - hi ** e));
}

// ---- 27: density ---------------------------------------------------------------------------
// Share of the pieces that are kept at a distance rn (0 at the wheel, 1 at the screen edge along the piece's own direction).
export const density = (rn: number) => 1 - (1 - SWARM.densityFar) * smoothstep(SWARM.densityStart, 1, rn);
// A piece with threshold thr (0 to 0.85, fixed) is shown once the density passes it, fading in over about 0.12 of density.
export const visibility = (rn: number, thr: number) => clamp01((density(rn) - thr) * 8);

// ---- 21: counts -----------------------------------------------------------------------------
const targetFor = (tier: Tier) => (tier === "full" ? SWARM.targetFull : tier === "lite" ? SWARM.targetLite : SWARM.targetMinimal);
// Extras on top of the main set so the total is 120 / 60 / 24, thinned on small screens exactly like the main set.
export function extraCount(tier: Tier, width: number, height: number) {
  return Math.max(0, Math.round(targetFor(tier) * areaFactor(width, height)) - debrisCount(tier, width, height));
}

// ---- polygons ---------------------------------------------------------------------------------
// Eight small broken outlines (triangles to hexagons, some elongated), radius at most 1, as flat x,y lists.
export function makeShapes(count = 8, seed = SWARM_SEED ^ 0x77): Float32Array[] {
  const rnd = mulberry32(seed);
  return Array.from({ length: count }, (_, k) => {
    const nv = 3 + (k % 4);
    const stretch = 1 + rnd() * 0.9;
    const pts: number[] = [];
    let max = 0;
    for (let j = 0; j < nv; j++) {
      const a = (TAU * (j + (rnd() - 0.5) * 0.45)) / nv;
      const r = 0.72 + rnd() * 0.28;
      pts.push(Math.cos(a) * r * stretch, Math.sin(a) * r);
      max = Math.max(max, Math.hypot(pts[pts.length - 2], pts[pts.length - 1]));
    }
    return Float32Array.from(pts, (v) => v / max);
  });
}
export const SHAPES = makeShapes();

export function polyArea(p: ArrayLike<number>) {
  let a = 0;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    a += p[i] * p[j + 1] - p[j] * p[i + 1];
  }
  return Math.abs(a) / 2;
}

// Keeps the part of a polygon on the side nx,ny >= 0 of the line through the origin (Sutherland-Hodgman). The two halves of a cut add up to the whole.
export function clipHalf(p: ArrayLike<number>, nx: number, ny: number): Float32Array {
  const out: number[] = [];
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const ax = p[i * 2];
    const ay = p[i * 2 + 1];
    const bx = p[((i + 1) % n) * 2];
    const by = p[((i + 1) % n) * 2 + 1];
    const da = ax * nx + ay * ny;
    const db = bx * nx + by * ny;
    if (da >= 0) out.push(ax, ay);
    if (da >= 0 !== db >= 0) {
      const k = da / (da - db);
      out.push(ax + (bx - ax) * k, ay + (by - ay) * k);
    }
  }
  return Float32Array.from(out);
}

// ---- the set -------------------------------------------------------------------------------
export interface Group {
  first: number; // index of the leader; the five wedges are first..first+4
  tb: number; // second the panel breaks
  radius: number; // panel radius in wheel units
  wedge: Float32Array[]; // five triangles around the panel centre, in panel units
  cen: Float32Array; // their centroids (x, y per wedge)
  dir: Float32Array; // outward direction per wedge (x, y)
  speed: Float32Array; // units per second per wedge
  spin: Float32Array; // radians per second per wedge
}

export interface Tears {
  n: number;
  t: Float32Array; // second of the tear
  src: Uint8Array; // 0: pose from the extras, 1: pose from the main shards
  idx: Uint16Array; // piece the tear is on
  kind: Uint8Array; // 0 split, 1 chunk break, 2 molten shed from a big piece, 3 a prop's contact, near miss or pop-off (slice 3: sparks, flakes, oil, steam)
  nSp: Uint8Array;
  nDr: Uint8Array;
  sp: Float32Array; // per tear, per spark: direction offset (rad), speed (units/s), life (s), width
  dr: Float32Array; // per tear, per drop: direction offset, speed, life, radius (units)
  stride: { sp: number; dr: number; fl: number };
  // Kind 3 only (zero on the other rows): where it happens in wheel units, the direction the sparks leave in, what it is (low 3 bits: 0 contact, 1 near miss, 2 pop-off, 3 snap cascade, 4 shed puff; bit 8 steam, bit 16 oil), the metal, the mass, the depth layer, and the flakes: count, kind of the first ones (high nibble 1 hardware, 2 gear teeth, low nibble how many) and their numbers (direction offset, speed, life, size).
  px: Float32Array;
  py: Float32Array;
  pa: Float32Array;
  fx: Uint8Array;
  metal: Uint8Array;
  mass: Float32Array;
  lay: Uint8Array;
  nFl: Uint8Array;
  fk: Uint8Array;
  fl: Float32Array;
}

export interface SwarmSet {
  n: number;
  shards: Shards;
  sz: Float32Array; // size multiplier, power-law distributed
  sh: Uint8Array; // outline index
  shade: Uint8Array; // 0 to 5
  layer: Uint8Array;
  thr: Float32Array;
  group: Int16Array; // chunk group or -1
  slot: Uint8Array; // wedge within the group
  splitAt: Float32Array; // second of the split, or -1
  splitNx: Float32Array;
  splitNy: Float32Array;
  halfA: (Float32Array | null)[];
  halfB: (Float32Array | null)[];
  groups: Group[];
  tears: Tears;
}

const groupCount = (tier: Tier, n: number) => Math.min(Math.floor(n / 4 / 5), Math.round(tier === "full" ? SWARM.chunkGroupsFull : tier === "lite" ? SWARM.chunkGroupsLite : 0));

function makeGroup(first: number, leaderT0: number, rnd: () => number): Group {
  const R = SWARM.chunkRadius;
  const pv: number[] = [];
  for (let j = 0; j < 5; j++) {
    const a = (TAU * (j + (rnd() - 0.5) * 0.4)) / 5 + rnd() * 0.1;
    const r = R * (0.78 + rnd() * 0.3);
    pv.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  const c = [(rnd() - 0.5) * R * 0.15, (rnd() - 0.5) * R * 0.15];
  const g: Group = { first, tb: leaderT0 + 0.22 + rnd() * 0.2, radius: R, wedge: [], cen: new Float32Array(10), dir: new Float32Array(10), speed: new Float32Array(5), spin: new Float32Array(5) };
  for (let k = 0; k < 5; k++) {
    const ax = pv[k * 2];
    const ay = pv[k * 2 + 1];
    const bx = pv[((k + 1) % 5) * 2];
    const by = pv[((k + 1) % 5) * 2 + 1];
    const mx = (c[0] + ax + bx) / 3;
    const my = (c[1] + ay + by) / 3;
    g.cen[k * 2] = mx;
    g.cen[k * 2 + 1] = my;
    g.wedge.push(Float32Array.of(c[0] - mx, c[1] - my, ax - mx, ay - my, bx - mx, by - my));
    const len = Math.hypot(mx, my) || 1;
    const jitter = (rnd() - 0.5) * 0.5;
    g.dir[k * 2] = (mx / len) * Math.cos(jitter) - (my / len) * Math.sin(jitter);
    g.dir[k * 2 + 1] = (my / len) * Math.cos(jitter) + (mx / len) * Math.sin(jitter);
    g.speed[k] = SWARM.chunkSpeed * (0.55 + rnd() * 0.9);
    g.spin[k] = (rnd() < 0.5 ? -1 : 1) * (0.8 + rnd() * 2.2);
  }
  return g;
}

// Offset of wedge k from its place in the panel, in panel units, tau seconds after the break: quick at first, then drifting on loosely.
export function chunkOffset(g: Group, k: number, tau: number, out: { x: number; y: number } = { x: 0, y: 0 }) {
  if (tau <= 0) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const s = g.speed[k] * (tau + 0.35 * (1 - Math.exp(-tau * 4)));
  out.x = g.dir[k * 2] * s;
  out.y = g.dir[k * 2 + 1] * s;
  return out;
}

// Separation of the two halves of a split piece, in piece radii, tau seconds after the cut.
export const splitGap = (tau: number) => (tau <= 0 ? 0 : SWARM.splitSpread * (1 - Math.exp(-tau * 5)) + 0.25 * tau);

// ---- 23 and 30: sparks and drops --------------------------------------------------------------
export const SPARK_DRAG = 5;
// Distance a spark has flown after tau seconds, in wheel units: fast start, braked by drag.
export const sparkDist = (speed: number, tau: number) => (tau <= 0 ? 0 : (speed * (1 - Math.exp(-tau * SPARK_DRAG))) / SPARK_DRAG);
// Heat of a molten drop, 1 white-hot to 0.25 cooled, over its life.
export const dropHeat = (x: number) => 1 - 0.75 * Math.pow(clamp01(x), 0.7);
// A drop leaves at `speed` along its direction and is pulled toward the wheel's centre: distance along the flight and the pull, in wheel units.
export function dropFlight(speed: number, tau: number) {
  return { along: speed * tau, pull: 0.5 * SWARM.dropGravity * tau * tau };
}

function makeTears(set: SwarmSet, main: Shards | null, tier: Tier, rnd: () => number): Tears {
  const full = tier === "full";
  const SP = Math.round(full ? SWARM.sparksFull : tier === "lite" ? SWARM.sparksLite : 0);
  const DR = Math.round(full ? SWARM.dropFull : tier === "lite" ? SWARM.dropLite : 0);
  const rows: { t: number; src: number; idx: number; kind: number }[] = [];
  if (tier !== "minimal") {
    for (let i = 0; i < set.n; i++) if (set.splitAt[i] >= 0) rows.push({ t: set.splitAt[i], src: 0, idx: i, kind: 0 });
    for (const g of set.groups) rows.push({ t: g.tb, src: 0, idx: g.first, kind: 1 });
    if (main) {
      for (let i = 0; i < main.n; i++) {
        if (main.big[i] <= 1.5) continue;
        const from = Math.max(main.t0[i] + 0.05, 1.05);
        for (let t = from; t < main.t1[i] - 0.12; t += 0.07) rows.push({ t, src: 1, idx: i, kind: 2 });
      }
    }
  }
  rows.sort((a, b) => a.t - b.t || a.idx - b.idx);
  const n = rows.length;
  const tears: Tears = {
    n,
    t: new Float32Array(n),
    src: new Uint8Array(n),
    idx: new Uint16Array(n),
    kind: new Uint8Array(n),
    nSp: new Uint8Array(n),
    nDr: new Uint8Array(n),
    sp: new Float32Array(n * SP * 4),
    dr: new Float32Array(n * DR * 4),
    stride: { sp: SP * 4, dr: DR * 4, fl: 0 },
    px: new Float32Array(n),
    py: new Float32Array(n),
    pa: new Float32Array(n),
    fx: new Uint8Array(n),
    metal: new Uint8Array(n),
    mass: new Float32Array(n),
    lay: new Uint8Array(n),
    nFl: new Uint8Array(n),
    fk: new Uint8Array(n),
    fl: new Float32Array(0),
  };
  rows.forEach((row, e) => {
    tears.t[e] = row.t;
    tears.src[e] = row.src;
    tears.idx[e] = row.idx;
    tears.kind[e] = row.kind;
    const shed = row.kind === 2;
    tears.nSp[e] = shed ? 0 : row.kind === 1 ? SP : Math.max(0, SP - 1);
    tears.nDr[e] = shed ? Math.min(DR, 2) : DR;
    for (let k = 0; k < tears.nSp[e]; k++) {
      const o = e * tears.stride.sp + k * 4;
      tears.sp[o] = (rnd() - 0.5) * 2.6;
      tears.sp[o + 1] = SWARM.sparkSpeed * (0.45 + rnd() * 0.75);
      tears.sp[o + 2] = SWARM.sparkLife * (0.6 + rnd() * 0.7);
      tears.sp[o + 3] = 0.8 + rnd() * 0.9;
    }
    for (let k = 0; k < tears.nDr[e]; k++) {
      const o = e * tears.stride.dr + k * 4;
      tears.dr[o] = (rnd() - 0.5) * 3.2;
      tears.dr[o + 1] = 6 + rnd() * 16;
      tears.dr[o + 2] = 0.5 + rnd() * 0.45;
      // The first drop of a tear and a few others are globs: larger and wobbling.
      tears.dr[o + 3] = k === 0 && !shed ? 0.8 + rnd() * 0.35 : 0.3 + rnd() * 0.35;
    }
  });
  return tears;
}

// ---- slice 3: sparks, flakes, oil and steam at the props (601-655) -------------------------------------------------
// Kind 3 of the tear table. The base table (kinds 0 to 2) is copied as it is; the new rows are merged in by time, with their own numbers from their own hashed streams, so the old rows never change.
const SUB_CONTACT = 0;
const SUB_GRAZE = 1;
const SUB_POP = 2;
const SUB_SNAP = 3;
const SUB_PUFF = 4;
export const FX_STEAM = 8;
export const FX_OIL = 16;
export const subOf = (fx: number) => fx & 7;

interface PropRow {
  t: number;
  ev: number;
  sub: number;
}

export function withPropTears(base: Tears, ev: PropEvents, tier: Tier): Tears {
  if (tier === "minimal" || ev.n === 0) return base;
  const full = tier === "full";
  const SPMAX = Math.round(full ? SWARM.propSparksFull : SWARM.propSparksLite);
  const FLMAX = Math.round(full ? SWARM.propFlakesMax : Math.min(2, SWARM.propFlakesMax));
  const rows: PropRow[] = [];
  // The pop-offs that spray oil (621, 622): the few with the lowest hash, so they are the same on every run.
  const pops: number[] = [];
  for (let e = 0; e < ev.n; e++) if (ev.kind[e] === EV_POP) pops.push(e);
  const oil = new Set(pops.sort((a, b) => hash3(SEEDS.propFx, a, 805) - hash3(SEEDS.propFx, b, 805)).slice(0, Math.max(0, Math.round(SWARM.propOilEmitters))));
  for (let e = 0; e < ev.n; e++) {
    const k = ev.kind[e];
    if (k === EV_CONTACT) rows.push({ t: ev.t[e], ev: e, sub: SUB_CONTACT });
    else if (k === EV_GRAZE) rows.push({ t: ev.t[e], ev: e, sub: SUB_GRAZE });
    else if (k === EV_POP) {
      rows.push({ t: ev.t[e], ev: e, sub: SUB_POP });
      rows.push({ t: ev.t[e] + 0.02, ev: e, sub: SUB_PUFF });
      rows.push({ t: ev.t[e] + SWARM.propSnapDelayS, ev: e, sub: SUB_SNAP });
    }
  }
  if (rows.length === 0) return base;
  rows.sort((a, b) => a.t - b.t || a.ev - b.ev || a.sub - b.sub);
  // Merge by time; on a tie the old row goes first.
  const order: { src: "b" | "p"; i: number }[] = [];
  let bi = 0;
  let pi = 0;
  while (bi < base.n || pi < rows.length) {
    if (pi >= rows.length || (bi < base.n && base.t[bi] <= rows[pi].t)) order.push({ src: "b", i: bi++ });
    else order.push({ src: "p", i: pi++ });
  }
  const n = order.length;
  const strideSp = Math.max(base.stride.sp, SPMAX * 4);
  const strideDr = Math.max(base.stride.dr, 12);
  const strideFl = Math.max(1, FLMAX) * 4;
  const out: Tears = {
    n,
    t: new Float32Array(n),
    src: new Uint8Array(n),
    idx: new Uint16Array(n),
    kind: new Uint8Array(n),
    nSp: new Uint8Array(n),
    nDr: new Uint8Array(n),
    sp: new Float32Array(n * strideSp),
    dr: new Float32Array(n * strideDr),
    stride: { sp: strideSp, dr: strideDr, fl: strideFl },
    px: new Float32Array(n),
    py: new Float32Array(n),
    pa: new Float32Array(n),
    fx: new Uint8Array(n),
    metal: new Uint8Array(n),
    mass: new Float32Array(n),
    lay: new Uint8Array(n),
    nFl: new Uint8Array(n),
    fk: new Uint8Array(n),
    fl: new Float32Array(n * strideFl),
  };
  order.forEach((o, e) => {
    if (o.src === "b") {
      const b = o.i;
      out.t[e] = base.t[b];
      out.src[e] = base.src[b];
      out.idx[e] = base.idx[b];
      out.kind[e] = base.kind[b];
      out.nSp[e] = base.nSp[b];
      out.nDr[e] = base.nDr[b];
      out.sp.set(base.sp.subarray(b * base.stride.sp, (b + 1) * base.stride.sp), e * strideSp);
      out.dr.set(base.dr.subarray(b * base.stride.dr, (b + 1) * base.stride.dr), e * strideDr);
      return;
    }
    const row = rows[o.i];
    const v = row.ev;
    const mass = ev.mass[v];
    const sub = row.sub;
    const rnd = mulberry32((SEEDS.propFx ^ Math.imul(v + 1, 0x9e3779b1) ^ Math.imul(sub + 3, 0x85ebca6b)) >>> 0);
    out.t[e] = row.t;
    out.src[e] = 2;
    out.kind[e] = 3;
    out.px[e] = ev.x[v];
    out.py[e] = ev.y[v];
    out.pa[e] = ev.ang[v];
    out.metal[e] = ev.metal[v];
    out.mass[e] = mass;
    out.lay[e] = ev.layer[v];
    let fx = sub;
    let nSp = 0;
    let spread = 2.2;
    let speedK = 1;
    let lifeK = 1;
    if (sub === SUB_CONTACT) nSp = full ? Math.min(SPMAX, 4 + Math.floor(mass * (SPMAX - 4 + 0.99))) : Math.min(SPMAX, 3 + (mass > 0.5 ? 1 : 0));
    else if (sub === SUB_GRAZE) {
      // 602: a narrow fan, fast, all on one side.
      nSp = Math.min(SPMAX, full ? 5 : 3);
      spread = 0.5;
      speedK = 1.25;
    } else if (sub === SUB_POP) {
      nSp = Math.min(SPMAX, full ? 5 : 3);
      spread = 3;
      if (full || oil.has(v)) fx |= FX_STEAM;
      if (oil.has(v)) fx |= FX_OIL;
    } else if (sub === SUB_SNAP) {
      // 606: the second, smaller burst of a pop-off, wider and slower.
      nSp = Math.min(SPMAX, full ? 4 : 2);
      spread = 3.6;
      speedK = 0.8;
    } else {
      // 444: the three-spark puff the popped bolt sheds as it goes.
      nSp = Math.min(SPMAX, full ? 3 : 2);
      spread = 1.2;
      speedK = 0.4;
      lifeK = 0.8;
    }
    out.nSp[e] = nSp;
    for (let s = 0; s < nSp; s++) {
      const q = e * strideSp + s * 4;
      out.sp[q] = (rnd() - 0.5) * spread;
      out.sp[q + 1] = SWARM.propSparkSpeed * speedK * (0.5 + rnd() * 0.8);
      out.sp[q + 2] = SWARM.propSparkLife * lifeK * (0.6 + rnd() * 0.7);
      out.sp[q + 3] = 0.7 + rnd() * 0.7;
    }
    if (fx & FX_OIL && sub === SUB_POP) {
      const nDr = full ? 3 : 1;
      out.nDr[e] = nDr;
      for (let s = 0; s < nDr; s++) {
        const q = e * strideDr + s * 4;
        out.dr[q] = (rnd() - 0.5) * 2.4;
        out.dr[q + 1] = 5 + rnd() * 12;
        out.dr[q + 2] = 0.45 + rnd() * 0.4;
        out.dr[q + 3] = 0.3 + rnd() * 0.3;
      }
    }
    if (sub === SUB_CONTACT && FLMAX > 0) {
      // 642, 643: rust and paint specks, no more than propFlakesMax. 650-652: a heavy part also knocks off a few washers and screws; 655: a sheared gear loses teeth.
      const heavy = ev.ptype[v] !== 255 && mass >= 0.5;
      const kindHw = ev.ptype[v] === SHEARED_ROW ? 2 : heavy ? 1 : 0;
      const nHw = kindHw ? Math.min(FLMAX, full ? 3 : 1) : 0;
      const nFl = Math.min(FLMAX, nHw + 2 + Math.floor(mass * 4));
      out.nFl[e] = nFl;
      out.fk[e] = (kindHw << 4) | nHw;
      for (let s = 0; s < nFl; s++) {
        const q = e * strideFl + s * 4;
        out.fl[q] = (rnd() - 0.5) * 3.2;
        out.fl[q + 1] = 6 + rnd() * 14;
        out.fl[q + 2] = 0.35 + rnd() * 0.35;
        out.fl[q + 3] = s < nHw ? 0.9 + rnd() * 0.5 : 0.25 + rnd() * 0.3;
      }
    }
    out.fx[e] = fx;
  });
  return out;
}

// 611: a spark's own drag from a hash of its tear and index (no stored number, nothing allocated).
export const sparkDragU = (e: number, s: number) => hashN(e * 131 + s * 17 + 0x970fe5);

// Builds the extras: `n` small pieces on seeded paths (the same motion as the main shards, from `shardAt`), absorbed before the final fragment's gap. `main` is the main shard set, used only for the molten shed of its big pieces.
export function makeSwarm(n: number, tier: Tier, main: Shards | null = null, seed: number = SWARM_SEED): SwarmSet {
  const rnd = mulberry32(seed ^ 0x9e37);
  const shards = makeShards(n, seed, false);
  shards.hero.fill(0);
  shards.big.fill(1);
  const set: SwarmSet = {
    n,
    shards,
    sz: new Float32Array(n),
    sh: new Uint8Array(n),
    shade: new Uint8Array(n),
    layer: new Uint8Array(n),
    thr: new Float32Array(n),
    group: new Int16Array(n).fill(-1),
    slot: new Uint8Array(n),
    splitAt: new Float32Array(n).fill(-1),
    splitNx: new Float32Array(n),
    splitNy: new Float32Array(n),
    halfA: new Array<Float32Array | null>(n).fill(null),
    halfB: new Array<Float32Array | null>(n).fill(null),
    groups: [],
    tears: undefined as unknown as Tears,
  };
  const lo = SWARM.firstLandS;
  const hi = SWARM.lastLandS;
  for (let i = 0; i < n; i++) {
    const x = clamp01((shards.t1[i] - 1.75) / 0.55);
    shards.t1[i] = Math.min(hi, Math.max(lo + x ** 0.6 * (hi - lo), shards.t0[i] + 0.25));
    set.sz[i] = powerSize(rnd(), SWARM.sizeMin, SWARM.sizeMax, SWARM.sizeAlpha);
    set.sh[i] = Math.floor(rnd() * SHAPES.length);
    set.shade[i] = Math.floor(rnd() * 6);
    set.layer[i] = shards.layer[i];
    set.thr[i] = rnd() * 0.85;
  }
  // 28: the first 5 x G extras are G panels; each breaks into its five wedges while flying.
  const groups = groupCount(tier, n);
  for (let g = 0; g < groups; g++) {
    const first = g * 5;
    shards.t0[first] = 1 + rnd() * 0.15;
    shards.t1[first] = hi - rnd() * 0.12;
    shards.outside[first] = 1;
    shards.holdFrac[first] = Math.max(shards.holdFrac[first], 0.7);
    const grp = makeGroup(first, shards.t0[first], rnd);
    set.groups.push(grp);
    for (let k = 0; k < 5; k++) {
      set.group[first + k] = g;
      set.slot[first + k] = k;
      set.layer[first + k] = 2;
      set.thr[first + k] = rnd() * 0.1;
    }
  }
  // 26: one standalone extra in `every` splits in two partway through its flight.
  const every = Math.round(tier === "full" ? SWARM.splitEveryFull : tier === "lite" ? SWARM.splitEveryLite : 0);
  if (every > 0) {
    for (let i = groups * 5; i < n; i++) {
      if (i % every !== 2) continue;
      const span = shards.t1[i] - shards.t0[i];
      if (span < 0.3) continue;
      set.splitAt[i] = shards.t0[i] + span * (0.2 + rnd() * 0.3);
      const a = rnd() * TAU;
      set.splitNx[i] = Math.cos(a);
      set.splitNy[i] = Math.sin(a);
      set.halfA[i] = clipHalf(SHAPES[set.sh[i]], Math.cos(a), Math.sin(a));
      set.halfB[i] = clipHalf(SHAPES[set.sh[i]], -Math.cos(a), -Math.sin(a));
      set.thr[i] = Math.min(set.thr[i], 0.4);
    }
  }
  set.tears = makeTears(set, main, tier, rnd);
  return set;
}

// ---- 22 and 29: dust ----------------------------------------------------------------------------
export interface Dust {
  n: number;
  r: Float32Array; // radius as a share of the farthest corner: u^1.6, so denser near the wheel
  a: Float32Array;
  z: Float32Array; // depth, 0 far to 1 near
  cls: Uint8Array; // 0 far, 1 mid, 2 near
  dx: Float32Array;
  dy: Float32Array;
  bright: Uint8Array;
}

export function makeDust(n: number, seed: number = SWARM_SEED ^ 0xd057): Dust {
  const rnd = mulberry32(seed);
  const d: Dust = { n, r: new Float32Array(n), a: new Float32Array(n), z: new Float32Array(n), cls: new Uint8Array(n), dx: new Float32Array(n), dy: new Float32Array(n), bright: new Uint8Array(n) };
  for (let i = 0; i < n; i++) {
    d.r[i] = Math.pow(rnd(), 1.6);
    d.a[i] = rnd() * TAU;
    d.cls[i] = i % 3;
    d.z[i] = [0.2, 0.55, 0.9][d.cls[i]] + (rnd() - 0.5) * 0.15;
    const heading = rnd() * TAU;
    const speed = SWARM.dustDriftPx * (0.4 + d.z[i]) * (0.6 + rnd() * 0.8);
    d.dx[i] = Math.cos(heading) * speed;
    d.dy[i] = Math.sin(heading) * speed;
    d.bright[i] = rnd() < 0.1 ? 1 : 0;
  }
  return d;
}

// Where dust speck i is at second t, in CSS pixels. The drift is slow and steady (29), the pull draws specks a little toward the wheel while the debris is pulled in (1.0 to 2.3 s), and the camera's zoom moves near specks more than far ones (parallax).
export function dustAt(d: Dust, i: number, t: number, zoom: number, g: Geometry, out: { x: number; y: number } = { x: 0, y: 0 }) {
  const reach = Math.hypot(Math.max(g.cx, g.w - g.cx), Math.max(g.cy, g.h - g.cy));
  const pull = 1 - 0.22 * d.z[i] * (1 - (1 - smoothstep(1, 2.3, t)) ** 2);
  const r = d.r[i] * reach * pull;
  let x = Math.cos(d.a[i]) * r + d.dx[i] * t;
  let y = Math.sin(d.a[i]) * r + d.dy[i] * t;
  const k = Math.pow(Math.max(zoom, 0.01), 0.3 + d.z[i] * 0.9);
  x *= k;
  y *= k;
  out.x = g.cx + x;
  out.y = g.cy + y;
  return out;
}

// Fade of everything ambient (dust, blur): comes in over 0.8 s, dissolves through the charge phase.
export const ambientAlpha = (t: number) => clamp01(t / 0.8) * (1 - smoothstep(SWARM.fadeFromS, SWARM.fadeToS, t));

export const dustCount = (tier: Tier) => Math.round(tier === "full" ? SWARM.dustFull : tier === "lite" ? SWARM.dustLite : 0);

// ---- 93: adaptive cap ---------------------------------------------------------------------------------
export interface Budget {
  ema: number;
  scale: number;
}
export const newBudget = (): Budget => ({ ema: 16.7, scale: 1 });
// One frame's time in ms (already divided by the number of frames the draw skipped). Stalls and pauses (over 100 ms, or not positive) are ignored. Returns the share of particles to draw, between budgetMin and 1.
export function budgetStep(b: Budget, ms: number) {
  if (!(ms > 0) || ms > 100) return b.scale;
  b.ema += (ms - b.ema) * 0.08;
  if (b.ema > SWARM.budgetSlowMs) b.scale = Math.max(SWARM.budgetMin, b.scale - 0.04);
  else if (b.ema < SWARM.budgetFastMs) b.scale = Math.min(1, b.scale + 0.01);
  return b.scale;
}
export const capCount = (n: number, scale: number) => Math.min(n, Math.ceil(n * clamp01(scale)));

// Distance ratio used by density: how far along its own way to the screen edge a piece at (x, y) from the centre is.
export function reachOf(x: number, y: number, g: Geometry) {
  return Math.min(1, Math.hypot(x, y) / edgePx(Math.atan2(y, x), g));
}
