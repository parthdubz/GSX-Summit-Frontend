type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number };
type Flash = { x: number; y: number; life: number; max: number; radius: number; bolts: number; angle: number };
type Bolt = { x1: number; y1: number; x2: number; y2: number; life: number; max: number };

const MAX_PARTICLES = 56;
const MAX_SPAWNS_PER_FRAME = 3;

// One small canvas particle system: sparks with a white-hot start, flash discs, jagged bolts. Coordinates are canvas pixels.
export function createSparks(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  const particles: Particle[] = [];
  const flashes: Flash[] = [];
  const bolts: Bolt[] = [];
  let scale = 1;
  let spawns = 0;

  const jag = (x1: number, y1: number, x2: number, y2: number, steps: number, wobble: number) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy) || 1;
    ctx?.beginPath();
    ctx?.moveTo(x1, y1);
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const off = (Math.random() - 0.5) * wobble;
      ctx?.lineTo(x1 + dx * t - (dy / length) * off, y1 + dy * t + (dx / length) * off);
    }
    ctx?.lineTo(x2, y2);
  };

  return {
    get scale() {
      return scale;
    },
    resize(dpr: number) {
      canvas.width = Math.max(1, Math.round(canvas.offsetWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.offsetHeight * dpr));
      // Sizes and speeds below were tuned for a 268px square.
      scale = canvas.width / 268;
    },
    clear() {
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    },
    beginFrame() {
      spawns = 0;
    },
    spark(x: number, y: number, angle: number, strength = 1, force = false) {
      if ((!force && spawns >= MAX_SPAWNS_PER_FRAME) || particles.length > MAX_PARTICLES) return;
      spawns += 1;
      flashes.push({ x, y, life: 0.16, max: 0.16, radius: 9 * scale * strength, bolts: 1, angle });
      for (let i = 0; i < Math.round(4 * strength); i++) {
        const spread = angle + (Math.random() - 0.5) * 2.2;
        const speed = (40 + Math.random() * 90) * scale * (0.6 + strength * 0.4);
        const max = 0.25 + Math.random() * 0.35;
        particles.push({ x, y, vx: Math.cos(spread) * speed, vy: Math.sin(spread) * speed, life: max, max, size: (0.8 + Math.random() * 1.1) * scale });
      }
    },
    burst(x: number, y: number) {
      flashes.push({ x, y, life: 0.35, max: 0.35, radius: 30 * scale, bolts: 6, angle: 0 });
      for (let i = 0; i < 26 && particles.length < MAX_PARTICLES * 2; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (60 + Math.random() * 170) * scale;
        const max = 0.35 + Math.random() * 0.5;
        particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: max, max, size: (1 + Math.random() * 1.4) * scale });
      }
    },
    arc(x1: number, y1: number, x2: number, y2: number) {
      bolts.push({ x1, y1, x2, y2, life: 0.18, max: 0.18 });
    },
    draw(dt: number, color: string) {
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const hair = Math.max(scale, 1);

      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.life -= dt;
        if (b.life <= 0) {
          bolts.splice(i, 1);
          continue;
        }
        const t = b.life / b.max;
        // Redrawn with new jitter every frame so the arc crackles.
        ctx.globalAlpha = t * 0.7;
        ctx.strokeStyle = color;
        ctx.lineWidth = 3.2 * hair;
        jag(b.x1, b.y1, b.x2, b.y2, 5, 9 * scale);
        ctx.stroke();
        ctx.globalAlpha = t;
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.1 * hair;
        jag(b.x1, b.y1, b.x2, b.y2, 5, 6 * scale);
        ctx.stroke();
      }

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
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.2 * hair;
        for (let n = 0; n < f.bolts; n++) {
          const direction = f.bolts > 1 ? (n / f.bolts) * Math.PI * 2 + f.max : f.angle + Math.PI / 2;
          const length = f.radius * (f.bolts > 1 ? 1.6 : 1.1);
          jag(f.x, f.y, f.x + Math.cos(direction) * length, f.y + Math.sin(direction) * length, 4, length * 0.35);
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
        const t = p.life / p.max;
        ctx.globalAlpha = t;
        // White-hot at birth, cooling to the accent colour.
        ctx.strokeStyle = t > 0.6 ? "#fff" : color;
        ctx.lineWidth = Math.max(p.size, 1);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    },
  };
}
