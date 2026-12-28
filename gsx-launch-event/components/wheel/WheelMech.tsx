"use client";

import { useEffect, useRef, useSyncExternalStore, type MutableRefObject } from "react";
import { crossings } from "@/lib/gears";
import { createSparks } from "@/lib/sparks";
import { getShockwave, subscribePreference } from "@/lib/perfMode";
import { wheelBus } from "@/lib/wheelBus";
import { RAD, arcPath, pt, sector } from "@/lib/wheelShapes";

// The machinery under the wheel's UI. Wheel units: 100 wide, rim at radius 50, centre at 0,0.
// Deterministic jagged crack so every plate keeps its own pattern between renders.
function crackPath(k: number): string {
  let seed = k * 97 + 13;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let a = k * 30 + 15 + (rnd() - 0.5) * 6;
  const points: string[] = [];
  let branch = "";
  for (let i = 0; i < 6; i++) {
    a += (rnd() - 0.5) * 5;
    points.push(pt(44.3 + i * 0.95, a));
    if (i === 2) branch = `M${pt(46.2, a)} L${pt(47.5, a + 3.6)} L${pt(48.1, a + 2.4)}`;
  }
  return `M${points.join(" L")} ${branch}`;
}

const ARMOR_INNER = 43.6;
const ARMOR_TOPS = [49.6, 48.7, 49.9, 48.9];
const ARMOR = Array.from({ length: 12 }, (_, k) => {
  const a1 = k * 30 + 1.6;
  const a2 = a1 + 26.8;
  const top = ARMOR_TOPS[k % 4];
  const boltR = (ARMOR_INNER + top) / 2 + 0.2;
  return {
    plate: sector(ARMOR_INNER, top, a1, a2, 1.1),
    crack: crackPath(k),
    rivets: k % 3 === 1 ? [a1 + 9, (a1 + a2) / 2, a2 - 9].map((a) => ({ x: 45 * Math.cos(a * RAD), y: 45 * Math.sin(a * RAD) })) : [],
    panel: arcPath((ARMOR_INNER + top) / 2 - 0.9, a1 + 4, a2 - 4),
    bolts: [a1 + 4.4, a2 - 4.4].map((a) => ({ x: boltR * Math.cos(a * RAD), y: boltR * Math.sin(a * RAD) })),
  };
});
const PIPE_R = 31;
const COLLARS = Array.from({ length: 6 }, (_, k) => sector(PIPE_R - 1.9, PIPE_R + 1.9, k * 60 + 22, k * 60 + 29, 0.5));
const VALVES = [30, 150, 270].map((a) => ({ x: PIPE_R * Math.cos(a * RAD), y: PIPE_R * Math.sin(a * RAD) }));
const RAILS = Array.from({ length: 6 }, (_, k) => sector(36.2, 39.8, k * 60 + 8, k * 60 + 52, 1.1));
const TEETH = Array.from({ length: 24 }, (_, k) => sector(16.8, 19.6, k * 15 + 2.5, k * 15 + 12.5, 0.45));
const HOUSING_BOLTS = Array.from({ length: 8 }, (_, k) => ({ x: 14.2 * Math.cos(k * 45 * RAD), y: 14.2 * Math.sin(k * 45 * RAD) }));
const LED_BRIGHT = Array.from({ length: 6 }, (_, k) => arcPath(24.8, k * 60 + 13, k * 60 + 47));
const LED_DIM = Array.from({ length: 6 }, (_, k) => arcPath(21.6, k * 60 + 38, k * 60 + 58));

// Radial direction and spin for a part when the intro blows the wheel apart; unused at rest.
const intro = (angle: number, spin: number) =>
  ({ "--ax": Math.cos(angle * RAD).toFixed(3), "--ay": Math.sin(angle * RAD).toFixed(3), "--spin": spin }) as React.CSSProperties;

const RIM_TEXT = "GSX / LAUNCH CORE  •  MK-VI  •  ".repeat(7);
const STEAM = Array.from({ length: 6 }, (_, k) => {
  const a = (k * 60 + 30) * RAD;
  return { x: 47.2 * Math.cos(a), y: 47.2 * Math.sin(a), dx: 7 * Math.cos(a), dy: 7 * Math.sin(a), delay: 0.05 + k * 0.05 };
});
const RADAR = `M0 0 L${pt(14.8, -55)} A14.8 14.8 0 0 1 ${pt(14.8, 0)}Z`;

const CONTACTS = Array.from({ length: 11 }, (_, i) => -75 + i * 15);
const SEAM_PITCH = 30;
const IDLE_DEG_PER_S = 6;
const SURGE_MS = [9000, 14000] as const;
const SPARK_MS = [2500, 5000] as const;
const CONTACT_R = 46.6;

type WheelMechProps = {
  compact: boolean;
  // Weak device or reduced motion: the machinery still follows the wheel, but nothing idles and nothing sparks.
  quiet: boolean;
  hoverRef: MutableRefObject<boolean>;
  burstRef: MutableRefObject<((clientX: number, clientY: number) => void) | null>;
  // The committed section; a change sends a shockwave and steam through the machinery.
  pulse: number;
};

export function WheelMech({ compact, quiet, hoverRef, burstRef, pulse }: WheelMechProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const armorRef = useRef<SVGGElement | null>(null);
  const railRef = useRef<SVGGElement | null>(null);
  const housingRef = useRef<SVGGElement | null>(null);
  const pipeRef = useRef<SVGGElement | null>(null);
  const glintRef = useRef<SVGGElement | null>(null);
  const radarRef = useRef<SVGGElement | null>(null);
  const heatRefs = useRef<(SVGPathElement | null)[]>([]);
  const crackRefs = useRef<(SVGPathElement | null)[]>([]);
  const animated = !compact && !quiet;
  const shockwaveOn = useSyncExternalStore(subscribePreference, getShockwave, () => true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let idle = 0;
    // Each part turns at its own rate from the wheel's angle, so the layers visibly slide past each other.
    const render = (wheel: number) => {
      const armor = wheel * 0.25 + idle;
      armorRef.current?.setAttribute("transform", `rotate(${armor})`);
      railRef.current?.setAttribute("transform", `rotate(${-wheel * 0.15 - idle * 0.6})`);
      housingRef.current?.setAttribute("transform", `rotate(${wheel * 0.8 - idle * 2})`);
      pipeRef.current?.setAttribute("transform", `rotate(${wheel * 0.1 + idle * 0.4})`);
      glintRef.current?.setAttribute("transform", `rotate(${idle * 5 - 40})`);
      radarRef.current?.setAttribute("transform", `rotate(${idle * 18})`);
      return armor;
    };

    if (!animated) {
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
      render(wheelBus.rotation);
      return wheelBus.subscribe(render);
    }

    const sparks = createSparks(canvas);
    const resize = () => sparks.resize(Math.min(window.devicePixelRatio || 1, 1.5));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const toPx = (r: number, a: number) => ({
      x: ((r * Math.cos(a * RAD) + 50) / 100) * canvas.width,
      y: ((r * Math.sin(a * RAD) + 50) / 100) * canvas.height,
    });
    // A spark heats the plate under it; the heat cools back to nothing over about a second.
    const plates = heatRefs.current;
    const cracks = crackRefs.current;
    const heat = new Array<number>(ARMOR.length).fill(0);
    let armorNow = 0;
    const heatPlate = (a: number) => {
      const index = Math.floor((((a - armorNow) % 360) + 360) % 360 / 30);
      heat[index] = 1;
    };
    const pick = () => CONTACTS[Math.floor(Math.random() * CONTACTS.length)];

    burstRef.current = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      sparks.burst(((clientX - rect.left) / rect.width) * canvas.width, ((clientY - rect.top) / rect.height) * canvas.height);
    };

    let color = "rgb(196,181,253)";
    let boost = 1;
    let last = performance.now();
    let nextSurge = last + SURGE_MS[0];
    let nextSpark = last + SPARK_MS[0];
    let previousArmor = render(wheelBus.rotation);
    let frame = 0;

    const emit = (a: number, strength: number, force: boolean) => {
      const { x, y } = toPx(CONTACT_R, a);
      sparks.spark(x, y, a * RAD, strength, force);
      heatPlate(a);
    };

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      boost += ((hoverRef.current ? 2.2 : 1) - boost) * 0.08;
      idle += IDLE_DEG_PER_S * boost * dt;
      const armor = render(wheelBus.rotation);
      armorNow = armor;
      heat.forEach((value, i) => {
        if (value === 0) return;
        const next = value > 0.01 ? value * 0.95 : 0;
        heat[i] = next;
        plates[i]?.setAttribute("fill-opacity", (next * 0.5).toFixed(3));
      });
      // The plate facing the active icon (0 degrees) glows with cracks that pulse; sparked plates flash theirs.
      const facing = Math.floor((((0 - armor) % 360) + 360) % 360 / 30);
      const pulse = 0.5 + 0.2 * Math.sin(now / 260);
      cracks.forEach((el, i) => el?.setAttribute("opacity", Math.max(heat[i], i === facing ? pulse : 0).toFixed(3)));
      sparks.beginFrame();

      if (rootRef.current) color = getComputedStyle(rootRef.current).getPropertyValue("--color-violet-300").trim() || color;

      // A plate seam sliding past the contacts throws sparks; faster turning throws harder ones.
      if (crossings(previousArmor, armor, SEAM_PITCH)) {
        const strength = Math.abs(armor - previousArmor) > 0.8 ? 1.4 : 1;
        emit(pick(), strength, false);
        emit(pick(), strength, false);
      }
      previousArmor = armor;

      if (now > nextSpark) {
        nextSpark = now + SPARK_MS[0] + Math.random() * (SPARK_MS[1] - SPARK_MS[0]);
        emit(pick(), 1, true);
      }
      if (now > nextSurge) {
        nextSurge = now + SURGE_MS[0] + Math.random() * (SURGE_MS[1] - SURGE_MS[0]);
        CONTACTS.forEach((a, i) => {
          if (i % 2 === 0) emit(a, 1.3, true);
        });
      }

      sparks.draw(dt, color);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      plates.forEach((el) => el?.setAttribute("fill-opacity", "0"));
      cracks.forEach((el) => el?.setAttribute("opacity", "0"));
      observer.disconnect();
      burstRef.current = null;
      sparks.clear();
    };
  }, [animated, hoverRef, burstRef]);

  const edge = "rgb(205 180 255 / 0.4)";

  return (
    <>
    <div
      ref={rootRef}
      aria-hidden="true"
      data-testid="wheel-mech"
      className="pointer-events-none absolute inset-0 animate-[ring-in_1s_ease-out_0.4s_backwards] transition-opacity duration-500"
      style={{ opacity: compact ? 0.2 : 1 }}
    >
      <svg viewBox="-50 -50 100 100" className="absolute inset-0 h-full w-full overflow-visible">
        <defs>
          <radialGradient id="wm-plate" cx="0.5" cy="0.3" r="0.85">
            <stop offset="0" stopColor="#2c2549" />
            <stop offset="0.55" stopColor="#16112b" />
            <stop offset="1" stopColor="#080614" />
          </radialGradient>
          <linearGradient id="wm-rail" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1f1938" />
            <stop offset="1" stopColor="#090714" />
          </linearGradient>
          <radialGradient id="wm-core">
            <stop offset="0" stopColor="#05040c" />
            <stop offset="0.7" stopColor="#120e24" />
            <stop offset="1" stopColor="#2a2247" />
          </radialGradient>
          <radialGradient id="wm-heat">
            <stop offset="0" style={{ stopColor: "var(--heat-core, #fff)" }} />
            <stop offset="0.4" style={{ stopColor: "var(--heat-color, #3fd7e0)" }} />
            <stop offset="1" style={{ stopColor: "var(--heat-color, #3fd7e0)", stopOpacity: 0 }} />
          </radialGradient>
          <filter id="wm-soft" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="0.8" />
          </filter>
          <clipPath id="wm-core-clip">
            <circle r="15.2" />
          </clipPath>
          <pattern id="wm-scanlines" patternUnits="userSpaceOnUse" width="2" height="1.1">
            <rect width="2" height="0.35" fill="#fff" />
          </pattern>
          <path id="wm-rim-path" d="M-47.6 0A47.6 47.6 0 1 1 47.6 0A47.6 47.6 0 1 1 -47.6 0" />
          <linearGradient id="wm-sheen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.2" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.6" />
          </linearGradient>
        </defs>

        <circle data-wm-static r="46.6" fill="none" style={{ stroke: "var(--color-violet-400)" }} strokeWidth="6.8" opacity="0.4" className="animate-[seam-flicker_3.2s_steps(1)_infinite] fx-loop" />
        <circle data-wm-static r="42.6" fill="none" stroke="#000" strokeOpacity="0.55" strokeWidth="2.6" filter="url(#wm-soft)" className="fx-skip" />
        <circle data-wm-static r="38.2" fill="none" stroke="#000" strokeOpacity="0.5" strokeWidth="5.4" filter="url(#wm-soft)" className="fx-skip" />
        <circle data-wm-static r="41.7" fill="none" stroke="#0a0716" strokeOpacity="0.85" strokeWidth="3.6" />
        <circle data-wm-static r="33.5" fill="none" stroke="#07050f" strokeOpacity="0.7" strokeWidth="15" />

        <g ref={armorRef}>
          <circle r="41.7" fill="none" stroke="rgb(205 180 255 / 0.5)" strokeWidth="3" strokeDasharray="0.22 0.5" strokeOpacity="0.3" />
          <text fontSize="1.15" letterSpacing="0.12" textLength="297" lengthAdjust="spacing" style={{ fill: "var(--color-violet-200)", fontFamily: "ui-monospace, monospace" }} fillOpacity="0.42">
            <textPath href="#wm-rim-path">{RIM_TEXT}</textPath>
          </text>
          {ARMOR.map((plate, k) => (
            <g key={k} data-wm-plate style={intro(k * 30 + 15, 30 + ((k * 7) % 40))}>
              <path d={plate.plate} fill="url(#wm-plate)" stroke={edge} strokeWidth="0.18" strokeLinejoin="round" />
              <path ref={(el) => { heatRefs.current[k] = el; }} d={plate.plate} style={{ fill: "var(--color-violet-300)" }} fillOpacity="0" />
              <path
                ref={(el) => { crackRefs.current[k] = el; }}
                data-part="crack"
                d={plate.crack}
                fill="none"
                opacity="0"
                strokeWidth="0.22"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="fx-glow"
                style={{ stroke: "var(--color-violet-100)", filter: "drop-shadow(0 0 0.6px var(--color-violet-300)) drop-shadow(0 0 1.4px var(--color-violet-400))" }}
              />
              {plate.rivets.map((rivet, i) => (
                <g key={i} data-part="rivet" transform={`translate(${rivet.x.toFixed(3)} ${rivet.y.toFixed(3)})`}>
                  <circle r="0.62" fill="#0b0818" stroke="#07050f" strokeWidth="0.1" />
                  <circle r="0.36" style={{ fill: "var(--color-violet-200)", animationDelay: `${i * 0.33}s`, filter: "drop-shadow(0 0 0.8px var(--color-violet-300))" }} className="animate-[rivet-blink_1.4s_ease-in-out_infinite] fx-loop fx-glow" />
                </g>
              ))}
              <path d={plate.panel} fill="none" stroke="#07050f" strokeOpacity="0.8" strokeWidth="0.22" strokeLinecap="round" />
              {plate.bolts.map((bolt, i) => (
                <g key={i} transform={`translate(${bolt.x.toFixed(3)} ${bolt.y.toFixed(3)})`}>
                  <circle r="0.8" fill="#0b0818" stroke="rgb(255 255 255 / 0.45)" strokeWidth="0.16" />
                  <path d="M-0.5 0H0.5M0 -0.5V0.5" stroke="rgb(255 255 255 / 0.4)" strokeWidth="0.13" />
                </g>
              ))}
            </g>
          ))}
        </g>

        <g ref={railRef}>
          {RAILS.map((d, k) => (
            <path key={k} data-wm-rail d={d} fill="url(#wm-rail)" style={{ ...intro(k * 60 + 30, 20 + ((k * 5) % 30)), stroke: "var(--color-violet-300)" }} strokeOpacity="0.28" strokeWidth="0.16" strokeLinejoin="round" />
          ))}
        </g>

        <g ref={pipeRef} data-part="coolant" data-wm-pipe>
          <circle r={PIPE_R} fill="none" stroke="#06040d" strokeWidth="3.6" />
          <circle r={PIPE_R} fill="none" style={{ stroke: "var(--color-violet-300)" }} strokeOpacity="0.45" strokeWidth="2.6" />
          <circle r={PIPE_R - 0.9} fill="none" stroke="rgb(255 255 255 / 0.12)" strokeWidth="0.35" />
          <circle
            r={PIPE_R}
            fill="none"
            strokeLinecap="round"
            style={{ stroke: "var(--color-violet-100)", filter: "drop-shadow(0 0 1.6px var(--color-violet-300)) drop-shadow(0 0 3px var(--color-violet-400))" }}
            strokeWidth="1.5"
            strokeDasharray="3.4 9.6"
            className="animate-[pipe-flow_1.6s_linear_infinite] fx-loop-core fx-glow"
          />
          <circle
            r={PIPE_R}
            fill="none"
            strokeLinecap="round"
            stroke="#fff"
            strokeWidth="0.5"
            strokeDasharray="1.6 11.4"
            className="animate-[pipe-flow-core_1.6s_linear_infinite] fx-loop"
          />
          <circle
            r={PIPE_R}
            fill="none"
            strokeLinecap="round"
            style={{ stroke: "var(--color-violet-400)" }}
            strokeOpacity="0.95"
            strokeWidth="0.8"
            strokeDasharray="1 5.5"
            className="animate-[pipe-flow_2.6s_linear_infinite] fx-loop"
          />
          {COLLARS.map((d, k) => (
            <path key={k} d={d} fill="url(#wm-rail)" stroke={edge} strokeOpacity="0.8" strokeWidth="0.15" strokeLinejoin="round" />
          ))}
          {VALVES.map((valve, i) => (
            <g key={i} transform={`translate(${valve.x.toFixed(3)} ${valve.y.toFixed(3)})`}>
              <circle r="2.1" fill="#0b0818" style={{ stroke: "var(--color-violet-300)" }} strokeOpacity="0.8" strokeWidth="0.25" />
              <circle r="1.3" fill="none" stroke="rgb(255 255 255 / 0.35)" strokeWidth="0.15" />
              <path d="M-1.3 0H1.3M0 -1.3V1.3" stroke="rgb(255 255 255 / 0.5)" strokeWidth="0.2" strokeLinecap="round" />
              <circle r="0.4" style={{ fill: "var(--color-violet-200)" }} />
            </g>
          ))}
        </g>

        <g ref={housingRef}>
          <circle r="21" fill="none" stroke="#07050f" strokeOpacity="0.8" strokeWidth="1.6" />
          {TEETH.map((d, k) => (
            <path key={k} data-wm-tooth style={intro(k * 15 + 7.5, 40 + ((k * 11) % 50))} d={d} fill="url(#wm-rail)" stroke={edge} strokeOpacity="0.7" strokeWidth="0.14" strokeLinejoin="round" />
          ))}
          <circle r="15.6" fill="url(#wm-core)" style={{ stroke: "var(--color-violet-300)" }} strokeOpacity="0.5" strokeWidth="0.35" />
          <circle r="12.4" fill="none" style={{ stroke: "var(--color-violet-400)" }} strokeOpacity="0.6" strokeWidth="0.3" strokeDasharray="1.2 0.8" />
          {HOUSING_BOLTS.map((bolt, i) => (
            <g key={i} transform={`translate(${bolt.x.toFixed(3)} ${bolt.y.toFixed(3)})`}>
              <circle r="0.7" fill="#0b0818" stroke="rgb(255 255 255 / 0.4)" strokeWidth="0.14" />
              <path d="M-0.45 0H0.45M0 -0.45V0.45" stroke="rgb(255 255 255 / 0.35)" strokeWidth="0.12" />
            </g>
          ))}
        </g>

        <circle data-wm-glow r="16" fill="url(#wm-heat)" style={{ mixBlendMode: "screen" }} />

        <g clipPath="url(#wm-core-clip)" data-part="holoscan" className="fx-skip">
          <rect x="-16" y="-16" width="32" height="32" fill="url(#wm-scanlines)" opacity="0.07" />
          <g className="animate-[holo-scan_3.2s_ease-in-out_infinite]">
            <rect x="-16" y="-0.5" width="32" height="1" style={{ fill: "var(--color-violet-100)" }} opacity="0.65" />
            <rect x="-16" y="-3.2" width="32" height="3.4" style={{ fill: "var(--color-violet-300)" }} opacity="0.14" />
          </g>
        </g>

        <g ref={radarRef} data-part="radar" className="fx-skip">
          <path d={RADAR} style={{ fill: "var(--color-violet-300)" }} fillOpacity="0.2" />
          <path d="M0 0H14.8" style={{ stroke: "var(--color-violet-100)" }} strokeOpacity="0.8" strokeWidth="0.25" strokeLinecap="round" />
        </g>

        <g data-wm-led fill="none" strokeLinecap="round" className="fx-glow" style={{ filter: "drop-shadow(0 0 1.1px var(--color-violet-300))" }}>
          {LED_BRIGHT.map((d, k) => (
            <path key={k} d={d} data-wm-led-a={k * 60 + 30} style={{ stroke: "var(--color-violet-200)" }} strokeWidth="1.1" strokeDasharray="5 2.2" className="animate-[led-chase_2.4s_linear_infinite] fx-loop-core" />
          ))}
          {LED_DIM.map((d, k) => (
            <path key={k} d={d} data-wm-led-a={k * 60 + 48} style={{ stroke: "var(--color-violet-300)" }} strokeOpacity="0.8" strokeWidth="0.7" strokeDasharray="2.4 1.6" className="animate-[led-chase_3.4s_linear_infinite_reverse] fx-loop" />
          ))}
        </g>

        <circle
          data-wm-static
          r="43.3"
          fill="none"
          className="fx-glow"
          style={{ stroke: "var(--color-violet-200)", filter: "drop-shadow(0 0 1.2px var(--color-violet-300))" }}
          strokeOpacity="0.75"
          strokeWidth="0.28"
        />
        <g ref={glintRef} data-part="glint" className="fx-skip" fill="none" strokeLinecap="round" style={{ mixBlendMode: "overlay" }} filter="url(#wm-soft)">
          <path d={arcPath(46.3, -14, 14)} stroke="#fff" strokeOpacity="0.55" strokeWidth="5.4" />
          <path d={arcPath(46.3, -5, 5)} stroke="#fff" strokeOpacity="0.8" strokeWidth="2.4" />
        </g>
        <circle r="49.9" fill="url(#wm-sheen)" className="fx-skip" style={{ mixBlendMode: "soft-light" }} />
      </svg>
      <canvas ref={canvasRef} className="fx absolute inset-0 h-full w-full" />
    </div>
    {!quiet && shockwaveOn && (
      <div key={`${pulse}-${compact}`} aria-hidden="true" data-wave data-testid="wheel-wave" className="pointer-events-none absolute inset-0">
        <svg viewBox="-50 -50 100 100" className="absolute inset-0 h-full w-full overflow-visible">
          <defs>
            <radialGradient id="wm-steam">
              <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle r="44" style={{ fill: "var(--color-violet-300)" }} className="animate-[wave-flash_0.45s_ease-out_forwards] opacity-0 fx-skip" />
          <g style={{ transformBox: "fill-box", transformOrigin: "center" }} className="animate-[shockwave_1s_cubic-bezier(0.12,0.7,0.3,1)_forwards]">
            <circle r="44" fill="none" stroke="#fff" className="fx-glow" style={{ filter: "drop-shadow(0 0 2.4px var(--color-violet-200)) drop-shadow(0 0 6px var(--color-violet-400))" }} strokeWidth="2.4" />
          </g>
          <g style={{ transformBox: "fill-box", transformOrigin: "center", animationDelay: "0.1s" }} className="animate-[shockwave_1.2s_cubic-bezier(0.12,0.7,0.3,1)_both] fx-skip">
            <circle r="44" fill="none" style={{ stroke: "var(--color-violet-300)", filter: "drop-shadow(0 0 3px var(--color-violet-400))" }} strokeWidth="1.3" />
          </g>
          <g style={{ transformBox: "fill-box", transformOrigin: "center", animationDelay: "0.22s" }} className="animate-[shockwave_1.4s_cubic-bezier(0.12,0.7,0.3,1)_both] fx-skip">
            <circle r="44" fill="none" style={{ stroke: "var(--color-violet-400)" }} strokeWidth="0.6" strokeDasharray="1.2 1.8" />
          </g>
          {STEAM.map((puff, i) => (
            <circle
              key={i}
              cx={puff.x.toFixed(2)}
              cy={puff.y.toFixed(2)}
              r="2.4"
              fill="url(#wm-steam)"
              className="animate-[steam-puff_1.1s_ease-out_forwards] opacity-0 fx-skip"
              style={{ transformBox: "fill-box", transformOrigin: "center", animationDelay: `${puff.delay}s`, "--dx": `${puff.dx.toFixed(2)}px`, "--dy": `${puff.dy.toFixed(2)}px` } as React.CSSProperties}
            />
          ))}
        </svg>
      </div>
    )}
    </>
  );
}
