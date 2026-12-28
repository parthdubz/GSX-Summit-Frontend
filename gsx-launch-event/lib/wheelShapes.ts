// The machinery under the wheel's UI. Wheel units: 100 wide, rim at radius 50, centre at 0,0.
export const RAD = Math.PI / 180;
export const pt = (r: number, a: number) => `${(r * Math.cos(a * RAD)).toFixed(3)} ${(r * Math.sin(a * RAD)).toFixed(3)}`;

// Annular sector with chamfered corners, so plates read as cut metal instead of rounded blobs.
export function sector(r1: number, r2: number, a1: number, a2: number, c = 0.9): string {
  const dIn = (c / r1) / RAD;
  const dOut = (c / r2) / RAD;
  return `M${pt(r1, a1 + dIn)} A${r1} ${r1} 0 0 1 ${pt(r1, a2 - dIn)} L${pt(r1 + c, a2)} L${pt(r2 - c, a2)} L${pt(r2, a2 - dOut)} A${r2} ${r2} 0 0 0 ${pt(r2, a1 + dOut)} L${pt(r2 - c, a1)} L${pt(r1 + c, a1)}Z`;
}
export const arcPath = (r: number, a1: number, a2: number) => `M${pt(r, a1)} A${r} ${r} 0 0 1 ${pt(r, a2)}`;

