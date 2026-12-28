import { drawArcs } from "./arcs";
import { drawPanels, drawScan, drawStars, litPanels, starCount } from "./charge";
import { createDebris, type Debris } from "./debris";
import { createDebrisLight } from "./debrisLight";
import { createFieldLines, type FieldLines } from "./fieldLines";
import { heatColor, type Rgb } from "./heat";
import { tierValue, type Tier } from "./quality";
import { fxTime } from "./pulse";
import { createPulseFx } from "./pulseFx";
import { createSwarm } from "./swarmFx";
import { FX } from "./tuning";

// While the machine hangs frozen (the first second) the canvases redraw at 30 fps; from then on every frame.
export const drawEvery = (t: number) => (t < 1 ? Math.max(1, Math.round(60 / FX.frozenFps)) : 1);

// Redraw only when time, the camera, the heat or the layout actually changed (a paused or scrubbed-still intro costs nothing).
export const moved = (a: number, b: number, eps: number) => Math.abs(a - b) > eps;

// The two canvases of the intro. Behind the wheel: field lines, dust ring, far and mid shards. In front of it: near shards and their streaks, absorption sparks, Tesla arcs, the pulse's rings, speed lines and sparks, embers and the pre-pulse dim. One compositor clears and draws both once per frame.
export function createFx(back: HTMLCanvasElement, front: HTMLCanvasElement) {
  const bctx = back.getContext("2d");
  const fctx = front.getContext("2d");
  const lines: FieldLines = createFieldLines(back);
  const debris: Debris = createDebris(back, front);
  const light = createDebrisLight(front, back, debris);
  const pulse = createPulseFx();
  const swarm = createSwarm(back, front);
  const hot: string[] = [];
  let accent: Rgb = [196, 181, 253];
  let tier: Tier = "full";
  let dpr = 1;
  let t = 0;
  let heat = 0;
  let cx = 0;
  let cy = 0;
  let unit = 1;
  let frame = 0;
  let dirty = true;
  let w = 0;
  let h = 0;
  let starsShown = -1;
  let panelsLit = -1;

  const hotAt = (value: number) => (hot[Math.round(Math.min(1, Math.max(0, value)) * 20)] ??= heatColor(Math.round(Math.min(1, Math.max(0, value)) * 20) / 20, accent));

  return {
    lines,
    debris,
    setTier(next: Tier) {
      tier = next;
      dirty = true;
      lines.setTier(next);
      lines.setCap(Math.min(tierValue("fieldLineCap", next), window.innerWidth < 640 ? 16 : 40));
      debris.setTier(next);
      swarm.setTier(next);
    },
    setAccent(rgb: Rgb) {
      accent = rgb;
      hot.length = 0;
      debris.setAccent(rgb);
      swarm.setAccent(rgb);
      light.setAccent(rgb);
    },
    setHeat(value: number) {
      if (moved(heat, value, 0.01)) dirty = true;
      heat = value;
      debris.setHeat(value);
      swarm.setHeat(value);
    },
    setTime(seconds: number, phase: number) {
      if (moved(t, seconds, 1e-4)) dirty = true;
      t = seconds;
      debris.setTime(seconds);
      swarm.setTime(seconds);
      lines.setPhase(phase, seconds);
    },
    setCenter(x: number, y: number, pxPerUnit: number) {
      if (moved(cx, x, 0.25) || moved(cy, y, 0.25) || moved(unit, pxPerUnit, 0.002 * unit)) dirty = true;
      cx = x;
      cy = y;
      unit = pxPerUnit;
      lines.setCenter(x, y, pxPerUnit);
      debris.setCenter(x, y, pxPerUnit);
      swarm.setCenter(x, y, pxPerUnit);
    },
    setAvoid(rect: readonly number[] | null) {
      debris.setAvoid(rect);
      dirty = true;
    },
    resize(ratio: number) {
      dpr = ratio;
      lines.resize(ratio);
      front.width = Math.max(1, Math.round(front.clientWidth * ratio));
      front.height = Math.max(1, Math.round(front.clientHeight * ratio));
      debris.resize(ratio);
      w = front.clientWidth;
      h = front.clientHeight;
      swarm.resize(ratio, w, h);
      dirty = true;
    },
    // The glow the absorptions add to the core, for the CSS variable.
    get nudge() {
      return debris.nudge;
    },
    draw() {
      if (!bctx || !fctx || document.hidden) return;
      frame++;
      if (!dirty || frame % drawEvery(t) !== 0) return;
      dirty = false;
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      fctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.clearRect(0, 0, back.width, back.height);
      fctx.clearRect(0, 0, front.width, front.height);
      debris.update();
      // Stars behind everything (item 38); the count is mirrored to a data attribute only when it changes.
      drawStars(bctx, { t, w, h, dpr, tier });
      const stars = starCount(t, tier);
      if (stars !== starsShown) {
        back.dataset.stars = String(stars);
        starsShown = stars;
      }
      lines.setAttractors(debris.flightAngles, debris.flightCount);
      lines.draw();
      debris.drawBack();
      debris.drawFront();
      if (tierValue("teslaArcs", tier)) drawArcs(fctx, t, heat, cx * dpr, cy * dpr, unit * dpr, dpr, hotAt(0.7));
      // Rim panels and the one scan (items 34, 35), under the pulse's own effects.
      const paint = { t, cx: cx * dpr, cy: cy * dpr, unit: unit * dpr, dpr, tier, color: hotAt(0.8) };
      drawPanels(fctx, paint);
      drawScan(fctx, paint);
      const lit = litPanels(t);
      if (lit !== panelsLit) {
        front.dataset.panels = String(lit);
        panelsLit = lit;
      }
      pulse.draw(fctx, { t, fxt: fxTime(t), cx, cy, unit, dpr, w, h, tier, hotAt });
      light.draw({ t, cx, cy, unit, dpr, w, h, tier, heat });
      swarm.setPropEvents(debris.propEvents);
      swarm.draw(drawEvery(t));
    },
    clear() {
      lines.clear();
      debris.clear();
      light.clear();
      swarm.clear();
      bctx?.clearRect(0, 0, back.width, back.height);
      fctx?.clearRect(0, 0, front.width, front.height);
    },
    release() {
      debris.release();
      light.release();
      swarm.release();
    },
  };
}

export type Fx = ReturnType<typeof createFx>;
