"use client";
import { clamp01 as clamp } from "@/lib/intro/math";

import gsap from "gsap";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { introClock } from "@/lib/intro/clock";
import {
  BRACKET_FAR,
  BRACKET_NEAR,
  BRACKET_SIGNS,
  COIL_COUNT,
  LED_COUNT,
  MIN_FLIP_MS,
  PISTON_ANGLES,
  PULSES,
  bezelPath,
  bracketPath,
  coilPath,
  heartbeatPeriod,
  heartbeatScale,
  heatStage,
  ledPos,
  tickPath,
  windingPath,
} from "@/lib/intro/reactorGeometry";

export interface ReactorCoreHandle {
  pulse(i: 0 | 1 | 2): void;
  charge(v: number): void;
  setCoil(i: number, on: boolean): void;
  release(): void;
  setBrackets(locked: boolean): void;
  setStatus(i: number, ok: boolean): void;
  arm(): void;
  scan(): void;
}

interface Props {
  lite?: boolean;
  onCoilClick?: (i: number) => void;
  onPulse?: (i: 0 | 1 | 2) => void;
  onRelease?: () => void;
}

const RED = "#ff3b3b";
const GREEN = "#3dff8a";
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export const ReactorCore = forwardRef<ReactorCoreHandle, Props>(function ReactorCore({ lite = false, onCoilClick, onPulse, onRelease }, ref) {
  const svg = useRef<SVGSVGElement>(null);
  const callbacks = useRef({ onCoilClick, onPulse, onRelease });
  const state = useRef({ charge: 0, target: 0, dim: 1, beatMs: 0, released: false, armed: false, locked: false, flips: new Array<number>(COIL_COUNT).fill(0) });

  useEffect(() => {
    callbacks.current = { onCoilClick, onPulse, onRelease };
  });

  useEffect(() => {
    const root = svg.current;
    if (!root) return;
    const tracked = state.current;
    const brackets = Array.from(root.querySelectorAll<SVGElement>("[data-bracket]"));
    brackets.forEach((el, k) => {
      const [sx, sy] = BRACKET_SIGNS[k];
      gsap.set(el, { x: sx * BRACKET_FAR, y: sy * BRACKET_FAR, rotation: 4, opacity: 0, transformOrigin: "0 0" });
    });
    return () => {
      gsap.killTweensOf(root.querySelectorAll("*"));
      gsap.killTweensOf(tracked);
    };
  }, []);

  useEffect(() => {
    const root = svg.current;
    if (!root) return;
    const beat = root.querySelector<SVGGElement>("[data-beat]");
    const core = root.querySelector<SVGCircleElement>("[data-core]");
    const glow = root.querySelector<SVGCircleElement>("[data-glow]");
    const dash = root.querySelector<SVGCircleElement>("[data-dash]");

    const tick = (_time: number, deltaMs: number) => {
      const s = state.current;
      s.charge += (s.target - s.charge) * (1 - Math.pow(0.8, deltaMs / 16.7));
      s.beatMs += deltaMs * introClock.scale;

      let pulseScale = 1;
      if (!s.released) {
        const period = heartbeatPeriod(s.charge);
        const phase = lite ? (s.beatMs < 360 ? s.beatMs : 360) : s.beatMs % period;
        pulseScale = heartbeatScale(phase);
      }
      if (beat) beat.style.transform = `scale(${pulseScale.toFixed(4)})`;
      core?.setAttribute("r", (6.4 + 1.6 * s.charge).toFixed(3));
      glow?.setAttribute("opacity", ((0.18 + 0.45 * s.charge + (pulseScale - 1) * 1.6) * s.dim).toFixed(3));
      dash?.setAttribute("transform", `rotate(${(-s.charge * 180).toFixed(1)})`);
      root.style.setProperty("--rc-charge", (s.charge * s.dim).toFixed(3));
      root.style.setProperty("--rc-dim", s.dim.toFixed(3));
      const stage = heatStage(parseFloat(getComputedStyle(root).getPropertyValue("--heat")) || 0);
      if (root.dataset.stage !== stage) root.dataset.stage = stage;
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [lite]);

  useImperativeHandle(
    ref,
    () => {
      const root = () => svg.current;
      const all = <T extends SVGElement>(sel: string) => Array.from(root()?.querySelectorAll<T>(sel) ?? []);
      return {
        pulse(i) {
          const el = root();
          if (!el) return;
          const { strength, ms } = PULSES[i];
          callbacks.current.onPulse?.(i);
          gsap.fromTo(el.querySelector("[data-pulse]"), { scale: 1 }, { scale: 1 + 0.18 * strength, svgOrigin: "0 0", duration: ms / 2000, yoyo: true, repeat: 1, ease: "power2.out", overwrite: "auto" });
          gsap.fromTo(el.querySelector("[data-ring]"), { attr: { r: 6 }, opacity: 0.35 + 0.65 * strength }, { attr: { r: 15 }, opacity: 0, duration: ms / 1000, ease: "power2.out", overwrite: "auto" });
          if (!lite) {
            all("[data-piston]").forEach((p) => {
              gsap.timeline().fromTo(p, { attr: { x: 12.6 } }, { attr: { x: 15 }, duration: 0.18, ease: "power4.out" }).to(p, { attr: { x: 12.6 }, duration: 0.35, ease: "power2.inOut" });
            });
          }
        },
        charge(v) {
          state.current.target = clamp(v);
        },
        setCoil(i, on) {
          const el = all<SVGGElement>("[data-coil]")[i];
          const s = state.current;
          if (!el || (el.dataset.on === "true") === on) return;
          const now = performance.now();
          if (s.flips[i] > 0 && now - s.flips[i] < MIN_FLIP_MS) return;
          s.flips[i] = now;
          el.dataset.on = String(on);
          if (on) {
            callbacks.current.onCoilClick?.(i);
            gsap.fromTo(el, { scale: 1.18, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.16, ease: "power2.out", overwrite: "auto" });
          }
        },
        release() {
          const s = state.current;
          if (s.released) return;
          s.released = true;
          s.charge = 1;
          s.target = 1;
          s.dim = 1.6;
          gsap.to(s, { dim: 0.15, duration: 0.15, ease: "power2.out", delay: 0.017 });
          callbacks.current.onRelease?.();
        },
        setBrackets(locked) {
          const s = state.current;
          if (locked === s.locked) return;
          s.locked = locked;
          all("[data-bracket]").forEach((el, k) => {
            const [sx, sy] = BRACKET_SIGNS[k];
            if (locked) {
              gsap.timeline({ overwrite: "auto" }).to(el, { x: sx * 16.2, y: sy * 16.2, rotation: 0, opacity: 1, duration: 0.08, ease: "power4.out" }).to(el, { x: sx * BRACKET_NEAR, y: sy * BRACKET_NEAR, duration: 0.08 });
            } else {
              gsap.to(el, { x: sx * BRACKET_FAR, y: sy * BRACKET_FAR, opacity: 0, duration: 0.3, ease: "power2.in", overwrite: "auto" });
            }
          });
        },
        setStatus(i, ok) {
          const led = all<SVGCircleElement>("[data-led]")[i];
          if (!led || (led.dataset.ok === "true") === ok) return;
          led.dataset.ok = String(ok);
          gsap.to(led, { fill: ok ? GREEN : RED, duration: 0.12, overwrite: "auto" });
        },
        arm() {
          const s = state.current;
          if (s.armed) return;
          s.armed = true;
          const items = all("[data-bracket]");
          if (lite) {
            items.forEach((el, k) => {
              const [sx, sy] = BRACKET_SIGNS[k];
              gsap.to(el, { x: sx * BRACKET_NEAR, y: sy * BRACKET_NEAR, rotation: 0, opacity: 1, duration: 0.2 });
            });
            s.locked = true;
            return;
          }
          items.forEach((el, k) => {
            const [sx, sy] = BRACKET_SIGNS[k];
            gsap.to(el, { x: sx * BRACKET_NEAR, y: sy * BRACKET_NEAR, rotation: 0, opacity: 1, duration: 0.42, delay: k * 0.06, ease: "expo.out" });
          });
        },
        scan() {
          if (lite) return;
          const bar = root()?.querySelector("[data-scan]");
          if (!bar) return;
          gsap.fromTo(bar, { y: -12, opacity: 1 }, { y: 12, duration: 0.9, ease: "sine.inOut", onComplete: () => void gsap.set(bar, { opacity: 0 }) });
        },
      };
    },
    [lite],
  );

  return (
    <svg ref={svg} data-testid="reactor-core" viewBox="-50 -50 100 100" className="rc absolute inset-0 h-full w-full" aria-hidden="true" style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id="rc-bezel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2a2247" />
          <stop offset="0.5" stopColor="#0b0818" />
          <stop offset="1" stopColor="#3b3262" />
        </linearGradient>
        <radialGradient id="rc-core">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.35" style={{ stopColor: "var(--heat-color, #3fd7e0)" }} />
          <stop offset="1" style={{ stopColor: "var(--heat-color, #3fd7e0)", stopOpacity: 0 }} />
        </radialGradient>
        <linearGradient id="rc-steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8a86a8" />
          <stop offset="1" stopColor="#2a2640" />
        </linearGradient>
        <linearGradient id="rc-wake" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.14" />
        </linearGradient>
        <clipPath id="rc-clip">
          <circle r="12" />
        </clipPath>
      </defs>

      <circle data-glow r="9" fill="url(#rc-core)" opacity="0.18" style={{ mixBlendMode: "screen" }} />
      <path d={bezelPath(15, 12.6)} fill="url(#rc-bezel)" fillRule="evenodd" stroke="rgb(205 180 255 / 0.5)" strokeWidth="0.3" />
      <path d={tickPath()} stroke="rgb(205 180 255 / 0.5)" strokeWidth="0.12" fill="none" />
      <circle data-dash r="12.4" fill="none" stroke="rgb(205 180 255 / 0.4)" strokeWidth="0.18" strokeDasharray="1.2 1.6" />

      {!lite &&
        PISTON_ANGLES.map((a) => (
          <g key={a} transform={`rotate(${a})`}>
            <rect data-piston x="12.6" y="-0.7" width="2.6" height="1.4" rx="0.2" fill="url(#rc-steel)" />
          </g>
        ))}

      {range(COIL_COUNT).map((i) => (
        <g key={i} className="rc-coil" data-coil={i} data-on="false">
          <path className="rc-coil-body" d={coilPath(i)} />
          <path className="rc-wind" d={windingPath(i)} />
        </g>
      ))}

      <g data-pulse>
        <g data-beat>
          <circle data-core r="6.4" fill="url(#rc-core)" />
          <circle r="2.4" fill="#fff" opacity="0.9" />
        </g>
      </g>
      <circle data-ring r="6" fill="none" stroke="var(--heat-color, #3fd7e0)" strokeWidth="0.4" opacity="0" />

      {range(LED_COUNT).map((i) => {
        const [x, y] = ledPos(i);
        return <circle key={i} data-led={i} data-ok="false" cx={x} cy={y} r="0.7" fill={RED} />;
      })}

      {BRACKET_SIGNS.map((_, k) => (
        <path key={k} data-bracket={k} d={bracketPath(k)} fill="none" stroke="rgb(205 180 255 / 0.8)" strokeWidth="0.5" />
      ))}

      {!lite && (
        <g clipPath="url(#rc-clip)">
          <rect data-scan x="-12" y="-0.25" width="24" height="0.5" fill="#fff" opacity="0" />
        </g>
      )}
    </svg>
  );
});
