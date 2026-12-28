import { SEEDS } from "./rng";
import { hashU, ppuFor, type PaintCtx } from "./shardSprite";

// Item 880 (and 389): the final slab reads as an object, a worn aluminium nameplate with the event's short name stamped into it. It is an overlay drawn on top of the slab's own sprite, in the slab's local frame, so the slab's outline, geometry tables, landing time and shard hashes are untouched.

// The stamped text: the first word of the page's own title ("GSX Launch Event").
export const NAMEPLATE_TEXT = "GSX";
// Aspect of the plate (width over height).
const ASPECT = 2.7;
// How much of the slab's bounding box the plate may cover.
const FILL = 0.56;

export interface PlateRect {
  w: number;
  h: number;
}

// The plate's size in wheel units for a slab whose bounding box is gw by gh: it stays well inside the box (the outline is jagged, so the box is a generous bound) and never gets taller than the box allows.
export function plateRect(gw: number, gh: number): PlateRect {
  const w = Math.max(0, Math.min(gw * FILL, gh * FILL * ASPECT));
  return { w, h: w / ASPECT };
}

const TAU = Math.PI * 2;
// Its own hash stream: SEEDS.propFx at a salt far from any prop's index range.
const wear = (n: number, salt: number) => hashU(SEEDS.propFx, 4000 + n, salt);

function roundRect(ctx: PaintCtx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
}

// Paints the plate centred on the origin, in wheel units (the caller sets the scale). `full` adds the brushed grain and the heavier wear; lite keeps the plate, the stamp and the screws.
export function paintNameplate(ctx: PaintCtx, rect: PlateRect, full: boolean) {
  const { w, h } = rect;
  if (w <= 0 || h <= 0) return;
  const x = -w / 2;
  const y = -h / 2;
  const r = h * 0.1;
  // Body: aluminium, lighter at the top.
  const body = ctx.createLinearGradient(0, y, 0, y + h);
  body.addColorStop(0, "rgb(206, 210, 220)");
  body.addColorStop(0.5, "rgb(158, 164, 178)");
  body.addColorStop(1, "rgb(116, 122, 138)");
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  if (full) {
    // Brushed grain: long faint horizontal lines.
    ctx.lineCap = "butt";
    for (let i = 0; i < 26; i++) {
      const gy = y + wear(i, 1) * h;
      const gx0 = x + wear(i, 2) * w * 0.4;
      const gx1 = gx0 + w * (0.3 + 0.6 * wear(i, 3));
      ctx.beginPath();
      ctx.moveTo(gx0, gy);
      ctx.lineTo(gx1, gy);
      ctx.strokeStyle = wear(i, 4) < 0.5 ? "rgba(255, 255, 255, 0.16)" : "rgba(40, 46, 62, 0.13)";
      ctx.lineWidth = h * 0.012;
      ctx.stroke();
    }
  }
  // A dent and a darker patch where it was struck.
  const dx = x + w * (0.12 + 0.2 * wear(0, 5));
  const dy = y + h * (0.55 + 0.3 * wear(0, 6));
  const dent = ctx.createRadialGradient(dx, dy, 0, dx, dy, h * 0.45);
  dent.addColorStop(0, "rgba(30, 34, 48, 0.4)");
  dent.addColorStop(1, "rgba(30, 34, 48, 0)");
  ctx.fillStyle = dent;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  // Bevel: a lit edge on top and left, a dark one below.
  roundRect(ctx, x, y, w, h, r);
  ctx.strokeStyle = "rgba(34, 38, 52, 0.85)";
  ctx.lineWidth = h * 0.045;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + r, y + h * 0.035);
  ctx.lineTo(x + w - r, y + h * 0.035);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = h * 0.018;
  ctx.stroke();
  // Four screws in the corners, each with a slot turned its own way.
  const sx = w / 2 - h * 0.2;
  const sy = h / 2 - h * 0.2;
  for (let i = 0; i < 4; i++) {
    const cx = i % 2 ? sx : -sx;
    const cy = i < 2 ? -sy : sy;
    const head = ctx.createRadialGradient(cx - h * 0.02, cy - h * 0.02, 0, cx, cy, h * 0.085);
    head.addColorStop(0, "rgb(214, 216, 224)");
    head.addColorStop(1, "rgb(84, 88, 104)");
    ctx.beginPath();
    ctx.arc(cx, cy, h * 0.085, 0, TAU);
    ctx.fillStyle = head;
    ctx.fill();
    const a = wear(i, 7) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(a) * h * 0.07, cy - Math.sin(a) * h * 0.07);
    ctx.lineTo(cx + Math.cos(a) * h * 0.07, cy + Math.sin(a) * h * 0.07);
    ctx.strokeStyle = "rgba(24, 26, 38, 0.9)";
    ctx.lineWidth = h * 0.022;
    ctx.stroke();
  }
  // The stamp: a lit lip one step below, then the dark letters.
  const size = Math.min(h * 0.62, (w * 0.7) / (NAMEPLATE_TEXT.length * 0.78));
  ctx.font = `800 ${size.toFixed(3)}px "Arial Black", Impact, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
  ctx.fillText(NAMEPLATE_TEXT, 0, h * 0.035 + size * 0.04);
  ctx.fillStyle = "rgba(28, 32, 48, 0.94)";
  ctx.fillText(NAMEPLATE_TEXT, 0, h * 0.01);
  // Wear: bright specks where the stamp has rubbed through, and a few scratches across everything.
  const specks = full ? 46 : 18;
  for (let i = 0; i < specks; i++) {
    const px = (wear(i, 8) - 0.5) * w * 0.7;
    const py = (wear(i, 9) - 0.5) * h * 0.6;
    const sz = h * (0.012 + 0.028 * wear(i, 10));
    ctx.fillStyle = `rgba(190, 196, 208, ${(0.45 + 0.4 * wear(i, 11)).toFixed(2)})`;
    ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz * (0.5 + wear(i, 12)));
  }
  const scratches = full ? 6 : 2;
  for (let i = 0; i < scratches; i++) {
    const px = x + w * wear(i, 13);
    const py = y + h * wear(i, 14);
    const a = (wear(i, 15) - 0.5) * 1.2;
    const len = w * (0.12 + 0.2 * wear(i, 16));
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
    ctx.strokeStyle = wear(i, 17) < 0.5 ? "rgba(250, 252, 255, 0.5)" : "rgba(30, 34, 48, 0.4)";
    ctx.lineWidth = h * 0.01;
    ctx.stroke();
  }
}

export interface PlateSprite {
  canvas: HTMLCanvasElement;
  rect: PlateRect;
  detail: "full" | "lite";
}

// One canvas for the plate, painted once. A failure (no 2d context, no memory) just leaves the slab plain.
export function createPlateSprite(makeCanvas: (w: number, h: number) => HTMLCanvasElement, gw: number, gh: number, big: number, detail: "full" | "lite"): PlateSprite | null {
  const rect = plateRect(gw, gh);
  if (rect.w <= 0) return null;
  try {
    const ppu = ppuFor(Math.max(rect.w, rect.h) / 2, big, detail);
    const canvas = makeCanvas(Math.max(8, Math.ceil(rect.w * ppu)), Math.max(8, Math.ceil(rect.h * ppu)));
    const ctx = canvas.getContext("2d") as unknown as PaintCtx | null;
    if (!ctx) return null;
    ctx.setTransform(canvas.width / rect.w, 0, 0, canvas.height / rect.h, canvas.width / 2, canvas.height / 2);
    paintNameplate(ctx, rect, detail === "full");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return { canvas, rect, detail };
  } catch {
    return null;
  }
}

