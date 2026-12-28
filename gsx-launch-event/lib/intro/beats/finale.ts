import gsap from "gsap";
import { onIntroClear } from "../explode";
import { bracketDraw, cometAt, HAIR_END_S, landRingAt, reflectionAt, reflectionReach, sparkAt, starBands, wheelAt, type Comet, type LandRing, type Spark, type StarBand } from "../finale";
import { onIntroHook } from "../lifecycle";
import { quality } from "../quality";
import { registry } from "../registry";
import { FIN, TOTAL } from "../tuning";

const BASE = "position:absolute;left:0;top:0;pointer-events:none;opacity:0;will-change:transform,opacity;";

// Pulse, flight and reveal details (items 43 to 45 and 47 to 50). Every value is a pure function of the main timeline's seconds; the elements are made on first use inside the stage (so they go when it unmounts) and are drawn only when a value moved.
// Gives the panel's corner brackets back to the page's own CSS. Also called by the runtime's final cleanup by name: in development React strict mode runs the stage's cleanup once at mount, which empties the onIntroClear set before the real end.
export function resetBrackets() {
  if (typeof document === "undefined") return;
  const brackets = document.querySelector<HTMLElement>("#content ~ b.brackets");
  brackets?.style.removeProperty("opacity");
  brackets?.style.removeProperty("scale");
  brackets?.style.removeProperty("background");
  brackets?.querySelectorAll<SVGElement>("svg").forEach((svg) => svg.style.removeProperty("display"));
}

export function addFinaleBeats(main: gsap.core.Timeline) {
  const clock = { t: 0 };
  const cache = new WeakMap<Element, Map<string, string>>();
  const made: HTMLElement[] = [];
  let echo: HTMLElement | null = null;
  let stars: HTMLElement | null = null;
  let comet: HTMLElement | null = null;
  let ring: HTMLElement | null = null;
  let floor: HTMLElement | null = null;
  let mirror: HTMLElement | null = null;
  let sparks: HTMLElement[] = [];
  let geo: { d: number; compact: boolean } | null = null;
  let floorY = 0;
  const bands: StarBand[] = [];
  const trail: Comet = { x: 0, y: 0, len: 0, angle: 0, height: 0, alpha: 0 };
  const land: LandRing = { scale: 1, alpha: 0 };
  const spark: Spark = { x: 0, y: 0, angle: 0, alpha: 0 };

  const put = (el: HTMLElement, prop: string, value: string) => {
    let map = cache.get(el);
    if (!map) cache.set(el, (map = new Map()));
    if (map.get(prop) === value) return;
    map.set(prop, value);
    if (value === "") el.style.removeProperty(prop);
    else el.style.setProperty(prop, value);
  };
  const make = (css: string) => {
    const root = registry.root;
    if (!root) return null;
    const el = document.createElement("div");
    el.setAttribute("aria-hidden", "true");
    el.style.cssText = BASE + css;
    root.append(el);
    made.push(el);
    return el;
  };
  const alive = (el: HTMLElement | null) => (el && el.isConnected ? el : null);
  const q = (n: number, step: number) => Math.round(n / step) * step;

  const measure = () => {
    if (geo) return geo;
    const mech = document.querySelector<HTMLElement>('[data-testid="wheel-mech"]');
    if (!mech || mech.offsetWidth <= 0) return null;
    geo = { d: mech.offsetWidth, compact: mech.closest<HTMLElement>("[data-wheel-frame]")?.dataset.paused === "true" };
    const panel = document.getElementById("content");
    // The panel stands higher than the wheel is wide, so its bottom edge alone would be above the wheel's own: the floor is the lower of that edge and a line 15% of the screen under the wheel's resting edge.
    const vh = window.innerHeight;
    const rest = wheelAt(TOTAL, geo.d, geo.compact, window.innerWidth, vh);
    floorY = Math.min(vh - 8, Math.max(panel ? panel.getBoundingClientRect().bottom : 0, rest.y + rest.diam / 2 + 0.15 * vh));
    return geo;
  };

  const clear = () => {
    made.splice(0).forEach((el) => el.remove());
    echo = comet = ring = floor = mirror = null;
    sparks = [];
    stars = null;
    resetBrackets();
    geo = null;
  };
  onIntroClear(onIntroHook("remeasure", () => (geo = null)));
  onIntroClear(clear);

  const apply = () => {
    if (typeof document === "undefined") return;
    const t = clock.t;
    const tier = quality.tier();
    const g = measure();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // 47: the corners of the panel draw themselves (not on the minimal tier, which keeps the old scale-in).
    const brackets = tier === "minimal" ? null : document.querySelector<HTMLElement>("#content ~ b.brackets");
    if (brackets) {
      put(brackets, "opacity", "1");
      put(brackets, "scale", "1");
      put(brackets, "background", "none");
      brackets.querySelectorAll<SVGElement>("svg").forEach((svg, i) => {
        put(svg as unknown as HTMLElement, "display", "block");
        const path = svg.firstElementChild as SVGElement | null;
        if (path) put(path as unknown as HTMLElement, "stroke-dashoffset", (100 * (1 - q(bracketDraw(t, i), 0.01))).toFixed(1));
      });
    }

    // 49: the hairline's dot is painted by the stage; the burst of sparks at its end is here.
    if (t >= HAIR_END_S - 0.01 && registry.root) {
      if (sparks.length === 0 || !alive(sparks[0])) {
        sparks = [];
        for (let i = 0; i < FIN.sparkCount; i++) {
          const el = make("width:8px;height:1.5px;margin:-0.75px 0 0 -4px;border-radius:1px;background:#fff;box-shadow:0 0 6px 1px rgb(196 181 253 / 0.9);");
          if (el) sparks.push(el);
        }
      }
      sparks.forEach((el, i) => {
        sparkAt(i, t, spark);
        put(el, "opacity", spark.alpha.toFixed(2));
        put(el, "transform", `translate(${(vw + spark.x).toFixed(1)}px,${(vh - 1 + spark.y).toFixed(1)}px) rotate(${spark.angle.toFixed(2)}rad)`);
      });
    } else if (sparks.length) sparks.forEach((el) => put(el, "opacity", "0"));

    if (!g || !registry.root) return;
    const w = wheelAt(t, g.d, g.compact, vw, vh);

    // 43: the shock rings push the stars outward. The page's stars sit under the stage's veil, so a copy of them is made inside the stage (same pattern, same drift position), a little larger about the wheel, and shown only in a band behind each ring.
    if (!stars || !stars.isConnected) stars = document.querySelector<HTMLElement>("[data-stars]");
    starBands(t, w.x, w.y, vw, vh, bands);
    if (stars && !alive(echo) && bands.length > 0) {
      const copy = stars.cloneNode(false) as HTMLElement;
      const drift = stars.getAnimations?.()[0]?.currentTime;
      copy.removeAttribute("data-stars");
      copy.style.cssText = "opacity:0;pointer-events:none;filter:brightness(1.6) drop-shadow(0 0 2px rgb(196 181 253));";
      if (typeof drift === "number") copy.style.animationDelay = `-${drift}ms`;
      registry.root.prepend(copy);
      made.push(copy);
      echo = copy;
    }
    if (echo) {
      const band = FIN.starBandPx;
      const at = `circle at ${w.x.toFixed(0)}px ${w.y.toFixed(0)}px`;
      const push = bands.map((b) => `radial-gradient(${at}, transparent ${Math.round(b.radius - band - 14)}px, rgb(0 0 0 / ${b.alpha.toFixed(2)}) ${Math.round(b.radius - band)}px, rgb(0 0 0 / ${b.alpha.toFixed(2)}) ${Math.round(b.radius - 3)}px, transparent ${Math.round(b.radius + 8)}px)`);
      put(echo, "mask-image", push.join(",") || "none");
      put(echo, "opacity", push.length ? String(FIN.starAlpha) : "0");
      put(echo, "transform-origin", `${w.x.toFixed(0)}px ${w.y.toFixed(0)}px`);
      put(echo, "scale", String(1 + FIN.starPush));
    }

    // 48: a thin ring leaves the wheel as it lands.
    landRingAt(t, land);
    if (land.alpha > 0.003 && tier !== "minimal") {
      ring ??= make("border:1.5px solid rgb(221 214 254);border-radius:9999px;box-shadow:0 0 14px rgb(167 139 250 / 0.6), inset 0 0 10px rgb(167 139 250 / 0.3);");
      if (ring) {
        const size = w.diam * land.scale;
        put(ring, "width", `${size.toFixed(0)}px`);
        put(ring, "height", `${size.toFixed(0)}px`);
        put(ring, "transform", `translate(${(w.x - size / 2).toFixed(0)}px,${(w.y - size / 2).toFixed(0)}px)`);
        put(ring, "opacity", land.alpha.toFixed(3));
      }
    } else if (ring) put(ring, "opacity", "0");

    if (tier !== "full") return;

    // 44: a faint mirror under the wheel for the flight, ending at the floor line. It is the wheel's own rings mirrored about its bottom edge (concentric rings round a point one diameter lower), faded out towards the floor.
    const a = reflectionAt(t);
    const reach = reflectionReach(w.y, w.diam, floorY, 1);
    const on = a > 0.002 && reach > 8;
    if (on) {
      mirror ??= make("border-radius:9999px;background:radial-gradient(closest-side,transparent 0 52%,rgb(139 92 246 / 0.5) 58% 62%,transparent 66% 74%,rgb(167 139 250 / 0.75) 80% 84%,transparent 88%,rgb(221 214 254) 97%,transparent 100%);");
      if (mirror) {
        put(mirror, "width", `${w.diam.toFixed(0)}px`);
        put(mirror, "height", `${w.diam.toFixed(0)}px`);
        put(mirror, "transform", `translate(${(w.x - w.diam / 2).toFixed(1)}px,${(w.y + w.diam / 2 + 3).toFixed(1)}px)`);
        put(mirror, "mask-image", `linear-gradient(to bottom,#000,transparent ${Math.round(reach)}px)`);
        put(mirror, "clip-path", `inset(0 0 ${Math.max(0, w.diam - reach).toFixed(0)}px 0)`);
        put(mirror, "opacity", a.toFixed(3));
      }
    } else if (mirror) put(mirror, "opacity", "0");
    if (on) {
      floor ??= make("left:0;right:0;height:1px;background:linear-gradient(90deg,transparent,rgb(196 181 253 / 0.7),transparent);");
      if (floor) {
        put(floor, "transform", `translateY(${floorY.toFixed(0)}px)`);
        put(floor, "opacity", ((a / FIN.reflAlpha) * 0.5).toFixed(2));
      }
    } else if (floor) put(floor, "opacity", "0");

    // 45: a violet comet trail behind the wheel, 400 ms long.
    cometAt(t, g.d, g.compact, vw, vh, trail);
    if (trail.alpha > 0.003) {
      comet ??= make("background:linear-gradient(90deg,rgb(139 92 246 / 0),rgb(139 92 246 / 0.7) 45%,rgb(221 214 254));border-radius:9999px;filter:blur(18px);transform-origin:0 0;");
      if (comet) {
        put(comet, "width", `${trail.len.toFixed(0)}px`);
        put(comet, "height", `${trail.height.toFixed(0)}px`);
        put(comet, "transform", `translate(${trail.x.toFixed(1)}px,${trail.y.toFixed(1)}px) rotate(${trail.angle.toFixed(3)}rad) translate(${(-trail.len).toFixed(1)}px,${(-trail.height / 2).toFixed(1)}px)`);
        put(comet, "opacity", trail.alpha.toFixed(3));
      }
    } else if (comet) put(comet, "opacity", "0");
  };
  main.to(clock, { t: TOTAL, duration: TOTAL, ease: "none", onUpdate: apply }, 0);
}
