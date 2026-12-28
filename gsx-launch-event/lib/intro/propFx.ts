import { clamp01 } from "./math";
import { newPropPose, propState, PROP_TYPES, type HostAt, type PropGeometry, type Props } from "./props";
import { SEEDS, mulberry32 } from "./rng";
import { FX, SWARM } from "./tuning";

// Effects around the mechanical props (docs/intro-debris-1000-ideas.md, items 601-665). Everything here is a pure function of the seeds, the prop set and the second; the canvas side lives in swarmFx.ts (sparks, flakes, oil, steam, landing flashes) and debris.ts (arcs).


// ---- the event table -----------------------------------------------------------------------------------

export const EV_CONTACT = 0;
export const EV_GRAZE = 1;
export const EV_POP = 2;
export const EV_LAND = 3;

export interface PropEvents {
  n: number;
  // The screen size the table was made for (touches depend on it).
  w: number;
  h: number;
  t: Float32Array;
  // Where it happens, in wheel units from the centre, and the direction sparks leave in (radians).
  x: Float32Array;
  y: Float32Array;
  ang: Float32Array;
  kind: Uint8Array;
  // Metal id (props use 0..8), mass on a 0..1 scale, depth layer, prop row (255 = a shard) and prop index (-1 = none).
  metal: Uint8Array;
  mass: Float32Array;
  layer: Uint8Array;
  ptype: Uint8Array;
  prop: Int16Array;
  // 0 none, 1 weak, 2 strong: landing flashes kept after the rate limit (661).
  flash: Uint8Array;
}

export function emptyEvents(n = 0, w = 0, h = 0): PropEvents {
  return { n, w, h, t: new Float32Array(n), x: new Float32Array(n), y: new Float32Array(n), ang: new Float32Array(n), kind: new Uint8Array(n), metal: new Uint8Array(n), mass: new Float32Array(n), layer: new Uint8Array(n), ptype: new Uint8Array(n).fill(255), prop: new Int16Array(n).fill(-1), flash: new Uint8Array(n) };
}

// Mass of a prop row on a 0..1 scale (log), the same law props.ts uses for the landing order.
export const massOf = (ty: number) => clamp01(Math.log(PROP_TYPES[ty].mass / 0.1) / Math.log(55));

const idOf = (id: string) => PROP_TYPES.findIndex((t) => t.id === id);
export const GEAR_ROWS: readonly number[] = ["spurGear", "shearedGear", "ratchetWheel"].map(idOf);
export const SHEARED_ROW = idOf("shearedGear");
export const isGear = (ty: number) => GEAR_ROWS.includes(ty);

// A hash in 0..1 that depends only on its three numbers (no stream to keep in step).
export const hash3 = (seed: number, a: number, b: number) => mulberry32((seed ^ Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b)) >>> 0)();

export interface ShardBump {
  t: number;
  a: number;
  x: number;
  y: number;
  nx: number;
  ny: number;
}

interface Row {
  t: number;
  x: number;
  y: number;
  ang: number;
  kind: number;
  metal: number;
  mass: number;
  layer: number;
  ptype: number;
  prop: number;
}

// Strong landings (a gear, a bearing, a plate-sized part) are at most `propFlashRate` per second: the flash safety law of three in any second. Weak ones are tiny and dim and capped at three times that.
function thinFlashes(rows: Row[], out: Uint8Array, order: number[]) {
  const strong: number[] = [];
  const weak: number[] = [];
  const ranked = order.filter((i) => rows[i].kind === EV_LAND).sort((a, b) => rows[b].mass - rows[a].mass || rows[a].t - rows[b].t);
  // No one-second window may hold more than `cap` flashes once t joins the list.
  const room = (list: number[], t: number, cap: number) => {
    const times = list.map((u) => rows[u].t).concat(t).sort((a, b) => a - b);
    for (let lo = 0, hi = 0; hi < times.length; hi++) {
      while (times[hi] - times[lo] >= 1) lo++;
      if (hi - lo + 1 > cap) return false;
    }
    return true;
  };
  const rate = Math.max(1, Math.min(3, Math.round(SWARM.propFlashRate)));
  for (const i of ranked) {
    const isStrong = rows[i].mass >= 0.45;
    const list = isStrong ? strong : weak;
    const cap = isStrong ? rate : rate * 3;
    if (!room(list, rows[i].t, cap)) continue;
    list.push(i);
    out[order.indexOf(i)] = isStrong ? 2 : 1;
  }
}

// Every moment of the props that sparks, flakes, oil, steam and landing flashes hang on: touches (with the contact spot and its tangent), near misses, pop-offs of hosted props, landings, and the shards' own bumps. Found once per screen size; `hostAt` is the renderer's host sampler.
export function buildPropEvents(p: Props, g: PropGeometry, hostAt: HostAt, bumps: readonly ShardBump[] = [], shardLayer: ArrayLike<number> = []): PropEvents {
  const rows: Row[] = [];
  const unit = g.unit || 1;
  const C = p.contacts;
  const pose = newPropPose();
  const push = (r: Row) => rows.push(r);
  for (let k = 0; k < p.n; k++) {
    const ty = p.type[k];
    const common = { metal: p.metal[k], mass: massOf(ty), layer: p.layer[k], ptype: ty, prop: k };
    if (C.w > 0 && C.t[k] >= 0) {
      const sign = hash3(SEEDS.propFx, k, 801) < 0.5 ? 1 : -1;
      // The tangent of the contact: perpendicular to the line between the two bodies.
      push({ ...common, t: C.t[k], x: C.x[k], y: C.y[k], ang: Math.atan2(C.nx[k], -C.ny[k]) + (sign < 0 ? Math.PI : 0), kind: EV_CONTACT });
    }
    if (C.w > 0 && C.gt[k] >= 0) {
      // A near miss slides past: sparks stream along the wheel's tangent, the way it is turning.
      push({ ...common, t: C.gt[k], x: C.gx[k], y: C.gy[k], ang: Math.atan2(C.gy[k], C.gx[k]) + C.gs[k] * (Math.PI / 2), kind: EV_GRAZE });
    }
    if (p.host[k] >= 0) {
      const td = p.detachAt[k];
      propState(p, k, td + 1e-4, g, hostAt, pose);
      if (pose.alive) push({ ...common, t: td, x: pose.x / unit, y: pose.y / unit, ang: p.kickA[k] + Math.PI, kind: EV_POP });
    }
    const tl = p.t1[k] - 0.004;
    propState(p, k, tl, g, hostAt, pose);
    const a = pose.alive ? Math.atan2(pose.y, pose.x) : p.a0[k] + p.swirl[k];
    push({ ...common, t: p.t1[k], x: 0, y: 0, ang: a, kind: EV_LAND });
  }
  for (const b of bumps) {
    const sign = hash3(SEEDS.propFx, b.a, 802) < 0.5 ? 1 : -1;
    push({ t: b.t, x: b.x, y: b.y, ang: Math.atan2(b.nx, -b.ny) + (sign < 0 ? Math.PI : 0), kind: EV_CONTACT, metal: 0, mass: 0.4, layer: shardLayer[b.a] ?? 1, ptype: 255, prop: -1 });
  }
  const order = rows.map((_, i) => i).sort((a, b) => rows[a].t - rows[b].t || a - b);
  const flash = new Uint8Array(rows.length);
  thinFlashes(rows, flash, order);
  const out = emptyEvents(rows.length, g.w, g.h);
  order.forEach((src, i) => {
    const r = rows[src];
    out.t[i] = r.t;
    out.x[i] = r.x;
    out.y[i] = r.y;
    out.ang[i] = r.ang;
    out.kind[i] = r.kind;
    out.metal[i] = r.metal;
    out.mass[i] = r.mass;
    out.layer[i] = r.layer;
    out.ptype[i] = r.ptype;
    out.prop[i] = r.prop;
    out.flash[i] = flash[i];
  });
  return out;
}

// ---- 603, 610: spark colour by metal and by heat ----------------------------------------------------------

// Tail colour per metal id (0 gunmetal, 1 brass, 2 copper, 3 violet anodised, 4 titanium, 5 ceramic, 6 blue, 7 gold, 8 red anodised), as hot as it starts out.
const TAIL: readonly (readonly [number, number, number])[] = [
  [255, 214, 140],
  [255, 196, 82],
  [255, 138, 66],
  [214, 168, 255],
  [214, 232, 255],
  [236, 226, 206],
  [150, 196, 255],
  [255, 214, 104],
  [255, 118, 108],
];
const COOL: readonly [number, number, number] = [120, 44, 20];
export const SPARK_STEPS = 6;
const byte = (v: number) => Math.round(Math.min(255, Math.max(0, v)));
// [metal][step]: step 0 is white hot, step 5 is the cooled ember.
export const SPARK_TAIL: readonly (readonly string[])[] = TAIL.map((rgb) =>
  Array.from({ length: SPARK_STEPS }, (_, s) => {
    const k = s / (SPARK_STEPS - 1);
    return `rgb(${byte(rgb[0] + (COOL[0] - rgb[0]) * k * 0.85)}, ${byte(rgb[1] + (COOL[1] - rgb[1]) * k * 0.9)}, ${byte(rgb[2] + (COOL[2] - rgb[2]) * k)})`;
  }),
);
export const SPARK_HEAD = "rgb(255, 252, 240)";
// 610: the colour step for a heat 1 (new) to 0.25 (cooled).
export const sparkStep = (heat: number) => Math.min(SPARK_STEPS - 1, Math.max(0, Math.round(((1 - heat) / 0.75) * (SPARK_STEPS - 1))));
export const sparkTail = (metal: number, heat: number) => SPARK_TAIL[Math.min(SPARK_TAIL.length - 1, metal)][sparkStep(heat)];

// Amber of oil drops (621) as they cool: [step].
export const OIL: readonly string[] = Array.from({ length: SPARK_STEPS }, (_, s) => `rgb(${byte(236 - 70 * (s / 5))}, ${byte(150 - 70 * (s / 5))}, ${byte(40 - 18 * (s / 5))})`);
// Rust and paint flakes (642, 643).
export const RUST = "rgb(138, 72, 40)";
export const PAINT = "rgb(206, 200, 190)";

// 611: each spark has its own drag, a share of the base around the middle of its range.
export const sparkDrag = (base: number, u: number) => base * (1 + SWARM.propDragSpread * (u * 2 - 1));
// Distance a spark has flown after tau seconds with its own drag (the same law as swarm.sparkDist, with the drag as an argument).
export const sparkDistDrag = (speed: number, tau: number, drag: number) => (tau <= 0 ? 0 : (speed * (1 - Math.exp(-tau * drag))) / drag);

// ---- 614, 615: arcs between close props, or from a prop to the wheel --------------------------------------

// Local "heat" of a prop, 0 far to 1 at the core, from its distance in wheel units (the law of propLight's wash without the tuning factor).
export const localHeat = (rUnits: number) => (1 - clamp01((rUnits - 12) / 78)) ** 2;
// How many arcs a frame may show: the same limits as the core's own arcs (FX.arcMax) and the same step clock.
export const propArcMax = () => Math.max(0, Math.round(FX.arcMax));
// A jagged line from (x0, y0) to (x1, y1), `segments` pieces, written into `out` from index `at` as x,y pairs. The wobble is a hash of the step and the index, so it is the same on every run.
export function jag(x0: number, y0: number, x1: number, y1: number, step: number, salt: number, segments: number, amp: number, out: Float32Array, at = 0) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  for (let j = 0; j <= segments; j++) {
    const u = j / segments;
    const off = j === 0 || j === segments ? 0 : (hashN(step * 31 + salt * 977 + j) - 0.5) * 2 * amp * Math.sin(Math.PI * u);
    out[at + j * 2] = x0 + dx * u + nx * off;
    out[at + j * 2 + 1] = y0 + dy * u + ny * off;
  }
  return out;
}
// A fast integer hash in 0..1, with nothing to allocate.
export function hashN(n: number) {
  let t = (n * 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
