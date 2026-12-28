import { TUNING } from "../tuning";
import type { Engine } from "./engine";
import type { PreludeBed } from "./preludeSchedule";
import { offsetMs } from "./offset";
import type { Bed, CueName } from "./schedule";
import { getSoundOn, subscribeSound } from "./store";

// The eager half of the sound: a small module that decides when the lazy engine chunk loads. Nothing here makes sound, and the audio context is only ever created inside a user gesture (or after the page has already had one).
export type SoundStatus = "off" | "waiting" | "blocked" | "on";

type AudioCtor = typeof AudioContext;

const GESTURES = ["pointerdown", "touchend", "click", "keydown"] as const;
const listeners = new Set<() => void>();

let session = false;
let enabled = false;
let ctx: AudioContext | null = null;
let engine: Engine | null = null;
let loading = false;
let attempted = false;
// Authoring seconds per real second: 1 at authoring speed, 0.5 when the full intro is stretched to twice its length.
let speed = 1;
let unsubscribe: (() => void) | null = null;
let current: SoundStatus = "off";

export const debugLog = { offsets: [] as number[], cues: 0 };

function compute(): SoundStatus {
  if (!session || !enabled) return "off";
  if (engine && ctx?.state === "running") return "on";
  return attempted ? "blocked" : "waiting";
}

const emit = () => {
  const next = compute();
  if (next === current) return;
  current = next;
  listeners.forEach((fn) => fn());
};

export const soundStatus = () => current;
export function subscribeStatus(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

const onGesture = () => unlock();

// Must run inside a gesture handler: this is where the context is created and resumed, which is also what iOS Safari needs (touchend counts, webkitAudioContext is the older name).
export function unlock() {
  if (!session || !enabled || typeof window === "undefined") return;
  if (ctx) {
    attempted = true;
    if (ctx.state !== "running") void ctx.resume().then(emit, emit);
    return;
  }
  const Ctor: AudioCtor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
  if (!Ctor) return;
  attempted = true;
  let made: AudioContext;
  try {
    made = new Ctor({ latencyHint: "interactive" });
  } catch {
    return;
  }
  ctx = made;
  made.onstatechange = emit;
  void made.resume().then(emit, emit);
  if (loading) return;
  loading = true;
  void import("./engine")
    .then((module) => {
      loading = false;
      if (!session || ctx !== made) return void made.close().catch(() => {});
      engine = module.createEngine(made);
      emit();
    })
    .catch(() => {
      loading = false;
      emit();
    });
}

function onStore() {
  enabled = getSoundOn();
  engine?.setMuted(!enabled);
  if (enabled) unlock();
  emit();
}

export type EndReason = "skip" | "complete" | "stop";

// How the intro ended decides how the sound ends: a skip fades out in 60 ms, a finished intro lets its tail ring, anything else just stops.
export function endSession(reason: EndReason = "stop") {
  if (!session) return;
  session = false;
  unsubscribe?.();
  unsubscribe = null;
  GESTURES.forEach((name) => window.removeEventListener(name, onGesture, { capture: true }));
  const live = engine;
  const context = ctx;
  engine = null;
  ctx = null;
  loading = false;
  if (live) {
    if (reason === "complete") live.release();
    else live.dispose(reason === "skip" ? TUNING.skipAudioFadeMs : 30);
  } else void context?.close().catch(() => {});
  attempted = false;
  emit();
}

// One per intro run.
export function beginSession() {
  endSession("stop");
  session = true;
  enabled = getSoundOn();
  attempted = false;
  unsubscribe = subscribeSound(onStore);
  GESTURES.forEach((name) => window.addEventListener(name, onGesture, { capture: true, passive: true }));
  if ((navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive) unlock();
  emit();
}

export const isLive = () => Boolean(engine && enabled && ctx?.state === "running");

// A seek or a first live frame: anything still sounding from before is faded out.
export function sync(rate: number) {
  speed = rate;
  if (!engine) return;
  engine.clear(TUNING.skipAudioFadeMs);
}

export function cue(name: CueName, cueT: number, t: number, gain: number, arg: number, k: number, pan: number, m = 0, lp = 0) {
  if (!engine || !isLive()) return;
  // The origin is the audio time of timeline 0 as of this frame, so the offset is how late a cue starts against the timeline itself (a cue the frame caught after its time starts at once). Wall-clock slip from GSAP's lag smoothing moves the timeline and the sound together and is not an error.
  const origin = engine.now() - t / speed;
  const at = engine.cue(name, (cueT - t) / speed, gain, arg, k, pan, m, lp);
  if (at < 0) return;
  debugLog.cues++;
  if (debugLog.offsets.length < 400) debugLog.offsets.push(offsetMs(at, origin, cueT, speed));
}

export function bed(value: Bed, pan: number) {
  if (engine && isLive()) engine.bed(value, pan);
}

if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") (window as unknown as { __introSound?: unknown }).__introSound = { log: debugLog, status: soundStatus };

export function prelude(value: PreludeBed) {
  if (engine && isLive()) engine.prelude(value);
}

// The opening and the main beats both report here, so a long opening does not look like a dead timeline to the main beat's watchdog.
let lastTouch = 0;
export const touch = () => {
  lastTouch = performance.now();
};
export const idleMs = () => performance.now() - lastTouch;
