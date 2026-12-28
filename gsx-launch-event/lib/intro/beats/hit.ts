import gsap from "gsap";
import { introClock, setScale } from "../clock";
import { PULSE_S } from "../pulse";
import { FX } from "../tuning";

// The camera hit itself is part of the one camera pose (lib/intro/camera.ts calls hitPose), so nothing writes a second transform on <main>. What lives here is the 80 ms hit-stop on the effects clock; the master timeline never pauses.
export function addHitBeats(tl: gsap.core.Timeline) {
  const clock = { t: 0 };
  let frozen = false;
  const apply = () => {
    const inWindow = clock.t >= PULSE_S && clock.t < PULSE_S + FX.hitStopS;
    if (inWindow === frozen) return;
    frozen = inWindow;
    if (inWindow) {
      gsap.killTweensOf(introClock);
      introClock.scale = 0;
    } else setScale(1, 0.05);
  };
  tl.to(clock, { t: PULSE_S + 1, duration: PULSE_S + 1, ease: "none", onUpdate: apply }, 0);
}
