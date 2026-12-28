import gsap from "gsap";
import { ramp } from "../camera";
import { onIntroClear, setVars } from "../explode";
import { pingAt } from "../finale";
import { flashAt } from "../pulse";
import { registry } from "../registry";
import { eyebrowChars, revealAt, typedWidth, TYPED_DONE } from "../reveal";
import { TOTAL } from "../tuning";

export const INTRO_VARS_TTL = ["--intro-veil", "--intro-reveal", "--intro-beam", "--intro-scan", "--intro-brackets", "--intro-desc", "--intro-cta", "--intro-ping", "--intro-type"] as const;
const out2 = (x: number) => 1 - (1 - x) * (1 - x);

// Right edge of each eyebrow letter, so the typing steps one real letter at a time.
function eyebrowEdges(): number[] | null {
  const el = document.querySelector<HTMLElement>("#content p.uppercase");
  const node = el?.firstChild;
  if (!el || !node || node.nodeType !== Node.TEXT_NODE) return null;
  const left = el.getBoundingClientRect().left;
  const range = document.createRange();
  const text = node.textContent ?? "";
  const edges: number[] = [];
  for (let i = 0; i < text.length; i++) {
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    edges.push(range.getBoundingClientRect().right - left);
  }
  range.detach();
  return edges;
}

// The black veil lifts, the white flash fires once above the wheel, and once the wheel is well into its flight the beam, panel and buttons come on. All values are functions of the timeline's seconds.
export function addRevealBeats(tl: gsap.core.Timeline) {
  const clock = { t: 0 };
  const written = new Map<string, string>();
  let edges: number[] | null | undefined;
  let lastFlash = -1;
  let lastLayers = -1;
  let lastSkip = -1;

  const put = (name: (typeof INTRO_VARS_TTL)[number], value: number, digits = 3) => {
    const text = value.toFixed(digits);
    if (written.get(name) === text) return;
    written.set(name, text);
    setVars({ [name]: text });
  };
  onIntroClear(() => {
    const page = document.querySelector<HTMLElement>("main");
    INTRO_VARS_TTL.forEach((name) => page?.style.removeProperty(name));
    written.clear();
    edges = undefined;
  });

  const apply = () => {
    const t = clock.t;
    const s = revealAt(t);
    put("--intro-veil", s.veil, 4);
    put("--intro-reveal", s.reveal, 4);
    put("--intro-beam", s.beam);
    put("--intro-scan", s.scan);
    put("--intro-brackets", s.brackets);
    put("--intro-desc", s.desc);
    put("--intro-cta", s.cta);
    put("--intro-ping", pingAt(t));

    if (edges === undefined && s.reveal > 0) edges = eyebrowEdges();
    const chars = edges ? eyebrowChars(t, edges.length) : 0;
    put("--intro-type", edges ? (chars >= edges.length ? TYPED_DONE : typedWidth(edges, chars)) : TYPED_DONE, 1);

    const { flash, layers, root } = registry;
    const f = flashAt(t);
    if (flash && f !== lastFlash) {
      lastFlash = f;
      flash.style.opacity = String(f);
    }
    const l = 1 - out2(ramp(t, 3.25, 3.65));
    if (l !== lastLayers) {
      lastLayers = l;
      layers.forEach((el) => (el.style.opacity = String(l)));
    }
    const skip = root?.querySelector<HTMLElement>(".intro-skip");
    if (skip && s.skip !== lastSkip) {
      lastSkip = s.skip;
      if (s.skip >= 1) skip.style.removeProperty("opacity");
      else skip.style.setProperty("opacity", s.skip.toFixed(3), "important");
      skip.style.pointerEvents = s.skip < 0.5 ? "none" : "";
    }
  };
  tl.to(clock, { t: TOTAL, duration: TOTAL, ease: "none", onUpdate: apply }, 0);
}

export function addFadeBeats(tl: gsap.core.Timeline, duration: number) {
  const s = { o: 1 };
  const fade = Math.min(0.4, duration);
  tl.to(s, { o: 0, duration: fade, ease: "power1.out", onUpdate: () => registry.root && (registry.root.style.opacity = String(s.o)) }, Math.max(0, duration - fade));
}
