import { explodeScale, pose, track, wheelCenter } from "../camera";
import { cameraBase, setBlast, setVars } from "../explode";
import { openingAt, type OpeningState, PRE, preludeAt, preludeShake } from "../prelude";
import { quality, tierValue } from "../quality";
import { PRELUDE_S } from "../tuning";
import { GHOST_UNITS, NEUTRAL, openingFx, RIM_UNITS } from "./openingFx";

// The opening, drawn once per update of the inner timeline while it is still inside the prelude (time below PRELUDE_S). Doing it from the parent's update, after all children have rendered, keeps it the last writer when a seek goes backwards into it. From PRELUDE_S on, the main beats own every variable.
export function addPreludeBeats(inner: gsap.core.Timeline) {
  let base: ReturnType<typeof cameraBase> = null;
  let measured = false;
  let d = 0;
  let compact = false;
  let sizeKey = "";
  const apply = () => {
    const u = inner.time();
    if (u >= PRELUDE_S) {
      openingFx.release();
      return;
    }
    const page = document.querySelector<HTMLElement>("main");
    if (!page) return;
    base ??= cameraBase();
    if (!base) return;
    const key = `${window.innerWidth}x${window.innerHeight}`;
    if (!measured || key !== sizeKey) {
      measured = true;
      sizeKey = key;
      page.style.setProperty("--ex-k", explodeScale(window.innerWidth, window.innerHeight).toFixed(3));
      const mech = document.querySelector<HTMLElement>('[data-testid="wheel-mech"]');
      d = mech?.offsetWidth ?? 0;
      compact = mech?.closest<HTMLElement>("[data-wheel-frame]")?.dataset.paused === "true";
    }
    const tier = quality.tier();
    const t = Math.max(0, u);
    const s = preludeAt(t);
    // Minimal keeps only what the opening had before these details; lite drops the ghost and the sparks.
    const raw = tier === "minimal" ? NEUTRAL : openingAt(t);
    const o: OpeningState = { ...raw, ghost: tierValue("trails", tier) ? raw.ghost : 0 };
    const strength = tierValue("cameraShake", tier) ? 1 : 0;
    const cam = pose(base, track(0), 0, window.innerWidth, window.innerHeight, 0);
    const [sx, sy] = preludeShake(u, Math.min(window.innerWidth, window.innerHeight), strength * s.shake);
    const k = cam.k * s.grow * (1 + o.push);
    setBlast(s.blast, u);
    setVars({
      "--intro-dx": `${(cam.dx + sx).toFixed(2)}px`,
      "--intro-dy": `${(cam.dy + sy).toFixed(2)}px`,
      "--intro-k": k.toFixed(4),
      "--intro-rot": `${s.rot.toFixed(2)}deg`,
      "--intro-decor": s.decor.toFixed(3),
      "--intro-ui": 0,
      "--intro-core": s.core.toFixed(3),
      "--intro-dot": s.dot.toFixed(3),
      "--intro-dot-s": (tier === "minimal" ? s.dotScale : o.dotScale).toFixed(3),
      "--intro-blast": s.flash.toFixed(3),
      // The debris and field-line canvases stay dark until the flash covers their entrance.
      "--intro-fxhide": u < PRE.blastAt ? 1 : 0,
    });
    // Where the wheel is on screen (the same maths as the stage's frame function) for the ghost and the sparks.
    let geometry: { cx: number; cy: number; r: number } | null = null;
    if (d > 0 && tier !== "minimal") {
      const { cx, cy, unit } = wheelCenter({ d, vh: window.innerHeight, dx: cam.dx + sx, dy: cam.dy + sy, k, compact });
      geometry = { cx, cy, r: GHOST_UNITS * unit };
      const sparksOn = o.sparkOn && tierValue("trails", tier);
      openingFx.paintSparks(t, sparksOn, cx, cy, RIM_UNITS * unit);
    }
    openingFx.write(o, geometry);
  };
  inner.eventCallback("onUpdate", apply);
  // Leaving the prelude: the flash and the point are over, whatever the playhead skipped.
  inner.call(
    () => {
      setVars({ "--intro-dot": 0, "--intro-fxhide": 0, "--intro-blast": 0 });
      openingFx.release();
    },
    [],
    PRELUDE_S,
  );
}
