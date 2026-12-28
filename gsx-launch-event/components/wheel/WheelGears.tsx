"use client";

import { useEffect, useRef, type MutableRefObject } from "react";
import { PLANET_TEETH, TEETH_PER_ITEM, crossings, satelliteSpin } from "@/lib/gears";
import { wheelBus } from "@/lib/wheelBus";

// Everything is in wheel units: the wheel is 100 wide, its rim at radius 50.
const RING_BASE = 46.8;
const PEG_LENGTH = 3.2;
const SAT_ORBIT = 34.8;
const SAT_RADIUS = 5;
const MESH_R = 43.2;
const IDLE_RING_DEG_PER_S = 9;
const SURGE_MS = [8000, 12000] as const;
const MAX_PARTICLES = 48;
const MAX_SPAWNS_PER_FRAME = 3;
const SATELLITE_TEETH = PLANET_TEETH;

type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number };
type Flash = { x: number; y: number; life: number; max: number; radius: number; bolts: number; angle: number };

function Pegs({ count, base, inward = false, offset = 0 }: { count: number; base: number; inward?: boolean; offset?: number }) {
  return Array.from({ length: count }, (_, i) => (
    <use
      key={i}
      href="#wheel-peg"
      transform={`rotate(${offset + (i * 360) / count}) translate(${base})${inward ? " scale(-1 1)" : ""}`}
      className={i % 2 ? "text-white" : "text-violet-300"}
    />
  ));
}

type WheelGearsProps = {
  count: number;
  compact: boolean;
  // Weak device or reduced motion: gears still follow the wheel, but nothing idles and nothing sparks.
  quiet: boolean;
  hoverRef: MutableRefObject<boolean>;
  burstRef: MutableRefObject<((clientX: number, clientY: number) => void) | null>;
};

export function WheelGears({ count, compact, quiet, hoverRef, burstRef }: WheelGearsProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ringRef = useRef<SVGGElement | null>(null);
  const satRefs = useRef<(SVGGElement | null)[]>([]);

  const ringTeeth = count * TEETH_PER_ITEM;
  const ringPitch = 360 / ringTeeth;
  const spacing = 360 / count;
  const animated = !compact && !quiet;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let ringIdle = 0;
    // Satellite k sits half a step past item k, so it rides between two icons.
    const positionOf = (k: number, carrier: number) => carrier + spacing / 2 + k * spacing;
    const render = (carrier: number, ring: number) => {
      ringRef.current?.setAttribute("transform", `rotate(${ring})`);
      const spin = satelliteSpin(carrier, ring, ringTeeth);
      satRefs.current.forEach((node, k) => {
        const psi = positionOf(k, carrier);
        node?.setAttribute("transform", `rotate(${psi}) translate(${SAT_ORBIT}) rotate(${spin - psi})`);
      });
    };

    if (!animated) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      render(wheelBus.rotation, ringIdle);
      return wheelBus.subscribe((value) => render(value, ringIdle));
    }

    let scale = 1;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(canvas.offsetWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.offsetHeight * dpr));
      // Particle sizes and speeds were tuned for a 268-unit square.
      scale = canvas.width / 268;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const particles: Particle[] = [];
    const flashes: Flash[] = [];
    let color = "rgb(196,181,253)";
    let spawnsThisFrame = 0;

    const toCanvas = (wx: number, wy: number) => ({ x: ((wx + 50) / 100) * canvas.width, y: ((wy + 50) / 100) * canvas.height });

    const spark = (wx: number, wy: number, angle: number, strength = 1, force = false) => {
      if ((!force && spawnsThisFrame >= MAX_SPAWNS_PER_FRAME) || particles.length > MAX_PARTICLES) return;
      spawnsThisFrame += 1;
      const { x, y } = toCanvas(wx, wy);
      flashes.push({ x, y, life: 0.16, max: 0.16, radius: 9 * scale * strength, bolts: 1, angle });
      const n = Math.round(4 * strength);
      for (let i = 0; i < n; i++) {
        const spread = angle + (Math.random() - 0.5) * 2.2;
        const speed = (40 + Math.random() * 90) * scale * (0.6 + strength * 0.4);
        const max = 0.25 + Math.random() * 0.35;
        particles.push({ x, y, vx: Math.cos(spread) * speed, vy: Math.sin(spread) * speed, life: max, max, size: (0.8 + Math.random() * 1.1) * scale });
      }
    };

    burstRef.current = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * canvas.width;
      const y = ((clientY - rect.top) / rect.height) * canvas.height;
      flashes.push({ x, y, life: 0.35, max: 0.35, radius: 30 * scale, bolts: 6, angle: 0 });
      for (let i = 0; i < 26 && particles.length < MAX_PARTICLES * 2; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (60 + Math.random() * 170) * scale;
        const max = 0.35 + Math.random() * 0.5;
        particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: max, max, size: (1 + Math.random() * 1.4) * scale });
      }
    };

    let previousCarrier = wheelBus.rotation;
    let previousRing = ringIdle;
    let boost = 1;
    let last = performance.now();
    let nextSurge = last + SURGE_MS[0];
    let frame = 0;

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      boost += ((hoverRef.current ? 2.4 : 1) - boost) * 0.08;
      ringIdle += IDLE_RING_DEG_PER_S * boost * dt;
      const carrier = wheelBus.rotation;
      render(carrier, ringIdle);

      spawnsThisFrame = 0;
      let readColor = true;
      const fire = (k: number, strength: number, force: boolean) => {
        if (readColor && rootRef.current) {
          color = getComputedStyle(rootRef.current).getPropertyValue("--color-violet-300").trim() || color;
          readColor = false;
        }
        const rad = (positionOf(k, carrier) * Math.PI) / 180;
        spark(Math.cos(rad) * MESH_R, Math.sin(rad) * MESH_R, rad + Math.PI, strength, force);
      };
      for (let k = 0; k < count; k++) {
        const from = positionOf(k, previousCarrier) - previousRing;
        const to = positionOf(k, carrier) - ringIdle;
        if (crossings(from, to, ringPitch)) fire(k, 1, false);
      }
      previousCarrier = carrier;
      previousRing = ringIdle;

      // Now and then every mesh fires at once.
      if (now > nextSurge) {
        nextSurge = now + SURGE_MS[0] + Math.random() * (SURGE_MS[1] - SURGE_MS[0]);
        for (let k = 0; k < count; k++) fire(k, 1.4, true);
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";

      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i];
        f.life -= dt;
        if (f.life <= 0) {
          flashes.splice(i, 1);
          continue;
        }
        const t = f.life / f.max;
        ctx.globalAlpha = t * 0.55;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(f.x, f.y, Math.max(0, f.radius * (1.2 - t * 0.5)), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = t;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(f.x, f.y, Math.max(0, f.radius * 0.22), 0, Math.PI * 2);
        ctx.fill();
        // Jagged bolt: re-rolled every frame so it flickers.
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = Math.max(1.2 * scale, 1);
        for (let b = 0; b < f.bolts; b++) {
          const direction = f.bolts > 1 ? (b / f.bolts) * Math.PI * 2 + f.max : f.angle + Math.PI / 2;
          const length = f.radius * (f.bolts > 1 ? 1.6 : 1.1);
          ctx.beginPath();
          ctx.moveTo(f.x, f.y);
          for (let s = 1; s <= 4; s++) {
            const reach = (s / 4) * length;
            const wobble = (Math.random() - 0.5) * length * 0.35;
            ctx.lineTo(f.x + Math.cos(direction) * reach - Math.sin(direction) * wobble, f.y + Math.sin(direction) * reach + Math.cos(direction) * wobble);
          }
          ctx.stroke();
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        p.vy += 120 * scale * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        ctx.globalAlpha = p.life / p.max;
        // White-hot at birth, cooling to the accent colour.
        ctx.strokeStyle = p.life / p.max > 0.6 ? "#fff" : color;
        ctx.lineWidth = Math.max(p.size, 1);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";

      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      burstRef.current = null;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [animated, count, ringPitch, ringTeeth, spacing, hoverRef, burstRef]);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      data-testid="wheel-gears"
      className="pointer-events-none absolute inset-0 animate-[ring-in_1s_ease-out_0.5s_backwards] transition-opacity duration-500"
      style={{ opacity: compact ? 0.2 : 1 }}
    >
      <svg viewBox="-50 -50 100 100" className="absolute inset-0 h-full w-full overflow-visible">
        <defs>
          <g id="wheel-peg">
            <circle r="1.25" fill="#05050c" style={{ stroke: "var(--color-violet-400)" }} strokeOpacity="0.7" strokeWidth="0.25" />
            <rect x="0" y="-0.7" width={PEG_LENGTH} height="1.4" rx="0.7" fill="currentColor" />
          </g>
          <radialGradient id="wheel-gear-body">
            <stop offset="0" stopColor="#1e1e36" />
            <stop offset="0.6" stopColor="#0c0c1a" />
            <stop offset="1" stopColor="#04040a" />
          </radialGradient>
        </defs>

        <g ref={ringRef}>
          <circle r={RING_BASE - 0.4} fill="none" stroke="#05050c" strokeOpacity="0.75" strokeWidth="3.2" />
          <Pegs count={ringTeeth} base={RING_BASE} inward />
        </g>

        {Array.from({ length: count }, (_, k) => {
          const psi = spacing / 2 + k * spacing;
          return (
            <g
              key={k}
              ref={(node) => {
                satRefs.current[k] = node;
              }}
              transform={`rotate(${psi}) translate(${SAT_ORBIT}) rotate(${-psi})`}
            >
              <circle r={SAT_RADIUS} fill="url(#wheel-gear-body)" style={{ stroke: "var(--color-violet-300)" }} strokeOpacity="0.55" strokeWidth="0.25" />
              <circle r="3" fill="none" style={{ stroke: "var(--color-violet-400)" }} strokeOpacity="0.35" strokeWidth="0.15" strokeDasharray="1 1" />
              <circle r="1.2" fill="#0d0d1c" style={{ stroke: "var(--color-violet-200)" }} strokeOpacity="0.85" strokeWidth="0.25" />
              <Pegs count={SATELLITE_TEETH} base={SAT_RADIUS} />
            </g>
          );
        })}
      </svg>
      <canvas ref={canvasRef} className="fx absolute inset-0 h-full w-full" />
    </div>
  );
}
