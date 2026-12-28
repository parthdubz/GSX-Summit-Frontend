import { clamp01 } from "./math";
import { mulberry32 } from "./rng";
import { TTL } from "./tuning";


// Share of a letter's own flight at which its shard starts turning into the glyph.
export const MORPH_AT = 0.5;

export const letterDelay = (i: number, n: number) => (i / Math.max(1, n - 1)) * TTL.titleSpread;

// One letter's pose at progress p (0 = still at the wheel, 1 = welded in place). Pure so it can be tested.
export function letterAt(i: number, n: number, p: number) {
  const q = clamp01((p - letterDelay(i, n)) / (1 - TTL.titleSpread));
  const e = 1 - Math.pow(1 - q, 3);
  const weld = q < 0.7 ? 0 : q < 0.85 ? (q - 0.7) / 0.15 : (1 - q) / 0.15;
  const morph = clamp01((q - MORPH_AT) / (TTL.shardMorphS / (TTL.titleSeconds * (1 - TTL.titleSpread))));
  return { q, e, weld: clamp01(weld), scale: 0.35 + 0.65 * e, opacity: clamp01(q * 4), morph };
}

// Where a letter is on the way in: it leaves the wheel's centre, then lands. The offset is relative to the letter's resting centre.
export function letterOffset(e: number, from: { x: number; y: number }, rest: { x: number; y: number }, scatter: { x: number; y: number }) {
  return { x: (1 - e) * (from.x - rest.x + scatter.x), y: (1 - e) * (from.y - rest.y + scatter.y) };
}

export type Polygon = readonly [number, number, number, number, number, number, number, number];

// A jagged quad inside the glyph's box, the same on every run.
export function shardPolygon(seed: number): Polygon {
  const rnd = mulberry32(0x5a4d ^ (seed * 2654435761));
  const at = (lo: number, hi: number) => lo + rnd() * (hi - lo);
  return [at(0, 30), at(0, 25), at(65, 100), at(5, 35), at(55, 95), at(65, 100), at(5, 40), at(50, 90)];
}

// The box is generous so a finished glyph is never clipped at its edges.
const FULL: Polygon = [-50, -50, 150, -50, 150, 150, -50, 150];

export function clipFor(shard: Polygon, morph: number) {
  if (morph >= 1) return "none";
  const m = clamp01(morph);
  const pts: string[] = [];
  for (let k = 0; k < 8; k += 2) pts.push(`${(shard[k] + (FULL[k] - shard[k]) * m).toFixed(1)}% ${(shard[k + 1] + (FULL[k + 1] - shard[k + 1]) * m).toFixed(1)}%`);
  return `polygon(${pts.join(",")})`;
}

export interface Glyph {
  ch: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Position of every non-space character of the real heading, from the browser's own layout, so kerning and wrapping are the real ones.
export function measureGlyphs(source: HTMLElement): Glyph[] {
  const out: Glyph[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? "";
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i])) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      out.push({ ch: text[i], x: r.left, y: r.top, w: r.width, h: r.height });
    }
  }
  range.detach();
  return out;
}

// Lays one absolutely placed span per letter over the real heading, with the same font; the letters rest exactly where the real glyphs are, so handing back to the heading changes nothing.
export function createTitle(host: HTMLElement, source: HTMLElement) {
  const rect = source.getBoundingClientRect();
  const style = getComputedStyle(source);
  const glyphs = measureGlyphs(source);
  const wrap = document.createElement("div");
  wrap.setAttribute("aria-hidden", "true");
  wrap.dataset.introTitle = "";
  Object.assign(wrap.style, {
    position: "absolute",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    fontKerning: style.fontKerning,
    fontFeatureSettings: style.fontFeatureSettings,
    letterSpacing: style.letterSpacing,
    textTransform: style.textTransform,
    color: style.color,
    whiteSpace: "pre",
    pointerEvents: "none",
  });
  const rnd = mulberry32(0x71713);
  const spans = glyphs.map((g) => {
    const span = document.createElement("span");
    span.textContent = g.ch;
    span.style.cssText = `position:absolute;left:${(g.x - rect.left).toFixed(3)}px;top:${(g.y - rect.top).toFixed(3)}px;line-height:${g.h.toFixed(3)}px;will-change:transform,opacity;opacity:0`;
    wrap.append(span);
    return span;
  });
  host.append(wrap);

  const rest = glyphs.map((g) => ({ x: g.x + g.w / 2, y: g.y + g.h / 2 }));
  const scatter = glyphs.map(() => {
    const spread = 40 + rnd() * 90;
    const a = rnd() * Math.PI * 2;
    return { x: Math.cos(a) * spread, y: Math.sin(a) * spread, rot: (rnd() - 0.5) * 540 };
  });
  const shards = glyphs.map((_, i) => shardPolygon(i));

  return {
    count: glyphs.length,
    rest,
    setProgress(p: number, from: ReadonlyArray<{ x: number; y: number }>) {
      spans.forEach((el, i) => {
        const { e, weld, scale, opacity, morph } = letterAt(i, spans.length, p);
        const off = letterOffset(e, from[i] ?? rest[i], rest[i], scatter[i]);
        el.style.transform = e >= 1 ? "none" : `translate(${off.x.toFixed(1)}px,${off.y.toFixed(1)}px) rotate(${((1 - e) * scatter[i].rot).toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        el.style.opacity = String(opacity);
        el.style.clipPath = clipFor(shards[i], morph);
        el.style.backgroundColor = morph < 1 && opacity > 0 ? `color-mix(in srgb, currentColor ${((1 - morph) * 100).toFixed(0)}%, transparent)` : "";
        el.style.textShadow =
          weld > 0.01 ? `0 0 ${(TTL.weldGlowNear * weld).toFixed(1)}px rgba(255,255,255,${weld.toFixed(2)}), 0 0 ${(TTL.weldGlowFar * weld).toFixed(1)}px var(--color-violet-300)` : "none";
      });
    },
    destroy() {
      wrap.remove();
    },
  };
}

export type Title = ReturnType<typeof createTitle>;
