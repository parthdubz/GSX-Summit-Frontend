import { clamp01 } from "./math";
import { distanceHeat } from "./debrisLight";
import { DEBRIS, LIGHT } from "./tuning";

// Light on the props (docs/intro-debris-1000-ideas.md, items 531, 536): how warm a prop looks near the core and where its cast shadow falls. Pure functions of the prop's distance from the core; nothing here allocates, so the draw loop can call them every frame.

const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};

// Strength (0 to propHeat) of the warm wash at `rUnits` wheel units from the core: full at the core, gone at the far rim. It follows debrisLight's distanceHeat, so props warm up where the shards do.
export const propHeat = (rUnits: number) => DEBRIS.propHeat * (1 - distanceHeat(rUnits)) ** 2;

export interface PropShade {
  dx: number;
  dy: number;
  alpha: number;
  scale: number;
}
export const newPropShade = (): PropShade => ({ dx: 0, dy: 0, alpha: 0, scale: 1 });

// The same law as debrisLight's shadowPose (the light is at the core, the shadow lies a fifth further out, a little larger, fading as the piece reaches the core and when it is close in), with the offset shortened for small props (`size` is the prop's radius in wheel units: 3 is tiny, 11 is big).
export function propShade(x: number, y: number, e: number, rUnits: number, size: number, out: PropShade): PropShade {
  const reach = 0.5 + 0.5 * clamp01((size - 3) / 8);
  out.dx = x * 0.2 * reach;
  out.dy = y * 0.2 * reach;
  out.scale = 1 + 0.15 * reach;
  out.alpha = LIGHT.shadowAlpha * DEBRIS.propShadow * (1 - 0.6 * e) * smooth((rUnits - 6) / 18);
  return out;
}
