import type { Shards } from "./debris";
import { IMPACT } from "./tuning";

const TAU = Math.PI * 2;
// ---- 57: chain reaction -----------------------------------------------------------------------------------------------------------------
const wrap = (a: number) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
// How far a piece still in flight (at screen angle `a`) is pushed, in CSS pixels, by landings that happened in the last chainS seconds near it: away from the landing along the wheel's tangent, at most chainPx each and 2 x chainPx in all.
export function chainNudge(s: Shards, i: number, t: number, a: number, out: { x: number; y: number } = { x: 0, y: 0 }) {
  out.x = 0;
  out.y = 0;
  if (!IMPACT.chainPx || t >= s.t1[i]) return out;
  let push = 0;
  for (let j = 0; j < s.n; j++) {
    const tau = t - s.t1[j];
    if (j === i || tau < 0 || tau >= IMPACT.chainS) continue;
    const d = wrap(a - (s.a0[j] + s.swirl[j]));
    const near = 1 - Math.abs(d) / IMPACT.chainSpan;
    if (near <= 0) continue;
    push += Math.sign(d || 1) * near * Math.sin((Math.PI * tau) / IMPACT.chainS);
  }
  const cap = 2;
  const k = Math.max(-cap, Math.min(cap, push)) * IMPACT.chainPx;
  out.x = -Math.sin(a) * k + 0;
  out.y = Math.cos(a) * k + 0;
  return out;
}
