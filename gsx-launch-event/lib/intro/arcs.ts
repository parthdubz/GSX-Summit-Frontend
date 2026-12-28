import { mulberry32 } from "./rng";
import { smoothstep } from "./fieldLines";
import { FX } from "./tuning";

export const ARC_SEGMENTS = 9;
const CORE_EDGE = 13;
const PLATE_EDGE = 42;
const SEED = 0x7e51a;

// At most 3 arcs, and none until the heat passes 0.7; one more every 0.1 of heat.
export const arcCount = (heat: number) => (heat <= FX.arcThreshold ? 0 : Math.min(FX.arcMax, 1 + Math.floor((heat - FX.arcThreshold) / 0.1)));
// Brightness follows heat.
export const arcBrightness = (heat: number) => smoothstep(FX.arcThreshold, 1, heat);
// A new random shape every 60 ms, the same on every run.
export const arcStep = (t: number) => Math.floor(Math.max(0, t) / FX.arcStepS);

// The plate an arc reaches for: arcs k keep to 12 plates (one every 30 degrees), changing every four steps.
export const arcAngle = (k: number, step: number) => {
  const rnd = mulberry32(SEED ^ (k * 7919 + Math.floor(step / 4) * 104729));
  return ((Math.floor(rnd() * 12) * 30 + 15) * Math.PI) / 180;
};

// A jagged polyline from the core to just inside a plate, in wheel units: x,y pairs written into `out` (length 2 * (ARC_SEGMENTS + 1)).
export function arcPoints(k: number, step: number, out: Float32Array = new Float32Array(2 * (ARC_SEGMENTS + 1))) {
  const a = arcAngle(k, step);
  const rnd = mulberry32(SEED + step * 31 + k * 977);
  const nx = -Math.sin(a);
  const ny = Math.cos(a);
  for (let j = 0; j <= ARC_SEGMENTS; j++) {
    const u = j / ARC_SEGMENTS;
    const r = CORE_EDGE + (PLATE_EDGE - CORE_EDGE) * u;
    const off = j === 0 || j === ARC_SEGMENTS ? 0 : (rnd() - 0.5) * 2 * 4.5 * Math.sin(Math.PI * u);
    out[j * 2] = Math.cos(a) * r + nx * off;
    out[j * 2 + 1] = Math.sin(a) * r + ny * off;
  }
  return out;
}

const scratch = new Float32Array(2 * (ARC_SEGMENTS + 1));

// Two passes on the front canvas: a wide glow in the heat colour, then a thin white core.
export function drawArcs(ctx: CanvasRenderingContext2D, t: number, heat: number, cx: number, cy: number, unit: number, dpr: number, color: string) {
  const n = arcCount(heat);
  if (n === 0) return;
  const step = arcStep(t);
  const bright = arcBrightness(heat);
  ctx.globalCompositeOperation = "lighter";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass === 0 ? color : "#fff";
    ctx.lineWidth = (pass === 0 ? 4.5 : 1.3) * dpr;
    ctx.globalAlpha = (pass === 0 ? 0.35 : 0.95) * bright;
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      arcPoints(k, step, scratch);
      for (let j = 0; j <= ARC_SEGMENTS; j++) {
        const x = cx + scratch[j * 2] * unit;
        const y = cy + scratch[j * 2 + 1] * unit;
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}
