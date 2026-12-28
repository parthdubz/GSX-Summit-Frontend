export type Rgb = readonly [number, number, number];

const COLD: Rgb = [14, 124, 134];
const WARM: Rgb = [63, 215, 224];
const WHITE: Rgb = [255, 255, 255];
const FALLBACK_ACCENT: Rgb = [168, 85, 247];

const toLinear = (c: number) => Math.pow(c / 255, 2.2);
const toSrgb = (l: number) => Math.round(255 * Math.pow(l, 1 / 2.2));

// Mixed in linear light so the middle of each ramp stays bright instead of going muddy.
const mixRgb = (a: Rgb, b: Rgb, k: number): Rgb => [0, 1, 2].map((i) => toSrgb(toLinear(a[i]) + (toLinear(b[i]) - toLinear(a[i])) * k)) as unknown as Rgb;
const css = ([r, g, b]: Rgb) => `rgb(${r}, ${g}, ${b})`;

export function heatRgb(value: number, accent: Rgb = WHITE): Rgb {
  const h = Math.min(1, Math.max(0, value));
  if (h <= 0.45) return mixRgb(COLD, WARM, h / 0.45);
  if (h <= 0.8) return mixRgb(WARM, WHITE, (h - 0.45) / 0.35);
  return mixRgb(WHITE, accent, (h - 0.8) / 0.2);
}

// Cold teal, to ice blue, to white-hot, then cooling into the section accent at 1.
export const heatColor = (value: number, accent: Rgb = WHITE): string => css(heatRgb(value, accent));

// Relative luminance, 0 to 1.
export const luminance = ([r, g, b]: Rgb) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

// Darkens a colour just enough to stay under a luminance ceiling, keeping its hue.
export function limitLuma(rgb: Rgb, max: number): Rgb {
  const y = luminance(rgb);
  if (y <= max) return rgb;
  const f = Math.pow(max / y, 1 / 2.2);
  return rgb.map((c) => Math.floor(c * f)) as unknown as Rgb;
}

// The core never reaches flat white before the pulse: the ceiling is 92% luminance and lifts to 100% only over the last 5% of heat.
export const CORE_LUMA_CAP = 0.92;
export const coreCap = (h: number) => CORE_LUMA_CAP + (1 - CORE_LUMA_CAP) * Math.min(1, Math.max(0, (h - 0.95) / 0.05));

export function glowColor(value: number, accent: Rgb = WHITE): string {
  const h = Math.min(1, Math.max(0, value));
  return css(limitLuma(heatRgb(h, accent), coreCap(h)));
}

// The brighter centre stop of the core gradient: the heat colour lifted halfway to white, under the same ceiling.
export function coreColor(value: number, accent: Rgb = WHITE): string {
  const h = Math.min(1, Math.max(0, value));
  return css(limitLuma(mixRgb(heatRgb(h, accent), WHITE, 0.5), coreCap(h)));
}

export function parseAccent(raw: string): Rgb {
  const text = raw.trim();
  const hex = text.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgb = text.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return FALLBACK_ACCENT;
}

export function setHeat(el: HTMLElement | null, value: number, accent: Rgb = WHITE) {
  const h = Math.min(1, Math.max(0, value));
  el?.style.setProperty("--heat", h.toFixed(3));
  el?.style.setProperty("--heat-color", glowColor(h, accent));
  el?.style.setProperty("--heat-core", coreColor(h, accent));
}

const ramp = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

// Heat as a function of time: piecewise linear through the milestone table, so scrubbing and playing agree.
export function heatAt(t: number, keys: ReadonlyArray<{ at: number; to: number; duration: number }>) {
  let value = 0;
  for (const key of keys) {
    if (t <= key.at) break;
    value += (key.to - value) * ramp(t, key.at, key.at + key.duration);
  }
  return value;
}

export const CHARGE_START = 0.08;

// The core's brightness in steps as the groups land: plates 20%, rails 40%, teeth 70%, then fully lit when the pull ends.
export function coreCharge(t: number, stops: ReadonlyArray<{ at: number; level: number }>) {
  let at = 0;
  let level = CHARGE_START;
  for (const stop of stops) {
    if (t < stop.at) return level + (stop.level - level) * ramp(t, at, stop.at);
    at = stop.at;
    level = stop.level;
  }
  return level;
}

// A lub-dub bump, 0 to 1, over one cycle.
export function beatShape(x: number) {
  const f = x - Math.floor(x);
  const bump = (c: number, w: number) => Math.exp(-(((f - c) / w) ** 2));
  return Math.min(1, bump(0.07, 0.06) + 0.55 * bump(0.3, 0.06));
}

export const BEAT = { from: 1, to: 3.2, slow: 0.83, fast: 0.52, amp: 0.08 } as const;

// Heartbeat scale: the period shrinks linearly from 830 to 520 ms, so the phase is the integral of 1/period and the beat never jumps.
export function heartbeat(t: number) {
  if (t < BEAT.from || t >= BEAT.to) return 1;
  const span = BEAT.to - BEAT.from;
  const elapsed = t - BEAT.from;
  const period = BEAT.slow + (BEAT.fast - BEAT.slow) * (elapsed / span);
  const phase = ((span / (BEAT.fast - BEAT.slow)) * Math.log(period / BEAT.slow));
  return 1 + BEAT.amp * beatShape(phase);
}
