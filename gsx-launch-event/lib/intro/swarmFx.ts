import { CORE_R, debrisCount, makeShards, newPose, shardAt, type Geometry, type Shards } from "./debris";
import { isDebugSearch } from "./debugFlag";
import { heatColor, heatRgb, type Rgb } from "./heat";
import { EV_LAND, OIL, RUST, PAINT, SPARK_HEAD, sparkDrag, sparkDistDrag, sparkStep, sparkTail, emptyEvents, type PropEvents } from "./propFx";
import { fxTime, ramp } from "./pulse";
import type { Tier } from "./quality";
import { mulberry32, SEEDS } from "./rng";
import {
  ambientAlpha,
  budgetStep,
  capCount,
  chunkOffset,
  dropFlight,
  dropHeat,
  dustAt,
  dustCount,
  extraCount,
  makeDust,
  makeSwarm,
  newBudget,
  reachOf,
  smoothstep,
  sparkDist,
  sparkDragU,
  SPARK_DRAG,
  subOf,
  FX_OIL,
  FX_STEAM,
  withPropTears,
  type Tears,
  splitGap,
  SHAPES,
  visibility,
  type Dust,
  type SwarmSet,
} from "./swarm";
import { FX, SWARM } from "./tuning";

const TAU = Math.PI * 2;
// Layer: alpha and how much the camera's zoom moves it (far, mid, near), the same as the main debris.
const LAYER_ALPHA = [0.5, 0.82, 1] as const;
const LAYER_PAR = [-0.4, 0, 0.55] as const;
const byte = (v: number) => Math.round(Math.min(255, Math.max(0, v)));
const mix = (c: number, to: number, k: number) => c + (to - c) * k;

interface Blob {
  x: number;
  y: number;
  r: number;
  a: number;
  vx: number;
  vy: number;
}

const blobsFor = (n: number, rMin: number, rMax: number, vMin: number, vMax: number, seed: number): Blob[] => {
  const rnd = mulberry32(seed);
  return Array.from({ length: n }, () => {
    const heading = rnd() * TAU;
    const v = vMin + rnd() * (vMax - vMin);
    return { x: rnd(), y: rnd(), r: rMin + rnd() * (rMax - rMin), a: 0.5 + rnd() * 0.5, vx: Math.cos(heading) * v, vy: Math.sin(heading) * v };
  });
};

const spriteOf = (rgb: Rgb, ring: boolean) => {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d");
  if (!g) return c;
  const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  const col = (a: number) => `rgba(${byte(rgb[0])},${byte(rgb[1])},${byte(rgb[2])},${a})`;
  if (ring) {
    grad.addColorStop(0, col(0.35));
    grad.addColorStop(0.72, col(0.55));
    grad.addColorStop(0.9, col(1));
    grad.addColorStop(1, col(0));
  } else {
    grad.addColorStop(0, col(1));
    grad.addColorStop(0.45, col(0.45));
    grad.addColorStop(1, col(0));
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 96, 96);
  return c;
};

function layer(name: string, z: string | null, host: "absolute" | "fixed") {
  const c = document.createElement("canvas");
  c.dataset.introCanvas = name;
  c.setAttribute("aria-hidden", "true");
  Object.assign(c.style, { position: host, inset: "0", width: "100%", height: "100%", pointerEvents: "none", opacity: "calc(1 - var(--intro-fxhide, 0))" });
  if (z) c.style.zIndex = z;
  return c;
}

export const removeSwarmCanvases = () => document.querySelectorAll('canvas[data-intro-canvas^="swarm"]').forEach((el) => el.remove());

// The swarm's own two canvases: one behind the wheel (far and mid pieces, far blur, far dust) and one in front (near pieces, panels, smoke, sparks, drops, near blur, near dust). Everything is a pure function of the effects clock; only the adaptive cap (93) reads real frame times, and it is off under ?intro=debug so scrubbing stays exact.
export function createSwarm(back: HTMLCanvasElement, front: HTMLCanvasElement) {
  removeSwarmCanvases();
  const cb = layer("swarm-back", null, "absolute");
  const cf = layer("swarm-front", "64", "fixed");
  back.after(cb);
  front.after(cf);
  const bctx = cb.getContext("2d");
  const fctx = cf.getContext("2d");
  const adaptive = !isDebugSearch(window.location.search);
  const geo: Geometry = { cx: 0, cy: 0, w: 0, h: 0, unit: 1 };
  let unitRef = 0;
  let tier: Tier = "full";
  let dpr = 1;
  let fxt = 0;
  let heat = 0;
  let accent: Rgb = [196, 181, 253];
  let set: SwarmSet = makeSwarm(0, "minimal");
  let baseTears: Tears = set.tears;
  let events: PropEvents = emptyEvents();
  let main: Shards | null = null;
  let bigIdx: number[] = [];
  let dust: Dust = makeDust(0);
  let far: Blob[] = [];
  let near: Blob[] = [];
  let poses = [newPose()];
  const scratch = newPose();
  const before = newPose();
  const tmp = { x: 0, y: 0 };
  const budget = newBudget();
  let lastDraw = 0;
  let scale = 1;
  let cleared = true;
  let shown = "";
  let fills: string[] = [];
  let strokes: string[] = [];
  let hot: string[] = [];
  let smoke: HTMLCanvasElement | null = null;
  let ember: HTMLCanvasElement | null = null;
  let softFar: HTMLCanvasElement | null = null;
  let bokeh: HTMLCanvasElement | null = null;
  let dustColor = "#fff";
  const shapePaths: Path2D[] = [];
  const halfPaths = new Map<number, [Path2D, Path2D]>();
  const wedgePaths = new Map<number, Path2D>();

  const poly = (pts: ArrayLike<number>) => {
    const p = new Path2D();
    for (let i = 0; i < pts.length; i += 2) {
      if (i) p.lineTo(pts[i], pts[i + 1]);
      else p.moveTo(pts[i], pts[i + 1]);
    }
    p.closePath();
    return p;
  };
  const shapeOf = (k: number) => (shapePaths[k] ??= poly(SHAPES[k]));
  const hotAt = (h: number) => hot[Math.round(Math.min(1, Math.max(0, h)) * 20)];

  const restyle = () => {
    const [r, g, b] = accent;
    fills = Array.from({ length: 6 }, (_, k) => {
      const d = 0.75 + k * 0.1;
      return `rgb(${byte((r * 0.2 + 12) * d)}, ${byte((g * 0.17 + 9) * d)}, ${byte((b * 0.28 + 20) * d)})`;
    });
    strokes = Array.from({ length: 6 }, (_, k) => {
      const d = 0.6 + k * 0.1;
      return `rgb(${byte(mix(r, 255, 0.3) * d)}, ${byte(mix(g, 255, 0.3) * d)}, ${byte(mix(b, 255, 0.3) * d)})`;
    });
    hot = Array.from({ length: 21 }, (_, k) => heatColor(k / 20, accent));
    dustColor = `rgb(${byte(mix(r, 255, 0.6))}, ${byte(mix(g, 255, 0.6))}, ${byte(mix(b, 255, 0.6))})`;
    if (typeof document === "undefined") return;
    smoke = spriteOf([70 + r * 0.3, 70 + g * 0.28, 80 + b * 0.3], false);
    ember = spriteOf(heatRgb(0.78, accent), false);
    softFar = spriteOf([mix(r, 255, 0.1) * 0.8, mix(g, 255, 0.1) * 0.8, mix(b, 255, 0.1) * 0.9], false);
    bokeh = spriteOf([mix(r, 255, 0.3), mix(g, 255, 0.3), mix(b, 255, 0.3)], true);
  };
  restyle();

  const rebuild = () => {
    const n = extraCount(tier, geo.w, geo.h);
    main = tier === "minimal" || geo.w === 0 ? null : makeShards(debrisCount(tier, geo.w, geo.h), SEEDS.debris, true);
    set = makeSwarm(n, tier, main);
    baseTears = set.tears;
    set.tears = withPropTears(baseTears, events, tier);
    poses = Array.from({ length: n }, newPose);
    bigIdx = [];
    if (main) for (let i = 0; i < main.n; i++) if (main.big[i] > 1.5) bigIdx.push(i);
    dust = makeDust(dustCount(tier));
    const farN = tier === "full" ? SWARM.farBlobsFull : tier === "lite" ? SWARM.farBlobsLite : 0;
    far = blobsFor(farN, 0.11, 0.24, 3, 9, 0xfa12);
    near = blobsFor(tier === "full" ? SWARM.nearBlobsFull : 0, 0.16, 0.34, 14, 34, 0x4ea2);
    shapePaths.length = 0;
    halfPaths.clear();
    wedgePaths.clear();
    shown = "";
  };

  const par = (layerIdx: number) => Math.pow(unitRef > 0 ? geo.unit / unitRef : 1, LAYER_PAR[layerIdx]);
  const fill = (ctx: CanvasRenderingContext2D, path: Path2D, x: number, y: number, size: number, rot: number, color: string) => {
    const c = Math.cos(rot) * size;
    const s = Math.sin(rot) * size;
    ctx.setTransform(c, s, -s, c, x, y);
    ctx.fillStyle = color;
    ctx.fill(path);
  };
  const edge = (ctx: CanvasRenderingContext2D, path: Path2D, size: number, color: string, alpha: number, width: number) => {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.min(0.5, Math.max(0.05, (width * dpr) / Math.max(size, 0.001)));
    ctx.stroke(path);
  };

  const blob = (ctx: CanvasRenderingContext2D, sprite: HTMLCanvasElement | null, b: Blob, k: number, zoomK: number, alpha: number) => {
    if (!sprite || alpha <= 0.002) return;
    const m = Math.min(geo.w, geo.h);
    const r = b.r * m;
    const span = geo.w + 2 * r;
    const spanY = geo.h + 2 * r;
    const x = ((((b.x * geo.w + b.vx * k) % span) + span) % span) - r;
    const y = ((((b.y * geo.h + b.vy * k) % spanY) + spanY) % spanY) - r;
    const px = geo.cx + (x - geo.cx) * zoomK;
    const py = geo.cy + (y - geo.cy) * zoomK;
    ctx.globalAlpha = alpha * b.a;
    const rr = r * zoomK * dpr;
    ctx.drawImage(sprite, px * dpr - rr, py * dpr - rr, rr * 2, rr * 2);
  };

  const dustLayer = (ctx: CanvasRenderingContext2D, cls: number, fade: number, zoom: number) => {
    const count = capCount(dust.n, scale);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = dustColor;
    const shimmer = 0.88 + 0.12 * Math.sin(TAU * 0.6 * fxt + cls * 2);
    for (let pass = 0; pass < 2; pass++) {
      ctx.globalAlpha = Math.min(1, SWARM.dustAlpha * (0.45 + 0.28 * cls) * fade * shimmer * (pass ? 1.6 : 1));
      ctx.beginPath();
      const size = (0.9 + cls * 0.55 + pass * 0.4) * dpr;
      for (let i = 0; i < count; i++) {
        if (dust.cls[i] !== cls || dust.bright[i] !== pass) continue;
        dustAt(dust, i, fxt, zoom, geo, tmp);
        if (tmp.x < 0 || tmp.y < 0 || tmp.x > geo.w || tmp.y > geo.h) continue;
        ctx.rect(tmp.x * dpr, tmp.y * dpr, size, size);
      }
      ctx.fill();
    }
  };

  // Pieces: one whole shape, or two halves after the split.
  const drawExtra = (ctx: CanvasRenderingContext2D, i: number, wantFront: boolean, strokeOn: boolean) => {
    const p = poses[i];
    const lay = set.layer[i];
    if (!p.alive || (lay === 2) !== wantFront) return 0;
    const rn = reachOf(p.x, p.y, geo);
    const vis = visibility(rn, set.thr[i]);
    if (vis <= 0.01) return 0;
    if (lay === 0 && ((i * 37) % 100) / 100 >= scale) return 0;
    const k = par(lay);
    const size = set.sz[i] * SWARM.pieceUnits * p.scale * geo.unit * dpr;
    const px = (geo.cx + p.x * k) * dpr;
    const py = (geo.cy + p.y * k) * dpr;
    const margin = size * 1.5 + 0.1 * Math.max(geo.w, geo.h) * dpr;
    if (px < -margin || py < -margin || px > geo.w * dpr + margin || py > geo.h * dpr + margin) return 0;
    const appear = lay === 2 || set.shards.outside[i] ? 1 : ramp(fxt, 0, 0.3);
    const alpha = LAYER_ALPHA[lay] * appear * vis;
    if (alpha <= 0.01) return 0;
    const color = p.e > 0.55 ? hotAt(0.35 + p.e * 0.6 + heat * 0.2) : fills[set.shade[i]];
    const ts = set.splitAt[i];
    const sinceSplit = ts >= 0 ? fxt - ts : -1;
    if (sinceSplit < 0) {
      ctx.globalAlpha = alpha;
      const path = shapeOf(set.sh[i]);
      fill(ctx, path, px, py, size, p.rot, color);
      if (strokeOn) edge(ctx, path, size, strokes[set.shade[i]], alpha, 1);
      return 1;
    }
    let pair = halfPaths.get(i);
    if (!pair) {
      pair = [poly(set.halfA[i]!), poly(set.halfB[i]!)];
      halfPaths.set(i, pair);
    }
    shardAt(set.shards, i, ts, geo, scratch);
    const cs = Math.cos(scratch.rot);
    const sn = Math.sin(scratch.rot);
    const nx = set.splitNx[i] * cs - set.splitNy[i] * sn;
    const ny = set.splitNx[i] * sn + set.splitNy[i] * cs;
    const gap = splitGap(sinceSplit) * 0.5 * size;
    const flare = sinceSplit < 0.08 ? 1 - sinceSplit / 0.08 : 0;
    for (let h = 0; h < 2; h++) {
      const sign = h ? -1 : 1;
      ctx.globalAlpha = alpha;
      fill(ctx, pair[h], px + nx * gap * sign, py + ny * gap * sign, size, p.rot + sign * 0.9 * Math.min(sinceSplit, 1.2), color);
      if (flare > 0) edge(ctx, pair[h], size, "#fff", flare * alpha, 2.2);
      else if (strokeOn) edge(ctx, pair[h], size, strokes[set.shade[i]], alpha, 1);
    }
    return 2;
  };

  const drawGroups = (ctx: CanvasRenderingContext2D, strokeOn: boolean) => {
    let drawn = 0;
    const off = { x: 0, y: 0 };
    set.groups.forEach((g, gi) => {
      const p = poses[g.first];
      if (!p.alive) return;
      const rn = reachOf(p.x, p.y, geo);
      const vis = visibility(rn, set.thr[g.first]);
      if (vis <= 0.01) return;
      const k = par(2);
      const unit = p.scale * geo.unit * dpr;
      const px = (geo.cx + p.x * k) * dpr;
      const py = (geo.cy + p.y * k) * dpr;
      const margin = g.radius * unit * 2 + 0.1 * Math.max(geo.w, geo.h) * dpr;
      if (px < -margin || py < -margin || px > geo.w * dpr + margin || py > geo.h * dpr + margin) return;
      const tau = fxt - g.tb;
      const rotTb = shardAt(set.shards, g.first, g.tb, geo, scratch).rot;
      const cs = Math.cos(p.rot);
      const sn = Math.sin(p.rot);
      const ct = Math.cos(rotTb);
      const st = Math.sin(rotTb);
      const flare = tau >= 0 && tau < 0.08 ? 1 - tau / 0.08 : 0;
      for (let w = 0; w < 5; w++) {
        const key = gi * 5 + w;
        let path = wedgePaths.get(key);
        if (!path) {
          path = poly(g.wedge[w]);
          wedgePaths.set(key, path);
        }
        chunkOffset(g, w, tau, off);
        const lx = g.cen[w * 2];
        const ly = g.cen[w * 2 + 1];
        const x = px + (cs * lx - sn * ly + ct * off.x - st * off.y) * unit;
        const y = py + (sn * lx + cs * ly + st * off.x + ct * off.y) * unit;
        const color = p.e > 0.55 ? hotAt(0.35 + p.e * 0.6 + heat * 0.2) : fills[(gi + w) % 6];
        ctx.globalAlpha = vis;
        fill(ctx, path, x, y, unit, p.rot + (tau > 0 ? g.spin[w] * tau : 0), color);
        // The seams show as thin cracks before the break and flare white at it.
        if (flare > 0) edge(ctx, path, unit, "#fff", flare * vis, 2.4);
        else if (strokeOn) edge(ctx, path, unit, strokes[(gi + w) % 6], vis, 1);
        drawn++;
      }
    });
    return drawn;
  };

  // Smoke wisps along the path behind each big piece, growing and thinning with age; they warm near the core.
  const drawSmoke = (ctx: CanvasRenderingContext2D) => {
    if (!main || !smoke || !ember) return;
    const puffs = capCount(Math.round(tier === "full" ? SWARM.smokeFull : SWARM.smokeLite), scale);
    for (const i of bigIdx) {
      const now = shardAt(main, i, fxt, geo, scratch);
      if (!now.alive || fxt < 1) continue;
      shardAt(main, i, fxt - 0.03, geo, before);
      const speed = Math.hypot(now.x - before.x, now.y - before.y) / 0.03;
      const moving = smoothstep(25 * geo.unit, 90 * geo.unit, speed);
      if (moving <= 0) continue;
      const k = par(2);
      for (let n = 1; n <= puffs; n++) {
        const age = n * SWARM.smokeStepS;
        const q = shardAt(main, i, fxt - age, geo, before);
        if (fxt - age < 1) continue;
        const life = 1 - n / (puffs + 1);
        const curl = Math.sin(age * 9 + i) * age * 3 * geo.unit;
        const x = geo.cx + q.x * k - Math.sin(q.a) * curl;
        const y = geo.cy + q.y * k + Math.cos(q.a) * curl;
        const r = (5 + age * 20) * geo.unit * (0.8 + 0.2 * main.big[i] / 3) * dpr;
        const a = SWARM.smokeAlpha * life ** 1.4 * moving;
        ctx.globalAlpha = a;
        ctx.drawImage(smoke, x * dpr - r, y * dpr - r, r * 2, r * 2);
        if (q.e > 0.45) {
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = a * 0.7 * Math.min(1, (q.e - 0.45) * 3);
          ctx.drawImage(ember, x * dpr - r * 0.8, y * dpr - r * 0.8, r * 1.6, r * 1.6);
          ctx.globalCompositeOperation = "source-over";
        }
      }
    }
  };

  // Slice 3, kind 3 of the tear table: sparks of a prop's touch, near miss or pop-off, flakes, oil and steam. Returns how many sparks it used from the pool.
  const drawPropTear = (ctx: CanvasRenderingContext2D, e: number, tau: number, pool: number) => {
    const tears = set.tears;
    const k = par(tears.lay[e]);
    const ox = tears.px[e] * geo.unit * k;
    const oy = tears.py[e] * geo.unit * k;
    const dist = Math.hypot(ox, oy) || 1;
    const x = geo.cx + ox;
    const y = geo.cy + oy;
    const base = tears.pa[e];
    const metal = tears.metal[e];
    const fx = tears.fx[e];
    const sub = subOf(fx);
    let used = 0;
    ctx.globalCompositeOperation = "lighter";
    const nSp = Math.min(tears.nSp[e], capCount(tears.nSp[e], scale), pool);
    for (let s = 0; s < nSp; s++) {
      const o = e * tears.stride.sp + s * 4;
      const life = tears.sp[o + 2];
      if (tau >= life) continue;
      const u = tau / life;
      const a = base + tears.sp[o];
      const drag = sparkDrag(SPARK_DRAG, sparkDragU(e, s));
      const tracer = s % Math.max(1, Math.round(SWARM.propTracerEvery)) === 0;
      const d1 = sparkDistDrag(tears.sp[o + 1], tau, drag) * geo.unit;
      const d0 = sparkDistDrag(tears.sp[o + 1], Math.max(0, tau - (tracer ? 0.1 : 0.045)), drag) * geo.unit;
      const heatNow = dropHeat(u);
      const fade = (1 - u) * (1 - u);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.globalAlpha = fade * (sub === 4 ? 0.7 : 1);
      ctx.strokeStyle = sparkTail(metal, heatNow);
      ctx.lineWidth = tears.sp[o + 3] * dpr * (tracer ? 0.75 : 1);
      ctx.beginPath();
      ctx.moveTo((x + ca * d0) * dpr, (y + sa * d0) * dpr);
      ctx.lineTo((x + ca * d1) * dpr, (y + sa * d1) * dpr);
      ctx.stroke();
      // 608: a white head on the front third of the streak while it is still hot.
      if (u < 0.55) {
        const h0 = d1 - (d1 - d0) * 0.35;
        ctx.strokeStyle = SPARK_HEAD;
        ctx.lineWidth = tears.sp[o + 3] * dpr * 0.7;
        ctx.beginPath();
        ctx.moveTo((x + ca * h0) * dpr, (y + sa * h0) * dpr);
        ctx.lineTo((x + ca * d1) * dpr, (y + sa * d1) * dpr);
        ctx.stroke();
      }
      used++;
    }
    ctx.globalCompositeOperation = "source-over";
    // 621, 622: amber oil drops from the hole of a popped bolt, cooling and sagging toward the wheel.
    if (fx & FX_OIL && sub === 2) {
      const nDr = Math.min(tears.nDr[e], capCount(tears.nDr[e], scale));
      for (let s = 0; s < nDr; s++) {
        const o = e * tears.stride.dr + s * 4;
        const life = tears.dr[o + 2];
        if (tau >= life) continue;
        const u = tau / life;
        const a = base + tears.dr[o];
        const fl = dropFlight(tears.dr[o + 1], tau);
        const pull = Math.min(fl.pull, (0.85 * dist) / geo.unit);
        const dx = x + (Math.cos(a) * fl.along - (ox / dist) * pull) * geo.unit;
        const dy = y + (Math.sin(a) * fl.along - (oy / dist) * pull) * geo.unit;
        const r = tears.dr[o + 3] * (1 - 0.35 * u) * geo.unit * dpr;
        ctx.globalAlpha = (1 - u) ** 0.6;
        ctx.fillStyle = OIL[sparkStep(dropHeat(u))];
        ctx.beginPath();
        ctx.ellipse(dx * dpr, dy * dpr, r * (1 + Math.min(1.2, tears.dr[o + 1] * 0.04) * (1 - u)), r * 0.85, a, 0, TAU);
        ctx.fill();
        ctx.globalAlpha *= 0.7;
        ctx.fillStyle = "rgb(255, 226, 150)";
        ctx.beginPath();
        ctx.arc(dx * dpr - r * 0.25, dy * dpr - r * 0.25, r * 0.28, 0, TAU);
        ctx.fill();
      }
    }
    // 625: a soft steam puff from the hole of the host, rising and thinning.
    if (fx & FX_STEAM && sub === 2 && smoke && tau < 0.5) {
      const u = tau / 0.5;
      const r = (2.2 + 7 * u) * geo.unit * dpr;
      ctx.globalAlpha = SWARM.propSteamAlpha * (1 - u) ** 1.5;
      ctx.drawImage(smoke, (x - Math.sin(base) * 2 * u * geo.unit) * dpr - r, (y - 3 * u * geo.unit) * dpr - r, r * 2, r * 2);
    }
    // 642, 643, 650-652, 655: flakes of rust and paint, a few washers and screws, and the teeth of a sheared gear.
    const nFl = tears.nFl[e];
    if (nFl > 0) {
      const hw = tears.fk[e] >> 4;
      const nHw = tears.fk[e] & 15;
      ctx.lineWidth = Math.max(1, dpr * 0.8);
      for (let s = 0; s < nFl; s++) {
        const o = e * tears.stride.fl + s * 4;
        const life = tears.fl[o + 2];
        if (tau >= life) continue;
        const u = tau / life;
        const a = base + tears.fl[o];
        const fl = dropFlight(tears.fl[o + 1], tau);
        const pull = Math.min(fl.pull, (0.85 * dist) / geo.unit);
        const fxp = (x + (Math.cos(a) * fl.along - (ox / dist) * pull) * geo.unit) * dpr;
        const fyp = (y + (Math.sin(a) * fl.along - (oy / dist) * pull) * geo.unit) * dpr;
        const size = tears.fl[o + 3] * geo.unit * dpr * (1 - 0.25 * u);
        const spin = a + tau * (s % 2 ? 14 : -11);
        ctx.globalAlpha = (1 - u) ** 0.6;
        if (s < nHw && hw === 1) {
          // A washer ring and a tiny screw head.
          ctx.strokeStyle = sparkTail(metal, 0.5);
          ctx.beginPath();
          ctx.arc(fxp, fyp, size * 0.6, 0, TAU);
          ctx.stroke();
          ctx.fillStyle = sparkTail(metal, 0.75);
          ctx.beginPath();
          ctx.arc(fxp, fyp, size * 0.24, 0, TAU);
          ctx.fill();
        } else if (s < nHw && hw === 2) {
          // A gear tooth: a small trapezoid.
          const c = Math.cos(spin) * size;
          const sn = Math.sin(spin) * size;
          ctx.setTransform(c, sn, -sn, c, fxp, fyp);
          ctx.fillStyle = sparkTail(metal, 0.6);
          ctx.beginPath();
          ctx.moveTo(-0.5, 0.35);
          ctx.lineTo(0.5, 0.35);
          ctx.lineTo(0.28, -0.4);
          ctx.lineTo(-0.28, -0.4);
          ctx.closePath();
          ctx.fill();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        } else {
          const c = Math.cos(spin) * size;
          const sn = Math.sin(spin) * size;
          ctx.setTransform(c, sn, -sn, c, fxp, fyp);
          ctx.fillStyle = s % 2 ? RUST : PAINT;
          ctx.fillRect(-0.5, -0.3, 1, 0.6);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
      }
    }
    return used;
  };

  // Spark streaks and molten drops of every tear that is still alive.
  const drawTears = (ctx: CanvasRenderingContext2D) => {
    const tears = set.tears;
    let pool = capCount(SWARM.sparkPool, scale);
    ctx.lineCap = "round";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let e = 0; e < tears.n; e++) {
      const tau = fxt - tears.t[e];
      if (tau < 0) break;
      if (tau > 1) continue;
      if (tears.kind[e] === 3) {
        pool -= drawPropTear(ctx, e, tau, pool);
        continue;
      }
      const fromMain = tears.src[e] === 1 && main;
      const shards = fromMain ? main! : set.shards;
      const idx = tears.idx[e];
      const p = shardAt(shards, idx, tears.t[e], geo, scratch);
      const lay = fromMain ? 2 : set.layer[idx];
      const k = par(lay);
      const ox = p.x * k;
      const oy = p.y * k;
      const dist = Math.hypot(ox, oy) || 1;
      ctx.globalCompositeOperation = "lighter";
      const nSp = Math.min(tears.nSp[e], capCount(tears.nSp[e], scale));
      for (let s = 0; s < nSp && pool > 0; s++) {
        const o = e * tears.stride.sp + s * 4;
        const life = tears.sp[o + 2];
        if (tau >= life) continue;
        const a = p.a + tears.sp[o];
        const d1 = sparkDist(tears.sp[o + 1], tau) * geo.unit;
        const d0 = sparkDist(tears.sp[o + 1], Math.max(0, tau - 0.045)) * geo.unit;
        const x = geo.cx + ox;
        const y = geo.cy + oy;
        const x1 = (x + Math.cos(a) * d1) * dpr;
        const y1 = (y + Math.sin(a) * d1) * dpr;
        const fade = (1 - tau / life) ** 2;
        ctx.globalAlpha = fade;
        ctx.strokeStyle = tau < life * 0.3 ? "#fff" : hotAt(0.85 - 0.5 * (tau / life));
        ctx.lineWidth = tears.sp[o + 3] * dpr;
        ctx.beginPath();
        ctx.moveTo((x + Math.cos(a) * d0) * dpr, (y + Math.sin(a) * d0) * dpr);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        pool--;
      }
      const nDr = Math.min(tears.nDr[e], capCount(tears.nDr[e], scale));
      for (let s = 0; s < nDr; s++) {
        const o = e * tears.stride.dr + s * 4;
        const life = tears.dr[o + 2];
        if (tau >= life) continue;
        const x01 = tau / life;
        const a = p.a + tears.dr[o];
        const fl = dropFlight(tears.dr[o + 1], tau);
        const pull = Math.min(fl.pull, (0.85 * dist) / geo.unit);
        const x = geo.cx + ox + (Math.cos(a) * fl.along - (ox / dist) * pull) * geo.unit;
        const y = geo.cy + oy + (Math.sin(a) * fl.along - (oy / dist) * pull) * geo.unit;
        const glob = tears.dr[o + 3] > 0.6;
        const wobble = glob ? 1 + 0.18 * Math.sin(tau * 24 + s * 1.7) : 1;
        const r = tears.dr[o + 3] * wobble * (1 - 0.4 * x01) * geo.unit * dpr;
        const heatNow = dropHeat(x01);
        ctx.globalAlpha = (1 - x01) ** 0.7;
        if (ember && r > 0.2) ctx.drawImage(ember, x * dpr - r * 3, y * dpr - r * 3, r * 6, r * 6);
        ctx.fillStyle = hotAt(heatNow);
        const stretch = 1 + Math.min(1.6, (tears.dr[o + 1] * 0.05) * (1 - x01));
        ctx.beginPath();
        ctx.ellipse(x * dpr, y * dpr, r * stretch, r * 0.8, a, 0, TAU);
        ctx.fill();
        ctx.globalAlpha *= 0.9;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(x * dpr, y * dpr, r * 0.4 * heatNow, 0, TAU);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }
  };

  // A tiny glint on the core ring where each extra is absorbed.
  const drawLandings = (ctx: CanvasRenderingContext2D) => {
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "#fff";
    for (let i = 0; i < set.n; i++) {
      const tau = fxt - set.shards.t1[i];
      if (tau < 0 || tau > 0.12) continue;
      const x = tau / 0.12;
      const a = set.shards.a0[i] + set.shards.swirl[i];
      ctx.globalAlpha = 0.55 * (1 - x) * (1 - x);
      ctx.beginPath();
      ctx.arc((geo.cx + Math.cos(a) * CORE_R * geo.unit) * dpr, (geo.cy + Math.sin(a) * CORE_R * geo.unit) * dpr, (0.5 + 0.9 * x) * geo.unit * dpr * (0.6 + set.sz[i]), 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  };

  // 661, 662, 665: where a prop lands on the wheel's ring: a glint in the last three frames, a flash that grows with the part's mass and a ripple that runs along the ring. Strong ones are at most three a second (propFlashRate); every flash is a few pixels wide, nowhere near the area the flash law counts. 668, a strobe, is not drawn.
  const drawPropLandings = (ctx: CanvasRenderingContext2D) => {
    const ev = events;
    if (ev.n === 0) return;
    const full = tier === "full";
    const peak = Math.min(0.85, FX.flashPeak * 3);
    const R = CORE_R * geo.unit * dpr;
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (let e = 0; e < ev.n; e++) {
      if (ev.kind[e] !== EV_LAND || ev.flash[e] === 0) continue;
      const tau = fxt - ev.t[e];
      if (tau < -SWARM.propGlintS) break;
      if (tau > SWARM.propLandRippleS) continue;
      const strong = ev.flash[e] === 2;
      const mass = ev.mass[e];
      const a = ev.ang[e];
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const cx = geo.cx * dpr + ca * R;
      const cy = geo.cy * dpr + sa * R;
      const level = peak * (0.5 + 0.5 * mass) * (strong ? 1 : 0.55);
      if (tau < 0) {
        if (!full) continue;
        // 665: a four-ray glint that brightens over the last frames.
        const g = 1 + tau / SWARM.propGlintS;
        const arm = (1.2 + 1.6 * mass) * geo.unit * dpr * g;
        ctx.globalAlpha = level * g;
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = Math.max(1, dpr);
        ctx.beginPath();
        ctx.moveTo(cx - arm, cy);
        ctx.lineTo(cx + arm, cy);
        ctx.moveTo(cx, cy - arm);
        ctx.lineTo(cx, cy + arm);
        ctx.stroke();
        continue;
      }
      if (tau < SWARM.propLandFlashS) {
        const x = tau / SWARM.propLandFlashS;
        ctx.globalAlpha = level * (1 - x) * (1 - x);
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(cx, cy, (0.8 + 1.8 * mass) * geo.unit * dpr * (0.6 + 0.8 * x), 0, TAU);
        ctx.fill();
      }
      if (full && strong) {
        const x = tau / SWARM.propLandRippleS;
        ctx.globalAlpha = level * 0.7 * (1 - x) * (1 - x);
        ctx.strokeStyle = hotAt(0.8);
        ctx.lineWidth = (1 + 1.6 * mass) * dpr * (1 - x);
        ctx.beginPath();
        ctx.arc(geo.cx * dpr, geo.cy * dpr, R * (1 + 0.3 * x * (0.4 + mass)), a - (0.3 + 0.5 * mass), a + (0.3 + 0.5 * mass));
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = "source-over";
  };

  const wipe = () => {
    bctx?.setTransform(1, 0, 0, 1, 0, 0);
    fctx?.setTransform(1, 0, 0, 1, 0, 0);
    bctx?.clearRect(0, 0, cb.width, cb.height);
    fctx?.clearRect(0, 0, cf.width, cf.height);
  };

  return {
    setTier(next: Tier) {
      if (next === tier) return;
      tier = next;
      rebuild();
    },
    setAccent(rgb: Rgb) {
      accent = rgb;
      restyle();
    },
    setHeat(h: number) {
      heat = h;
    },
    // The renderer's table of prop touches, near misses, pop-offs and landings (lib/intro/propFx.ts); a new table rebuilds the kind-3 rows.
    setPropEvents(next: PropEvents) {
      if (next === events) return;
      events = next;
      set.tears = withPropTears(baseTears, events, tier);
    },
    setTime(seconds: number) {
      fxt = fxTime(seconds);
    },
    setCenter(x: number, y: number, pxPerUnit: number) {
      geo.cx = x;
      geo.cy = y;
      geo.unit = pxPerUnit;
      if (!unitRef) unitRef = pxPerUnit;
    },
    resize(ratio: number, w: number, h: number) {
      dpr = ratio;
      cb.width = cf.width = Math.max(1, Math.round(w * ratio));
      cb.height = cf.height = Math.max(1, Math.round(h * ratio));
      if (w !== geo.w || h !== geo.h || set.n !== extraCount(tier, w, h)) {
        geo.w = w;
        geo.h = h;
        rebuild();
      }
    },
    // Called from the compositor after the debris, only when a frame is actually drawn. `every` is how many animation frames one draw stands for.
    draw(every = 1) {
      if (!bctx || !fctx) return;
      const now = performance.now();
      if (adaptive && lastDraw) scale = budgetStep(budget, (now - lastDraw) / Math.max(1, every));
      lastDraw = now;
      if (fxt > SWARM.fadeToS + 0.05) {
        if (!cleared) wipe();
        cleared = true;
        return;
      }
      cleared = false;
      wipe();
      const full = tier === "full";
      const zoom = unitRef > 0 ? geo.unit / unitRef : 1;
      const fade = ambientAlpha(fxt);
      for (let i = 0; i < set.n; i++) shardAt(set.shards, i, fxt, geo, poses[i]);
      bctx.lineJoin = fctx.lineJoin = "round";
      let pieces = 0;
      // Behind the wheel.
      if (fade > 0) {
        for (const b of far) blob(bctx, softFar, b, fxt, Math.pow(zoom, -0.25), SWARM.blurAlpha * fade);
        dustLayer(bctx, 0, fade, zoom);
        dustLayer(bctx, 1, fade, zoom);
      }
      for (let i = 0; i < set.n; i++) if (set.group[i] < 0) pieces += drawExtra(bctx, i, false, full);
      // In front of it.
      drawSmoke(fctx);
      for (let i = 0; i < set.n; i++) if (set.group[i] < 0) pieces += drawExtra(fctx, i, true, full);
      pieces += drawGroups(fctx, full);
      if (tier !== "minimal") {
        drawTears(fctx);
        drawLandings(fctx);
        drawPropLandings(fctx);
      }
      if (fade > 0) {
        dustLayer(fctx, 2, fade, zoom);
        for (const b of near) blob(fctx, bokeh, b, fxt, Math.pow(zoom, 1.4), SWARM.blurAlpha * 0.8 * fade);
      }
      for (const c of [bctx, fctx]) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalAlpha = 1;
        c.globalCompositeOperation = "source-over";
      }
      const text = `${set.n}|${pieces}|${dust.n}`;
      if (text !== shown) {
        shown = text;
        cf.dataset.swarm = text;
        cf.dataset.swarmTier = tier;
      }
    },
    get scale() {
      return scale;
    },
    get count() {
      return set.n;
    },
    clear() {
      wipe();
      cleared = true;
    },
    release() {
      removeSwarmCanvases();
    },
  };
}

export type SwarmFx = ReturnType<typeof createSwarm>;
