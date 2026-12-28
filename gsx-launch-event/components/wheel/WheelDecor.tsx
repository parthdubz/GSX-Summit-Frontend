import type { RefObject } from "react";

type WheelDecorProps = {
  compact: boolean;
  shockRef: RefObject<HTMLElement | null>;
};

const ORBITERS = [
  { inset: 1, seconds: 16, reverse: false },
  { inset: 7, seconds: 24, reverse: true },
  { inset: 13, seconds: 34, reverse: false },
];

function arcPath(radius: number, fromDeg: number, toDeg: number): string {
  const point = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return `${(50 + radius * Math.cos(rad)).toFixed(2)} ${(50 + radius * Math.sin(rad)).toFixed(2)}`;
  };
  return `M ${point(fromDeg)} A ${radius} ${radius} 0 0 1 ${point(toDeg)}`;
}


const ROTATE_ORIGIN = "origin-center [transform-box:fill-box]";

export function WheelDecor({ compact, shockRef }: WheelDecorProps) {
  return (
    <>
      <div
        aria-hidden="true"
        className="fx pointer-events-none absolute -inset-6 animate-[breathe_5s_ease-in-out_infinite] rounded-full"
        style={{
          background: "color-mix(in oklab, var(--color-violet-500) 12%, transparent)",
          filter: "blur(40px) brightness(calc(1 + var(--spin, 0) * 0.9))",
        }}
      />
      <div
        aria-hidden="true"
        className="glass pointer-events-none absolute inset-0 animate-[ring-in_0.9s_ease-out_backwards] rounded-full border border-violet-400/15 bg-gradient-to-br from-violet-500/10 via-transparent to-transparent transition-opacity duration-500"
        style={{
          opacity: compact ? 0.25 : 1,
          translate: "calc(var(--px, 0) * -5px) calc(var(--py, 0) * -5px)",
          boxShadow:
            "0 0 120px color-mix(in oklab, var(--color-violet-500) 25%, transparent), inset 0 0 70px color-mix(in oklab, var(--color-violet-500) 9%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.12)",
        }}
      >
        <div className="fx wheel-grain absolute inset-0 rounded-full opacity-[0.12] mix-blend-overlay" />
        <div
          className="fx absolute inset-0 animate-[spin-slow_9s_linear_infinite] rounded-full"
          style={{
            backgroundImage:
              "conic-gradient(from 0deg, transparent 0 78%, color-mix(in oklab, var(--color-violet-400) 22%, transparent) 99%, transparent 100%)",
          }}
        />
        <div
          className="fx absolute inset-0 animate-[boot-sweep_1.6s_ease-out_0.2s_both] rounded-full"
          style={{
            backgroundImage:
              "conic-gradient(from 0deg, transparent 0 70%, color-mix(in oklab, var(--color-violet-200) 55%, transparent) 99%, transparent 100%)",
          }}
        />
        <div
          className="fx absolute inset-0 rounded-full"
          style={{
            rotate: "calc(var(--refl, 0) * 1deg)",
            backgroundImage:
              "conic-gradient(from 20deg, transparent 0 46%, rgb(255 255 255 / 0.09) 50%, transparent 54%, transparent 100%)",
          }}
        />

        <svg aria-hidden="true" viewBox="0 0 100 100" fill="none" className="absolute inset-0 h-full w-full">
          <defs>
            <linearGradient id="wheel-ring" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopOpacity="0.8" style={{ stopColor: "var(--color-violet-200)" }} />
              <stop offset="0.5" stopOpacity="0.3" style={{ stopColor: "var(--color-violet-400)" }} />
              <stop offset="1" stopOpacity="0.6" style={{ stopColor: "var(--color-violet-500)" }} />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="49.7" stroke="url(#wheel-ring)" strokeWidth="0.4" />
          <circle
            cx="50"
            cy="50"
            r="44"
            strokeWidth="0.25"
            strokeDasharray="22 6"
            className={`${ROTATE_ORIGIN} animate-[spin-slow_90s_linear_infinite] fx-loop`}
            style={{ stroke: "var(--color-violet-300)", strokeOpacity: 0.28 }}
          />
          <path
            d={arcPath(47.2, -22, 22)}
            strokeWidth="0.9"
            strokeLinecap="round"
            className="fx-glow"
            style={{ stroke: "var(--color-violet-200)", filter: "drop-shadow(0 0 1.2px var(--color-violet-300))" }}
          />
          <path
            d={arcPath(48.6, -62, -38)}
            strokeWidth="0.5"
            strokeLinecap="round"
            stroke="white"
            strokeOpacity="0.32"
          />
        </svg>

        <div
          className="absolute top-1/2 left-1/2 h-[40%] w-[40%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-violet-400/25"
          style={{
            backgroundImage:
              "radial-gradient(circle, color-mix(in oklab, var(--color-violet-500) 30%, transparent), transparent 70%)",
          }}
        />

        {ORBITERS.map((orbiter) => (
          <div
            key={orbiter.inset}
            className="fx absolute"
            style={{
              inset: `${orbiter.inset}%`,
              animation: `spin-slow ${orbiter.seconds}s linear infinite ${orbiter.reverse ? "reverse" : "normal"}`,
            }}
          >
            <i
              className="absolute top-0 left-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-100"
              style={{ boxShadow: "0 0 8px var(--color-violet-300)" }}
            />
          </div>
        ))}

        <i
          ref={shockRef}
          className="absolute inset-0 rounded-full border-2 opacity-0"
          style={{ borderColor: "var(--color-violet-300)" }}
        />

        <span
          className="absolute top-1/2 right-[5px] h-3 w-2 -translate-y-1/2 bg-violet-200"
          style={{ clipPath: "polygon(100% 0, 0 50%, 100% 100%)", filter: "drop-shadow(0 0 5px var(--color-violet-200))" }}
        />
      </div>
    </>
  );
}
