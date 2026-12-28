import { clamp01 as clamp } from "./math";
import { heatColor } from "./heat";
import { mulberry32, SEEDS } from "./rng";
import { fxTime, PULSE_S } from "./pulse";
import { DEBRIS, FX } from "./tuning";

export const MAX_LINES = 40;
export const SAMPLES = 14;
export const GOLDEN = 137.508;
export const R_OUT = 70;
export const R_IN = 16;

const TAIL = 0.18;
const REVERSED_COLOR = "#bfeaff";

export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// 6 lines at no charge up to 36 at full charge.
export const lineCount = (charge: number, cap: number) => Math.min(cap, Math.round(6 + 30 * Math.pow(clamp(charge), 0.8)));
// The same count as a continuous number, so a line fades in as the count passes it instead of popping.
export const lineFloat = (charge: number, cap: number) => Math.min(cap, 6 + 30 * Math.pow(clamp(charge), 0.8));
export const lineAlpha = (u: number) => smoothstep(0, 0.15, u) * (1 - smoothstep(0.82, 1, u));
export const lineAngle = (i: number, lite = false) => (lite ? i * 30 : (i * GOLDEN) % 360);

const RND = (() => {
  const next = mulberry32(SEEDS.fieldLines);
  return Array.from({ length: MAX_LINES }, () => next());
})();
const HEAD_RATE = Array.from({ length: MAX_LINES }, (_, i) => 0.85 + 0.3 * ((i * 0.7548776662) % 1));
const HEAD_OFFSET = Array.from({ length: MAX_LINES }, (_, i) => (i * 0.5698402909) % 1);

// Both ends and the bend of line i for a given charge, in wheel units.
function frame(i: number, charge: number, lite: boolean) {
  const over = smoothstep(0.45, 1, charge);
  const a = (lineAngle(i, lite) * Math.PI) / 180;
  const b = ((lineAngle(i, lite) + 18 + 40 * over) * Math.PI) / 180;
  const sx = R_OUT * Math.cos(a);
  const sy = R_OUT * Math.sin(a);
  const ex = R_IN * Math.cos(b);
  const ey = R_IN * Math.sin(b);
  const dx = ex - sx;
  const dy = ey - sy;
  const len = Math.hypot(dx, dy) || 1;
  const side = i % 2 === 0 ? 1 : -1;
  const curv = side * (10 + 12 * RND[i]) * (1 - 0.5 * charge) * (1 - 0.55 * over);
  return { sx, sy, ex, ey, cx: (sx + ex) / 2 - (dy / len) * curv, cy: (sy + ey) / 2 + (dx / len) * curv };
}

export function curvePoint(i: number, u: number, charge: number, polarity: 1 | -1 = 1, lite = false): [number, number] {
  const g = polarity === 1 ? u : 1 - u;
  const { sx, sy, cx, cy, ex, ey } = frame(i, charge, lite);
  const k = 1 - g;
  return [k * k * sx + 2 * k * g * cx + g * g * ex, k * k * sy + 2 * k * g * cy + g * g * ey];
}

const PHASE_STEP = 1 / 60;

// Head travel is the integral of the head speed over time, tabulated once, so a head's place is a function of the timeline's second: scrubbing agrees with playing.
export function phaseTable(chargeAt: (t: number) => number, total: number): Float32Array {
  const n = Math.ceil(total / PHASE_STEP) + 1;
  const table = new Float32Array(n);
  for (let k = 1; k < n; k++) {
    const t = k * PHASE_STEP;
    const c = clamp(chargeAt(t));
    // After the pulse the polarity reverses and the heads are thrown outward fast for half a second.
    const burst = t >= PULSE_S && t < PULSE_S + 0.5 ? 4 : 0;
    table[k] = table[k - 1] + (0.35 + 2.4 * c * c + burst) * PHASE_STEP;
  }
  return table;
}

export function phaseAt(table: Float32Array, t: number) {
  const x = Math.min(table.length - 1, Math.max(0, t / PHASE_STEP));
  const k = Math.min(table.length - 2, Math.floor(x));
  return table[k] + (table[k + 1] - table[k]) * (x - k);
}

// Where line i's bright head is, 0 (outer end) to 1 (core end) while the field points inward.
export const headAt = (i: number, phase: number) => {
  const x = phase * HEAD_RATE[i] + HEAD_OFFSET[i];
  return x - Math.floor(x);
};

// Dust ring: 40 specks (16 lite, 0 minimal) orbit slowly at radius 22, then each flicks inward into the core.
export const dustCount = (tier: "full" | "lite" | "minimal") => (tier === "full" ? FX.dustFull : tier === "lite" ? FX.dustLite : 0);
const DUST_RND = (() => {
  const next = mulberry32(SEEDS.fieldLines ^ 0xd057);
  return Array.from({ length: 80 }, () => [next(), next(), next()] as const);
})();

export interface Speck {
  r: number;
  a: number;
  alpha: number;
}

export function dustAt(i: number, t: number, out: Speck = { r: 0, a: 0, alpha: 0 }): Speck {
  const [p, q, w] = DUST_RND[i % DUST_RND.length];
  const flickAt = 1.05 + 0.5 * q;
  const x = smoothstep(flickAt, flickAt + 0.28, t);
  const speed = 0.35 + 0.15 * w + 5 * x;
  out.a = p * Math.PI * 2 + (i % 2 ? -1 : 1) * (speed * Math.min(t, flickAt) + 0.3 * Math.max(0, t - flickAt) * (1 + 6 * x));
  out.r = FX.dustRadius * (1 - x) + 12 * x + Math.sin(t * 1.3 + p * 9) * 0.8 * (1 - x);
  out.alpha = smoothstep(0.25, 0.8, t) * (1 - smoothstep(flickAt + 0.2, flickAt + 0.3, t));
  return out;
}

// The field lines belong to the pull: they fade in as the first fragment starts to fall (1 s) and fade out when the last one lands (2.3 s), then the pulse's outward lines return with the pulse. Effects-clock seconds; 1 means untouched.
export const FIELD_PULL_START_S = 1;
export const FIELD_LAST_LAND_S = 2.3;
export function fieldEnvelope(time: number) {
  const rise = smoothstep(FIELD_PULL_START_S, FIELD_PULL_START_S + DEBRIS.fieldFadeInS, time);
  const fall = 1 - smoothstep(FIELD_LAST_LAND_S, FIELD_LAST_LAND_S + DEBRIS.fieldFadeOutS, time);
  const pulse = smoothstep(PULSE_S, PULSE_S + 0.1, time);
  return Math.max(rise * fall, pulse);
}

// Lines whose angle is close to a shard in flight get denser and brighter: 0 to 1.
export function attractBoost(angleRad: number, angles: ArrayLike<number>, count: number) {
  let best = 0;
  for (let k = 0; k < count; k++) {
    const d = Math.atan2(Math.sin(angles[k] - angleRad), Math.cos(angles[k] - angleRad));
    const v = Math.exp(-((d / 0.22) ** 2));
    if (v > best) best = v;
  }
  return best;
}

export interface FieldLines {
  setCharge(v: number): void;
  setHeat(v: number): void;
  setPolarity(p: 1 | -1): void;
  setCenter(x: number, y: number, unitPx: number): void;
  setLite(on: boolean): void;
  setTier(tier: "full" | "lite" | "minimal"): void;
  setCap(n: number): void;
  setPhase(phase: number, t: number): void;
  setAttractors(angles: ArrayLike<number>, count: number): void;
  resize(dpr: number): void;
  draw(): void;
  clear(): void;
}

// Draws onto the shared back canvas without clearing it: the compositor clears once per frame and the lines, dust ring and far shards stack on top.
export function createFieldLines(canvas: HTMLCanvasElement): FieldLines {
  const ctx = canvas.getContext("2d");
  const points = new Float32Array(MAX_LINES * SAMPLES * 2);
  const colors: string[] = [];
  const speck: Speck = { r: 0, a: 0, alpha: 0 };
  let charge = 0;
  let heat = 0;
  let polarity: 1 | -1 = 1;
  let tier: "full" | "lite" | "minimal" = "full";
  let cap = MAX_LINES;
  let cx = 0;
  let cy = 0;
  let unit = 1;
  let dpr = 1;
  let phase = 0;
  let time = 0;
  let sampledCharge = -1;
  let sampledLite = false;
  let angles: ArrayLike<number> = [];
  let attractCount = 0;
  let px = 0;
  let py = 0;
  const lite = () => tier !== "full";

  const colorOf = () => {
    if (polarity === -1) return REVERSED_COLOR;
    const key = Math.round(heat * 20);
    return (colors[key] ??= heatColor(key / 20));
  };

  function resample() {
    for (let i = 0; i < MAX_LINES; i++) {
      const { sx, sy, cx: bx, cy: by, ex, ey } = frame(i, charge, lite());
      const base = i * SAMPLES * 2;
      for (let j = 0; j < SAMPLES; j++) {
        const u = j / (SAMPLES - 1);
        const k = 1 - u;
        points[base + j * 2] = k * k * sx + 2 * k * u * bx + u * u * ex;
        points[base + j * 2 + 1] = k * k * sy + 2 * k * u * by + u * u * ey;
      }
    }
    sampledCharge = charge;
    sampledLite = lite();
  }

  function pointAt(base: number, pos: number) {
    const k = Math.min(SAMPLES - 2, Math.floor(pos));
    const f = pos - k;
    const o = base + k * 2;
    px = cx + (points[o] + (points[o + 2] - points[o]) * f) * unit;
    py = cy + (points[o + 1] + (points[o + 3] - points[o + 1]) * f) * unit;
  }

  function strokeRange(i: number, from: number, to: number) {
    if (!ctx) return;
    const base = i * SAMPLES * 2;
    const a = from * (SAMPLES - 1);
    const b = to * (SAMPLES - 1);
    pointAt(base, a);
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let k = Math.floor(a) + 1; k < Math.ceil(b); k++) {
      pointAt(base, k);
      ctx.lineTo(px, py);
    }
    pointAt(base, b);
    ctx.lineTo(px, py);
    ctx.stroke();
  }

  function drawDust() {
    if (!ctx) return;
    const n = dustCount(tier);
    if (n === 0 || time > 1.9) return;
    ctx.fillStyle = "#cfe9ff";
    const size = Math.max(1.5, 0.45 * unit);
    for (let i = 0; i < n; i++) {
      dustAt(i, time, speck);
      if (speck.alpha <= 0.01) continue;
      ctx.globalAlpha = speck.alpha * 0.9;
      ctx.fillRect(cx + Math.cos(speck.a) * speck.r * unit - size / 2, cy + Math.sin(speck.a) * speck.r * unit - size / 2, size, size);
    }
  }

  return {
    setCharge(v) {
      charge = clamp(v);
    },
    setHeat(v) {
      heat = clamp(v);
    },
    setPolarity(p) {
      polarity = p;
    },
    setCenter(x, y, unitPx) {
      cx = x * dpr;
      cy = y * dpr;
      unit = unitPx * dpr;
    },
    setLite(on) {
      tier = on ? "lite" : "full";
      sampledCharge = -1;
    },
    setTier(next) {
      tier = next;
      sampledCharge = -1;
    },
    setCap(n) {
      cap = Math.min(MAX_LINES, n);
    },
    setPhase(value, t) {
      phase = value;
      time = fxTime(t);
      polarity = t >= PULSE_S ? -1 : 1;
    },
    setAttractors(list, count) {
      angles = list;
      attractCount = count;
    },
    resize(nextDpr) {
      dpr = nextDpr;
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      sampledCharge = -1;
    },
    clear() {
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    },
    draw() {
      if (!ctx) return;
      ctx.globalCompositeOperation = "lighter";
      drawDust();
      const global = Math.min(1, charge * 3) * (tier === "minimal" ? 1 : fieldEnvelope(time));
      if (global > 0.001) {
        if (sampledLite !== lite() || Math.abs(charge - sampledCharge) > 0.02) resample();
        const count = lite() ? 12 : lineFloat(charge, cap);
        const color = colorOf();
        const over = smoothstep(0.45, 1, charge);
        ctx.strokeStyle = color;
        for (let i = 0; i < (lite() ? 12 : MAX_LINES); i++) {
          const vis = lite() ? 1 : clamp(count - i);
          if (vis <= 0.001) continue;
          const boost = lite() ? 0 : attractBoost((lineAngle(i) * Math.PI) / 180, angles, attractCount);
          const a = global * vis;
          ctx.globalAlpha = Math.min(1, (lite() ? 0.3 + 0.3 * charge : 0.12 * (1 + 1.4 * boost)) * a);
          ctx.lineWidth = dpr * (1 + 0.6 * over + 0.8 * boost);
          strokeRange(i, 0, 1);

          const u = headAt(i, phase);
          const from = polarity === 1 ? Math.max(0, u - TAIL) : 1 - u;
          const to = polarity === 1 ? u : Math.min(1, 1 - u + TAIL);
          const alpha = lineAlpha(u) * a;
          if (!lite()) {
            ctx.globalAlpha = 0.22 * alpha;
            ctx.lineWidth = 3 * dpr;
            strokeRange(i, from, to);
          }
          ctx.globalAlpha = (lite() ? 0.6 : 0.8) * alpha;
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = dpr;
          strokeRange(i, from, to);
          ctx.strokeStyle = color;
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    },
  };
}
