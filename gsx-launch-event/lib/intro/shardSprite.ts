import { FORM, type ShardGeo } from "./shardGeometry";
import { bezelPath, bracketPath, coilPath, tickPath, windingPath } from "./reactorGeometry";
import { mulberry32 } from "./rng";
import { RENDER } from "./tuning";

// Every shard is painted once into its own small canvas (a sprite) and drawn with one drawImage per frame, so all of the surface detail below costs nothing per frame. Everything is in wheel units; the sprite's own transform scales it up.
const TAU = Math.PI * 2;

export type Rgb3 = readonly [number, number, number];

// The pieces of the canvas 2D API this file uses, so a recording stand-in can stand in for it in tests.
export interface PaintCtx {
  save(): void;
  restore(): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  translate(x: number, y: number): void;
  rotate(a: number): void;
  clip(path?: unknown, rule?: string): void;
  fill(path?: unknown, rule?: string): void;
  stroke(path?: unknown): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
  fillText(text: string, x: number, y: number): void;
  setLineDash(d: number[]): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): { addColorStop(o: number, c: string): void };
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): { addColorStop(o: number, c: string): void };
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  lineCap: string;
  globalAlpha: number;
  font: string;
  textAlign?: string;
  textBaseline?: string;
}

// Four metals: gunmetal, brass, copper and violet anodised (taken from the section accent). Each is [light, mid, dark].
const METALS: Rgb3[][] = [
  [[104, 112, 132], [64, 70, 88], [32, 36, 50]],
  [[206, 168, 90], [136, 104, 50], [72, 54, 26]],
  [[214, 124, 88], [140, 74, 50], [72, 36, 26]],
  // Bright titanium and ceramic (metal ids 4 and 5; violet is 3 and is built from the accent). Nothing darker than gunmetal: a near-black piece vanishes against the night sky.
  [[176, 182, 198], [116, 122, 140], [62, 66, 80]],
  [[206, 204, 198], [152, 148, 142], [92, 88, 86]],
];
export const METAL_COUNT = 6;

const u32 = (seed: number, index: number, salt: number) => (seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b)) >>> 0;
// 0..1 from a hash, the same for a given (seed, index, salt) whatever else was drawn.
export const hashU = (seed: number, index: number, salt: number) => mulberry32(u32(seed, index, salt))();

// Metal of piece i: 28% gunmetal, 14% brass, 12% copper, 22% violet, 14% titanium, 10% ceramic.
export function metalOf(seed: number, index: number): number {
  const u = hashU(seed, index, 11);
  return u < 0.28 ? 0 : u < 0.42 ? 1 : u < 0.54 ? 2 : u < 0.76 ? 3 : u < 0.9 ? 4 : 5;
}

export const mix3 = (a: Rgb3, b: Rgb3, k: number): Rgb3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const rgba = (c: Rgb3, a: number) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a.toFixed(3)})`;

export function metalColors(metal: number, accent: Rgb3): Rgb3[] {
  if (metal < 3) return METALS[metal];
  if (metal > 3) return METALS[metal - 1];
  const lift = mix3(accent, [255, 255, 255], 0.1);
  return [mix3(lift, [0, 0, 0], 0.22), mix3(accent, [0, 0, 0], 0.56), mix3(accent, [10, 6, 30], 0.8)];
}

// Sizes follow a power law: a few large pieces, many medium ones, a swarm of small ones. Minimal-tier sets stay uniform. Heroes (big > 1.5) keep their own scale.
export function pieceScale(seed: number, index: number, rich: boolean): number {
  if (!rich) return 1;
  return RENDER.sizeLawFloor + RENDER.sizeLawSpan * hashU(seed, index, 23) ** RENDER.sizeLawPow;
}

// How thick a piece is, as a factor on its side wall: 0.55 (thin sheet) to about 2.4 (slab), most pieces near the thin end.
export const thicknessOf = (seed: number, index: number) => 0.55 + 1.85 * hashU(seed, index, 83) ** 1.5;

// When a piece's fresh break starts to cool, seconds after the start.
export const bornOf = (seed: number, index: number) => 0.08 + 0.3 * hashU(seed, index, 31);

// Glow of a fresh break at time t: 1 when it is new, 0 once it has cooled (about 0.8 s).
export const freshGlow = (born: number, t: number) => {
  const x = 1 - (t - born) / RENDER.glowCoolS;
  return x <= 0 ? 0 : Math.min(1, x) ** 1.6;
};

// Orange-white while hot, dull red as it cools: quantised colours, so there is no string building per frame.
export const FRESH_STEPS = 10;
export const freshColors = Array.from({ length: FRESH_STEPS + 1 }, (_, k) => {
  const g = k / FRESH_STEPS;
  const c = g > 0.5 ? mix3([236, 104, 36], [255, 216, 150], (g - 0.5) / 0.5) : mix3([110, 36, 20], [236, 104, 36], g / 0.5);
  return `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
});

// A few 1 to 4 px crumbs hang around some pieces; pure functions of the seed and time so scrubbing agrees with playing.
export interface Crumb {
  a: number;
  d: number;
  size: number;
  spin: number;
  tone: number;
}
export function crumbOf(seed: number, index: number, k: number, out: Crumb = { a: 0, d: 0, size: 0, spin: 0, tone: 0 }): Crumb {
  const rnd = mulberry32(u32(seed, index * 8 + k, 47));
  out.a = rnd() * TAU;
  out.d = 0.55 + rnd() * 0.75;
  out.size = RENDER.crumbMinPx + rnd() * (RENDER.crumbMaxPx - RENDER.crumbMinPx);
  out.spin = (rnd() - 0.5) * 2.4;
  out.tone = rnd();
  return out;
}

export interface Sprite {
  canvas: HTMLCanvasElement;
  // Half width covered by the canvas, in wheel units.
  ext: number;
  ppu: number;
}

export interface PaintOptions {
  index: number;
  seed: number;
  accent: Rgb3;
  ppu: number;
  ext: number;
  detail: "full" | "lite";
  path: (d: string) => unknown;
}

let artPaths: { tick: string; bezel: string; windings: string; coils: string; brackets: string } | null = null;
const art = () =>
  (artPaths ??= {
    tick: tickPath(),
    bezel: bezelPath(14.8, 14.2),
    windings: Array.from({ length: 12 }, (_, i) => windingPath(i)).join(""),
    coils: Array.from({ length: 12 }, (_, i) => coilPath(i)).join(""),
    brackets: [0, 1, 2, 3].map((c) => bracketPath(c)).join(""),
  });

// Paints one piece into a context that is already scaled so one unit is `ppu` pixels and the origin is the sprite's middle. Order: face, cut-out wheel artwork, oxidation, brushed streaks, etched lines and markings, fold, scorch, scratches, bevel, rough inside-metal band, rivets, crack lines, then cable stubs outside the metal.
export function paintSprite(ctx: PaintCtx, geo: ShardGeo, o: PaintOptions) {
  const rnd = mulberry32(u32(o.seed, o.index, 5));
  const r = (a: number, b: number) => a + (b - a) * rnd();
  const metal = metalOf(o.seed, o.index);
  const [hi, mid, lo] = metalColors(metal, o.accent);
  const k = 0.78 + (0.32 * (geo.shade.fill - 0.55)) / 0.85;
  const lite = o.detail === "lite";
  const ext = o.ext;
  const fillPath = o.path(geo.fill);
  const strokePath = o.path(geo.stroke);
  const long = Math.max(geo.w, geo.h);
  const thin = Math.min(geo.w, geo.h);

  ctx.save();
  ctx.clip(fillPath, "evenodd");

  // Gradient across the whole face, never a flat fill.
  const ga = r(0, TAU);
  const gx = Math.cos(ga) * Math.max(long, thin * 2) * 0.6;
  const gy = Math.sin(ga) * Math.max(long, thin * 2) * 0.6;
  const face = ctx.createLinearGradient(-gx, -gy, gx, gy);
  face.addColorStop(0, rgba(mix3(hi, [0, 0, 0], 1 - k), 1));
  face.addColorStop(0.5, rgba(mix3(mid, [0, 0, 0], 1 - k), 1));
  face.addColorStop(1, rgba(mix3(lo, [0, 0, 0], 1 - k), 1));
  ctx.fillStyle = face;
  ctx.fillRect(-ext, -ext, ext * 2, ext * 2);

  // The patch of the real wheel this piece was cut from: bezel ring, tick marks, copper windings, coil shoes and corner brackets.
  const wa = r(0, TAU);
  const wr = r(6, 14.4);
  const wrot = r(0, TAU);
  if (!lite) {
    const a = art();
    ctx.save();
    ctx.rotate(wrot);
    ctx.translate(-Math.cos(wa) * wr, -Math.sin(wa) * wr);
    ctx.lineCap = "butt";
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = rgba(lo, 0.5);
    ctx.fill(o.path(a.coils));
    ctx.lineWidth = 0.26;
    ctx.strokeStyle = rgba([226, 142, 84], 0.78);
    ctx.stroke(o.path(a.windings));
    ctx.lineWidth = 0.42;
    ctx.strokeStyle = rgba(mix3(hi, [255, 255, 255], 0.45), 0.7);
    ctx.stroke(o.path(a.bezel));
    ctx.lineWidth = 0.1;
    ctx.strokeStyle = rgba([235, 240, 255], 0.75);
    ctx.stroke(o.path(a.tick));
    ctx.lineWidth = 0.3;
    ctx.strokeStyle = rgba(mix3(hi, [255, 255, 255], 0.3), 0.6);
    ctx.stroke(o.path(a.brackets));
    ctx.restore();
  }

  // Oxidation and dirt: soft rust, verdigris and soot patches.
  if (!lite) {
    const tones: Rgb3[] = [[150, 74, 32], [64, 118, 96], [14, 10, 8]];
    const blobs = 5 + Math.floor(rnd() * 6);
    for (let b = 0; b < blobs; b++) {
      const bx = r(-geo.w / 2, geo.w / 2);
      const by = r(-geo.h / 2, geo.h / 2);
      const br = r(1.1, 3.6);
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      g.addColorStop(0, rgba(tones[Math.floor(rnd() * 3)], r(0.1, 0.26)));
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(bx - br, by - br, br * 2, br * 2);
    }
  }

  // Brushed streaks along the long axis (concentric arcs on a ring piece).
  const streaks = Math.max(10, Math.min(36, Math.round(thin * 3.2)));
  ctx.lineCap = "butt";
  if (geo.ring) {
    const [rx, ry, rr] = geo.ring;
    for (let s = 0; s < streaks; s++) {
      ctx.beginPath();
      const off = r(-1, 1) * Math.max(thin, 1.4) * 0.5;
      const a0 = r(-1.4, 0);
      ctx.arc(rx, ry, Math.max(0.2, rr + off), a0, a0 + r(0.5, 1.6));
      ctx.lineWidth = r(0.03, 0.09);
      ctx.strokeStyle = s % 2 ? `rgba(255,255,255,${r(0.05, 0.14).toFixed(3)})` : `rgba(0,0,0,${r(0.06, 0.16).toFixed(3)})`;
      ctx.stroke();
    }
  } else {
    ctx.save();
    ctx.rotate(geo.axis);
    for (let s = 0; s < streaks; s++) {
      const v = r(-1, 1) * (Math.min(geo.w, geo.h) / 2 + 1);
      const x0 = r(-0.6, 0.2) * long;
      ctx.beginPath();
      ctx.moveTo(x0, v);
      ctx.lineTo(x0 + r(0.3, 0.9) * long, v + r(-0.04, 0.04));
      ctx.lineWidth = r(0.03, 0.09);
      ctx.strokeStyle = s % 2 ? `rgba(255,255,255,${r(0.05, 0.15).toFixed(3)})` : `rgba(0,0,0,${r(0.06, 0.17).toFixed(3)})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Etched panel lines a little inside the original edges, and partial markings (an arrow, serial digits) that run off the cut edge.
  const ob = geo.orig;
  if (!lite) {
    ctx.lineWidth = 0.07;
    for (let e = 0; e + 3 < ob.length; e += 4) {
      const mx = (ob[e] + ob[e + 2]) / 2;
      const my = (ob[e + 1] + ob[e + 3]) / 2;
      const m = Math.hypot(mx, my) || 1;
      const ox = (-mx / m) * 0.75;
      const oy = (-my / m) * 0.75;
      ctx.beginPath();
      ctx.moveTo(ob[e] + ox, ob[e + 1] + oy);
      ctx.lineTo(ob[e + 2] + ox, ob[e + 3] + oy);
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ob[e] + ox + 0.07, ob[e + 1] + oy + 0.07);
      ctx.lineTo(ob[e + 2] + ox + 0.07, ob[e + 3] + oy + 0.07);
      ctx.strokeStyle = "rgba(255,255,255,0.2)";
      ctx.stroke();
    }
    if (thin > 2.4 && rnd() < 0.8) {
      ctx.save();
      ctx.translate(r(-0.3, 0.3) * geo.w, r(-0.25, 0.25) * geo.h);
      ctx.rotate(geo.axis + (rnd() < 0.25 ? Math.PI : 0));
      if (rnd() < 0.55) {
        const text = `${Math.floor(r(10, 99))}-${Math.floor(r(100, 999))}`;
        ctx.font = `${r(1.5, 2.1).toFixed(2)}px monospace`;
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillText(text, 0.06, 0.06);
        ctx.fillStyle = "rgba(255,255,255,0.32)";
        ctx.fillText(text, 0, 0);
      } else {
        ctx.beginPath();
        ctx.moveTo(-1.6, 0);
        ctx.lineTo(1.6, 0);
        ctx.moveTo(0.7, -0.8);
        ctx.lineTo(1.6, 0);
        ctx.lineTo(0.7, 0.8);
        ctx.lineWidth = 0.2;
        ctx.strokeStyle = "rgba(255,255,255,0.34)";
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // A bent piece: one half of the fold line is lighter, the other darker, with a crease.
  if (geo.fold) {
    ctx.save();
    ctx.rotate(geo.fold[0]);
    ctx.fillStyle = "rgba(255,255,255,0.15)";
    ctx.fillRect(-ext, geo.fold[1], ext * 2, ext);
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.fillRect(-ext, geo.fold[1] - ext, ext * 2, ext);
    ctx.beginPath();
    ctx.moveTo(-ext, geo.fold[1]);
    ctx.lineTo(ext, geo.fold[1]);
    ctx.lineWidth = 0.12;
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-ext, geo.fold[1] + 0.12);
    ctx.lineTo(ext, geo.fold[1] + 0.12);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.stroke();
    ctx.restore();
  }

  // Scorch: dark where it broke off, fading into the piece.
  const bk = geo.broken;
  if (bk.length >= 4) {
    let best = 0;
    let bestLen = 0;
    for (let e = 0; e + 3 < bk.length; e += 4) {
      const len = Math.hypot(bk[e + 2] - bk[e], bk[e + 3] - bk[e + 1]);
      if (len > bestLen) {
        bestLen = len;
        best = e;
      }
    }
    const mx = (bk[best] + bk[best + 2]) / 2;
    const my = (bk[best + 1] + bk[best + 3]) / 2;
    const m = Math.hypot(mx, my) || 1;
    const dist = Math.max(2.5, thin * 0.8);
    const g = ctx.createLinearGradient(mx, my, mx - (mx / m) * dist, my - (my / m) * dist);
    g.addColorStop(0, "rgba(10,5,2,0.66)");
    g.addColorStop(0.55, "rgba(10,5,2,0.2)");
    g.addColorStop(1, "rgba(10,5,2,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-ext, -ext, ext * 2, ext * 2);
  }

  // Fine scratches.
  if (!lite) {
    const scratches = 5 + Math.floor(rnd() * 8);
    for (let s = 0; s < scratches; s++) {
      const sx = r(-geo.w / 2, geo.w / 2);
      const sy = r(-geo.h / 2, geo.h / 2);
      const a = geo.axis + r(-0.7, 0.7);
      const L = r(0.8, 4);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a) * L, sy + Math.sin(a) * L);
      ctx.lineWidth = r(0.04, 0.09);
      ctx.strokeStyle = `rgba(255,255,255,${r(0.06, 0.2).toFixed(3)})`;
      ctx.stroke();
      if (rnd() < 0.5) {
        ctx.beginPath();
        ctx.moveTo(sx + 0.06, sy + 0.06);
        ctx.lineTo(sx + Math.cos(a) * L + 0.06, sy + Math.sin(a) * L + 0.06);
        ctx.strokeStyle = "rgba(0,0,0,0.25)";
        ctx.stroke();
      }
    }
  }

  // Inner bevel on every broken edge: a highlight where the edge faces the light, a shadow where it faces away. The line is twice as wide as the bevel because the clip removes the outer half.
  const ed = geo.edges;
  ctx.lineCap = "round";
  for (let e = 0; e + 5 < ed.length; e += 6) {
    const s = ed[e + 4] * -0.6 + ed[e + 5] * -0.8;
    ctx.beginPath();
    ctx.moveTo(ed[e], ed[e + 1]);
    ctx.lineTo(ed[e + 2], ed[e + 3]);
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = s > 0 ? `rgba(255,255,255,${(0.14 + 0.5 * s).toFixed(3)})` : `rgba(0,0,0,${(0.22 + 0.4 * -s).toFixed(3)})`;
    ctx.stroke();
  }

  // Broken edges show a rough, lighter band of bare metal.
  for (let e = 0; e + 3 < bk.length; e += 4) {
    ctx.beginPath();
    ctx.moveTo(bk[e], bk[e + 1]);
    ctx.lineTo(bk[e + 2], bk[e + 3]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = rgba(mix3([214, 208, 198], hi, 0.25), 0.4);
    ctx.setLineDash([r(0.5, 1.2), r(0.15, 0.4)]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Rivets along the original, unbroken edges.
  let rivets = 0;
  ctx.lineCap = "butt";
  for (let e = 0; e + 3 < ob.length && rivets < 16; e += 4) {
    const dx = ob[e + 2] - ob[e];
    const dy = ob[e + 3] - ob[e + 1];
    const len = Math.hypot(dx, dy);
    if (len < 3.2) continue;
    const mx = (ob[e] + ob[e + 2]) / 2;
    const my = (ob[e + 1] + ob[e + 3]) / 2;
    const m = Math.hypot(mx, my) || 1;
    const inset = 0.95;
    const n = Math.min(6, Math.floor((len - 1.2) / 2.4));
    for (let q = 0; q <= n && rivets < 16; q++) {
      const u = n ? 0.5 + (q / n - 0.5) * ((len - 1.6) / len) : 0.5;
      const rx = ob[e] + dx * u - (mx / m) * inset;
      const ry = ob[e + 1] + dy * u - (my / m) * inset;
      ctx.beginPath();
      ctx.arc(rx, ry, 0.36, 0, TAU);
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx - 0.03, ry - 0.04, 0.26, 0, TAU);
      ctx.fillStyle = rgba(mix3(hi, [255, 255, 255], 0.35), 0.9);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx - 0.1, ry - 0.11, 0.08, 0, TAU);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fill();
      rivets++;
    }
  }

  if (!lite) paintExtras(ctx, geo, o, metal, hi, mid, lo);

  // Cracks and the outline, dark with a thin light twin so they read as cuts.
  ctx.lineWidth = 0.11;
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.stroke(strokePath);
  ctx.restore();

  // Cable stubs hang outside the metal.
  const wi = geo.wires;
  if (wi.length >= 6) {
    const tint: Rgb3[] = [[200, 110, 70], [60, 90, 170], [190, 60, 70], [150, 150, 160]];
    ctx.lineCap = "round";
    for (let e = 0; e + 5 < wi.length; e += 6) {
      const c = tint[Math.floor(r(0, 4))];
      ctx.beginPath();
      ctx.moveTo(wi[e], wi[e + 1]);
      ctx.quadraticCurveTo(wi[e + 2], wi[e + 3], wi[e + 4], wi[e + 5]);
      ctx.lineWidth = 0.34;
      ctx.strokeStyle = "rgba(0,0,0,0.65)";
      ctx.stroke();
      ctx.lineWidth = 0.22;
      ctx.strokeStyle = rgba(c, 0.95);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(wi[e + 4], wi[e + 5], 0.2, 0, TAU);
      ctx.fillStyle = "rgba(236,200,150,0.95)";
      ctx.fill();
    }
  }
}

// Extra surface and edge detail from its own random stream (so adding to it never changes the pieces painted above): pitting, fine grit, chipped paint, weld bead, screw head, warning stripes, oil streak, ceramic crazing, and burrs, chips and hairline cracks along the broken edges.
function paintExtras(ctx: PaintCtx, geo: ShardGeo, o: PaintOptions, metal: number, hi: Rgb3, mid: Rgb3, lo: Rgb3) {
  const rnd = mulberry32(u32(o.seed, o.index, 71));
  const r = (a: number, b: number) => a + (b - a) * rnd();
  const w = geo.w;
  const h = geo.h;
  const thin = Math.min(w, h);
  const ceramic = metal === 5;
  const dot = (x: number, y: number, rad: number, c: string) => {
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, TAU);
    ctx.fillStyle = c;
    ctx.fill();
  };

  // Fine grit so no area is a flat colour field.
  const grit = Math.min(90, Math.round(w * h * 0.5));
  for (let k = 0; k < grit; k++) dot(r(-w / 2, w / 2), r(-h / 2, h / 2), r(0.04, 0.1), rnd() < 0.5 ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.16)");

  // Cast-iron pitting: small dark pits with a bright lower lip.
  if (!ceramic && rnd() < 0.55) {
    const pits = 10 + Math.floor(rnd() * 20);
    for (let k = 0; k < pits; k++) {
      const x = r(-w / 2, w / 2);
      const y = r(-h / 2, h / 2);
      const pr = r(0.07, 0.2);
      dot(x, y, pr, "rgba(0,0,0,0.55)");
      dot(x + 0.03, y + pr * 0.7, pr * 0.55, "rgba(255,255,255,0.16)");
    }
  }

  // Painted skin with chips: a coat over the face, then lighter bare-metal chips with a dark rim.
  if (metal !== 4 && rnd() < 0.34) {
    const paint = metal === 5 ? ([60, 70, 110] as Rgb3) : metal === 3 ? mix3(hi, lo, 0.4) : ([34, 48, 96] as Rgb3);
    ctx.fillStyle = rgba(paint, 0.38);
    ctx.fillRect(-w, -h, w * 2, h * 2);
    const chips = 5 + Math.floor(rnd() * 8);
    for (let k = 0; k < chips; k++) {
      const cx = r(-w / 2, w / 2);
      const cy = r(-h / 2, h / 2);
      const n = 5 + Math.floor(rnd() * 3);
      const base = r(0.25, 0.8);
      ctx.beginPath();
      for (let q = 0; q < n; q++) {
        const a = (q / n) * TAU + r(-0.3, 0.3);
        const rad = base * r(0.5, 1.2);
        if (q === 0) ctx.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        else ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      }
      ctx.fillStyle = rgba(mix3(hi, [255, 255, 255], 0.3), 0.85);
      ctx.fill();
      ctx.lineWidth = 0.06;
      ctx.strokeStyle = "rgba(0,0,0,0.5)";
      ctx.stroke();
    }
  }

  // Weld bead: a row of overlapping beads along a line.
  if (thin > 3 && rnd() < 0.14) {
    const a = geo.axis + r(-0.3, 0.3);
    const x0 = r(-0.3, 0.1) * w;
    const y0 = r(-0.25, 0.25) * h;
    const n = 8 + Math.floor(rnd() * 8);
    const step = r(0.45, 0.6);
    for (let k = 0; k < n; k++) {
      const x = x0 + Math.cos(a) * k * step;
      const y = y0 + Math.sin(a) * k * step;
      dot(x, y, 0.3, "rgba(0,0,0,0.35)");
      dot(x - 0.03, y - 0.04, 0.24, rgba(mix3(hi, [255, 255, 255], 0.25), 0.7));
    }
  }

  // Screw head with a slot.
  if (thin > 3.4 && rnd() < 0.16) {
    const x = r(-0.3, 0.3) * w;
    const y = r(-0.3, 0.3) * h;
    dot(x, y, 0.62, "rgba(0,0,0,0.5)");
    dot(x - 0.04, y - 0.05, 0.5, rgba(mix3(hi, [255, 255, 255], 0.3), 0.9));
    const a = r(0, Math.PI);
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * 0.42, y - Math.sin(a) * 0.42);
    ctx.lineTo(x + Math.cos(a) * 0.42, y + Math.sin(a) * 0.42);
    ctx.lineWidth = 0.12;
    ctx.strokeStyle = "rgba(0,0,0,0.75)";
    ctx.stroke();
  }

  // Warning stripes in a band across the piece.
  if (thin > 3.6 && rnd() < 0.08) {
    ctx.save();
    ctx.rotate(geo.axis);
    const bandH = Math.min(thin * 0.34, 2.2);
    const by = r(-0.2, 0.2) * thin;
    ctx.beginPath();
    ctx.moveTo(-w, by - bandH / 2);
    ctx.lineTo(w, by - bandH / 2);
    ctx.lineTo(w, by + bandH / 2);
    ctx.lineTo(-w, by + bandH / 2);
    ctx.fillStyle = "rgba(222,176,40,0.7)";
    ctx.fill();
    ctx.lineWidth = bandH * 0.45;
    ctx.strokeStyle = "rgba(14,12,10,0.8)";
    for (let x = -w; x < w; x += bandH * 1.1) {
      ctx.beginPath();
      ctx.moveTo(x, by + bandH / 2);
      ctx.lineTo(x + bandH * 0.7, by - bandH / 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Oil streak running down from a point.
  if (!ceramic && rnd() < 0.18) {
    const x = r(-0.4, 0.4) * w;
    const y = r(-0.4, 0) * h;
    const g = ctx.createLinearGradient(x, y, x + r(-0.4, 0.4), y + r(2.5, 6));
    g.addColorStop(0, "rgba(6,4,2,0.42)");
    g.addColorStop(1, "rgba(6,4,2,0)");
    ctx.strokeStyle = g;
    ctx.lineWidth = r(0.25, 0.6);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + r(-0.4, 0.4), y + r(2.5, 6));
    ctx.stroke();
  }

  // Fine craze lines across glazed ceramic.
  if (ceramic) {
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = "rgba(60,52,44,0.5)";
    const n = 10 + Math.floor(rnd() * 8);
    for (let k = 0; k < n; k++) {
      let x = r(-w / 2, w / 2);
      let y = r(-h / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let q = 0; q < 3; q++) {
        x += r(-1.4, 1.4);
        y += r(-1.4, 1.4);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // Along the broken edges: burrs that stand off the cut, chips bitten out of it, and short hairline cracks running inward.
  const bk = geo.broken;
  ctx.lineCap = "round";
  for (let e = 0; e + 3 < bk.length; e += 4) {
    const dx = bk[e + 2] - bk[e];
    const dy = bk[e + 3] - bk[e + 1];
    const len = Math.hypot(dx, dy);
    if (len < 1.6) continue;
    const ux = dx / len;
    const uy = dy / len;
    // Inward direction (towards the piece middle, which is the origin).
    const mx = (bk[e] + bk[e + 2]) / 2;
    const my = (bk[e + 1] + bk[e + 3]) / 2;
    let nx = uy;
    let ny = -ux;
    if (nx * mx + ny * my > 0) {
      nx = -nx;
      ny = -ny;
    }
    const burrs = Math.min(5, 1 + Math.floor(len / 3));
    for (let k = 0; k < burrs; k++) {
      const u = r(0.08, 0.92) * len;
      const px = bk[e] + ux * u;
      const py = bk[e + 1] + uy * u;
      const L = r(0.25, 0.7);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + nx * L + ux * r(-0.2, 0.2), py + ny * L + uy * r(-0.2, 0.2));
      ctx.lineWidth = 0.07;
      ctx.strokeStyle = "rgba(255,246,230,0.55)";
      ctx.stroke();
    }
    if (rnd() < 0.5) {
      const u = r(0.15, 0.85) * len;
      const px = bk[e] + ux * u;
      const py = bk[e + 1] + uy * u;
      const wd = r(0.25, 0.6);
      ctx.beginPath();
      ctx.moveTo(px - ux * wd, py - uy * wd);
      ctx.lineTo(px + nx * r(0.3, 0.7), py + ny * r(0.3, 0.7));
      ctx.lineTo(px + ux * wd, py + uy * wd);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fill();
    }
    if (rnd() < 0.42) {
      const u = r(0.1, 0.9) * len;
      const px = bk[e] + ux * u;
      const py = bk[e + 1] + uy * u;
      const L = r(0.8, 2);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + nx * L * 0.5 + ux * r(-0.3, 0.3), py + ny * L * 0.5 + uy * r(-0.3, 0.3));
      ctx.lineTo(px + nx * L + ux * r(-0.5, 0.5), py + ny * L + uy * r(-0.5, 0.5));
      ctx.lineWidth = 0.06;
      ctx.strokeStyle = "rgba(0,0,0,0.65)";
      ctx.stroke();
    }
  }
  void mid;
}

// Sprite pixels per wheel unit: sharper for the big pieces, capped so no sprite passes `maxPx`.
export function ppuFor(ext: number, big: number, detail: "full" | "lite"): number {
  const base = detail === "lite" ? RENDER.ppuLite : big > 1.5 ? RENDER.ppuBig : RENDER.ppuBase;
  return Math.max(2.5, Math.min(base, RENDER.spriteMaxPx / (2 * ext)));
}

export interface Bank {
  get(geo: ShardGeo, index: number, seed: number, big: number, detail: "full" | "lite"): Sprite;
  // Forget the violet pieces (they depend on the accent) or everything.
  setAccent(accent: Rgb3): void;
  clear(): void;
  size(): number;
}

// Sprites made once and kept, keyed by piece and look; the violet ones remade when the accent changes.
export function createBank(makeCanvas: (w: number, h: number) => HTMLCanvasElement, makePath: (d: string) => unknown, accent: Rgb3): Bank {
  const cache = new Map<string, Sprite>();
  let acc = accent;
  const accKey = () => acc.map((v) => Math.round(v)).join(",");
  return {
    get(geo, index, seed, big, detail) {
      const violet = metalOf(seed, index) === 3;
      const key = `${seed}:${index}:${geo.form}:${Math.round(big * 10)}:${detail}:${violet ? accKey() : ""}`;
      const hit = cache.get(key);
      if (hit) return hit;
      const ext0 = geo.extent + 0.7;
      const ppu = ppuFor(ext0, big, detail);
      const px = Math.max(8, Math.ceil(ext0 * 2 * ppu));
      const ext = px / (2 * ppu);
      const canvas = makeCanvas(px, px);
      const ctx = canvas.getContext("2d") as unknown as PaintCtx | null;
      const sprite: Sprite = { canvas, ext, ppu };
      if (ctx) {
        ctx.setTransform(ppu, 0, 0, ppu, px / 2, px / 2);
        paintSprite(ctx, geo, { index, seed, accent: acc, ppu, ext, detail, path: makePath });
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      cache.set(key, sprite);
      return sprite;
    },
    setAccent(next) {
      acc = next;
      // Stale violet sprites are simply never asked for again with the old key; drop them to free memory.
      for (const key of cache.keys()) if (!key.endsWith(":") && !key.endsWith(`:${accKey()}`)) cache.delete(key);
    },
    clear() {
      for (const s of cache.values()) {
        s.canvas.width = 0;
        s.canvas.height = 0;
      }
      cache.clear();
    },
    size: () => cache.size,
  };
}

export { FORM };
