"use client";

import gsap from "gsap";
import { useEffect, useRef, type RefObject } from "react";
import { BlastLayers } from "@/components/intro/BlastLayers";
import { readVar, wheelCenter } from "@/lib/intro/camera";
import { hairlineScale } from "@/lib/intro/finale";
import { clearIntroVars } from "@/lib/intro/explode";
import { createFx } from "@/lib/intro/fx";
import { createImpact } from "@/lib/intro/wheelImpact";
import { parseAccent } from "@/lib/intro/heat";
import type { IntroMode } from "@/lib/intro/introState";
import { dprFor, quality, worstTier } from "@/lib/intro/quality";
import { DUST } from "@/lib/intro/prelude";
import { registry } from "@/lib/intro/registry";
import { OPEN, TUNING } from "@/lib/intro/tuning";

export interface IntroStageProps {
  mode: IntroMode;
  lite: boolean;
  progress: RefObject<number>;
  onSkip: () => void;
}

// The black stage behind the real wheel: field lines and debris are drawn here, the wheel itself is the page's own.
export function IntroStage({ mode, lite, progress, onSkip }: IntroStageProps) {
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frontCanvas = useRef<HTMLCanvasElement>(null);
  const impactCanvas = useRef<HTMLCanvasElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const backlight = useRef<HTMLDivElement>(null);
  const titleHost = useRef<HTMLDivElement>(null);
  const full = mode === "full";
  // The short cut plays the same wheel and handoff, without the debris and field-line canvases.
  const visual = full || mode === "short";

  useEffect(() => {
    // The full cut ends its hairline early, in a bright dot that bursts into sparks (lib/intro/beats/finale.ts); the other cuts fill to the end.
    const paintBar = () => {
      const x = full ? hairlineScale(progress.current) : progress.current;
      if (bar.current) bar.current.style.transform = `scaleX(${x})`;
      if (dot.current) {
        dot.current.style.left = `${(x * 100).toFixed(2)}%`;
        dot.current.style.opacity = x >= 1 ? "0" : "1";
      }
    };
    gsap.ticker.add(paintBar);
    return () => gsap.ticker.remove(paintBar);
  }, [progress, full]);

  useEffect(() => {
    if (mode !== "short" || !root.current) return;
    registry.backlight = backlight.current;
    registry.root = root.current;
    registry.flash = flash.current;
    registry.titleHost = titleHost.current;
    registry.layers = [];
    return () => {
      registry.backlight = null;
      registry.root = null;
      registry.flash = null;
      registry.layers = [];
      registry.title?.destroy();
      registry.title = null;
      registry.titleHost = null;
      clearIntroVars();
    };
  }, [mode]);

  useEffect(() => {
    if (!full || !canvas.current || !frontCanvas.current || !impactCanvas.current || !root.current) return;
    const fx = createFx(canvas.current, frontCanvas.current);
    // Landing effects on the wheel (sparks, gaps, seams, dust, rings) live on their own canvas, drawn after the debris.
    const impact = createImpact(impactCanvas.current);
    let tier = lite ? worstTier(quality.tier(), "lite") : quality.tier();
    const applyTier = () => {
      fx.setTier(tier);
      impact.setTier(tier);
    };
    applyTier();
    const accentSource = document.querySelector<HTMLElement>("main");
    if (accentSource) {
      const accent = parseAccent(getComputedStyle(accentSource).getPropertyValue("--color-violet-300"));
      fx.setAccent(accent);
      impact.setAccent(accent);
    }
    registry.fx = fx;
    registry.lines = fx.lines;
    registry.debris = fx.debris;
    registry.impact = impact;
    registry.backlight = backlight.current;
    registry.root = root.current;
    registry.flash = flash.current;
    registry.titleHost = titleHost.current;
    // The backlight is not in this list: it outlives the pulse and fades with the fly (beats/pulse.ts).
    registry.layers = [canvas.current];

    const layout = () => {
      const dpr = dprFor(window.innerWidth, window.innerHeight, window.devicePixelRatio, tier);
      fx.resize(dpr);
      impact.resize(dpr);
      // The heading's box, so no prop hangs on top of it (read once per layout, never per frame).
      const heading = document.querySelector("main h2")?.getBoundingClientRect();
      fx.setAvoid(heading && heading.width > 0 ? [heading.left, heading.top, heading.right, heading.bottom] : null);
    };
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(root.current);
    // A frame-time drop mid-intro lowers the effects only; the timeline is untouched.
    const offTier = quality.subscribe((next) => {
      tier = worstTier(next, tier);
      applyTier();
      layout();
    });

    // The wheel moves during the intro, so the lines and debris follow it every frame. Its size is read once per layout and its place comes from the camera vars, so the frame function never reads layout.
    const page = document.querySelector<HTMLElement>("main");
    let mech: HTMLElement | null = null;
    let d = 0;
    let compact = false;
    const remeasure = new ResizeObserver(() => {
      if (mech) d = mech.offsetWidth;
    });
    // Runs until the wheel is mounted, then never again.
    const locate = () => {
      mech = document.querySelector<HTMLElement>('[data-testid="wheel-mech"]');
      if (!mech) return;
      d = mech.offsetWidth;
      compact = mech.closest<HTMLElement>("[data-wheel-frame]")?.dataset.paused === "true";
      remeasure.observe(mech);
    };
    const tick = () => {
      if (!mech) locate();
      if (page && d > 0) {
        const vw = window.innerWidth;
        const style = page.style;
        const { cx, cy, unit } = wheelCenter({
          d,
          vh: window.innerHeight,
          dx: readVar(style, "--intro-dx", vw / 2 + 0.12 * d),
          dy: readVar(style, "--intro-dy", 0),
          k: readVar(style, "--intro-k", 1.25),
          compact,
        });
        fx.setCenter(cx, cy, unit);
        impact.setCenter(cx, cy, unit);
      }
      fx.draw();
      impact.draw();
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      offTier();
      remeasure.disconnect();
      observer.disconnect();
      fx.clear();
      fx.release();
      impact.clear();
      impact.release();
      registry.fx = null;
      registry.impact = null;
      registry.backlight = null;
      registry.lines = null;
      registry.debris = null;
      registry.root = null;
      registry.flash = null;
      registry.layers = [];
      registry.title?.destroy();
      registry.title = null;
      registry.titleHost = null;
      clearIntroVars();
    };
  }, [full, lite]);

  return (
    <>
    <div
      ref={root}
      data-intro-stage
      onPointerDown={(event) => {
        event.preventDefault();
        onSkip();
      }}
      className="fixed inset-0 z-[60] touch-none overflow-hidden"
      style={{ backgroundColor: visual ? `rgb(0 0 0 / var(--intro-veil, ${TUNING.veilAlpha}))` : "#000" }}
    >
      {visual && (
        <>
          <div ref={backlight} data-intro-backlight className="pointer-events-none absolute inset-0 grid place-items-center">
            <div
              className="rounded-full"
              style={{
                width: "118vmin",
                height: "118vmin",
                background: "radial-gradient(closest-side, color-mix(in srgb, var(--heat-color, #7c3aed) 38%, transparent), color-mix(in srgb, var(--color-violet-600) 22%, transparent) 55%, transparent)",
                opacity: "calc(0.45 + var(--intro-glow, 0) * 0.55)",
              }}
            />
          </div>
          {full && <canvas ref={canvas} data-intro-canvas="back" className="absolute inset-0 h-full w-full" style={{ opacity: "calc(1 - var(--intro-fxhide, 0))" }} />}
          <div ref={titleHost} className="pointer-events-none absolute inset-0 z-[64]" />
          {full && (
            <div data-intro-readouts aria-hidden="true" className="intro-readouts pointer-events-none absolute left-0 top-1/2 z-[63]">
              {["SYNC", "CORE", "RING", "LOCK"].map((label) => (
                <p key={label} data-ro className="intro-readout">
                  <span>{label}</span>
                  <span />
                </p>
              ))}
            </div>
          )}
        </>
      )}
      <div className="absolute inset-x-0 bottom-0 z-[66] h-px bg-white/10">
        <div ref={bar} className="h-full origin-left bg-violet-300" style={{ transform: "scaleX(0)" }} />
        {full && <i ref={dot} data-intro-hair-dot aria-hidden className="absolute bottom-0 left-0 size-[5px] -translate-x-1/2 translate-y-1/2 rounded-full bg-white shadow-[0_0_8px_2px_rgb(196_181_253/0.9)]" />}
      </div>
      <button
        type="button"
        onClick={onSkip}
        aria-label="Skip intro"
        className="intro-skip absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-[66] rounded-full border border-white/60 bg-black/80 px-4 py-2 text-xs font-semibold text-white backdrop-blur-md hover:bg-white hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-200"
      >
        Skip intro
      </button>
    </div>
    {full && <canvas ref={frontCanvas} data-intro-canvas="front" aria-hidden className="pointer-events-none fixed inset-0 z-[64] h-full w-full" style={{ opacity: "calc(1 - var(--intro-fxhide, 0))" }} />}
    {full && <canvas ref={impactCanvas} data-intro-canvas="impact" aria-hidden className="pointer-events-none fixed inset-0 z-[64] h-full w-full" style={{ opacity: "calc(1 - var(--intro-fxhide, 0))" }} />}
    {/* Outside the stage so the white pulse flash covers the wheel frames (z-62/63) too. */}
    {visual && <div ref={flash} data-intro-flash aria-hidden className="pointer-events-none fixed inset-0 z-[65] bg-white opacity-0" />}
    {full && (
      <>
        {/* The opening's point of light, under the wheel frames; driven only by custom properties set from the prelude beat. */}
        <div data-intro-dot aria-hidden className="intro-dot pointer-events-none fixed left-1/2 top-1/2 z-[61]" />
        {/* The opening's small details (items 2 to 5, 9, 12 of v3/50-details.md), all driven by --op-* variables from the prelude beat. */}
        <div data-intro-open aria-hidden className="intro-open pointer-events-none fixed inset-0 z-[64] overflow-hidden">
          <div data-open-vignette className="intro-open-vignette" />
          <div data-open-dust className="intro-open-dust">
            {DUST.map((speck, i) => (
              <i key={i} style={{ "--a": `${speck.a.toFixed(1)}deg`, "--r": speck.r.toFixed(1), "--o": speck.o.toFixed(3), "--s": speck.s.toFixed(2) } as React.CSSProperties} />
            ))}
          </div>
          <div data-open-streak className="intro-open-streak" />
          <div data-open-ghost className="intro-open-ghost" />
          <div data-open-sparks className="intro-open-sparks">
            {Array.from({ length: OPEN.sparkCount }, (_, i) => (
              <i key={i} />
            ))}
          </div>
        </div>
        {/* The blast's single bright flash, above everything except the skip button. */}
        <div data-intro-blast aria-hidden className="intro-blast pointer-events-none fixed inset-0 z-[67] bg-white" />
        <BlastLayers />
      </>
    )}
    </>
  );
}
