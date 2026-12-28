import { clamp01 } from "./math";
import { isDebugSearch } from "./debugFlag";
import { RIM_UNITS, STARS, starAppearAt, starShown, starZoom } from "./charge";
import { absorptionEvents, newPose, shardAt, type Debris, type Shards } from "./debris";
import type { Rgb } from "./heat";
import type { Tier } from "./quality";
import { SEEDS, mulberry32 } from "./rng";
import { LIGHT } from "./tuning";

// Light, glow and atmosphere around the debris, on two canvases of its own (one under the shards, one over them), drawn after the main compositor. Everything is a pure function of the timeline's seconds and the shard poses, so seeking agrees with playing. No Math.random at draw time.

const TAU = Math.PI * 2;
const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const LAYER_ALPHA = [0.5, 0.82, 1] as const;
const RAMP_STEPS = 24;
const VIOLET: Rgb = [196, 181, 253];

export interface LightFlags {
  lit: boolean;
  rim: boolean;
  cracks: boolean;
  blast: boolean;
  shadow: boolean;
  vignette: boolean;
  fog: boolean;
  glints: boolean;
  halo: boolean;
  shafts: boolean;
  flare: boolean;
  shimmer: boolean;
  lines: boolean;
  streaks: boolean;
  dof: boolean;
  grain: boolean;
  fringe: boolean;
}

// Full gets everything; lite keeps the cheap fills and strokes (lit faces, rim, cracks, white flash, shadows, vignette, fog) and drops glints, halos, shafts, flares, shimmer, streaks, blur, grain and fringe; minimal draws nothing here.
export function lightFlags(tier: Tier): LightFlags {
  const any = tier !== "minimal";
  const full = tier === "full";
  return { lit: any, rim: any, cracks: any, blast: any, shadow: any, vignette: any, fog: any, glints: full, halo: full, shafts: full, flare: full, shimmer: full, lines: full, streaks: full, dof: full, grain: full, fringe: full };
}

// ---- 41, 44: face light and heat ramp ------------------------------------------------------------

// How strongly a tilted face catches the light from the core as the piece spins: its normal leans out of the plane by a per-piece angle and turns with the rotation; the light sits at the core, a little in front of the plane. 0 to 1.
export function faceLight(i: number, rot: number, towardCore: number): number {
  const theta = 0.55 + 0.35 * Math.sin(i * 1.7);
  const phi = rot + i * 2.399963;
  const lz = 0.38;
  const d = (Math.sin(theta) * Math.cos(phi - towardCore) + Math.cos(theta) * lz) / Math.hypot(1, lz);
  return clamp01(d);
}

// Heat by distance from the core: 0 at the core (white), orange a third of the way out, then the accent violet.
export function heatRamp(x: number, accent: Rgb = VIOLET): Rgb {
  const h = clamp01(x);
  const white = [255, 248, 236];
  const orange = [255, 148, 58];
  const mix = (a: number[], b: ArrayLike<number>, k: number): Rgb => [0, 1, 2].map((c) => Math.round(a[c] + (b[c] - a[c]) * k)) as unknown as Rgb;
  return h < 0.32 ? mix(white, orange, h / 0.32) : mix(orange, accent, (h - 0.32) / 0.68);
}

// Where a piece sits on that ramp, from its distance to the core in wheel units.
export const distanceHeat = (rUnits: number) => clamp01((rUnits - 12) / 78);

// ---- 42, 43: glints and rim light ----------------------------------------------------------------

export interface EdgePick {
  at: number;
  dot: number;
}

// The outline edge that faces the light most squarely (edges are x0, y0, x1, y1, nx, ny); dx, dy is the direction to the core in the piece's own frame.
export function bestEdge(edges: ArrayLike<number>, dx: number, dy: number, out: EdgePick = { at: 0, dot: -2 }): EdgePick {
  let best = -2;
  let at = 0;
  for (let k = 0; k + 5 < edges.length; k += 6) {
    const dot = edges[k + 4] * dx + edges[k + 5] * dy;
    if (dot > best) {
      best = dot;
      at = k;
    }
  }
  out.at = at;
  out.dot = best;
  return out;
}

// A glint appears once an edge is within `from` of facing the core exactly, and is full at the alignment.
export const glintStrength = (dot: number, from: number = LIGHT.glintDot) => smooth((dot - from) / (1 - from));

// The end of an edge nearer the light, in the piece's own frame: where the star sits.
export function glintCorner(edges: ArrayLike<number>, at: number, dx: number, dy: number): [number, number] {
  const a = edges[at] * dx + edges[at + 1] * dy;
  const b = edges[at + 2] * dx + edges[at + 3] * dy;
  return a >= b ? [edges[at], edges[at + 1]] : [edges[at + 2], edges[at + 3]];
}

// The `n` indices with the highest score, best first; scores at or below `floor` never count.
export function pickBrightest(scores: ArrayLike<number>, n: number, floor = 0, out: number[] = []): number[] {
  out.length = 0;
  if (n <= 0) return out;
  for (let i = 0; i < scores.length; i++) {
    const s = scores[i];
    if (s <= floor) continue;
    let k = out.length;
    if (k >= n && s <= scores[out[k - 1]]) continue;
    if (k < n) out.push(i);
    else k = n - 1;
    while (k > 0 && scores[out[k - 1]] < s) {
      out[k] = out[k - 1];
      k--;
    }
    out[k] = i;
  }
  return out;
}

// ---- 45: cracks glow as the charge builds --------------------------------------------------------

// The open sub-paths of a shard's stroke path are its cracks (the outline and holes are closed).
export function crackPath(stroke: string): string {
  let out = "";
  for (const part of stroke.split("M").slice(1)) if (!part.endsWith("Z")) out += `M${part}`;
  return out;
}

// Glow of a piece's cracks: nothing until the heat reaches `from`, full at `to`, with a slow uneven flicker of its own.
export function crackGlow(heat: number, i: number, t: number) {
  const base = smooth((heat - LIGHT.crackFromHeat) / (LIGHT.crackToHeat - LIGHT.crackFromHeat));
  return LIGHT.crackAlpha * base * (0.82 + 0.18 * Math.sin(t * 6.1 + i * 1.9));
}

// ---- 46: white flash on the blast ----------------------------------------------------------------

// 1 at the first frame after the blast, gone after `blastFlashS` (about two real frames), so every piece blinks white once.
export function blastWhite(t: number, dur: number = LIGHT.blastFlashS) {
  if (t < 0 || t >= dur) return 0;
  return 1 - 0.5 * (t / dur);
}

// ---- 50: shadows ---------------------------------------------------------------------------------

// Where a big piece's shadow falls: the light is at the core, so the shadow lies further out, by a fifth of the piece's distance, and a little larger. Fades as the piece reaches the core.
export function shadowPose(x: number, y: number, e: number, rUnits: number) {
  return { x: x * 1.2, y: y * 1.2, scale: 1.15, alpha: LIGHT.shadowAlpha * (1 - 0.6 * e) * smooth((rUnits - 6) / 18) };
}

// ---- 61: shafts ----------------------------------------------------------------------------------

// Soft shafts exist while the pieces hang and are pulled in.
export const shaftEnvelope = (t: number) => ramp(t, 0.9, 1.4) * (1 - ramp(t, 2.1, 2.5));

// ---- 62: lens-flare ghosts -----------------------------------------------------------------------

// How strongly a big piece flares as it passes in front of the core: 0 beyond 38 wheel units, 1 inside 16.
export const flareStrength = (big: number, rUnits: number) => (big > 1.5 ? smooth((38 - rUnits) / 22) : 0);

// ---- 63: heat shimmer ----------------------------------------------------------------------------

// Radius (0 to 1 of the screen half-diagonal) and strength of the shimmering front that follows the blast.
export function shimmerFront(t: number, dur: number = LIGHT.shimmerS) {
  const u = clamp01(t / dur);
  if (t < 0 || t >= dur) return { radius: 0, alpha: 0 };
  return { radius: 0.62 * (1 - (1 - u) ** 2), alpha: LIGHT.shimmerAlpha * (1 - u) ** 1.5 };
}

// ---- 65: star streaks ----------------------------------------------------------------------------

// How fast the debris is moving, 0 to 1: the fly-in at the start, then the pull to the core, which quickens as pieces fall.
export function speedIndex(t: number, q: ArrayLike<number>, alive: ArrayLike<number>) {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < q.length; i++) {
    if (!alive[i]) continue;
    n++;
    if (q[i] > 0 && q[i] < 1) sum += q[i] ** 1.2;
  }
  const pull = n ? clamp01((sum / n) * 3.2) : 0;
  const entry = 0.9 * (1 - ramp(t, 0, 1)) ** 1.5;
  return Math.max(entry, pull);
}

// ---- 66, 70: vignette pulse and ambient fog ------------------------------------------------------

// A dark pulse at the screen edge for each big landing: full at the landing, gone after `vignetteS`; the last fragment hits hardest.
export function vignettePulse(landings: ReadonlyArray<{ t: number; w: number }>, t: number, dur: number = LIGHT.vignetteS) {
  let sum = 0;
  for (const l of landings) {
    const tau = t - l.t;
    if (tau < 0 || tau >= dur) continue;
    sum += l.w * (1 - tau / dur) ** 2;
  }
  return Math.min(1, sum) * LIGHT.vignetteAlpha;
}

// Dark at the edges while the pieces come in, then clearing; never above 20%.
export const fogAlpha = (t: number) => LIGHT.fogAlpha * (1 - smooth(ramp(t, 0.15, LIGHT.fogUntilS)));

// Big landings in order: the two mega pieces at 0.7, the final fragment at 1.
export function bigLandings(s: Shards) {
  return absorptionEvents(s)
    .filter((e) => e.big > 1.5)
    .map((e) => ({ t: e.t, w: e.final ? 1 : 0.7 }));
}

// ---- 67, 68, 69: depth of field, grain and colour fringe -----------------------------------------

// Blur radius in px: far pieces are slightly soft, the big near pieces start out of focus and sharpen as they fall toward the core; the last fragment stays sharp.
export function dofBlur(layer: number, big: number, e: number, rUnits: number, final = false) {
  if (final) return 0;
  if (big > 1.5) return LIGHT.dofBlurPx * (1 - smooth(e / 0.5));
  if (layer === 0 && rUnits > 58) return LIGHT.dofBlurPx * 0.55;
  return 0;
}

// Which of the 24 grain frames a piece shows at time t, and where in the tile: a hash of the two, so it twitches like film and scrubs the same way.
export function grainOffset(t: number, i: number) {
  const frame = Math.floor(Math.max(0, t) * 24);
  let h = Math.imul(frame + 1, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return { x: (h >>> 0) % 96, y: ((h >>> 8) >>> 0) % 96 };
}

// Colour fringe for a fast piece near the screen edge: speed in wheel units per second, distance from the screen centre as a share of the half-diagonal.
export const fringeStrength = (speedUnitsPerS: number, edge: number) => smooth((speedUnitsPerS - 40) / 80) * smooth((edge - 0.4) / 0.2);

// ---- the layers ----------------------------------------------------------------------------------

export interface LightPaint {
  t: number;
  cx: number;
  cy: number;
  unit: number;
  dpr: number;
  w: number;
  h: number;
  tier: Tier;
  heat: number;
}

const rgba = ([r, g, b]: Rgb, a: number) => `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
const SEED = SEEDS.debris ^ 0x11647;

export function createDebrisLight(front: HTMLCanvasElement, back: HTMLCanvasElement, debris: Debris) {
  let under: HTMLCanvasElement | null = null;
  let over: HTMLCanvasElement | null = null;
  let uctx: CanvasRenderingContext2D | null = null;
  let octx: CanvasRenderingContext2D | null = null;
  let accent: Rgb = VIOLET;
  let ramp24: string[] = [];
  let rimColor = "";
  let halo: HTMLCanvasElement | null = null;
  let grain: HTMLCanvasElement | null = null;
  let sized = "";
  let idle = false;
  let landingsFor: Shards | null = null;
  let landings: Array<{ t: number; w: number }> = [];
  const debugOn = typeof window !== "undefined" && isDebugSearch(window.location.search);
  // ?intro=debug only: pin the tier the layers use, and read the time the last draw took.
  const debug: { force: Tier | null; ms: number; max: number; frames: number } = { force: null, ms: 0, max: 0, frames: 0 };
  const layers = Object.fromEntries(Object.keys(lightFlags("full")).map((k) => [k, true])) as Record<keyof LightFlags, boolean>;
  const paths = new WeakMap<object, { fill: Path2D; stroke: Path2D; crack: Path2D }>();
  const before = newPose();
  const pick: EdgePick = { at: 0, dot: -2 };
  let cap = 0;
  let px: Float32Array = new Float32Array(0);
  let py = px;
  let sz = px;
  let rot = px;
  let tow = px;
  let lam = px;
  let rr = px;
  let al = px;
  let app = px;
  let vis = new Uint8Array(0);
  const order: number[] = [];

  const paint = () => {
    ramp24 = Array.from({ length: RAMP_STEPS + 1 }, (_, k) => {
      const [r, g, b] = heatRamp(k / RAMP_STEPS, accent);
      return `rgb(${r}, ${g}, ${b})`;
    });
    rimColor = `rgb(${Math.round(accent[0] * 0.8 + 40)}, ${Math.round(accent[1] * 0.55 + 20)}, ${Math.min(255, Math.round(accent[2] + 10))})`;
    halo = null;
  };
  paint();

  const make = () => {
    if (under || typeof document === "undefined") return;
    document.querySelectorAll("canvas[data-intro-light]").forEach((c) => c.remove());
    const build = (name: string) => {
      const c = document.createElement("canvas");
      c.dataset.introLight = name;
      c.setAttribute("aria-hidden", "true");
      c.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:64;opacity:calc(1 - var(--intro-fxhide, 0))";
      return c;
    };
    under = build("under");
    over = build("over");
    front.before(under);
    front.after(over);
    uctx = under.getContext("2d");
    octx = over.getContext("2d");
    if (debugOn) {
      (window as unknown as { __introLight?: unknown; __introLightDebug?: unknown }).__introLight = layers;
      (window as unknown as { __introLightDebug?: unknown }).__introLightDebug = debug;
    }
  };

  const pathsOf = (g: { fill: string; stroke: string }) => {
    let p = paths.get(g);
    if (!p) {
      p = { fill: new Path2D(g.fill), stroke: new Path2D(g.stroke), crack: new Path2D(crackPath(g.stroke)) };
      paths.set(g, p);
    }
    return p;
  };

  const haloSprite = () => {
    if (halo) return halo;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    if (g) {
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(255, 250, 245, 0.95)");
      grad.addColorStop(0.25, rgba(accent, 0.5));
      grad.addColorStop(1, rgba(accent, 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
    }
    halo = c;
    return c;
  };

  const grainTile = () => {
    if (grain) return grain;
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const g = c.getContext("2d");
    if (g) {
      const img = g.createImageData(96, 96);
      const rnd = mulberry32(SEED);
      for (let k = 0; k < img.data.length; k += 4) {
        const v = rnd() < 0.5 ? 0 : 255;
        img.data[k] = img.data[k + 1] = img.data[k + 2] = v;
        img.data[k + 3] = Math.round(rnd() * 255);
      }
      g.putImageData(img, 0, 0);
    }
    grain = c;
    return c;
  };

  const grow = (n: number) => {
    if (n <= cap) return;
    cap = n;
    [px, py, sz, rot, tow, lam, rr, al, app] = Array.from({ length: 9 }, () => new Float32Array(n));
    vis = new Uint8Array(n);
  };

  const resize = (ratio: number, w: number, h: number, tier: Tier) => {
    if (!under || !over) return;
    const minimal = tier === "minimal";
    const key = `${ratio}:${w}:${h}:${minimal}`;
    if (key === sized) return;
    sized = key;
    const cw = minimal ? 1 : Math.max(1, Math.round(w * ratio));
    const ch = minimal ? 1 : Math.max(1, Math.round(h * ratio));
    under.width = over.width = cw;
    under.height = over.height = ch;
  };

  const wipe = () => {
    if (!under || !over) return;
    uctx?.setTransform(1, 0, 0, 1, 0, 0);
    octx?.setTransform(1, 0, 0, 1, 0, 0);
    uctx?.clearRect(0, 0, under.width, under.height);
    octx?.clearRect(0, 0, over.width, over.height);
  };

  function draw(input: LightPaint) {
    const o = debug.force ? { ...input, tier: debug.force } : input;
    const started = debugOn ? performance.now() : 0;
    run(o);
    if (debugOn) {
      debug.ms = performance.now() - started;
      debug.max = Math.max(debug.max, debug.ms);
      debug.frames++;
    }
  }

  function run(o: LightPaint) {
    const flags = lightFlags(o.tier);
    const active = o.tier !== "minimal" && o.t <= LIGHT.endS;
    if (!active) {
      if (!idle) wipe();
      idle = true;
      if (o.tier === "minimal" && under) resize(o.dpr, o.w, o.h, o.tier);
      return;
    }
    make();
    if (!under || !over || !uctx || !octx) return;
    idle = false;
    resize(o.dpr, o.w, o.h, o.tier);
    wipe();
    const v = debris.view;
    const s = v.shards;
    const n = s.n;
    grow(n);
    const { t, dpr: d, unit, cx, cy, w, h } = o;
    const diag = Math.hypot(w, h);
    const rim = RIM_UNITS * unit;
    const on = (k: keyof LightFlags) => flags[k] && layers[k];

    // Per piece, once: place on screen, drawn size, light on its face, distance to the core.
    for (let i = 0; i < n; i++) {
      vis[i] = 0;
      const p = v.poses[i];
      if (!p.alive) continue;
      const size = v.sizeOf(i, p.scale);
      const geo = v.geoOf(i);
      const x = cx + p.x;
      const y = cy + p.y;
      const extentPx = geo.extent * size;
      const margin = extentPx + 0.1 * Math.max(w, h);
      if (x < -margin || y < -margin || x > w + margin || y > h + margin) continue;
      const layer = s.layer[i];
      const a = LAYER_ALPHA[layer] * (layer === 2 || s.outside[i] ? 1 : ramp(t, 0, 0.3));
      const r = Math.hypot(p.x, p.y);
      // Far and mid pieces pass behind the wheel (they are on the canvas under it): leave them alone while they overlap it.
      if (layer < 2 && r < rim * 1.12) continue;
      if (a <= 0.02) continue;
      px[i] = x;
      py[i] = y;
      sz[i] = size;
      rot[i] = p.rot;
      tow[i] = p.a + Math.PI;
      lam[i] = faceLight(i, p.rot, p.a + Math.PI);
      rr[i] = r / unit;
      al[i] = a;
      app[i] = extentPx;
      vis[i] = 1;
    }
    order.length = 0;
    for (let i = 0; i < n; i++) if (vis[i]) order.push(i);
    order.sort((a, b) => app[b] - app[a]);
    const heroes = order.filter((i) => s.big[i] > 1.5);

    const setPiece = (c: CanvasRenderingContext2D, i: number, scale = 1, dx = 0, dy = 0) => {
      const k = sz[i] * d * scale;
      const cos = Math.cos(rot[i]) * k;
      const sin = Math.sin(rot[i]) * k;
      c.setTransform(cos, sin, -sin, cos, (px[i] + dx) * d, (py[i] + dy) * d);
    };

    // -------- under the shards (above the wheel): shadows, shadow lines, star streaks
    const u = uctx;
    u.lineJoin = "round";
    if (on("shadow") && LIGHT.shadowCount > 0) {
      u.fillStyle = "#000";
      let done = 0;
      for (const i of order) {
        if (done >= LIGHT.shadowCount) break;
        if (s.layer[i] !== 2 || app[i] < 22) continue;
        const p = v.poses[i];
        const sh = shadowPose(p.x, p.y, p.e, rr[i]);
        if (sh.alpha < 0.01) continue;
        for (let k = 0; k < 3; k++) {
          u.globalAlpha = sh.alpha * al[i] * 0.4;
          setPiece(u, i, sh.scale + 0.07 * k, sh.x - p.x, sh.y - p.y);
          u.fill(pathsOf(v.geoOf(i)).fill, "evenodd");
        }
        done++;
      }
    }
    const outsideWheel = () => {
      u.setTransform(1, 0, 0, 1, 0, 0);
      u.beginPath();
      u.rect(0, 0, under!.width, under!.height);
      u.arc(cx * d, cy * d, rim * 1.03 * d, 0, TAU, true);
      u.clip("evenodd");
    };
    if (on("lines") && LIGHT.shadowLines > 0) {
      u.save();
      outsideWheel();
      let done = 0;
      for (const i of order) {
        if (done >= LIGHT.shadowLines) break;
        if (app[i] < 16) continue;
        const ang = Math.atan2(py[i] - cy, px[i] - cx);
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const len = 2.6 * app[i];
        const x0 = (px[i] + ca * app[i] * 0.7) * d;
        const y0 = (py[i] + sa * app[i] * 0.7) * d;
        const grad = u.createLinearGradient(x0, y0, x0 + ca * len * d, y0 + sa * len * d);
        grad.addColorStop(0, `rgba(0, 0, 0, ${(0.34 * al[i]).toFixed(3)})`);
        grad.addColorStop(1, "rgba(0, 0, 0, 0)");
        u.strokeStyle = grad;
        u.lineWidth = Math.max(1, d);
        u.globalAlpha = 1;
        u.beginPath();
        for (const off of [-0.5, 0, 0.5]) {
          const ox = -sa * off * app[i] * d;
          const oy = ca * off * app[i] * d;
          const l = off === 0 ? 1 : 0.55;
          u.moveTo(x0 + ox, y0 + oy);
          u.lineTo(x0 + ox + ca * len * l * d, y0 + oy + sa * len * l * d);
        }
        u.stroke();
        done++;
      }
      u.restore();
    }
    if (on("streaks") && LIGHT.streakCount > 0) {
      const q = Float32Array.from(v.poses, (p) => p.q);
      const alive = Uint8Array.from(v.poses, (p) => (p.alive ? 1 : 0));
      const speed = speedIndex(t, q, alive.subarray(0, n));
      if (speed > 0.04) {
        u.save();
        outsideWheel();
        const zoom = starZoom(t);
        u.strokeStyle = "#fff";
        u.lineCap = "round";
        u.lineWidth = Math.max(1, d);
        u.globalAlpha = 0.26 * Math.min(1, speed * 1.3) * ramp(t, 0, 0.3);
        u.beginPath();
        let drawn = 0;
        for (let i = 0; i < STARS.length && drawn < LIGHT.streakCount; i++) {
          if (!starShown(i, o.tier) || starAppearAt(i) > t) continue;
          const star = STARS[i];
          const sx = w / 2 + (star.x * w - w / 2) * zoom;
          const sy = h / 2 + (star.y * h - h / 2) * zoom;
          const dx = sx - cx;
          const dy = sy - cy;
          const dist = Math.hypot(dx, dy) || 1;
          const len = LIGHT.streakPx * speed * Math.min(1.4, dist / (0.4 * diag)) * (0.5 + star.size / 2);
          u.moveTo(sx * d, sy * d);
          u.lineTo((sx - (dx / dist) * len) * d, (sy - (dy / dist) * len) * d);
          drawn++;
        }
        u.stroke();
        u.restore();
      }
    }
    u.setTransform(1, 0, 0, 1, 0, 0);
    u.globalAlpha = 1;

    // -------- over the shards
    const c = octx;
    c.lineJoin = "round";
    c.lineCap = "round";

    // 61: shafts from the core through the biggest pieces
    if (on("shafts") && LIGHT.shaftCount > 0) {
      const env = shaftEnvelope(t);
      if (env > 0.01) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = 1;
        let done = 0;
        for (const i of order) {
          if (done >= LIGHT.shaftCount) break;
          if (rr[i] < 16 || app[i] < 12) continue;
          const dx = px[i] - cx;
          const dy = py[i] - cy;
          const dist = Math.hypot(dx, dy) || 1;
          const ca = dx / dist;
          const sa = dy / dist;
          const reach = dist + app[i] * 1.6 + 0.3 * diag;
          const half = app[i] * 0.85;
          const nx = -sa;
          const ny = ca;
          const x0 = cx * d;
          const y0 = cy * d;
          const grad = c.createLinearGradient(x0, y0, (cx + ca * reach) * d, (cy + sa * reach) * d);
          const a = LIGHT.shaftAlpha * env * (0.5 + 0.5 * lam[i]);
          grad.addColorStop(0, rgba(accent, a * 0.4));
          grad.addColorStop(Math.min(0.9, dist / reach), rgba(accent, a));
          grad.addColorStop(1, rgba(accent, 0));
          c.fillStyle = grad;
          c.beginPath();
          c.moveTo(x0 + nx * unit * 0.6 * d, y0 + ny * unit * 0.6 * d);
          c.lineTo((cx + ca * reach + nx * half * 2.2) * d, (cy + sa * reach + ny * half * 2.2) * d);
          c.lineTo((cx + ca * reach - nx * half * 2.2) * d, (cy + sa * reach - ny * half * 2.2) * d);
          c.lineTo(x0 - nx * unit * 0.6 * d, y0 - ny * unit * 0.6 * d);
          c.closePath();
          c.fill();
          done++;
        }
        c.globalCompositeOperation = "source-over";
      }
    }

    // 67: depth of field, a blurred copy of the piece's patch of the canvas it was drawn on, mixed over it
    if (on("dof") && LIGHT.dofCount > 0 && "filter" in c) {
      let done = 0;
      for (const i of order) {
        if (done >= LIGHT.dofCount) break;
        const p = v.poses[i];
        const blur = dofBlur(s.layer[i], s.big[i], p.e, rr[i], s.final[i] === 1);
        if (blur < 0.8) continue;
        const R = app[i] * 1.25 + blur * 3 + 4;
        const x0 = Math.max(0, px[i] - R);
        const y0 = Math.max(0, py[i] - R);
        const x1 = Math.min(w, px[i] + R);
        const y1 = Math.min(h, py[i] + R);
        if (x1 - x0 < 4 || y1 - y0 < 4) continue;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.filter = `blur(${(blur * d).toFixed(1)}px)`;
        c.globalAlpha = 0.6 * al[i];
        const source = s.layer[i] === 2 ? front : back;
        c.drawImage(source, x0 * d, y0 * d, (x1 - x0) * d, (y1 - y0) * d, x0 * d, y0 * d, (x1 - x0) * d, (y1 - y0) * d);
        done++;
      }
      c.filter = "none";
    }

    // 41, 44: the face catches the core's light, tinted by the heat ramp; 49 below adds halos
    if (on("lit")) {
      c.globalCompositeOperation = "lighter";
      for (const i of order) {
        const x = distanceHeat(rr[i]);
        const a = LIGHT.faceAlpha * (o.tier === "lite" ? 0.55 : 1) * lam[i] ** 1.4 * (0.55 + 0.45 * (1 - x)) * al[i];
        if (a < 0.015) continue;
        c.globalAlpha = Math.min(0.5, a);
        c.fillStyle = ramp24[Math.round(x * RAMP_STEPS)];
        setPiece(c, i);
        c.fill(pathsOf(v.geoOf(i)).fill, "evenodd");
      }
      c.globalCompositeOperation = "source-over";
    }

    // 45: cracks glow with the charge
    if (on("cracks") && o.heat > LIGHT.crackFromHeat) {
      c.globalCompositeOperation = "lighter";
      for (const i of order) {
        const p = v.poses[i];
        const g = crackGlow(o.heat, i, t) * (1 - p.white) * al[i];
        if (g < 0.03) continue;
        const pp = pathsOf(v.geoOf(i));
        setPiece(c, i);
        c.strokeStyle = ramp24[Math.round(0.12 * RAMP_STEPS)];
        c.lineWidth = Math.min(0.9, (3.4 * d) / Math.max(sz[i] * d, 0.001));
        c.globalAlpha = g * 0.28;
        c.stroke(pp.crack);
        c.strokeStyle = ramp24[0];
        c.lineWidth = Math.min(0.5, (1.2 * d) / Math.max(sz[i] * d, 0.001));
        c.globalAlpha = Math.min(1, g);
        c.stroke(pp.crack);
      }
      c.globalCompositeOperation = "source-over";
    }

    // 43, 42: violet rim on edges that face away from the core, and a star where an edge lines up with it
    if (on("rim") || on("glints")) {
      const stars: Array<{ x: number; y: number; k: number }> = [];
      for (const i of order) {
        const edges = v.geoOf(i).edges;
        const dx = Math.cos(tow[i] - rot[i]);
        const dy = Math.sin(tow[i] - rot[i]);
        if (on("rim") && app[i] > 5) {
          c.beginPath();
          let any = false;
          for (let k = 0; k + 5 < edges.length; k += 6) {
            if (edges[k + 4] * dx + edges[k + 5] * dy < -0.3) {
              c.moveTo(edges[k], edges[k + 1]);
              c.lineTo(edges[k + 2], edges[k + 3]);
              any = true;
            }
          }
          if (any) {
            setPiece(c, i);
            c.globalCompositeOperation = "lighter";
            c.strokeStyle = rimColor;
            c.lineWidth = Math.min(0.7, (1.5 * d) / Math.max(sz[i] * d, 0.001));
            c.globalAlpha = LIGHT.rimAlpha * al[i] * (0.45 + 0.55 * (1 - lam[i]));
            c.stroke();
            c.globalCompositeOperation = "source-over";
          }
        }
        if (on("glints") && app[i] > 10 && stars.length < LIGHT.glintCount * 3) {
          bestEdge(edges, dx, dy, pick);
          const st = glintStrength(pick.dot) * al[i];
          if (st > 0.05) {
            const [lx, ly] = glintCorner(edges, pick.at, dx, dy);
            const cos = Math.cos(rot[i]) * sz[i];
            const sin = Math.sin(rot[i]) * sz[i];
            stars.push({ x: px[i] + cos * lx - sin * ly, y: py[i] + sin * lx + cos * ly, k: st * Math.min(1.3, Math.max(0.4, app[i] / 28)) * (0.88 + 0.12 * Math.sin(t * 38 + i)) });
          }
        }
      }
      if (stars.length) {
        stars.sort((a, b) => b.k - a.k);
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalCompositeOperation = "lighter";
        c.strokeStyle = "rgb(255, 248, 255)";
        c.fillStyle = "#fff";
        c.lineWidth = Math.max(1, d);
        for (let k = 0; k < Math.min(stars.length, LIGHT.glintCount); k++) {
          const g = stars[k];
          const L = LIGHT.glintPx * (0.5 + 0.5 * Math.min(1, g.k)) * d;
          const X = g.x * d;
          const Y = g.y * d;
          c.globalAlpha = Math.min(1, g.k);
          c.beginPath();
          c.moveTo(X - L, Y);
          c.lineTo(X + L, Y);
          c.moveTo(X, Y - L);
          c.lineTo(X, Y + L);
          c.stroke();
          c.globalAlpha = Math.min(1, g.k) * 0.5;
          c.beginPath();
          c.moveTo(X - L * 0.5, Y - L * 0.5);
          c.lineTo(X + L * 0.5, Y + L * 0.5);
          c.moveTo(X - L * 0.5, Y + L * 0.5);
          c.lineTo(X + L * 0.5, Y - L * 0.5);
          c.stroke();
          c.globalAlpha = Math.min(1, g.k);
          c.beginPath();
          c.arc(X, Y, 1.6 * d, 0, TAU);
          c.fill();
        }
        c.globalCompositeOperation = "source-over";
      }
    }

    // 68: film grain on the biggest pieces
    if (on("grain") && LIGHT.grainCount > 0) {
      const tile = grainTile();
      let done = 0;
      for (const i of order) {
        if (done >= LIGHT.grainCount) break;
        if (app[i] < 14) continue;
        c.save();
        setPiece(c, i);
        c.clip(pathsOf(v.geoOf(i)).fill, "evenodd");
        c.setTransform(1, 0, 0, 1, 0, 0);
        const off = grainOffset(t, i);
        c.globalAlpha = LIGHT.grainAlpha * al[i];
        const x0 = Math.max(0, Math.floor((px[i] - app[i]) * d));
        const y0 = Math.max(0, Math.floor((py[i] - app[i]) * d));
        const x1 = Math.ceil((px[i] + app[i]) * d);
        const y1 = Math.ceil((py[i] + app[i]) * d);
        for (let gy = y0 - (y0 % 96) - off.y; gy < y1; gy += 96) for (let gx = x0 - (x0 % 96) - off.x; gx < x1; gx += 96) c.drawImage(tile, gx, gy);
        c.restore();
        done++;
      }
    }

    // 69: red and cyan fringe on fast pieces near the screen edge
    if (on("fringe")) {
      let done = 0;
      for (const i of order) {
        if (done >= 10) break;
        const edge = Math.hypot(px[i] - w / 2, py[i] - h / 2) / (diag / 2);
        if (edge < 0.4) continue;
        shardAt(s, i, v.time - 0.02, v.geo, before);
        const par = v.pars[i];
        const vx = px[i] - (cx + before.x * par);
        const vy = py[i] - (cy + before.y * par);
        const speed = Math.hypot(vx, vy) / 0.02 / unit;
        const st = fringeStrength(speed, edge);
        if (st < 0.05) continue;
        const ux = vx / (Math.hypot(vx, vy) || 1);
        const uy = vy / (Math.hypot(vx, vy) || 1);
        const off = LIGHT.fringePx * (0.5 + 0.5 * st);
        const sp = pathsOf(v.geoOf(i)).stroke;
        c.globalCompositeOperation = "lighter";
        c.lineWidth = Math.min(0.8, (1.3 * d) / Math.max(sz[i] * d, 0.001));
        c.strokeStyle = "rgb(255, 70, 90)";
        c.globalAlpha = 0.4 * st * al[i];
        setPiece(c, i, 1, ux * off, uy * off);
        c.stroke(sp);
        c.strokeStyle = "rgb(70, 200, 255)";
        setPiece(c, i, 1, -ux * off, -uy * off);
        c.stroke(sp);
        c.globalCompositeOperation = "source-over";
        done++;
      }
    }

    // 49: a cheap halo on the brightest pieces
    if (on("halo") && LIGHT.haloCount > 0) {
      const scores = Float32Array.from({ length: n }, (_, i) => (vis[i] ? lam[i] * (1 - 0.6 * distanceHeat(rr[i])) * Math.min(1, app[i] / 30) * al[i] : 0));
      const sprite = haloSprite();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalCompositeOperation = "lighter";
      for (const i of pickBrightest(scores, LIGHT.haloCount, 0.12)) {
        const R = (app[i] * 1.5 + 6) * d;
        c.globalAlpha = Math.min(1, scores[i] * LIGHT.haloAlpha * 1.6);
        c.drawImage(sprite, px[i] * d - R, py[i] * d - R, R * 2, R * 2);
      }
      c.globalCompositeOperation = "source-over";
    }

    // 62: ghosts when a big piece crosses the core
    if (on("flare")) {
      for (const i of heroes) {
        const st = flareStrength(s.big[i], rr[i]);
        if (st < 0.02) continue;
        const ang = tow[i];
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalCompositeOperation = "lighter";
        const ghosts: Array<[number, number, Rgb]> = [
          [0.8, 2.4, VIOLET],
          [1.7, 3.6, [120, 210, 255]],
          [3, 2, [255, 170, 90]],
          [-1.3, 4.4, accent],
        ];
        for (const [k, rad, col] of ghosts) {
          const gx = (cx + ca * k * unit * 20) * d;
          const gy = (cy + sa * k * unit * 20) * d;
          const R = rad * unit * d;
          const grad = c.createRadialGradient(gx, gy, R * 0.55, gx, gy, R);
          grad.addColorStop(0, rgba(col, 0));
          grad.addColorStop(0.8, rgba(col, LIGHT.flareAlpha * st * 0.6 * 0.7 ** Math.abs(k)));
          grad.addColorStop(1, rgba(col, 0));
          c.fillStyle = grad;
          c.beginPath();
          c.arc(gx, gy, R, 0, TAU);
          c.fill();
        }
        const L = unit * 55 * st * d;
        const grad = c.createLinearGradient(cx * d - L, 0, cx * d + L, 0);
        grad.addColorStop(0, "rgba(255, 255, 255, 0)");
        grad.addColorStop(0.5, `rgba(255, 245, 255, ${(LIGHT.flareAlpha * st).toFixed(3)})`);
        grad.addColorStop(1, "rgba(255, 255, 255, 0)");
        c.strokeStyle = grad;
        c.lineWidth = Math.max(1.5, 1.5 * d);
        c.beginPath();
        c.moveTo(cx * d - L, cy * d);
        c.lineTo(cx * d + L, cy * d);
        c.stroke();
        c.globalCompositeOperation = "source-over";
      }
    }

    // 46: every piece blinks white for about two frames on the blast
    if (on("blast") && t < LIGHT.blastFlashS) {
      const b = blastWhite(t);
      c.fillStyle = "#fff";
      for (const i of order) {
        c.globalAlpha = LIGHT.blastFlashAlpha * b * al[i];
        setPiece(c, i);
        c.fill(pathsOf(v.geoOf(i)).fill, "evenodd");
      }
    }

    // 63: shimmering rings at the blast front
    if (on("shimmer")) {
      const f = shimmerFront(t);
      if (f.alpha > 0.002) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        const base = f.radius * (diag / 2) * d;
        const wob = 3 * (1 - t / LIGHT.shimmerS) * d;
        for (let ring = 0; ring < 3; ring++) {
          c.beginPath();
          const r0 = base - ring * 7 * d;
          if (r0 <= 4) continue;
          for (let k = 0; k <= 96; k++) {
            const a = (k / 96) * TAU;
            const r = r0 + wob * Math.sin(a * 7 + t * 9 + ring * 1.7);
            const X = cx * d + Math.cos(a) * r;
            const Y = cy * d + Math.sin(a) * r;
            if (k) c.lineTo(X, Y);
            else c.moveTo(X, Y);
          }
          c.globalCompositeOperation = ring % 2 ? "source-over" : "lighter";
          c.strokeStyle = ring % 2 ? "rgb(0, 0, 0)" : "rgb(255, 235, 255)";
          c.globalAlpha = ring % 2 ? f.alpha * 1.4 : f.alpha;
          c.lineWidth = (2.5 - ring * 0.5) * d;
          c.stroke();
        }
        c.globalCompositeOperation = "source-over";
      }
    }

    // 66, 70: dark edges, from the fog while pieces come in and from the pulse of each big landing
    if (on("fog") || on("vignette")) {
      if (landingsFor !== s) {
        landingsFor = s;
        landings = bigLandings(s);
      }
      const a = Math.min(0.2, (on("fog") ? fogAlpha(t) : 0) + (on("vignette") ? vignettePulse(landings, t) : 0));
      if (a > 0.004) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        const mx = (w / 2) * d;
        const my = (h / 2) * d;
        const grad = c.createRadialGradient(mx, my, 0.3 * diag * d, mx, my, 0.62 * diag * d);
        grad.addColorStop(0, "rgba(0, 0, 0, 0)");
        grad.addColorStop(1, `rgba(0, 0, 0, ${a.toFixed(3)})`);
        c.globalAlpha = 1;
        c.fillStyle = grad;
        c.fillRect(0, 0, over.width, over.height);
      }
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
  }

  return {
    layers,
    setAccent(rgb: Rgb) {
      accent = rgb;
      paint();
    },
    draw,
    clear() {
      wipe();
      idle = false;
    },
    // Takes the two canvases out of the page, by name so a strict-mode double mount leaves none behind.
    release() {
      if (typeof document !== "undefined") document.querySelectorAll("canvas[data-intro-light]").forEach((el) => el.remove());
      under = over = uctx = octx = null;
      sized = "";
    },
  };
}

export type DebrisLight = ReturnType<typeof createDebrisLight>;
