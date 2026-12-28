import { clamp01 } from "./math";
import { heatColor, type Rgb } from "./heat";
import type { Tier } from "./quality";
import { SEEDS, mulberry32 } from "./rng";
import { absorptionEvents, debrisCount, makeShards, type Shards } from "./debris";
import { fxTime } from "./pulse";
import { IMPACT } from "./tuning";

// How the wheel answers each landing (points 51, 52, 55 to 60): sparks and scratches, gaps that fill, a hot seam, rivet flashes, a dust ring, a shock ring on the big ones, a nudge to the neighbours and a small turn of the wheel.
// Everything below is a pure function of time and the seeded plan, so scrubbing and playing give the same frame. Lengths are wheel units (100 = the wheel's width), angles are screen angles.
const TAU = Math.PI * 2;
const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const outCubic = (x: number) => 1 - (1 - x) ** 3;
const BIG = 1.5;

export interface Landing {
  index: number;
  t: number;
  angle: number;
  size: number;
  big: number;
  final: boolean;
  dir: number;
}

// Landings in order, from the same absorption events the sound uses, plus the sign of the piece's swirl (which way it pushes the wheel round).
export function landings(s: Shards): Landing[] {
  return absorptionEvents(s).map((e) => ({ index: e.index, t: e.t, angle: e.angle, size: e.size, big: e.big, final: e.final, dir: s.swirl[e.index] >= 0 ? 1 : -1 }));
}

export interface Spark {
  dx: number;
  dy: number;
  speed: number;
  life: number;
  len: number;
}
export interface Scratch {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface Dust {
  a: number;
  reach: number;
  r: number;
}
export interface Rivet {
  x: number;
  y: number;
  delay: number;
}
export interface Plan {
  ev: Landing;
  x: number;
  y: number;
  // The patch the landing fills: an annular sector as a closed polyline (x, y pairs).
  outline: Float32Array;
  sparks: Spark[];
  scratches: Scratch[];
  dust: Dust[];
  rivets: Rivet[];
  shock: number;
}

export const sparkCount = (ev: Landing, tier: Tier) => {
  if (tier === "minimal") return 0;
  const n = ev.final ? IMPACT.sparkBigMax : ev.big > BIG ? Math.round((IMPACT.sparkMax + IMPACT.sparkBigMax) / 2) : Math.min(IMPACT.sparkMax, 3 + Math.ceil(ev.size * 1.6));
  return tier === "lite" ? Math.ceil(n / 2) : n;
};

// One landing's whole plan, from its own seed: the same landing is the same at any piece count.
export function planOf(ev: Landing, tier: Tier): Plan {
  const rnd = mulberry32((SEEDS.debris ^ Math.imul(ev.index + 1, 0x9e3779b1)) >>> 0);
  const full = tier === "full";
  const r0 = IMPACT.bandInner + (ev.index % 3) * IMPACT.bandStep;
  const r1 = r0 + IMPACT.bandWidth * (ev.big > BIG ? 1.35 : 1);
  const half = Math.min(0.3, 0.045 + 0.035 * ev.size);
  const a0 = ev.angle - half;
  const a1 = ev.angle + half;
  const pts: number[] = [];
  const arc = 4;
  for (let k = 0; k <= arc; k++) {
    const a = a0 + ((a1 - a0) * k) / arc;
    pts.push(Math.cos(a) * r1, Math.sin(a) * r1);
  }
  // The inner edge is snapped, not smooth: four points pulled in or out a little.
  for (let k = arc; k >= 0; k--) {
    const a = a0 + ((a1 - a0) * k) / arc;
    const rr = r0 + (k % 2 ? (rnd() - 0.2) * 2.4 : (rnd() - 0.5) * 1.2);
    pts.push(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const rc = (r0 + r1) / 2;
  const x = Math.cos(ev.angle) * rc;
  const y = Math.sin(ev.angle) * rc;
  const sparks: Spark[] = [];
  for (let k = 0, n = sparkCount(ev, tier); k < n; k++) {
    // Mostly a fan outward from the wheel, some along its face.
    const dir = ev.angle + (rnd() - 0.5) * (k % 3 === 0 ? 3.1 : 1.7);
    sparks.push({ dx: Math.cos(dir), dy: Math.sin(dir), speed: IMPACT.sparkSpeed * (0.45 + rnd() * 0.75), life: IMPACT.sparkLifeS * (0.55 + rnd() * 0.45), len: 0.025 + rnd() * 0.025 });
  }
  const scratches: Scratch[] = [];
  if (full) {
    const n = IMPACT.scratchCount + (ev.big > BIG ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const a = ev.angle + Math.PI / 2 + (rnd() - 0.5) * 1.1 + (rnd() < 0.5 ? Math.PI : 0);
      const len = IMPACT.scratchLen * (0.5 + rnd() * 0.7) * (ev.big > BIG ? 1.4 : 1);
      const sx = x + (rnd() - 0.5) * 4;
      const sy = y + (rnd() - 0.5) * 4;
      scratches.push({ x0: sx, y0: sy, x1: sx + Math.cos(a) * len, y1: sy + Math.sin(a) * len });
    }
  }
  const dust: Dust[] = [];
  if (full) {
    for (let k = 0; k < IMPACT.dustDots; k++) dust.push({ a: (k / IMPACT.dustDots) * TAU + rnd() * 0.5, reach: 0.7 + rnd() * 0.6, r: 0.5 + rnd() * 0.7 });
  }
  const rivets: Rivet[] = [];
  if (tier !== "minimal") {
    const n = Math.round(IMPACT.rivetCount);
    for (let k = 0; k < n; k++) {
      const a = a0 + (a1 - a0) * (0.12 + 0.76 * ((k % 2) as number));
      const rr = k < 2 ? r1 - 1.6 : r0 + 1.6;
      rivets.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr, delay: k * 0.012 });
    }
  }
  return { ev, x, y, outline: new Float32Array(pts), sparks, scratches, dust, rivets, shock: ev.final ? 1.6 : ev.big > BIG ? 1 : 0 };
}

export const plansOf = (s: Shards, tier: Tier) => (tier === "minimal" ? [] : landings(s).map((ev) => planOf(ev, tier)));

// ---- 52 and 55: the gap in the wheel, the fill and the seam --------------------------------------------------------------------------
// Opacity of the dark gap: opens with the cloud, closes quickly when its piece lands.
export function gapAlpha(p: Plan, t: number) {
  return IMPACT.gapAlpha * ramp(t, IMPACT.gapFromS, IMPACT.gapFromS + IMPACT.gapRiseS) * (1 - ramp(t - p.ev.t, 0, IMPACT.gapFillS));
}
// The bright patch where the new material arrives: strongest at the snap, gone with the fill.
export const patchAlpha = (p: Plan, t: number) => {
  const tau = t - p.ev.t;
  return tau < 0 ? 0 : 0.4 * (1 - ramp(tau, 0, IMPACT.gapFillS * 1.5)) ** 2;
};
// The thin hot seam along the patch's edge: bright at the snap, fading over seamS.
export const seamAlpha = (p: Plan, t: number) => {
  const tau = t - p.ev.t;
  return tau < 0 || tau >= IMPACT.seamS ? 0 : IMPACT.seamAlpha * (1 - tau / IMPACT.seamS) ** 1.6;
};

// ---- 51: sparks and scratch lines --------------------------------------------------------------------------------------------------------
export interface SparkPose {
  x: number;
  y: number;
  tx: number;
  ty: number;
  alpha: number;
}
// A spark leaves the landing point, drag slowing it; the streak trails behind along its direction. alpha 0 outside its life.
export function sparkAt(p: Plan, k: number, t: number, out: SparkPose): SparkPose {
  const sp = p.sparks[k];
  const tau = t - p.ev.t;
  out.alpha = 0;
  if (!sp || tau < 0 || tau >= sp.life) return out;
  const x = tau / sp.life;
  const travel = (sp.speed * (1 - Math.exp(-tau * 7))) / 7;
  out.x = p.x + sp.dx * travel;
  out.y = p.y + sp.dy * travel;
  const trail = sp.len * sp.speed * (1 - x);
  out.tx = out.x - sp.dx * trail;
  out.ty = out.y - sp.dy * trail;
  out.alpha = (1 - x) * (1 - x);
  return out;
}
// Scratch lines scored into the wheel: drawn out in 60 ms, held, then gone before the pulse.
export const scratchAlpha = (p: Plan, t: number) => {
  const tau = t - p.ev.t;
  if (tau < 0) return 0;
  return IMPACT.scratchAlpha * (0.55 + 0.45 * (1 - ramp(tau, 0.05, 0.6))) * (1 - ramp(t, IMPACT.scratchFadeFromS, IMPACT.scratchFadeFromS + IMPACT.scratchFadeS));
};
export const scratchReach = (p: Plan, t: number) => outCubic(ramp(t - p.ev.t, 0, 0.06));

// ---- 56: rivet flash --------------------------------------------------------------------------------------------------------------------
export const rivetAlpha = (r: Rivet, p: Plan, t: number) => {
  const x = (t - p.ev.t - r.delay) / IMPACT.rivetS;
  return x < 0 || x >= 1 ? 0 : (1 - x) * (1 - x);
};

// ---- 58 and 59: dust ring and shock ring --------------------------------------------------------------------------------------------------
export const dustRadius = (d: Dust, p: Plan, t: number) => (1.5 + IMPACT.dustReach * d.reach * outCubic(clamp01((t - p.ev.t) / IMPACT.dustS))) * (p.ev.big > BIG ? 1.4 : 1);
export const dustAlpha = (p: Plan, t: number) => {
  const x = (t - p.ev.t) / IMPACT.dustS;
  return x < 0 || x >= 1 ? 0 : IMPACT.dustAlpha * (1 - x) ** 1.5 * Math.min(1, x * 12);
};
// A big landing sends one ring out (the last fragment sends two, the second a little later). Returns the radius in units and the alpha.
export function shockAt(p: Plan, t: number, ring: number, out: { r: number; alpha: number; width: number }) {
  out.alpha = 0;
  if (!p.shock || ring >= (p.ev.final ? 2 : 1)) return out;
  const x = (t - p.ev.t - ring * 0.08) / IMPACT.shockS;
  if (x < 0 || x >= 1) return out;
  out.r = (2 + IMPACT.shockReach * p.shock * outCubic(x)) * (ring ? 0.8 : 1);
  out.alpha = IMPACT.shockAlpha * (1 - x) ** 2;
  out.width = Math.max(0.6, 2.4 * (1 - x));
  return out;
}

// ---- 57: chain reaction lives in chainNudge.ts (debris.ts uses it, so it cannot import this file).
export { chainNudge } from "./chainNudge";

// ---- 60: the wheel turns a little with each attachment ----------------------------------------------------------------------------------
// Degrees: each landing turns the wheel the way its piece was swirling (twice as much for a big one), the turn easing in over ~25 ms and settling to 40% of itself; the whole shift is gone before the pulse.
export function spinShiftDeg(evs: readonly Landing[], t: number) {
  if (!IMPACT.spinDeg) return 0;
  let sum = 0;
  for (let k = 0; k < evs.length; k++) {
    const tau = t - evs[k].t;
    if (tau < 0) break;
    const weight = 0.6 + 0.4 * ((evs[k].index * 0.618) % 1);
    sum += evs[k].dir * weight * (evs[k].big > BIG ? 2 : 1) * IMPACT.spinDeg * (1 - Math.exp(-tau / 0.025)) * (0.4 + 0.6 * Math.exp(-tau / IMPACT.spinSettleS));
  }
  const clamped = Math.max(-IMPACT.spinMaxDeg, Math.min(IMPACT.spinMaxDeg, sum));
  return clamped * (1 - ramp(t, IMPACT.spinFadeFromS, IMPACT.spinFadeFromS + IMPACT.spinFadeS)) + 0;
}

// ---- the canvas layer ------------------------------------------------------------------------------------------------------------------
export function createImpact(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  let tier: Tier = "full";
  let dpr = 1;
  let w = 0;
  let h = 0;
  let cx = 0;
  let cy = 0;
  let unit = 1;
  let t = 0;
  let accent: Rgb = [196, 181, 253];
  let shards = makeShards(1, SEEDS.debris, false);
  let plans: Plan[] = [];
  let evs: Landing[] = [];
  let last = "";
  let lastEnd = 0;
  let drawn = true;
  const hot: string[] = [];
  const hotAt = (v: number) => (hot[Math.round(clamp01(v) * 20)] ??= heatColor(Math.round(clamp01(v) * 20) / 20, accent));
  const sp: SparkPose = { x: 0, y: 0, tx: 0, ty: 0, alpha: 0 };
  const shock = { r: 0, alpha: 0, width: 1 };

  const rebuild = () => {
    shards = makeShards(debrisCount(tier, w, h), SEEDS.debris, tier !== "minimal");
    evs = landings(shards);
    plans = plansOf(shards, tier);
    lastEnd = evs.length ? evs[evs.length - 1].t + 0.7 : 0;
    last = "";
  };
  rebuild();

  const X = (ux: number) => (cx + ux * unit) * dpr;
  const Y = (uy: number) => (cy + uy * unit) * dpr;
  const outline = (p: Plan) => {
    const o = p.outline;
    ctx!.beginPath();
    ctx!.moveTo(X(o[0]), Y(o[1]));
    for (let k = 2; k < o.length; k += 2) ctx!.lineTo(X(o[k]), Y(o[k + 1]));
    ctx!.closePath();
  };

  function paint() {
    const c = ctx!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    if (tier === "minimal" || t < IMPACT.gapFromS - 0.05 || t > lastEnd + 0.6) return;
    const full = tier === "full";
    const u = unit * dpr;
    c.lineJoin = "round";
    c.lineCap = "round";
    // Gaps: dark patches the pieces will fill.
    c.fillStyle = "rgb(3, 2, 10)";
    c.strokeStyle = hotAt(0.35);
    c.lineWidth = Math.max(1, 0.8 * dpr);
    for (const p of plans) {
      const a = gapAlpha(p, t);
      if (a <= 0.01) continue;
      outline(p);
      c.globalAlpha = a;
      c.fill();
      c.globalAlpha = a * 0.5;
      c.stroke();
    }
    // Dust rings (soft grey-violet specks), under the light.
    if (full) {
      c.fillStyle = "rgb(196, 188, 222)";
      let n = 0;
      for (const p of plans) {
        const a = dustAlpha(p, t);
        if (a <= 0.005) continue;
        c.globalAlpha = a;
        for (const d of p.dust) {
          if (n++ >= IMPACT.dustCap) break;
          const rr = dustRadius(d, p, t);
          c.beginPath();
          c.arc(X(p.x + Math.cos(d.a) * rr), Y(p.y + Math.sin(d.a) * rr), Math.max(0.3, d.r * (0.6 + 0.8 * clamp01((t - p.ev.t) / IMPACT.dustS)) * u), 0, TAU);
          c.fill();
        }
      }
    }
    c.globalCompositeOperation = "lighter";
    // Scratches.
    if (full) {
      c.strokeStyle = hotAt(0.85);
      c.lineWidth = Math.max(0.8, 0.9 * dpr);
      for (const p of plans) {
        const a = scratchAlpha(p, t);
        if (a <= 0.01) continue;
        const k = scratchReach(p, t);
        c.globalAlpha = a;
        c.beginPath();
        for (const s of p.scratches) {
          c.moveTo(X(s.x0), Y(s.y0));
          c.lineTo(X(s.x0 + (s.x1 - s.x0) * k), Y(s.y0 + (s.y1 - s.y0) * k));
        }
        c.stroke();
      }
    }
    // Fresh patch and its seam.
    for (const p of plans) {
      const pa = patchAlpha(p, t);
      if (pa > 0.01) {
        outline(p);
        c.globalAlpha = pa;
        c.fillStyle = hotAt(0.7);
        c.fill();
      }
      const sa = seamAlpha(p, t);
      if (sa > 0.01) {
        outline(p);
        c.globalAlpha = sa;
        c.strokeStyle = hotAt(0.55 + 0.45 * (1 - (t - p.ev.t) / IMPACT.seamS));
        c.lineWidth = Math.max(0.8, IMPACT.seamPx * dpr);
        c.stroke();
      }
    }
    // Sparks.
    c.strokeStyle = "#fff";
    c.lineWidth = Math.max(0.8, 1.1 * dpr);
    let drawnSparks = 0;
    for (const p of plans) {
      if (t < p.ev.t || t - p.ev.t > IMPACT.sparkLifeS) continue;
      for (let k = 0; k < p.sparks.length && drawnSparks < IMPACT.sparkCap; k++) {
        sparkAt(p, k, t, sp);
        if (sp.alpha <= 0.01) continue;
        c.globalAlpha = sp.alpha;
        c.beginPath();
        c.moveTo(X(sp.tx), Y(sp.ty));
        c.lineTo(X(sp.x), Y(sp.y));
        c.stroke();
        drawnSparks++;
      }
    }
    // Rivet flashes: a hot dot with a small cross.
    c.fillStyle = "#fff";
    c.strokeStyle = hotAt(0.9);
    c.lineWidth = Math.max(0.8, dpr);
    for (const p of plans) {
      if (t < p.ev.t || t - p.ev.t > IMPACT.rivetS + 0.06) continue;
      for (const r of p.rivets) {
        const a = rivetAlpha(r, p, t);
        if (a <= 0.01) continue;
        const x = X(r.x);
        const y = Y(r.y);
        const arm = 2.6 * u * (1 - a * 0.4);
        c.globalAlpha = a;
        c.beginPath();
        c.arc(x, y, Math.max(0.8, 0.7 * u), 0, TAU);
        c.fill();
        c.beginPath();
        c.moveTo(x - arm, y);
        c.lineTo(x + arm, y);
        c.moveTo(x, y - arm);
        c.lineTo(x, y + arm);
        c.stroke();
      }
    }
    // Shock rings on the big landings.
    if (full) {
      c.strokeStyle = hotAt(0.95);
      for (const p of plans) {
        if (!p.shock || t < p.ev.t || t - p.ev.t > IMPACT.shockS + 0.1) continue;
        for (let ring = 0; ring < 2; ring++) {
          shockAt(p, t, ring, shock);
          if (shock.alpha <= 0.01) continue;
          c.globalAlpha = shock.alpha;
          c.lineWidth = shock.width * dpr;
          c.beginPath();
          c.arc(X(p.x), Y(p.y), shock.r * u, 0, TAU);
          c.stroke();
        }
      }
    }
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
  }

  return {
    setTier(next: Tier) {
      if (next === tier) return;
      tier = next;
      rebuild();
    },
    resize(ratio: number) {
      dpr = ratio;
      w = canvas.clientWidth || canvas.width / ratio;
      h = canvas.clientHeight || canvas.height / ratio;
      // The minimal tier paints nothing, so it keeps no pixels.
      canvas.width = tier === "minimal" ? 1 : Math.max(1, Math.round(w * ratio));
      canvas.height = tier === "minimal" ? 1 : Math.max(1, Math.round(h * ratio));
      rebuild();
    },
    setAccent(rgb: Rgb) {
      accent = rgb;
      hot.length = 0;
      last = "";
    },
    setCenter(x: number, y: number, pxPerUnit: number) {
      cx = x;
      cy = y;
      unit = pxPerUnit;
    },
    setTime(seconds: number) {
      t = fxTime(seconds);
    },
    // Redraws only when time, place or size moved; outside the landing window the canvas is cleared once and left alone.
    draw() {
      if (!ctx) return;
      const key = `${t.toFixed(4)}|${cx.toFixed(1)}|${cy.toFixed(1)}|${unit.toFixed(3)}|${dpr}|${tier}|${canvas.width}`;
      if (key === last) return;
      last = key;
      const live = tier !== "minimal" && t >= IMPACT.gapFromS - 0.05 && t <= lastEnd + 0.6;
      if (!live && !drawn) return;
      paint();
      drawn = live;
    },
    // The wheel's turn in degrees for this moment (full tier only).
    get spin() {
      return tier === "full" ? spinShiftDeg(evs, t) : 0;
    },
    get count() {
      return plans.length;
    },
    get shards() {
      return shards;
    },
    clear() {
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      drawn = false;
      last = "";
    },
    release() {
      canvas.width = 0;
    },
  };
}

export type Impact = ReturnType<typeof createImpact>;
