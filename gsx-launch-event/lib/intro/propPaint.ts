import { metalColors, mix3, rgba, type PaintCtx, type Rgb3 } from "./shardSprite";

// Painters for the mechanical props (see props.ts for the table, the seeds and the motion). Every painter draws into a sprite of radius `R` sprite units around (0, 0) and is called once per prop; nothing here runs per frame.

export const TAU = Math.PI * 2;

export interface PropPaintOptions {
  type: number;
  index: number;
  seed: number;
  accent: Rgb3;
  ppu: number;
  ext: number;
  detail: "full" | "lite";
  // Radius that holds every point of the drawing, in sprite units.
  R: number;
  // Metal id (see shardSprite METALS) and a 0..1 number that picks the variant (tooth count, slot angle, broken tip).
  metal: number;
  variant: number;
}

// Same call shape as paintSprite's context, so the recording stand-in the sprite tests use can test every painter.
export type PropPainter = (ctx: PaintCtx, o: PropPaintOptions) => void;

type Pt = readonly number[];

export function hexPts(R: number, rot: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < 6; i++) out.push(Math.cos(rot + (i * TAU) / 6) * R, Math.sin(rot + (i * TAU) / 6) * R);
  return out;
}

export function poly(ctx: PaintCtx, pts: Pt) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.lineTo(pts[0], pts[1]);
}
export function disc(ctx: PaintCtx, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}
export function ring(ctx: PaintCtx, x: number, y: number, ro: number, ri: number) {
  ctx.beginPath();
  ctx.arc(x, y, ro, 0, TAU);
  ctx.moveTo(x + ri, y);
  ctx.arc(x, y, ri, 0, TAU);
}
export function line(ctx: PaintCtx, x0: number, y0: number, x1: number, y1: number) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
}

export interface Cols {
  hi: Rgb3;
  mid: Rgb3;
  lo: Rgb3;
}
// Anodised aluminium (item 511): blue, gold and red, as metal ids 6, 7 and 8. Props only; shardSprite's METALS, metalOf and METAL_COUNT stay as they were, so no shard changes colour.
export const ANODISED: readonly (readonly Rgb3[])[] = [
  [[120, 176, 255], [52, 98, 190], [22, 40, 96]],
  [[255, 220, 120], [190, 146, 52], [102, 74, 24]],
  [[255, 126, 116], [188, 56, 58], [92, 24, 32]],
];
export const ANODISED_FIRST = 6;
export function propMetalColors(metal: number, accent: Rgb3): Rgb3[] {
  if (metal >= ANODISED_FIRST) return [...ANODISED[Math.min(ANODISED.length - 1, metal - ANODISED_FIRST)]];
  return metalColors(metal, accent);
}
export const colsOf = (o: PropPaintOptions): Cols => {
  const [hi, mid, lo] = propMetalColors(o.metal, o.accent);
  return { hi, mid, lo };
};
// A gradient across the drawing: lit one side, shaded the other, so it is never a flat fill.
export function brushed(ctx: PaintCtx, c: Cols, R: number, angle: number) {
  const gx = Math.cos(angle) * R;
  const gy = Math.sin(angle) * R;
  const g = ctx.createLinearGradient(-gx, -gy, gx, gy);
  g.addColorStop(0, rgba(c.hi, 1));
  g.addColorStop(0.5, rgba(c.mid, 1));
  g.addColorStop(1, rgba(c.lo, 1));
  return g;
}
// Sphere shading (item 506): a radial gradient with its highlight off centre, then a thin warm rim light on the shadow side so a ball reads round against the dark.
export function sphereBall(ctx: PaintCtx, c: Cols, x: number, y: number, r: number, full: boolean) {
  disc(ctx, x, y, r);
  ctx.fillStyle = sphereFill(ctx, c, x, y, r);
  ctx.fill();
  if (full) {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.88, 0.2, 1.5);
    stroked(ctx, rgba(mix3(c.hi, [255, 190, 140], 0.5), 0.35), Math.max(0.03, r * 0.08));
  }
  disc(ctx, x - r * 0.36, y - r * 0.4, r * 0.15);
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.fill();
}

// Cylinder shading (item 505): across the width, dark at both edges, bright a third of the way in, a soft second bounce at the far edge.
export function cylinderGrad(ctx: PaintCtx, c: Cols, y0: number, y1: number) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, rgba(c.lo, 1));
  g.addColorStop(0.28, rgba(c.hi, 1));
  g.addColorStop(0.42, rgba(mix3(c.hi, [255, 255, 255], 0.35), 1));
  g.addColorStop(0.75, rgba(c.mid, 1));
  g.addColorStop(0.92, rgba(mix3(c.mid, c.hi, 0.35), 1));
  g.addColorStop(1, rgba(c.lo, 1));
  return g;
}

// Circular brushed streaks (item 507): thin concentric arcs of alternating light and dark between two radii, the way a turned face looks.
export function circularBrush(ctx: PaintCtx, c: Cols, r0: number, r1: number, n: number) {
  ctx.save();
  ctx.lineCap = "butt";
  for (let k = 0; k < n; k++) {
    const r = r0 + ((k + 0.5) / n) * (r1 - r0);
    const a0 = (k * 1.7) % TAU;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a0 + 2.2 + (k % 3) * 0.6);
    stroked(ctx, k % 2 ? rgba(c.lo, 0.2) : SHINE(c, 0.16), 0.035);
  }
  ctx.restore();
}

// Lathe grooves (item 508): short cuts across a shaft or flange, evenly spaced.
export function latheGrooves(ctx: PaintCtx, c: Cols, x0: number, x1: number, h: number, n: number) {
  ctx.save();
  ctx.lineCap = "butt";
  for (let k = 0; k < n; k++) {
    const x = x0 + ((k + 0.5) / n) * (x1 - x0);
    line(ctx, x, -h, x, h);
    stroked(ctx, rgba(c.lo, 0.55), 0.04);
    line(ctx, x + 0.06, -h, x + 0.06, h);
    stroked(ctx, SHINE(c, 0.22), 0.03);
  }
  ctx.restore();
}

// Baked ambient occlusion (item 504): a soft dark stroke laid along a crevice (thread root, tooth base, head-to-shank joint), wide and faint under narrow and darker.
export function aoLine(ctx: PaintCtx, x0: number, y0: number, x1: number, y1: number, w: number) {
  line(ctx, x0, y0, x1, y1);
  stroked(ctx, "rgba(0, 0, 0, 0.16)", w);
  line(ctx, x0, y0, x1, y1);
  stroked(ctx, "rgba(0, 0, 0, 0.3)", w * 0.45);
}
export function aoArc(ctx: PaintCtx, r: number, a0: number, a1: number, w: number) {
  ctx.beginPath();
  ctx.arc(0, 0, r, a0, a1);
  stroked(ctx, "rgba(0, 0, 0, 0.16)", w);
  ctx.beginPath();
  ctx.arc(0, 0, r, a0, a1);
  stroked(ctx, "rgba(0, 0, 0, 0.3)", w * 0.45);
}

export function sphereFill(ctx: PaintCtx, c: Cols, x: number, y: number, r: number) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r);
  g.addColorStop(0, rgba(mix3(c.hi, [255, 255, 255], 0.55), 1));
  g.addColorStop(0.45, rgba(c.hi, 1));
  g.addColorStop(0.8, rgba(c.mid, 1));
  g.addColorStop(1, rgba(c.lo, 1));
  return g;
}
export const EDGE = (c: Cols) => rgba(mix3(c.lo, [0, 0, 0], 0.5), 0.95);
export const SHINE = (c: Cols, a: number) => rgba(mix3(c.hi, [255, 255, 255], 0.6), a);
export const HOLE = "rgba(5, 6, 12, 0.92)";

export function stroked(ctx: PaintCtx, color: string, w: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

export function hexNut(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const rot = o.variant * 0.5;
  ctx.save();
  poly(ctx, hexPts(R, rot));
  ctx.fillStyle = brushed(ctx, c, R, o.variant * TAU);
  ctx.fill();
  ctx.lineCap = "butt";
  stroked(ctx, EDGE(c), 0.18);
  if (o.detail === "full") {
    // Chamfer: a lit ring just inside the flats and a thin bevel line round the corners.
    disc(ctx, 0, 0, R * 0.84);
    stroked(ctx, SHINE(c, 0.45), 0.1);
    poly(ctx, hexPts(R * 0.9, rot));
    stroked(ctx, SHINE(c, 0.3), 0.08);
  }
  disc(ctx, 0, 0, R * 0.46);
  ctx.fillStyle = HOLE;
  ctx.fill();
  stroked(ctx, SHINE(c, 0.8), 0.14);
  if (o.detail === "full") {
    // Thread: two dark rings inside the bore.
    disc(ctx, 0, 0, R * 0.36);
    stroked(ctx, rgba(c.hi, 0.55), 0.07);
    disc(ctx, 0, 0, R * 0.28);
    stroked(ctx, rgba(c.mid, 0.5), 0.07);
  }
  ctx.restore();
}

export function castleNut(ctx: PaintCtx, o: PropPaintOptions) {
  hexNut(ctx, o);
  const { R } = o;
  const c = colsOf(o);
  ctx.save();
  ctx.lineCap = "butt";
  for (let k = 0; k < 6; k++) {
    const a = (k * TAU) / 6 + o.variant * 0.5 + TAU / 12;
    line(ctx, Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86);
    stroked(ctx, HOLE, R * 0.17);
  }
  disc(ctx, 0, 0, R * 0.5);
  stroked(ctx, SHINE(c, 0.5), 0.08);
  ctx.restore();
}

export function hexBolt(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const hh = R * 0.3;
  const sh = R * 0.15;
  const broken = o.variant > 0.65;
  ctx.save();
  ctx.lineCap = "butt";
  const g = ctx.createLinearGradient(0, -hh, 0, hh);
  g.addColorStop(0, rgba(c.hi, 1));
  g.addColorStop(0.35, rgba(c.mid, 1));
  g.addColorStop(1, rgba(c.lo, 1));
  // Head: a hexagon seen from the side is a block with two faint divides.
  poly(ctx, [-R * 0.95, -hh, -R * 0.55, -hh, -R * 0.55, hh, -R * 0.95, hh]);
  ctx.fillStyle = g;
  ctx.fill();
  stroked(ctx, EDGE(c), 0.16);
  if (o.detail === "full") {
    line(ctx, -R * 0.95, -hh / 3, -R * 0.55, -hh / 3);
    stroked(ctx, rgba(c.lo, 0.8), 0.07);
    line(ctx, -R * 0.95, hh / 3, -R * 0.55, hh / 3);
    stroked(ctx, rgba(c.lo, 0.8), 0.07);
  }
  const g2 = cylinderGrad(ctx, c, -sh, sh);
  const tip = broken
    ? [R * 0.38, -sh, R * 0.5, -sh * 0.2, R * 0.43, sh * 0.5, R * 0.55, sh * 0.3, R * 0.4, sh]
    : [R * 0.85, -sh, R * 0.95, -sh * 0.5, R * 0.95, sh * 0.5, R * 0.85, sh];
  poly(ctx, [-R * 0.55, -sh, ...tip, -R * 0.55, sh]);
  ctx.fillStyle = g2;
  ctx.fill();
  stroked(ctx, EDGE(c), 0.14);
  // Thread: slanted dark lines with a light one beside each.
  const end = broken ? R * 0.34 : R * 0.82;
  for (let x = -R * 0.45; x < end; x += R * 0.13) {
    line(ctx, x, -sh, x + R * 0.06, sh);
    stroked(ctx, rgba(c.lo, 0.75), 0.09);
    if (o.detail === "full") {
      line(ctx, x + R * 0.03, -sh, x + R * 0.09, sh);
      stroked(ctx, SHINE(c, 0.35), 0.05);
    }
  }
  if (o.detail === "full") {
    line(ctx, -R * 0.92, -hh + 0.1, -R * 0.58, -hh + 0.1);
    stroked(ctx, SHINE(c, 0.6), 0.08);
    // Occlusion where the shank meets the head, and lathe grooves on the head's flange.
    aoLine(ctx, -R * 0.52, -sh, -R * 0.52, sh, R * 0.06);
    latheGrooves(ctx, c, -R * 0.93, -R * 0.6, hh * 0.9, 3);
  }
  ctx.restore();
}

// The round domed head both screws share: sphere shading and an edge line. Returns the angle its slot or cross is turned to.
function screwHead(ctx: PaintCtx, o: PropPaintOptions, c: ReturnType<typeof colsOf>) {
  const { R } = o;
  ctx.save();
  disc(ctx, 0, 0, R);
  ctx.fillStyle = sphereFill(ctx, c, 0, 0, R * 1.15);
  ctx.fill();
  stroked(ctx, EDGE(c), 0.16);
  return o.variant * TAU;
}

export function phillipsScrew(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const a = screwHead(ctx, o, c);
  ctx.lineCap = "butt";
  for (let k = 0; k < 2; k++) {
    const b = a + (k * Math.PI) / 2;
    line(ctx, -Math.cos(b) * R * 0.62, -Math.sin(b) * R * 0.62, Math.cos(b) * R * 0.62, Math.sin(b) * R * 0.62);
    stroked(ctx, HOLE, R * 0.2);
  }
  if (o.detail === "full") {
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.86, -2.7, -1.5);
    stroked(ctx, SHINE(c, 0.55), 0.12);
  }
  ctx.restore();
}

export function slottedScrew(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const a = screwHead(ctx, o, c);
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  ctx.lineCap = "butt";
  line(ctx, -ux * R * 0.9, -uy * R * 0.9, ux * R * 0.9, uy * R * 0.9);
  stroked(ctx, HOLE, R * 0.22);
  if (o.detail === "full") {
    line(ctx, -ux * R * 0.9 - uy * R * 0.14, -uy * R * 0.9 + ux * R * 0.14, ux * R * 0.9 - uy * R * 0.14, uy * R * 0.9 + ux * R * 0.14);
    stroked(ctx, SHINE(c, 0.5), 0.07);
  }
  ctx.restore();
}

export function flatWasher(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  ctx.save();
  ring(ctx, 0, 0, R, R * 0.5);
  ctx.fillStyle = brushed(ctx, c, R, o.variant * TAU);
  ctx.fill("evenodd");
  disc(ctx, 0, 0, R);
  stroked(ctx, EDGE(c), 0.16);
  disc(ctx, 0, 0, R * 0.5);
  stroked(ctx, EDGE(c), 0.14);
  if (o.detail === "full") {
    circularBrush(ctx, c, R * 0.55, R * 0.95, 5);
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.9, -2.9, -1.3);
    stroked(ctx, SHINE(c, 0.55), 0.12);
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.55, 0.3, 1.9);
    stroked(ctx, SHINE(c, 0.35), 0.08);
  }
  ctx.restore();
}

export function splitWasher(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const gap = 0.32;
  const a0 = o.variant * TAU;
  ctx.save();
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.78, a0 + gap, a0 + TAU - gap);
  ctx.strokeStyle = EDGE(c);
  ctx.lineWidth = R * 0.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.78, a0 + gap, a0 + TAU - gap);
  ctx.strokeStyle = brushed(ctx, c, R, a0);
  ctx.lineWidth = R * 0.32;
  ctx.stroke();
  if (o.detail === "full") {
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.88, a0 + gap + 0.1, a0 + TAU * 0.4);
    stroked(ctx, SHINE(c, 0.5), 0.1);
  }
  // The cut: two end faces, one lifted.
  for (const s of [a0 + gap, a0 - gap]) {
    line(ctx, Math.cos(s) * R * 0.6, Math.sin(s) * R * 0.6, Math.cos(s) * R * 0.96, Math.sin(s) * R * 0.96);
    stroked(ctx, SHINE(c, 0.7), 0.1);
  }
  ctx.restore();
}

// Outline of a gear: trapezoid teeth on a root circle; `missing` teeth from `from` on are sheared down to the root.
export function gearPts(R: number, teeth: number, root: number, from: number, missing: number): number[] {
  const out: number[] = [];
  const pitch = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const th = i * pitch;
    const sheared = missing > 0 && (i - from + teeth) % teeth < missing;
    out.push(Math.cos(th - 0.5 * pitch) * R * root, Math.sin(th - 0.5 * pitch) * R * root);
    if (!sheared) {
      out.push(Math.cos(th - 0.2 * pitch) * R, Math.sin(th - 0.2 * pitch) * R);
      out.push(Math.cos(th + 0.2 * pitch) * R, Math.sin(th + 0.2 * pitch) * R);
    }
    out.push(Math.cos(th + 0.5 * pitch) * R * root, Math.sin(th + 0.5 * pitch) * R * root);
  }
  return out;
}

export function gearBody(ctx: PaintCtx, o: PropPaintOptions, teeth: number, from: number, missing: number) {
  const { R } = o;
  const c = colsOf(o);
  const root = 0.8;
  ctx.save();
  poly(ctx, gearPts(R, teeth, root, from, missing));
  ctx.fillStyle = brushed(ctx, c, R, o.variant * TAU);
  ctx.fill();
  ctx.lineCap = "butt";
  stroked(ctx, EDGE(c), 0.16);
  // Rim ring, hub and bore; lightening holes in the web.
  disc(ctx, 0, 0, R * 0.7);
  stroked(ctx, rgba(c.lo, 0.7), 0.1);
  if (o.detail === "full") {
    // Turned face: concentric streaks, and shade at the tooth bases.
    circularBrush(ctx, c, R * 0.3, R * 0.78, 9);
    aoArc(ctx, R * root * 0.97, 0, TAU, R * 0.07);
    const holes = 5;
    for (let k = 0; k < holes; k++) {
      const a = (k / holes) * TAU + o.variant;
      disc(ctx, Math.cos(a) * R * 0.46, Math.sin(a) * R * 0.46, R * 0.1);
      ctx.fillStyle = HOLE;
      ctx.fill();
    }
    disc(ctx, 0, 0, R * 0.7);
    stroked(ctx, SHINE(c, 0.25), 0.05);
  }
  disc(ctx, 0, 0, R * 0.26);
  ctx.fillStyle = rgba(c.mid, 1);
  ctx.fill();
  stroked(ctx, SHINE(c, 0.6), 0.1);
  disc(ctx, 0, 0, R * 0.12);
  ctx.fillStyle = HOLE;
  ctx.fill();
  ctx.restore();
  return c;
}

export function spurGear(ctx: PaintCtx, o: PropPaintOptions) {
  gearBody(ctx, o, 12 + Math.floor(o.variant * 7), 0, 0);
}

export function shearedGear(ctx: PaintCtx, o: PropPaintOptions) {
  const teeth = 14 + Math.floor(o.variant * 5);
  const missing = 3 + Math.floor(o.variant * 3);
  const from = Math.floor(o.variant * 50) % teeth;
  const c = gearBody(ctx, o, teeth, from, missing);
  // A bright torn edge where the teeth went.
  const pitch = TAU / teeth;
  const a0 = from * pitch - 0.5 * pitch;
  const a1 = (from + missing) * pitch - 0.5 * pitch;
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, o.R * 0.8, a0, a1);
  stroked(ctx, SHINE(c, 0.8), 0.14);
  line(ctx, Math.cos(a0) * o.R * 0.8, Math.sin(a0) * o.R * 0.8, Math.cos(a0) * o.R * 0.96, Math.sin(a0) * o.R * 0.96);
  stroked(ctx, rgba([255, 150, 70], 0.7), 0.1);
  ctx.restore();
}

export function ratchetWheel(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const teeth = 12 + Math.floor(o.variant * 5);
  const step = TAU / teeth;
  const pts: number[] = [];
  for (let i = 0; i < teeth; i++) {
    const th = i * step;
    pts.push(Math.cos(th) * R, Math.sin(th) * R);
    pts.push(Math.cos(th + step * 0.9) * R * 0.78, Math.sin(th + step * 0.9) * R * 0.78);
    pts.push(Math.cos(th + step) * R * 0.78, Math.sin(th + step) * R * 0.78);
  }
  ctx.save();
  poly(ctx, pts);
  ctx.fillStyle = brushed(ctx, c, R, o.variant * TAU);
  ctx.fill();
  ctx.lineCap = "butt";
  stroked(ctx, EDGE(c), 0.16);
  disc(ctx, 0, 0, R * 0.6);
  stroked(ctx, rgba(c.lo, 0.7), 0.1);
  disc(ctx, 0, 0, R * 0.22);
  ctx.fillStyle = HOLE;
  ctx.fill();
  stroked(ctx, SHINE(c, 0.6), 0.1);
  ctx.restore();
}

export function ballBearing(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  ctx.save();
  ring(ctx, 0, 0, R, R * 0.72);
  ctx.fillStyle = brushed(ctx, c, R, o.variant * TAU);
  ctx.fill("evenodd");
  ring(ctx, 0, 0, R * 0.52, R * 0.26);
  ctx.fillStyle = brushed(ctx, c, R * 0.6, o.variant * TAU + 1);
  ctx.fill("evenodd");
  for (const r of [R, R * 0.72, R * 0.52, R * 0.26]) {
    disc(ctx, 0, 0, r);
    stroked(ctx, EDGE(c), 0.13);
  }
  const balls = o.detail === "full" ? 8 : 6;
  for (let k = 0; k < balls; k++) {
    const a = (k / balls) * TAU + o.variant;
    const bx = Math.cos(a) * R * 0.62;
    const by = Math.sin(a) * R * 0.62;
    sphereBall(ctx, c, bx, by, R * 0.125, false);
  }
  if (o.detail === "full") circularBrush(ctx, c, R * 0.76, R * 0.98, 4);
  if (o.detail === "full") {
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.93, -2.8, -1.4);
    stroked(ctx, SHINE(c, 0.5), 0.1);
  }
  ctx.restore();
}

export function looseBall(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  ctx.save();
  sphereBall(ctx, c, 0, 0, R, o.detail === "full");
  disc(ctx, 0, 0, R);
  stroked(ctx, EDGE(c), 0.12);
  ctx.restore();
}

// A coil seen from the side: each turn a slanted dark stroke with a light one on the near strand.
export function coil(ctx: PaintCtx, o: PropPaintOptions, turns: number, x0: number, x1: number, h: number, hooks: boolean) {
  const c = colsOf(o);
  const pitch = (x1 - x0) / turns;
  ctx.save();
  ctx.lineCap = "round";
  for (let k = 0; k < turns; k++) {
    const x = x0 + k * pitch;
    line(ctx, x, -h, x + pitch * 0.6, h);
    stroked(ctx, EDGE(c), o.R * 0.2);
  }
  for (let k = 0; k < turns; k++) {
    const x = x0 + k * pitch;
    line(ctx, x, -h, x + pitch * 0.6, h);
    stroked(ctx, rgba(c.mid, 1), o.R * 0.13);
    if (o.detail === "full") {
      line(ctx, x + pitch * 0.1, -h * 0.8, x + pitch * 0.5, h * 0.8);
      stroked(ctx, SHINE(c, 0.5), o.R * 0.04);
    }
  }
  if (hooks) {
    // Extension spring: a closed loop of wire at each end.
    for (const sx of [-1, 1]) {
      const cx = sx * (Math.abs(sx > 0 ? x1 : x0) + o.R * 0.11);
      ctx.beginPath();
      ctx.arc(cx, 0, o.R * 0.1, 0, TAU);
      stroked(ctx, EDGE(c), o.R * 0.1);
      ctx.beginPath();
      ctx.arc(cx, 0, o.R * 0.1, 0, TAU);
      stroked(ctx, rgba(c.hi, 1), o.R * 0.05);
    }
  }
  ctx.restore();
}

export function coilSpring(ctx: PaintCtx, o: PropPaintOptions) {
  coil(ctx, o, 8 + Math.floor(o.variant * 3), -o.R * 0.8, o.R * 0.76, o.R * 0.3, false);
}

export function stretchedSpring(ctx: PaintCtx, o: PropPaintOptions) {
  coil(ctx, o, 5 + Math.floor(o.variant * 2), -o.R * 0.66, o.R * 0.52, o.R * 0.2, true);
}

// ---- more parts (slice 2): bearings, standoff, rivets, pins, clips, seals, links ----------------

function oval(ctx: PaintCtx, cx: number, cy: number, rx: number, ry: number) {
  const n = 20;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU;
    const x = cx + Math.cos(a) * rx;
    const y = cy + Math.sin(a) * ry;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}

// A thick metal stroke along the current path: dark edge, lit core, thin shine. The path must be set before each call, so this takes a function that sets it.
function wire(ctx: PaintCtx, c: Cols, w: number, path: () => void, shine: boolean) {
  ctx.save();
  ctx.lineCap = "round";
  path();
  stroked(ctx, EDGE(c), w);
  path();
  stroked(ctx, rgba(c.mid, 1), w * 0.68);
  path();
  stroked(ctx, rgba(c.hi, 1), w * 0.3);
  if (shine) {
    path();
    stroked(ctx, SHINE(c, 0.55), w * 0.1);
  }
  ctx.restore();
}

// Roller or needle bearing: outer and inner ring with a cage of radial rollers between them.
export function rollerBearing(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const n = o.detail === "full" ? 14 : 10;
  ctx.save();
  ring(ctx, 0, 0, R, R * 0.8);
  ctx.fillStyle = brushed(ctx, c, R, o.variant * TAU);
  ctx.fill("evenodd");
  ring(ctx, 0, 0, R * 0.46, R * 0.24);
  ctx.fillStyle = brushed(ctx, c, R * 0.5, o.variant * TAU + 1);
  ctx.fill("evenodd");
  // The gap between the rings holds the rollers.
  ring(ctx, 0, 0, R * 0.8, R * 0.46);
  ctx.fillStyle = "rgba(10, 12, 20, 0.85)";
  ctx.fill("evenodd");
  ctx.lineCap = "round";
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + o.variant;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    line(ctx, ca * R * 0.52, sa * R * 0.52, ca * R * 0.74, sa * R * 0.74);
    stroked(ctx, EDGE(c), R * 0.13);
    line(ctx, ca * R * 0.53, sa * R * 0.53, ca * R * 0.73, sa * R * 0.73);
    stroked(ctx, rgba(c.hi, 1), R * 0.07);
  }
  for (const r of [R, R * 0.8, R * 0.46, R * 0.24]) {
    disc(ctx, 0, 0, r);
    stroked(ctx, EDGE(c), 0.13);
  }
  if (o.detail === "full") {
    circularBrush(ctx, c, R * 0.82, R * 0.98, 4);
    aoArc(ctx, R * 0.8, 0, TAU, R * 0.05);
  }
  ctx.restore();
}

// Half of a bearing race, split in two: a thick arc with a groove down the middle and two lit end faces.
export function bearingRace(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const a0 = o.variant * TAU;
  const span = Math.PI * (0.92 + 0.1 * o.variant);
  const arc = (r: number) => () => {
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a0 + span);
  };
  ctx.save();
  ctx.lineCap = "butt";
  arc(R * 0.74)();
  ctx.strokeStyle = EDGE(c);
  ctx.lineWidth = R * 0.5;
  ctx.stroke();
  arc(R * 0.74)();
  ctx.strokeStyle = brushed(ctx, c, R, a0 + 0.8);
  ctx.lineWidth = R * 0.42;
  ctx.stroke();
  arc(R * 0.74)();
  stroked(ctx, "rgba(0, 0, 0, 0.55)", R * 0.07);
  if (o.detail === "full") {
    arc(R * 0.9)();
    stroked(ctx, SHINE(c, 0.5), 0.09);
    arc(R * 0.56)();
    stroked(ctx, rgba(c.lo, 0.7), 0.07);
  }
  for (const s of [a0, a0 + span]) {
    line(ctx, Math.cos(s) * R * 0.5, Math.sin(s) * R * 0.5, Math.cos(s) * R * 0.97, Math.sin(s) * R * 0.97);
    stroked(ctx, SHINE(c, 0.7), 0.1);
  }
  ctx.restore();
}

// Hex standoff: a hex body seen from the side (three lit bands) with a threaded stud out of each end.
export function hexStandoff(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const bh = R * 0.3;
  const sh = R * 0.15;
  ctx.save();
  ctx.lineCap = "butt";
  // Studs first, so the body sits over their roots.
  for (const [x0, x1] of [
    [-R * 0.96, -R * 0.52],
    [R * 0.52, R * 0.96],
  ]) {
    poly(ctx, [x0, -sh, x1, -sh, x1, sh, x0, sh]);
    ctx.fillStyle = cylinderGrad(ctx, c, -sh, sh);
    ctx.fill();
    stroked(ctx, EDGE(c), 0.13);
    for (let x = x0 + R * 0.05; x < x1 - R * 0.02; x += R * 0.1) {
      line(ctx, x, -sh, x + R * 0.04, sh);
      stroked(ctx, rgba(c.lo, 0.7), 0.07);
    }
  }
  poly(ctx, [-R * 0.55, -bh, R * 0.55, -bh, R * 0.55, bh, -R * 0.55, bh]);
  ctx.fillStyle = brushed(ctx, c, bh, Math.PI / 2);
  ctx.fill();
  stroked(ctx, EDGE(c), 0.16);
  const bands = [-bh / 3, bh / 3];
  for (const y of bands) {
    line(ctx, -R * 0.55, y, R * 0.55, y);
    stroked(ctx, rgba(c.lo, 0.8), 0.07);
  }
  if (o.detail === "full") {
    line(ctx, -R * 0.52, -bh + 0.1, R * 0.52, -bh + 0.1);
    stroked(ctx, SHINE(c, 0.55), 0.08);
    aoLine(ctx, -R * 0.53, -sh, -R * 0.53, sh, R * 0.05);
    aoLine(ctx, R * 0.53, -sh, R * 0.53, sh, R * 0.05);
  }
  ctx.restore();
}

// Rivet head: a low dome on a flange.
export function rivetHead(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  ctx.save();
  disc(ctx, 0, 0, R);
  ctx.fillStyle = brushed(ctx, c, R, o.variant * TAU);
  ctx.fill();
  stroked(ctx, EDGE(c), 0.16);
  sphereBall(ctx, c, 0, 0, R * 0.74, o.detail === "full");
  disc(ctx, 0, 0, R * 0.74);
  stroked(ctx, rgba(c.lo, 0.6), 0.08);
  if (o.detail === "full") aoArc(ctx, R * 0.76, 0, TAU, R * 0.06);
  ctx.restore();
}

// A blind rivet after it was set: the head with the mandrel snapped off, a dark bore and a torn bright rim.
export function poppedRivet(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  ctx.save();
  disc(ctx, 0, 0, R);
  ctx.fillStyle = sphereFill(ctx, c, 0, 0, R * 1.1);
  ctx.fill();
  stroked(ctx, EDGE(c), 0.16);
  disc(ctx, 0, 0, R * 0.3);
  ctx.fillStyle = HOLE;
  ctx.fill();
  const jag: number[] = [];
  const teeth = 7;
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * TAU + o.variant * 3;
    const r = R * (i % 2 ? 0.3 : 0.4);
    jag.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  poly(ctx, jag);
  stroked(ctx, SHINE(c, 0.75), 0.1);
  if (o.detail === "full") {
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.86, -2.8, -1.5);
    stroked(ctx, SHINE(c, 0.5), 0.1);
    aoArc(ctx, R * 0.62, 0, TAU, R * 0.06);
  }
  ctx.restore();
}

// Cotter pin: an eye at one end and two legs, spread a little at the tips.
export function cotterPin(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const w = R * 0.16;
  const spread = R * (0.06 + 0.1 * o.variant);
  const full = o.detail === "full";
  wire(ctx, c, w, () => oval(ctx, -R * 0.78, 0, R * 0.17, R * 0.17), full);
  wire(
    ctx,
    c,
    w,
    () => {
      ctx.beginPath();
      ctx.moveTo(-R * 0.66, -R * 0.07);
      ctx.lineTo(R * 0.55, -R * 0.07);
      ctx.lineTo(R * 0.94, -R * 0.07 - spread);
    },
    full,
  );
  wire(
    ctx,
    c,
    w,
    () => {
      ctx.beginPath();
      ctx.moveTo(-R * 0.66, R * 0.07);
      ctx.lineTo(R * 0.55, R * 0.07);
      ctx.lineTo(R * 0.94, R * 0.07 + spread);
    },
    full,
  );
}

// Circlip: an open ring with an eyed lug at each end of the gap.
export function circlip(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const a0 = o.variant * TAU;
  const gap = 0.45;
  const full = o.detail === "full";
  wire(
    ctx,
    c,
    R * 0.24,
    () => {
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.68, a0 + gap, a0 + TAU - gap);
    },
    full,
  );
  for (const s of [a0 + gap, a0 - gap]) {
    const x = Math.cos(s) * R * 0.72;
    const y = Math.sin(s) * R * 0.72;
    disc(ctx, x, y, R * 0.18);
    ctx.fillStyle = rgba(c.mid, 1);
    ctx.fill();
    stroked(ctx, EDGE(c), 0.12);
    disc(ctx, x, y, R * 0.07);
    ctx.fillStyle = HOLE;
    ctx.fill();
  }
}

// O-ring: a soft torus, dark with one long soft highlight.
export function oRing(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  ctx.save();
  ring(ctx, 0, 0, R, R * 0.58);
  ctx.fillStyle = brushed(ctx, c, R, o.variant * TAU);
  ctx.fill("evenodd");
  disc(ctx, 0, 0, R);
  stroked(ctx, EDGE(c), 0.16);
  disc(ctx, 0, 0, R * 0.58);
  stroked(ctx, EDGE(c), 0.14);
  // The torus' crest: a circle half way between the two edges, lit on one side.
  disc(ctx, 0, 0, R * 0.79);
  stroked(ctx, rgba(c.mid, 0.6), R * 0.12);
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.79, -2.6, -1.2);
  stroked(ctx, SHINE(c, o.detail === "full" ? 0.65 : 0.45), R * 0.07);
  ctx.restore();
}

// Eye bolt: a ring at one end of a threaded shank.
export function eyeBolt(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const sh = R * 0.12;
  const full = o.detail === "full";
  ctx.save();
  ctx.lineCap = "butt";
  poly(ctx, [-R * 0.38, -sh, R * 0.95, -sh, R * 0.95, sh, -R * 0.38, sh]);
  ctx.fillStyle = cylinderGrad(ctx, c, -sh, sh);
  ctx.fill();
  stroked(ctx, EDGE(c), 0.13);
  for (let x = -R * 0.15; x < R * 0.9; x += R * 0.11) {
    line(ctx, x, -sh, x + R * 0.05, sh);
    stroked(ctx, rgba(c.lo, 0.75), 0.08);
  }
  // Collar and the eye.
  poly(ctx, [-R * 0.46, -R * 0.2, -R * 0.36, -R * 0.2, -R * 0.36, R * 0.2, -R * 0.46, R * 0.2]);
  ctx.fillStyle = rgba(c.mid, 1);
  ctx.fill();
  stroked(ctx, EDGE(c), 0.12);
  ring(ctx, -R * 0.68, 0, R * 0.3, R * 0.17);
  ctx.fillStyle = brushed(ctx, c, R * 0.3, o.variant * TAU);
  ctx.fill("evenodd");
  disc(ctx, -R * 0.68, 0, R * 0.3);
  stroked(ctx, EDGE(c), 0.13);
  disc(ctx, -R * 0.68, 0, R * 0.17);
  stroked(ctx, EDGE(c), 0.12);
  if (full) {
    ctx.beginPath();
    ctx.arc(-R * 0.68, 0, R * 0.25, -2.6, -1.2);
    stroked(ctx, SHINE(c, 0.6), 0.08);
    aoLine(ctx, -R * 0.35, -sh, -R * 0.35, sh, R * 0.05);
  }
  ctx.restore();
}

// Wing nut: a hub with two flat wings, drawn face on.
export function wingNut(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const tilt = (o.variant - 0.5) * 0.25;
  ctx.save();
  ctx.lineCap = "butt";
  for (const s of [-1, 1]) {
    poly(ctx, [s * R * 0.2, -R * 0.14 + tilt * s, s * R * 0.9, -R * 0.62, s * R * 0.98, -R * 0.1, s * R * 0.84, R * 0.2, s * R * 0.2, R * 0.2]);
    ctx.fillStyle = brushed(ctx, c, R, o.variant * TAU + (s > 0 ? 0 : 2));
    ctx.fill();
    stroked(ctx, EDGE(c), 0.15);
    if (o.detail === "full") {
      line(ctx, s * R * 0.3, R * 0.02, s * R * 0.88, -R * 0.3);
      stroked(ctx, rgba(c.lo, 0.5), 0.06);
      line(ctx, s * R * 0.34, -R * 0.1, s * R * 0.9, -R * 0.52);
      stroked(ctx, SHINE(c, 0.4), 0.06);
    }
  }
  disc(ctx, 0, 0, R * 0.36);
  ctx.fillStyle = sphereFill(ctx, c, 0, 0, R * 0.4);
  ctx.fill();
  stroked(ctx, EDGE(c), 0.14);
  disc(ctx, 0, 0, R * 0.18);
  ctx.fillStyle = HOLE;
  ctx.fill();
  stroked(ctx, SHINE(c, 0.7), 0.1);
  ctx.restore();
}

// Two chain links joined rigidly (no joint to move): one seen flat, the next on edge.
export function chainLinks(ctx: PaintCtx, o: PropPaintOptions) {
  const { R } = o;
  const c = colsOf(o);
  const w = R * 0.15;
  const full = o.detail === "full";
  wire(ctx, c, w, () => oval(ctx, -R * 0.4, 0, R * 0.52, R * 0.3), full);
  wire(
    ctx,
    c,
    w,
    () => {
      ctx.beginPath();
      ctx.moveTo(R * 0.0, 0);
      ctx.lineTo(R * 0.78, 0);
    },
    full,
  );
  wire(ctx, c, w * 0.9, () => oval(ctx, R * 0.52, 0, R * 0.4, R * 0.2), full);
}
