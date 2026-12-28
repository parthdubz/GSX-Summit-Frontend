import gsap from "gsap";
import { BLAST_END, chromaAt, emberAt, inHold, shardAt, shockAt, thumpAt, type Ember, type Shard } from "../blast";
import { baseFor, pose, track, wheelCenter } from "../camera";
import { introClock, setScale } from "../clock";
import { onIntroClear } from "../explode";
import { PRE, preludeAt } from "../prelude";
import { quality } from "../quality";

interface Geo {
  w: number;
  h: number;
  ox: number;
  oy: number;
  unit: number;
}

// Blast details (items 19 to 24). Times are the prelude's authoring seconds on the INNER timeline; everything is drawn from blast.ts's pure functions of inner.time(), so scrubbing agrees with playing.
// Do not add an onUpdate callback to the timeline itself (the prelude beat owns it): a tween on a plain object carries this beat's update.
export function addBlastFxBeats(inner: gsap.core.Timeline) {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  let geo: Geo | null = null;
  let frozen = false;
  let wasActive = false;
  let shock: HTMLElement | null = null;
  let shards: SVGElement | null = null;
  let embers: HTMLElement | null = null;
  const shard: Shard = { dist: 0, angle: 0, rot: 0, alpha: 0, length: 0 };
  const ember: Ember = { x: 0, y: 0, alpha: 0, size: 0 };

  const page = () => document.querySelector<HTMLElement>("main");
  const invalidate = () => {
    geo = null;
  };
  window.addEventListener("resize", invalidate);

  // Where the wheel is at the blast (the camera's pose, no shake) and how big a wheel unit is; measured once per layout, exactly the way the prelude beat places the wheel.
  const measure = (): Geo | null => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (geo && geo.w === w && geo.h === h) return geo;
    const mech = document.querySelector<HTMLElement>('[data-testid="wheel-mech"]');
    const frame = mech?.closest<HTMLElement>("[data-wheel-frame]");
    if (!mech || !frame || mech.offsetWidth <= 0) return null;
    const d = mech.offsetWidth;
    const compact = frame.dataset.paused === "true";
    const cam = pose(baseFor(d, compact, w, h), track(0), 0, w, h, 0);
    const { cx, cy, unit } = wheelCenter({ d, vh: h, dx: cam.dx, dy: cam.dy, k: cam.k * preludeAt(PRE.blastAt).grow, compact });
    geo = { w, h, ox: cx, oy: cy, unit };
    return geo;
  };

  const look = () => {
    if (!shock?.isConnected) shock = document.querySelector<HTMLElement>("[data-intro-shock]");
    if (!shards?.isConnected) shards = document.querySelector<SVGElement>("[data-intro-shards]");
    if (!embers?.isConnected) embers = document.querySelector<HTMLElement>("[data-intro-embers]");
  };

  const hideAll = () => {
    if (shock) shock.style.visibility = "hidden";
    if (shards) shards.style.visibility = "hidden";
    if (embers) embers.style.visibility = "hidden";
    const root = page();
    if (root) {
      root.removeAttribute("data-intro-chroma");
      root.removeAttribute("data-intro-thump");
      root.style.removeProperty("--intro-chroma");
      root.style.removeProperty("--intro-thump");
    }
  };

  // Item 21: like the pulse's hit-stop, the intro clock stands still while the flash peaks; the timeline itself never pauses.
  const hold = (u: number) => {
    const inside = inHold(u);
    if (inside === frozen) return;
    frozen = inside;
    if (inside) {
      gsap.killTweensOf(introClock);
      introClock.scale = 0;
    } else setScale(1, 0.05);
  };

  const frame = () => {
    const u = inner.time();
    hold(u);
    const active = u >= PRE.blastAt - 0.07 && u < BLAST_END;
    if (!active) {
      if (wasActive) hideAll();
      wasActive = false;
      return;
    }
    const g = measure();
    if (!g) return;
    look();
    wasActive = true;
    const root = page();
    const tier = quality.tier();

    if (shock) {
      const s = shockAt(u, g.h);
      shock.style.visibility = s.live ? "visible" : "hidden";
      if (s.live) {
        shock.style.transform = `translate(${g.ox.toFixed(1)}px, ${g.oy.toFixed(1)}px) scale(${(s.r / 500).toFixed(4)})`;
        shock.style.opacity = s.alpha.toFixed(3);
      }
    }

    if (shards) {
      const live = u >= PRE.blastAt;
      shards.style.visibility = live ? "visible" : "hidden";
      if (live) {
        const reach = Math.max(g.w, g.h) / g.unit;
        for (let i = 0; i < shards.children.length; i++) {
          const line = shards.children[i] as SVGLineElement;
          shardAt(i, u, reach, shard);
          const x = g.ox + Math.cos(shard.angle) * shard.dist * g.unit;
          const y = g.oy + Math.sin(shard.angle) * shard.dist * g.unit;
          line.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${shard.rot.toFixed(1)}) scale(${(g.unit * shard.length).toFixed(2)} ${g.unit.toFixed(2)})`);
          line.style.opacity = shard.alpha.toFixed(3);
        }
      }
    }

    if (embers) {
      const on = tier === "full" && u >= PRE.blastAt;
      embers.style.visibility = on ? "visible" : "hidden";
      if (on) {
        const vmin = Math.min(g.w, g.h);
        for (let i = 0; i < embers.children.length; i++) {
          const el = embers.children[i] as HTMLElement;
          emberAt(i, u, vmin, ember);
          el.style.opacity = ember.alpha.toFixed(3);
          if (ember.alpha > 0) el.style.transform = `translate(${(g.ox + ember.x).toFixed(1)}px, ${(g.oy + ember.y).toFixed(1)}px) scale(${(ember.size / 4).toFixed(2)})`;
        }
      }
    }

    if (root) {
      const px = tier === "full" ? chromaAt(u) : 0;
      if (px > 0.05) {
        root.setAttribute("data-intro-chroma", "");
        root.style.setProperty("--intro-chroma", `${px.toFixed(2)}px`);
      } else {
        root.removeAttribute("data-intro-chroma");
        root.style.removeProperty("--intro-chroma");
      }
      const k = tier === "minimal" ? 1 : thumpAt(u);
      if (k > 1) {
        root.setAttribute("data-intro-thump", "");
        root.style.setProperty("--intro-thump", k.toFixed(4));
        root.style.setProperty("--intro-ox", `${g.ox.toFixed(1)}px`);
        root.style.setProperty("--intro-oy", `${g.oy.toFixed(1)}px`);
      } else {
        root.removeAttribute("data-intro-thump");
        root.style.removeProperty("--intro-thump");
      }
    }
  };

  // Spans the opening and the first seconds after it, which is as long as anything here lives.
  const clock = { t: 0 };
  inner.to(clock, { t: 1, duration: BLAST_END + 0.2, ease: "none", onUpdate: frame }, 0);
  onIntroClear(() => {
    window.removeEventListener("resize", invalidate);
    hideAll();
    const root = page();
    root?.style.removeProperty("--intro-ox");
    root?.style.removeProperty("--intro-oy");
  });
}
