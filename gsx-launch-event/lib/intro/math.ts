// Small numeric helpers the intro used to copy into a dozen files. One home, so a fix lands once.

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

// Distance in pixels from the wheel's centre to the screen edge along an angle. g only needs the screen box and the centre.
export function edgePx(a: number, g: { w: number; h: number; cx: number; cy: number }) {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const tx = dx > 1e-6 ? (g.w - g.cx) / dx : dx < -1e-6 ? -g.cx / dx : Infinity;
  const ty = dy > 1e-6 ? (g.h - g.cy) / dy : dy < -1e-6 ? -g.cy / dy : Infinity;
  return Math.max(1, Math.min(tx, ty));
}
