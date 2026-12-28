export const COIL_COUNT = 12;
export const LED_COUNT = 8;
export const MIN_FLIP_MS = 350;

export const PULSES = [
  { strength: 0.35, ms: 420, at: 0.2 },
  { strength: 0.55, ms: 460, at: 0.62 },
  { strength: 1, ms: 700, at: 1 },
] as const;

const COIL_APEX_R = 7.4;
const COIL_BASE_R = 12;
const COIL_HALF_ARC = 11;

export const BRACKET_FAR = 30;
export const BRACKET_NEAR = 17;
export const PISTON_ANGLES = [45, 135, 225, 315] as const;

const f = (n: number) => n.toFixed(3);

export function pt(r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [r * Math.cos(a), r * Math.sin(a)];
}

export const coilCenter = (i: number, n = COIL_COUNT) => -90 + i * (360 / n);

// Clockwise from the top: coil 0 sits at -90 degrees and the angle only grows.
export const coilAngles = (i: number, n = COIL_COUNT): [number, number] => [coilCenter(i, n) - COIL_HALF_ARC, coilCenter(i, n) + COIL_HALF_ARC];

export function coilPath(i: number, n = COIL_COUNT): string {
  const c = coilCenter(i, n);
  const [ax, ay] = pt(COIL_APEX_R, c);
  const [lx, ly] = pt(COIL_BASE_R, c - COIL_HALF_ARC);
  const [rx, ry] = pt(COIL_BASE_R, c + COIL_HALF_ARC);
  return `M${f(ax)} ${f(ay)}L${f(lx)} ${f(ly)}A${COIL_BASE_R} ${COIL_BASE_R} 0 0 1 ${f(rx)} ${f(ry)}Z`;
}

// Three copper windings parallel to the base plus the pole shoe, merged into one path per coil.
export function windingPath(i: number, n = COIL_COUNT): string {
  const c = coilCenter(i, n);
  const arc = (r: number, half: number) => {
    const [x1, y1] = pt(r, c - half);
    const [x2, y2] = pt(r, c + half);
    return `M${f(x1)} ${f(y1)}A${r} ${r} 0 0 1 ${f(x2)} ${f(y2)}`;
  };
  const half = (r: number) => (COIL_HALF_ARC * (r - COIL_APEX_R)) / (COIL_BASE_R - COIL_APEX_R) * 0.78;
  return [9, 10, 11].map((r) => arc(r, half(r))).join("") + arc(7.6, 1.6);
}

export function bezelPath(outer: number, inner: number): string {
  const ring = (r: number) => `M${r} 0A${r} ${r} 0 1 0 ${-r} 0A${r} ${r} 0 1 0 ${r} 0Z`;
  return ring(outer) + ring(inner);
}

export function tickPath(): string {
  let d = "";
  for (let k = 0; k < 60; k++) {
    const long = k % 5 === 0;
    const [x1, y1] = pt(14.1, k * 6);
    const [x2, y2] = pt(14.1 + (long ? 0.9 : 0.45), k * 6);
    d += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
  }
  return d;
}

export const BRACKET_SIGNS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

// An L whose corner is the local origin; the arms point back toward the other corners.
export function bracketPath(corner: number): string {
  const [sx, sy] = BRACKET_SIGNS[corner % 4];
  return `M${-sx * 5} 0L0 0L0 ${-sy * 5}`;
}

export const ledPos = (i: number) => pt(13.8, 22.5 + i * 45);

export type HeatStage = "charging" | "hot" | "over";
export const heatStage = (h: number): HeatStage => (h < 0.35 ? "charging" : h <= 0.8 ? "hot" : "over");

export const coilOnAt = (i: number) => 1.05 + i * 0.075;
export const ledOnAt = (i: number) => 1.4 + (i * 0.8) / (LED_COUNT - 1);

// Lub-dub: sharp rise, settle, small second beat, rest. 360 ms in total.
export function heartbeatScale(ms: number): number {
  if (ms < 0 || ms >= 360) return 1;
  const ease = (t: number) => 1 - (1 - t) * (1 - t);
  if (ms < 70) return 1 + 0.12 * ease(ms / 70);
  if (ms < 160) return 1.12 - 0.12 * ((ms - 70) / 90);
  if (ms < 220) return 1 + 0.07 * ((ms - 160) / 60);
  return 1.07 - 0.07 * ((ms - 220) / 140);
}

export function heartbeatPeriod(charge: number): number {
  const k = Math.min(1, Math.max(0, (charge - 0.3) / 0.4));
  return 830 + (520 - 830) * k;
}
