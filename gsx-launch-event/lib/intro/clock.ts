import gsap from "gsap";

// `scale` slows the world (bullet time); the camera keeps real time so it can orbit while everything else hangs.
export const introClock = { scale: 1, scaled: 0, camera: 0 };

export const now = () => introClock.scaled;
export const cameraNow = () => introClock.camera;

export function advance(deltaMs: number) {
  introClock.scaled += deltaMs * introClock.scale;
  introClock.camera += deltaMs;
}

export function resetClock() {
  introClock.scale = 1;
  introClock.scaled = 0;
  introClock.camera = 0;
}

export function setScale(value: number, seconds = 0.25, ease = "power2.out") {
  return gsap.to(introClock, { scale: value, duration: seconds, ease, overwrite: true });
}

export function startClock() {
  resetClock();
  const tick = (_time: number, deltaMs: number) => advance(deltaMs);
  gsap.ticker.add(tick);
  return () => {
    gsap.ticker.remove(tick);
    gsap.killTweensOf(introClock);
  };
}
