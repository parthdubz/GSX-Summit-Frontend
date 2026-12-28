import { clamp01 } from "./math";
import { beatShape } from "./heat";
import { mulberry32 } from "./rng";
import { CHARGE } from "./tuning";

// The charge (main-timeline authoring seconds, 2.3 to 3.2): rim panels, one scan, read-outs, a quickening heartbeat, a thickening star field, and a camera that sways. Pure maths and small canvas painters; nothing here reads the DOM or keeps state, so a seek gives exactly what playing gives.

const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const in2 = (x: number) => x * x;
const inOut2 = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

export type ChargeTier = "full" | "lite" | "minimal";

// ---- 37: the heartbeat -------------------------------------------------------------------------

// Seconds per beat at time t: 1.1 s at the start of the charge, 0.45 s at the pulse, linear in between (held outside).
export function beatPeriod(t: number) {
  const span = CHARGE.toS - CHARGE.beatFromS;
  return CHARGE.beatSlowS + (CHARGE.beatFastS - CHARGE.beatSlowS) * clamp01((t - CHARGE.beatFromS) / span);
}

// Beats elapsed at t. The period is linear in time, so the phase is the closed-form integral of 1/period and the beat never jumps.
export function beatPhase(t: number) {
  const span = CHARGE.toS - CHARGE.beatFromS;
  const e = Math.min(span, Math.max(0, t - CHARGE.beatFromS));
  const { beatSlowS: slow, beatFastS: fast } = CHARGE;
  return (span / (fast - slow)) * Math.log((slow + ((fast - slow) * e) / span) / slow);
}

// Scale of the core: 1 outside the charge, a lub-dub bump of up to +8% inside it.
export function chargeBeat(t: number) {
  if (t < CHARGE.beatFromS || t >= CHARGE.toS) return 1;
  return 1 + CHARGE.beatAmp * beatShape(beatPhase(t));
}

// The moment of every "lub" (the start of each beat), for the sound to follow: the first is at beatFromS, the gap shrinks from 1.1 s to 0.45 s.
export function beatTimes(): number[] {
  const span = CHARGE.toS - CHARGE.beatFromS;
  const { beatSlowS: slow, beatFastS: fast } = CHARGE;
  const out: number[] = [];
  for (let n = 0; ; n++) {
    const period = slow * Math.exp((n * (fast - slow)) / span);
    const at = CHARGE.beatFromS + ((period - slow) * span) / (fast - slow);
    if (at >= CHARGE.toS) break;
    out.push(at);
  }
  return out;
}

// ---- 34: rim panels ----------------------------------------------------------------------------

export const PANEL_COUNT = 8;
export const panelOnAt = (step: number) => CHARGE.fromS + step * CHARGE.panelStepS;

// 0 to 1 per panel: ramps up in panelRampS, flashes a little brighter for panelFlashS, rests at 0.6, and fades out after the pulse.
export function panelLevel(step: number, t: number) {
  const on = panelOnAt(step);
  if (t < on) return 0;
  const up = ramp(t, on, on + CHARGE.panelRampS);
  const flash = 1 - ramp(t, on + CHARGE.panelRampS, on + CHARGE.panelRampS + CHARGE.panelFlashS);
  const rest = 0.6 + 0.4 * flash;
  const out = 1 - ramp(t, CHARGE.panelHoldUntilS, CHARGE.panelHoldUntilS + CHARGE.panelFadeS);
  return up * rest * out;
}

// Panel 0 is the one at the top; the arc of a panel in degrees (canvas angles, 0 = east, clockwise), with a small gap either side.
export const panelArc = (step: number): [number, number] => [-90 + step * 45 + 3, -90 + (step + 1) * 45 - 3];
export const litPanels = (t: number) => Array.from({ length: PANEL_COUNT }, (_, i) => panelLevel(i, t)).filter((v) => v > 0).length;

// ---- 35: the scan ------------------------------------------------------------------------------

// 0 at the top of the wheel, 1 at the bottom, over scanSeconds from the start of the charge; null before and after, so it passes once.
export function scanProgress(t: number): number | null {
  if (t < CHARGE.fromS || t > CHARGE.fromS + CHARGE.scanSeconds) return null;
  return inOut2((t - CHARGE.fromS) / CHARGE.scanSeconds) * 0.4 + ((t - CHARGE.fromS) / CHARGE.scanSeconds) * 0.6;
}

// Brightness envelope of the scan line: in and out near the two edges of the wheel.
export const scanAlpha = (p: number) => CHARGE.scanAlpha * Math.sin(Math.PI * clamp01(p)) ** 0.6;

// ---- 36: read-outs -----------------------------------------------------------------------------

export const READOUT_LABELS = ["SYNC", "CORE", "RING", "LOCK"] as const;
const READOUT_END = [0.55, 0.7, 0.85, 1] as const; // each line settles at 99 at a different point of the charge, LOCK last

// Opacity of one line: fades in on its own start, out from the pulse.
export function readoutAlpha(line: number, t: number) {
  const on = CHARGE.fromS + line * CHARGE.readoutStepS;
  return ramp(t, on, on + CHARGE.readoutFadeInS) * (1 - ramp(t, CHARGE.toS, CHARGE.toS + CHARGE.readoutFadeOutS));
}

// The value climbs 0 to 99 and is only re-read at readoutHz, so the figures tick; lite keeps two dots instead.
export function readoutValue(line: number, t: number, tier: ChargeTier = "full") {
  if (tier !== "full") return "··";
  const end = CHARGE.fromS + (CHARGE.toS - CHARGE.fromS) * READOUT_END[line];
  if (t >= end) return "99";
  const ticked = Math.floor(t * CHARGE.readoutHz) / CHARGE.readoutHz;
  const on = CHARGE.fromS + line * CHARGE.readoutStepS;
  const level = in2(ramp(ticked, on, end)) * 0.35 + ramp(ticked, on, end) * 0.65;
  // A one-tick wobble below the settled value, so a line looks like it is hunting for it.
  const jitter = level < 1 ? ((Math.floor(t * CHARGE.readoutHz) * 7 + line * 3) % 5) - 2 : 0;
  return String(Math.max(0, Math.min(99, Math.round(level * 99) + jitter))).padStart(2, "0");
}

// "SYNC47": six characters.
export const readoutText = (line: number, t: number, tier: ChargeTier = "full") => `${READOUT_LABELS[line]}${readoutValue(line, t, tier)}`;

// ---- 38: stars ---------------------------------------------------------------------------------

export interface Star {
  x: number; // 0 to 1 of the width
  y: number; // 0 to 1 of the height
  size: number; // css px
  alpha: number;
  phase: number;
  hz: number;
  tint: boolean;
}

const STAR_SEED = 0x57a4f1e1;
export const STARS: readonly Star[] = (() => {
  const rand = mulberry32(STAR_SEED);
  return Array.from({ length: CHARGE.starsEnd }, () => {
    const big = rand() < 0.12;
    return {
      x: rand(),
      y: rand(),
      size: big ? 1.6 + rand() * 0.8 : 0.8 + rand() * 0.7,
      alpha: big ? 0.7 + rand() * 0.25 : 0.3 + rand() * 0.4,
      phase: rand() * Math.PI * 2,
      hz: 0.25 + rand() * 0.5,
      tint: rand() < 0.3,
    };
  });
})();

// When star i comes in: the first starsStart are there from the beginning, the others one by one between starsFromS and the pulse.
export function starAppearAt(i: number) {
  if (i < CHARGE.starsStart) return -Infinity;
  const span = CHARGE.toS - CHARGE.starsFromS;
  return CHARGE.starsFromS + (span * (i - CHARGE.starsStart + 1)) / (CHARGE.starsEnd - CHARGE.starsStart);
}

// Which stars exist on a tier: all of them, every other one on lite, none on minimal.
export const starShown = (i: number, tier: ChargeTier) => (tier === "full" ? true : tier === "lite" ? i % 2 === 0 : false);

// How many stars are in by time t (40 at the start of the charge, 160 at the pulse; half of that on lite, 0 on minimal).
export function starCount(t: number, tier: ChargeTier = "full") {
  let n = 0;
  for (let i = 0; i < STARS.length; i++) if (starShown(i, tier) && starAppearAt(i) <= t) n++;
  return n;
}

// How far the stars slide away from the centre while the camera dollies in: a fraction of the dolly, so they read as far behind the wheel.
export const dollyAt = (t: number) => 1 + CHARGE.dolly * in2(ramp(t, CHARGE.fromS, CHARGE.toS));
export const starZoom = (t: number) => 1 + CHARGE.starParallax * (dollyAt(Math.min(t, CHARGE.toS)) - 1);

export interface StarPaint {
  t: number; // main-timeline seconds
  w: number; // css px
  h: number;
  dpr: number;
  tier: ChargeTier;
  alpha?: number; // overall multiplier, 1 by default (the finale may fade or hold the field)
  at?: number; // evaluate the field at this time instead of t (the finale holds the full field with at = 3.2)
  color?: string; // tint of the violet stars
}

// Paints the star field onto a 2D canvas context: small squares and dots, a slow deterministic twinkle on the full tier, none on lite.
export function drawStars(ctx: CanvasRenderingContext2D, o: StarPaint) {
  if (o.tier === "minimal") return;
  const base = ramp(o.t, 0, CHARGE.starIntroS) * (o.alpha ?? 1);
  if (base <= 0) return;
  const at = o.at ?? o.t;
  const zoom = starZoom(at);
  const cx = o.w / 2;
  const cy = o.h / 2;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const tint = o.color ?? "#c4b5fd";
  for (let i = 0; i < STARS.length; i++) {
    if (!starShown(i, o.tier)) continue;
    const star = STARS[i];
    const arrive = ramp(at, starAppearAt(i), starAppearAt(i) + CHARGE.starFadeS);
    if (arrive <= 0) continue;
    const twinkle = o.tier === "full" ? 0.8 + 0.2 * Math.sin(2 * Math.PI * star.hz * o.t + star.phase) : 1;
    const a = star.alpha * arrive * twinkle * base;
    if (a < 0.01) continue;
    const x = cx + (star.x * o.w - cx) * zoom;
    const y = cy + (star.y * o.h - cy) * zoom;
    ctx.globalAlpha = a;
    ctx.fillStyle = star.tint ? tint : "#ffffff";
    const s = star.size * o.dpr;
    ctx.fillRect(Math.round(x * o.dpr - s / 2), Math.round(y * o.dpr - s / 2), Math.max(1, Math.round(s)), Math.max(1, Math.round(s)));
  }
  ctx.restore();
}

// ---- 34 and 35: panels and scan on the front canvas ---------------------------------------------

export interface WheelPaint {
  t: number;
  cx: number; // device px
  cy: number;
  unit: number; // device px per wheel unit
  dpr: number;
  tier: ChargeTier;
  color: string;
}

export const RIM_UNITS = 50.5;

export function drawPanels(ctx: CanvasRenderingContext2D, o: WheelPaint) {
  if (o.tier === "minimal" || o.t < CHARGE.fromS) return;
  for (let i = 0; i < PANEL_COUNT; i++) {
    const level = panelLevel(i, o.t);
    if (level <= 0) continue;
    const [a, b] = panelArc(i);
    ctx.beginPath();
    ctx.arc(o.cx, o.cy, RIM_UNITS * o.unit, (a * Math.PI) / 180, (b * Math.PI) / 180);
    ctx.strokeStyle = o.color;
    ctx.lineCap = "round";
    ctx.globalAlpha = 0.28 * level;
    ctx.lineWidth = 3.4 * o.unit;
    ctx.stroke();
    ctx.globalAlpha = 0.9 * level;
    ctx.lineWidth = 1.1 * o.unit;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function drawScan(ctx: CanvasRenderingContext2D, o: WheelPaint) {
  if (o.tier === "minimal") return;
  const p = scanProgress(o.t);
  if (p === null) return;
  const r = 50 * o.unit;
  const y = o.cy - r + 2 * r * p;
  const trail = 22 * o.unit;
  ctx.save();
  ctx.beginPath();
  ctx.arc(o.cx, o.cy, r, 0, Math.PI * 2);
  ctx.clip();
  const a = scanAlpha(p);
  const glow = ctx.createLinearGradient(0, y - trail, 0, y);
  glow.addColorStop(0, "rgba(255,255,255,0)");
  glow.addColorStop(1, o.color);
  ctx.globalAlpha = a * 0.35;
  ctx.fillStyle = glow;
  ctx.fillRect(o.cx - r, y - trail, 2 * r, trail);
  ctx.globalAlpha = a;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(o.cx - r, y - 0.5 * Math.max(1, o.dpr), 2 * r, Math.max(1, o.dpr));
  ctx.restore();
}

// ---- 39: sway ----------------------------------------------------------------------------------

// A slow two-wave sway of the camera's size, at most swayAmp (0.4%) either way, that comes in with the charge and never stops while the wheel is centred. The camera multiplies it by (1 - fly).
export function swayAt(t: number) {
  const f = CHARGE.swayHz;
  const wave = 0.65 * Math.sin(2 * Math.PI * f * t + 0.7) + 0.35 * Math.sin(2 * Math.PI * 1.7 * f * t + 2.1);
  return CHARGE.swayAmp * wave * ramp(t, CHARGE.fromS, CHARGE.fromS + CHARGE.swayInS);
}
