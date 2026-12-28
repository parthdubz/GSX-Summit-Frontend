import gsap from "gsap";
import { readVar } from "./camera";
import { setAssemble, setVars } from "./explode";
import { lerpVars, type VarMap } from "./lifecycle";
import { registry } from "./registry";

const REST: VarMap = { "--intro-dx": 0, "--intro-dy": 0, "--intro-k": 1, "--intro-ui": 1, "--intro-decor": 1, "--intro-glow": 0, "--intro-bump": 0, "--intro-reveal": 1, "--intro-beam": 1, "--intro-scan": 1, "--intro-brackets": 1, "--intro-desc": 1, "--intro-cta": 1, "--intro-ping": 0, "--intro-type": 4000 };
const PX = new Set(["--intro-dx", "--intro-dy"]);
const START_FALLBACK: VarMap = { "--intro-dx": 0, "--intro-dy": 0, "--intro-k": 1, "--intro-ui": 0, "--intro-decor": 0, "--intro-glow": 0, "--intro-bump": 0, "--intro-reveal": 0, "--intro-beam": 0, "--intro-scan": 0, "--intro-brackets": 0, "--intro-desc": 0, "--intro-cta": 0, "--intro-ping": 0, "--intro-type": 0 };

// Skip never leaves the wheel mid-flight: every part is seated, the title overlay is gone, and the camera eases to its resting place while the stage fades out.
export function snapToRest(seconds: number, onDone: () => void) {
  registry.title?.destroy();
  registry.title = null;
  setAssemble(1);
  const page = document.querySelector<HTMLElement>("main");
  const from: VarMap = {};
  for (const key of Object.keys(REST)) from[key] = page ? readVar(page.style, key, START_FALLBACK[key]) : START_FALLBACK[key];
  const proxy = { t: 0 };
  const tween = gsap.to(proxy, {
    t: 1,
    duration: Math.max(0.001, seconds),
    ease: "power2.out",
    onUpdate: () => {
      const now = lerpVars(from, REST, proxy.t);
      setVars(Object.fromEntries(Object.entries(now).map(([key, value]) => [key, PX.has(key) ? `${value.toFixed(2)}px` : value.toFixed(4)])));
      if (registry.root) registry.root.style.opacity = String(1 - proxy.t);
    },
    onComplete: onDone,
  });
  return () => void tween.kill();
}
