import { clamp01, edgePx } from "./math";
import { isDebugSearch } from "./debugFlag";
import type { Shards } from "./debris";
import { M, MO, ramp, smooth, spinClock, tilt, wrapPi } from "./debrisMotion";
import { alignTo, beatEnv, bounceArc, deform, flipTurn, grazeEnv, landSquash, newContacts, overshoot, pullStretch, rollTurn, spinKeep, unscrew, type PropContacts } from "./propMotion";
import {
  ballBearing, bearingRace, castleNut, chainLinks, circlip, coilSpring, cotterPin, eyeBolt, flatWasher, hexBolt, hexNut, hexStandoff, looseBall, oRing, phillipsScrew, poppedRivet, ratchetWheel, rivetHead, rollerBearing, shearedGear, slottedScrew, splitWasher, spurGear, stretchedSpring, wingNut,
  type PropPaintOptions, type PropPainter,
} from "./propPaint";
import type { Tier } from "./quality";
import { SEEDS } from "./rng";
import { FORM, type ShardGeo } from "./shardGeometry";
import { hashU, ppuFor, type PaintCtx, type Rgb3 } from "./shardSprite";
import { DEBRIS, DEBRIS_SPECS, FX, MOTION, type TuningSpec } from "./tuning";

export type { PropPaintOptions, PropPainter };

// Mechanical props: nuts, bolts, screws, washers, gears, bearings, springs, rivets, pins and links that fly in with the shards (docs/intro-debris-1000-ideas.md, items 1-40, 101-125, 151-153, 361-366, 392-400, and slice 2: 401-469, 504-536, 802-804). Painters live in propPaint.ts, the closed-form motion helpers in propMotion.ts.
//
// Rules this file keeps:
// - Props draw their numbers from their own seed streams (SEEDS.props, propMotion, propFx) with one hash per (stream, prop, salt). They never touch the stream makeShards uses, so no shard, absorption second or bump moves.
// - Motion is a pure function of (props, index, time, geometry): nothing here reads a clock or draws a random number. A hosted prop follows its host shard (a sampler is passed in) and pops off at a seeded second, keeping the host's velocity.
// - Every prop is gone by `propT1Max()`, before the quiet gap that precedes the final slab, and none of them changes a shard's t0 or t1.

const TAU = Math.PI * 2;
// The same wheel radius debris.ts uses (CORE_R); kept here so this module needs nothing from debris.ts at run time. A test pins the two together.
export const PROP_CORE_R = 12;
// The second the last shard lands in makeShards' assignRoles.
const LAST_LAND = 2.3;
// Latest second a prop may still be on screen: the last ordinary shard goes at LAST_LAND - finalGapS, and props go a hair before it.
export const propT1Max = () => LAST_LAND - DEBRIS.finalGapS - 0.02;

// ---- the prop table ---------------------------------------------------------------------------


export interface PropType {
  id: string;
  painter: PropPainter;
  // Radius of the drawing in wheel units (before the layer's size factor).
  size: number;
  // 0 heavy and slow, 1 ordinary, 2 small and fast.
  spin: 0 | 1 | 2;
  tier: "full" | "lite";
  // Metals this prop may be made of (ids of shardSprite's METALS, then 6 blue, 7 gold, 8 red anodised: propPaint ANODISED).
  metals: readonly number[];
  // How many copies of it sit in the pick list (more = commoner).
  weight: number;
  // Long props fly nose first and roll about their long axis (item 401, 408).
  long: boolean;
  // Small fasteners may start on a shard and pop off it (items 361-366).
  hostable: boolean;
  // Relative mass (460, 416) and how bouncy it is (415).
  mass: number;
  rest: number;
  // Fasteners land after plates and gears (802, 803).
  fastener: boolean;
  // Balls and rings roll along their path (413).
  roll: boolean;
  // Item 801: only parts that plausibly belong to a wheel assembly may appear; a row that says false is never picked, whatever its tier.
  belongsTo: boolean;
  // The family the debug flag ?props=-gears switches off (item 957).
  family: PropFamily;
}

export const PROP_FAMILIES = ["fasteners", "gears", "bearings", "springs", "rings", "chain"] as const;
export type PropFamily = (typeof PROP_FAMILIES)[number];
const FAMILY_OF: Record<string, PropFamily> = {
  spurGear: "gears", shearedGear: "gears", ratchetWheel: "gears",
  ballBearing: "bearings", looseBall: "bearings", rollerBearing: "bearings", bearingRace: "bearings",
  coilSpring: "springs", stretchedSpring: "springs",
  oRing: "rings", circlip: "rings",
  chainLinks: "chain",
};
// Parts of a wheel's own hardware. Anything not listed here is left out of the pools (801).
const BELONGS_TO_WHEEL = new Set([
  "hexNut", "castleNut", "hexBolt", "phillipsScrew", "slottedScrew", "flatWasher", "splitWasher", "spurGear", "shearedGear", "ratchetWheel", "ballBearing", "looseBall", "coilSpring", "stretchedSpring",
  "rollerBearing", "bearingRace", "hexStandoff", "rivetHead", "poppedRivet", "cotterPin", "circlip", "oRing", "eyeBolt", "wingNut", "chainLinks",
]);

const row = (id: string, painter: PropPainter, size: number, spin: 0 | 1 | 2, tier: "full" | "lite", metals: readonly number[], long: boolean, hostable: boolean, mass: number, rest: number, fastener: boolean, roll = false): PropType => ({ id, painter, size, spin, tier, metals, weight: 1, long, hostable, mass, rest, fastener, roll, belongsTo: BELONGS_TO_WHEEL.has(id), family: FAMILY_OF[id] ?? "fasteners" });

export const PROP_TYPES: readonly PropType[] = [
  row("hexNut", hexNut, 4.6, 2, "lite", [0, 4, 1, 6], false, true, 0.4, 0.3, true),
  row("castleNut", castleNut, 5, 2, "full", [1, 0, 4, 7], false, true, 0.5, 0.3, true),
  row("hexBolt", hexBolt, 10, 1, "lite", [0, 4, 3], true, true, 1, 0.3, true),
  row("phillipsScrew", phillipsScrew, 4.2, 2, "full", [4, 1, 0, 8], false, true, 0.25, 0.3, true),
  row("slottedScrew", slottedScrew, 3.8, 2, "full", [4, 1, 0, 7], false, true, 0.25, 0.3, true),
  row("flatWasher", flatWasher, 5, 2, "lite", [4, 0, 1, 6, 8], false, true, 0.15, 0.35, true),
  row("splitWasher", splitWasher, 4.6, 2, "full", [4, 0, 1, 7], false, true, 0.15, 0.35, true),
  row("spurGear", spurGear, 8, 0, "lite", [0, 3, 1, 2], false, false, 5, 0.2, false),
  row("shearedGear", shearedGear, 8.5, 0, "full", [0, 3, 2], false, false, 5.5, 0.2, false),
  row("ratchetWheel", ratchetWheel, 7, 1, "full", [0, 4, 3], false, false, 3, 0.2, false),
  row("ballBearing", ballBearing, 7, 1, "full", [4, 0, 5, 6], false, false, 4, 0.35, false, true),
  row("looseBall", looseBall, 2.8, 2, "full", [4, 5], false, true, 0.6, 0.7, false, true),
  row("coilSpring", coilSpring, 9, 1, "full", [0, 2, 4], true, false, 1.5, 0.5, false),
  row("stretchedSpring", stretchedSpring, 10, 1, "full", [0, 2, 4], true, false, 1.5, 0.5, false),
  // Slice 2 rows (all full tier: lite keeps its four).
  row("rollerBearing", rollerBearing, 6.6, 1, "full", [4, 0, 3, 6], false, false, 3, 0.3, false, true),
  row("bearingRace", bearingRace, 6, 1, "full", [4, 0, 5], false, false, 2.5, 0.3, false),
  row("hexStandoff", hexStandoff, 8, 1, "full", [0, 4, 7, 1], true, false, 1.2, 0.25, true),
  row("rivetHead", rivetHead, 3.4, 2, "full", [1, 2, 4, 7], false, true, 0.2, 0.3, true),
  row("poppedRivet", poppedRivet, 3.6, 2, "full", [4, 0, 1], false, true, 0.25, 0.3, true),
  row("cotterPin", cotterPin, 6.4, 1, "full", [4, 1, 0], true, false, 0.2, 0.3, true),
  row("circlip", circlip, 4.6, 2, "full", [0, 4, 8], false, true, 0.15, 0.4, true),
  row("oRing", oRing, 4.4, 2, "full", [0, 8, 6], false, false, 0.1, 0.75, false, true),
  row("eyeBolt", eyeBolt, 8, 1, "full", [4, 0, 6], true, false, 1, 0.3, true),
  row("wingNut", wingNut, 5.2, 2, "full", [4, 1, 7, 6], false, true, 0.4, 0.3, true),
  row("chainLinks", chainLinks, 7.6, 1, "full", [0, 4, 1], true, false, 0.8, 0.3, false),
];

// The separate radius table for contacts (item 442), in wheel units at size factor 1: smaller than the drawing, and smaller again for long props, so only a real touch counts.
export const PROP_BUMP_R: readonly number[] = PROP_TYPES.map((t) => t.size * (t.long ? 0.3 : 0.45));

// Which table rows each tier may use: lite keeps the four commonest, minimal none (item 392).
export const PROP_TIERS: Record<Tier, readonly number[]> = {
  full: PROP_TYPES.map((t, i) => (t.belongsTo ? i : -1)).filter((i) => i >= 0),
  lite: PROP_TYPES.map((t, i) => (t.tier === "lite" && t.belongsTo ? i : -1)).filter((i) => i >= 0),
  minimal: [],
};

// How many props a tier gets for a shard count (already thinned by screen area in debrisCount, so props thin the same way).
export function propCount(tier: Tier, shardCount: number): number {
  if (tier === "minimal" || shardCount <= 0) return 0;
  const share = tier === "full" ? DEBRIS.propShare : DEBRIS.propLiteShare;
  return Math.max(0, Math.round(share * shardCount));
}

// Item 957: ?props=-gears,-springs switches whole families off, for debugging. Only read when the page is in debug mode (?intro=debug), so a stray query on the live page changes nothing. Unknown names are ignored.
export function parsePropFlags(search: string): ReadonlySet<PropFamily> {
  const params = new URLSearchParams(search);
  const out = new Set<PropFamily>();
  if (!isDebugSearch(search)) return out;
  for (const part of (params.get("props") ?? "").split(",")) {
    const name = part.trim().replace(/^-/, "") as PropFamily;
    if (part.trim().startsWith("-") && (PROP_FAMILIES as readonly string[]).includes(name)) out.add(name);
  }
  return out;
}

// Item 941: the prop knobs of the tuning tables in one place, in the shape the panel reads (value, unit, min, max).
export const PROP_SPECS = Object.fromEntries(Object.entries(DEBRIS_SPECS).filter(([key]) => key.startsWith("prop"))) as Record<string, TuningSpec>;

// ---- the prop set ------------------------------------------------------------------------------

export interface Props {
  n: number;
  seed: number;
  tier: Tier;
  type: Uint8Array;
  layer: Uint8Array;
  metal: Uint8Array;
  variant: Float32Array;
  // Draw size factor (a hosted prop's is relative to its host's).
  size: Float32Array;
  // Host shard index, or -1 for a free flyer; the offset (x, y) and turn of a hosted prop in its host's own units.
  host: Int16Array;
  lx: Float32Array;
  ly: Float32Array;
  lrot: Float32Array;
  // Second the prop pops off its host (hosted ones), its direction and strength, and its spin afterwards.
  detachAt: Float32Array;
  kickA: Float32Array;
  kickS: Float32Array;
  spinD: Float32Array;
  // Free-flyer path.
  a0: Float32Array;
  holdFrac: Float32Array;
  startFrac: Float32Array;
  swirl: Float32Array;
  delay: Float32Array;
  rot0: Float32Array;
  spin: Float32Array;
  axisW: Float32Array;
  axisP: Float32Array;
  t0: Float32Array;
  t1: Float32Array;
  outside: Uint8Array;
  // Per-prop tumble numbers in the stride debrisMotion's tilt() reads.
  mo: Float32Array;
  order: Uint16Array;
  backCount: number;
  // Slice 2: the bolt a free nut unscrews from (-1 = none); a flag for the few straight fast rods (429); the second a long prop flips (-1 = never, 402); the one seeded last bolt (803, 804, -1 = none).
  partner: Int16Array;
  missile: Uint8Array;
  flipAt: Float32Array;
  lastBolt: number;
  // Item 864: 1-based place of a prop in the bearing avalanche (0 = not part of it).
  group: Uint8Array;
  // Touches and near misses with shards (442, 450), filled by the renderer once the geometry is known.
  contacts: PropContacts;
}

const BOLT = PROP_TYPES.findIndex((t) => t.id === "hexBolt");
const idsOf = (...ids: string[]) => ids.map((id) => PROP_TYPES.findIndex((t) => t.id === id));
// Nuts that can unscrew from a bolt, and the bolts they unscrew from (item 469).
const NUTS = idsOf("hexNut", "castleNut", "wingNut");
const BOLTS = idsOf("hexBolt", "eyeBolt");
const MAX_PAIRS = 4;
// Mass on a 0..1 scale (log), for the landing order.
const massRank = (ty: number) => clamp01(Math.log(PROP_TYPES[ty].mass / 0.1) / Math.log(55));
const LAYER_PATTERN = [0, 0, 1, 1, 1, 1, 2, 2] as const;
// Size range and lateness of each depth layer, the same as the shards'.
const LAYER_SIZE = [
  { lo: 0.7, hi: 0.95, late: 0.12 },
  { lo: 0.9, hi: 1.2, late: 0 },
  { lo: 1.1, hi: 1.4, late: -0.05 },
] as const;
const CORNERS = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4] as const;

const NO_FAMILIES: ReadonlySet<PropFamily> = new Set();

export function emptyProps(tier: Tier = "minimal", seed: number = SEEDS.props): Props {
  return makeProps(null, tier, () => null, seed);
}

// Struct-of-arrays, built once per shard set. `geoOf` gives a shard's outline so a hosted prop can be placed on it. Every number is its own hash of (stream, index, salt), so adding or removing a prop never shifts another.
export function makeProps(s: Pick<Shards, "n" | "final" | "layer" | "outside" | "t0" | "t1"> | null, tier: Tier, geoOf: (i: number) => ShardGeo | null, seed: number = SEEDS.props, off: ReadonlySet<PropFamily> = NO_FAMILIES): Props {
  const n = s ? propCount(tier, s.n) : 0;
  const pool = PROP_TIERS[tier].filter((id) => !off.has(PROP_TYPES[id].family)).flatMap((id) => Array.from({ length: PROP_TYPES[id].weight }, () => id));
  // The pick list, shuffled once by hash so every type shows up as soon as there are enough props.
  const perm = pool.map((id, j) => ({ id, key: hashU(seed, j, 3) })).sort((a, b) => a.key - b.key || a.id - b.id).map((e) => e.id);
  const p: Props = {
    n,
    seed,
    tier,
    type: new Uint8Array(n),
    layer: new Uint8Array(n),
    metal: new Uint8Array(n),
    variant: new Float32Array(n),
    size: new Float32Array(n),
    host: new Int16Array(n).fill(-1),
    lx: new Float32Array(n),
    ly: new Float32Array(n),
    lrot: new Float32Array(n),
    detachAt: new Float32Array(n),
    kickA: new Float32Array(n),
    kickS: new Float32Array(n),
    spinD: new Float32Array(n),
    a0: new Float32Array(n),
    holdFrac: new Float32Array(n),
    startFrac: new Float32Array(n),
    swirl: new Float32Array(n),
    delay: new Float32Array(n),
    rot0: new Float32Array(n),
    spin: new Float32Array(n),
    axisW: new Float32Array(n),
    axisP: new Float32Array(n),
    t0: new Float32Array(n),
    t1: new Float32Array(n),
    outside: new Uint8Array(n),
    mo: new Float32Array(n * MO),
    order: new Uint16Array(n),
    backCount: 0,
    partner: new Int16Array(n).fill(-1),
    missile: new Uint8Array(n),
    flipAt: new Float32Array(n).fill(-1),
    lastBolt: -1,
    group: new Uint8Array(n),
    contacts: newContacts(n),
  };
  if (!s || n === 0 || !perm.length) {
    p.n = 0;
    return p;
  }
  const mseed = SEEDS.propMotion;
  const fseed = SEEDS.propFx;
  const tmax = propT1Max();
  const types = new Array<number>(n);
  for (let k = 0; k < n; k++) types[k] = perm[k % perm.length];
  // Item 864, the bearing avalanche: a broken race and a handful of loose balls share one fan of angles below the wheel and one narrow window of landing times, so they read as one spill that rolls into the core. Full tier only; its picks are their own hash (salt 90), so nothing else shifts.
  const avN = tier === "full" && !off.has("bearings") ? Math.max(0, Math.min(Math.round(DEBRIS.propAvalanche), Math.floor(n / 4))) : 0;
  let avUsed = 0;
  if (avN >= 3) {
    const race = PROP_TYPES.findIndex((t) => t.id === "bearingRace");
    const ball = PROP_TYPES.findIndex((t) => t.id === "looseBall");
    // Only the second copies of a type are used (every type keeps its first), and never a nut or a bolt, so the unscrewing pairs and the last bolt stay as they were.
    const spare = Array.from({ length: n }, (_, k) => k).filter((k) => k >= perm.length && !NUTS.includes(types[k]) && !BOLTS.includes(types[k]));
    const picks = spare.sort((a, b) => hashU(fseed, a, 90) - hashU(fseed, b, 90) || a - b).slice(0, avN);
    if (picks.length >= 3) {
      avUsed = picks.length;
      picks.forEach((k, r) => {
        types[k] = r === 0 ? race : ball;
        p.group[k] = r + 1;
      });
    }
  }
  // Hosts: shards that stay on screen a while, are not the final slab and are not in the dim far band.
  const cands: number[] = [];
  for (let i = 0; i < s.n; i++) if (!s.final[i] && s.layer[i] >= 1 && s.t1[i] - s.t0[i] >= 0.3 && geoOf(i)) cands.push(i);
  const brackets = cands.filter((i) => geoOf(i)!.form === FORM.bracket);
  // A bracket always carries a bolt (item 366): the first hostable props go to the brackets, as bolts.
  let nextBracket = 0;
  // The path of a prop that flies in on its own (or that popped off no shard). A closure, so a prop freed from its host later (a nut or bolt that gets a partner) is laid out exactly like one that was free from the start.
  const freeFlyer = (k: number) => {
    const mh = (salt: number) => hashU(mseed, k, salt);
    const fh = (salt: number) => hashU(fseed, k, salt);
    const ty = p.type[k];
    p.host[k] = -1;
    const layer = LAYER_PATTERN[(k * 3 + Math.floor(k / 4)) % LAYER_PATTERN.length];
    const spec = LAYER_SIZE[layer];
    const outside = k % 7 !== 0;
    p.layer[k] = layer;
    p.outside[k] = outside ? 1 : 0;
    p.size[k] = spec.lo + fh(12) * (spec.hi - spec.lo);
    p.a0[k] = mh(6) < 0.6 ? CORNERS[Math.floor(mh(7) * 4) % 4] + (mh(8) - 0.5) * 0.9 : mh(9) * TAU;
    const hold = outside ? 0.62 + mh(10) * 0.35 : 0.15 + mh(10) * 0.6;
    p.holdFrac[k] = hold;
    p.startFrac[k] = outside ? 1.08 + mh(11) * 0.45 : hold;
    p.swirl[k] = (0.9 + mh(12) * 1.5) * (k % 2 ? 1 : -1);
    p.delay[k] = outside ? mh(13) * MOTION.entryDelayS : 0;
    p.t0[k] = 1 + mh(14) * (FX.pullStartMax - 1) + spec.late;
    // Items 460, 802, 803: when it lands. Plates, gears and bearings go first, the light ones before the heavy ones; fasteners come after them (the last bolt is picked below). Never past tmax, so the gap before the final slab is untouched.
    const h = mh(15) ** 0.6;
    const X = PROP_TYPES[ty].fastener ? 0.55 + 0.45 * h : 0.62 * (0.45 * h + 0.55 * massRank(ty));
    p.t1[k] = Math.min(tmax, Math.max(1.6 + X * (tmax - 1.6), p.t0[k] + 0.3));
    if (p.group[k]) {
      // The avalanche: a fan about 0.7 rad wide straight below the wheel, entering and landing a few hundredths apart.
      const r = p.group[k] - 1;
      p.a0[k] = Math.PI / 2 + (r - (avUsed - 1) / 2) * 0.11;
      p.outside[k] = 1;
      p.layer[k] = 1;
      p.size[k] = LAYER_SIZE[1].lo + fh(12) * (LAYER_SIZE[1].hi - LAYER_SIZE[1].lo);
      p.holdFrac[k] = 0.7 + 0.04 * (r % 3);
      p.startFrac[k] = 1.1 + 0.03 * r;
      p.delay[k] = r * 0.05;
      p.swirl[k] = 0.2 * (r % 2 ? 1 : -1);
      p.t0[k] = 1.28 + 0.02 * r;
      p.t1[k] = Math.min(tmax, Math.max(1.72 + 0.035 * r, p.t0[k] + 0.3));
    }
  };
  for (let k = 0; k < n; k++) {
    let ty = types[k];
    const hash = (salt: number) => hashU(seed, k, salt);
    const mh = (salt: number) => hashU(mseed, k, salt);
    const fh = (salt: number) => hashU(fseed, k, salt);
    let host = -1;
    if (cands.length && PROP_TYPES[ty].hostable && !p.group[k]) {
      if (nextBracket < brackets.length) {
        host = brackets[nextBracket++];
        ty = BOLT;
      } else if (hash(5) < DEBRIS.propHostShare) host = cands[Math.floor(hash(6) * cands.length) % cands.length];
    }
    const type = PROP_TYPES[ty];
    p.type[k] = ty;
    p.metal[k] = type.metals[Math.floor(fh(7) * type.metals.length) % type.metals.length];
    p.variant[k] = fh(8);
    p.axisW[k] = (type.long ? 3 : 0.5) * (2 + 4 * mh(30)) * (mh(31) < 0.5 ? -1 : 1);
    p.axisP[k] = mh(32) * TAU;
    // Tumble numbers, laid out like a shard's (debrisMotion M.*).
    const o = k * MO;
    const tumbles = mh(20) < MOTION.tiltShare;
    p.mo[o + M.TAX] = tumbles ? 0.5 + mh(21) * (MOTION.tiltMax - 0.5) : 0.1 + mh(21) * 0.2;
    p.mo[o + M.TAY] = tumbles ? 0.5 + mh(22) * (MOTION.tiltMax - 0.5) : 0.1 + mh(22) * 0.2;
    p.mo[o + M.TWX] = 3 + mh(23) * 4;
    p.mo[o + M.TWY] = 3 + mh(24) * 4;
    p.mo[o + M.TPX] = mh(25) * TAU;
    p.mo[o + M.TPY] = mh(26) * TAU;
    const spinMul = [0.35, 1, 1.8][type.spin];
    p.spin[k] = (mh(1) < 0.5 ? -1 : 1) * (1.5 + mh(2) * 4.5) * spinMul;
    p.rot0[k] = mh(3) * TAU;
    p.kickA[k] = mh(40) * TAU;
    p.kickS[k] = mh(41);
    p.spinD[k] = (mh(42) < 0.5 ? -1 : 1) * (3 + 6 * mh(43)) * spinMul;
    if (host >= 0) {
      const g = geoOf(host)!;
      const ax = Math.cos(g.axis);
      const ay = Math.sin(g.axis);
      const ux = (hash(9) - 0.5) * g.w * 0.55;
      const uy = (hash(10) - 0.5) * g.h * 0.55;
      p.host[k] = host;
      p.lx[k] = ux * ax - uy * ay;
      p.ly[k] = ux * ay + uy * ax;
      p.lrot[k] = hash(11) * TAU;
      p.layer[k] = s.layer[host];
      p.outside[k] = s.outside[host];
      p.size[k] = 0.8 + 0.35 * fh(12);
      // Pops off between the host's pull starting and a little before the host goes; always early enough to be gone by tmax.
      const lo = Math.max(1.05, s.t0[host] + 0.05);
      const hiTd = Math.min(s.t1[host] - 0.12, tmax - 0.3);
      if (hiTd < 1) {
        p.host[k] = -1;
      } else {
        const td = Math.min(lo, hiTd) + mh(4) * Math.max(0, hiTd - lo);
        p.detachAt[k] = td;
        p.t0[k] = td;
        p.t1[k] = Math.min(tmax, td + 0.45 + 0.4 * mh(5));
      }
    }
    if (p.host[k] < 0) freeFlyer(k);
    // Item 402: some long props flip end over end once, between the hang and the pull.
    const fm = (salt: number) => hashU(mseed, k, salt);
    if (type.long && fm(51) < DEBRIS.propFlip) p.flipAt[k] = 1.05 + fm(52) * 0.8;
  }
  // ---- slice 2 passes: nuts that unscrew from bolts, the last bolt, straight rods ----
  const isNut = (ty: number) => NUTS.includes(ty);
  const isBoltType = (ty: number) => BOLTS.includes(ty);
  const bracketSet = new Set(brackets);
  const nuts: number[] = [];
  const bolts: number[] = [];
  for (let k = 0; k < n; k++) {
    if (isNut(p.type[k])) nuts.push(k);
    else if (isBoltType(p.type[k]) && !(p.host[k] >= 0 && bracketSet.has(p.host[k]))) bolts.push(k);
  }
  const pairs = Math.min(MAX_PAIRS, nuts.length, bolts.length);
  for (let j = 0; j < pairs; j++) {
    const nut = nuts[j];
    const bolt = bolts[j];
    for (const q of [nut, bolt]) {
      if (p.host[q] >= 0) {
        p.host[q] = -1;
        p.detachAt[q] = 0;
        freeFlyer(q);
      }
    }
    p.partner[nut] = bolt;
    p.t0[nut] = p.t0[bolt];
    p.t1[nut] = p.t1[bolt];
    p.layer[nut] = p.layer[bolt];
    p.outside[nut] = p.outside[bolt];
    p.size[nut] = p.size[bolt] * 0.95;
    p.flipAt[nut] = -1;
  }
  // Items 803, 804: one seeded free bolt is the very last small piece, a hair before the quiet gap, and it waits at the rim a little longer.
  let best = Infinity;
  for (let k = 0; k < n; k++) {
    if (!isBoltType(p.type[k]) || p.host[k] >= 0) continue;
    const key = hashU(mseed, k, 70);
    if (key < best) {
      best = key;
      p.lastBolt = k;
    }
  }
  const lb = p.lastBolt;
  if (lb >= 0) {
    p.t1[lb] = tmax;
    p.t0[lb] = Math.max(p.t0[lb], tmax - 0.5);
    p.flipAt[lb] = -1;
    for (let k = 0; k < n; k++) {
      if (p.partner[k] !== lb) continue;
      p.t0[k] = p.t0[lb];
      p.t1[k] = tmax;
    }
  }
  // Item 429: a few long free props fly perfectly straight and fast.
  const rods: number[] = [];
  for (let k = 0; k < n; k++) if (PROP_TYPES[p.type[k]].long && p.host[k] < 0 && k !== lb && !(isBoltType(p.type[k]) && p.partner.includes(k))) rods.push(k);
  rods.sort((a, b) => hashU(mseed, a, 50) - hashU(mseed, b, 50) || a - b);
  for (const k of rods.slice(0, Math.max(0, Math.round(DEBRIS.propMissiles)))) {
    p.missile[k] = 1;
    p.swirl[k] = 0;
    p.t0[k] = Math.max(p.t0[k], p.t1[k] - 0.42);
    p.flipAt[k] = -1;
  }
  const idx = Array.from({ length: n }, (_, k) => k);
  const back = idx.filter((k) => p.layer[k] < 2);
  const front = idx.filter((k) => p.layer[k] === 2);
  const byType = (a: number, b: number) => p.type[a] - p.type[b] || a - b;
  p.order.set([...back.sort(byType), ...front.sort(byType)]);
  p.backCount = back.length;
  return p;
}

// ---- pose -------------------------------------------------------------------------------------

export interface PropGeometry {
  cx: number;
  cy: number;
  w: number;
  h: number;
  unit: number;
  // Items 820, 836: the heading's box relative to the wheel's centre as [left, top, right, bottom] in pixels. Free props whose hang spot would fall inside it are moved to the side of it that faces the wheel.
  avoid?: readonly number[] | null;
}

// Where a free prop of radius `r` hangs when the title box is in the way: the same distance from the wheel's centre kept as close as it can, moved straight out of the box on the side nearer the centre, never past the screen. Pure; returns the angle and the radius.
export function nudgeHold(avoid: readonly number[] | null | undefined, a0: number, hold: number, r: number, g: PropGeometry, out: { a: number; hold: number }) {
  out.a = a0;
  out.hold = hold;
  if (!avoid) return out;
  const x = Math.cos(a0) * hold;
  const y = Math.sin(a0) * hold;
  const [x0, y0, x1, y1] = avoid;
  if (x < x0 - r || x > x1 + r || y < y0 - r || y > y1 + r) return out;
  const toward = (y0 + y1) / 2 > 0 ? y0 - r : y1 + r;
  const away = toward === y0 - r ? y1 + r : y0 - r;
  const onScreen = (ny: number) => g.cy + ny > r && g.cy + ny < g.h - r;
  const ny = onScreen(toward) ? toward : away;
  // The box centre is below the wheel's centre: the side facing the wheel is its top edge; above, its bottom edge.
  const na = Math.atan2(ny, x);
  out.a = na;
  out.hold = Math.min(Math.hypot(x, ny), edgePx(na, g) * 0.97);
  return out;
}

// What a host shard looks like at a second: where it is (pixels from the wheel's centre), turn, tilt and its drawn size in pixels per unit of its outline.
export interface HostPose {
  x: number;
  y: number;
  rot: number;
  fx: number;
  fy: number;
  face: number;
  sizePx: number;
  alive: boolean;
}
export const newHostPose = (): HostPose => ({ x: 0, y: 0, rot: 0, fx: 1, fy: 1, face: 1, sizePx: 0, alive: true });
export type HostAt = (host: number, t: number, out: HostPose) => void;

export interface PropPose {
  // Pixels from the wheel's centre.
  x: number;
  y: number;
  // The sprite's transform (a, b, c, d for setTransform, in pixels per sprite unit; multiply by dpr to draw).
  a: number;
  b: number;
  c: number;
  d: number;
  // Pull progress 0..1 and its eased form (1 when it lands in the core).
  q: number;
  e: number;
  face: number;
  alive: boolean;
  // Still riding on its host.
  attached: boolean;
  // Fade-in factor for pieces that start inside the screen.
  appear: number;
  // Where the highlight sits along a long prop, 0..1 (-1 = none, item 533); the 0..1 strength of a near-miss glint (450).
  glint: number;
  graze: number;
  // The hole a bolt leaves in its host after it pops off (364): 1 while the host is still on screen, with the transform that puts a hole sprite where the prop sat.
  hole: number;
  hx: number;
  hy: number;
  ha: number;
  hb: number;
  hc: number;
  hd: number;
}
export const newPropPose = (): PropPose => ({ x: 0, y: 0, a: 1, b: 0, c: 0, d: 1, q: 0, e: 0, face: 1, alive: false, attached: false, appear: 1, glint: -1, graze: 0, hole: 0, hx: 0, hy: 0, ha: 1, hb: 0, hc: 0, hd: 1 });

interface Base {
  x: number;
  y: number;
  q: number;
  e: number;
  scale: number;
  // Distance of the hang and how far round the swirl it has gone, for rolling.
  hold: number;
  ang: number;
}
const fb: Base = { x: 0, y: 0, q: 0, e: 0, scale: 1, hold: 0, ang: 0 };
const fbBefore: Base = { x: 0, y: 0, q: 0, e: 0, scale: 1, hold: 0, ang: 0 };
const tiltOut = { fx: 1, fy: 1, face: 1 };
const hsA = newHostPose();
const hsB = newHostPose();
const pt = { x: 0, y: 0 };
const holeM = { a: 1, b: 0, c: 0, d: 1 };
const boltPose = newPropPose();
const slide = { x: 0, turns: 0 };

// Where a free flyer is at second t: in from outside the screen, the hang, then the pull to the core (the same curve family the shards use, without their bumps and drift). A "missile" (item 429) goes straight and quicker.
const nudged = { a: 0, hold: 0 };
function freeBase(p: Props, k: number, t: number, g: PropGeometry, out: Base) {
  let a0 = p.a0[k];
  let edge = edgePx(a0, g);
  const core = PROP_CORE_R * g.unit;
  let hold = Math.min(edge * 0.97, Math.max(p.holdFrac[k] * edge, FX.holdMinUnits * g.unit));
  if (g.avoid) {
    nudgeHold(g.avoid, a0, hold, PROP_TYPES[p.type[k]].size * p.size[k] * g.unit * 0.6, g, nudged);
    if (nudged.a !== a0) {
      a0 = nudged.a;
      hold = nudged.hold;
      edge = edgePx(a0, g);
    }
  }
  const start = p.outside[k] ? Math.max(hold * 1.02, p.startFrac[k] * edge) : hold;
  let r: number;
  let ang = a0;
  let q = 0;
  const pow = p.missile[k] ? 1.5 : 2.2;
  if (t < 1) {
    const w = ramp(t, p.delay[k], Math.max(p.delay[k] + 0.25, FX.enterSeconds));
    const eased = 1 - (1 - w) ** 1.6;
    r = start + (hold - start) * eased;
  } else {
    q = ramp(t, p.t0[k], p.t1[k]);
    const e = q ** pow;
    r = hold * (1 - e) + core * e;
    ang = a0 + p.swirl[k] * e;
  }
  const e = q ** pow;
  const sq = clamp01((q - 0.85) / 0.15);
  out.x = Math.cos(ang) * r;
  out.y = Math.sin(ang) * r;
  out.q = q;
  out.e = e;
  out.hold = hold;
  out.ang = ang;
  out.scale = (1 - 0.55 * e) * (1 - 0.85 * sq * sq);
  return out;
}

// The part of a free flyer's path that contact detection needs: where it is and how big, before any contact, bounce or push is added (so the table never depends on its own result). `ok` is false for props that are not free flyers.
export function propBaseAt(p: Props, k: number, t: number, g: PropGeometry, out: Base): boolean {
  if (p.host[k] >= 0 || p.partner[k] >= 0 || t >= p.t1[k]) return false;
  freeBase(p, k, t, g, out);
  return true;
}
export const newBase = (): Base => ({ x: 0, y: 0, q: 0, e: 0, scale: 1, hold: 0, ang: 0 });

// Image transform: spin by rotA, foreshorten by (fx, fy) in that frame, turn by rotB, then scale. Matches the shards' setTransform plus ctx.scale(fx, fy), with a local turn for hosted props.
function matrix(out: { a: number; b: number; c: number; d: number }, rotA: number, rotB: number, fx: number, fy: number, size: number) {
  const C = Math.cos(rotA);
  const S = Math.sin(rotA);
  const c2 = Math.cos(rotB);
  const s2 = Math.sin(rotB);
  out.a = size * (C * fx * c2 - S * fy * s2);
  out.b = size * (S * fx * c2 + C * fy * s2);
  out.c = size * (-C * fx * s2 - S * fy * c2);
  out.d = size * (-S * fx * s2 + C * fy * c2);
}

// Where a hosted prop sits at second t: its host's place plus its offset, carried through the host's turn and tilt.
function hostPoint(p: Props, k: number, t: number, hostAt: HostAt, h: HostPose, out: { x: number; y: number }) {
  hostAt(p.host[k], t, h);
  const C = Math.cos(h.rot);
  const S = Math.sin(h.rot);
  const lx = p.lx[k];
  const ly = p.ly[k];
  out.x = h.x + h.sizePx * (C * h.fx * lx - S * h.fy * ly);
  out.y = h.y + h.sizePx * (S * h.fx * lx + C * h.fy * ly);
}

// The angle a free flyer has spun through at second t (the old free spin, slowed at the hang, plus the pull's extra turns).
function spinAngle(p: Props, k: number, t: number) {
  const q = t < 1 ? 0 : ramp(t, p.t0[k], p.t1[k]);
  return p.spin[k] * 0.25 * spinClock(t) + p.spin[k] * 3 * (1 - (1 - q) ** 3);
}

const DETACH_DT = 0.02;
const MAX_SPEED_SCREENS = 3;

// Pushes shared by both branches: the heartbeat (435) outward and the overshoot (423) inward along the line to the core. Both die away with the pull so the landing spot is exact.
function radialNudge(p: Props, k: number, t: number, unit: number, e: number, out: PropPose) {
  const len = Math.hypot(out.x, out.y);
  if (len < 1e-6) return;
  const push = DEBRIS.propBeat * unit * beatEnv(t) * (1 - e) - DEBRIS.propOvershoot * unit * overshoot(p.t1[k] - t);
  out.x += (out.x / len) * push;
  out.y += (out.y / len) * push;
}

// Stretch along the pull in the last 10% (459) then a flat squash at the landing (457).
function pullDeform(out: PropPose, q: number) {
  const st = pullStretch(q, DEBRIS.propStretch);
  const sq = landSquash(q, DEBRIS.propSquash);
  if (st === 1 && sq === 0) return;
  deform(out, Math.atan2(out.y, out.x), st * (1 - sq), (1 / Math.sqrt(st)) * (1 + sq * 0.5));
}

// The prop's pose at second t. Pure: the same inputs give the same numbers whatever was asked before. `hostAt` samples a host shard (the caller's shardAt with its parallax and size law).
export function propState(p: Props, k: number, t: number, g: PropGeometry, hostAt: HostAt, out: PropPose): PropPose {
  const type = PROP_TYPES[p.type[k]];
  const host = p.host[k];
  const appear = p.layer[k] === 2 || p.outside[k] ? 1 : ramp(t, 0, 0.3);
  const unit = g.unit;
  const core = PROP_CORE_R * unit;
  const scaleK = DEBRIS.propScale;
  out.appear = appear;
  out.glint = -1;
  out.graze = 0;
  out.hole = 0;
  // Item 364: a bolt that popped off leaves a hole in its host, for as long as the host is on screen.
  if (host >= 0 && t >= p.detachAt[k]) {
    hostPoint(p, k, t, hostAt, hsA, pt);
    if (hsA.alive && hsA.face > 0) {
      matrix(holeM, hsA.rot, p.lrot[k], hsA.fx, hsA.fy, hsA.sizePx * p.size[k] * DEBRIS.propHostScale * scaleK);
      out.hole = 1;
      out.hx = pt.x;
      out.hy = pt.y;
      out.ha = holeM.a;
      out.hb = holeM.b;
      out.hc = holeM.c;
      out.hd = holeM.d;
    }
  }
  out.alive = t < p.t1[k];
  out.attached = false;
  if (!out.alive) return out;
  const partner = p.partner[k];
  if (partner >= 0) {
    // Item 469: a nut that unscrews from its bolt. It sits on the shank, turns, and slides along the bolt's axis by one pitch per turn.
    propState(p, partner, t, g, hostAt, boltPose);
    out.alive = boltPose.alive;
    out.q = boltPose.q;
    out.e = boltPose.e;
    out.face = boltPose.face;
    out.appear = boltPose.appear;
    if (!out.alive) return out;
    const bt = PROP_TYPES[p.type[partner]];
    const sq = clamp01((boltPose.q - 0.85) / 0.15);
    const boltPx = p.size[partner] * scaleK * unit * (1 - 0.55 * boltPose.e) * (1 - 0.85 * sq * sq);
    const len = Math.hypot(boltPose.a, boltPose.b);
    const ux = len > 1e-6 ? boltPose.a / len : 1;
    const uy = len > 1e-6 ? boltPose.b / len : 0;
    const start = 1.1 + hashU(SEEDS.propMotion, k, 53) * 0.25;
    unscrew(t, start, 0.7, -0.2, 1.35, DEBRIS.propPitch, slide);
    out.x = boltPose.x + ux * slide.x * bt.size * boltPx;
    out.y = boltPose.y + uy * slide.x * bt.size * boltPx;
    const turn = (p.axisW[k] < 0 ? -1 : 1) * slide.turns * TAU;
    matrix(out, p.rot0[k] + turn, 0, 1, 1, p.size[k] * scaleK * unit * (1 - 0.55 * boltPose.e) * (1 - 0.85 * sq * sq));
    return out;
  }
  if (host >= 0 && t < p.detachAt[k]) {
    // Riding on the host.
    hostPoint(p, k, t, hostAt, hsA, pt);
    out.x = pt.x;
    out.y = pt.y;
    out.q = 0;
    out.e = 0;
    out.face = hsA.face;
    out.attached = true;
    out.alive = hsA.alive;
    matrix(out, hsA.rot, p.lrot[k], hsA.fx, hsA.fy, hsA.sizePx * p.size[k] * DEBRIS.propHostScale * scaleK);
    return out;
  }
  if (host >= 0) {
    // Popped off: keeps the host's velocity at the instant it let go, plus a small kick, then is drawn into the core before the quiet gap.
    const td = p.detachAt[k];
    hostPoint(p, k, td, hostAt, hsA, pt);
    const x1 = pt.x;
    const y1 = pt.y;
    const rot1 = hsA.rot;
    const fx1 = hsA.fx;
    const fy1 = hsA.fy;
    const size1 = hsA.sizePx * p.size[k] * DEBRIS.propHostScale * scaleK;
    hostPoint(p, k, td - DETACH_DT, hostAt, hsB, pt);
    let vx = (x1 - pt.x) / DETACH_DT;
    let vy = (y1 - pt.y) / DETACH_DT;
    const speed = Math.hypot(vx, vy);
    const cap = MAX_SPEED_SCREENS * Math.max(g.w, g.h);
    if (speed > cap) {
      vx *= cap / speed;
      vy *= cap / speed;
    }
    const kick = DEBRIS.propKickUnits * unit * (0.6 + 0.8 * p.kickS[k]);
    const tau = t - td;
    const fxp = x1 + (vx * 0.85 + Math.cos(p.kickA[k]) * kick) * tau;
    const fyp = y1 + (vy * 0.85 + Math.sin(p.kickA[k]) * kick) * tau;
    const w = ramp(t, td, p.t1[k]);
    const e = w ** 2.2;
    const len = Math.hypot(fxp, fyp) || 1;
    out.x = fxp + ((fxp / len) * core - fxp) * e;
    out.y = fyp + ((fyp / len) * core - fyp) * e;
    out.q = w;
    out.e = e;
    const sq = clamp01((w - 0.85) / 0.15);
    const scale = (1 - 0.55 * e) * (1 - 0.85 * sq * sq);
    tilt(p.mo, k, t, w, MOTION.tiltFloor, tiltOut);
    const s = smooth(ramp(tau, 0, 0.2));
    const fx = fx1 + (tiltOut.fx - fx1) * s;
    let fy = fy1 + (tiltOut.fy - fy1) * s;
    if (type.long) fy *= Math.max(0.3, Math.abs(Math.cos(p.axisW[k] * t + p.axisP[k])));
    out.face = tiltOut.face;
    radialNudge(p, k, t, unit, e, out);
    let rot = rot1 + p.spinD[k] * tau;
    if (type.long) rot = alignTo(rot, Math.atan2(out.y, out.x), DEBRIS.propAlign * smooth(ramp(w, 0.8, 1)));
    matrix(out, rot, p.lrot[k], fx, fy, size1 * scale);
    pullDeform(out, w);
    return out;
  }
  // Free flyer from the start.
  freeBase(p, k, t, g, fb);
  out.x = fb.x;
  out.y = fb.y;
  out.q = fb.q;
  out.e = fb.e;
  const missile = p.missile[k] === 1;
  const C = p.contacts;
  const ct = C.t[k];
  const touched = ct >= 0 && t > ct;
  let spin = spinAngle(p, k, t);
  if (touched) {
    // Item 404: a touch takes energy out of the spin; the angle turned since then is scaled, so the turn never jumps.
    const sc = spinAngle(p, k, ct);
    spin = sc + (spin - sc) * spinKeep(t - ct);
  }
  let rot = p.rot0[k] + spin;
  if (type.roll && !missile) {
    // Item 413: balls and rings roll without slipping along their path (arc length over radius), with a little of the free spin kept.
    const arc = Math.hypot(fb.hold - Math.hypot(fb.x, fb.y), 0.5 * (fb.hold + Math.hypot(fb.x, fb.y)) * (fb.ang - p.a0[k]));
    const rpx = Math.max(1, type.size * 0.9 * p.size[k] * scaleK * unit);
    rot = p.rot0[k] + spin * 0.35 + (p.spin[k] < 0 ? -1 : 1) * rollTurn(arc, rpx);
  }
  if (missile) rot = p.a0[k];
  else if (p.flipAt[k] >= 0) rot += flipTurn(t, p.flipAt[k]);
  if (type.long && !missile && DEBRIS.propNose > 0) {
    // Long props lead with the nose: lean toward the way they are moving, more the faster they go.
    freeBase(p, k, t - 0.016, g, fbBefore);
    const vx = (fb.x - fbBefore.x) / 0.016;
    const vy = (fb.y - fbBefore.y) / 0.016;
    const speed = Math.hypot(vx, vy);
    const ws = clamp01(speed / (unit * 40));
    rot += wrapPi(Math.atan2(vy, vx) - rot) * DEBRIS.propNose * ws;
  }
  // Item 420: in the last 20% of the pull a long prop turns to point at the core, like iron filings.
  if (type.long && !missile) rot = alignTo(rot, Math.atan2(fb.y, fb.x), DEBRIS.propAlign * smooth(ramp(fb.q, 0.8, 1)));
  const calm = 1 - fb.e;
  if (touched) {
    // Items 414-416: a touch kicks the prop away from the shard, harder the lighter it is, and it bounces with the restitution of its material.
    const mag = DEBRIS.propBump * C.kick[k] * unit * bounceArc(t - ct, 0.2, type.rest) * calm;
    out.x += C.nx[k] * mag;
    out.y += C.ny[k] * mag;
  }
  const gt = C.gt[k];
  if (gt >= 0 && t > gt) {
    // Item 450: a near miss changes the spin a little and flashes the glint, with no kick.
    rot += C.gs[k] * 0.5 * smooth(ramp(t - gt, 0, 0.25));
    out.graze = grazeEnv(t - gt);
  }
  radialNudge(p, k, t, unit, fb.e, out);
  if (missile) {
    tiltOut.fx = 1;
    tiltOut.fy = 1;
    tiltOut.face = 1;
  } else tilt(p.mo, k, t, fb.q, MOTION.tiltFloor, tiltOut);
  let fy = tiltOut.fy;
  if (type.long && !missile) fy *= Math.max(0.3, Math.abs(Math.cos(p.axisW[k] * t + p.axisP[k])));
  out.face = tiltOut.face;
  matrix(out, rot, 0, tiltOut.fx, fy, p.size[k] * scaleK * unit * fb.scale);
  pullDeform(out, fb.q);
  if (type.long && out.face > 0) {
    // Item 533: the highlight slides along a long prop as it turns (position follows the turn modulo a half turn).
    const turns = rot / Math.PI;
    out.glint = turns - Math.floor(turns);
  }
  return out;
}

// ---- sprites ----------------------------------------------------------------------------------

export interface PropSprite {
  canvas: HTMLCanvasElement;
  ext: number;
  ppu: number;
  // Full tier only, painted once with the sprite: the same drawing washed with warm light (531), and its black silhouette at half size for the cast shadow (536). Null where the canvas cannot do it.
  warm: HTMLCanvasElement | null;
  shade: HTMLCanvasElement | null;
}

export const paintProp: PropPainter = (ctx, o) => PROP_TYPES[o.type].painter(ctx, o);

export interface PropBank {
  // The sprite for prop k, painted on first use; null if its painter failed (the prop is then simply not drawn).
  get(p: Props, k: number, detail: "full" | "lite"): PropSprite | null;
  setAccent(accent: Rgb3): void;
  clear(): void;
  size(): number;
  failures(): number;
  // The shared sprites: the dark hole a bolt leaves in its host (364), unit radius, and the soft streak of light that slides along bolts (533), unit half-length.
  hole(): HTMLCanvasElement | null;
  glint(): HTMLCanvasElement | null;
}

// The warm light near the core, as the colour the shards' heat ramp reaches a third of the way out.
const WARM = "rgba(255, 148, 58, 0.8)";

function paintHole(makeCanvas: (w: number, h: number) => HTMLCanvasElement): HTMLCanvasElement | null {
  try {
    const px = 48;
    const canvas = makeCanvas(px, px);
    const ctx = canvas.getContext("2d") as unknown as PaintCtx | null;
    if (!ctx) return null;
    ctx.setTransform(px / 2, 0, 0, px / 2, px / 2, px / 2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, "rgba(2, 3, 8, 0.95)");
    g.addColorStop(0.7, "rgba(4, 5, 12, 0.9)");
    g.addColorStop(1, "rgba(4, 5, 12, 0)");
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
    // A thin lit lip on the side facing the light.
    ctx.beginPath();
    ctx.arc(0, 0, 0.78, 0.4, 2.3);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 0.08;
    ctx.stroke();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return canvas;
  } catch {
    return null;
  }
}

function paintGlint(makeCanvas: (w: number, h: number) => HTMLCanvasElement): HTMLCanvasElement | null {
  try {
    const px = 32;
    const canvas = makeCanvas(px, px);
    const ctx = canvas.getContext("2d") as unknown as PaintCtx | null;
    if (!ctx) return null;
    ctx.setTransform(px / 2, 0, 0, px / 2, px / 2, px / 2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, "rgba(255, 255, 255, 0.95)");
    g.addColorStop(0.35, "rgba(255, 255, 255, 0.4)");
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return canvas;
  } catch {
    return null;
  }
}

// Warm and shadow companions of a painted sprite. Any failure (a canvas without drawImage, no memory) just leaves that companion out.
function companions(makeCanvas: (w: number, h: number) => HTMLCanvasElement, src: HTMLCanvasElement, px: number): { warm: HTMLCanvasElement | null; shade: HTMLCanvasElement | null } {
  let warm: HTMLCanvasElement | null = null;
  let shade: HTMLCanvasElement | null = null;
  try {
    const wc = makeCanvas(px, px);
    const wx = wc.getContext("2d") as unknown as CanvasRenderingContext2D | null;
    if (wx && typeof wx.drawImage === "function") {
      wx.drawImage(src, 0, 0);
      wx.globalCompositeOperation = "source-atop";
      wx.fillStyle = WARM;
      wx.fillRect(0, 0, px, px);
      warm = wc;
    }
  } catch {
    warm = null;
  }
  try {
    const half = Math.max(4, Math.ceil(px / 2));
    const sc = makeCanvas(half, half);
    const sx = sc.getContext("2d") as unknown as CanvasRenderingContext2D | null;
    if (sx && typeof sx.drawImage === "function") {
      sx.drawImage(src, 0, 0, half, half);
      sx.globalCompositeOperation = "source-in";
      sx.fillStyle = "#000";
      sx.fillRect(0, 0, half, half);
      shade = sc;
    }
  } catch {
    shade = null;
  }
  return { warm, shade };
}

// Props are painted once into one small canvas each and drawn with one drawImage per frame, like the shards' sprites. A painter that throws costs only that prop (item 400).
export function createPropBank(makeCanvas: (w: number, h: number) => HTMLCanvasElement, accent: Rgb3, paint: PropPainter = paintProp): PropBank {
  const cache = new Map<string, PropSprite | null>();
  let acc = accent;
  let failed = 0;
  let holeSprite: HTMLCanvasElement | null | undefined;
  let glintSprite: HTMLCanvasElement | null | undefined;
  const accKey = () => acc.map((v) => Math.round(v)).join(",");
  return {
    get(p, k, detail) {
      const violet = p.metal[k] === 3;
      const key = `${p.seed}:${k}:${p.type[k]}:${detail}:${violet ? accKey() : ""}`;
      if (cache.has(key)) return cache.get(key) ?? null;
      const type = PROP_TYPES[p.type[k]];
      const ext0 = type.size + 0.7;
      const ppu = ppuFor(ext0, 1, detail);
      const px = Math.max(8, Math.ceil(ext0 * 2 * ppu));
      const ext = px / (2 * ppu);
      let sprite: PropSprite | null = null;
      try {
        const canvas = makeCanvas(px, px);
        const ctx = canvas.getContext("2d") as unknown as PaintCtx | null;
        if (!ctx) throw new Error("no 2d context");
        ctx.setTransform(ppu, 0, 0, ppu, px / 2, px / 2);
        paint(ctx, { type: p.type[k], index: k, seed: p.seed, accent: acc, ppu, ext, detail, R: type.size, metal: p.metal[k], variant: p.variant[k] });
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const extra = detail === "full" ? companions(makeCanvas, canvas, px) : { warm: null, shade: null };
        sprite = { canvas, ext, ppu, warm: extra.warm, shade: extra.shade };
      } catch {
        failed++;
        sprite = null;
      }
      cache.set(key, sprite);
      return sprite;
    },
    setAccent(next) {
      acc = next;
      for (const [key, sprite] of cache) {
        if (!key.endsWith(":") && !key.endsWith(`:${accKey()}`)) {
          if (sprite) {
            for (const c of [sprite.canvas, sprite.warm, sprite.shade]) {
              if (!c) continue;
              c.width = 0;
              c.height = 0;
            }
          }
          cache.delete(key);
        }
      }
    },
    clear() {
      for (const sprite of cache.values()) {
        if (!sprite) continue;
        for (const c of [sprite.canvas, sprite.warm, sprite.shade]) {
          if (!c) continue;
          c.width = 0;
          c.height = 0;
        }
      }
      cache.clear();
      for (const c of [holeSprite, glintSprite]) {
        if (!c) continue;
        c.width = 0;
        c.height = 0;
      }
      holeSprite = undefined;
      glintSprite = undefined;
    },
    hole() {
      if (holeSprite === undefined) holeSprite = paintHole(makeCanvas);
      return holeSprite;
    },
    glint() {
      if (glintSprite === undefined) glintSprite = paintGlint(makeCanvas);
      return glintSprite;
    },
    size: () => cache.size,
    failures: () => failed,
  };
}
