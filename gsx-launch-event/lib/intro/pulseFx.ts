import type { Tier } from "./quality";
import { dimAt, makeSparks, PULSE_S, RING_COUNT, ringAt, SPEED_LINES, sparkAt, speedLineAt, type Ring, type SpeedLine } from "./pulse";
import { FX } from "./tuning";

export interface PulseState {
  t: number;
  fxt: number;
  cx: number;
  cy: number;
  unit: number;
  dpr: number;
  w: number;
  h: number;
  tier: Tier;
  hotAt: (heat: number) => string;
}

const SPARKS = { full: FX.sparkCount, lite: 16, minimal: 0 } as const;

// The pulse's canvas effects on the front canvas: the pre-pulse dim, three shock rings, the radial speed-line burst and the spark burst from the plate seams. All of it comes from the effects time, so the hit-stop pauses it.
export function createPulseFx() {
  const sparks = makeSparks(FX.sparkCount);
  const ring: Ring = { radius: 0, alpha: 0, width: 0 };
  const line: SpeedLine = { angle: 0, from: 0, to: 0, alpha: 0 };

  return {
    draw(ctx: CanvasRenderingContext2D, s: PulseState) {
      const { fxt, cx, cy, unit, dpr } = s;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const dim = dimAt(s.t);
      if (dim > 0.001) {
        ctx.globalAlpha = dim;
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, s.w * dpr, s.h * dpr);
      }
      if (fxt < PULSE_S) {
        ctx.globalAlpha = 1;
        return;
      }
      const reach = Math.hypot(Math.max(cx, s.w - cx), Math.max(cy, s.h - cy));
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      for (let i = 0; i < RING_COUNT; i++) {
        ringAt(i, fxt, ring);
        if (ring.alpha <= 0.005) continue;
        ctx.beginPath();
        ctx.arc(cx * dpr, cy * dpr, Math.max(0, ring.radius * reach * dpr), 0, Math.PI * 2);
        if (s.tier === "full") {
          ctx.globalAlpha = ring.alpha * 0.35;
          ctx.strokeStyle = s.hotAt(0.7);
          ctx.lineWidth = ring.width * 3 * unit * dpr;
          ctx.stroke();
        }
        ctx.globalAlpha = ring.alpha;
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = ring.width * unit * dpr;
        ctx.stroke();
      }

      const lines = SPEED_LINES[s.tier];
      if (lines > 0 && fxt - PULSE_S < FX.speedLineSeconds) {
        ctx.strokeStyle = s.hotAt(0.85);
        ctx.lineWidth = Math.max(1, 0.5 * unit * dpr);
        ctx.beginPath();
        let alpha = 0;
        for (let i = 0; i < lines; i++) {
          speedLineAt(i, fxt, reach / unit, line);
          if (line.alpha <= 0.01) continue;
          alpha = Math.max(alpha, line.alpha);
          const c = Math.cos(line.angle);
          const n = Math.sin(line.angle);
          ctx.moveTo((cx + c * line.from * unit) * dpr, (cy + n * line.from * unit) * dpr);
          ctx.lineTo((cx + c * line.to * unit) * dpr, (cy + n * line.to * unit) * dpr);
        }
        ctx.globalAlpha = alpha;
        ctx.stroke();
      }

      const tau = fxt - PULSE_S;
      const count = SPARKS[s.tier];
      if (count > 0 && tau < FX.sparkSeconds) {
        ctx.lineWidth = Math.max(1, 0.4 * unit * dpr);
        for (let i = 0; i < count; i++) {
          const a = sparkAt(sparks, i, tau);
          const b = sparkAt(sparks, i, Math.max(0, tau - 0.03));
          ctx.globalAlpha = (1 - a.life) * (1 - a.life);
          ctx.strokeStyle = s.hotAt(0.8 + 0.2 * a.life);
          ctx.beginPath();
          ctx.moveTo((cx + b.x * unit) * dpr, (cy + b.y * unit) * dpr);
          ctx.lineTo((cx + a.x * unit) * dpr, (cy + a.y * unit) * dpr);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    },
  };
}
